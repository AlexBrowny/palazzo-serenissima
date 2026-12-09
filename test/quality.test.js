// Автоматическое снижение качества 3D при низком FPS
const test = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../public/js/quality-logic.js');

// Прогнать непрерывную анимацию: кадры каждые step мс в течение ms, вернуть FPS закрытых окон
function run(meter, t0, step, ms) {
  const out = [];
  for (let t = t0; t <= t0 + ms; t += step) {
    const fps = meter.tick(t);
    if (fps !== null) out.push(fps);
  }
  return out;
}

test('счётчик: при 60 кадрах в секунду окно даёт около 60 FPS', () => {
  const fps = run(Q.createMeter(), 0, 1000 / 60, 4100);
  assert.equal(fps.length, 2);
  for (const f of fps) assert.ok(Math.abs(f - 60) < 1.5, String(f));
});

test('счётчик: паузы между кадрами (рисование по запросу) окно не закрывают', () => {
  const meter = Q.createMeter();
  let closed = 0;
  for (let t = 0; t < 20000; t += 700) if (meter.tick(t) !== null) closed++;
  assert.equal(closed, 0);
});

test('три окна подряд ниже 40 FPS — снизить качество', () => {
  const fps = run(Q.createMeter(), 0, 1000 / 25, 6100);
  assert.equal(fps.length, 3);
  assert.equal(Q.decide(fps, { quality: 'high', auto: false }), 'downgrade');
});

test('двух медленных окон мало, одно быстрое среди медленных — тоже нет', () => {
  assert.equal(Q.decide([30, 30], { quality: 'high', auto: false }), 'keep');
  assert.equal(Q.decide([30, 55, 30], { quality: 'high', auto: false }), 'keep');
  assert.equal(Q.decide([55, 30, 30, 30], { quality: 'high', auto: false }), 'downgrade');
});

test('если качество уже снижено или снижалось автоматически — не трогаем', () => {
  assert.equal(Q.decide([10, 10, 10], { quality: 'fast', auto: false }), 'keep');
  assert.equal(Q.decide([10, 10, 10], { quality: 'high', auto: true }), 'keep');
});
