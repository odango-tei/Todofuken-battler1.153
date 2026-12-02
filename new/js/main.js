// main.js — 起動・ゲームループ・HUDの配線
'use strict';
const GH = window.GH;

(async function boot() {
  const bar = GH.el('gh-boot-fill');
  const msg = GH.el('gh-boot-msg');
  try {
    await GH.loadAll((m, p) => { msg.textContent = m + '…'; bar.style.width = p + '%'; });
  } catch (e) {
    msg.textContent = '読み込みに失敗しました: ' + e.message;
    return;
  }
  bar.style.width = '100%';
  const bootEl = GH.el('gh-boot');
  bootEl.classList.add('fade');
  setTimeout(() => { bootEl.hidden = true; }, 500);
  GH.el('gh-start').hidden = false;
  if (GH.hasSave()) GH.el('btn-continue').hidden = false;
  GH.el('btn-new').onclick = () => startGame(false);
  GH.el('btn-continue').onclick = () => startGame(true);
})();

function startGame(cont) {
  if (cont) {
    if (!GH.loadSave()) { GH.toast('セーブデータが見つかりません'); GH.newGame(); }
  } else {
    if (GH.hasSave() && !confirm('既存のセーブがあります。上書きして最初からやり直します。よいですか?')) return;
    GH.newGame();
  }
  GH.el('gh-start').hidden = true;
  GH.world.init(GH.el('map'), GH.el('mini'));
  GH.world.onEncounter = enc => { GH.battle.start(enc); };
  GH.el('btn-menu').onclick = () => GH.ui.openMenu();
  GH.el('btn-zoomin').onclick = () => GH.world.zoomBy(1.4);
  GH.el('btn-zoomout').onclick = () => GH.world.zoomBy(1 / 1.4);
  // キーボードショートカット
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') GH.ui.closeAll();
    if (e.key === 'm' || e.key === 'M') GH.ui.openMenu();
  });
  GH.ui.refreshHUD();
  GH.checkTitles();
  let last = performance.now(), hudAcc = 0;
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!GH.battle.active) {
      GH.world.update(dt);
      GH.world.render();
    }
    hudAcc += dt;
    if (hudAcc > 1) { hudAcc = 0; GH.ui.refreshHUD(); }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}