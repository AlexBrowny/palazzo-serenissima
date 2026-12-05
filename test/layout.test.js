const test = require('node:test');
const assert = require('node:assert/strict');
const Layout = require('../public/js/layout.js');
const Building = require('../public/js/building.js');
const G = require('../public/js/geometry.js');
const W = require('../public/js/walk.js');
const config = require('../building.json');

const building = Building.buildBuilding(config);
const layouts = building.flats.map((f) => ({ flat: f, apt: building.layoutOf(f.id) }));

// Ещё один набор: много зёрен и ширин, чтобы поймать редкие случаи
const sweep = [];
for (const [rooms, widths, corners] of [
  [1, [600, 650, 700], [null]],
  [2, [850, 900, 950, 1000, 1050, 1100], [null]],
  [3, [1150, 1200, 1250, 1300], [null]],
  [2, [1100, 1150, 1200, 1250], ['left', 'right']],
  [3, [1300, 1350, 1400], ['left', 'right']],
]) {
  for (const w of widths) {
    for (const corner of corners) {
      for (let s = 0; s < 25; s++) {
        sweep.push({ spec: { id: `s${s}`, w, rooms, corner, seed: 'sweep' + s }, apt: Layout.generateApartment({ id: `s${s}`, w, rooms, corner, seed: 'sweep' + s }) });
      }
    }
  }
}
const all = [...layouts.map((l) => ({ spec: { w: l.apt.w, rooms: l.flat.rooms, corner: l.flat.corner }, apt: l.apt })), ...sweep];

const byId = (apt, id) => apt.rooms.find((r) => r.id === id);

test('комнаты покрывают квартиру без зазоров и пересечений', () => {
  for (const { apt } of all) {
    const total = apt.rooms.reduce((s, r) => s + r.w * r.l, 0);
    assert.equal(total, apt.w * apt.d, `площадь ${apt.id}`);
    for (const r of apt.rooms) {
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= apt.w && r.y + r.l <= apt.d, `${apt.id}/${r.id} в границах`);
    }
    for (let i = 0; i < apt.rooms.length; i++) {
      for (let j = i + 1; j < apt.rooms.length; j++) {
        assert.ok(!G.intersects(apt.rooms[i], apt.rooms[j]), `${apt.id}: ${apt.rooms[i].id} пересекает ${apt.rooms[j].id}`);
      }
    }
  }
});

test('число комнат от 1 до 3 и совпадает с заказанным', () => {
  for (const { spec, apt } of all) {
    assert.ok(apt.rooms_n >= 1 && apt.rooms_n <= 3);
    assert.equal(apt.rooms_n, spec.rooms, apt.id);
  }
});

test('все комнаты достижимы от входа по дверям', () => {
  for (const { apt } of all) {
    const entrance = apt.doors.find((d) => d.a === null);
    assert.ok(entrance, 'есть входная дверь');
    const seen = new Set([entrance.b]);
    const queue = [entrance.b];
    while (queue.length) {
      const cur = queue.pop();
      for (const d of apt.doors) {
        if (d.a === null) continue;
        const next = d.a === cur ? d.b : d.b === cur ? d.a : null;
        if (next && !seen.has(next)) { seen.add(next); queue.push(next); }
      }
    }
    assert.equal(seen.size, apt.rooms.length, `${apt.id}: недостижимо ${apt.rooms.filter((r) => !seen.has(r.id)).map((r) => r.id)}`);
  }
});

test('каждая дверь целиком лежит на общей стене двух комнат', () => {
  for (const { apt } of all) {
    for (const d of apt.doors) {
      const hall = byId(apt, d.b);
      if (d.a === null) {
        assert.equal(d.y, 0);
        assert.ok(d.x - d.w / 2 >= hall.x && d.x + d.w / 2 <= hall.x + hall.w, 'входная дверь в стене прихожей');
        continue;
      }
      const se = Layout.sharedEdge(byId(apt, d.a), byId(apt, d.b));
      assert.ok(se, `${apt.id}: у ${d.a} и ${d.b} нет общей стены`);
      assert.equal(se.axis, d.axis);
      const along = d.axis === 'x' ? d.x : d.y;
      const pos = d.axis === 'x' ? d.y : d.x;
      assert.equal(pos, se.pos);
      assert.ok(along - d.w / 2 >= se.lo && along + d.w / 2 <= se.hi, `${apt.id}: дверь ${d.a}-${d.b} выходит за стену`);
    }
  }
});

test('окна — только на наружных стенах своих комнат', () => {
  for (const { apt } of all) {
    for (const win of apt.windows) {
      const r = byId(apt, win.room);
      if (win.wall === 'F') {
        assert.equal(r.y + r.l, apt.d, `${apt.id}: окно ${win.room} не на фасаде`);
        assert.ok(win.c - win.w / 2 >= r.x && win.c + win.w / 2 <= r.x + r.w, 'окно в пределах комнаты');
      } else {
        assert.ok(apt.corner, `${apt.id}: боковое окно только у угловой`);
        assert.equal(win.wall, apt.corner === 'left' ? 'L' : 'R');
        assert.equal(win.wall === 'L' ? r.x : r.x + r.w, win.wall === 'L' ? 0 : apt.w);
        assert.ok(win.c - win.w / 2 >= r.y && win.c + win.w / 2 <= r.y + r.l);
      }
    }
  }
});

test('у жилых комнат и кухни есть окно', () => {
  for (const { apt } of all) {
    for (const r of apt.rooms) {
      if (Layout.LIVING_TYPES.includes(r.type) || r.type === 'kitchen') {
        assert.ok(apt.windows.some((w) => w.room === r.id), `${apt.id}: у ${r.id} нет окна`);
      }
    }
  }
});

test('минимальные размеры комнат', () => {
  const MIN = { bedroom: 300, living: 350, room: 340, salotto: 450, kitchenliving: 440, kitchen: 240 };
  for (const { apt } of all) {
    for (const r of apt.rooms) {
      if (MIN[r.type]) assert.ok(Math.min(r.w, r.l) >= MIN[r.type], `${apt.id}/${r.id} ${r.w}×${r.l}`);
      if (r.type === 'bath') assert.ok(r.w >= 170 && r.l >= 200, `${apt.id}/${r.id} ${r.w}×${r.l}`);
      if (r.type === 'ensuite') assert.ok(r.w >= 170 && r.l >= 200);
    }
  }
});

test('угловая квартира: салотто и окна на два фасада; рядовая — без них', () => {
  for (const { apt } of all) {
    const salotto = apt.rooms.find((r) => r.type === 'salotto');
    const sides = new Set(apt.windows.map((w) => w.wall));
    if (apt.corner) {
      assert.ok(salotto, `${apt.id}: нет салотто`);
      assert.equal(salotto.l, apt.d, 'салотто на всю глубину');
      assert.ok(sides.has('F') && sides.has(apt.corner === 'left' ? 'L' : 'R'), 'два фасада');
      assert.ok(apt.rooms.some((r) => r.type === 'ensuite'), 'хозяйская спальня с ванной');
    } else {
      assert.ok(!salotto && sides.size === 1 && sides.has('F'));
    }
  }
});

test('угловые планировки отличаются от рядовых', () => {
  const sig = (apt) => apt.rooms.map((r) => r.type).sort().join(',');
  const corner = new Set(layouts.filter((l) => l.flat.corner).map((l) => sig(l.apt)));
  const middle = new Set(layouts.filter((l) => !l.flat.corner).map((l) => sig(l.apt)));
  for (const s of corner) assert.ok(!middle.has(s), `состав комнат угловой не должен встречаться у рядовых: ${s}`);
});

test('случайность по зерну: одинаковое зерно — одна планировка, разное — разные', () => {
  const spec = { id: '05-02', w: 1000, rooms: 2, corner: null, seed: 'serenissima' };
  assert.deepEqual(Layout.generateApartment(spec), Layout.generateApartment({ ...spec }));
  const shapes = new Set();
  for (let s = 0; s < 20; s++) {
    shapes.add(JSON.stringify(Layout.generateApartment({ ...spec, seed: 's' + s }).rooms));
  }
  assert.ok(shapes.size > 10, 'планировки заметно различаются');
});

test('проходы: через проём можно пройти, закрытая входная дверь и стены держат', () => {
  const r = W.PLAYER_RADIUS;
  for (const { apt } of all) {
    const free = (x, y) => !apt.solids.some((s) => W.circleHitsRect(x, y, r, s));
    for (const d of apt.doors) {
      if (d.a === null) assert.ok(!free(d.x, d.y + 10), 'входная дверь закрыта');
      else assert.ok(free(d.x, d.y), `${apt.id}: проём ${d.a}-${d.b} непроходим`);
    }
    assert.ok(free(apt.spawn.x, apt.spawn.y), 'точка появления свободна');
  }
});

test('площади посчитаны', () => {
  for (const { apt } of layouts) {
    assert.equal(apt.area.total, (apt.w * apt.d) / 10000);
    assert.ok(apt.area.living > 0 && apt.area.living < apt.area.total);
  }
});
