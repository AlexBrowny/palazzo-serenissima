// Заявки на показ. Файл booking.json — массив { booking_id, status, apartment_number, name, phone, datetime, created_at }.
// Его пишут MCP-сервер NEWAPT (инструмент book_viewing) и сайт (форма на главной, POST /api/bookings),
// читает страница «Заявки на показ». Правила записи общие: mcp-server/booking-rules.js.
const fs = require('fs');
const Rules = require('./mcp-server/booking-rules.js');

// Поля, которые уходят на страницу (status и прочее служебное остаётся в файле)
const FIELDS = ['booking_id', 'created_at', 'name', 'phone', 'apartment_number', 'datetime'];

function pick(rec) {
  const out = {};
  for (const key of FIELDS) out[key] = rec[key] == null ? '' : rec[key];
  return out;
}

const timeOf = (rec) => {
  const ms = Date.parse(rec.created_at);
  return Number.isNaN(ms) ? 0 : ms;
};

// Нет файла — это не ошибка, заявок просто пока нет. Испорченный файл бросает исключение.
function readBookings(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return { exists: false, bookings: [] };
    throw e;
  }
  const list = text.trim() === '' ? [] : JSON.parse(text);
  if (!Array.isArray(list)) throw new Error('booking.json: ожидался массив');
  const bookings = list
    .filter((rec) => rec && typeof rec === 'object' && !Array.isArray(rec))
    .map(pick)
    .sort((a, b) => timeOf(b) - timeOf(a)); // новые сверху; sort устойчивый, равные остаются по порядку файла
  return { exists: true, bookings };
}

// Заявки содержат имена и телефоны клиентов: отдаём их только запросам с этого же компьютера.
// Адрес берётся из сокета, а не из заголовков (X-Forwarded-For подделывается).
function isLocalAddress(addr) {
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

// ---------- Новая заявка с сайта ----------
// Ошибка занятого времени: несёт допустимые границы, чтобы клиент подсказал, когда можно прийти
class BookingBusy extends Error {
  constructor(clash) {
    super('busy');
    this.before = Rules.formatTime(clash.before);
    this.after = Rules.formatTime(clash.after);
  }
}

// Числовую строку из формы ("703") считаем номером; всё остальное проверяют правила
const toNumber = (v) => (typeof v === 'string' && /^\d{1,6}$/.test(v.trim()) ? Number(v) : v);

// store — хранилище из mcp-server/data.js (createBookingStore), find(number) → { status } | undefined.
// Возвращает { ok: true, booking: { booking_id, apartment_number, datetime } } или
// { ok: false, status: HTTP-код, code, before?, after? }. Имя и телефон из ответа убраны: они остаются только в файле.
async function createBooking(store, input, { find, now = () => new Date() }) {
  const body = input && typeof input === 'object' ? input : {};
  const checked = Rules.validateBooking({
    name: body.name,
    phone: body.phone,
    datetime: body.datetime,
    apartment_number: toNumber(body.apartment_number),
  }, { find, now });
  if (!checked.ok) return { ok: false, status: checked.code === 'not_found' ? 404 : 400, code: checked.code };

  try {
    const record = await store.add((list) => {
      const clash = Rules.findClash(list, checked.value.apartment_number, checked.value.when);
      if (clash) throw new BookingBusy(clash);
      return Rules.buildRecord(list, checked.value, now);
    });
    return { ok: true, booking: { booking_id: record.booking_id, apartment_number: record.apartment_number, datetime: record.datetime } };
  } catch (e) {
    if (e instanceof BookingBusy) return { ok: false, status: 409, code: 'busy', before: e.before, after: e.after };
    console.error(`createBooking: не удалось сохранить заявку: ${e.message}`);
    return { ok: false, status: 500, code: 'storage' };
  }
}

// Простой лимит по адресу: не больше max событий за windowMs. Хранит только время событий.
function createLimiter({ max, windowMs, now = () => Date.now() }) {
  const hits = new Map();
  const fresh = (key) => (hits.get(key) || []).filter((t) => now() - t < windowMs);
  return {
    blocked(key) { return fresh(key).length >= max; },
    add(key) {
      const list = fresh(key);
      list.push(now());
      hits.set(key, list);
      if (hits.size > 5000) hits.clear(); // не растём бесконечно от потока разных адресов
    },
  };
}

module.exports = { readBookings, isLocalAddress, createBooking, createLimiter };
