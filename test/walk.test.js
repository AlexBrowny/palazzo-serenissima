const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../public/js/walk.js');

const room = { width: 400, length: 300, height: 270 };
const bed = { id: 'b', w: 160, l: 200, h: 45, x: 0, y: 0, rot: 0 };

test('упор в стену', () => {
  assert.deepEqual(W.collide({ x: 370, y: 150 }, { dx: 50, dy: 0 }, room, []), { x: 380, y: 150 });
});

test('скольжение вдоль стены', () => {
  // идём по диагонали в правую стену: X упирается, Y продолжает меняться
  assert.deepEqual(W.collide({ x: 380, y: 150 }, { dx: 5, dy: 5 }, room, []), { x: 380, y: 155 });
});

test('упор в мебель и скольжение вдоль неё', () => {
  // справа от кровати (край x = 160), игрок у края
  const p = W.collide({ x: 181, y: 100 }, { dx: -5, dy: 3 }, room, [bed]);
  assert.deepEqual(p, { x: 181, y: 103 });
});

test('свободный шаг', () => {
  assert.deepEqual(W.collide({ x: 300, y: 250 }, { dx: -3, dy: 2 }, room, [bed]), { x: 297, y: 252 });
});

test('появление в центре пустой комнаты', () => {
  assert.deepEqual(W.spawnPoint(room, []), { x: 200, y: 150 });
});

test('появление рядом с центром, если центр занят', () => {
  const block = { id: 'c', w: 100, l: 100, h: 80, x: 150, y: 100, rot: 0 };
  const p = W.spawnPoint(room, [block]);
  assert.ok(p);
  assert.ok(!W.circleHitsRect(p.x, p.y, W.PLAYER_RADIUS, { x: 150, y: 100, w: 100, l: 100 }));
});

test('встать негде', () => {
  const full = { id: 'f', w: 400, l: 300, h: 80, x: 0, y: 0, rot: 0 };
  assert.equal(W.spawnPoint(room, [full]), null);
});

test('появление у заданной точки', () => {
  assert.deepEqual(W.spawnPoint(room, [], W.PLAYER_RADIUS, { x: 100, y: 110 }), { x: 100, y: 110 });
  // точка внутри мебели — берётся ближайшая свободная
  const block = { id: 'c', w: 100, l: 100, h: 80, x: 50, y: 60, rot: 0 };
  const p = W.spawnPoint(room, [block], W.PLAYER_RADIUS, { x: 100, y: 110 });
  assert.ok(p && !W.circleHitsRect(p.x, p.y, W.PLAYER_RADIUS, { x: 50, y: 60, w: 100, l: 100 }));
});

test('игрок проходит в проём 80 см и упирается в стену рядом', () => {
  // стена y = 100..112 с проёмом x = 160..240
  const wall = [
    { id: 'a', x: 0, y: 100, w: 160, l: 12, h: 0, rot: 0 },
    { id: 'b', x: 240, y: 100, w: 160, l: 12, h: 0, rot: 0 },
  ];
  let p = { x: 200, y: 150 };
  for (let i = 0; i < 20; i++) p = W.collide(p, { dx: 0, dy: -10 }, room, wall);
  assert.ok(p.y < 100, 'через проём прошёл');
  let q = { x: 100, y: 150 };
  for (let i = 0; i < 20; i++) q = W.collide(q, { dx: 0, dy: -10 }, room, wall);
  assert.equal(q.y, 140, 'у стены остановился: шаг в y = 130 вошёл бы в стену (до y = 112, радиус 20)');
});

test('область ходьбы со смещением: границы считаются от x0, y0', () => {
  const area = { x0: 0, y0: -1000, width: 400, length: 1300 };
  assert.deepEqual(W.collide({ x: 100, y: -980 }, { dx: 0, dy: -50 }, area, []), { x: 100, y: -980 });
  assert.deepEqual(W.collide({ x: 100, y: -900 }, { dx: 0, dy: -50 }, area, []), { x: 100, y: -950 });
  const p = W.spawnPoint(area, [], W.PLAYER_RADIUS, { x: 200, y: -500 });
  assert.deepEqual(p, { x: 200, y: -500 });
});
