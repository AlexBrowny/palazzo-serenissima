// Главная: 3D-фасад дома, список этажей и подбор по числу комнат.
// 3D подгружается динамически: если three.js недоступен (страница открыта не через сервер проекта,
// нет WebGL), карточка дома и список этажей всё равно работают.

const $ = (id) => document.getElementById(id);
let building = null;
let facade = null;
let filter = 0;

function flatsOn(n) {
  return building.flats.filter((f) => f.floor === n);
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Счётчик: число плавно растёт от 0 до значения (только при первом показе)
function countUp(el, value, ms = 1300) {
  if (reducedMotion()) { el.textContent = value; return; }
  const t0 = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - t0) / ms);
    const eased = 1 - Math.pow(1 - p, 4);
    el.textContent = Math.round(value * eased);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

let statsShown = false;
function renderFacts() {
  const lang = window.UILang.get();
  $('heroName').textContent = building.name[lang] || building.name.ru;
  $('heroTag').textContent = building.tagline[lang] || building.tagline.ru;
  const byRooms = [1, 2, 3].map((r) => building.flats.filter((f) => f.rooms === r).length);
  const areas = building.flats.map((f) => f.area.total);
  const maxArea = Math.round(Math.max(...areas));
  const stats = [[building.floorsCount, t('statFloors')], [building.flats.length, t('statFlats')], [maxArea, t('statMaxArea')]];
  $('heroStats').innerHTML = stats.map(([v, k]) => `<div><b data-value="${v}">${statsShown ? v : 0}</b><span>${k}</span></div>`).join('');
  if (!statsShown) {
    statsShown = true;
    $('heroStats').querySelectorAll('b').forEach((b, i) => setTimeout(() => countUp(b, Number(b.dataset.value)), 350 + i * 120));
  }
  const facts = [
    [t('factByRooms'), byRooms.join(' / ')],
    [t('factAreas'), `${Math.round(Math.min(...areas))}–${maxArea} ${t('m2')}`],
    [t('factCeiling'), `${(building.ceiling / 100).toFixed(2).replace('.', ',')} ${t('m')}`],
    [t('factParking'), t('parkingLevel')],
  ];
  $('heroFacts').innerHTML = facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  document.title = building.name[lang] || building.name.ru;
}

function renderRows() {
  const ul = $('floorRows');
  ul.innerHTML = '';
  for (let n = building.floorsCount; n >= 1; n--) {
    const flats = flatsOn(n);
    const matching = filter ? flats.filter((f) => f.rooms === filter).length : flats.length;
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = `/floor.html?f=${n}`;
    a.innerHTML = '<b></b><span class="nm"></span><span class="cnt"></span>';
    a.querySelector('b').textContent = n;
    a.querySelector('.nm').textContent = n === 1 ? t('lobbyTitle') : t('floorN', { n });
    a.querySelector('.cnt').textContent = n === 1 ? '' : filter ? `${matching} / ${flats.length}` : flats.length;
    if (filter && n > 1 && matching === 0) li.classList.add('dim');
    li.style.setProperty('--i', building.floorsCount - n);
    a.addEventListener('mouseenter', () => facade && facade.highlightFloor(n));
    a.addEventListener('mouseleave', () => facade && facade.highlightFloor(null));
    li.appendChild(a);
    ul.appendChild(li);
  }
  document.querySelectorAll('[data-rooms]').forEach((b) => b.classList.toggle('active', Number(b.dataset.rooms) === filter));
}

function showHover(n, ev) {
  const el = $('hoverInfo');
  if (!n) { el.hidden = true; return; }
  const flats = flatsOn(n);
  el.textContent = n === 1 ? t('lobbyTitle') : `${t('floorN', { n })} · ${t('flatsCount', { n: flats.length })}`;
  el.hidden = false;
  const r = $('facade').getBoundingClientRect();
  el.style.left = Math.min(r.width - 160, ev.clientX - r.left + 14) + 'px';
  el.style.top = Math.max(8, ev.clientY - r.top - 34) + 'px';
}

async function main() {
  try {
    building = await fetch('/api/building').then((r) => {
      if (!r.ok) throw new Error('building');
      return r.json();
    });
  } catch (e) {
    $('heroTag').textContent = t('loadError');
    return;
  }
  renderFacts();
  $('floorRows').classList.add('reveal'); // строки появляются по очереди только при первом показе
  renderRows();
  setTimeout(() => $('floorRows').classList.remove('reveal'), 1500);
  try {
    const [{ createFacade }, { fontsReady }] = await Promise.all([import('./building3d.js'), import('./three/common.js')]);
    await fontsReady(); // вывески фасада рисуются шрифтами сайта
    facade = createFacade($('facade'), building, {
      onHover: showHover,
      // ширина плавающей панели слева (на узком экране панель под сценой — 0)
      panelWidth: () => (window.innerWidth > 900 ? document.querySelector('.homeLayout .panel').getBoundingClientRect().right + 8 : 0),
      onPick: (n) => { location.href = `/floor.html?f=${n}`; },
    });
  } catch (e) {
    console.error('3D-фасад не запустился:', e); // для диагностики: нет WebGL или не загрузился three.js
    $('facade').parentElement.hidden = true; // остаётся карточка дома и список этажей
    document.querySelector('.homeLayout').classList.add('noGl');
  }
  window.__facade = facade;
  renderTools();
}

// ---------- Кнопки над сценой: день/ночь и качество графики ----------
const ICON = {
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2v2.2M12 19.8V22M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2 12h2.2M19.8 12H22M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7z"/></svg>',
  sparkle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>',
};
function renderTools() {
  const dn = $('dayNightBtn');
  const q = $('qualityBtn');
  if (!facade) { dn.hidden = q.hidden = true; return; }
  const night = facade.time === 'night';
  dn.innerHTML = night ? ICON.sun : ICON.moon;
  dn.title = t(night ? 'toDay' : 'toNight');
  dn.setAttribute('aria-label', dn.title);
  const high = window.__quality.get() === 'high';
  q.innerHTML = high ? ICON.sparkle : ICON.bolt;
  q.classList.toggle('on', high);
  q.title = t(high ? 'qualityToFast' : 'qualityToHigh');
  q.setAttribute('aria-label', q.title);
}
$('dayNightBtn').addEventListener('click', () => {
  if (!facade) return;
  facade.setTime(facade.time === 'night' ? 'day' : 'night');
  renderTools();
});
$('qualityBtn').addEventListener('click', () => {
  window.__quality.toggle();
  renderTools();
});
document.addEventListener('qualitychange', renderTools);
// после того как сцена сама переключится (её обработчик срабатывает позже этого)
document.addEventListener('scenetimechange', () => setTimeout(renderTools, 0));

document.querySelectorAll('[data-rooms]').forEach((b) =>
  b.addEventListener('click', () => {
    filter = Number(b.dataset.rooms);
    renderRows();
    if (facade) facade.setFilter(filter);
  })
);
document.getElementById('startTour').addEventListener('click', () => {
  import('./tour.js').then((m) => m.startTour({ level: 1 }));
});
document.addEventListener('langchange', () => { if (building) { renderFacts(); renderRows(); renderTools(); } });
main();
