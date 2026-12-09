const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Building = require('../public/js/building.js');
const Sales = require('../sales.js');
const app = require('../server.js');

const root = path.join(__dirname, '..');
const FILE = path.join(root, 'apartments.json');
const building = Building.buildBuilding(JSON.parse(fs.readFileSync(path.join(root, 'building.json'), 'utf8')));

// Временный файл с заданным содержимым; возвращает путь
function tmpFile(content) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sales-')), 'apartments.json');
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  return file;
}
const good = { number: 703, area: 94.5, floor: 7, price: 2500000000, status: 'for_sale' };

test('apartments.json: 15 квартир, поля заполнены, номера не повторяются', () => {
  const list = Sales.loadApartments(FILE);
  assert.equal(list.length, 15);
  assert.equal(new Set(list.map((a) => a.number)).size, 15);
  assert.ok(list.some((a) => a.status === 'sold') && list.some((a) => a.status === 'for_sale'));
});

test('apartments.json: номер, этаж и площадь совпадают с квартирами дома', () => {
  for (const rec of Sales.loadApartments(FILE)) {
    const flat = building.flats.find((f) => f.number === rec.number);
    assert.ok(flat, `квартиры ${rec.number} нет в доме`);
    assert.equal(flat.floor, rec.floor, `этаж ${rec.number}`);
    assert.equal(flat.area.total, rec.area, `площадь ${rec.number}`);
  }
});

test('loadApartments: неверные данные дают понятную ошибку', () => {
  const bad = (rec, re) => assert.throws(() => Sales.loadApartments(tmpFile(rec)), re);
  bad({}, /ожидался массив/);
  bad([{ ...good, status: 'reserved' }], /status/);
  bad([{ ...good, price: -5 }], /price/);
  bad([{ ...good, price: 1.5 }], /price/);
  bad([{ ...good, area: 0 }], /area/);
  bad([{ ...good, floor: 8 }], /не на этаже/);
  bad([good, good], /повторяется/);
  bad('[{', /JSON|Unexpected|Expected/);
});

test('withSale: добавляет цену и статус и не меняет исходную квартиру', () => {
  const flat = building.flats.find((f) => f.number === 703);
  const merged = Sales.withSale(flat, Sales.indexByNumber([good]));
  assert.deepEqual(merged.sale, { price: good.price, status: 'for_sale' });
  assert.equal(flat.sale, undefined);
  const other = building.flats.find((f) => f.number === 704);
  assert.equal(Sales.withSale(other, Sales.indexByNumber([good])), other);
  assert.equal(Sales.withSale(null, Sales.indexByNumber([good])), null);
});

test('API: цена и статус приходят из apartments.json', async () => {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = (url) => fetch(base + url).then((r) => r.json());
  try {
    const file = Sales.loadApartments(FILE);
    assert.deepEqual(await get('/api/apartments'), file);

    const summary = await get('/api/building');
    const withSale = summary.flats.filter((f) => f.sale);
    assert.equal(withSale.length, 15);
    for (const rec of file) {
      const f = summary.flats.find((x) => x.number === rec.number);
      assert.deepEqual(f.sale, { price: rec.price, status: rec.status });
    }

    const rec = file[0];
    const id = summary.flats.find((f) => f.number === rec.number).id;
    assert.equal((await get(`/api/apartments/${id}`)).flat.sale.price, rec.price);
    const floor = await get(`/api/floors/${rec.floor}`);
    assert.equal(floor.flats.find((e) => e.flat.id === id).flat.sale.status, rec.status);

    const noSale = summary.flats.find((f) => !f.sale);
    assert.equal((await get(`/api/apartments/${noSale.id}`)).flat.sale, undefined);
  } finally {
    server.close();
  }
});
