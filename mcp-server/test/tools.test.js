const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { z } = require('zod');
const { loadCatalog, createBookingStore } = require('../data.js');
const { createHandlers, normalizePhone, parseDateTime, schemas } = require('../tools.js');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'newapart-tools-'));
test.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

const NOW = new Date(2026, 11, 9, 12, 0); // 9 декабря 2026, 12:00 по местному времени
const catalog = loadCatalog();
let counter = 0;
const fresh = () => {
  const bookings = createBookingStore(path.join(tmpDir, `b${counter++}.json`));
  return { bookings, h: createHandlers({ catalog, bookings, now: () => NOW }) };
};
const data = (res) => res.structuredContent;

test('search_apartments: без фильтров — только квартиры в продаже, по цене', () => {
  const { h } = fresh();
  const out = data(h.search_apartments({}));
  const forSale = catalog.filter((a) => a.status === 'for_sale');
  assert.equal(out.count, forSale.length);
  assert.ok(out.apartments.every((a) => a.status === 'for_sale'));
  const prices = out.apartments.map((a) => a.price);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
  assert.deepEqual(Object.keys(out.apartments[0]), ['number', 'rooms', 'area', 'floor', 'price', 'status']);
});

test('search_apartments: фильтры комнат, цены, площади и этажа', () => {
  const { h } = fresh();
  const three = data(h.search_apartments({ rooms: 3 }));
  assert.ok(three.count > 0 && three.apartments.every((a) => a.rooms === 3));
  const cheap = data(h.search_apartments({ max_price: 2_000_000_000 }));
  assert.ok(cheap.count > 0 && cheap.apartments.every((a) => a.price <= 2_000_000_000));
  const big = data(h.search_apartments({ min_area: 100 }));
  assert.ok(big.count > 0 && big.apartments.every((a) => a.area >= 100));
  assert.deepEqual(data(h.search_apartments({ floor: 9 })).apartments.map((a) => a.number), [901]);
  const combo = data(h.search_apartments({ rooms: 3, max_price: 3_500_000_000, min_area: 100 }));
  assert.ok(combo.apartments.every((a) => a.rooms === 3 && a.price <= 3_500_000_000 && a.area >= 100));
});

test('search_apartments: ничего не найдено — count 0, не ошибка; проданная 703 не попадает в выдачу', () => {
  const { h } = fresh();
  const none = h.search_apartments({ floor: 7 });
  assert.equal(none.isError, undefined);
  assert.equal(data(none).count, 0);
  assert.equal(data(h.search_apartments({ max_price: 1 })).count, 0);
});

test('get_apartment: карточка со стоимостью м², неизвестная квартира — ошибка', () => {
  const { h } = fresh();
  const a = data(h.get_apartment({ number: 603 }));
  assert.equal(a.number, 603);
  assert.equal(a.id, '06-03');
  assert.equal(a.rooms, 3);
  assert.equal(a.price_per_m2, Math.round(a.price / a.area));
  assert.equal(typeof a.corner, 'boolean');
  assert.equal(data(h.get_apartment({ number: 703 })).status, 'sold', 'проданную показываем, но с статусом');
  const missing = h.get_apartment({ number: 1699 });
  assert.equal(missing.isError, true);
  assert.match(missing.content[0].text, /1699/);
});

test('calc_mortgage: выдаёт расчёт в сумах', () => {
  const { h } = fresh();
  const m = data(h.calc_mortgage({ price: 3_000_000_000, down_payment_percent: 20, annual_rate_percent: 24, term_years: 15 }));
  assert.equal(m.loan, 2_400_000_000);
  assert.equal(m.months, 180);
  assert.ok(m.monthly_payment > 49_000_000 && m.monthly_payment < 50_000_000);
});

test('схемы входов отклоняют плохие значения', () => {
  const check = (tool, input) => z.object(schemas[tool]).safeParse(input).success;
  assert.equal(check('search_apartments', { rooms: 4 }), false);
  assert.equal(check('search_apartments', { rooms: 2.5 }), false);
  assert.equal(check('search_apartments', { max_price: -5 }), false);
  assert.equal(check('search_apartments', {}), true);
  assert.equal(check('calc_mortgage', { price: 1e9, down_payment_percent: 95, annual_rate_percent: 10, term_years: 10 }), false);
  assert.equal(check('calc_mortgage', { price: 1e9, down_payment_percent: 20, annual_rate_percent: 101, term_years: 10 }), false);
  assert.equal(check('calc_mortgage', { price: 1e9, down_payment_percent: 20, annual_rate_percent: 10, term_years: 0 }), false);
  assert.equal(check('calc_mortgage', { price: 1e9, down_payment_percent: 20, annual_rate_percent: 10, term_years: 41 }), false);
  assert.equal(check('book_viewing', { name: 'Алишер', phone: '1', datetime: 'x' }), false, 'нет номера квартиры');
  assert.equal(check('book_viewing', { name: 'Алишер', phone: '1', datetime: 'x', apartment_number: '603' }), false, 'номер строкой');
  assert.equal(check('get_apartment', { number: 'abc' }), false);
});

test('normalizePhone: разные записи одного номера и мусор', () => {
  for (const ok of ['+998 90 123-45-67', '998901234567', '90 123 45 67', '(90) 123-45-67', '+998901234567']) {
    assert.equal(normalizePhone(ok), '+998901234567', ok);
  }
  for (const bad of ['123', '+1 202 555 0100', 'abcdefghi', '+99890123456', '9989012345678']) {
    assert.equal(normalizePhone(bad), null, bad);
  }
});

test('parseDateTime: формат, несуществующие даты', () => {
  assert.equal(parseDateTime('2026-12-15T14:00').text, '2026-12-15T14:00');
  assert.equal(parseDateTime('2026-12-15 14:30:00').text, '2026-12-15T14:30');
  for (const bad of ['2026-02-30T10:00', '2026-12-15', '15.12.2026 14:00', '2026-12-15T25:00', '2026-12-15T14:00Z', '']) {
    assert.equal(parseDateTime(bad), null, bad);
  }
});

const good = { name: 'Алишер', phone: '+998 90 123-45-67', datetime: '2026-12-15T14:00', apartment_number: 603 };

test('book_viewing: сохраняет запись в хранилище и возвращает её', async () => {
  const { h, bookings } = fresh();
  const res = await h.book_viewing(good);
  assert.equal(res.isError, undefined);
  const rec = data(res);
  assert.equal(rec.booking_id, 'BK-0001');
  assert.equal(rec.status, 'new');
  assert.equal(rec.phone, '+998901234567');
  assert.equal(rec.datetime, '2026-12-15T14:00');
  assert.equal(rec.apartment_number, 603);
  assert.equal(rec.created_at, NOW.toISOString());
  assert.deepEqual(bookings.read(), [rec]);
  const second = data(await h.book_viewing({ ...good, apartment_number: 503 }));
  assert.equal(second.booking_id, 'BK-0002');
});

test('book_viewing: ошибки не пишут в файл', async () => {
  const { h, bookings } = fresh();
  // [вход, название причины]
  const cases = [
    [{ ...good, apartment_number: 1699 }, 'квартира не найдена'],
    [{ ...good, apartment_number: 60.5 }, 'неверный номер квартиры'],
    [{ ...good, apartment_number: 703 }, 'квартира продана'],
    [{ ...good, name: '   ' }, 'не указано имя'],
    [{ ...good, name: 'а'.repeat(101) }, 'не указано имя'],
    [{ ...good, phone: '123' }, 'неверный телефон'],
    [{ ...good, datetime: '2026-02-30T10:00' }, 'неверные дата или время'],
    [{ ...good, datetime: '15.12.2026 14:00' }, 'неверные дата или время'],
    [{ ...good, datetime: '2026-12-09T11:00' }, 'время в прошлом'],
    [{ ...good, datetime: '2026-12-15T08:30' }, 'время вне часов показов'],
    [{ ...good, datetime: '2026-12-15T19:00' }, 'время вне часов показов'],
  ];
  for (const [input, reason] of cases) {
    const res = await h.book_viewing(input);
    assert.equal(res.isError, true, JSON.stringify(input));
    const text = res.content[0].text;
    assert.ok(text.startsWith(`Причина: ${reason}.`), `${reason} ← ${text}`);
    assert.match(text, /Что делать: .+\.$/, 'есть подсказка, что делать');
    assert.doesNotMatch(text, /[A-Za-z]{4,} [a-z]{3,}/, 'сообщение по-русски, без английских фраз кроме имени инструмента');
  }
  assert.deepEqual(bookings.read(), []);
});

test('book_viewing: сначала проверяется квартира, потом остальное', async () => {
  const { h } = fresh();
  const res = await h.book_viewing({ name: '', phone: '1', datetime: 'x', apartment_number: 703 });
  assert.match(res.content[0].text, /^Причина: квартира продана\./);
});

test('book_viewing: ошибка конфликта называет занятое время и свободные границы', async () => {
  const { h } = fresh();
  await h.book_viewing(good); // 15.12.2026 14:00
  const res = await h.book_viewing({ ...good, name: 'Другой', datetime: '2026-12-15T15:00' });
  const text = res.content[0].text;
  assert.ok(text.startsWith('Причина: время занято.'));
  assert.match(text, /15\.12\.2026 14:00 \(BK-0001\)/);
  assert.match(text, /не менее 2 часов/);
  assert.match(text, /Что делать: .*не позже 12:00 или не раньше 16:00/);
});

test('book_viewing: промежуток до 2 часов занят в обе стороны, ровно 2 часа и другая квартира — можно', async () => {
  const { h, bookings } = fresh();
  await h.book_viewing(good); // 14:00 на 603
  const busy = ['2026-12-15T14:00', '2026-12-15T14:30', '2026-12-15T15:00', '2026-12-15T15:59', '2026-12-15T13:01', '2026-12-15T12:30'];
  for (const datetime of busy) {
    const res = await h.book_viewing({ ...good, name: 'Другой', datetime });
    assert.equal(res.isError, true, datetime);
    assert.match(res.content[0].text, /^Причина: время занято\./, datetime);
  }
  assert.equal(bookings.read().length, 1, 'конфликтные заявки не сохранились');
  // ровно 2 часа до и после, другой день и другая квартира
  for (const [datetime, apartment_number] of [['2026-12-15T16:00', 603], ['2026-12-15T12:00', 603], ['2026-12-16T14:00', 603], ['2026-12-15T14:00', 503]]) {
    const res = await h.book_viewing({ ...good, datetime, apartment_number });
    assert.equal(res.isError, undefined, `${datetime} ${apartment_number}`);
  }
  assert.equal(bookings.read().length, 5);
});

test('book_viewing: сбой хранилища — понятная ошибка без внутренних подробностей, запись не создаётся', async () => {
  const file = path.join(tmpDir, 'broken-booking.json');
  fs.writeFileSync(file, '{"not":"array"}');
  const h = createHandlers({ catalog, bookings: createBookingStore(file), now: () => NOW });
  const res = await h.book_viewing(good);
  assert.equal(res.isError, true);
  const text = res.content[0].text;
  assert.ok(text.startsWith('Причина: не удалось сохранить запись.'));
  assert.match(text, /Что делать: .*администратору\.$/);
  assert.doesNotMatch(text, /booking\.json|массив|JSON|\\/, 'внутренние подробности не показываются');
  assert.equal(fs.readFileSync(file, 'utf8'), '{"not":"array"}', 'испорченный файл не перезаписан');
});

test('book_viewing: имя обрезается по краям, в записи есть id и время создания', async () => {
  const { h } = fresh();
  const rec = data(await h.book_viewing({ ...good, name: '  Алишер  ' }));
  assert.equal(rec.name, 'Алишер');
  assert.match(rec.booking_id, /^BK-\d{4}$/);
  assert.equal(rec.created_at, NOW.toISOString());
});

test('book_viewing: одновременные записи на один слот — проходит ровно одна', async () => {
  const { h, bookings } = fresh();
  const results = await Promise.all(Array.from({ length: 5 }, () => h.book_viewing(good)));
  assert.equal(results.filter((r) => !r.isError).length, 1);
  assert.equal(bookings.read().length, 1);
});
