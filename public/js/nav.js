// Шапка сайта и общий язык интерфейса (ru / uz). Подключается после i18n.js.
// Язык хранится в localStorage под одним ключом для всех страниц.
(function () {
  'use strict';

  const KEY = 'ui-lang';
  const LINKS = [
    { page: 'house', href: '/', key: 'navHouse' },
    { page: 'parking', href: '/parking.html', key: 'navParking' },
    { page: 'planner', href: '/planner.html', key: 'navPlanner' },
  ];

  function get() {
    try { return localStorage.getItem(KEY) === 'uz' ? 'uz' : 'ru'; } catch (e) { return 'ru'; }
  }

  function set(lang) {
    try { localStorage.setItem(KEY, lang); } catch (e) { /* не страшно */ }
    setLang(lang);
    document.dispatchEvent(new CustomEvent('langchange', { detail: lang }));
  }

  window.UILang = { get, set };

  const bar = document.getElementById('topbar');
  if (bar) {
    const page = document.documentElement.dataset.page || 'house';
    const links = LINKS.map((l) =>
      `<a href="${l.href}" data-i18n="${l.key}"${l.page === page ? ' class="active"' : ''}></a>`).join('');
    bar.innerHTML =
      '<a class="brand" href="/" data-i18n="brand"></a>' +
      `<nav class="nav">${links}</nav>` +
      '<div class="lang" role="group" aria-label="Язык / Til">' +
      '<button type="button" data-lang="ru">RU</button><button type="button" data-lang="uz">UZ</button></div>';
    bar.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => set(b.dataset.lang)));
  }

  setLang(get());
})();
