// Страница парковки: схема уровня −1, 3D-просмотр сверху, прогулка по парковке, поиск места.
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { THREE, M, disposeTree, applyEnvironment, fontsReady } from './three/common.js';
import { createView } from './three/renderkit.js';
import * as walker from './three/walker.js';
import { buildParking } from './parking3d.js';
let carsGroup = null;

const $ = (id) => document.getElementById(id);
let P = null;
let highlighted = null;

walker.bindHeightInput($('userHeight'));

const say = (kind, text) => {
  const el = $('message');
  el.className = 'message' + (kind ? ' ' + kind : '');
  el.textContent = text || '';
};
const fmt = (v) => v.toFixed(2).replace('.', ',');

function renderFacts() {
  const free = P.spots.length - P.cars.length;
  const facts = [
    [t('factSpots'), P.spots.length],
    [t('factFreeSpots'), free],
    [t('factSpotSize'), `2,5 × 5,0 ${t('m')}`],
    [t('factHeight'), `${fmt(P.ceiling / 100)} ${t('m')}`],
    [t('factLift'), t('liftDirect')],
  ];
  $('facts').innerHTML = facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
}

// ---------- 2D-схема: цвета из темы сайта (--park-*) ----------
const FONT = '"Manrope", "Segoe UI", system-ui, sans-serif';
function drawPlan() {
  if (!P) return;
  const C = window.UITheme.tokens('--park-');
  const canvas = $('plan2d');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const W = Math.max(1, rect.width);
  const H = Math.max(1, rect.height);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const pad = 26;
  const s = Math.min((W - pad * 2) / P.width, (H - pad * 2) / P.length);
  const ox = (W - P.width * s) / 2;
  const oy = (H - P.length * s) / 2;
  const R = (r) => [ox + r.x * s, oy + r.y * s, r.w * s, r.l * s];

  g.fillStyle = C.bg;
  g.fillRect(0, 0, W, H);
  g.fillStyle = C.floor;
  g.fillRect(ox, oy, P.width * s, P.length * s);
  g.fillStyle = C.aisle;
  g.fillRect(ox, oy + P.rowDepth * s, P.width * s, P.aisle * s);
  // направляющая линия посреди проезда
  g.strokeStyle = C.highlight;
  g.lineWidth = 2;
  g.setLineDash([10, 8]);
  g.beginPath();
  g.moveTo(ox, oy + (P.rowDepth + P.aisle / 2) * s);
  g.lineTo(ox + P.width * s, oy + (P.rowDepth + P.aisle / 2) * s);
  g.stroke();
  g.setLineDash([]);

  // места и номера
  g.strokeStyle = C.line;
  g.lineWidth = 1;
  g.font = `600 ${Math.max(7, Math.min(11, P.spotWidth * s * 0.42))}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const sp of P.spots) {
    const [x, y, w, h] = R(sp);
    g.strokeRect(x + 0.5, y + 0.5, w, h);
    g.fillStyle = C.num;
    if (w > 11) g.fillText(sp.n, x + w / 2, sp.row === 'A' ? y + h - 7 : y + 8);
    if (sp.ev) { // зарядка для электромобиля
      g.fillStyle = C.ev;
      g.beginPath();
      g.arc(x + w / 2, sp.row === 'A' ? y + 6 : y + h - 6, Math.max(2, Math.min(4, w * 0.12)), 0, Math.PI * 2);
      g.fill();
    }
  }
  // машины
  for (const car of P.cars) {
    const [x, y, w, h] = R(car);
    g.fillStyle = car.color;
    g.beginPath();
    g.roundRect(x + 1.5, y + 1.5, w - 3, h - 3, Math.min(w, h) * 0.25);
    g.fill();
  }
  // найденное место
  if (highlighted) {
    const [x, y, w, h] = R(highlighted);
    g.fillStyle = C.highlight;
    g.fillRect(x, y, w, h);
    g.strokeStyle = window.UITheme.tokens('--').accent;
    g.lineWidth = 2.5;
    g.strokeRect(x, y, w, h);
    g.fillStyle = C.wall;
    g.font = `800 13px ${FONT}`;
    g.fillText(highlighted.id, x + w / 2, y + h / 2);
  }
  // колонны
  g.fillStyle = C.column;
  for (const c of P.columns) g.fillRect(...R(c));
  // пандус и шлагбаум
  {
    const [x, y, w, h] = R(P.ramp);
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.strokeStyle = C.line;
    g.globalAlpha = 0.5;
    for (let i = -h; i < w; i += 7) { g.beginPath(); g.moveTo(x + i, y + h); g.lineTo(x + i + h, y); g.stroke(); }
    g.restore();
    g.strokeStyle = C.wall;
    g.lineWidth = 1.5;
    g.strokeRect(x, y, w, h);
    g.fillStyle = C.barrier;
    g.fillRect(...R(P.barrier));
    g.fillStyle = C.wall;
    g.font = `700 11px ${FONT}`;
    g.fillText(t('exitLabel').toUpperCase(), x + w / 2, y + h / 2);
  }
  // лифтовой холл
  {
    const [x, y, w, h] = R(P.lobby);
    g.fillStyle = C.lobby;
    g.fillRect(x, y, w, h);
    g.fillStyle = C.wall;
    for (const wl of P.lobbyWalls) g.fillRect(...R(wl));
    g.font = `800 11px ${FONT}`;
    g.fillText(t('lifts').toUpperCase(), x + w / 2, y + h / 2 + 6);
  }
  // стены и размер
  g.strokeStyle = C.wall;
  g.lineWidth = 3;
  g.strokeRect(ox - 1.5, oy - 1.5, P.width * s + 3, P.length * s + 3);
  g.fillStyle = C.num;
  g.font = `700 11px ${FONT}`;
  g.textBaseline = 'bottom';
  g.fillText(`${fmt(P.width / 100)} ${t('m')}`, ox + (P.width * s) / 2, oy - 8);
}

// ---------- 3D-просмотр сверху ----------
const canvas = $('preview3d');
let renderer = null;
let view = null;
let scene = null;
let camera = null;
let controls = null;
let userMoved = false;

function initPreview() {
  try {
    view = createView(canvas, { bloom: 0.25, onChange: () => render() });
    renderer = view.renderer;
  } catch (e) {
    canvas.parentElement.hidden = true;
    return false;
  }
  scene = new THREE.Scene();
  scene.background = new THREE.Color(window.UITheme.tokens('--')['scene-bg'] || '#070b11');
  applyEnvironment(renderer, scene, 0.4);
  camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
  controls = new OrbitControls(camera, canvas);
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 3;
  controls.maxDistance = 140;
  controls.addEventListener('change', render);
  controls.addEventListener('start', () => { userMoved = true; });
  new ResizeObserver(() => { resize(); drawPlan(); }).observe(canvas.parentElement);
  return true;
}

function fitCamera() {
  const W = P.width * M;
  const L = P.length * M;
  const radius = Math.hypot(W, L) / 2;
  const vfov = THREE.MathUtils.degToRad(camera.fov);
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
  const dist = (radius / Math.sin(Math.min(vfov, hfov) / 2)) * 0.78;
  const elev = THREE.MathUtils.degToRad(52);
  controls.target.set(W / 2, 0, L / 2);
  camera.position.set(W / 2, dist * Math.sin(elev), L / 2 + dist * Math.cos(elev));
  controls.update();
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
  if (P && !userMoved) fitCamera();
  render();
}

// ---------- Прогулка: тур по дому, начиная с паркинга ----------
function enterWalk() {
  import('./tour.js').then((m) => m.startTour({ level: 0, parking: P, height: Number($('userHeight').value) }));
}

// ---------- Поиск места ----------
function findSpot() {
  const id = $('spotInput').value.trim().toUpperCase();
  highlighted = null;
  if (!id) { say('', ''); drawPlan(); return; }
  // A12, A-12, a 12, A-3 → A-12 / A-03
  const m = id.match(/^([AB])[\s-]?(\d{1,2})$/);
  const norm = m ? `${m[1]}-${m[2].padStart(2, '0')}` : id;
  const spot = P.spots.find((s) => s.id === norm);
  if (spot) {
    highlighted = spot;
    const busy = P.cars.some((c) => c.spot === spot.id);
    say('ok', t('spotFound', { id: spot.id, row: spot.row }) + ' ' + (busy ? t('spotBusy') : t('spotFree')));
  } else {
    say('error', t('spotNone', { id }));
  }
  drawPlan();
}

const loadParking = () => fetch(`/api/parking?variant=${Math.floor(Math.random() * 1e6)}`).then((r) => {
  if (!r.ok) throw new Error('parking');
  return r.json();
});

async function main() {
  try {
    P = await loadParking();
  } catch (e) {
    say('error', t('parkingError'));
    return;
  }
  renderFacts();
  await fontsReady(); // таблички «ЛИФТЫ» и «ВЫЕЗД» и номера мест — шрифтами сайта
  if (initPreview()) {
    carsGroup = buildParking(P, { interior: false });
    scene.add(carsGroup);
    resize();
  }
  drawPlan();
}

// Случайная перестановка машин: сервер строит другой вариант парковки
$('shuffleCars').addEventListener('click', async () => {
  if (!P) return;
  try {
    P = await loadParking();
  } catch (e) {
    say('error', t('parkingError'));
    return;
  }
  if (carsGroup) { scene.remove(carsGroup); disposeTree(carsGroup); }
  if (scene) { carsGroup = buildParking(P, { interior: false }); scene.add(carsGroup); render(); }
  renderFacts();
  findSpot();
});
$('spotInput').addEventListener('input', findSpot);
$('enter3d').addEventListener('click', () => { if (P) enterWalk(); });
document.addEventListener('langchange', () => { if (!P) return; renderFacts(); drawPlan(); });
document.addEventListener('themechange', () => {
  drawPlan();
  if (scene) { scene.background = new THREE.Color(window.UITheme.tokens('--')['scene-bg']); render(); }
});
if (document.fonts) document.fonts.ready.then(drawPlan);
window.__parking = { get data() { return P; } };
main();
