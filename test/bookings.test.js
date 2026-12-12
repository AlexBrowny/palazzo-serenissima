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
