// Тур по дому: единый мир от подземного паркинга до крыши. Можно зайти в квартиру, открыть двери,
// переставить мебель, спуститься и подняться на лифте или по лестнице, выйти на крышу.
// Координаты везде — на плане этажа (см); у каждого уровня n высота пола (n − 1) · 3,3 м.
import { THREE, disposeTree, fontsReady } from './three/common.js';
import { createDayNight } from './three/daynight.js';
import * as walker from './three/walker.js';
import { buildEnvironment, buildFacade, arcadeOpenings } from './world3d.js';
import { buildLevel, pointToFloor, rectToFloor, setFurnitureObstacles } from './levels3d.js';
import { levelCm, levelName, stairHeight, inShaft, liftAt, LIFTS, FH, LEVEL_MIN, LEVEL_MAX } from './core3d.js';

const POOL = 14; // одновременно горящих ламп: число ламп постоянно, чтобы не перекомпилировать шейдеры
const SENSOR_IDLE = 0.35; // яркость лампы с датчиком, когда рядом никого нет
const SENSOR_RANGE = 6; // м: ближе этого лампа разгорается полностью
const DOOR_MS = 650; // закрытие и открытие дверей лифта
const FURN_KEY = 'apt-furnished';
let touring = false;

const json = (url) => fetch(url).then((r) => {
  if (!r.ok) throw new Error(url);
  return r.json();
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Ошибка входа в тур: оверлей уже скрыт, поэтому пишем в строку сообщений страницы (или в окно)
function report(text) {
  const el = document.getElementById('message');
  if (!el) { window.alert(text); return; }
  el.className = 'message error';
  el.textContent = text;
}

// Забрать из группы все лампы и общий свет: вместо них светит небольшой пул ламп рядом с игроком
function harvestLights(group) {
  group.updateMatrixWorld(true);
  const spots = [];
  const kill = [];
  group.traverse((o) => {
    if (o.isPointLight) {
      const p = new THREE.Vector3();
      o.getWorldPosition(p);
      // sensor — лампа общей зоны: днём и вдали горит вполсилы, рядом с человеком разгорается
      const sensor = !!o.userData.sensor;
      spots.push({ p, color: o.color.getHex(), intensity: o.intensity, distance: o.distance, sensor, k: sensor ? SENSOR_IDLE : 1 });
      kill.push(o);
    } else if (o.isHemisphereLight || o.isAmbientLight) kill.push(o);
  });
  for (const o of kill) { o.parent.remove(o); if (o.dispose) o.dispose(); }
  return spots;
}

// startTour({ level | flatId, parking, onClose })
export async function startTour(opts = {}) {
  if (touring) return;
  touring = true;
  const say = (text, ms) => walker.toast(text, ms);
  try {
    const [building] = await Promise.all([json('/api/building'), fontsReady()]); // таблички и табло — шрифтами сайта
    const ceiling = building.ceiling;
    const parking = opts.parking || await json(`/api/parking?variant=${Math.floor(Math.random() * 1e6)}`);
    // Данные жилых этажей (планировки и мебель) грузятся с сервера и кэшируются; data — когда готово
    const floors = new Map(); // n -> { data, p }
    const loadFloor = (n) => {
      if (n < 2 || n > 16) return Promise.resolve(null);
      let e = floors.get(n);
      if (!e) {
        e = { data: null, p: null };
        e.p = json(`/api/floors/${n}?items=1`).then((d) => { e.data = d; return d; });
        // неудачный запрос не кэшируем: следующая попытка (лифт, лестница) пойдёт заново
        e.p.catch(() => { if (floors.get(n) === e) floors.delete(n); });
        floors.set(n, e);
      }
      return e.p;
    };
    const floorData = (n) => (n < 2 || n > 16 ? null : (floors.get(n) && floors.get(n).data));
    let furnished = true;
    try { furnished = localStorage.getItem(FURN_KEY) !== '0'; } catch (e) { /* по умолчанию с мебелью */ }

    // старт: квартира или уровень
    let startLevel = opts.level != null ? opts.level : 1;
    let startFlat = null;
    if (opts.flatId) {
      startFlat = building.flats.find((f) => f.id === opts.flatId);
      if (startFlat) startLevel = startFlat.floor;
    }
    await Promise.all([loadFloor(startLevel), loadFloor(startLevel + 1), loadFloor(startLevel - 1)]);
    // со страницы квартиры тур открывается с той же расстановкой мебели, что на схеме
    if (startFlat && opts.variant) {
      const entry = floorData(startLevel) && floorData(startLevel).flats.find((e) => e.flat.id === startFlat.id);
      if (entry) entry.items = (await json(`/api/apartments/${startFlat.id}?variant=${opts.variant}`)).items;
    }

    // ---------- Мир ----------
    const root = new THREE.Scene();
    root.background = new THREE.Color(0xdde8f1);
    root.fog = new THREE.Fog(0xdae3eb, 260, 760);
    const env = buildEnvironment();
    root.add(env);
    const hemi = new THREE.HemisphereLight(0xf3f7ff, 0xb8bfc6, 1.15);
    root.add(hemi);
    // день и ночь: общий с главной выбор; свечение подключится, когда появится вид прогулки
    let dayNight = createDayNight({ scene: root, hemi, hemiScale: 0.45 });
    const pool = [];
    for (let i = 0; i < POOL; i++) {
      const l = new THREE.PointLight(0xfff0d8, 0, 0, 2);
      root.add(l);
      pool.push(l);
    }
    const arcade = arcadeOpenings();
    let shell = null;
    let lvl = null;
    let current = -1;
    let spots = [];
    let poolTimer = 0;
    let where = null;

    // liftOpen: false — прибыли на лифте, двери кабины пока закрыты
    function applyLevel(n, liftOpen = true) {
      if (lvl) { root.remove(lvl.group); lvl.dispose(); }
      if (shell) { root.remove(shell); disposeTree(shell); }
      shell = buildFacade(building, { skipFloor: n >= 1 && n <= 16 ? n : 0, roof: n !== 17 });
      shell.visible = n !== 0;
      root.add(shell);
      lvl = buildLevel(n, {
        building, ceiling, furnished, arcade, parking, floorData: floorData(n),
        getRun: walker.getRun,
        say,
        liftOpen,
      });
      root.add(lvl.group);
      spots = harvestLights(lvl.group);
      current = n;
      poolTimer = 0;
      updateWhere();
      // соседние этажи заранее: лестница переключает уровни без задержки
      loadFloor(n + 1);
      loadFloor(n - 1);
    }

    function whereText(n, flat) {
      if (n === 0) return t('whereParking');
      if (n === 1) return t('whereLobby');
      if (n === 17) return t('whereRoof');
      return flat ? t('whereFlat', { n: n, flat: flat.flat.number }) : t('whereFloor', { n });
    }
    function updateWhere() {
      const overlay = document.getElementById('scene3d');
      if (!overlay) return;
      if (!where) {
        where = document.createElement('div');
        where.className = 'where3d';
        overlay.appendChild(where);
      }
      const run = walker.getRun();
      const flat = run && lvl ? lvl.flats.find((f) => {
        const r = rectToFloor(f.flat, { x: 0, y: 0, w: f.flat.w, l: f.flat.d });
        return run.pos.x > r.x && run.pos.x < r.x + r.w && run.pos.y > r.y && run.pos.y < r.y + r.l;
      }) : null;
      const txt = whereText(current, flat);
      if (where.textContent !== txt) where.textContent = txt;
    }

    applyLevel(startLevel);

    // ---------- Старт ----------
    const bounds = { x0: 0, y0: parking.origin.y, width: parking.width, length: building.plate.depth - parking.origin.y };
    const place = placeFor(startLevel, startFlat);
    function placeFor(n, flatInfo) {
      if (flatInfo) {
        const entry = floorData(n).flats.find((e) => e.flat.id === flatInfo.id);
        const sp = pointToFloor(entry.flat, entry.layout.spawn.x, entry.layout.spawn.y);
        return { pos: sp, look: pointToFloor(entry.flat, entry.layout.lookAt.x, entry.layout.lookAt.y) };
      }
      if (n === 0) {
        return {
          pos: { x: parking.spawn.x + parking.origin.x, y: parking.spawn.y + parking.origin.y },
          look: { x: parking.lookAt.x + parking.origin.x, y: parking.lookAt.y + parking.origin.y },
        };
      }
      if (n === 1) return { pos: { x: 1500, y: 700 }, look: { x: 2300, y: 1100 } };
      if (n === 17) return { pos: { x: 2100, y: 1000 }, look: { x: 2100, y: 850 } };
      return { pos: { x: 2300, y: 1000 }, look: { x: 2075, y: 1100 } };
    }
    const spawn = window.Walk.spawnPoint(bounds, lvl.obstacles, window.Walk.PLAYER_RADIUS, place.pos);

    // ---------- Лифт ----------
    let riding = false;
    async function ride(target) {
      const run = walker.getRun();
      if (!run || riding || target === current || target < LEVEL_MIN || target > LEVEL_MAX) return;
      riding = true;
      run.frozen = true;
      walker.setPanel(null);
      say(t('ridingTo', { l: levelName(target) }), 1600);
      const from = current;
      const dir = target > from ? 1 : -1;
      // тур могли закрыть во время любого ожидания: тогда дальше ничего не делаем
      const alive = () => walker.getRun() === run;
      let arrived = false;
      try {
        // 1. двери закрываются, следующий этаж грузится заранее
        lvl.setLiftDoor(false);
        // ошибку загрузки ловим сразу: тур могут закрыть раньше, чем мы дойдём до await
        const loading = loadFloor(target).then(() => true, () => false);
        await sleep(DOOR_MS);
        if (!alive()) return;
        // 2. табло отсчитывает этажи (на длинной поездке быстрее, всего не больше ~1,6 с)
        const steps = Math.abs(target - from);
        const per = Math.max(60, Math.min(220, 1600 / steps));
        for (let k = from + dir; dir > 0 ? k <= target : k >= target; k += dir) {
          lvl.core.display.set(levelName(k), dir);
          await sleep(per);
          if (!alive()) return;
        }
        // 3. короткое затемнение: новый уровень, двери ещё закрыты
        await walker.fade(true, 260);
        if (!alive()) return;
        if (!(await loading)) throw new Error('floor ' + target);
        if (!alive()) return;
        applyLevel(target, false);
        walker.replaceScene(root, lvl.obstacles);
        walker.teleport({ pos: { x: LIFTS[0].cx, y: 1235 }, base: levelCm(target), yaw: 0, pitch: -0.04 });
        arrived = true;
      } catch (e) {
        say(t('rideError'));
      } finally {
        if (alive()) {
          await walker.fade(false, 380);
          // 4. двери открываются
          if (lvl) lvl.setLiftDoor(true);
          if (arrived) await sleep(DOOR_MS * 0.6);
          run.frozen = false;
        }
        riding = false;
      }
    }

    function panelHtml() {
      let btns = '';
      for (let k = LEVEL_MAX; k >= LEVEL_MIN; k--) {
        btns += `<button type="button" data-level="${k}" class="${k === current ? 'cur' : ''}">${levelName(k)}</button>`;
      }
      return `<h3>${t('liftTitle')}</h3><p>${t('liftHint')}</p><div class="floors">${btns}</div>`;
    }

    // цифры: набор номера этажа
    let digits = '';
    let digitTimer = 0;
    const hotkeys = {};
    const inCab = () => { const r = walker.getRun(); return r && liftAt(r.pos) === 0; };
    for (let d = 0; d <= 9; d++) {
      hotkeys['Digit' + d] = () => {
        if (!inCab()) return;
        digits += d;
        clearTimeout(digitTimer);
        const go = () => { const n = Number(digits); digits = ''; if (n >= 1 && n <= 16) ride(n); };
        if (digits.length >= 2 || Number(digits) > 1) go();
        else digitTimer = setTimeout(go, 900);
      };
    }
    hotkeys.KeyP = () => { if (inCab()) ride(0); };
    // Q — качество графики (под коротким затемнением: смена теней перекомпилирует шейдеры)
    hotkeys.KeyQ = async () => {
      await walker.fade(true, 160);
      window.__quality.toggle();
      say(t(window.__quality.get() === 'high' ? 'qualityHighOn' : 'qualityFastOn'), 1400);
      await walker.fade(false, 260);
    };
    // N — день или ночь
    hotkeys.KeyN = () => {
      if (!dayNight.animating) dayNight.toggle();
      say(t(dayNight.mode === 'night' ? 'nightOn' : 'dayOn'), 1400);
    };
    hotkeys.KeyR = () => { if (inCab()) ride(LEVEL_MAX); };

    // F — случайно переставить мебель в квартире, где стоит игрок
    let shuffling = false;
    hotkeys.KeyF = async () => {
      const run = walker.getRun();
      if (!run || shuffling || !lvl) return;
      const info = lvl.flats.find((f) => {
        const r = rectToFloor(f.flat, { x: 0, y: 0, w: f.flat.w, l: f.flat.d });
        return run.pos.x > r.x && run.pos.x < r.x + r.w && run.pos.y > r.y && run.pos.y < r.y + r.l;
      });
      if (!info) { say(t('shuffleHere')); return; }
      shuffling = true;
      try {
        const next = await json(`/api/apartments/${info.flat.id}?variant=${Math.floor(Math.random() * 1e6)}`);
        info.items = next.items;
        info.apt.userData.setItems(next.items);
        info.apt.userData.furniture.visible = furnished;
        setFurnitureObstacles(info, lvl.obstacles, next.items, furnished);
        // если мебель оказалась под игроком — отодвигаем его на свободное место
        const free = window.Walk.spawnPoint(bounds, lvl.obstacles, window.Walk.PLAYER_RADIUS, run.pos);
        if (free) run.pos = free;
        say(t('shuffled'));
      } catch (e) {
        say(t('aptNotFound'));
      }
      shuffling = false;
    };

    // V — убрать/вернуть мебель во всём этаже
    hotkeys.KeyV = () => {
      if (!lvl) return;
      furnished = !furnished;
      try { localStorage.setItem(FURN_KEY, furnished ? '1' : '0'); } catch (e) { /* не страшно */ }
      for (const info of lvl.flats) {
        info.apt.userData.furniture.visible = furnished;
        setFurnitureObstacles(info, lvl.obstacles, info.items, furnished);
      }
      // вернувшаяся мебель могла встать на место игрока — отодвигаем его
      const run = walker.getRun();
      if (run) {
        const free = window.Walk.spawnPoint(bounds, lvl.obstacles, window.Walk.PLAYER_RADIUS, run.pos);
        if (free) run.pos = free;
      }
      say(furnished ? t('furnishedOn') : t('furnishedOff'));
    };

    // ---------- Каждый кадр ----------
    function onFrame(dt, run) {
      lvl.update(dt);
      dayNight.update(dt);

      // этаж меняется, когда по лестнице поднялись или спустились на полэтажа
      if (!riding && inShaft(run.pos) && Math.abs(run.base - levelCm(current)) >= FH / 2) {
        const n = Math.max(LEVEL_MIN, Math.min(LEVEL_MAX, Math.round(run.base / FH) + 1));
        if (n !== current) {
          if (n < 2 || n > 16 || floorData(n)) { applyLevel(n); walker.replaceScene(root, lvl.obstacles); } else loadFloor(n);
        }
      }

      // кабина лифта: панель выбора этажа
      walker.setPanel(!riding && inCab() ? panelHtml() : null);

      // лампы рядом с игроком; лампы общих зон разгораются по датчику движения
      const cam = run.camera.position;
      const ease = Math.min(1, dt * 3.5);
      for (const sp of spots) {
        if (!sp.sensor) continue;
        const want = sp.p.distanceTo(cam) < SENSOR_RANGE ? 1 : SENSOR_IDLE;
        sp.k += (want - sp.k) * ease;
      }
      poolTimer -= dt;
      if (poolTimer <= 0) {
        poolTimer = 0.25;
        const scored = spots.map((s) => ({ s, d: s.p.distanceTo(cam) / Math.sqrt(s.intensity + 1) }));
        scored.sort((a, b) => a.d - b.d);
        pool.forEach((l, i) => {
          const sp = scored[i] && scored[i].s;
          l.userData.spot = sp || null;
          if (!sp) { l.intensity = 0; return; }
          l.position.copy(sp.p);
          l.color.setHex(sp.color);
          l.distance = sp.distance;
        });
        updateWhere();
      }
      for (const l of pool) l.intensity = l.userData.spot ? l.userData.spot.intensity * l.userData.spot.k : 0;
    }

    function cleanup() {
      touring = false;
      clearTimeout(digitTimer);
      if (lvl) lvl.dispose();
      if (shell) disposeTree(shell);
      disposeTree(env);
      if (where && where.parentNode) where.parentNode.removeChild(where);
      where = null;
      if (opts.onClose) opts.onClose();
    }

    window.__tour = { ride, applyLevel, get lvl() { return lvl; }, get current() { return current; }, root };
    await walker.enter({
      height: opts.height || walker.readSavedHeight(),
      ceiling,
      bounds,
      obstacles: lvl.obstacles,
      spawn,
      base: levelCm(startLevel),
      lookAt: place.look,
      heightAt: (pos, base) => stairHeight(pos, base),
      interactables: () => lvl.interactables(),
      hotkeys,
      onFrame,
      onClose: cleanup,
      keepScene: true,
      title: t('tourTitle'),
      help: t('tourHelp'),
      onError: (key) => { touring = false; report(t(key)); },
      build: async () => root,
    });
    // теперь у прогулки есть вид со свечением: день и ночь управляют и силой bloom
    dayNight = createDayNight({ scene: root, hemi, view: walker.getView(), hemiScale: 0.45, bloomScale: 0.5 });
    const panel = walker.panelElement();
    if (panel) {
      panel.onclick = (e) => {
        const b = e.target.closest('button[data-level]');
        if (b) ride(Number(b.dataset.level));
      };
    }
  } catch (e) {
    touring = false;
    console.error(e);
    report(t('tourError'));
  }
}
