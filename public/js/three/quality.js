// Качество 3D: 'high' — свечение (bloom), тени, чёткость; 'fast' — без них, для слабых видеокарт.
// Выбор хранится в localStorage; при смене — событие 'qualitychange' и класс html.quality-fast
// (в быстром режиме CSS ещё и отключает размытие стеклянных панелей).
const KEY = 'ui-quality';
const AUTO_KEY = 'ui-quality-auto'; // качество снижено автоматически из-за низкого FPS

export function get() {
  try { return localStorage.getItem(KEY) === 'fast' ? 'fast' : 'high'; } catch (e) { return 'high'; }
}

export function set(q, auto = false) {
  const value = q === 'fast' ? 'fast' : 'high';
  try {
    localStorage.setItem(KEY, value);
    if (auto) localStorage.setItem(AUTO_KEY, '1');
    else localStorage.removeItem(AUTO_KEY);
  } catch (e) { /* выбор просто не запомнится */ }
  document.documentElement.classList.toggle('quality-fast', value === 'fast');
  document.dispatchEvent(new CustomEvent('qualitychange', { detail: { quality: value, auto } }));
}

export const toggle = () => set(get() === 'high' ? 'fast' : 'high');

// Снижали ли качество автоматически (тогда больше не снижаем и не повышаем сами)
export function wasAuto() {
  try { return localStorage.getItem(AUTO_KEY) === '1'; } catch (e) { return false; }
}

document.documentElement.classList.toggle('quality-fast', get() === 'fast');
window.__quality = { get, set, toggle };
