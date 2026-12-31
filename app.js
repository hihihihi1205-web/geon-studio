/* GEON STUDIO — 앱 진입점: 탭 전환 · 모달 · 모듈 초기화 */
(function () {
  'use strict';
  const U = GS.util;
  let currentTab = 'draw';
  const TABS = ['draw', 'comic', 'anim', 'photo'];

  function setTab(tab) {
    if (TABS.indexOf(tab) < 0) return;
    currentTab = tab;
    U.$$('.tab-btn').forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    U.$$('.tab-panel').forEach((p) => {
      const on = p.dataset.panel === tab;
      p.classList.toggle('is-active', on);
      p.hidden = !on;
    });
    try { history.replaceState(null, '', '#' + tab); } catch (e) {}
  }

  function init() {
    GS.draw.init(GS.app);
    GS.comic.init();
    GS.anim.init();
    GS.photo.init();

    U.$$('.tab-btn').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));

    U.$('#modalClose').addEventListener('click', () => U.closeModal());
    U.$('#modalRoot').addEventListener('click', (e) => {
      if (e.target && e.target.getAttribute && e.target.getAttribute('data-close')) U.closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && U.isModalOpen()) U.closeModal();
    });

    const hash = (location.hash || '').replace('#', '');
    setTab(TABS.indexOf(hash) >= 0 ? hash : 'draw');
  }

  GS.app = { getTab: () => currentTab, setTab };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
