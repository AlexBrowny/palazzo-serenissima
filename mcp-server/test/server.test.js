const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../server.js');
const { loadCatalog, createBookingStore } = require('../data.js');

const TOKEN = 'http-test-token-0123456789';
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'newapart-http-'));
const bookingFile = path.join(tmpDir, 'booking.json');
let server;
let url;

test.before(async () => {
  server = createApp({
    token: TOKEN,
    catalog: loadCatalog(),
    bookings: createBookingStore(bookingFile),
    now: () => new Date(2026, 11, 9, 12, 0),
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}/mcp`;
});
test.after(() => {
  server.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

const HEADERS = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
const rpc = (method, params, id = 1) => JSON.stringify({ jsonrpc: '2.0', id, method, params });
const post = (body, token = TOKEN, extra = {}) =>
  fetch(url, { method: 'POST', headers: { ...HEADERS, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra }, body });
const call = async (name, args) => {
  const res = await post(rpc('tools/call', { name, arguments: args }));
  assert.equal(res.status, 200);
  return (await res.json()).result;
};

test('без токена — 401 и WWW-Authenticate', async () => {
  const res = await post(rpc('tools/list', {}), null);
  assert.equal(res.status, 401);
  assert.equal(res.headers.get('www-authenticate'), 'Bearer');
  assert.deepEqual(await res.json(), { error: 'unauthorized' });
});

test('неверный токен, другая схема, пустой Bearer — 401', async () => {
  assert.equal((await post(rpc('tools/list', {}), 'wrong')).status, 401);
  assert.equal((await post(rpc('tools/list', {}), TOKEN + 'x')).status, 401);
  assert.equal((await post(rpc('tools/list', {}), null, { Authorization: `Basic ${TOKEN}` })).status, 401);
  assert.equal((await post(rpc('tools/list', {}), null, { Authorization: 'Bearer ' })).status, 401);
});

test('401 раньше всего: даже мусорное тело, чужой путь и метод без токена не раскрывают ничего', async () => {
  const garbage = await fetch(url, { method: 'POST', headers: HEADERS, body: '{not json' });
  assert.equal(garbage.status, 401);
  const other = await fetch(url.replace('/mcp', '/anything'), { headers: {} });
  assert.equal(other.status, 401);
  const get = await fetch(url, { method: 'GET' });
  assert.equal(get.status, 401);
});

test('с токеном: чужой путь — 404, GET — 405, мусорное тело — 400', async () => {
  const auth = { Authorization: `Bearer ${TOKEN}` };
  assert.equal((await fetch(url.replace('/mcp', '/other'), { headers: auth })).status, 404);
  assert.equal((await fetch(url, { headers: auth })).status, 405);
  const bad = await fetch(url, { method: 'POST', headers: { ...HEADERS, ...auth }, body: '{not json' });
  assert.equal(bad.status, 400);
});

test('tools/list: четыре инструмента с описаниями и схемами', async () => {
  const res = await post(rpc('tools/list', {}));
  assert.equal(res.status, 200);
  const { tools } = (await res.json()).result;
  assert.deepEqual(tools.map((t) => t.name).sort(), ['book_viewing', 'calc_mortgage', 'get_apartment', 'search_apartments']);
  for (const t of tools) {
    assert.ok(t.description && t.inputSchema.type === 'object', t.name);
  }
  const book = tools.find((t) => t.name === 'book_viewing');
  assert.deepEqual([...book.inputSchema.required].sort(), ['apartment_number', 'datetime', 'name', 'phone']);
});

test('tools/call: поиск, карточка, ипотека', async () => {
  const found = await call('search_apartments', { rooms: 3 });
  assert.ok(found.structuredContent.count > 0);
  assert.ok(found.structuredContent.apartments.every((a) => a.rooms === 3));
  const flat = await call('get_apartment', { number: 603 });
  assert.equal(flat.structuredContent.id, '06-03');
  const mortgage = await call('calc_mortgage', { price: 3e9, down_payment_percent: 20, annual_rate_percent: 24, term_years: 15 });
  assert.equal(mortgage.structuredContent.loan, 2.4e9);
});

test('tools/call: неверные аргументы — ошибка инструмента, сервер жив', async () => {
  const res = await post(rpc('tools/call', { name: 'search_apartments', arguments: { rooms: 7 } }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.error || body.result.isError, 'ошибка проверки схемы');
  assert.equal((await post(rpc('tools/list', {}))).status, 200);
});

test('book_viewing через HTTP пишет booking.json во временную папку', async () => {
  const result = await call('book_viewing', { name: 'Тест', phone: '+998 90 123-45-67', datetime: '2026-12-15T14:00', apartment_number: 603 });
  assert.equal(result.isError, undefined);
  assert.equal(result.structuredContent.booking_id, 'BK-0001');
  const saved = JSON.parse(fs.readFileSync(bookingFile, 'utf8'));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].phone, '+998901234567');
  const again = await call('book_viewing', { name: 'Тест', phone: '+998 90 123-45-67', datetime: '2026-12-15T14:00', apartment_number: 603 });
  assert.equal(again.isError, true);
});
