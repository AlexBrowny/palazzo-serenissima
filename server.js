const express = require('express');
const fs = require('fs');
const path = require('path');
const Building = require('./public/js/building.js');
const Furnish = require('./public/js/furnish.js');
const Sales = require('./sales.js');
const Bookings = require('./bookings.js');
const { createBookingStore } = require('./mcp-server/data.js');

const app = express();
const PORT = process.env.PORT || 3000;
const CATALOG = path.join(__dirname, 'catalog.json');
const APARTMENTS = path.join(__dirname, 'apartments.json');
// Заявки на показ пишет MCP-сервер; путь можно переопределить (тесты)
const BOOKINGS = process.env.BOOKING_FILE || path.join(__dirname, 'booking.json');

app.use(express.static(path.join(__dirname, 'public')));
// Three.js из локального node_modules: без CDN и интернета
// Адрес с номером версии: браузер не возьмёт из кэша чужой three.js с тем же путём
// (например, от другого проекта на этом же localhost:3000). Страницы ссылаются на него в importmap.
const THREE_VERSION = JSON.parse(fs.readFileSync(path.join(__dirname, 'node_modules', 'three', 'package.json'), 'utf8')).version;
app.use(`/vendor/three-${THREE_VERSION}`, express.static(path.join(__dirname, 'node_modules', 'three')));

// Дом и парковка считаются один раз при старте: планировки зависят только от building.json
const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'building.json'), 'utf8'));
const catalog = JSON.parse(fs.readFileSync(CATALOG, 'utf8'));
const building = Building.buildBuilding(config);
// Цена и статус квартир — из apartments.json; читаются при старте, неверный файл останавливает сервер
const apartments = Sales.loadApartments(APARTMENTS);
const saleByNumber = Sales.indexByNumber(apartments);
const withSale = (flat) => Sales.withSale(flat, saleByNumber);
const parking = Building.buildParking(config);
const furnitureCache = new Map();
const parkingCache = new Map();

// Мебель квартиры: variant — вариант расстановки (0 — основной)
function itemsOf(id, variant) {
  const key = `${id}#${variant}`;
  if (!furnitureCache.has(key)) {
    if (furnitureCache.size > 600) furnitureCache.clear();
    furnitureCache.set(key, Furnish.furnish(building.layoutOf(id), catalog, config.seed, variant));
  }
  return furnitureCache.get(key);
}

// Проверка параметров запроса: неверный формат — 400, верный, но неизвестный — 404
const MAX_VARIANT = 2000000000;
const APARTMENT_ID = /^\d{2}-\d{2}$/;
const FLOOR_NUMBER = /^\d+$/;

// variant: не задан — 0; целое 0..MAX_VARIANT — число; всё остальное (abc, -1, 1.5, пусто, массив) — null
function parseVariant(raw) {
  if (raw === undefined) return 0;
  if (typeof raw !== 'string' || !/^\d{1,10}$/.test(raw)) return null;
  const v = Number(raw);
  return v <= MAX_VARIANT ? v : null;
}
const badRequest = (res, message) => res.status(400).json({ error: message });
const badVariant = (res) => badRequest(res, `variant must be an integer 0..${MAX_VARIANT}`);

app.get('/api/catalog', (req, res) => {
  fs.readFile(CATALOG, 'utf8', (err, text) => {
    if (err) return res.status(500).json({ error: 'catalog read error' });
    try {
      res.json(JSON.parse(text));
    } catch (e) {
      res.status(500).json({ error: 'catalog parse error' });
    }
  });
});

// Сводка: этажи и квартиры без полных планировок
// Балконы-консоли считаются один раз: они зависят только от планировок
const balconies = Building.balconies(building);
app.get('/api/building', (req, res) => {
  const summary = building.summary();
  res.json({ ...summary, flats: summary.flats.map(withSale), balconies });
});

// Список квартир из apartments.json: номер, площадь, этаж, цена в сумах, статус
app.get('/api/apartments', (req, res) => {
  res.json(apartments);
});

// Квартира целиком: планировка и мебель
app.get('/api/apartments/:id', (req, res) => {
  if (!APARTMENT_ID.test(req.params.id)) return badRequest(res, 'apartment id must look like 07-03');
  const variant = parseVariant(req.query.variant);
  if (variant === null) return badVariant(res);
  const flat = withSale(building.flat(req.params.id));
  if (!flat) return res.status(404).json({ error: 'apartment not found' });
  res.json({ flat, layout: building.layoutOf(flat.id), items: itemsOf(flat.id, variant), variant, ceiling: config.ceiling });
});

// Этаж: квартиры с планировками (без мебели)
app.get('/api/floors/:n', (req, res) => {
  if (!FLOOR_NUMBER.test(req.params.n)) return badRequest(res, 'floor number must be an integer');
  const floor = building.floors.find((f) => String(f.n) === req.params.n);
  if (!floor) return res.status(404).json({ error: 'floor not found' });
  const withItems = req.query.items === '1';
  res.json({
    floor,
    ceiling: config.ceiling,
    flats: floor.flats.map((id) => ({
      flat: withSale(building.flat(id)),
      layout: building.layoutOf(id),
      ...(withItems ? { items: itemsOf(id, 0), variant: 0 } : {}),
    })),
  });
});

// Парковка: variant — вариант случайной расстановки машин
app.get('/api/parking', (req, res) => {
  const variant = parseVariant(req.query.variant);
  if (variant === null) return badVariant(res);
  if (!parkingCache.has(variant)) {
    if (parkingCache.size > 50) parkingCache.clear();
    parkingCache.set(variant, variant === 0 ? parking : Building.buildParking(config, variant));
  }
  res.json(parkingCache.get(variant));
});

// Запись на показ с формы на главной. Правила — общие с MCP-сервером (mcp-server/booking-rules.js).
// Лимиты по адресу: не больше 5 записанных заявок и 60 попыток за 10 минут, чтобы форму нельзя было залить.
const bookingStore = createBookingStore(BOOKINGS);
const WINDOW_10_MIN = 10 * 60 * 1000;
const savedLimit = Bookings.createLimiter({ max: 5, windowMs: WINDOW_10_MIN });
const triesLimit = Bookings.createLimiter({ max: 60, windowMs: WINDOW_10_MIN });

app.post('/api/bookings', express.json({ limit: '2kb' }), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const who = req.socket.remoteAddress || 'unknown';
  if (savedLimit.blocked(who) || triesLimit.blocked(who)) return res.status(429).json({ error: 'too_many' });
  triesLimit.add(who);
  const result = await Bookings.createBooking(bookingStore, req.body, {
    find: (number) => saleByNumber.get(number),
    now: () => new Date(),
  });
  if (!result.ok) {
    const { ok, status, ...body } = result;
    return res.status(status).json({ error: body.code, ...body });
  }
  savedLimit.add(who);
  res.status(201).json(result.booking);
});

// Заявки на показ (имена и телефоны клиентов): только с этого компьютера, файл читается при каждом запросе
app.get('/api/bookings', (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!Bookings.isLocalAddress(req.socket.remoteAddress)) {
    return res.status(403).json({ error: 'bookings are available only on the computer running the site' });
  }
  try {
    res.json(Bookings.readBookings(BOOKINGS));
  } catch (e) {
    console.error(`/api/bookings: ${e.message}`);
    res.status(500).json({ error: 'booking.json read error' });
  }
});

// Битый JSON или слишком большое тело заявки: ответ в JSON, как у остальных запросов API
app.use((err, req, res, next) => {
  if (err && (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')) {
    return res.status(err.type === 'entity.too.large' ? 413 : 400).json({ error: 'bad_request' });
  }
  return next(err);
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`${config.name.ru}: http://localhost:${PORT}`);
  });
}

module.exports = app;
