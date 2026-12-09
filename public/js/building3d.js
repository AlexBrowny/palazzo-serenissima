// Обзорный 3D-вид дома Palazzo Serenissima с орбитальной камерой, подсветкой этажа под курсором
// и выбором квартир по числу комнат. Мир и фасад строятся в world3d.js.
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { THREE } from './three/common.js';
import { createView } from './three/renderkit.js';
import { buildEnvironment, buildFacade } from './world3d.js';

const DARK = new THREE.Color(0x27374a);
const WARM = new THREE.Color(0xf2cf86);
const GOLD = new THREE.Color(0xffc94d);
const DIM = new THREE.Color(0x1d2733);

export function createFacade(canvas, building, hooks = {}) {
  const P = building.plate;
  const W = P.width / 100;
  const D = P.depth / 100;
  const FH = building.floorHeight / 100;
  const N = building.floorsCount;
  const TOP = N * FH;
  const cx = W / 2;
  const cz = D / 2;

  const view = createView(canvas, { shadows: false, bloom: 0.7, onChange: () => requestRender() });
  const renderer = view.renderer;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xcfe0ee);
  scene.fog = new THREE.Fog(0xdfe6e8, 200, 520);
  const camera = new THREE.PerspectiveCamera(42, 1, 1, 1500);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(cx, TOP * 0.42, cz);
  controls.minDistance = 25;
  controls.maxDistance = 260;
  controls.maxPolarAngle = Math.PI * 0.495;

  let queued = false;
  const render = () => {
    queued = false;
    if (canvas.clientWidth > 0) view.render(scene, camera);
  };
  const requestRender = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(render);
  };
  controls.addEventListener('change', requestRender);

  scene.add(new THREE.HemisphereLight(0xfff4e2, 0x9aa4ad, 1.35));
  const sun = new THREE.DirectionalLight(0xfff0d2, 2.4);
  sun.position.set(-70, 110, 120);
  scene.add(sun);
  scene.add(buildEnvironment());
  const facade = buildFacade(building);
  scene.add(facade);
  const walls = facade.userData.walls;
  const instances = facade.userData.instances;
  const roof = facade.userData.roof;

  // ---------- Выбор этажа ----------
  const band = new THREE.Mesh(
    new THREE.BoxGeometry(W + 1.4, FH, D + 1.4),
    new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.3, depthWrite: false })
  );
  band.visible = false;
  scene.add(band);

  function highlightFloor(n) {
    band.visible = !!n;
    if (n) band.position.set(cx, (n - 0.5) * FH, cz);
    requestRender();
  }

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
    if (ev.buttons) return;
    const n = floorAt(ev);
    if (n !== hovered) {
      hovered = n;
      highlightFloor(n);
      if (hooks.onHover) hooks.onHover(n, ev);
    }
    canvas.style.cursor = n ? 'pointer' : 'grab';
  });
  canvas.addEventListener('pointerleave', () => {
    if (hovered) { hovered = null; highlightFloor(null); if (hooks.onHover) hooks.onHover(null); }
  });
  canvas.addEventListener('pointerdown', (ev) => { down = { x: ev.clientX, y: ev.clientY }; });
  canvas.addEventListener('pointerup', (ev) => {
    if (!down) return;
    const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y);
    down = null;
    if (moved > 5) return;
    const n = floorAt(ev);
    if (n && hooks.onPick) hooks.onPick(n);
  });

  // ---------- Подсветка по числу комнат ----------
  function setFilter(rooms) {
    const touched = new Set();
    for (const ins of instances) {
      const match = rooms && ins.flat.rooms === rooms;
      ins.mesh.setColorAt(ins.index, rooms ? (match ? GOLD : DIM) : (ins.lit ? WARM : DARK));
      touched.add(ins.mesh);
    }
    touched.forEach((m) => { m.instanceColor.needsUpdate = true; });
    requestRender();
  }

  // Начальный ракурс: с юго-запада; дом целиком в любом окне
  let userMoved = false;
  controls.addEventListener('start', () => { userMoved = true; });
  function fitCamera() {
    const radius = 0.5 * Math.hypot(W, D, TOP + 26);
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const dist = (radius / Math.sin(Math.min(vfov, hfov) / 2)) * 0.9;
    const dir = new THREE.Vector3(-0.38, 0.18, 1).normalize();
    controls.target.set(cx, TOP * 0.5, cz);
    camera.position.copy(controls.target).addScaledVector(dir, dist);
    controls.update();
  }

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    view.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!userMoved) fitCamera();
    requestRender();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  return { setFilter, highlightFloor, render: requestRender, renderer, view, scene, camera, controls, TOP };
}
