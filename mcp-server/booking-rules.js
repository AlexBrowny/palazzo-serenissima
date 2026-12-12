// Правила записи на показ. Чистые функции без зависимостей и ввода-вывода: их используют и MCP-сервер
// (инструмент book_viewing), и сайт (POST /api/bookings), чтобы заявки проверялись одинаково.
// Функции возвращают коды проблем; тексты для клиента пишет тот, кто их показывает.

// Показ начинается с 09:00 до 19:00 (в 19:00 уже нельзя)
const WORK_START_HOUR = 9;
const WORK_END_HOUR = 19;
// Показы одной квартиры идут с промежутком не меньше 2 часов: 14:00 и 15:59 конфликтуют, 14:00 и 16:00 — нет
const MIN_GAP_MINUTES = 120;
const MAX_NAME_LENGTH = 100;

const pad = (n) => String(n).padStart(2, '0');
const formatDateTime = (d) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
const formatTime = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

// Узбекский номер: +998 и 9 цифр; допускаются пробелы, скобки, дефисы, номер без кода страны
function normalizePhone(raw) {
  const digits = String(raw).replace(/[\s()\-+.]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  const national = digits.length === 12 && digits.startsWith('998') ? digits.slice(3) : digits;
  return /^\d{9}$/.test(national) ? `+998${national}` : null;
}

// 'YYYY-MM-DDTHH:MM' (можно пробел вместо T и секунды) в местном времени сервера. Возвращает
// { date, text } с нормализованной строкой или null, если формат неверен или даты не существует.
function parseDateTime(raw) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(raw).trim());
  if (!m) return null;
  const [year, month, day, hour, minute] = m.slice(1, 6).map(Number);
  const date = new Date(year, month - 1, day, hour, minute);
  const exists = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    && date.getHours() === hour && date.getMinutes() === minute;
  return exists ? { date, text: `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}` } : null;
}

// Проверка заявки до записи. find(number) → квартира { status } или undefined; now() → Date.
// Порядок проверок: квартира, данные клиента, дата и время. Возвращает
// { ok: true, value: { name, phone, when, apartment_number } } или { ok: false, code, number? }.
// Коды: bad_apartment_number, not_found, sold, bad_name, bad_phone, bad_datetime, past, hours.
function validateBooking(input, { find, now }) {
  const { name, phone, datetime, apartment_number } = input;
  if (!Number.isInteger(apartment_number)) return { ok: false, code: 'bad_apartment_number' };
  const apartment = find(apartment_number);
  if (!apartment) return { ok: false, code: 'not_found', number: apartment_number };
  if (apartment.status !== 'for_sale') return { ok: false, code: 'sold', number: apartment_number };

  const cleanName = typeof name === 'string' ? name.trim() : '';
  if (!cleanName || cleanName.length > MAX_NAME_LENGTH) return { ok: false, code: 'bad_name' };
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) return { ok: false, code: 'bad_phone' };

  const when = parseDateTime(datetime);
  if (!when) return { ok: false, code: 'bad_datetime' };
  if (when.date <= now()) return { ok: false, code: 'past' };
  const hour = when.date.getHours();
  if (hour < WORK_START_HOUR || hour >= WORK_END_HOUR) return { ok: false, code: 'hours' };

  return { ok: true, value: { name: cleanName, phone: normalizedPhone, when, apartment_number } };
}

// Ближайшая запись этой квартиры, которая ближе двух часов к when.date, или null.
// Возвращает { id, taken, before, after }: время чужой записи, и допустимое начало «не позже» / «не раньше».
function findClash(list, apartment_number, when) {
  const gapMs = MIN_GAP_MINUTES * 60 * 1000;
  const clash = list.find((b) => {
    if (b.apartment_number !== apartment_number) return false;
    const other = parseDateTime(b.datetime);
    return other !== null && Math.abs(other.date - when.date) < gapMs;
  });
  if (!clash) return null;
  const taken = parseDateTime(clash.datetime).date;
  return { id: clash.booking_id, taken, before: new Date(taken.getTime() - gapMs), after: new Date(taken.getTime() + gapMs) };
}

// Новая запись со следующим номером BK-0001, BK-0002, …
function buildRecord(list, { name, phone, when, apartment_number }, now) {
  const last = list.reduce((max, b) => Math.max(max, Number(String(b.booking_id).replace(/\D/g, '')) || 0), 0);
  return {
    booking_id: `BK-${String(last + 1).padStart(4, '0')}`,
    status: 'new',
    apartment_number,
    name,
    phone,
    datetime: when.text,
    created_at: now().toISOString(),
  };
}

module.exports = {
  WORK_START_HOUR, WORK_END_HOUR, MIN_GAP_MINUTES, MAX_NAME_LENGTH,
  pad, formatDateTime, formatTime, normalizePhone, parseDateTime, validateBooking, findClash, buildRecord,
};
