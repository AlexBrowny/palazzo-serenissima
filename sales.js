// Коммерческие данные квартир (цена, статус) из apartments.json в корне проекта.
// Файл — массив { number, area, floor, price, status }: номер квартиры, площадь (м²), этаж,
// цена в сумах, статус "for_sale" (в продаже) или "sold" (продано).
const fs = require('fs');

const STATUSES = ['for_sale', 'sold'];

// Проверка одной записи: возвращает текст ошибки или null
function problemWith(rec, index) {
  const at = `apartments.json[${index}]`;
  if (!rec || typeof rec !== 'object') return `${at}: ожидался объект`;
  if (!Number.isInteger(rec.number) || rec.number < 100) return `${at}: number — целое число вроде 703`;
  if (!Number.isInteger(rec.floor) || rec.floor < 1) return `${at}: floor — целое число от 1`;
  if (Math.floor(rec.number / 100) !== rec.floor) return `${at}: номер ${rec.number} не на этаже ${rec.floor}`;
  if (typeof rec.area !== 'number' || !(rec.area > 0)) return `${at}: area — положительное число`;
  if (!Number.isInteger(rec.price) || rec.price <= 0) return `${at}: price — целое число сумов больше нуля`;
  if (!STATUSES.includes(rec.status)) return `${at}: status — одно из ${STATUSES.join(', ')}`;
  return null;
}

// Читает и проверяет файл; при ошибке бросает понятное исключение
function loadApartments(file) {
  const list = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(list)) throw new Error('apartments.json: ожидался массив');
  const seen = new Set();
  list.forEach((rec, i) => {
    const problem = problemWith(rec, i);
    if (problem) throw new Error(problem);
    if (seen.has(rec.number)) throw new Error(`apartments.json[${i}]: номер ${rec.number} повторяется`);
    seen.add(rec.number);
  });
  return list;
}

// Квартира дома + её запись из файла (без мутации исходной квартиры)
function withSale(flat, byNumber) {
  const rec = flat && byNumber.get(flat.number);
  return rec ? { ...flat, sale: { price: rec.price, status: rec.status } } : flat;
}

const indexByNumber = (list) => new Map(list.map((rec) => [rec.number, rec]));

module.exports = { loadApartments, withSale, indexByNumber, STATUSES };
