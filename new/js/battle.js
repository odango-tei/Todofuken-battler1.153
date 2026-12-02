// battle.js — 3対3の投擲バトル（リアルタイム自動戦闘＋必殺ボタン）
'use strict';
const GH = window.GH;

GH.battle = { active: false };
const B = GH.battle;

const COIN_VALUE = { N: 8, R: 20, SR: 50, SSR: 120 };

// 野生キャラ生成（レベル指定）
GH.wildCity = function (name, lvl) {
  const rec = GH.DATA.byName[name];
  if (!rec) return null;
  const m = 1 + 0.05 * (lvl - 1);
  return {
    name, pref: rec.p, rar: rec.rar, wild: true,
    hp: Math.round(rec.hp * m), maxhp: Math.round(rec.hp * m),
    atk: Math.round(rec.atk * m), def: Math.round(rec.def * m), spd: Math.round(rec.spd * m),
    lvl, hue: rec.hue, shape: rec.shape, skill: rec.skill, lake: !!rec.lake,
  };
};
GH.wildTown = function (row, lvl) {
  const c = GH.townCharFromRow(row);
  if (!c) return null;
  const m0 = 1 + 0.05 * (c.lvl - 1);
  const m = 1 + 0.05 * (lvl - 1);
  c.hp = Math.round(c.hp / m0 * m); c.maxhp = c.hp;
  c.atk = Math.round(c.atk / m0 * m); c.def = Math.round(c.def / m0 * m); c.spd = Math.round(c.spd / m0 * m);
  c.lvl = lvl; c.wild = true;
  return c;
};

B.start = function (enc) {
  const st0 = GH.state.stats;
  st0.battles = (st0.battles || 0) + 1;
  const s = GH.state;
  let team = s.team.map(GH.getChar).filter(Boolean);
  if (!team.length) {
    // 未編成なら所持キャラから自動3体
    const all = [...Object.keys(s.ownedC).map(n => GH.cityChar(n)), ...Object.keys(s.ownedT).map(id => GH.townChar(id))].filter(Boolean);
    all.sort((a, b) => b.lvl - a.lvl || GH.rarRank[b.rar] - GH.rarRank[a.rar]);
    team = all.slice(0, 3);
  }
  if (!team.length) { GH.toast('先にかしらを3体まで編成してください'); return; }
  // 敵组成
  const avg = team.reduce((a, c) => a + c.lvl, 0) / team.length;
  const enemies = [];
  const mkLvl = rar => GH.clamp(Math.round(avg + (Math.random() * 6 - 2) + GH.rarRank[rar] * 2), 1, 60);
  if (enc.type === 'city') {
    const w = GH.wildCity(enc.name, mkLvl(GH.DATA.byName[enc.name]?.rar || 'N'));
    if (w) enemies.push(w);
    // 周辺の町丁のお供
    const around = (GH.world.townSprites || []).filter(t => {
      const c = GH.DATA.byName[enc.name];
      return c && GH.dist(t.x, t.y, c.x, c.y) < 50;
    });
    const nHelpers = Math.min(around.length, Math.floor(Math.random() * 3));
    for (let i = 0; i < nHelpers; i++) {
      const row = GH.findTownRow(around[Math.floor(Math.random() * around.length)].id);
      if (row) { const w2 = GH.wildTown(row, mkLvl('N')); if (w2 && !enemies.find(e => e.name === w2.name)) enemies.push(w2); }
    }
  } else {
    const row = GH.findTownRow(enc.id);
    if (row) {
      const w = GH.wildTown(row, mkLvl('N'));
      if (w) enemies.push(w);
      const near = (GH.world.townSprites || []).filter(t => GH.dist(t.x, t.y, GH.state.px, GH.state.py) < 40).slice(0, 6);
      if (near.length && Math.random() < 0.5) {
        const r2 = GH.findTownRow(near[Math.floor(Math.random() * near.length)].id);
        if (r2) { const w2 = GH.wildTown(r2, mkLvl('N')); if (w2 && w2.name !== w.name) enemies.push(w2); }
      }
    }
  }
  if (!enemies.length) { GH.toast('敵が見つかりませんでした'); return; }

  B.units = { me: team.map(u => B.mkUnit(u)), foe: enemies.map(u => B.mkUnit(u)) };
  B.projectiles = []; B.popups = []; B.parts = [];
  B.over = false; B.t = 0; B.banner = null; B.shake = 0;
  B.cv = GH.el('battle-cv'); B.ctx = B.cv.getContext('2d');
  GH.el('battle').hidden = false;
  document.body.classList.add('in-battle');
  B.resize();
  B.buildBars();
  B.msg(`野生の${enc.type === 'city' ? enc.name : enc.name}が現れた!`);
  B.active = true;
  B.last = performance.now();
  requestAnimationFrame(B.loop);
};

B.mkUnit = function (c) {
  return {
    c, name: c.name, rar: c.rar, hp: c.hp, maxhp: c.maxhp,
    atk: c.atk, def: c.def, spd: c.spd, lvl: c.lvl,
    act: 0.8 + Math.random() * 1.2, gauge: 0,   };
};

B.resize = function () {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  B.W = window.innerWidth; B.H = window.innerHeight;
  B.cv.width = B.W * dpr; B.cv.height = B.H * dpr;
  B.cv.style.width = B.W + 'px'; B.cv.style.height = B.H + 'px';
  B.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const slot = (side, i) => {
    const x = side === 'me' ? B.W * 0.2 : B.W * 0.8;
    const y = B.H * (0.32 + i * 0.18);
    return { x, y };
  };
  B.units.me.forEach((u, i) => { u.pos = slot('me', i); });
  B.units.foe.forEach((u, i) => { u.pos = slot('foe', i); });
};

B.buildBars = function () {
  const top = GH.el('battle-foe');
  const bot = GH.el('battle-me');
  top.innerHTML = ''; bot.innerHTML = '';
  B.units.foe.forEach((u, i) => {
    top.innerHTML += `<div class="bu"><span class="bu-n">${GH.esc(u.name)}</span><span class="bu-l">Lv${u.lvl}</span><div class="bu-bar"><div class="bu-fill foe" id="bf${i}"></div></div><span class="bu-hp" id="bh${i}"></span></div>`;
  });
  B.units.me.forEach((u, i) => {
    bot.innerHTML += `<div class="bu"><span class="bu-n">${GH.esc(u.name)}</span><span class="bu-l">Lv${u.lvl} ${u.rar}</span><div class="bu-bar"><div class="bu-fill me" id="bf${i}"></div></div><span class="bu-hp" id="bh${i}"></span></div>`;
  });
};

B.msg = function (m) { const e = GH.el('battle-msg'); e.textContent = m; };

B.alive = side => B.units[side].filter(u => u.hp > 0);
B.front = side => B.alive(side)[0];

B.loop = function (now) {
  if (!B.active) return;
  const dt = Math.min(0.05, (now - B.last) / 1000);
  B.last = now; B.t += dt;
  B.step(dt);
  B.render();
  if (!B.over) requestAnimationFrame(B.loop);
};

B.step = function (dt) {
  for (const side of ['me', 'foe']) {
    for (const u of B.units[side]) {
      if (u.hp <= 0 || B.over) continue;
      u.act -= dt;
      if (u.act <= 0) {
        const others = side === 'me' ? 'foe' : 'me';
        const targets = B.alive(others);
        if (!targets.length) break;
        // 敵はゲージが满たら30%で必杀
        if (u.gauge >= 100 && (side === 'foe' ? Math.random() < 0.3 : false)) {
          B.useSkill(u, targets[Math.floor(Math.random() * targets.length)]);
        } else {
          B.throwAt(u, targets[Math.floor(Math.random() * targets.length)]);
        }
        u.act = GH.clamp(2.7 - u.spd * 0.012, 0.85, 2.7) + Math.random() * 0.35;
      }
    }
  }
  // 投射物の進行
  for (const p of B.projectiles) {
    p.t += dt / p.dur;
    if (p.t >= 1 && !p.done) {
      p.done = true;
      B.impact(p);
    }
  }
  B.projectiles = B.projectiles.filter(p => !p.done || p.t < 1.2);
  // エフェクト
  for (const p of B.popups) { p.t += dt; p.y -= dt * 40; }
  B.popups = B.popups.filter(p => p.t < 1.1);
  for (const p of B.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; }
  B.parts = B.parts.filter(p => p.t < 0.8);
  if (B.banner) { B.banner.t += dt; if (B.banner.t > 1.4) B.banner = null; }
  if (B.shake > 0) B.shake -= dt * 3;
  // 勝敗判定
  if (!B.over) {
    if (!B.alive('foe').length) B.finish(true);
    else if (!B.alive('me').length) B.finish(false);
  }
  B.updateBars();
  B.updateSkillBtn();
};

B.throwAt = function (u, target) {
  const rings = u.c && u.c.kind !== 't' ? GH.shapeNorm(u.name) : null;
  B.projectiles.push({
    from: u.pos, to: target.pos, u, target, t: 0, dur: 0.55 + Math.random() * 0.2,
    rings, rot: 0, spin: 6 + Math.random() * 6, arc: 70 + Math.random() * 50, side: u === B.units.me[0] || B.units.me.includes(u) ? 'me' : 'foe',
  });
  u.gauge = Math.min(100, u.gauge + 22);
};

B.impact = function (p) {
  const t = p.target;
  if (t.hp <= 0) return;
  const crit = Math.random() < 0.1;
  const base = p.u.atk * (1 - t.def / (t.def + 70));
  const dmg = Math.max(1, Math.round(base * (0.85 + Math.random() * 0.3) * (crit ? 1.5 : 1) * (p.mult || 1)));
  t.hp = Math.max(0, t.hp - dmg);
  B.popups.push({ x: t.pos.x + (Math.random() * 30 - 15), y: t.pos.y - 30, t: 0, text: (crit ? '急所 ' : '') + dmg, crit });
  for (let i = 0; i < (crit ? 14 : 8); i++) {
    B.parts.push({ x: t.pos.x, y: t.pos.y, vx: (Math.random() - 0.5) * 260, vy: -Math.random() * 200, t: 0, col: crit ? '#ffd75e' : '#ffffff' });
  }
  if (crit) B.shake = 0.5;
  if (t.hp <= 0) B.msg(`${t.name}は倒された`);
};

B.useSkill = function (u, target) {
  u.gauge = 0;
  const skillName = (u.c && u.c.skill) || 'ご当地ブレイク';
  B.banner = { text: skillName, t: 0 };
  B.shake = 0.8;
  const isFoe = B.units.foe.includes(u);
  if (!isFoe) {
    GH.state.stats.skillUses++;
    B.msg(`${u.name}の必殺「${skillName}」!`);
  } else {
    B.msg(`${u.name}の必殺「${skillName}」が炸裂!`);
  }
  const mult = 2.1 + GH.rarRank[u.rar] * 0.25;
  // 回復系の必殺は一部の例外を処理
  const heal = /癒し|ちゅらうみ/.test(skillName);
  if (heal) {
    const side = isFoe ? B.units.foe : B.units.me;
    for (const a of side) if (a.hp > 0) { a.hp = Math.min(a.maxhp, a.hp + Math.round(a.maxhp * 0.22)); }
    B.popups.push({ x: u.pos.x, y: u.pos.y - 40, t: 0, text: '回復', crit: false, col: '#7ee08a' });
  }
  const targets = B.alive(isFoe ? 'me' : 'foe');
  if (targets.length) {
    // 範囲: 最大2体に同様のダメージ
    const n = Math.min(targets.length, /クロス|レイド|雷|連射|5発|8発/.test(skillName) ? 2 : 1);
    for (let i = 0; i < n; i++) {
      const tg = targets[i];
      B.projectiles.push({ from: u.pos, to: tg.pos, u, target: tg, t: 0, dur: 0.5, rings: GH.shapeNorm(u.name), rot: 0, spin: 14, arc: 120, mult, big: true });
    }
  }
};

B.updateBars = function () {
  B.units.foe.forEach((u, i) => {
    const f = GH.el('bf' + i), h = GH.el('bh' + i);
    if (f) { f.style.width = (u.hp / u.maxhp * 100) + '%'; f.className = 'bu-fill foe' + (u.hp <= 0 ? ' dead' : ''); }
    if (h) h.textContent = `${u.hp}/${u.maxhp}`;
  });
  B.units.me.forEach((u, i) => {
    const f = GH.el('bf' + i), h = GH.el('bh' + i);
    if (f) { f.style.width = (u.hp / u.maxhp * 100) + '%'; f.className = 'bu-fill me' + (u.hp <= 0 ? ' dead' : ''); }
    if (h) h.textContent = `${u.hp}/${u.maxhp}`;
  });
};

B.updateSkillBtn = function () {
  const btn = GH.el('battle-skill');
  const u = B.front('me');
  if (!u) { btn.disabled = true; return; }
  if (u.gauge >= 100) {
    btn.disabled = false;
    btn.textContent = `必殺: ${u.c.skill || 'ご当地ブレイク'}`;
    btn.classList.add('ready');
  } else {
    btn.disabled = true;
    btn.classList.remove('ready');
    btn.textContent = `必殺ゲージ ${Math.floor(u.gauge)}%`;
  }
};

B.skillTap = function () {
  if (B.over) return;
  const u = B.units.me.find(x => x.hp > 0 && x.gauge >= 100);
  if (!u) return;
  const targets = B.alive('foe');
  if (!targets.length) return;
  B.useSkill(u, targets[Math.floor(Math.random() * targets.length)]);
};

B.flee = function () {
  if (B.over) return;
  B.msg('途中で撤退した');
  B.finish(false, true);
};

B.finish = function (won, fled) {
  B.over = true;
  const s = GH.state;
  const panel = GH.el('battle-result');
  let html = '';
  if (won) {
    s.stats.win++;
    s.stats._streak = (s.stats._streak || 0) + 1;
    if (s.stats._streak > (s.stats.winStreak || 0)) s.stats.winStreak = s.stats._streak;
    let coins = 5, expTotal = 0;
    for (const e of B.units.foe) {
      coins += Math.round(COIN_VALUE[e.rar] * (1 + 0.08 * e.lvl));
      expTotal += 6 + GH.rarRank[e.rar] * 7 + e.lvl;
      const key = 'def' + e.rar;
      s.stats[key] = (s.stats[key] || 0) + 1;
    }
    s.coins += coins;
    let fragMsg = '';
    if (Math.random() < 0.12) {
      const n = 1 + Math.floor(Math.random() * 3);
      GH.gain('frags', n);
      fragMsg = `かけら ×${n} を見つけた!`;
    }
    const upMsgs = [];
    for (const u of B.units.me) {
      if (u.hp <= 0) continue;
      const own = u.c.kind === 'c' ? s.ownedC[u.name] : s.ownedT[u.c.id];
      if (!own) continue;
      const ups = GH.gainExp(u.c, Math.ceil(expTotal / 2));
      for (const l of ups) {
        GH.toast(`${u.name}が Lv${l} に上升!`, 'gold');
        upMsgs.push(`${GH.esc(u.name)}がLv${l}に上升!`);
      }
    }
    html = `<h2>勝利!</h2><p>コイン +${GH.fmt(coins)}</p>${fragMsg ? `<p>${fragMsg}</p>` : ''}${upMsgs.map(m => `<p>${m}</p>`).join('')}`;
  } else if (fled) {
    html = '<h2>撤退</h2><p>何事もなかったことにした</p>';
  } else {
    s.stats.loss++;
    s.stats._streak = 0;
    html = '<h2>敗北…</h2><p>休んでからもう一度</p>';
  }
  panel.innerHTML = html + '<button class="btn" id="battle-close">とじる</button>';
  panel.hidden = false;
  GH.el('battle-close').onclick = () => B.end();
  GH.save();
  GH.checkTitles();
};

B.end = function () {
  B.active = false;
  GH.el('battle').hidden = true;
  GH.el('battle-result').hidden = true;
  document.body.classList.remove('in-battle');
};

B.render = function () {
  const ctx = B.ctx;
  ctx.save();
  if (B.shake > 0) ctx.translate((Math.random() - 0.5) * B.shake * 14, (Math.random() - 0.5) * B.shake * 14);
  // 場
  const g = ctx.createLinearGradient(0, 0, 0, B.H);
  g.addColorStop(0, '#cfe3d4'); g.addColorStop(1, '#a8c4b0');
  ctx.fillStyle = g; ctx.fillRect(-20, -20, B.W + 40, B.H + 40);
  // 中央の円
  ctx.beginPath(); ctx.ellipse(B.W / 2, B.H * 0.55, B.W * 0.3, B.H * 0.12, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 4; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(B.W / 2, B.H * 0.55, B.W * 0.12, B.H * 0.05, 0, 0, Math.PI * 2); ctx.stroke();

  // ユニット
  for (const side of ['me', 'foe']) {
    for (const u of B.units[side]) {
      const { x, y } = u.pos;
      const r = 30 + GH.rarRank[u.rar] * 4;
      ctx.save();
      ctx.translate(x, y);
      if (u.hp <= 0) { ctx.globalAlpha = 0.25; ctx.rotate(0.6); ctx.scale(0.7, 0.7); }
      // 台座
      ctx.beginPath(); ctx.ellipse(0, r * 0.8, r * 0.9, r * 0.3, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,.15)'; ctx.fill();
      // 地形シルエット
      const rings = GH.shapeNorm(u.name);
      const col = GH.rarColor[u.rar] || '#8fa3b8';
      if (rings) {
        ctx.save();
        ctx.rotate(Math.sin(B.t * 1.4 + x) * 0.08);
        ctx.beginPath();
        for (const ring of rings) {
          ring.forEach(([px, py], i) => {
            const qx = px * r * 1.7, qy = py * r * 1.7;
            if (i === 0) ctx.moveTo(qx, qy); else ctx.lineTo(qx, qy);
          });
          ctx.closePath();
        }
        ctx.fillStyle = col; ctx.fill();
        ctx.strokeStyle = 'rgba(30,40,35,.55)'; ctx.lineWidth = 1.6; ctx.stroke();
        ctx.restore();
      } else {
        ctx.beginPath(); ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
        ctx.fillStyle = col; ctx.fill();
        ctx.strokeStyle = 'rgba(30,40,35,.55)'; ctx.lineWidth = 1.6; ctx.stroke();
      }
      // 名札
      ctx.font = '700 11px system-ui'; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      const label = `${u.name} Lv${u.lvl}`;
      const tw = ctx.measureText(label).width;
      ctx.fillRect(-tw / 2 - 4, r * 0.95, tw + 8, 15);
      ctx.fillStyle = '#333';
      ctx.fillText(label, 0, r * 0.95 + 11);
      ctx.restore();
    }
  }

  // 投射物
  for (const p of B.projectiles) {
    const t = Math.min(1, p.t);
    const x = GH.lerp(p.from.x, p.to.x, t);
    const y = GH.lerp(p.from.y, p.to.y, t) - Math.sin(t * Math.PI) * p.arc;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(p.rot + B.t * p.spin);
    const sz = p.big ? 34 : 22;
    if (p.rings) {
      ctx.beginPath();
      for (const ring of p.rings) {
        ring.forEach(([px, py], i) => {
          const qx = px * sz * 1.8, qy = py * sz * 1.8;
          if (i === 0) ctx.moveTo(qx, qy); else ctx.lineTo(qx, qy);
        });
        ctx.closePath();
      }
      ctx.fillStyle = p.big ? '#ffcf4d' : '#e8e2cf';
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,50,20,.7)'; ctx.lineWidth = 1.5; ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(0, 0, sz * 0.5, 0, Math.PI * 2);
      ctx.fillStyle = p.big ? '#ffcf4d' : '#e8e2cf'; ctx.fill();
    }
    ctx.restore();
  }

  // 飛散
  for (const p of B.parts) {
    ctx.globalAlpha = 1 - p.t / 0.8;
    ctx.fillStyle = p.col;
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;
  // ダメージ表示
  for (const p of B.popups) {
    ctx.globalAlpha = 1 - p.t / 1.1;
    ctx.font = `900 ${p.crit ? 26 : 20}px system-ui`;
    ctx.textAlign = 'center';
    ctx.fillStyle = p.col || (p.crit ? '#e04b3a' : '#333');
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 3;
    ctx.strokeText(p.text, p.x, p.y);
    ctx.fillText(p.text, p.x, p.y);
  }
  ctx.globalAlpha = 1;
  // 必杀バナー
  if (B.banner) {
    const a = B.banner.t < 0.2 ? B.banner.t / 0.2 : (B.banner.t > 1.1 ? Math.max(0, (1.4 - B.banner.t) / 0.3) : 1);
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(30,25,15,.82)';
    ctx.fillRect(0, B.H * 0.42, B.W, 54);
    ctx.font = '900 26px system-ui'; ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd75e';
    ctx.fillText('必『' + B.banner.text + '』', B.W / 2, B.H * 0.42 + 37);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
};

// 必杀ボタンと撤退ボタン
GH.el('battle-skill').addEventListener('click', () => B.skillTap());
GH.el('battle-flee').addEventListener('click', () => B.flee());
window.addEventListener('resize', () => { if (B.active) B.resize(); });