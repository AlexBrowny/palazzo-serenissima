// Обзорный 3D-вид дома Aurora Residence: орбитальная камера, подсветка этажа под курсором,
// выбор квартир по числу комнат «волной» по этажам, день и ночь, медленное вращение в простое
// и кинематографичное вступление при первом визите (дом «собирается» по этажам, камера облетает его).
// Мир и фасад строятся в world3d.js. Рисует по запросу; цикл кадров крутится, только пока что-то движется.
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { THREE, applyEnvironment } from './three/common.js';
import { createView } from './three/renderkit.js';
import { createDayNight } from './three/daynight.js';
import { buildEnvironment, buildFacade, WINDOW_COLORS } from './world3d.js';

const INTRO_KEY = 'intro-seen';
const IDLE_MS = 6000; // через сколько без действий дом начинает медленно вращаться
const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

export function createFacade(canvas, building, hooks = {}) {
  const P = building.plate;
  const W = P.width / 100;
  const D = P.depth / 100;
  const FH = building.floorHeight / 100;
  const N = building.floorsCount;
  const TOP = N * FH;
  const cx = W / 2;
  const cz = D / 2;

  const view = createView(canvas, { shadows: true, bloom: 0.6, onChange: () => requestRender() });
  const renderer = view.renderer;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdde8f1);
  scene.fog = new THREE.Fog(0xdae3eb, 260, 760);
  applyEnvironment(renderer, scene, 0.55); // отражения в стекле фасада
  const camera = new THREE.PerspectiveCamera(42, 1, 1, 2000);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(cx, TOP * 0.42, cz);
  controls.minDistance = 25;
  controls.maxDistance = 300;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.autoRotateSpeed = -0.35;

  // ---------- Свет: небо и солнце с тенью вокруг дома ----------
  const hemi = new THREE.HemisphereLight(0xf3f7ff, 0xb8bfc6, 1.3);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2df, 2.7);
  sun.position.set(cx - 70, 120, cz + 110);
  sun.target.position.set(cx, 0, cz);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -70; sc.right = 70; sc.top = 80; sc.bottom = -60; sc.near = 20; sc.far = 320;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

  scene.add(buildEnvironment());
  const facade = buildFacade(building);
  scene.add(facade);
  const walls = facade.userData.walls;
  const instances = facade.userData.instances;
  const glow = facade.userData.glow;
  const roof = facade.userData.roof;

  // ---------- Цикл кадров: только пока что-то анимируется ----------
  let queued = false;
  let looping = false;
  let last = 0;
  const tasks = new Set(); // (dt) => true, пока задача ещё идёт
  // measure — кадр непрерывного цикла (идёт в замер FPS); рисование по запросу не считается
  const render = (measure = false) => {
    queued = false;
    if (canvas.clientWidth > 0) view.render(scene, camera, measure === true);
  };
  const requestRender = () => {
    if (queued || looping) return;
    queued = true;
    requestAnimationFrame(render);
  };
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    for (const task of [...tasks]) if (!task(dt)) tasks.delete(task);
    if (controls.autoRotate) controls.update();
    render(true);
    if (tasks.size || controls.autoRotate) requestAnimationFrame(frame);
    else looping = false;
  }
  function animate(task) {
    tasks.add(task);
    if (!looping) {
      looping = true;
      last = performance.now();
      requestAnimationFrame(frame);
    }
  }
  controls.addEventListener('change', () => { if (!looping) requestRender(); });

  // ---------- День и ночь ----------
  const dayNight = createDayNight({ scene, hemi, sun, view });
  function setTime(mode) {
    if (dayNight.set(mode)) animate((dt) => dayNight.update(dt));
    else requestRender();
  }
  // время сменили в другом месте страницы (клавиша N в прогулке) — догоняем без повторного сохранения
  document.addEventListener('scenetimechange', (e) => {
    if (e.detail === dayNight.mode) return;
    if (dayNight.set(e.detail, { save: false, animate: false })) animate((dt) => dayNight.update(dt));
    else requestRender();
  });

  // ---------- Подсветка этажа: светящаяся рамка, плавно переезжает ----------
  const bandGroup = new THREE.Group();
  const bandFill = new THREE.Mesh(
    new THREE.BoxGeometry(W + 0.9, FH * 0.96, D + 0.9),
    new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.1, depthWrite: false })
  );
  const bandEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(bandFill.geometry),
    new THREE.LineBasicMaterial({ color: new THREE.Color(0x22d3ee).multiplyScalar(2.2), toneMapped: false })
  );
  bandGroup.add(bandFill, bandEdges);
  bandGroup.visible = false;
  scene.add(bandGroup);
  let bandTarget = null;
  function highlightFloor(n) {
    if (!n) {
      bandGroup.visible = false;
      bandTarget = null;
      requestRender();
      return;
    }
    const y = (n - 0.5) * FH;
    if (!bandGroup.visible || reduced()) bandGroup.position.set(cx, y, cz);
    bandGroup.visible = true;
    bandTarget = y;
    animate((dt) => {
      if (bandTarget === null) return false;
      const d = bandTarget - bandGroup.position.y;
      bandGroup.position.y += d * Math.min(1, dt * 14);
      return Math.abs(d) > 0.005;
    });
  }

  // ---------- Наведение и выбор этажа ----------
  let intro = null;
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function floorAt(ev) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(walls, false)[0];
    if (!hit) return null;
    if (hit.object === roof) return N;
    return Math.max(1, Math.min(N, Math.floor(hit.point.y / FH) + 1));
  }

  let hovered = null;
  let down = null;
  canvas.addEventListener('pointermove', (ev) => {
    if (ev.buttons || intro) return;
    const n = floorAt(ev);
    if (n !== hovered) {
      hovered = n;
      highlightFloor(n);
    }
    if (hooks.onHover) hooks.onHover(n, ev);
    canvas.style.cursor = n ? 'pointer' : 'grab';
  });
  canvas.addEventListener('pointerleave', () => {
    if (hovered) { hovered = null; highlightFloor(null); }
    if (hooks.onHover) hooks.onHover(null);
  });
  canvas.addEventListener('pointerdown', (ev) => { down = { x: ev.clientX, y: ev.clientY }; });
  canvas.addEventListener('pointerup', (ev) => {
    if (!down) return;
    const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y);
    down = null;
    if (moved > 5 || intro) return;
    const n = floorAt(ev);
    if (n && hooks.onPick) hooks.onPick(n);
  });

  // ---------- Подсветка по числу комнат: волной снизу вверх ----------
  let filterRun = 0;
  function colorFor(ins, rooms) {
    if (!rooms) return ins.lit ? WINDOW_COLORS.lit : WINDOW_COLORS.dark;
    return ins.flat.rooms === rooms ? WINDOW_COLORS.match : WINDOW_COLORS.dim;
  }
  function setFilter(rooms) {
    const run = ++filterRun;
    if (reduced()) {
      for (const ins of instances) glow.setColorAt(ins.index, colorFor(ins, rooms));
      glow.instanceColor.needsUpdate = true;
      requestRender();
      return;
    }
    let t = 0;
    let doneFloor = 0;
    const STEP = 0.05; // секунд на этаж
    animate((dt) => {
      if (run !== filterRun) return false;
      t += dt;
      const upto = Math.min(N, Math.floor(t / STEP) + 1);
      if (upto > doneFloor) {
        for (const ins of instances) {
          if (ins.flat.floor > doneFloor && ins.flat.floor <= upto) glow.setColorAt(ins.index, colorFor(ins, rooms));
        }
        glow.instanceColor.needsUpdate = true;
        doneFloor = upto;
      }
      return doneFloor < N;
    });
  }

  // ---------- Камера: начальный ракурс с юго-запада ----------
  let userMoved = false;
  let lastInput = performance.now();
  // Панель слева закрывает часть сцены: центр кадра сдвигаем вправо, дом вписываем в свободную часть
  let freeAspect = 1;
  function fitPose() {
    const radius = 0.5 * Math.hypot(W, D, TOP + 26);
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * freeAspect);
    const dist = (radius / Math.sin(Math.min(vfov, hfov) / 2)) * 1.08;
    const dir = new THREE.Vector3(-0.38, 0.2, 1).normalize();
    const target = new THREE.Vector3(cx, TOP * 0.5, cz);
    return { target, pos: target.clone().addScaledVector(dir, dist), dist };
  }
  function fitCamera() {
    const p = fitPose();
    controls.target.copy(p.target);
    camera.position.copy(p.pos);
    controls.update();
  }

  // ---------- Медленное вращение, пока никто не трогает ----------
  function touch() {
    lastInput = performance.now();
    if (controls.autoRotate) controls.autoRotate = false;
  }
  controls.addEventListener('start', () => { userMoved = true; touch(); });
  canvas.addEventListener('pointermove', touch);
  canvas.addEventListener('wheel', touch, { passive: true });
  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);
  const inTour = () => document.documentElement.classList.contains('in3d');
  setInterval(() => {
    if (inTour()) { controls.autoRotate = false; return; } // под прогулкой дом не крутим
    if (reduced() || intro || document.hidden || !visible || controls.autoRotate) return;
    if (performance.now() - lastInput > IDLE_MS) {
      controls.autoRotate = true;
      animate(() => controls.autoRotate && !document.hidden && visible && !inTour());
    }
  }, 1000);

  // ---------- Вступление ----------
  // Первый визит: плоскость отсечения поднимается с земли до крыши — дом и город «растут»,
  // голубое кольцо-сканер идёт по этажам, камера облетает дом. Клик, колесо или клавиша — пропустить.
  // Дальше — короткий налёт камеры примерно за секунду.
  const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), TOP + 50);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.05, 8, 96),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x22d3ee).multiplyScalar(3), toneMapped: false })
  );
  ring.rotation.x = Math.PI / 2;
  ring.scale.set(W * 0.74, D * 1.6, 1);
  ring.position.set(cx, 0, cz);
  ring.visible = false;
  scene.add(ring);

  function endIntro() {
    if (!intro) return;
    const wasFull = intro.full;
    intro = null;
    if (wasFull) renderer.clippingPlanes = [];
    ring.visible = false;
    fitCamera();
    try { localStorage.setItem(INTRO_KEY, '1'); } catch (e) { /* покажем ещё раз */ }
    requestRender();
  }
  function startIntro(full) {
    const final = fitPose();
    const offset = final.pos.clone().sub(final.target);
    const from = full
      ? final.target.clone().add(new THREE.Vector3(final.dist * 0.95, final.dist * 0.12, -final.dist * 0.45))
      : final.target.clone().add(offset.multiplyScalar(1.35));
    const dur = full ? 4.2 : 1.1;
    const a0 = Math.atan2(from.z - final.target.z, from.x - final.target.x);
    let a1 = Math.atan2(final.pos.z - final.target.z, final.pos.x - final.target.x);
    if (full && a1 < a0) a1 += Math.PI * 2;
    const r0 = Math.hypot(from.x - final.target.x, from.z - final.target.z);
    const r1 = Math.hypot(final.pos.x - final.target.x, final.pos.z - final.target.z);
    let t = 0;
    intro = { full };
    if (full) {
      clip.constant = 0.02;
      renderer.clippingPlanes = [clip];
      ring.visible = true;
    }
    controls.target.copy(final.target);
    camera.position.copy(from);
    camera.lookAt(final.target);
    animate((dt) => {
      if (!intro) return false;
      t = Math.min(1, t + dt / dur);
      const k = full ? easeInOut(t) : easeOut(t);
      const a = a0 + (a1 - a0) * k;
      const r = r0 + (r1 - r0) * k;
      camera.position.set(final.target.x + Math.cos(a) * r, from.y + (final.pos.y - from.y) * k, final.target.z + Math.sin(a) * r);
      camera.lookAt(final.target);
      if (full) {
        const grow = easeOut(Math.min(1, t / 0.8));
        clip.constant = 0.02 + grow * (TOP + 14);
        ring.position.y = Math.min(TOP + 0.6, clip.constant);
        ring.visible = grow < 0.999;
      }
      if (t >= 1) { endIntro(); return false; }
      return true;
    });
  }
  const skip = () => { if (intro && intro.full) endIntro(); };
  canvas.addEventListener('pointerdown', skip);
  canvas.addEventListener('wheel', skip, { passive: true });
  window.addEventListener('keydown', skip);

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    view.setSize(w, h);
    camera.aspect = w / h;
    const panel = hooks.panelWidth ? hooks.panelWidth() : 0;
    if (panel > 0 && panel < w * 0.6) {
      camera.setViewOffset(w, h, -panel / 2, 0, w, h);
      freeAspect = (w - panel) / h;
    } else {
      camera.clearViewOffset();
      freeAspect = w / h;
    }
    camera.updateProjectionMatrix();
    if (!userMoved && !intro) fitCamera();
    requestRender();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  let seen = false;
  try { seen = localStorage.getItem(INTRO_KEY) === '1'; } catch (e) { seen = true; }
  if (!reduced()) startIntro(!seen);

  return {
    setFilter, highlightFloor, render: requestRender, renderer, view, scene, camera, controls, TOP,
    setTime, get time() { return dayNight.mode; }, skipIntro: skip,
    get introPlaying() { return !!intro; },
  };
}
