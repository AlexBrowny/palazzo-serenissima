const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../mcp-server/booking-rules.js');

const NOW = new Date(2026, 11, 9, 12, 0); // 9 декабря 2026, 12:00
const find = (n) => ({ 703: { status: 'for_sale' }, 206: { status: 'sold' } })[n];
const ctx = { find, now: () => NOW };
const good = { name: ' Тест Тестов ', phone: '90 123-45-67', datetime: '2026-12-15T14:00', apartment_number: 703 };

test('validateBooking: верная заявка, имя и телефон приведены к виду', () => {
  const r = R.validateBooking(good, ctx);
  assert.equal(r.ok, true);
  assert.equal(r.value.name, 'Тест Тестов');
  assert.equal(r.value.phone, '+998901234567');
  assert.equal(r.value.when.text, '2026-12-15T14:00');
});

test('validateBooking: каждая проблема даёт свой код, в порядке проверки', () => {
  const code = (patch) => R.validateBooking({ ...good, ...patch }, ctx).code;
  assert.equal(code({ apartment_number: '703' }), 'bad_apartment_number');
  assert.equal(code({ apartment_number: 999 }), 'not_found');
  assert.equal(code({ apartment_number: 206 }), 'sold');
  assert.equal(code({ name: '   ' }), 'bad_name');
  assert.equal(code({ name: 'а'.repeat(101) }), 'bad_name');
  assert.equal(code({ phone: '12345' }), 'bad_phone');
  assert.equal(code({ datetime: 'завтра' }), 'bad_datetime');
  assert.equal(code({ datetime: '2026-12-09T11:00' }), 'past');
  assert.equal(code({ datetime: '2026-12-15T08:30' }), 'hours');
  assert.equal(code({ datetime: '2026-12-15T19:00' }), 'hours');
  assert.equal(R.validateBooking({ ...good, datetime: '2026-12-15T18:30' }, ctx).ok, true);
  // квартира проверяется раньше имени: продана и без имени — всё равно «продана»
  assert.equal(code({ apartment_number: 206, name: '' }), 'sold');
});

test('findClash: ближе двух часов — конфликт с подсказкой границ, ровно два часа — нет', () => {
  const list = [{ booking_id: 'BK-0001', apartment_number: 703, datetime: '2026-12-15T14:00' }];
  const at = (text) => R.parseDateTime(text);
  const clash = R.findClash(list, 703, at('2026-12-15T15:59'));
  assert.equal(clash.id, 'BK-0001');
  assert.equal(R.formatTime(clash.before), '12:00');
  assert.equal(R.formatTime(clash.after), '16:00');
  assert.equal(R.findClash(list, 703, at('2026-12-15T16:00')), null);
  assert.equal(R.findClash(list, 703, at('2026-12-15T12:00')), null);
  assert.equal(R.findClash(list, 101, at('2026-12-15T14:00')), null, 'другая квартира не мешает');
});

test('buildRecord: следующий номер заявки', () => {
  const when = R.parseDateTime('2026-12-15T14:00');
  const rec = R.buildRecord([{ booking_id: 'BK-0007' }, { booking_id: 'BK-0002' }], { name: 'А', phone: '+998901234567', when, apartment_number: 703 }, () => NOW);
  assert.equal(rec.booking_id, 'BK-0008');
  assert.equal(rec.status, 'new');
  assert.equal(rec.datetime, '2026-12-15T14:00');
  assert.equal(R.buildRecord([], { name: 'А', phone: 'x', when, apartment_number: 1 }, () => NOW).booking_id, 'BK-0001');
});
