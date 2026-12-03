// ui.js — メニュー・図鑑・編成・称号・移動・ガチャの各画面
'use strict';
var GH = window.GH;
GH.ui = {};
const U = GH.ui;

/* ---------- 汎用モーダル ---------- */
U.closeAll = function () {
  document.querySelectorAll('.gh-modal').forEach(e => e.remove());
};
U.modal = function (title, bodyHTML, wide) {
  U.closeAll();
  const m = document.createElement('div');
  m.className = 'gh-modal' + (wide ? ' wide' : '');
  m.innerHTML = `<div class="gh-modal-head"><h2>${title}</h2><button class="gh-modal-close">とじる</button></div><div class="gh-modal-body"></div>`;
  m.querySelector('.gh-modal-body').innerHTML = bodyHTML;
  document.body.appendChild(m);
  m.querySelector('.gh-modal-close').onclick = () => { m.remove(); U.refreshHUD(); };
  m.addEventListener('click', e => { if (e.target === m) { m.remove(); U.refreshHUD(); } });
  return m.querySelector('.gh-modal-body');
};

/* ---------- 形状サムネイル ---------- */
U.shapeSVG = function (name, size, color) {
  const rings = GH.shapeNorm(name);
  if (!rings) return `<svg width="${size}" height="${size}" viewBox="-1.2 -1.2 2.4 2.4"><circle r="0.9" fill="${color || '#8fa3b8'}" opacity=".8"/></svg>`;
  let d = '';
  for (const ring of rings) {
    ring.forEach(([x, y], i) => { d += (i === 0 ? 'M' : 'L') + x.toFixed(3) + ' ' + (-y).toFixed(3); });
    d += 'Z';
  }
  return `<svg width="${size}" height="${size}" viewBox="-1.2 -1.2 2.4 2.4"><path d="${d}" fill="${color || '#8fa3b8'}" stroke="rgba(40,50,45,.6)" stroke-width="0.05"/></svg>`;
};

/* ---------- HUD ---------- */
U.refreshHUD = function () {
  const s = GH.state;
  const set = (id, v) => { const e = GH.el(id); if (e) e.textContent = v; };
  set('hud-coins', GH.fmt(s.coins));
  set('hud-frags', GH.fmt(s.frags));
  set('hud-tickets', GH.fmt(s.tickets));
  set('hud-pref', GH.world._lastPref || '');
  const ph = GH.world.dayPhase();
  set('hud-time', ph.name);
  set('hud-title', s.equipped || '（称号なし）');
};

/* ---------- スキル説明 ---------- */
U.skillDesc = function (name) {
  const sk = GH.DATA.skills;
  const d = (sk.USK[name] || sk.TSK[name] || sk.DEFS[name]);
  if (d) return d.d;
  return 'その土地の名物を使った基本の必殺。地形を投げて相手を打つ。';
};

/* ---------- メニュー ---------- */
U.openMenu = function () {
  const s = GH.state;
  const body = `
  <div class="gh-menu-status">
    <div><b>コイン</b> ${GH.fmt(s.coins)}</div>
    <div><b>かけら</b> ${GH.fmt(s.frags)}</div>
    <div><b>ガチャ券</b> ${GH.fmt(s.tickets)}</div>
    <div><b>勝利</b> ${GH.fmt(s.stats.win)}　<b>敗北</b> ${GH.fmt(s.stats.loss)}　<b>県完成証</b> ${Object.keys(s.certs || {}).length}/47</div>
    <div><b>市区町村所持</b> ${GH.fmt(GH.ownCityCount())} / ${GH.fmt(GH.DATA.cities.length)}</div>
    <div><b>町丁所持</b> ${GH.fmt(GH.ownTownCount())}</div>
    <div><b>称号</b> ${GH.fmt(s.titles.length)} / ${GH.fmt(GH.DATA.titles.length)}</div>
    <div><b>訪問済み市区町村</b> ${GH.fmt(s.visited.length)}</div>
    <div><b>車（高速道路用）</b> ${s.hasCar ? '所持済み' : '未所持'}</div>
  </div>
  <div class="gh-menu-btns">
    ${s.hasCar ? '' : '<button class="btn" id="m-buy-car">車を購入（300コイン）</button>'}
    <button class="btn" id="m-zukan">図鑑</button>
    <button class="btn" id="m-team">編成</button>
    <button class="btn" id="m-titles">称号</button>
    <button class="btn" id="m-transport">移動（タクシー・バス・新幹線）</button>
    <button class="btn" id="m-gacha">ガチャ</button>
    <button class="btn" id="m-online">オンライン対戦</button>
    <button class="btn" id="m-save">セーブ</button>
    <button class="btn danger" id="m-reset">データ消去</button>
  </div>
  <p class="gh-note">この作品は「都道府県＆市区町村バトラー」の完全新作プロトタイプです。データ資産（市区町村・町丁・形・統計）は元ゲームの公開 assets を再利用しています。設計書: リポジトリ直下の「設計書.md」。</p>`;
  const m = U.modal('メニュー', body);
  const buyCarBtn = m.querySelector('#m-buy-car');
  if (buyCarBtn) {
    buyCarBtn.onclick = () => {
      if (s.coins < 300) { GH.toast('コインが足りません（300コイン必要）'); return; }
      s.coins -= 300;
      s.hasCar = true;
      GH.save();
      U.refreshHUD();
      GH.toast('「車」を購入しました！高速道路（有料）を利用できます');
      U.openMenu();
    };
  }
  m.querySelector('#m-zukan').onclick = () => U.openZukan('市');
  m.querySelector('#m-team').onclick = () => U.openTeam();
  m.querySelector('#m-titles').onclick = () => U.openTitles();
  m.querySelector('#m-transport').onclick = () => U.openTransport();
  m.querySelector('#m-gacha').onclick = () => U.openGacha();
  m.querySelector('#m-online').onclick = () => { if (GH.online) GH.online.openLobby(); else GH.toast('オンライン対戦を読み込めませんでした'); };
  m.querySelector('#m-save').onclick = () => { GH.save(); GH.toast('セーブしました'); };
  m.querySelector('#m-reset').onclick = () => {
    if (confirm('セーブデータを消去して最初からやり直します。よいですか?')) {
      localStorage.removeItem(GH.SAVE_KEY);
      location.reload();
    }
  };
};

/* ---------- 図鑑 ---------- */
U.openZukan = function (tab) {
  const s = GH.state;
  const body = `
  <div class="gh-tabs" id="zk-tabs">
    <button data-t="市" class="${tab === '市' ? 'on' : ''}">市区町村</button>
    <button data-t="町丁" class="${tab === '町丁' ? 'on' : ''}">町丁</button>
    <button data-t="島" class="${tab === '島' ? 'on' : ''}">島</button>
  </div>
  <div id="zk-content"></div>`;
  const m = U.modal('図鑑', body, true);
  const render = t => {
    m.querySelectorAll('#zk-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    const c = m.querySelector('#zk-content');
    if (t === '市') U.zukanCities(c);
    else if (t === '町丁') U.zukanTowns(c);
    else U.zukanIslands(c);
  };
  m.querySelectorAll('#zk-tabs button').forEach(b => b.onclick = () => render(b.dataset.t));
  render(tab || '市');
};

U.zukanCities = function (box) {
  const s = GH.state;
  const prefs = ['（すべて）', ...GH.DATA.pref];
  let html = `<div class="gh-zk-ctl">
    <select id="zk-pref">${prefs.map(p => `<option>${p}</option>`).join('')}</select>
    <input id="zk-search" placeholder="名前検索" />
    <label><input type="checkbox" id="zk-owned" /> 所持のみ</label>
  </div><div id="zk-list" class="gh-list"></div><div id="zk-more"></div>`;
  box.innerHTML = html;
  let limit = 200;
  const draw = () => {
    const pf = box.querySelector('#zk-pref').value;
    const q = box.querySelector('#zk-search').value.trim();
    const ownedOnly = box.querySelector('#zk-owned').checked;
    const list = GH.DATA.cities.filter(c =>
      (pf === '（すべて）' || c.p === pf) &&
      (!q || c.n.includes(q)) &&
      (!ownedOnly || s.ownedC[c.n]));
    const shown = list.slice(0, limit);
    box.querySelector('#zk-list').innerHTML = shown.map(c => {
      const own = s.ownedC[c.n];
      return `<div class="gh-row" data-n="${GH.esc(c.n)}">
        <span class="gh-rar" style="color:${GH.rarColor[c.rar]}">${c.rar}</span>
        <span class="gh-row-n">${GH.esc(c.n)}</span>
        <span class="gh-row-p">${GH.esc(c.p)}</span>
        <span class="gh-row-s">${own ? 'Lv' + own.lvl : (GH.world._lastPref === c.p ? '' : '')}</span>
      </div>`;
    }).join('') || '<p class="gh-note">該当なし</p>';
    box.querySelector('#zk-more').innerHTML = list.length > limit ? `<button class="btn" id="zk-morebtn">もっと見る</button>` : '';
    const mb = box.querySelector('#zk-morebtn');
    if (mb) mb.onclick = () => { limit += 200; draw(); };
    box.querySelectorAll('.gh-row').forEach(r => r.onclick = () => U.cityDetail(r.dataset.n));
  };
  box.querySelector('#zk-pref').onchange = () => { limit = 200; draw(); };
  box.querySelector('#zk-search').oninput = () => { limit = 200; draw(); };
  box.querySelector('#zk-owned').onchange = () => { limit = 200; draw(); };
  draw();
};

U.cityDetail = function (name) {
  const c = GH.DATA.byName[name];
  if (!c) return;
  const own = GH.state.ownedC[name];
  const visited = GH.state.visited.includes(name);
  const body = `
  <div class="gh-detail">
    <div class="gh-detail-shape">${U.shapeSVG(name, 150, GH.rarColor[c.rar])}</div>
    <div>
      <h3>${GH.esc(c.n)} <small style="color:${GH.rarColor[c.rar]}">${c.rar}</small></h3>
      <p>${GH.esc(c.p)}${c.lake ? '（湖）' : ''}</p>
      <p>必殺: <b>${GH.esc(c.skill)}</b><br><small>${GH.esc(U.skillDesc(c.n))}</small></p>
      <p>HP ${c.hp}　攻撃 ${c.atk}　防御 ${c.def}　速度 ${c.spd}</p>
      ${c.pop ? `<p>人口 ${GH.fmt(c.pop)}　面積 ${c.area} km²<br><small>令和2年国勢調査（2020年10月1日基準）</small></p>` : ''}
      <p>${own ? `所持中: Lv${own.lvl}（経験値 ${own.exp}/${GH.expNeed(own.lvl)}）` : '未所持'}${visited ? '・訪問済み' : ''}</p>
    </div>
  </div>`;
  U.modal('図鑑 — ' + GH.esc(c.n), body);
};

U.zukanTowns = function (box) {
  const s = GH.state;
  const pref = GH.world._lastPref || GH.DATA.pref[0];
  const code = String(GH.DATA.pref.indexOf(pref) + 1).padStart(2, '0');
  box.innerHTML = `<p class="gh-note">現在の都道府県: <b>${GH.esc(pref)}</b>（町丁は移動した県から順に読み込まれます）</p>
    <div id="zk-town-content"></div>`;
  const inner = box.querySelector('#zk-town-content');
  GH.loadTowns(code).then(rows => {
    const rowMap = {};
    for (const r of rows) rowMap[r[0]] = r;
    const ownedHere = Object.keys(s.ownedT).filter(id => rowMap[id]);
    inner.innerHTML = `<p>この県の町丁: ${GH.fmt(rows.length)}体　／　所持: ${GH.fmt(ownedHere.length)}体</p>
      <div class="gh-list" id="zk-town-list"></div>`;
    const list = inner.querySelector('#zk-town-list');
    list.innerHTML = ownedHere.slice(0, 300).map(id => {
      const row = rowMap[id];
      const own = s.ownedT[id];
      const rar = GH.hash(own.name || row[1]) % 10 === 0 ? 'R' : 'N';
      return `<div class="gh-row"><span class="gh-rar" style="color:${GH.rarColor[rar]}">${rar}</span><span class="gh-row-n">${GH.esc(own.name || row[1])}</span><span class="gh-row-s">Lv${own.lvl}</span></div>`;
    }).join('') || '<p class="gh-note">まだ町丁を所持していません。町丁と出会ってガチャを引くと手に入ります。</p>';
  });
};

U.zukanIslands = function (box) {
  let limit = 200;
  const draw = () => {
    box.innerHTML = `<p class="gh-note">島は設計書の決定により訪問対象外（図鑑のみ）です。全 ${GH.fmt(GH.DATA.islands.length)} 体。</p>
      <div class="gh-list" id="isl-list"></div><div id="isl-more"></div>`;
    const list = GH.DATA.islands.slice(0, limit);
    box.querySelector('#isl-list').innerHTML = list.map(e =>
      `<div class="gh-row"><span class="gh-rar" style="color:${GH.rarColor[e.rar] || '#888'}">${e.rar || '-'}</span><span class="gh-row-n">${GH.esc(e.n)}</span><span class="gh-row-p">${GH.esc(e.p || '')}</span><span class="gh-row-s">${e.area ? e.area + ' km²' : ''}</span></div>`).join('');
    box.querySelector('#isl-more').innerHTML = GH.DATA.islands.length > limit ? '<button class="btn" id="isl-morebtn">もっと見る</button>' : '';
    const b = box.querySelector('#isl-morebtn');
    if (b) b.onclick = () => { limit += 200; draw(); };
  };
  draw();
};

/* ---------- 編成 ---------- */
U.openTeam = function () {
  const s = GH.state;
  const body = `
  <div id="team-slots" class="gh-team-slots"></div>
  <div class="gh-tabs" id="tm-tabs"><button data-t="c" class="on">市区町村</button><button data-t="t">町丁</button></div>
  <input id="tm-search" placeholder="名前検索" />
  <div class="gh-list" id="tm-list"></div>`;
  const m = U.modal('編成（最大3体）', body, true);
  let tab = 'c';
  const drawSlots = () => {
    const slots = m.querySelector('#team-slots');
    slots.innerHTML = [0, 1, 2].map(i => {
      const key = s.team[i];
      const c = key ? GH.getChar(key) : null;
      return `<div class="gh-slot ${c ? 'on' : ''}" data-i="${i}">${c ?
        `${U.shapeSVG(key.startsWith('c:') ? key.slice(2) : (GH.findTownRow(key.slice(2)) || [null, c.name])[1], 44, GH.rarColor[c.rar])}<b>${GH.esc(c.name)}</b><small>Lv${c.lvl} ${c.rar}</small><button class="gh-slot-del">×</button>` :
        '<small>から</small>'}</div>`;
    }).join('');
    slots.querySelectorAll('.gh-slot-del').forEach(b => b.onclick = e => {
      const i = +e.target.closest('.gh-slot').dataset.i;
      s.team.splice(i, 1); GH.save(); drawSlots();
    });
  };
  const drawList = () => {
    const q = m.querySelector('#tm-search').value.trim();
    const list = m.querySelector('#tm-list');
    let html = '';
    if (tab === 'c') {
      const owned = Object.keys(s.ownedC).map(n => GH.cityChar(n)).filter(c => c && (!q || c.name.includes(q)));
      owned.sort((a, b) => GH.rarRank[b.rar] - GH.rarRank[a.rar] || b.lvl - a.lvl);
      html = owned.map(c => {
        const on = s.team.includes('c:' + c.name);
        return `<div class="gh-row ${on ? 'on' : ''}" data-k="c:${GH.esc(c.name)}">
          <span class="gh-rar" style="color:${GH.rarColor[c.rar]}">${c.rar}</span>
          <span class="gh-row-n">${GH.esc(c.name)}</span><span class="gh-row-p">${GH.esc(c.pref)}</span>
          <span class="gh-row-s">Lv${c.lvl} ${on ? '編成中' : ''}</span></div>`;
      }).join('') || '<p class="gh-note">所持している市区町村がありません。ガチャを引きましょう。</p>';
    } else {
      const owned = Object.keys(s.ownedT).map(id => GH.townChar(id)).filter(c => c && (!q || c.name.includes(q)));
      owned.sort((a, b) => b.lvl - a.lvl);
      html = owned.map(c => {
        const on = s.team.includes('t:' + c.id);
        return `<div class="gh-row ${on ? 'on' : ''}" data-k="t:${GH.esc(c.id)}">
          <span class="gh-rar" style="color:${GH.rarColor[c.rar]}">${c.rar}</span>
          <span class="gh-row-n">${GH.esc(c.name)}</span><span class="gh-row-p">${GH.esc(c.parent || '')}</span>
          <span class="gh-row-s">Lv${c.lvl} ${on ? '編成中' : ''}</span></div>`;
      }).join('') || '<p class="gh-note">所持している町丁がありません。</p>';
    }
    list.innerHTML = html;
    list.querySelectorAll('.gh-row').forEach(r => r.onclick = () => {
      const k = r.dataset.k;
      const i = s.team.indexOf(k);
      if (i >= 0) s.team.splice(i, 1);
      else {
        if (s.team.length >= 3) { GH.toast('編成は最大3体です'); return; }
        s.team.push(k);
      }
      GH.save(); drawSlots(); drawList();
    });
  };
  m.querySelectorAll('#tm-tabs button').forEach(b => b.onclick = () => {
    tab = b.dataset.t;
    m.querySelectorAll('#tm-tabs button').forEach(x => x.classList.toggle('on', x === b));
    drawList();
  });
  m.querySelector('#tm-search').oninput = drawList;
  drawSlots(); drawList();
};

/* ---------- 称号 ---------- */
U.openTitles = function () {
  const s = GH.state;
  const cats = ['すべて', '旅', '探検', '収集', '戦い', '育成'];
  let cat = 'すべて';
  const body = `
  <p>装備中の称号: <b id="ti-equipped">${GH.esc(s.equipped || 'なし')}</b></p>
  <div class="gh-tabs" id="ti-tabs">${cats.map(c => `<button data-c="${c}" class="${c === cat ? 'on' : ''}">${c}</button>`).join('')}</div>
  <div class="gh-list" id="ti-list"></div>`;
  const m = U.modal('称号', body, true);
  const draw = () => {
    const owned = new Set(s.titles);
    const list = GH.DATA.titles.filter(t => cat === 'すべて' || t.cat === cat);
    const box = m.querySelector('#ti-list');
    box.innerHTML = list.map(t => {
      const [cur, max] = GH.titleProgress(t);
      const has = owned.has(t.id);
      const rew = t.reward ? [t.reward.coins && `コイン${t.reward.coins}`, t.reward.frags && `かけら${t.reward.frags}`, t.reward.tickets && `券${t.reward.tickets}`].filter(Boolean).join('・') : '';
      const eff = t.effect ? [t.effect.taxiDisc && `タクシー${t.effect.taxiDisc * 100}%割引`, t.effect.busDisc && `バス${t.effect.busDisc * 100}%割引`, t.effect.teleportPref && `${t.effect.teleportPref}へファストトラベル`] : null;
      return `<div class="gh-row ti ${has ? 'own' : ''}">
        <div class="ti-main">
          <b>${GH.esc(t.name)}</b> <small class="ti-cat">${t.cat}・ランク${'銅銀金'[t.rank - 1] || t.rank}</small>
          ${s.equipped === t.name ? '<span class="ti-eq">装備中</span>' : ''}
          <div>${GH.esc(t.desc)}</div>
          <div class="ti-bar"><div style="width:${Math.round(cur / max * 100)}%"></div></div>
          <small>${GH.fmt(cur)} / ${GH.fmt(max)}${rew ? '　報酬: ' + rew : ''}${eff ? '　効果: ' + eff.filter(Boolean).join('・') : ''}</small>
        </div>
        ${has ? `<button class="btn ti-equip" data-n="${GH.esc(t.name)}">${s.equipped === t.name ? '外す' : '装備'}</button>` : ''}
      </div>`;
    }).join('');
    box.querySelectorAll('.ti-equip').forEach(b => b.onclick = () => {
      const n = b.dataset.n;
      s.equipped = s.equipped === n ? null : n;
      GH.save(); U.refreshHUD(); draw();
    });
  };
  m.querySelectorAll('#ti-tabs button').forEach(b => b.onclick = () => {
    cat = b.dataset.c;
    m.querySelectorAll('#ti-tabs button').forEach(x => x.classList.toggle('on', x === b));
    draw();
  });
  draw();
};

/* ---------- 移動 ---------- */
U.HUBS = [
  { city: '札幌市中央区', label: '札幌' },
  { city: '仙台市青葉区', label: '仙台' },
  { city: '千代田区', label: '東京' },
  { city: '名古屋市中村区', label: '名古屋' },
  { city: '京都市上京区', label: '京都' },
  { city: '大阪市北区', label: '大阪' },
  { city: '広島市中区', label: '広島' },
  { city: '福岡市博多区', label: '福岡' },
  { city: '松山市', label: '松山' },
];

U.openTransport = function () {
  const s = GH.state;
  const eff = GH.titleEffects();
  const pref = GH.world._lastPref || '';
  let tab = 'タクシー';
  const body = `
  <div class="gh-tabs" id="tr-tabs">
    <button data-t="タクシー" class="on">タクシー</button>
    <button data-t="バス">夜行バス・長距離</button>
    <button data-t="新幹線">新幹線</button>
    <button data-t="速達">ファストトラベル</button>
  </div>
  <div id="tr-content"></div>`;
  const m = U.modal(`移動 — 現在地: ${GH.esc(pref || '不明')}`, body, true);
  const draw = () => {
    const box = m.querySelector('#tr-content');
    if (tab === 'タクシー') {
      const here = GH.DATA.cities.filter(c => c.p === pref).sort((a, b) =>
        Math.hypot(a.x - s.px, a.y - s.py) - Math.hypot(b.x - s.px, b.y - s.py)).slice(0, 12);
      box.innerHTML = `<p class="gh-note">エリア内の短距離移動。運賃は距離に応じてコインで支払います。${eff.taxiDisc ? `（称号で${eff.taxiDisc * 100}%割引）` : ''}</p>
      <div class="gh-list">${here.map(c => {
        const d = Math.hypot(c.x - s.px, c.y - s.py);
        const fare = Math.ceil((5 + d / 40) * (1 - eff.taxiDisc));
        return `<div class="gh-row"><span class="gh-row-n">${GH.esc(c.n)}</span><span class="gh-row-p">${GH.fmt(Math.round(d))} 単位</span><span class="gh-row-s">${fare}コイン <button class="btn mini" data-c="${GH.esc(c.n)}">乗る</button></span></div>`;
      }).join('')}</div>`;
      box.querySelectorAll('.btn.mini').forEach(b => b.onclick = () => {
        const c = GH.DATA.byName[b.dataset.c];
        const d = Math.hypot(c.x - s.px, c.y - s.py);
        const fare = Math.ceil((5 + d / 40) * (1 - eff.taxiDisc));
        if (s.coins < fare) { GH.toast('コインが足りません'); return; }
        s.coins -= fare; s.stats.taxiRides++;
        GH.world.jumpTo(c.x, c.y);
        m.remove(); U.refreshHUD(); GH.checkTitles();
        GH.toast(`タクシーで${c.n}へ（${fare}コイン）`);
      });
    } else if (tab === 'バス') {
      const night = GH.world.isNight();
      box.innerHTML = `<p class="gh-note">主要ハブを結ぶ長距離バス。夜（21時〜5時）は${night ? '<b>夜間料金</b>が適用中: 30%割引' : '21時〜5時の乗車で30%割引'}。${eff.busDisc ? `称号でさらに${eff.busDisc * 100}%割引。` : ''}</p>
      <div class="gh-list">${U.HUBS.map(h => {
        const c = GH.DATA.byName[h.city];
        if (!c) return '';
        if (Math.hypot(c.x - s.px, c.y - s.py) < 1) return '';
        const d = Math.hypot(c.x - s.px, c.y - s.py);
        let fare = Math.ceil((20 + d / 100) * (1 - eff.busDisc));
        if (night) fare = Math.ceil(fare * 0.7);
        return `<div class="gh-row"><span class="gh-row-n">${h.label}</span><span class="gh-row-p">${GH.esc(h.city)}</span><span class="gh-row-s">${fare}コイン <button class="btn mini" data-h="${GH.esc(h.city)}">乗る</button></span></div>`;
      }).join('')}</div>`;
      box.querySelectorAll('.btn.mini').forEach(b => b.onclick = () => {
        const h = U.HUBS.find(x => x.city === b.dataset.h);
        const c = GH.DATA.byName[h.city];
        const d = Math.hypot(c.x - s.px, c.y - s.py);
        let fare = Math.ceil((20 + d / 100) * (1 - eff.busDisc));
        if (GH.world.isNight()) fare = Math.ceil(fare * 0.7);
        if (s.coins < fare) { GH.toast('コインが足りません'); return; }
        s.coins -= fare; s.stats.busRides++;
        const wasNight = GH.world.isNight();
        if (wasNight) s.stats.busNight++;
        m.remove();
        U.busRide(h.label, c, () => {
          if (wasNight) GH.toast(`夜行バスで${h.label}に到着しました`);
          else GH.toast(`${h.label}に到着しました`);
          U.refreshHUD(); GH.checkTitles();
        });
      });
    } else if (tab === '新幹線') {
      const night = GH.world.isNight();
      if (night) {
        box.innerHTML = '<p class="gh-note">新幹線は深夜は運転していません（5時〜22時）。この時間帯は<b>夜行バス</b>をご利用ください。</p>';
      } else {
        box.innerHTML = `<p class="gh-note">昼の長距離移動。夜行バスより割高ですが、その場で到着します。運賃は距離に応じてコインで支払います。</p>
        <div class="gh-list">${U.HUBS.map(h => {
          const c = GH.DATA.byName[h.city];
          if (!c) return '';
          const d = Math.hypot(c.x - s.px, c.y - s.py);
          if (d < 1) return '';
          const fare = Math.ceil((80 + d / 30) * (1 - eff.busDisc));
          return `<div class="gh-row"><span class="gh-row-n">${h.label}</span><span class="gh-row-p">${GH.esc(h.city)}</span><span class="gh-row-s">${fare}コイン <button class="btn mini" data-h="${GH.esc(h.city)}">乗る</button></span></div>`;
        }).join('')}</div>`;
        box.querySelectorAll('.btn.mini').forEach(b => b.onclick = () => {
          const h = U.HUBS.find(x => x.city === b.dataset.h);
          const c = GH.DATA.byName[h.city];
          const d = Math.hypot(c.x - s.px, c.y - s.py);
          const fare = Math.ceil((80 + d / 30) * (1 - eff.busDisc));
          if (s.coins < fare) { GH.toast('コインが足りません'); return; }
          s.coins -= fare; s.stats.shinkansen = (s.stats.shinkansen || 0) + 1;
          m.remove(); GH.world.jumpTo(c.x, c.y); U.refreshHUD(); GH.checkTitles();
          if (!GH.state.hubs.includes(c.n)) { GH.state.hubs.push(c.n); GH.save(); }
          GH.toast(`🚄 新幹線で${h.label}に到着しました（${fare}コイン）`);
        });
      }
    } else {
      const unlocked = [];
      for (const h of U.HUBS) if ((s.hubs || []).includes(h.city)) unlocked.push({ label: h.label + '（訪問済みハブ）', city: h.city });
      for (const p in eff.teleports) {
        const cs = GH.DATA.cities.filter(c => c.p === p && c.pop);
        cs.sort((a, b) => (b.pop || 0) - (a.pop || 0));
        if (cs[0]) unlocked.push({ label: `${p}（制覇）`, city: cs[0].n });
      }
      box.innerHTML = unlocked.length ? `<p class="gh-note">訪れたハブと、制覇称号で解放された県です。無料で移動できます。</p>
      <div class="gh-list">${unlocked.map(u => `<div class="gh-row"><span class="gh-row-n">${GH.esc(u.label)}</span><span class="gh-row-s"><button class="btn mini" data-c="${GH.esc(u.city)}">移動</button></span></div>`).join('')}</div>`
        : '<p class="gh-note">まだ解放地点がありません。バスでハブを訪れると解放されます。</p>';
      box.querySelectorAll('.btn.mini').forEach(b => b.onclick = () => {
        const c = GH.DATA.byName[b.dataset.c];
        m.remove(); GH.world.jumpTo(c.x, c.y); U.refreshHUD();
        GH.toast(`${c.n}へ移動しました`);
      });
    }
  };
  m.querySelectorAll('#tr-tabs button').forEach(b => b.onclick = () => {
    tab = b.dataset.t;
    m.querySelectorAll('#tr-tabs button').forEach(x => x.classList.toggle('on', x === b));
    draw();
  });
  draw();
};

// バスの乗車演出（就寝して朝に到着）
U.busRide = function (label, city, done) {
  const ov = document.createElement('div');
  ov.className = 'gh-bus';
  ov.innerHTML = `<div class="gh-bus-inner"><div class="gh-bus-step">🚌 乗車しました</div><div class="gh-bus-step" style="opacity:0">💤 車内ではぐっすり…</div><div class="gh-bus-step" style="opacity:0">🌅 朝です。${GH.esc(label)}に到着!</div></div>`;
  document.body.appendChild(ov);
  const steps = ov.querySelectorAll('.gh-bus-step');
  setTimeout(() => { steps[1].style.opacity = 1; }, 900);
  setTimeout(() => { steps[2].style.opacity = 1; }, 2200);
  setTimeout(() => {
    GH.world.jumpTo(city.x, city.y);
    if (!GH.state.hubs.includes(city.n)) GH.state.hubs.push(city.n);
    ov.remove();
    done && done();
  }, 3400);
};

/* ---------- ガチャ ---------- */
U.RATES = [['N', 55], ['R', 33], ['SR', 10], ['SSR', 2]];
U.FRAG_BACK = { N: 1, R: 3, SR: 10, SSR: 30 };
U.pickRarity = function () {
  let r = Math.random() * 100, acc = 0;
  for (const [rar, p] of U.RATES) { acc += p; if (r < acc) return rar; }
  return 'N';
};
U.openGacha = function () {
  const s = GH.state;
  let tab = '市区町村';
  const body = `
  <div class="gh-tabs" id="ga-tabs"><button data-t="市区町村" class="on">市区町村ガチャ</button><button data-t="町丁">町丁ガチャ</button></div>
  <div id="ga-content"></div>`;
  const m = U.modal(`ガチャ — コイン ${GH.fmt(s.coins)} / かけら ${GH.fmt(s.frags)} / 券 ${GH.fmt(s.tickets)}`, body, true);
  const pools = {};
  for (const c of GH.DATA.cities) (pools[c.rar] = pools[c.rar] || []).push(c.n);
  const draw = () => {
    const box = m.querySelector('#ga-content');
    if (tab === '市区町村') {
      box.innerHTML = `
      <p class="gh-note">確率: N 55% / R 33% / SR 10% / SSR 2%。10連はSR以上が1体確定。重複はかけらに換算されます（N:1 R:3 SR:10 SSR:30）。</p>
      <div class="gh-gacha-btns">
        <button class="btn" id="ga1">1回引く（100コイン）</button>
        <button class="btn" id="ga10">10連（900コイン）</button>
        <button class="btn" id="gat" ${s.tickets > 0 ? '' : 'disabled'}>券で1回（残り${s.tickets}）</button>
      </div>
      <div class="gh-results" id="ga-results"></div>`;
      const pull = n => {
        const res = [];
        for (let i = 0; i < n; i++) {
          let rar = U.pickRarity();
          res.push(rar);
        }
        if (n >= 10 && !res.some(r => r === 'SR' || r === 'SSR')) res[n - 1] = 'SR';
        return res;
      };
      const spend = (kind, cost) => {
        if (kind === 'coins') { if (s.coins < cost) { GH.toast('コインが足りません'); return false; } s.coins -= cost; }
        if (kind === 'ticket') { if (s.tickets < 1) { GH.toast('券がありません'); return false; } s.tickets--; }
        return true;
      };
      const run = (kind, n) => {
        if (!spend(kind, kind === 'coins' ? (n === 10 ? 900 : 100) : 0)) return;
        s.stats.pulls += n;
        const rars = pull(n);
        const box2 = m.querySelector('#ga-results');
        box2.innerHTML = '';
        let anySSR = false;
        rars.forEach((rar, i) => {
          const pool = pools[rar] || pools['N'];
          const name = pool[Math.floor(Math.random() * pool.length)];
          const isNew = !s.ownedC[name];
          if (isNew) {
            s.ownedC[name] = { lvl: 1, exp: 0 };
            if (rar !== 'N') s.flags[rar] = (s.flags[rar] || 0) + 1;
            GH.checkCerts();
          } else {
            GH.gain('frags', U.FRAG_BACK[rar]);
          }
          if (rar === 'SSR') anySSR = true;
          setTimeout(() => {
            if (!box2.isConnected) return; // 画面を閉じたら更新しない
            box2.innerHTML += `<div class="gh-result ${rar.toLowerCase()} ${isNew ? 'new' : ''}">
              ${U.shapeSVG(name, 54, GH.rarColor[rar])}
              <b>${GH.esc(name)}</b><small>${rar}${isNew ? ' NEW' : '（かけら+' + U.FRAG_BACK[rar] + '）'}</small></div>`;
            if (i === rars.length - 1) {
              GH.save(); GH.checkTitles(); U.refreshHUD();
              const mm = box2.closest('.gh-modal');
              const head = mm && mm.querySelector('.gh-modal-head h2');
              if (head) head.textContent = `ガチャ — コイン ${GH.fmt(s.coins)} / かけら ${GH.fmt(s.frags)} / 券 ${GH.fmt(s.tickets)}`;
            }
          }, i * 120);
        });
        if (anySSR) { document.body.classList.add('ssr-flash'); setTimeout(() => document.body.classList.remove('ssr-flash'), 900); }
      };
      box.querySelector('#ga1').onclick = () => run('coins', 1);
      box.querySelector('#ga10').onclick = () => run('coins', 10);
      box.querySelector('#gat').onclick = () => run('ticket', 1);
    } else {
      const pref = GH.world._lastPref;
      box.innerHTML = `<p class="gh-note">現在の県（${GH.esc(pref || '不明')}）の町丁から1体抽選します。30コイン/回。重複はかけら+1。</p>
      <div class="gh-gacha-btns"><button class="btn" id="gt1">1回引く（30コイン）</button></div>
      <div class="gh-results" id="gt-results"></div>`;
      box.querySelector('#gt1').onclick = () => {
        if (!pref) { GH.toast('県を特定できません'); return; }
        if (s.coins < 30) { GH.toast('コインが足りません'); return; }
        const code = String(GH.DATA.pref.indexOf(pref) + 1).padStart(2, '0');
        GH.loadTowns(code).then(rows => {
          if (!rows.length) { GH.toast('この県の町丁データがありません'); return; }
          s.coins -= 30; s.stats.pulls++;
          const row = rows[Math.floor(Math.random() * rows.length)];
          const [id, name, cidx] = row;
          const isNew = !s.ownedT[id];
          if (isNew) s.ownedT[id] = { lvl: 1, exp: 0, name, pref };
          else GH.gain('frags', 1);
          const rar = GH.hash(name) % 10 === 0 ? 'R' : 'N';
          const box2 = m.querySelector('#gt-results');
          box2.innerHTML = `<div class="gh-result ${rar.toLowerCase()} ${isNew ? 'new' : ''}">
            <div class="gh-result-dot" style="background:${rar === 'R' ? '#5fa863' : '#9aa8b4'}"></div>
            <b>${GH.esc(name)}</b><small>${rar}${isNew ? ' NEW' : '（かけら+1）'}</small></div>`;
          GH.save(); GH.checkTitles(); U.refreshHUD();
        });
      };
    }
  };
  m.querySelectorAll('#ga-tabs button').forEach(b => b.onclick = () => {
    tab = b.dataset.t;
    m.querySelectorAll('#ga-tabs button').forEach(x => x.classList.toggle('on', x === b));
    draw();
  });
  draw();
};