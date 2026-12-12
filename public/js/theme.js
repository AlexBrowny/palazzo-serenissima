// Тема сайта: тёмная (по умолчанию) или светлая. Подключается в <head> до стилей страницы,
// чтобы тема стояла ещё до первой отрисовки и не мигала.
// window.UITheme = { get, set, toggle, tokens(prefix) }; при смене — событие 'themechange'.
(function () {
  'use strict';

  const KEY = 'ui-theme';
  const THEMES = ['dark', 'light'];
  const root = document.documentElement;
  const cache = {};

  function read() {
    try {
      const v = localStorage.getItem(KEY);
      return THEMES.includes(v) ? v : 'dark';
    } catch (e) {
      return 'dark';
    }
  }

  function apply(theme) {
    root.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = theme === 'light' ? '#f4f1ea' : '#232321';
  }

  function get() {
    return root.dataset.theme === 'light' ? 'light' : 'dark';
  }

  function set(theme) {
    if (!THEMES.includes(theme) || theme === get()) return;
    try { localStorage.setItem(KEY, theme); } catch (e) { /* тема просто не запомнится */ }
    // короткий плавный переход цветов (не на первой отрисовке и не при reduced motion)
    root.classList.add('themeSwitching');
    apply(theme);
    setTimeout(() => root.classList.remove('themeSwitching'), 450);
    document.dispatchEvent(new CustomEvent('themechange', { detail: theme }));
  }

  // Значения CSS-переменных с префиксом: tokens('--plan-') → { bg: '#0a0f16', wall: '…', … }.
  // Имена переменных перечислены явно: getComputedStyle не умеет перечислять кастомные свойства.
  const NAMES = {
    '--plan-': ['bg', 'grid', 'wall', 'room-living', 'room-bed', 'room-wet', 'room-kitchen', 'room-hall', 'room-service',
      'window', 'door', 'entrance', 'furn', 'furn-stroke', 'label', 'label-muted', 'dim', 'balcony'],
    '--park-': ['bg', 'floor', 'aisle', 'line', 'num', 'column', 'wall', 'highlight', 'barrier', 'lobby', 'ev'],
    '--': ['bg', 'text', 'text-muted', 'accent', 'accent-2', 'accent-soft', 'border', 'danger', 'ok', 'scene-bg'],
  };
  function tokens(prefix) {
    const key = get() + prefix;
    if (cache[key]) return cache[key];
    const cs = getComputedStyle(root);
    const out = {};
    for (const name of NAMES[prefix] || []) out[name] = cs.getPropertyValue(prefix + name).trim();
    if (out.bg) cache[key] = out; // пока стили не загрузились, значения пустые — такие не кэшируем
    return out;
  }

  apply(read());
  window.UITheme = { get, set, toggle: () => set(get() === 'dark' ? 'light' : 'dark'), tokens, NAMES };
})();
