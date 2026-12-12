const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readBookings, isLocalAddress } = require('../bookings.js');

function tmpFile(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookings-'));
  return path.join(dir, name);
}

const rec = (id, created, extra = {}) => ({
  booking_id: id, status: 'new', apartment_number: 703, name: 'Тест Тестов', phone: '+998901234567',
  datetime: '2026-12-15T14:00', created_at: created, ...extra,
});

test('нет файла: заявок пока нет, это не ошибка', () => {
  assert.deepEqual(readBookings(tmpFile('booking.json')), { exists: false, bookings: [] });
});

test('пустой файл и пустой массив: файл есть, заявок нет', () => {
  const f = tmpFile('booking.json');
  fs.writeFileSync(f, '');
  assert.deepEqual(readBookings(f), { exists: true, bookings: [] });
  fs.writeFileSync(f, '[]');
  assert.deepEqual(readBookings(f), { exists: true, bookings: [] });
});

test('новые заявки сверху, лишние поля отброшены', () => {
  const f = tmpFile('booking.json');
  fs.writeFileSync(f, JSON.stringify([
    rec('BK-0001', '2026-12-10T08:00:00.000Z'),
    rec('BK-0003', '2026-12-12T08:00:00.000Z', { secret: 'x' }),
    rec('BK-0002', '2026-12-11T08:00:00.000Z'),
  ]));
  const { exists, bookings } = readBookings(f);
  assert.equal(exists, true);
  assert.deepEqual(bookings.map((b) => b.booking_id), ['BK-0003', 'BK-0002', 'BK-0001']);
  assert.deepEqual(Object.keys(bookings[0]).sort(),
    ['apartment_number', 'booking_id', 'created_at', 'datetime', 'name', 'phone']);
});

test('запись без времени создания не ломает сортировку и уходит вниз', () => {
  const f = tmpFile('booking.json');
  fs.writeFileSync(f, JSON.stringify([{ booking_id: 'BK-0009', name: 'Без даты' }, rec('BK-0001', '2026-12-10T08:00:00.000Z')]));
  const { bookings } = readBookings(f);
  assert.deepEqual(bookings.map((b) => b.booking_id), ['BK-0001', 'BK-0009']);
  assert.equal(bookings[1].phone, '');
});

test('не массив и битый JSON: ошибка (сервер ответит 500)', () => {
  const f = tmpFile('booking.json');
  fs.writeFileSync(f, '{"a":1}');
  assert.throws(() => readBookings(f), /ожидался массив/);
  fs.writeFileSync(f, '[{"booking_id":');
  assert.throws(() => readBookings(f), SyntaxError);
});

test('isLocalAddress: только этот компьютер', () => {
  for (const a of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) assert.equal(isLocalAddress(a), true, a);
  for (const a of ['192.168.1.20', '10.0.0.5', '::ffff:192.168.1.20', '8.8.8.8', '', undefined]) assert.equal(isLocalAddress(a), false, String(a));
});

// ---------- Новая заявка с сайта ----------
const { createBooking, createLimiter } = require('../bookings.js');
const { createBookingStore } = require('../mcp-server/data.js');

const NOW = new Date(2026, 11, 9, 12, 0);
const find = (n) => ({ 703: { status: 'for_sale' }, 206: { status: 'sold' } })[n];
const form = (patch = {}) => ({ name: 'Тест Тестов', phone: '+998 90 123-45-67', datetime: '2026-12-15T14:00', apartment_number: '703', ...patch });
const deps = { find, now: () => NOW };

test('createBooking: заявка сохранена, в ответе нет имени и телефона', async () => {
  const f = tmpFile('booking.json');
  const store = createBookingStore(f);
  const r = await createBooking(store, form(), deps);
  assert.deepEqual(r, { ok: true, booking: { booking_id: 'BK-0001', apartment_number: 703, datetime: '2026-12-15T14:00' } });
  const saved = JSON.parse(fs.readFileSync(f, 'utf8'));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, 'Тест Тестов');
  assert.equal(saved[0].phone, '+998901234567');
  assert.equal(saved[0].created_at, NOW.toISOString());
});

test('createBooking: ошибки с кодом и HTTP-статусом, файл не создаётся', async () => {
  const f = tmpFile('booking.json');
  const store = createBookingStore(f);
  const run = (patch) => createBooking(store, form(patch), deps);
  assert.deepEqual(await run({ apartment_number: 999 }), { ok: false, status: 404, code: 'not_found' });
  assert.deepEqual(await run({ apartment_number: 206 }), { ok: false, status: 400, code: 'sold' });
  assert.deepEqual(await run({ phone: 'abc' }), { ok: false, status: 400, code: 'bad_phone' });
  assert.deepEqual(await run({ datetime: '2026-12-09T11:00' }), { ok: false, status: 400, code: 'past' });
  assert.deepEqual(await createBooking(store, null, deps), { ok: false, status: 400, code: 'bad_apartment_number' });
  assert.equal(fs.existsSync(f), false);
});

test('createBooking: занятое время — 409 и границы, другая квартира и время через два часа проходят', async () => {
  const f = tmpFile('booking.json');
  const store = createBookingStore(f);
  assert.equal((await createBooking(store, form(), deps)).ok, true);
  assert.deepEqual(await createBooking(store, form({ datetime: '2026-12-15T15:00' }), deps),
    { ok: false, status: 409, code: 'busy', before: '12:00', after: '16:00' });
  assert.equal((await createBooking(store, form({ datetime: '2026-12-15T16:00' }), deps)).booking.booking_id, 'BK-0002');
});

test('createBooking: испорченный файл — 500 без подробностей', async () => {
  const f = tmpFile('booking.json');
  fs.writeFileSync(f, 'не json');
  const origError = console.error;
  console.error = () => {};
  try {
    assert.deepEqual(await createBooking(createBookingStore(f), form(), deps), { ok: false, status: 500, code: 'storage' });
  } finally {
    console.error = origError;
  }
});

test('createLimiter: лимит по адресу и окно времени', () => {
  let t = 0;
  const lim = createLimiter({ max: 2, windowMs: 1000, now: () => t });
  assert.equal(lim.blocked('a'), false);
  lim.add('a'); lim.add('a');
  assert.equal(lim.blocked('a'), true);
  assert.equal(lim.blocked('b'), false, 'другой адрес не затронут');
  t = 1001;
  assert.equal(lim.blocked('a'), false, 'окно прошло');
});
