const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadCatalog, createBookingStore, DEFAULT_FILES } = require('../data.js');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'newapart-'));
test.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

test('loadCatalog: 15 квартир, комнаты и id совпадают с домом', () => {
  const catalog = loadCatalog();
  assert.equal(catalog.length, 15);
  const by = (n) => catalog.find((a) => a.number === n);
  assert.equal(by(603).rooms, 3);
  assert.equal(by(303).rooms, 1);
  assert.equal(by(703).id, '07-03');
  assert.equal(by(703).status, 'sold');
  for (const a of catalog) {
    assert.ok(a.rooms >= 1 && a.rooms <= 3 && a.area > 0 && a.price > 0 && ['for_sale', 'sold'].includes(a.status), a.number);
  }
});

test('loadCatalog: квартира, которой нет в доме, — ошибка', () => {
  const file = path.join(tmpDir, 'apartments.json');
  fs.writeFileSync(file, JSON.stringify([{ number: 1699, area: 50, floor: 16, price: 1000000000, status: 'for_sale' }]));
  assert.throws(() => loadCatalog({ ...DEFAULT_FILES, apartments: file }), /нет в доме/);
});

test('loadCatalog: другая площадь, чем в доме, — ошибка', () => {
  const real = loadCatalog()[0];
  const file = path.join(tmpDir, 'apartments-area.json');
  fs.writeFileSync(file, JSON.stringify([{ number: real.number, area: real.area + 5, floor: real.floor, price: real.price, status: 'for_sale' }]));
  assert.throws(() => loadCatalog({ ...DEFAULT_FILES, apartments: file }), /площадь/);
});

test('хранилище записей: нет файла — пустой список; запись и чтение; настоящий booking.json не тронут', async () => {
  const file = path.join(tmpDir, 'booking.json');
  const store = createBookingStore(file);
  assert.deepEqual(store.read(), []);
  const rec = await store.add((list) => ({ n: list.length + 1 }));
  assert.deepEqual(rec, { n: 1 });
  assert.deepEqual(store.read(), [{ n: 1 }]);
  assert.notEqual(path.resolve(file), path.resolve(DEFAULT_FILES.booking));
});

test('хранилище записей: параллельные записи не теряются', async () => {
  const store = createBookingStore(path.join(tmpDir, 'parallel.json'));
  await Promise.all(Array.from({ length: 20 }, (_, i) => store.add((list) => ({ n: list.length + 1, i }))));
  const list = store.read();
  assert.equal(list.length, 20);
  assert.deepEqual(list.map((r) => r.n), Array.from({ length: 20 }, (_, i) => i + 1));
});

test('хранилище записей: ошибка в build не пишет файл и не ломает очередь', async () => {
  const file = path.join(tmpDir, 'fail.json');
  const store = createBookingStore(file);
  await assert.rejects(store.add(() => { throw new Error('занято'); }), /занято/);
  assert.equal(fs.existsSync(file), false);
  await store.add(() => ({ ok: true }));
  assert.deepEqual(store.read(), [{ ok: true }]);
  assert.deepEqual(fs.readdirSync(tmpDir).filter((f) => f.endsWith('.tmp')), [], 'временных файлов не осталось');
});

test('хранилище записей: испорченный файл — понятная ошибка, а не молчаливая перезапись', async () => {
  const file = path.join(tmpDir, 'broken.json');
  fs.writeFileSync(file, '{"not":"array"}');
  const store = createBookingStore(file);
  await assert.rejects(store.add(() => ({})), /ожидался массив/);
  assert.equal(fs.readFileSync(file, 'utf8'), '{"not":"array"}');
});
