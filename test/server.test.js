const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
// файл заявок — временный, до загрузки сервера: настоящий booking.json тесты не трогают
const BOOKING_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'server-bookings-')), 'booking.json');
process.env.BOOKING_FILE = BOOKING_FILE;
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
  assert.equal(body.name.ru, 'Aurora Residence');
  assert.equal(body.floors.length, 16);
  assert.ok(body.flats.length > 100);
  assert.ok(body.flats.every((f) => f.rooms >= 1 && f.rooms <= 3 && f.facade.length > 0));
  assert.equal(body.flats[0].layout, undefined, 'полных планировок в сводке нет');
  // балконы-консоли для 3D-фасада: только у существующих квартир, на северном и южном фасадах
  assert.ok(body.balconies.length > 50);
  const ids = new Set(body.flats.map((f) => f.id));
  assert.ok(body.balconies.every((b) => ids.has(b.flat) && (b.side === 'N' || b.side === 'S') && b.w > 0));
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

test('variant: не целое число от 0 до 2 000 000 000 — 400 с понятным JSON', async () => {
  for (const bad of ['abc', '-1', '1.5', '2000000001', '99999999999', '', '1e3', '0x10', '1&variant=2']) {
    for (const url of ['/api/apartments/07-03', '/api/parking']) {
      const { status, body } = await get(`${url}?variant=${bad}`);
      assert.equal(status, 400, `${url}?variant=${bad}`);
      assert.equal(body.error, 'variant must be an integer 0..2000000000');
    }
  }
});

test('variant: границы 0 и 2 000 000 000 допустимы', async () => {
  assert.equal((await get('/api/apartments/07-03?variant=0')).status, 200);
  const top = await get('/api/apartments/07-03?variant=2000000000');
  assert.equal(top.status, 200);
  assert.equal(top.body.variant, 2000000000);
  assert.equal((await get('/api/parking?variant=2000000000')).status, 200);
});

test('/api/apartments/:id: неверный формат id — 400, верный, но неизвестный — 404', async () => {
  for (const bad of ['abc', '7-3', '07-3', '007-03', '07_03', '07-03x']) {
    const { status, body } = await get('/api/apartments/' + bad);
    assert.equal(status, 400, bad);
    assert.ok(body.error);
  }
  assert.equal((await get('/api/apartments/99-99')).status, 404);
  assert.equal((await get('/api/apartments/07-03')).status, 200);
});

test('/api/floors/:n: не целое число — 400, неизвестный этаж — 404', async () => {
  for (const bad of ['abc', '-1', '1.5', '7x', '1e1']) {
    const { status, body } = await get('/api/floors/' + bad);
    assert.equal(status, 400, bad);
    assert.ok(body.error);
  }
  assert.equal((await get('/api/floors/99')).status, 404);
  assert.equal((await get('/api/floors/7')).status, 200);
});

test('/api/parking?variant=: машины меняются, парковка стыкуется с ядром дома', async () => {
  const a = (await get('/api/parking?variant=11')).body;
  const b = (await get('/api/parking?variant=12')).body;
  assert.notDeepEqual(a.cars.map((c) => c.spot + c.model), b.cars.map((c) => c.spot + c.model));
  assert.ok(a.cars.every((c) => c.name && c.kind && c.height));
  assert.equal(a.origin.y + a.lobby.y + a.lobby.l, 1100);
});

test('three.js: адрес в importmap страниц совпадает с установленной версией и отдаётся сервером', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const version = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'node_modules', 'three', 'package.json'), 'utf8')).version;
  for (const page of ['index', 'floor', 'apartment', 'parking', 'planner']) {
    const html = fs.readFileSync(path.join(__dirname, '..', 'public', page + '.html'), 'utf8');
    assert.ok(html.includes(`"/vendor/three-${version}/build/three.module.js"`), `${page}.html: importmap не на three ${version}`);
  }
  const res = await fetch(`${base}/vendor/three-${version}/build/three.module.js`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /javascript/);
});

test('/api/bookings: нет файла — заявок нет; с файлом — новые сверху; ответ не кэшируется', async () => {
  let res = await fetch(base + '/api/bookings');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { exists: false, bookings: [] });

  fs.writeFileSync(BOOKING_FILE, JSON.stringify([
    { booking_id: 'BK-0001', apartment_number: 703, name: 'А', phone: '+998901111111', datetime: '2026-12-15T14:00', created_at: '2026-12-10T08:00:00.000Z' },
    { booking_id: 'BK-0002', apartment_number: 101, name: 'Б', phone: '+998902222222', datetime: '2026-12-16T10:00', created_at: '2026-12-11T08:00:00.000Z' },
  ]));
  res = await fetch(base + '/api/bookings');
  const body = await res.json();
  assert.equal(body.exists, true);
  assert.deepEqual(body.bookings.map((b) => b.booking_id), ['BK-0002', 'BK-0001']);

  fs.writeFileSync(BOOKING_FILE, 'не json');
  res = await fetch(base + '/api/bookings');
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { error: 'booking.json read error' });
  fs.rmSync(BOOKING_FILE, { force: true });
});

test('/api/bookings: чужой адрес получает 403 и не видит заявки', () => {
  // запрос с другого компьютера не воспроизвести на localhost: подставляем адрес сокета вручную
  const route = app._router.stack.find((l) => l.route && l.route.path === '/api/bookings').route.stack[0].handle;
  const sent = {};
  const res = {
    headers: {},
    set(k, v) { this.headers[k] = v; return this; },
    status(c) { sent.status = c; return this; },
    json(b) { sent.body = b; return this; },
  };
  fs.writeFileSync(BOOKING_FILE, JSON.stringify([{ booking_id: 'BK-0001', name: 'Секрет' }]));
  route({ socket: { remoteAddress: '192.168.1.20' }, headers: { 'x-forwarded-for': '127.0.0.1' } }, res);
  fs.rmSync(BOOKING_FILE, { force: true });
  assert.equal(sent.status, 403);
  assert.ok(!JSON.stringify(sent.body).includes('Секрет'));
});

test('/bookings.html отдаётся, со страницей связан скрипт опроса', async () => {
  const res = await fetch(base + '/bookings.html');
  assert.equal(res.status, 200);
  assert.match(await res.text(), /js\/bookings\.js/);
  assert.equal((await fetch(base + '/js/bookings.js')).status, 200);
});
