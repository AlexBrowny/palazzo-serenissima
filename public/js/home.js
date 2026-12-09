// Главная: 3D-фасад дома, список этажей и подбор по числу комнат.
import { createFacade } from './building3d.js';

const $ = (id) => document.getElementById(id);
let building = null;
let facade = null;
let filter = 0;

function flatsOn(n) {
  return building.flats.filter((f) => f.floor === n);
}

function renderFacts() {
  const lang = window.UILang.get();
  $('heroName').textContent = building.name[lang] || building.name.ru;
  $('heroTag').textContent = building.tagline[lang] || building.tagline.ru;
  const byRooms = [1, 2, 3].map((r) => building.flats.filter((f) => f.rooms === r).length);
  const areas = building.flats.map((f) => f.area.total);
  const facts = [
    [t('factFloors'), building.floorsCount],
    [t('factFlats'), building.flats.length],
    [t('factByRooms'), byRooms.join(' / ')],
    [t('factAreas'), `${Math.round(Math.min(...areas))}–${Math.round(Math.max(...areas))} ${t('m2')}`],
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
  renderRows();
  try {
    facade = createFacade($('facade'), building, {
      onHover: showHover,
      onPick: (n) => { location.href = `/floor.html?f=${n}`; },
    });
  } catch (e) {
    $('facade').parentElement.hidden = true; // нет WebGL: остаётся список этажей
    document.querySelector('.homeLayout').classList.add('noGl');
  }
  window.__facade = facade;
}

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
document.addEventListener('langchange', () => { if (building) { renderFacts(); renderRows(); } });
main();
