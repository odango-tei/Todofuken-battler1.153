// world.js — 地図の描画・移動・遭遇・昼夜・ミニマップ
'use strict';
var GH = window.GH;

GH.world = {
  cv: null, ctx: null, mini: null, mctx: null,
  cam: { x: 0, y: 0, scale: 0.8 },
  keys: {}, joy: { active: false, dx: 0, dy: 0 },
  W: 0, H: 0, dpr: 1,
  prefPaths: {}, miniPath: null,
  townSprites: [], townPref: null,
  lastVisitCheck: 0, lastTownLoad: 0,
  encCandidate: null, encTimer: 0, cityCooldown: {}, townCooldown: 0,
  onEncounter: null,
  walkAcc: 0,
  dedicated: [], dedicatedName: null, _dedAcc: 0,
};


const W = GH.world;

// 専用エリア（約20カ所）: 主要都市の区域名が高密度の町丁群を形成する
W.buildDedicated = function () {
  W.dedicated = [];
  const groups = {};
  for (const c of GH.DATA.cities) {
    if (!c.n.endsWith('区') || c.x == null) continue;
    let key = null;
    if (c.p === '東京都') key = '東京23区';
    else {
      const m = c.n.match(/^(.+市)/);
      if (m) key = m[1] + '区域';
    }
    if (!key) continue;
    (groups[key] = groups[key] || []).push(c);
  }
  for (const key in groups) {
    const cs = groups[key];
    if (cs.length < 3) continue;
    let cx = 0, cy = 0;
    for (const c of cs) { cx += c.x; cy += c.y; }
    cx /= cs.length; cy /= cs.length;
    let rad = 0;
    for (const c of cs) rad = Math.max(rad, GH.dist(c.x, c.y, cx, cy));
    W.dedicated.push({ name: key, count: cs.length, cx, cy, rad: rad + 26 });
  }
  for (const d of W.dedicated) if (d.name === '大阪市区域' && d.count >= 24) d.name = '大阪24区';
};

const REGION_COLOR = {
  '北海道': '#bfd9c8', '青森県': '#c9d8e8', '岩手県': '#c2d4c6', '宮城県': '#cbd9c2', '秋田県': '#c0d2cc',
  '山形県': '#ccd8c8', '福島県': '#c6d6c4', '茨城県': '#d6dcc4', '栃木県': '#cfd8c2', '群馬県': '#c8d4bc',
  '埼玉県': '#d8d8c6', '千葉県': '#d2dcc8', '東京都': '#ded6c2', '神奈川県': '#d4d8c8', '新潟県': '#c8d8d0',
  '富山県': '#ccd8c6', '石川県': '#d0d4c0', '福井県': '#c8d4c8', '山梨県': '#d0d8c0', '長野県': '#c4d4c8',
  '岐阜県': '#ccd4c0', '静岡県': '#d4d8c2', '愛知県': '#d8d4c0', '三重県': '#c8d8cc', '滋賀県': '#ccd8c4',
  '京都府': '#d4d0c2', '大阪府': '#dcd4c0', '兵庫県': '#d0d4c6', '奈良県': '#ccd8c0', '和歌山県': '#c4d4c4',
  '鳥取県': '#ccd4c2', '島根県': '#c8d0c4', '岡山県': '#d4d4c0', '広島県': '#ccd0bc', '山口県': '#d0ccbe',
  '徳島県': '#c4d0c0', '香川県': '#d4d0c4', '愛媛県': '#c8d0c0', '高知県': '#bcd0bc', '福岡県': '#d4d0c2',
  '佐賀県': '#d0ccc0', '長崎県': '#c4ccc4', '熊本県': '#ccccc0', '大分県': '#d0c8bc', '宮崎県': '#c4d0c4',
  '鹿児島県': '#bcccbc', '沖縄県': '#b8d4cc',
};
const RAR_SIZE = { N: 11, R: 13, SR: 16, SSR: 20 };

W.init = function (cv, mini) {
  W.cv = cv; W.ctx = cv.getContext('2d');
  W.mini = mini; W.mctx = mini.getContext('2d');
  W.resize();
  window.addEventListener('resize', () => W.resize());
  // 県パスの生成
  for (const e of GH.prefIndex) {
    const path = new Path2D();
    for (const ring of e.rings) {
      ring.forEach(([x, y], i) => {
        const sx = x, sy = -y;
        if (i === 0) path.moveTo(sx, sy); else path.lineTo(sx, sy);
      });
      path.closePath();
    }
    W.prefPaths[e.p] = path;
  }
  W.buildMiniPath();
  W.buildDedicated();
  // 入力: キーボード
  window.addEventListener('keydown', e => { W.keys[e.key.toLowerCase()] = true; if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(e.key.toLowerCase())) e.preventDefault(); });
  window.addEventListener('keyup', e => { W.keys[e.key.toLowerCase()] = false; });
  W.initTouch();
  // 初期位置
  W.cam.x = GH.state.px; W.cam.y = GH.state.py;
};

W.resize = function () {
  W.dpr = Math.min(window.devicePixelRatio || 1, 2);
  W.W = window.innerWidth; W.H = window.innerHeight;
  W.cv.width = W.W * W.dpr; W.cv.height = W.H * W.dpr;
  W.cv.style.width = W.W + 'px'; W.cv.style.height = W.H + 'px';
  const mw = 150, mh = 168;
  W.mini.width = mw * W.dpr; W.mini.height = mh * W.dpr;
  W.mini.style.width = mw + 'px'; W.mini.style.height = mh + 'px';
};

// ミニマップ用の簡略陸地パス（都市の包围盒に合わせる）
W.buildMiniPath = function () {
  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
  for (const c of GH.DATA.cities) {
    if (c.x < minX) minX = c.x; if (c.x > maxX) maxX = c.x;
    if (c.y < minY) minY = c.y; if (c.y > maxY) maxY = c.y;
  }
  W.miniBox = { minX: minX - 100, maxX: maxX + 100, minY: minY - 100, maxY: maxY + 100 };
  const b = W.miniBox;
  const path = new Path2D();
  for (const e of GH.prefIndex) {
    if (e.maxX < b.minX || e.minX > b.maxX || e.maxY < b.minY || e.minY > b.maxY) continue;
    for (const ring of e.rings) {
      let started = false;
      for (let i = 0; i < ring.length; i += 3) {
        const [x, y] = ring[i];
        if (x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) { started = false; continue; }
        const mx = (x - b.minX) / (b.maxX - b.minX) * 150;
        const my = (b.maxY - y) / (b.maxY - b.minY) * 168;
        if (!started) { path.moveTo(mx, my); started = true; } else path.lineTo(mx, my);
      }
    }
  }
  W.miniPath = path;
  W.miniBoxW = b.maxX - b.minX; W.miniBoxH = b.maxY - b.minY;
};
W.worldToMini = function (x, y) {
  const b = W.miniBox;
  return [(x - b.minX) / (b.maxX - b.minX) * 150, (b.maxY - y) / (b.maxY - b.minY) * 168];
};

W.initTouch = function () {
  const zone = GH.el('gh-joy-zone');
  const knob = GH.el('gh-joy-knob');
  let id = null, cx = 0, cy = 0;
  const start = e => {
    const t = e.changedTouches ? e.changedTouches[0] : e;
    id = t.identifier !== undefined ? t.identifier : 'mouse';
    const rect = zone.getBoundingClientRect();
    cx = rect.left + rect.width / 2; cy = rect.top + rect.height / 2;
    W.joy.active = true;
    move(e);
    e.preventDefault();
  };
  const move = e => {
    if (!W.joy.active) return;
    let t = e;
    if (e.changedTouches) { for (const ct of e.changedTouches) if (ct.identifier === id) { t = ct; break; } }
    const dx = t.clientX - cx, dy = t.clientY - cy;
    const max = 46;
    const d = Math.min(Math.hypot(dx, dy), max);
    const ang = Math.atan2(dy, dx);
    const kx = Math.cos(ang) * d, ky = Math.sin(ang) * d;
    knob.style.transform = `translate(${kx}px,${ky}px)`;
    W.joy.dx = kx / max; W.joy.dy = ky / max;
    e.preventDefault();
  };
  const end = e => {
    W.joy.active = false; W.joy.dx = 0; W.joy.dy = 0;
    knob.style.transform = 'translate(0,0)';
  };
  zone.addEventListener('touchstart', start, { passive: false });
  zone.addEventListener('touchmove', move, { passive: false });
  zone.addEventListener('touchend', end);
  zone.addEventListener('touchcancel', end);
  zone.addEventListener('mousedown', start);
  window.addEventListener('mousemove', e => { if (W.joy.active && id === 'mouse') move(e); });
  window.addEventListener('mouseup', end);
  // ホイールズーム
  W.cv.addEventListener('wheel', e => {
    e.preventDefault();
    const f = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    W.setZoom(W.cam.scale * f);
  }, { passive: false });
  // ピンチズーム
  let pinch0 = 0, scale0 = 0;
  W.cv.addEventListener('touchstart', e => {
    if (e.touches.length === 2) {
      pinch0 = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      scale0 = W.cam.scale;
    }
  }, { passive: true });
  W.cv.addEventListener('touchmove', e => {
    if (e.touches.length === 2 && pinch0) {
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      W.setZoom(scale0 * d / pinch0);
      e.preventDefault();
    }
  }, { passive: false });
};

W.setZoom = function (s) { W.cam.scale = GH.clamp(s, 0.05, 80); };
W.zoomBy = function (f) { W.setZoom(W.cam.scale * f); };

W.sx = wx => (wx - W.cam.x) * W.cam.scale + W.W / 2;
W.sy = wy => -(wy - W.cam.y) * W.cam.scale + W.H / 2;
W.wx = sx => (sx - W.W / 2) / W.cam.scale + W.cam.x;
W.wy = sy => -(sy - W.H / 2) / W.cam.scale + W.cam.y;

W.currentPref = function () {
  return GH.prefAt(GH.state.px, GH.state.py) || W._lastPref || '';
};

// 都道府県が変わったら町丁データを読み込む
W.ensureTowns = function (pref) {
  if (!pref || W.townPref === pref) return;
  const code = GH.DATA.pref.indexOf(pref) + 1;
  if (!code) return;
  W.townPref = pref;
  W.townSprites = [];
  GH.loadTowns(String(code).padStart(2, '0')).then(rows => {
    if (W.townPref !== pref) return;
    const sprites = [];
    for (const row of rows) {
      const [id, name, cidx] = row;
      const parent = GH.DATA.byName[GH.DATA.cityOrder[cidx]];
      let px, py;
      if (parent) { px = parent.x; py = parent.y; }
      else {
        // 孤児（重複エントリ等）: 同名の県内の都市に寄せる
        const prefName = GH.DATA.pref[code - 1];
        const alt = GH.DATA.cities.find(c => c.p === prefName);
        if (!alt) continue;
        px = alt.x; py = alt.y;
      }
      const h = GH.hash(name + id);
      const r = GH.rng(h);
      const ang = r() * Math.PI * 2;
      const rad = 4 + r() * 18;
      sprites.push({ x: px + Math.cos(ang) * rad, y: py + Math.sin(ang) * rad, id, name, rar: h % 10 === 0 ? 'R' : 'N' });
    }
    W.townSprites = sprites;
    GH.toast(`${pref}の町丁 ${GH.fmt(sprites.length)}体を配置しました`);
  }).catch(() => { W.townPref = null; });
};

W.update = function (dt) {
  const s = GH.state;
  // 移動
  let dx = 0, dy = 0;
  const k = W.keys;
  if (k['w'] || k['arrowup']) dy += 1;
  if (k['s'] || k['arrowdown']) dy -= 1;
  if (k['a'] || k['arrowleft']) dx -= 1;
  if (k['d'] || k['arrowright']) dx += 1;
  if (W.joy.active) { dx += W.joy.dx; dy += -W.joy.dy; }
  const len = Math.hypot(dx, dy);
  if (len > 0.01) {
    let mult = 1.0;
    if (GH.geo) {
      const exp = GH.geo.expresswayAt(s.px, s.py, 10);
      if (exp) {
        if (!s.hasCar) {
          if (W._lastRoadWarn !== exp.name) {
            W._lastRoadWarn = exp.name;
            GH.toast(`${exp.name}（有料）の通行には「車」の所持が必要です`);
          }
        } else {
          if (W._activeExp !== exp.name) {
            if (s.coins >= exp.toll) {
              s.coins -= exp.toll;
              W._activeExp = exp.name;
              GH.toast(`${exp.name}に進入（通行料 ${exp.toll}コイン）`);
              if (GH.ui && GH.ui.refreshHUD) GH.ui.refreshHUD();
            } else if (W._lastRoadWarn !== exp.name) {
              W._lastRoadWarn = exp.name;
              GH.toast(`${exp.name}の通行料（${exp.toll}コイン）が足りません`);
            }
          }
          if (W._activeExp === exp.name) mult = 3.5;
        }
      } else {
        W._activeExp = null;
        W._lastRoadWarn = null;
        if (GH.geo.nationalRoadAt(s.px, s.py, 12)) mult = 1.4;
        else {
          const elev = GH.geo.elevation(s.px, s.py);
          if (elev > 1500) mult = 0.72;
          else if (elev > 600) mult = 0.85;
        }
      }
    }
    const speed = (260 / W.cam.scale) * mult * dt; // 画面上はほぼ一定の速さ
    const nx = dx / len, ny = dy / len;
    s.px += nx * speed; s.py += ny * speed;
    W.walkAcc += speed;
    if (W.walkAcc >= 1) { s.stats.walkDist += Math.floor(W.walkAcc); W.walkAcc -= Math.floor(W.walkAcc); }
    W.facing = Math.atan2(-ny, nx);
  }
  // カメラ追従
  W.cam.x = GH.lerp(W.cam.x, s.px, Math.min(1, dt * 6));
  W.cam.y = GH.lerp(W.cam.y, s.py, Math.min(1, dt * 6));
  // 県の検出と町丁の読み込み
  const pref = W.currentPref();
  if (pref && pref !== W._lastPref) { W._lastPref = pref; W.ensureTowns(pref); }
  // 専用エリアの検出
  W._dedAcc += dt;
  if (W._dedAcc > 1) {
    W._dedAcc = 0;
    let cur = null;
    for (const d of W.dedicated) {
      if (GH.dist(d.cx, d.cy, s.px, s.py) < d.rad) { cur = d; break; }
    }
    const nm = cur ? cur.name : null;
    if (nm !== W.dedicatedName) {
      W.dedicatedName = nm;
      if (nm) GH.toast(`🏙 専用エリア: ${nm} — 町丁が行き交う!`);
    }
  }
  // 訪問マーク
  W.lastVisitCheck -= dt;
  if (W.lastVisitCheck <= 0) {
    W.lastVisitCheck = 0.5;
    let nearest = null, nd = 1e9;
    for (const c of GH.DATA.cities) {
      const d = GH.dist(c.x, c.y, s.px, s.py);
      if (d < 34 && d < nd) { nd = d; nearest = c; }
    }
    if (nearest) {
      GH.markVisit(nearest.n);
      if (nearest.lake) GH.markLakeVisit(nearest.n);
    }
    // 遭遇候補（都市）
    W.encCandidate = null; W.encTimer = 0;
    if (W.cam.scale >= 0.5) {
      for (const c of GH.DATA.cities) {
        const d = GH.dist(c.x, c.y, s.px, s.py);
        if (d < 26 && !(W.cityCooldown[c.n] > performance.now())) {
          W.encCandidate = { type: 'city', name: c.n, x: c.x, y: c.y, d };
          break;
        }
      }
    }
  }
  // 遭遇タイマー
  if (W.encCandidate && W.onEncounter) {
    const c = W.encCandidate;
    if (GH.dist(c.x, c.y, s.px, s.py) > 30) { W.encCandidate = null; }
    else {
      W.encTimer += dt;
      if (W.encTimer > 0.8) {
        W.cityCooldown[c.name] = performance.now() + 40000;
        W.encCandidate = null;
        W.onEncounter({ type: 'city', name: c.name });
      }
    }
  }
  // 町丁との遭遇
  W.townCooldown -= dt;
  if (!W.encCandidate && W.cam.scale >= 1.1 && W.townCooldown <= 0 && W.townSprites.length) {
    let best = null, bd = 9;
    for (const t of W.townSprites) {
      const d = GH.dist(t.x, t.y, s.px, s.py);
      if (d < bd) { bd = d; best = t; }
    }
    if (best) {
      W.townCooldown = W.dedicatedName ? 5 : 9;
      s.stats.townEnc++;
      W.onEncounter({ type: 'town', id: best.id, name: best.name });
    }
  }
  // 自動セーブ
  W._saveAcc = (W._saveAcc || 0) + dt;
  if (W._saveAcc > 10) { W._saveAcc = 0; GH.save(); GH.checkTitles(); }
};

W.render = function () {
  const ctx = W.ctx;
  ctx.setTransform(W.dpr, 0, 0, W.dpr, 0, 0);
  // 海
  const g = ctx.createLinearGradient(0, 0, 0, W.H);
  g.addColorStop(0, '#9dc3d8'); g.addColorStop(1, '#7fa8c4');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W.W, W.H);

  // 陸地（県ごとのパス）
  ctx.save();
  ctx.translate(W.W / 2, W.H / 2);
  ctx.scale(W.cam.scale, -W.cam.scale);
  ctx.translate(-W.cam.x, -W.cam.y);
  const viewL = W.wx(0) - 50, viewR = W.wx(W.W) + 50, viewT = W.wy(0) + 50, viewB = W.wy(W.H) - 50;
  for (const e of GH.prefIndex) {
    if (e.maxX < viewL || e.minX > viewR || e.maxY < viewB || e.minY > viewT) continue;
    ctx.fillStyle = REGION_COLOR[e.p] || '#ccd4c4';
    ctx.fill(W.prefPaths[e.p]);
    ctx.strokeStyle = 'rgba(90,100,90,.35)';
    ctx.lineWidth = 1.2 / W.cam.scale;
    ctx.stroke(W.prefPaths[e.p]);
  }
  // 実際の標高（山岳・等高線・陰影）
  if (GH.geo) {
    for (const p of GH.geo.PEAKS) {
      const sx = W.sx(p[0]), sy = W.sy(p[1]);
      const rad = p[3] * W.cam.scale;
      if (sx + rad * 2.5 < 0 || sx - rad * 2.5 > W.W || sy + rad * 2.5 < 0 || sy - rad * 2.5 > W.H) continue;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad * 2.2);
      g.addColorStop(0, p[2] > 2800 ? 'rgba(245,248,252,0.55)' : 'rgba(135,105,75,0.42)');
      g.addColorStop(0.45, 'rgba(145,120,85,0.28)');
      g.addColorStop(1, 'rgba(145,120,85,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(sx, sy, rad * 2.2, 0, Math.PI * 2); ctx.fill();
      if (W.cam.scale >= 0.4) {
        ctx.strokeStyle = 'rgba(110,90,65,0.25)';
        ctx.lineWidth = 1;
        for (const k of [0.5, 1.0, 1.5]) {
          ctx.beginPath(); ctx.arc(sx, sy, rad * k, 0, Math.PI * 2); ctx.stroke();
        }
      }
    }

    // 主要河川
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const r of GH.geo.rivers) {
      ctx.beginPath();
      r.pts.forEach(([x, y], i) => {
        const sx = W.sx(x), sy = W.sy(y);
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.strokeStyle = 'rgba(70, 155, 225, 0.78)';
      ctx.lineWidth = Math.max(2, 4.5 * Math.min(3, W.cam.scale));
      ctx.stroke();
      if (W.cam.scale >= 0.8) {
        const mid = r.pts[Math.floor(r.pts.length / 2)];
        ctx.font = '600 10px system-ui';
        ctx.fillStyle = 'rgba(30, 85, 145, 0.9)';
        ctx.fillText(r.name, W.sx(mid[0]), W.sy(mid[1]) - 6);
      }
    }

    // 国道などの主要道路
    for (const rd of GH.geo.nationalRoads) {
      ctx.beginPath();
      rd.pts.forEach(([x, y], i) => {
        const sx = W.sx(x), sy = W.sy(y);
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      const w = Math.max(2.2, 4 * Math.min(3.5, W.cam.scale));
      ctx.strokeStyle = 'rgba(160, 90, 25, 0.75)';
      ctx.lineWidth = w + 2;
      ctx.stroke();
      ctx.strokeStyle = '#f2a649';
      ctx.lineWidth = w;
      ctx.stroke();
      if (W.cam.scale >= 0.8) {
        const mid = rd.pts[Math.floor(rd.pts.length / 2)];
        ctx.font = '700 10px system-ui';
        ctx.fillStyle = '#7a4208';
        ctx.fillText(rd.name, W.sx(mid[0]), W.sy(mid[1]) - 8);
      }
    }

    // 高速道路（立体高架表現：影・橋脚・側壁・路面・中央分離帯）
    for (const ex of GH.geo.expressways) {
      const off = Math.max(4, 7 * Math.min(2.5, W.cam.scale));
      const w = Math.max(3.5, 6 * Math.min(3.5, W.cam.scale));
      // 1. 地面へのドロップシャドウ（立体感）
      ctx.beginPath();
      ex.pts.forEach(([x, y], i) => {
        const sx = W.sx(x) + off, sy = W.sy(y) + off;
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.strokeStyle = 'rgba(20, 28, 35, 0.35)';
      ctx.lineWidth = w + 3;
      ctx.stroke();
      // 2. 橋脚（ピラー）
      if (W.cam.scale >= 0.5) {
        ctx.fillStyle = '#55606c';
        for (const [x, y] of ex.pts) {
          ctx.fillRect(W.sx(x) + off * 0.4 - 2, W.sy(y) + off * 0.4 - 2, 4, 4);
        }
      }
      // 3. 高架橋の側壁
      ctx.beginPath();
      ex.pts.forEach(([x, y], i) => {
        const sx = W.sx(x), sy = W.sy(y);
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.strokeStyle = '#2d3742';
      ctx.lineWidth = w + 3;
      ctx.stroke();
      // 4. アスファルト路面
      ctx.strokeStyle = '#4f5d6b';
      ctx.lineWidth = w;
      ctx.stroke();
      // 5. 中央分離帯・白破線
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = '#e8eef5';
      ctx.lineWidth = Math.max(1, w * 0.18);
      ctx.stroke();
      ctx.restore();
      if (W.cam.scale >= 0.7) {
        const mid = ex.pts[Math.floor(ex.pts.length / 2)];
        ctx.font = '700 10px system-ui';
        ctx.fillStyle = '#1d3b28';
        ctx.fillText(`🛣 ${ex.name} (有料${ex.toll})`, W.sx(mid[0]), W.sy(mid[1]) - 10);
      }
    }
  }

  ctx.restore();

  // 市区町村キャラ
  ctx.textAlign = 'center';
  for (const c of GH.DATA.cities) {
    const sx = W.sx(c.x), sy = W.sy(c.y);
    if (sx < -60 || sx > W.W + 60 || sy < -60 || sy > W.H + 60) continue;
    const size = (RAR_SIZE[c.rar] || 12) * (0.6 + (c.sol || 0.8) * 0.5);
    const px = size * W.cam.scale;
    if (px < 0.8) continue; // 極端な遠景では描かない
    const owned = !!GH.state.ownedC[c.n];
    const rings = c.lake ? null : GH.shapeNorm(c.n);
    ctx.save();
    ctx.translate(sx, sy);
    if (rings) {
      ctx.beginPath();
      for (const ring of rings) {
        ring.forEach(([x, y], i) => {
          const qx = x * px * 1.6, qy = y * px * 1.6;
          if (i === 0) ctx.moveTo(qx, qy); else ctx.lineTo(qx, qy);
        });
        ctx.closePath();
      }
      const col = GH.rarColor[c.rar] || '#8fa3b8';
      ctx.fillStyle = owned ? col : W.mix(col, '#c8ccc4', 0.55);
      ctx.fill();
      ctx.strokeStyle = 'rgba(40,50,45,.5)';
      ctx.lineWidth = Math.max(0.6, px * 0.06);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, px * 0.8, 0, Math.PI * 2);
      ctx.fillStyle = owned ? '#5f9ea8' : '#9fb6ba';
      ctx.fill();
      ctx.strokeStyle = 'rgba(40,50,45,.5)'; ctx.stroke();
    }
    if (owned) {
      ctx.beginPath();
      ctx.arc(0, 0, px * 1.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,215,90,.85)';
      ctx.lineWidth = Math.max(1, px * 0.09);
      ctx.stroke();
    }
    ctx.restore();
    // 名称ラベル
    if (W.cam.scale >= 1.6 && px > 6) {
      ctx.font = `600 ${Math.min(13, 8 + W.cam.scale)}px system-ui`;
      ctx.fillStyle = 'rgba(30,40,35,.85)';
      ctx.fillText(c.n, sx, sy + px * 1.9 + 10);
      if (owned) {
        ctx.font = '600 10px system-ui';
        ctx.fillStyle = '#7a5b12';
        ctx.fillText('Lv' + (GH.state.ownedC[c.n].lvl), sx, sy + px * 1.9 + 22);
      }
    }
  }

  // 町丁スプライト
  if (W.cam.scale >= 0.7 && W.townSprites.length) {
    const near = [];
    for (const t of W.townSprites) {
      const sx = W.sx(t.x), sy = W.sy(t.y);
      if (sx < -20 || sx > W.W + 20 || sy < -20 || sy > W.H + 20) continue;
      near.push([t, sx, sy, GH.dist(t.x, t.y, GH.state.px, GH.state.py)]);
      if (near.length > 2000) break;
    }
    near.sort((a, b) => a[3] - b[3]);
    for (const [t, sx, sy] of near.slice(0, W.dedicatedName ? 1500 : 1000)) {
      const r = Math.max(1.4, 2.2 * W.cam.scale * 0.8);
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fillStyle = t.rar === 'R' ? '#5fa863' : '#9aa8b4';
      ctx.fill();
      if (W.cam.scale >= 2.4) {
        ctx.font = '9px system-ui';
        ctx.fillStyle = 'rgba(35,45,40,.8)';
        ctx.fillText(t.name, sx, sy - r - 3);
      }
    }
  }

  // 遭遇候補の「!」
  if (W.encCandidate) {
    const sx = W.sx(W.encCandidate.x), sy = W.sy(W.encCandidate.y);
    ctx.font = '900 22px system-ui';
    ctx.fillStyle = '#e04b3a';
    ctx.fillText('!', sx, sy - 18);
  }

  // プレイヤー
  W.drawPlayer(ctx, W.sx(GH.state.px), W.sy(GH.state.py));

  // 昼夜
  W.drawDayNight(ctx);
  // 専用エリアバナー
  if (W.dedicatedName) {
    ctx.setTransform(W.dpr, 0, 0, W.dpr, 0, 0);
    ctx.font = '900 15px system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,250,235,.92)';
    const bw = ctx.measureText('🏙 ' + W.dedicatedName).width + 24;
    ctx.fillRect(W.W / 2 - bw / 2, 8, bw, 24);
    ctx.strokeStyle = '#a8873d'; ctx.lineWidth = 2;
    ctx.strokeRect(W.W / 2 - bw / 2, 8, bw, 24);
    ctx.fillStyle = '#5c4413';
    ctx.fillText('🏙 ' + W.dedicatedName, W.W / 2, 25);
    ctx.textAlign = 'left';
  }
  // ミニマップ
  W.renderMini();
};

W.mix = function (c1, c2, t) {
  const p = s => [parseInt(s.substr(1, 2), 16), parseInt(s.substr(3, 2), 16), parseInt(s.substr(5, 2), 16)];
  const a = p(c1), b = p(c2);
  return `rgb(${Math.round(GH.lerp(a[0], b[0], t))},${Math.round(GH.lerp(a[1], b[1], t))},${Math.round(GH.lerp(a[2], b[2], t))})`;
};

W.drawPlayer = function (ctx, x, y) {
  const s = W.cam.scale;
  const u = GH.clamp(s * 2.2, 5, 26); // マンの大きさ
  ctx.save();
  ctx.translate(x, y);
  // 影
  ctx.beginPath(); ctx.ellipse(0, u * 0.9, u * 0.7, u * 0.28, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fill();
  // 胴体
  ctx.beginPath();
  ctx.roundRect(-u * 0.38, -u * 0.25, u * 0.76, u * 0.95, u * 0.3);
  ctx.fillStyle = '#3d5a80'; ctx.fill();
  // 頭
  ctx.beginPath(); ctx.arc(0, -u * 0.62, u * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = '#f2d3b0'; ctx.fill();
  ctx.strokeStyle = 'rgba(60,40,30,.4)'; ctx.lineWidth = 1; ctx.stroke();
  // 目
  ctx.fillStyle = '#222';
  ctx.beginPath(); ctx.arc(-u * 0.15, -u * 0.66, u * 0.055, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(u * 0.15, -u * 0.66, u * 0.055, 0, Math.PI * 2); ctx.fill();
  // 称号
  if (GH.state.equipped && s >= 0.9) {
    ctx.font = `700 ${GH.clamp(9 + s, 10, 13)}px system-ui`;
    ctx.textAlign = 'center';
    const tw = ctx.measureText(GH.state.equipped).width;
    ctx.fillStyle = 'rgba(255,250,235,.92)';
    ctx.fillRect(-tw / 2 - 5, -u * 1.75, tw + 10, 15);
    ctx.strokeStyle = '#a8873d'; ctx.lineWidth = 1;
    ctx.strokeRect(-tw / 2 - 5, -u * 1.75, tw + 10, 15);
    ctx.fillStyle = '#5c4413';
    ctx.fillText(GH.state.equipped, 0, -u * 1.75 + 11);
  }
  ctx.restore();
};

W.dayPhase = function () {
  const d = new Date();
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 5 && h < 7) return { name: '朝', tint: 'rgba(255,190,130,.10)' };
  if (h >= 7 && h < 17) return { name: '昼', tint: null };
  if (h >= 17 && h < 19) return { name: '夕', tint: 'rgba(255,140,80,.14)' };
  if (h >= 19 && h < 21) return { name: '宵', tint: 'rgba(50,60,120,.20)' };
  return { name: '夜', tint: 'rgba(12,18,55,.36)' };
};
W.isNight = function () {
  const h = new Date().getHours();
  return h >= 21 || h < 5;
};

W.drawDayNight = function (ctx) {
  const ph = W.dayPhase();
  if (ph.tint) { ctx.fillStyle = ph.tint; ctx.fillRect(0, 0, W.W, W.H); }
};

W.renderMini = function () {
  const ctx = W.mctx;
  ctx.setTransform(W.dpr, 0, 0, W.dpr, 0, 0);
  ctx.clearRect(0, 0, 150, 168);
  ctx.fillStyle = '#8fb8cf';
  ctx.fillRect(0, 0, 150, 168);
  ctx.fillStyle = '#d8ddc8';
  ctx.fill(W.miniPath);
  // 訪問済みの都市
  const vis = new Set(GH.state.visited);
  ctx.fillStyle = 'rgba(70,90,70,.55)';
  for (let i = 0; i < GH.DATA.cities.length; i += 3) {
    const c = GH.DATA.cities[i];
    if (!vis.has(c.n)) continue;
    const [mx, my] = W.worldToMini(c.x, c.y);
    ctx.fillRect(mx - 0.7, my - 0.7, 1.4, 1.4);
  }
  // ハブ
  for (const h of (GH.state.hubs || [])) {
    const c = GH.DATA.byName[h];
    if (!c) continue;
    const [mx, my] = W.worldToMini(c.x, c.y);
    ctx.fillStyle = '#b03a2e';
    ctx.beginPath(); ctx.arc(mx, my, 1.8, 0, Math.PI * 2); ctx.fill();
  }
  // 自分
  const [mx, my] = W.worldToMini(GH.state.px, GH.state.py);
  ctx.fillStyle = '#e04b3a';
  ctx.beginPath(); ctx.arc(mx, my, 3, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke();
};

// 指定地点へ移動（タクシー・バス・ファストトラベル）
W.jumpTo = function (x, y) {
  GH.state.px = x; GH.state.py = y;
  W.cam.x = x; W.cam.y = y;
  W.townSprites = []; W.townPref = null;
  GH.save();
};