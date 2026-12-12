// Данные для инструментов: квартиры (apartments.json + комнаты из генератора дома) и записи на показ (booking.json).
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const Building = require(path.join(ROOT, 'public', 'js', 'building.js'));
const Sales = require(path.join(ROOT, 'sales.js'));

const DEFAULT_FILES = {
  apartments: path.join(ROOT, 'apartments.json'),
  building: path.join(ROOT, 'building.json'),
  booking: path.join(ROOT, 'booking.json'),
};
const AREA_TOLERANCE = 0.01; // м²

// Квартиры из apartments.json, дополненные комнатами, id и признаком угловой из плана дома.
// Любое расхождение с домом (нет такой квартиры, другая площадь или этаж) — ошибка при старте:
// иначе смена зерна в building.json молча подменила бы комнаты у проданных и ценовых квартир.
function loadCatalog(files = DEFAULT_FILES) {
  const records = Sales.loadApartments(files.apartments);
  const building = Building.buildBuilding(JSON.parse(fs.readFileSync(files.building, 'utf8')));
  const byNumber = new Map(building.flats.map((flat) => [flat.number, flat]));
  return records.map((rec) => {
    const flat = byNumber.get(rec.number);
    if (!flat) throw new Error(`apartments.json: квартиры ${rec.number} нет в доме`);
    if (flat.floor !== rec.floor) throw new Error(`apartments.json: квартира ${rec.number} на этаже ${flat.floor}, а не ${rec.floor}`);
    if (Math.abs(flat.area.total - rec.area) > AREA_TOLERANCE) {
      throw new Error(`apartments.json: площадь квартиры ${rec.number} ${rec.area} м², в доме ${flat.area.total} м²`);
    }
    return {
      number: rec.number,
      id: flat.id,
      rooms: flat.rooms,
      area: rec.area,
      floor: rec.floor,
      price: rec.price,
      status: rec.status,
      corner: Boolean(flat.corner),
    };
  });
}

// Хранилище записей на показ. Записи идут по одной (очередь промисов), файл заменяется целиком
// через временный файл и rename: оборванная запись не портит booking.json.
function createBookingStore(file = DEFAULT_FILES.booking) {
  let queue = Promise.resolve();

  function read() {
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (e) {
      if (e.code === 'ENOENT') return [];
      throw e;
    }
    const list = JSON.parse(text);
    if (!Array.isArray(list)) throw new Error('booking.json: ожидался массив');
    return list;
  }

  function write(list) {
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(list, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, file);
  }

  // build(list) получает текущие записи и возвращает новую запись или бросает ошибку (запись тогда не делается)
  function add(build) {
    const run = queue.then(() => {
      const list = read();
      const record = build(list);
      write([...list, record]);
      return record;
    });
    queue = run.catch(() => {});
    return run;
  }

  return { read, add };
}

module.exports = { loadCatalog, createBookingStore, DEFAULT_FILES };
