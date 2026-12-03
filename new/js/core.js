// core.js — 共通処理・データ・セーブ・キャラ生成・称号エンジン
'use strict';
var GH = window.GH || {};
window.GH = GH;

/* ---------- ユーティリティ ---------- */
GH.M32 = 0xFFFFFFFF;
// 本体と同じ FNV-1a ハッシュ
GH.hash = function (s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
// 本体と同じ乱数生成（mulberry32系）
GH.rng = function (a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
GH.clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
GH.dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
GH.lerp = (a, b, t) => a + (b - a) * t;
GH.fmt = n => (n || 0).toLocaleString('ja-JP');
GH.el = id => document.getElementById(id);
GH.esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let toastTimer = null;
GH.toast = function (msg, cls) {
  let box = GH.el('gh-toasts');
  if (!box) { box = document.createElement('div'); box.id = 'gh-toasts'; document.body.appendChild(box); }
  const d = document.createElement('div');
  d.className = 'gh-toast' + (cls ? ' ' + cls : '');
  d.textContent = msg;
  box.appendChild(d);
  setTimeout(() => d.classList.add('show'), 10);
  setTimeout(() => { d.classList.remove('show'); setTimeout(() => d.remove(), 400); }, 3200);
};

/* ---------- データ ---------- */
GH.DATA = {
  cities: [], byName: {}, byI: {}, cityOrder: [],
  shapes: {}, world: {}, pref: [], skills: null, titles: [], islands: [],
  townsByPref: {}, townRowsByPref: {},
};
GH.fetchJSON = url => fetch(url).then(r => { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); });

// 16進形状文字列 → 輪郭の配列（0..255 グリッド）
GH.decodeShapeHex = function (hex) {
  const rings = [];
  for (const part of hex.split('|')) {
    const pts = [];
    for (let i = 0; i + 3 < part.length + 1 && i + 4 <= part.length; i += 4) {
      pts.push([parseInt(part.substr(i, 2), 16), parseInt(part.substr(i + 2, 2), 16)]);
    }
    if (pts.length >= 3) rings.push(pts);
  }
  return rings;
};
// 正規化: 中心0・最大寸法1 の頂点配列 {pts, r}
const shapeCache = {};
GH.shapeNorm = function (name) {
  if (shapeCache[name]) return shapeCache[name];
  const hex = GH.DATA.shapes[name];
  if (!hex) return null;
  let rings = GH.decodeShapeHex(hex);
  if (!rings.length) return null;
  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
  for (const ring of rings) for (const [x, y] of ring) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const size = Math.max(maxX - minX, maxY - minY, 1);
  const out = rings.map(ring => ring.map(([x, y]) => [(x - cx) / size, (y - cy) / size]));
  shapeCache[name] = out;
  return out;
};
// 多角形内の点判定
GH.inRing = function (px, py, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
GH.prefIndex = [];
GH.buildPrefIndex = function () {
  GH.prefIndex = [];
  for (const p of GH.DATA.pref) {
    const rings = GH.DATA.world[p];
    if (!rings) continue;
    let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    for (const ring of rings) for (const [x, y] of ring) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    GH.prefIndex.push({ p, rings, minX, minY, maxX, maxY });
  }
};
GH.prefAt = function (x, y) {
  for (const e of GH.prefIndex) {
    if (x < e.minX || x > e.maxX || y < e.minY || y > e.maxY) continue;
    for (const ring of e.rings) if (GH.inRing(x, y, ring)) return e.p;
  }
  return null;
};

// 都道府県ごとの市区町村リスト（制覇判定用）
GH.prefCities = {};
GH.buildPrefCities = function () {
  GH.prefCities = {};
  for (const c of GH.DATA.cities) {
    (GH.prefCities[c.p] = GH.prefCities[c.p] || []).push(c.n);
  }
};

GH.loadAll = async function (onProgress) {
  const step = (msg, pct) => onProgress && onProgress(msg, pct);
  step('都道府県リスト', 5);
  GH.DATA.pref = await GH.fetchJSON('data/pref.json');
  step('市区町村データ', 15);
  GH.DATA.cities = await GH.fetchJSON('data/cities.json');
  step('位置・形状', 35);
  const [shapes, world, skills, titles, islands, townIndex] = await Promise.all([
    GH.fetchJSON('data/shapes.json'), GH.fetchJSON('data/world.json'),
    GH.fetchJSON('data/skills.json'), GH.fetchJSON('data/titles.json'),
    GH.fetchJSON('data/islands.json'), GH.fetchJSON('data/town_index.json'),
  ]);
  GH.DATA.shapes = shapes; GH.DATA.world = world; GH.DATA.skills = skills;
  GH.DATA.titles = titles; GH.DATA.islands = islands;
  GH.DATA.cityOrder = townIndex.cityOrder;
  // 島 → 所属都市 の索引（ markVisit で図鑑記録に使う ）
  GH.DATA.islandsByCity = {};
  GH.DATA.islands.forEach((isl, i) => {
    for (const cn of (isl.cities || [])) (GH.DATA.islandsByCity[cn] = GH.DATA.islandsByCity[cn] || []).push(i);
  });
  step('索引の構築', 55);
  for (const c of GH.DATA.cities) {
    GH.DATA.byName[c.n] = c;
    if (c.i >= 0) GH.DATA.byI[c.i] = c;
  }
  GH.buildPrefIndex(); GH.buildPrefCities();
  step('準備完了', 70);
};
// 都道府県の町丁データは必要になってから読む
GH.loadTowns = async function (prefCode) {
  if (GH.DATA.townRowsByPref[prefCode]) return GH.DATA.townRowsByPref[prefCode];
  const rows = await GH.fetchJSON('data/towns/' + prefCode + '.json');
  GH.DATA.townRowsByPref[prefCode] = rows;
  // id → 行 の索引
  const byId = {};
  for (const r of rows) byId[r[0]] = r;
  GH.DATA.townsByPref[prefCode] = byId;
  return rows;
};

/* ---------- セーブ ---------- */
GH.SAVE_KEY = 'gh2shinsaku1';
GH.defaultState = function () {
  return {
    v: 1, coins: 500, frags: 0, tickets: 0,
    px: 0, py: 0,
    ownedC: {}, ownedT: {}, team: [],
    stats: { win: 0, loss: 0, taxiRides: 0, busRides: 0, busNight: 0, shinkansen: 0, walkDist: 0, townEnc: 0, pulls: 0, skillUses: 0, fragsEarned: 0, defN: 0, defR: 0, defSR: 0, defSSR: 0, cityVisit: 0, islandSeen: 0, winStreak: 0, _streak: 0, lvUps: 0, battles: 0, onlineBattles: 0, onlineWin: 0 },
    visited: [], townSeen: [], islSeen: {}, certs: {},
    titles: [], equipped: null,
    flags: { R: 0, SR: 0, SSR: 0 },
    hubs: [],
    hasCar: false,
  };
};
GH.state = null;
GH.save = function () {
  try { localStorage.setItem(GH.SAVE_KEY, JSON.stringify(GH.state)); } catch (e) { }
};
GH.hasSave = function () { try { return !!localStorage.getItem(GH.SAVE_KEY); } catch (e) { return false; } };
GH.loadSave = function () {
  try {
    const raw = localStorage.getItem(GH.SAVE_KEY);
    if (!raw) return false;
    const s = JSON.parse(raw);
    const d = GH.defaultState();
    GH.state = Object.assign(d, s);
    GH.state.stats = Object.assign(d.stats, s.stats || {});
    return true;
  } catch (e) { return false; }
};
GH.newGame = function () {
  const s = GH.defaultState();
  // スタート: 奥多摩町（旧版と同じ開始地点）＋東京のN/Rを2体
  const start = '奥多摩町';
  if (GH.DATA.byName[start]) s.ownedC[start] = { lvl: 1, exp: 0 };
  const tokyo = GH.DATA.cities.filter(c => c.p === '東京都' && c.n !== start && (c.rar === 'N' || c.rar === 'R'));
  const r = GH.rng(20261202);
  let added = 0;
  for (const c of tokyo.sort(() => r() - 0.5)) {
    if (added >= 2) break;
    s.ownedC[c.n] = { lvl: 1, exp: 0 }; added++;
  }
  s.team = Object.keys(s.ownedC).slice(0, 3).map(n => 'c:' + n);
  // 開始位置: 奥多摩町の座標
  const om = GH.DATA.byName[start];
  if (om) { s.px = om.x; s.py = om.y; }
  GH.state = s;
  GH.save();
};

/* ---------- キャラ生成 ---------- */
GH.BASE = { N: [90, 22, 12, 10], R: [115, 28, 16, 12], SR: [150, 36, 22, 14], SSR: [190, 46, 28, 16], U: [250, 60, 36, 20] };
GH.rarRank = { N: 0, R: 1, SR: 2, SSR: 3 };
GH.rarColor = { N: '#8fa3b8', R: '#5fa863', SR: '#9a6fc4', SSR: '#d9a520' };

GH.cityChar = function (name) {
  const rec = GH.DATA.byName[name];
  if (!rec) return null;
  const own = GH.state.ownedC[name] || { lvl: 1, exp: 0 };
  const m = (1 + 0.05 * (own.lvl - 1)) * (GH.state.certs && GH.state.certs[rec.p] ? 1.05 : 1);
  return {
    kind: 'c', key: 'c:' + name, name, pref: rec.p, rar: rec.rar,
    hp: Math.round(rec.hp * m), maxhp: Math.round(rec.hp * m),
    atk: Math.round(rec.atk * m), def: Math.round(rec.def * m), spd: Math.round(rec.spd * m),
    lvl: own.lvl, exp: own.exp, hue: rec.hue, shape: rec.shape, skill: rec.skill,
    lake: !!rec.lake, pop: rec.pop, area: rec.area,
  };
};
// 町丁の生成（本体のルール: ハッシュ%10===0 でR、それ以外 N）
GH.townChar = function (id) {
  const row = GH.findTownRow(id);
  if (!row) return null;
  return GH.townCharFromRow(row);
};
GH.findTownRow = function (id) {
  // 町丁は都道府県ごとに読み込まれている。すべてから探す
  for (const k in GH.DATA.townRowsByPref) {
    const hit = GH.DATA.townsByPref[k][id];
    if (hit) return hit;
  }
  return null;
};
GH.townCharFromRow = function (row) {
  const [id, name, cidx] = row;
  const h = GH.hash(name);
  const rar = h % 10 === 0 ? 'R' : 'N';
  const r = GH.rng(h);
  const b = GH.BASE[rar];
  const f = () => 0.85 + r() * 0.3;
  const parentName = GH.DATA.cityOrder[cidx];
  const parentRec = parentName ? GH.DATA.byName[parentName] : null;
  const own = GH.state.ownedT[id] || { lvl: 1, exp: 0 };
  const m = (1 + 0.05 * (own.lvl - 1)) * (GH.state.certs && parentRec && GH.state.certs[parentRec.p] ? 1.05 : 1);
  const sk = (GH.DATA.skills.SKN[name.slice(-1)]) || 'ご当地ブレイク';
  return {
    kind: 't', key: 't:' + id, id, name, parent: parentName || null,
    pref: GH.DATA.byName[parentName] ? GH.DATA.byName[parentName].p : null,
    rar, hp: Math.round(b[0] * f() * m), maxhp: Math.round(b[0] * f() * m),
    atk: Math.round(b[1] * f() * m), def: Math.round(b[2] * f() * m), spd: Math.round(b[3] * f() * m),
    lvl: own.lvl, exp: own.exp, hue: r(), shape: Math.floor(r() * 4), skill: sk,
  };
};
GH.getChar = function (key) {
  if (!key) return null;
  if (key.startsWith('c:')) return GH.cityChar(key.slice(2));
  return GH.townChar(key.slice(2));
};
GH.expNeed = lvl => Math.round(20 * Math.pow(lvl, 1.35));
GH.gainExp = function (ch, amount) {
  const own = ch.kind === 'c' ? GH.state.ownedC[ch.name] : GH.state.ownedT[ch.id];
  if (!own) return [];
  own.exp += amount;
  const ups = [];
  while (own.lvl < 60 && own.exp >= GH.expNeed(own.lvl)) {
    own.exp -= GH.expNeed(own.lvl); own.lvl++; ups.push(own.lvl);
  }
  if (ups.length) GH.state.stats.lvUps = (GH.state.stats.lvUps || 0) + ups.length;
  return ups;
};
GH.ownCityCount = () => Object.keys(GH.state.ownedC).length;
GH.ownTownCount = () => Object.keys(GH.state.ownedT).length;
GH.lvlMax = () => {
  let m = 1;
  for (const k in GH.state.ownedC) m = Math.max(m, GH.state.ownedC[k].lvl);
  for (const k in GH.state.ownedT) m = Math.max(m, GH.state.ownedT[k].lvl);
  return m;
};
GH.teamAvgLvl = function () {
  const cs = GH.state.team.map(GH.getChar).filter(Boolean);
  if (!cs.length) return 1;
  return cs.reduce((a, c) => a + c.lvl, 0) / cs.length;
};
GH.gain = function (kind, n) {
  if (kind === 'coins') GH.state.coins += n;
  else if (kind === 'frags') { GH.state.frags += n; GH.state.stats.fragsEarned += n; }
  else if (kind === 'tickets') GH.state.tickets += n;
};

/* ---------- 称号エンジン ---------- */
// 訪問済み都市の属する県数
GH.visitedPrefCount = function () {
  const set = new Set();
  for (const n of GH.state.visited) {
    const c = GH.DATA.byName[n];
    if (c) set.add(c.p);
  }
  return set.size;
};
// 制覇済み県数（全都市を訪問した県）
GH.prefClearCount = function () {
  const vis = new Set(GH.state.visited);
  let n = 0;
  for (const p in GH.prefCities) {
    const all = GH.prefCities[p];
    if (all.length && all.every(x => vis.has(x))) n++;
  }
  return n;
};
// レアリティ別所持数（都市＋町丁）
GH.ownRarityCount = function (rar) {
  let n = 0;
  for (const k in GH.state.ownedC) {
    const c = GH.DATA.byName[k];
    if (c && c.rar === rar) n++;
  }
  if (rar === 'N' || rar === 'R') {
    for (const k in GH.state.ownedT) {
      const t = GH.state.ownedT[k];
      if ((GH.hash(t.name) % 10 === 0 ? 'R' : 'N') === rar) n++;
    }
  }
  return n;
};
// 称号条件から使う数値を取り出す（保存値＋派生値）
GH.statVal = function (name) {
  const s = GH.state;
  switch (name) {
    case 'maxLvl': return GH.lvlMax();
    case 'trained': {
      let n = 0;
      for (const k in s.ownedC) if ((s.ownedC[k].lvl || 1) >= 10) n++;
      for (const k in s.ownedT) if ((s.ownedT[k].lvl || 1) >= 10) n++;
      return n;
    }
    case 'prefClear': return GH.prefClearCount();
    case 'ownN': case 'ownR': case 'ownSR': case 'ownSSR':
      return GH.ownRarityCount(name.slice(3));
    default: return s.stats[name] || 0;
  }
};
GH.titleEffects = function () {
  const eff = { taxiDisc: 0, busDisc: 0, teleports: {} };
  const owned = new Set(GH.state.titles);
  for (const t of GH.DATA.titles) {
    if (!owned.has(t.id)) continue;
    if (t.effect) {
      if (t.effect.taxiDisc) eff.taxiDisc = Math.max(eff.taxiDisc, t.effect.taxiDisc);
      if (t.effect.busDisc) eff.busDisc = Math.max(eff.busDisc, t.effect.busDisc);
      if (t.effect.teleportPref) eff.teleports[t.effect.teleportPref] = true;
    }
  }
  return eff;
};
GH.evalTitle = function (t) {
  const s = GH.state, c = t.cond;
  switch (c.type) {
    case 'stat': return GH.statVal(c.stat) >= c.v;
    case 'ownCity': return GH.ownCityCount() >= c.v;
    case 'ownTown': return GH.ownTownCount() >= c.v;
    case 'rarityFirst': return (s.flags[c.rar] || 0) > 0;
    case 'lvlMax': return GH.lvlMax() >= c.v;
    case 'prefVisit': {
      if (c.pref) {
        const all = GH.prefCities[c.pref] || [];
        if (!all.length) return false;
        const vis = new Set(s.visited);
        return all.every(n => vis.has(n));
      }
      return GH.visitedPrefCount() >= (c.v || 0);
    }
    case 'regionVisit': {
      const set = new Set(c.prefs || []);
      let n = 0;
      for (const nm of s.visited) {
        const rec = GH.DATA.byName[nm];
        if (rec && set.has(rec.p)) n++;
      }
      return n >= (c.v || 0);
    }
    case 'visitNames': return (c.names || []).every(nm => s.visited.includes(nm));
  }
  return false;
};
GH.titleProgress = function (t) {
  const s = GH.state, c = t.cond;
  switch (c.type) {
    case 'stat': return [Math.min(GH.statVal(c.stat), c.v), c.v];
    case 'ownCity': return [Math.min(GH.ownCityCount(), c.v), c.v];
    case 'ownTown': return [Math.min(GH.ownTownCount(), c.v), c.v];
    case 'rarityFirst': return [(s.flags[c.rar] || 0) > 0 ? 1 : 0, 1];
    case 'lvlMax': return [Math.min(GH.lvlMax(), c.v), c.v];
    case 'prefVisit': {
      if (c.pref) {
        const all = GH.prefCities[c.pref] || [];
        if (!all.length) return [0, 1];
        const vis = new Set(s.visited);
        const n = all.filter(x => vis.has(x)).length;
        return [n, all.length];
      }
      const vp = GH.visitedPrefCount();
      return [Math.min(vp, c.v || 0), c.v || 0];
    }
    case 'regionVisit': {
      const set = new Set(c.prefs || []);
      let n = 0;
      for (const nm of s.visited) {
        const rec = GH.DATA.byName[nm];
        if (rec && set.has(rec.p)) n++;
      }
      return [Math.min(n, c.v || 0), c.v || 0];
    }
    case 'visitNames': {
      const names = c.names || [];
      const n = names.filter(nm => s.visited.includes(nm)).length;
      return [n, names.length];
    }
  }
  return [0, 1];
};
GH.checkTitles = function () {
  const owned = new Set(GH.state.titles);
  let newly = [];
  for (const t of GH.DATA.titles) {
    if (owned.has(t.id)) continue;
    if (GH.evalTitle(t)) {
      owned.add(t.id); newly.push(t);
    }
  }
  if (newly.length) {
    GH.state.titles = [...owned];
    for (const t of newly) {
      if (t.reward) {
        if (t.reward.coins) GH.gain('coins', t.reward.coins);
        if (t.reward.frags) GH.gain('frags', t.reward.frags);
        if (t.reward.tickets) GH.gain('tickets', t.reward.tickets);
      }
      GH.toast(`称号獲得: ${t.name}`, 'title');
    }
    GH.save();
  }
  return newly;
};
GH.markVisit = function (name) {
  const rec = GH.DATA.byName[name];
  if (!rec) return;
  if (!GH.state.visited.includes(name)) {
    GH.state.visited.push(name);
    GH.state.stats.cityVisit = GH.state.visited.length;
    // この都市に属する島を図鑑に記録する
    const idxs = GH.DATA.islandsByCity[name];
    if (idxs && idxs.length) {
      if (!GH.state.islSeen) GH.state.islSeen = {};
      let changed = false;
      for (const i of idxs) if (!GH.state.islSeen[i]) { GH.state.islSeen[i] = 1; changed = true; }
      if (changed) GH.state.stats.islandSeen = Object.keys(GH.state.islSeen).length;
    }
  }
};
// 県完成証: その県の全市区町村を所持すると、该县のキャラ全員の能力5％上昇
GH.checkCerts = function () {
  const newly = [];
  for (const p in GH.prefCities) {
    if (GH.state.certs[p]) continue;
    const all = GH.prefCities[p];
    if (all.length && all.every(n => GH.state.ownedC[n])) {
      GH.state.certs[p] = 1;
      newly.push(p);
    }
  }
  for (const p of newly) {
    GH.toast(`県完成証（${p}）獲得! この県のキャラ全員の能力5％上昇`, 'gold');
  }
  if (newly.length) GH.save();
  return newly;
};
// 湖の訪問数を stats でも数える（称号 lakeVisit のため）
GH.markLakeVisit = function (name) {
  if (!GH.state._lakes) GH.state._lakes = [];
  if (!GH.state._lakes.includes(name)) { GH.state._lakes.push(name); GH.state.stats.lakeVisit = GH.state._lakes.length; }
};