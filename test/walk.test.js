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
