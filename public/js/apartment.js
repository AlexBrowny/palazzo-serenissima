// Страница квартиры: карточка, 2D-схема, 3D-просмотр в разрезе, прогулка по квартире.
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { THREE, M, ready, applyEnvironment } from './three/common.js';
import { createView } from './three/renderkit.js';
import * as walker from './three/walker.js';
import { buildApartment, disposeApartment } from './apartment3d.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const id = params.get('id') || '';
const FURN_KEY = 'apt-furnished';

let data = null; // { flat, layout, items, ceiling }
let building = null; // сводка по дому
let furnished = true;
try { furnished = localStorage.getItem(FURN_KEY) !== '0'; } catch (e) { /* по умолчанию с мебелью */ }

walker.bindHeightInput($('userHeight'));

const fmt = (v) => v.toFixed(1).replace('.', ',');
const formatPrice = (v) => v.toLocaleString('ru-RU');
const say = (kind, text) => {
  const el = $('message');
  el.className = 'message' + (kind ? ' ' + kind : '');
  el.textContent = text || '';
};

// ---------- Карточка и список комнат ----------
function renderCard() {
  if (!data) return;
  const { flat, layout: L } = data;
  const lang = window.UILang.get();
  document.title = `${t('aptTitle', { n: flat.number })} — ${building.name[lang] || building.name.ru}`;
  $('aptTitle').textContent = t('aptTitle', { n: flat.number });
  $('aptSub').textContent = `${t('roomsN', { n: flat.rooms })} · ${flat.corner ? t('cornerFlat') : t('rowFlat')}`;
  $('floorLink').textContent = t('floorN', { n: flat.floor });
  $('floorLink').href = `/floor.html?f=${flat.floor}`;
  const facts = [
    [t('factFloor'), flat.floor],
    [t('factRooms'), flat.rooms],
    [t('factTotal'), `${fmt(flat.area.total)} ${t('m2')}`],
    [t('factLiving'), `${fmt(flat.area.living)} ${t('m2')}`],
    [t('factCeiling'), `${(data.ceiling / 100).toFixed(2).replace('.', ',')} ${t('m')}`],
    [t('factWindows'), flat.corner ? t('windowsTwo') : t('windowsOne')],
  ];
  // цена и статус есть только у квартир из apartments.json
  const tag = $('priceTag');
  tag.hidden = !flat.sale;
  if (flat.sale) {
    const sold = flat.sale.status === 'sold';
    tag.classList.toggle('sold', sold);
    tag.querySelector('b').textContent = `${formatPrice(flat.sale.price)} ${t('currency')}`;
    tag.querySelector('span').textContent = t(sold ? 'statusSold' : 'statusForSale');
    tag.setAttribute('aria-label', `${t('factPrice')}: ${tag.querySelector('b').textContent}. ${t('factStatus')}: ${tag.querySelector('span').textContent}`);
  }
  $('facts').innerHTML = facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');

  // соседние квартиры на этаже
  const onFloor = building.flats.filter((f) => f.floor === flat.floor);
  const pos = onFloor.findIndex((f) => f.id === flat.id);
  const link = (el, f, label) => {
    el.hidden = !f;
    if (f) { el.href = `/apartment.html?id=${f.id}`; el.textContent = label(f); }
  };
  link($('prevFlat'), onFloor[pos - 1], (f) => '‹ ' + t('aptTitle', { n: f.number }));
  link($('nextFlat'), onFloor[pos + 1], (f) => t('aptTitle', { n: f.number }) + ' ›');

  $('roomList').innerHTML = '';
  for (const r of L.rooms) {
    if (r.type === 'gallery') continue;
    const li = document.createElement('li');
    const w = Math.round(r.inner.w);
    const l = Math.round(r.inner.l);
    li.innerHTML = '<span class="n"></span><span class="a"></span><a class="arr"></a>';
    li.querySelector('.n').textContent = t('type_' + r.type);
    li.querySelector('.a').textContent = `${fmt(r.area)} ${t('m2')}`;
    const a = li.querySelector('.arr');
    a.textContent = t('arrange');
    a.title = `${w} × ${l} ${t('cm')}`;
    a.href = `/planner.html?w=${w}&l=${l}&h=${data.ceiling}`;
    $('roomList').appendChild(li);
  }
  document.querySelectorAll('[data-furn]').forEach((b) => b.classList.toggle('active', (b.dataset.furn === '1') === furnished));
}

// ---------- 2D-схема ----------
// Первый показ — с анимацией прорисовки, дальше (смена мебели, размера, темы) — сразу целиком
let planShown = false;
function drawPlan() {
  if (!data) return;
  const canvas2d = $('plan2d');
  const draw = (progress) => window.drawApartmentPlan(canvas2d, { layout: data.layout, items: data.items }, {
    furniture: furnished, northDown: data.flat.side === 'N', progress,
  });
  if (!planShown && canvas2d.clientWidth > 0) {
    planShown = true;
    window.PlanAnim.run(canvas2d, draw, 1300, 250);
    return;
  }
  if (window.PlanAnim.running(canvas2d)) return; // анимация сама дорисует до конца
  draw(1);
}

// ---------- 3D в разрезе ----------
const canvas = $('preview3d');
let renderer = null;
let view = null;
let scene = null;
let camera = null;
let controls = null;
let apt = null;
let userMoved = false;

function initPreview() {
  try {
    view = createView(canvas, { bloom: 0.35, onChange: () => render() });
    renderer = view.renderer;
  } catch (e) {
    canvas.parentElement.hidden = true;
    $('views').classList.remove('split', 'only3d');
    $('aptView').hidden = true;
    return false;
  }
  renderer.localClippingEnabled = true;
  scene = new THREE.Scene();
  applyEnvironment(renderer, scene, 0.35);
  scene.background = new THREE.Color(window.UITheme.tokens('--')['scene-bg'] || '#070b11');
  camera = new THREE.PerspectiveCamera(45, 1, 0.05, 1000);
  controls = new OrbitControls(camera, canvas);
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 1;
  controls.maxDistance = 60;
  controls.addEventListener('change', render);
  controls.addEventListener('start', () => { userMoved = true; });
  const ro = new ResizeObserver(() => { resize(); drawPlan(); });
  ro.observe(canvas.parentElement);
  ro.observe($('plan2d').parentElement);
  return true;
}

// ---------- Вид: только схема, только 3D или рядом ----------
const VIEW_KEY = 'apt-view';
const VIEWS = ['only2d', 'only3d', 'split'];
function setView(mode) {
  if (!VIEWS.includes(mode)) mode = 'split';
  const views = $('views');
  views.classList.remove(...VIEWS);
  views.classList.add(mode);
  document.querySelectorAll('[data-aptview]').forEach((b) => b.classList.toggle('active', b.dataset.aptview === mode));
  try { localStorage.setItem(VIEW_KEY, mode); } catch (e) { /* не страшно */ }
}
document.querySelectorAll('[data-aptview]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.aptview)));
document.addEventListener('themechange', () => {
  if (scene) { scene.background = new THREE.Color(window.UITheme.tokens('--')['scene-bg']); render(); }
  drawPlan();
});

function fitCamera() {
  const L = data.layout;
  const W = L.w * M;
  const D = L.d * M;
  const radius = Math.hypot(W, D, 1.5) / 2;
  const vfov = THREE.MathUtils.degToRad(camera.fov);
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
  const dist = (radius / Math.sin(Math.min(vfov, hfov) / 2)) * 0.74;
  const elev = THREE.MathUtils.degToRad(58);
  controls.target.set(W / 2, 0.3, D / 2);
  camera.position.set(W / 2, 0.3 + dist * Math.sin(elev), D / 2 + dist * Math.cos(elev));
  controls.update();
  userMoved = false;
}

function build3d() {
  if (!renderer || !data) return;
  if (apt) { scene.remove(apt); disposeApartment(apt); }
  apt = buildApartment({ ...data, items: data.items }, { cutaway: true, furniture: furnished });
  scene.add(apt);
  render();
}

function render() {
  if (view && canvas.clientWidth > 0) view.render(scene, camera);
}

function resize() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!renderer || !w || !h) return;
  view.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (data && !userMoved) fitCamera();
  render();
}

// ---------- Прогулка: тур по дому, начиная с этой квартиры ----------
function enterWalk() {
  // та же расстановка мебели, что сейчас на схеме и в 3D-превью
  import('./tour.js').then((m) => m.startTour({ flatId: data.flat.id, variant: data.variant || 0, height: Number($('userHeight').value) }));
}

// ---------- Запуск ----------
async function main() {
  try {
    const [b, a] = await Promise.all([
      fetch('/api/building').then((r) => r.json()),
      fetch('/api/apartments/' + encodeURIComponent(id)).then((r) => {
        if (!r.ok) throw new Error('not found');
        return r.json();
      }),
    ]);
    building = b;
    data = a;
  } catch (e) {
    say('error', t('aptNotFound'));
    return;
  }
  await ready;
  renderCard();
  const ok = initPreview();
  if (ok) {
    let saved = 'split';
    try { saved = localStorage.getItem(VIEW_KEY) || 'split'; } catch (e) { /* по умолчанию рядом */ }
    setView(saved);
    resize();
    build3d();
  }
  drawPlan();
  // шрифт схемы мог догрузиться позже первой отрисовки
  if (document.fonts) document.fonts.ready.then(drawPlan);
}

document.querySelectorAll('[data-furn]').forEach((b) =>
  b.addEventListener('click', () => {
    furnished = b.dataset.furn === '1';
    try { localStorage.setItem(FURN_KEY, furnished ? '1' : '0'); } catch (e) { /* не страшно */ }
    renderCard();
    drawPlan();
    if (apt) { apt.userData.furniture.visible = furnished; render(); }
  })
);
// Случайная перестановка мебели: сервер возвращает другой вариант расстановки
let shuffling = false;
$('shuffle').addEventListener('click', async () => {
  if (!data || shuffling) return;
  shuffling = true;
  try {
    const next = await fetch(`/api/apartments/${encodeURIComponent(id)}?variant=${Math.floor(Math.random() * 1e6)}`).then((r) => r.json());
    data.items = next.items;
    data.variant = next.variant;
    drawPlan();
    if (apt) { apt.userData.setItems(data.items); render(); }
    say('ok', t('shuffled'));
  } catch (e) {
    say('error', t('aptNotFound'));
  } finally {
    shuffling = false;
  }
});
$('enter3d').addEventListener('click', () => { if (data) enterWalk(); });
document.addEventListener('langchange', () => { renderCard(); drawPlan(); });
window.__apt = { get data() { return data; } };
main();
