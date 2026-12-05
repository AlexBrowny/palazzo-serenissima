const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../server.js');

let server;
let base;
test.before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

const get = async (url) => {
  const res = await fetch(base + url);
  return { status: res.status, body: await res.json() };
};

test('/api/building: этажи и квартиры', async () => {
  const { status, body } = await get('/api/building');
  assert.equal(status, 200);
  assert.equal(body.name.ru, 'Palazzo Serenissima');
  assert.equal(body.floors.length, 16);
  assert.ok(body.flats.length > 100);
  assert.ok(body.flats.every((f) => f.rooms >= 1 && f.rooms <= 3 && f.facade.length > 0));
  assert.equal(body.flats[0].layout, undefined, 'полных планировок в сводке нет');
});

test('/api/apartments/:id: планировка и мебель', async () => {
  const sum = (await get('/api/building')).body;
  const flat = sum.flats.find((f) => f.corner && f.rooms === 3);
  const { status, body } = await get('/api/apartments/' + flat.id);
  assert.equal(status, 200);
  assert.equal(body.flat.id, flat.id);
  assert.ok(body.layout.rooms.length >= 8 && body.layout.walls.length > 10);
  assert.ok(body.items.length > 10);
  assert.equal(body.ceiling, 300);
});

test('/api/apartments/:id: неизвестная квартира — 404', async () => {
  const { status, body } = await get('/api/apartments/99-99');
  assert.equal(status, 404);
  assert.ok(body.error);
});

test('/api/floors/:n: квартиры этажа с планировками', async () => {
  const { status, body } = await get('/api/floors/7');
  assert.equal(status, 200);
  assert.equal(body.floor.n, 7);
  assert.equal(body.flats.length, body.floor.flats.length);
  assert.ok(body.flats.every((f) => f.layout.rooms.length >= 6));
  assert.equal((await get('/api/floors/99')).status, 404);
  assert.equal((await get('/api/floors/1')).body.flats.length, 0);
});

test('/api/parking: места, колонны, холл', async () => {
  const { status, body } = await get('/api/parking');
  assert.equal(status, 200);
  assert.ok(body.spots.length >= 40 && body.columns.length > 10 && body.lobby);
});

test('/api/catalog работает как раньше', async () => {
  const { status, body } = await get('/api/catalog');
  assert.equal(status, 200);
  assert.ok(body.some((c) => c.type === 'bed') && body.some((c) => c.type === 'bathtub'));
});

test('/api/apartments/:id?variant=: другой вариант — другая расстановка, тот же — та же', async () => {
  const a = (await get('/api/apartments/07-03?variant=1')).body;
  const a2 = (await get('/api/apartments/07-03?variant=1')).body;
  const b = (await get('/api/apartments/07-03?variant=2')).body;
  assert.deepEqual(a.items, a2.items);
  assert.notDeepEqual(a.items.map((i) => [i.type, i.x, i.y]), b.items.map((i) => [i.type, i.x, i.y]));
  assert.equal(a.variant, 1);
  assert.equal((await get('/api/apartments/07-03')).body.variant, 0);
});

test('/api/floors/:n?items=1: мебель квартир этажа', async () => {
  const plain = (await get('/api/floors/5')).body;
  assert.equal(plain.flats[0].items, undefined);
  const full = (await get('/api/floors/5?items=1')).body;
  assert.ok(full.flats.every((f) => f.items.length > 8));
  assert.equal(full.ceiling, 300);
});

test('/api/parking?variant=: машины меняются, парковка стыкуется с ядром дома', async () => {
  const a = (await get('/api/parking?variant=11')).body;
  const b = (await get('/api/parking?variant=12')).body;
  assert.notDeepEqual(a.cars.map((c) => c.spot + c.model), b.cars.map((c) => c.spot + c.model));
  assert.ok(a.cars.every((c) => c.name && c.kind && c.height));
  assert.equal(a.origin.y + a.lobby.y + a.lobby.l, 1100);
});
