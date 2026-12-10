// Шапка сайта, язык (ru / uz) и кнопка темы. Подключается после i18n.js; theme.js уже загружен в <head>.
// Язык хранится в localStorage под одним ключом для всех страниц.
(function () {
  'use strict';

  const KEY = 'ui-lang';
  const LINKS = [
    { page: 'house', href: '/', key: 'navHouse' },
    { page: 'parking', href: '/parking.html', key: 'navParking' },
    { page: 'planner', href: '/planner.html', key: 'navPlanner' },
  ];
  // Знак Aurora: башня из трёх граней и дуга сияния
  const MARK = '<svg class="brandMark" viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">' +
    '<path d="M10 28V11l6-5 6 5v17"/><path d="M16 6v22M10 17h12M10 23h12" opacity=".55"/>' +
    '<path d="M3 15a13 13 0 0 1 26 0" stroke-linecap="round" opacity=".8"/></svg>';
  const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="4.2"/><path d="M12 2v2.2M12 19.8V22M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2 12h2.2M19.8 12H22M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/></svg>';
  const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7z"/></svg>';

  function get() {
    try { return localStorage.getItem(KEY) === 'uz' ? 'uz' : 'ru'; } catch (e) { return 'ru'; }
  }

  function set(lang) {
    try { localStorage.setItem(KEY, lang); } catch (e) { /* не страшно */ }
    setLang(lang);
    document.dispatchEvent(new CustomEvent('langchange', { detail: lang }));
  }

  window.UILang = { get, set };

  // кнопка темы показывает, во что переключит: в тёмной теме — солнце, в светлой — луна
  function updateThemeBtn() {
    const btn = document.getElementById('themeBtn');
    if (!btn || !window.UITheme) return;
    const dark = window.UITheme.get() === 'dark';
    btn.innerHTML = dark ? SUN : MOON;
    const label = t(dark ? 'themeToLight' : 'themeToDark');
    btn.setAttribute('aria-label', label);
    btn.title = label;
  }

  const bar = document.getElementById('topbar');
  if (bar) {
    const page = document.documentElement.dataset.page || 'house';
    const links = LINKS.map((l) =>
      `<a href="${l.href}" data-i18n="${l.key}"${l.page === page ? ' class="active" aria-current="page"' : ''}></a>`).join('');
    bar.innerHTML =
      `<a class="brand" href="/">${MARK}<span data-i18n="brand"></span></a>` +
      `<nav class="nav">${links}</nav>` +
      '<div class="topTools">' +
      '<button type="button" class="iconBtn" id="themeBtn"></button>' +
      '<div class="lang" role="group" aria-label="Язык / Til">' +
      '<button type="button" data-lang="ru">RU</button><button type="button" data-lang="uz">UZ</button></div></div>';
    bar.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => set(b.dataset.lang)));
    document.getElementById('themeBtn').addEventListener('click', () => window.UITheme && window.UITheme.toggle());
  }

  // порядковый номер карточек панели — для появления по очереди (CSS: animation-delay от --i)
  document.querySelectorAll('.panel > .card').forEach((card, i) => card.style.setProperty('--i', i));

  // Уведомление на странице (например, качество 3D снижено автоматически)
  function pageToast(text) {
    let el = document.getElementById('pageToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'pageToast';
      el.className = 'pageToast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.classList.remove('show');
    void el.offsetWidth; // перезапуск анимации
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove('show'), 6000);
  }
  window.pageToast = pageToast;
  document.addEventListener('qualitydowngraded', () => pageToast(t('qualityDowngraded')));

  // Страница открыта файлом с диска: модули и API не работают, сайт нужно открыть через сервер проекта
  if (location.protocol === 'file:') {
    pageToast(t('loadError'));
    document.getElementById('pageToast').classList.add('sticky');
  }

  setLang(get());
  updateThemeBtn();
  document.addEventListener('langchange', updateThemeBtn);
  document.addEventListener('themechange', updateThemeBtn);
})();
