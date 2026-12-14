(() => {
  'use strict';
  const root = document.documentElement;
  const picker = document.querySelector('.mode-picker');
  const options = [...picker.querySelectorAll('button')];
  const toggle = document.querySelector('.mobile-menu');
  const nav = document.querySelector('#navigation');
  const desktop = matchMedia('(min-width: 881px)');
  const quick = document.querySelector('.quick-search input');
  const choices = ['light', 'dark'];
  let mode = 'dark';

  function applyMode(value) {
    mode = choices.includes(value) ? value : 'dark';
    picker.dataset.choice = mode;
    for (const option of options) {
      const checked = option.dataset.modeOption === mode;
      option.setAttribute('aria-pressed', checked);
      if (checked) picker.querySelector('summary').setAttribute('aria-label', '화면 모드 선택, 현재 ' + option.textContent.trim());
    }
    if (mode !== root.dataset.mode) {
      root.dataset.mode = mode;
      document.dispatchEvent(new CustomEvent('theme-change'));
    }
  }
  try { mode = localStorage.getItem('aka-mode'); } catch (_) {}
  applyMode(mode);
  window.addEventListener('storage', e => { if (e.key === 'aka-mode') applyMode(e.newValue); });
  window.addEventListener('pageshow', () => {
    try { applyMode(localStorage.getItem('aka-mode')); } catch (_) {}
  });
  for (const option of options) {
    option.addEventListener('click', () => {
      applyMode(option.dataset.modeOption);
      try { localStorage.setItem('aka-mode', mode); } catch (_) {}
      picker.open = false;
      picker.querySelector('summary').focus();
    });
  }
  function menu(open) {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
    nav.classList.toggle('open', open);
  }
  toggle.addEventListener('click', () => menu(!nav.classList.contains('open')));
  desktop.addEventListener('change', () => menu(false));
  picker.addEventListener('toggle', () => { if (picker.open) menu(false); });
  nav.addEventListener('click', () => menu(false));
  document.addEventListener('click', event => {
    if (!picker.contains(event.target)) picker.open = false;
    if (!nav.contains(event.target) && !toggle.contains(event.target)) menu(false);
  });
  document.addEventListener('focusin', event => {
    if (!picker.contains(event.target)) picker.open = false;
    if (!nav.contains(event.target) && event.target !== toggle) menu(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (picker.open) { picker.open = false; picker.querySelector('summary').focus(); }
      if (nav.classList.contains('open')) { menu(false); toggle.focus(); }
    }
    if (event.key !== '/' || event.target.matches('input,select,textarea,[contenteditable]') ||
        event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    const search = document.querySelector('#search') || quick;
    if (search.clientWidth) { search.focus(); search.select(); }
    else document.querySelector('.mobile-search').click();
  });
})();
