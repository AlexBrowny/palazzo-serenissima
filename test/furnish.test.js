const test = require('node:test');
const assert = require('node:assert/strict');
const Building = require('../public/js/building.js');
const Furnish = require('../public/js/furnish.js');
const G = require('../public/js/geometry.js');
const W = require('../public/js/walk.js');
const config = require('../building.json');
const catalog = require('../catalog.json');

const building = Building.buildBuilding(config);
// Основной вариант всех квартир и ещё несколько вариантов случайной перестановки
const VARIANTS = [0, 1, 2, 7];
const furnished = building.flats.flatMap((flat) => VARIANTS.map((variant) => {
  const apt = building.layoutOf(flat.id);
  return { flat, apt, variant, items: Furnish.furnish(apt, catalog, config.seed, variant) };
}));

test('мебель внутри своей комнаты и не пересекается', () => {
  for (const { apt, items } of furnished) {
    for (const it of items) {
      const room = apt.rooms.find((r) => r.id === it.room);
      const f = G.footprint(it);
      assert.ok(
        f.x >= room.inner.x && f.y >= room.inner.y && f.x + f.w <= room.inner.x + room.inner.w && f.y + f.l <= room.inner.y + room.inner.l,
        `${apt.id}: ${it.type} вышел за стены ${room.id}`
      );
      assert.ok(it.h <= 300, 'ниже потолка');
    }
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        assert.ok(!G.intersects(G.footprint(items[i]), G.footprint(items[j])), `${apt.id}: ${items[i].type} пересекает ${items[j].type}`);
      }
    }
  }
});

test('перед дверями мебели нет', () => {
  for (const { apt, items } of furnished) {
    for (const room of apt.rooms) {
      const zones = Furnish.doorZones(apt, room);
      for (const it of items.filter((i) => i.room === room.id)) {
        for (const z of zones) assert.ok(!G.intersects(G.footprint(it), z), `${apt.id}: ${it.type} перед дверью ${room.id}`);
      }
    }
  }
});

test('в каждой комнате по типу есть главная мебель', () => {
  const need = { bedroom: 'bed', room: 'bed', living: 'sofa', salotto: 'sofa', kitchenliving: 'kitchenset', kitchen: 'kitchenset', bath: 'bathtub', ensuite: 'bathtub', wc: 'toilet' };
  for (const { apt, items } of furnished) {
    for (const room of apt.rooms) {
      if (need[room.type]) {
        assert.ok(items.some((i) => i.room === room.id && i.type === need[room.type]), `${apt.id}: в ${room.id} нет ${need[room.type]}`);
      }
    }
  }
});

test('с мебелью по квартире можно пройти в каждую комнату (в любом варианте расстановки)', () => {
  const r = 26; // человек с запасом на плечи шире игрока в прогулке
  const step = 10;
  for (const { apt, items } of furnished) {
    const rects = [...apt.solids, ...items.map(G.footprint)];
    const free = (x, y) => x >= r && y >= r && x <= apt.w - r && y <= apt.d - r && !rects.some((o) => W.circleHitsRect(x, y, r, o));
    const key = (x, y) => x + ',' + y;
    const sx = Math.round(apt.spawn.x / step) * step;
    const sy = Math.round(apt.spawn.y / step) * step;
    assert.ok(free(sx, sy), 'точка появления свободна');
    const seen = new Set([key(sx, sy)]);
    const queue = [[sx, sy]];
    while (queue.length) {
      const [x, y] = queue.pop();
      for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (!seen.has(key(nx, ny)) && free(nx, ny)) { seen.add(key(nx, ny)); queue.push([nx, ny]); }
      }
    }
    for (const room of apt.rooms) {
      const reachable = [...seen].some((k) => {
        const [x, y] = k.split(',').map(Number);
        return x >= room.x && x <= room.x + room.w && y >= room.y && y <= room.y + room.l;
      });
      assert.ok(reachable, `${apt.id}: в ${room.id} не пройти`);
    }
  }
});

test('расстановка повторяется при том же зерне и варианте, другой вариант — другая мебель', () => {
  const { apt } = furnished[10];
  assert.deepEqual(Furnish.furnish(apt, catalog, config.seed, 3), Furnish.furnish(apt, catalog, config.seed, 3));
  const sig = (v) => JSON.stringify(Furnish.furnish(apt, catalog, config.seed, v).map((i) => [i.type, i.x, i.y, i.rot]));
  const set = new Set([0, 1, 2, 3, 4, 5].map(sig));
  assert.ok(set.size >= 5, 'варианты расстановки заметно различаются');
});

test('перед дверью остаётся проход в каждую комнату: от входа дойти до других дверей комнаты', () => {
  for (const { apt, items } of furnished) {
    for (const room of apt.rooms) {
      const doors = apt.doors.filter((d) => d.a === room.id || d.b === room.id);
      if (doors.length < 2) continue;
      const rects = items.filter((i) => i.room === room.id).map(G.footprint);
      const r = 22; // мебель расставляется с запасом 28 см, тест проверяет на другой сетке — чуть мягче
      const step = 10;
      const inner = room.inner;
      const free = (x, y) => x >= inner.x + r && y >= inner.y + r && x <= inner.x + inner.w - r && y <= inner.y + inner.l - r
        && !rects.some((f) => W.circleHitsRect(x, y, r, f));
      // стартуем из первой двери, идём к остальным
      const entry = (d) => (d.axis === 'x'
        ? { x: d.x, y: d.y + (room.y + room.l / 2 > d.y ? 60 : -60) }
        : { x: d.x + (room.x + room.w / 2 > d.x ? 60 : -60), y: d.y });
      const near = (p) => {
        let best = null;
        let bd = 1e9;
        for (let dy = -30; dy <= 30; dy += step) {
          for (let dx = -30; dx <= 30; dx += step) {
            const x = Math.round((p.x + dx) / step) * step;
            const y = Math.round((p.y + dy) / step) * step;
            if (free(x, y) && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = [x, y]; }
          }
        }
        return best;
      };
      const pts = doors.map((d) => near(entry(d)));
      assert.ok(pts.every(Boolean), `${apt.id}/${room.id}: перед дверью занято`);
      const seen = new Set([pts[0].join()]);
      const q = [pts[0]];
      while (q.length) {
        const [x, y] = q.pop();
        for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
          const n = [x + dx, y + dy];
          if (!seen.has(n.join()) && free(n[0], n[1])) { seen.add(n.join()); q.push(n); }
        }
      }
      assert.ok(pts.every((p) => seen.has(p.join())), `${apt.id}/${room.id}: двери комнаты не связаны проходом`);
    }
  }
});
