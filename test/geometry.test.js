const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../public/js/geometry.js');

const room = { width: 400, length: 300, height: 270 };
const item = (o) => ({ id: 'a', name: 'A', w: 100, l: 50, h: 80, x: 0, y: 0, rot: 0, ...o });

test('footprint учитывает поворот', () => {
  assert.deepEqual(G.footprint(item({ rot: 90 })), { x: 0, y: 0, w: 50, l: 100 });
});

test('выход за каждую стену с числом см', () => {
  assert.deepEqual(G.validate(item({ x: -5, y: -7 }), room, []), [
    { type: 'wall', side: 'left', cm: 5 },
    { type: 'wall', side: 'top', cm: 7 },
  ]);
  assert.deepEqual(G.validate(item({ x: 312, y: 260 }), room, []), [
    { type: 'wall', side: 'right', cm: 12 },
    { type: 'wall', side: 'bottom', cm: 10 },
  ]);
});

test('высота выше потолка', () => {
  assert.deepEqual(G.validate(item({ h: 285 }), room, []), [{ type: 'height', cm: 15 }]);
});

test('пересечение и касание', () => {
  const b = item({ id: 'b', name: 'B', x: 100, y: 0 });
  assert.equal(G.validate(item(), room, [b]).length, 0, 'касание краями разрешено');
  const r = G.validate(item({ x: 1 }), room, [b]);
  assert.equal(r.length, 1);
  assert.equal(r[0].type, 'overlap');
  assert.equal(r[0].with.id, 'b');
});

test('поворот вокруг центра и у стены', () => {
  const r = G.rotate(item({ x: 100, y: 100 }));
  assert.deepEqual([r.x, r.y, r.rot], [125, 75, 90]);
  const atWall = G.rotate(item({ w: 200, l: 50 }));
  assert.ok(G.validate(atWall, room, []).some((x) => x.type === 'wall'));
});

test('четыре поворота по кругу, центр на месте', () => {
  let it = item({ x: 100, y: 100 });
  const rots = [];
  for (let i = 0; i < 4; i++) {
    it = G.rotate(it);
    rots.push(it.rot);
  }
  assert.deepEqual(rots, [90, 180, 270, 0]);
  assert.deepEqual([it.x, it.y], [100, 100]);
  assert.deepEqual(G.footprint(item({ rot: 180 })), { x: 0, y: 0, w: 100, l: 50 });
  assert.deepEqual(G.footprint(item({ rot: 270 })), { x: 0, y: 0, w: 50, l: 100 });
});

test('findPlace сохраняет разворот на 180, если помещается', () => {
  assert.equal(G.findPlace(item({ rot: 180, x: -10 }), room, []).rot, 180);
});

test('findPlace в пустой комнате', () => {
  assert.deepEqual(G.findPlace(item({ x: -50 }), room, []), { ok: true, x: 0, y: 0, rot: 0 });
});

test('findPlace обходит другую мебель и поворачивает', () => {
  const big = item({ id: 'b', w: 350, l: 300 }); // свободна полоса 50×300 справа
  const r = G.findPlace(item({ w: 300, l: 50 }), room, [big]);
  assert.deepEqual(r, { ok: true, x: 350, y: 0, rot: 90 });
});

test('нехватка: кровать 160 в комнате шириной 150', () => {
  const small = { width: 150, length: 250, height: 270 };
  const r = G.findPlace(item({ w: 160, l: 200, h: 45 }), small, []);
  assert.equal(r.ok, false);
  assert.equal(r.deficit.width, 10);
  assert.equal(r.deficit.length, 50); // 160×150 после поворота
});

test('нехватка из-за другой мебели', () => {
  const block = item({ id: 'b', w: 400, l: 260 }); // свободна полоса 400×40
  const r = G.findPlace(item({ w: 100, l: 50 }), room, [block]);
  assert.equal(r.ok, false);
  assert.equal(r.deficit.length, 10);
  assert.equal(r.deficit.width, 60); // после поворота: 50×40
});

test('нехватка по высоте', () => {
  assert.deepEqual(G.findPlace(item({ h: 290 }), room, []), { ok: false, deficit: { height: 20 } });
});
