// Заявки на показ: чтение booking.json (его пишет MCP-сервер NEWAPT, инструмент book_viewing).
// Файл — массив { booking_id, status, apartment_number, name, phone, datetime, created_at }.
// Здесь он только читается: страница «Заявки на показ» не меняет заявки.
const fs = require('fs');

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

module.exports = { readBookings, isLocalAddress };
