// online.js — Supabase によるオンライン対戦（非同期・決定論的シミュレーション）
// 仕組み: チームと乱数シードをテーブル gh_online_battles に投稿する。
// 相手が見つかったら同じシードで両者が同じ自動戦闘を計算し、結果を投稿して照合する。
'use strict';
const GH = window.GH;

GH.online = {
  URL: 'https://vqyiulwqdfqqpkkzunbe.supabase.co',
  KEY: 'sb_publishable_mMsGDCjjGFTvOlLywN6pyw_0VGH3BUi', // 公開可能キー（クライアント埋め込み用）
  TABLE: 'gh_online_battles',
  pollTimer: null,
};
const O = GH.online;

// ---- ユーティリティ ----
O.rest = async function (method, query, body) {
  const res = await fetch(O.URL + '/rest/v1/' + O.TABLE + (query || ''), {
    method,
    headers: {
      apikey: O.KEY,
      Authorization: 'Bearer ' + O.KEY,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error('Supabase ' + res.status + ': ' + t.slice(0, 120));
  }
  const txt = await res.text();
  return txt ? JSON.parse(txt) : null;
};

// 自分の表示名（初回だけ発行して保存）
O.myName = function () {
  const s = GH.state;
  if (!s.onlineId) s.onlineId = '旅人' + (1000 + (GH.hash(String(Date.now()) + String(Math.random())) % 9000));
  return s.onlineId;
};
O.myTitleName = function () {
  const t = GH.DATA.titles.find(x => x.id === GH.state.equipped);
  return t ? t.name : '称号なし';
};

// チーム → 直列化（決定論的シミュレーション用に数値だけ持つ）
O.packTeam = function () {
  const s = GH.state;
  let team = (s.team || []).map(GH.getChar).filter(Boolean);
  if (!team.length) {
    const all = [...Object.keys(s.ownedC).map(n => GH.cityChar(n)), ...Object.keys(s.ownedT).map(id => GH.townChar(id))].filter(Boolean);
    all.sort((a, b) => b.lvl - a.lvl || GH.rarRank[b.rar] - GH.rarRank[a.rar]);
    team = all.slice(0, 3);
  }
  return team.map(c => ({ n: c.name, l: c.lvl, r: c.rar, hp: c.maxhp, at: c.atk, df: c.def, sd: c.spd, sk: c.skill }));
};

// ---- 決定論的自動戦闘（seed + 2チーム → 勝敗） ----
O.mulberry32 = function (a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
O.simulate = function (seed, teamA, teamB) {
  const rnd = O.mulberry32(seed >>> 0);
  const mk = (arr, side) => arr.map((c, i) => ({
    name: c.n, side, idx: i, hp: c.hp, maxhp: c.hp,
    atk: c.at, def: c.df, spd: c.sd + Math.floor(rnd() * 3),
    skill: c.sk, gauge: Math.floor(rnd() * 40),
  }));
  const A = mk(teamA, 'A'), B = mk(teamB, 'B');
  const isHeal = sk => /癒し|ちゅらうみ/.test(sk || '');
  const isMulti = sk => /クロス|レイド|雷|連射|5発|8発/.test(sk || '');
  const alive = u => u.filter(x => x.hp > 0);
  for (let round = 0; round < 120; round++) {
    const order = [...alive(A), ...alive(B)].sort((a, b) => b.spd - a.spd || (a.side === b.side ? a.idx - b.idx : (a.side === 'A' ? -1 : 1)));
    for (const u of order) {
      if (u.hp <= 0) continue;
      const foes = u.side === 'A' ? alive(B) : alive(A);
      const mates = u.side === 'A' ? alive(A) : alive(B);
      if (!foes.length) break;
      u.gauge += 25;
      if (u.gauge >= 100) {
        u.gauge = 0;
        if (isHeal(u.skill)) {
          const hurt = mates.filter(mm => mm.hp < mm.maxhp).sort((a, b) => a.hp / a.maxhp - b.hp / b.maxhp)[0];
          if (hurt) { hurt.hp = Math.min(hurt.maxhp, hurt.hp + Math.round(u.atk * 1.2)); continue; }
        }
        if (isMulti(u.skill)) {
          const targets = foes.slice().sort((a, b) => a.hp - b.hp).slice(0, 2);
          for (const t of targets) t.hp -= Math.max(1, Math.round(u.atk * 0.8) - Math.floor(t.def * 0.3));
          continue;
        }
        const t = foes[Math.floor(rnd() * foes.length)];
        t.hp -= Math.max(1, Math.round(u.atk * 1.6) - Math.floor(t.def * 0.3));
      } else {
        const t = foes[Math.floor(rnd() * foes.length)];
        t.hp -= Math.max(1, Math.round(u.atk * (0.9 + rnd() * 0.25)) - Math.floor(t.def * 0.4));
      }
    }
    if (!alive(B).length || !alive(A).length) break;
  }
  const hpA = alive(A).reduce((a, u) => a + u.hp / u.maxhp, 0);
  const hpB = alive(B).reduce((a, u) => a + u.hp / u.maxhp, 0);
  if (!alive(B).length && alive(A).length) return 'win';
  if (!alive(A).length && alive(B).length) return 'loss';
  if (Math.abs(hpA - hpB) < 0.01) return 'draw';
  return hpA > hpB ? 'win' : 'loss';
};

// ---- ロビー UI ----
O.openLobby = function () {
  const team = O.packTeam();
  if (!team.length) { GH.toast('先にかしらを3体まで編成してください'); return; }
  const body = `
  <p class="gh-note">非同期対戦です。チームと乱数シードをサーバーに登録し、相手が見つかったら同じシードで戦闘を計算して結果を照合します。匿名（${GH.esc(O.myName())}）で参加します。</p>
  <div id="on-team" class="gh-list"></div>
  <div class="gh-gacha-btns">
    <button class="btn" id="on-post">チームを登録して待機</button>
  </div>
  <h3 style="margin:10px 0 6px">待機中のルーム</h3>
  <div class="gh-list" id="on-rooms"><p class="gh-note">読み込み中…</p></div>
  <div class="gh-list" id="on-status"></div>`;
  const m = GH.ui.modal('オンライン対戦', body, true);
  m.querySelector('#on-team').innerHTML = team.map(c =>
    `<div class="gh-row"><span class="gh-rar" style="color:${GH.rarColor[c.r]}">${c.r}</span><span class="gh-row-n">${GH.esc(c.n)}</span><span class="gh-row-s">Lv.${c.l}　HP${c.hp}　ATK${c.at}</span></div>`).join('');

  let myRoom = null;
  let busy = false;
  const refreshRooms = async () => {
    const st = m.querySelector('#on-status');
    if (!st || busy) return;
    try {
      if (!myRoom) {
        const since = encodeURIComponent(new Date(Date.now() - 3600e3).toISOString());
        const rows = await O.rest('GET', `?select=id,host_name,host_title,status,created_at&status=eq.waiting&created_at=gt.${since}&order=created_at.desc&limit=10`);
        const list = m.querySelector('#on-rooms');
        if (!list) return;
        if (!rows || !rows.length) { list.innerHTML = '<p class="gh-note">現在、待機中のルームはありません。「登録して待機」を押しましょう。</p>'; }
        else {
          list.innerHTML = rows.map(r =>
            `<div class="gh-row"><span class="gh-row-n">${GH.esc(r.host_name)}</span><span class="gh-row-p">${GH.esc(r.host_title || '')}</span><span class="gh-row-s"><button class="btn mini" data-id="${r.id}">参加</button></span></div>`).join('');
          list.querySelectorAll('.btn.mini').forEach(b => b.onclick = () => joinRoom(b.dataset.id, st));
        }
      } else {
        st.innerHTML = `<p class="gh-note">対戦状況: ${myRoom.status === 'waiting' ? '相手を探しています…' : '戦闘中…'}</p>`;
      }
    } catch (e) {
      st.innerHTML = `<p class="gh-note" style="color:#b04030">接続エラー: ${GH.esc(e.message)}</p>`;
    }
  };

  const finishBattle = async (room, mySide, st, modal) => {
    // 同じシードで自分の側から戦闘を計算し、結果を投稿
    const mine = O.packTeam();
    const theirs = mySide === 'host' ? room.guest_team : room.host_team;
    const res = O.simulate(room.host_seed, mySide === 'host' ? mine : theirs, mySide === 'host' ? theirs : mine);
    const field = mySide === 'host' ? 'host_result' : 'guest_result';
    try {
      await O.rest('PATCH', `?id=eq.${room.id}`, { [field]: res });
    } catch (e) { st.innerHTML = `<p class="gh-note" style="color:#b04030">結果の送信に失敗: ${GH.esc(e.message)}</p>`; return; }
    // 相手側の結果と照合
    let theirRes = null;
    try {
      const rows = await O.rest('GET', `?select=host_result,guest_result&id=eq.${room.id}`);
      const fin = rows && rows[0];
      if (fin) theirRes = mySide === 'host' ? fin.guest_result : fin.host_result;
    } catch (e) { /* 照合できない場合は無視 */ }
    const s2 = GH.state.stats;
    s2.onlineBattles = (s2.onlineBattles || 0) + 1;
    if (res === 'win') s2.onlineWin = (s2.onlineWin || 0) + 1;
    GH.save(); GH.checkTitles();
    const label = res === 'win' ? '勝ちました!' : res === 'loss' ? '敗北…' : '引き分け';
    const expect = res === 'win' ? 'loss' : res === 'loss' ? 'win' : 'draw';
    const warn = theirRes && theirRes !== expect ? '<p class="gh-note" style="color:#b06020">※ 相手の結果と一致しません（改ざんの可能性があります）</p>' : '';
    st.innerHTML = `<div class="gh-panel" style="position:static;transform:none;margin:10px 0"><h2>${label}</h2><p>オンライン戦績: ${s2.onlineWin}勝 / ${s2.onlineBattles}戦</p>${warn}<button class="btn" id="on-close2">とじる</button></div>`;
    const closeBtn = st.querySelector('#on-close2');
    if (closeBtn) closeBtn.onclick = () => { clearInterval(O.pollTimer); modal.remove(); };
    clearInterval(O.pollTimer);
  };

  const postRoom = async () => {
    const st = m.querySelector('#on-status');
    try {
      const row = {
        host_name: O.myName(), host_title: O.myTitleName(), host_team: O.packTeam(),
        host_seed: Math.floor(Math.random() * 2147483647), status: 'waiting',
      };
      const rows = await O.rest('POST', '', row);
      myRoom = rows && rows[0];
      st.innerHTML = '<p class="gh-note">登録しました。相手を探しています…（参加を待っています）</p>';
      O.pollTimer = setInterval(async () => {
        if (!myRoom || busy) return;
        try {
          const rows2 = await O.rest('GET', `?select=*&id=eq.${myRoom.id}`);
          const r = rows2 && rows2[0];
          if (!r || r.status !== 'fighting' || r._done) return;
          r._done = true; busy = true;
          clearInterval(O.pollTimer);
          await finishBattle(r, 'host', m.querySelector('#on-status'), m);
        } catch (e) { /* 次ターンで再試行 */ }
      }, 3000);
    } catch (e) {
      st.innerHTML = `<p class="gh-note" style="color:#b04030">登録に失敗: ${GH.esc(e.message)}</p>`;
    }
  };

  const joinRoom = async (id, st) => {
    busy = true;
    clearInterval(O.pollTimer);
    try {
      const rows = await O.rest('GET', `?select=*&id=eq.${id}`);
      const room = rows && rows[0];
      if (!room || room.status !== 'waiting') { GH.toast('このルームは既に対戦中です'); busy = false; refreshRooms(); return; }
      const upd = await O.rest('PATCH', `?id=eq.${id}`, {
        guest_name: O.myName(), guest_title: O.myTitleName(), guest_team: O.packTeam(),
        host_seed: room.host_seed, status: 'fighting',
      });
      const r = upd && upd[0];
      m.remove();
      const m2 = GH.ui.modal('オンライン対戦', '<div id="on-st2"></div>', true);
      await finishBattle(r, 'guest', m2.querySelector('#on-st2'), m2);
    } catch (e) {
      st.innerHTML = `<p class="gh-note" style="color:#b04030">参加に失敗: ${GH.esc(e.message)}</p>`;
      busy = false;
    }
  };

  m.querySelector('#on-post').onclick = postRoom;
  refreshRooms();
  O.pollTimer = setInterval(refreshRooms, 5000);
  const oldRemove = m.remove.bind(m);
  m.remove = () => { clearInterval(O.pollTimer); oldRemove(); };
};