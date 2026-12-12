// Инструменты MCP-сервера NEWAPART. Обработчики — чистые функции над каталогом и хранилищем записей,
// SDK подключается отдельно (registerTools): так их можно проверять без HTTP.
const { z } = require('zod');
const { calcMortgage } = require('./mortgage.js');

const {
  WORK_START_HOUR, WORK_END_HOUR, MAX_NAME_LENGTH, formatDateTime, formatTime, normalizePhone, parseDateTime,
  validateBooking, findClash, buildRecord,
} = require('./booking-rules.js');

// ---------- Ответы ----------
const ok = (data) => ({
  content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
  structuredContent: data,
});
const fail = (message) => ({ isError: true, content: [{ type: 'text', text: message }] });
// Ошибка для клиента: название причины и что делать, одним сообщением по-русски
const problemText = (reason, details, action) => `Причина: ${reason}. ${details} Что делать: ${action}.`;
const problem = (reason, details, action) => fail(problemText(reason, details, action));

// Конфликт времени обнаруживается внутри записи в хранилище; отличаем его от сбоя файла
class BookingConflict extends Error {}

const view = (a) => ({ number: a.number, rooms: a.rooms, area: a.area, floor: a.floor, price: a.price, status: a.status });

// ---------- Входные схемы ----------
const schemas = {
  search_apartments: {
    rooms: z.number().int().min(1).max(3).optional().describe('Число комнат: 1, 2 или 3'),
    max_price: z.number().positive().optional().describe('Максимальная цена в сумах'),
    min_area: z.number().positive().optional().describe('Минимальная площадь в м²'),
    floor: z.number().int().min(1).max(100).optional().describe('Этаж (точное совпадение)'),
  },
  get_apartment: {
    number: z.number().int().min(100).describe('Номер квартиры, например 703 (7 этаж, 3-я квартира)'),
  },
  calc_mortgage: {
    price: z.number().positive().describe('Цена квартиры в сумах'),
    down_payment_percent: z.number().min(0).max(90).describe('Первоначальный взнос, % от цены (0–90)'),
    annual_rate_percent: z.number().min(0).max(100).describe('Ставка, % годовых (0–100)'),
    term_years: z.number().int().min(1).max(40).describe('Срок кредита в годах (1–40)'),
  },
  book_viewing: {
    // Значения проверяет сам обработчик: его ошибки по-русски и с подсказкой, а не общие сообщения схемы
    name: z.string().describe('Имя клиента (до 100 символов)'),
    phone: z.string().describe('Телефон, например +998 90 123-45-67'),
    datetime: z.string().describe(`Дата и время показа, ISO без пояса: 2026-12-15T14:00 (показы ${WORK_START_HOUR}:00–${WORK_END_HOUR}:00, между показами одной квартиры не меньше 2 часов)`),
    apartment_number: z.number().describe('Номер квартиры, например 603'),
  },
};

// ---------- Обработчики ----------
// Тексты для клиента по кодам проверки из booking-rules.js (формат «Причина: … Что делать: …»)
function problemFor({ code, number }) {
  switch (code) {
    case 'bad_apartment_number':
      return problem('неверный номер квартиры', 'Номер должен быть целым числом.', 'укажите номер квартиры, например 603');
    case 'not_found':
      return problem('квартира не найдена', `Квартиры ${number} нет в каталоге.`, 'проверьте номер или подберите квартиру через search_apartments');
    case 'sold':
      return problem('квартира продана', `Квартира ${number} уже продана, запись на показ невозможна.`, 'выберите другую квартиру в продаже (search_apartments)');
    case 'bad_name':
      return problem('не указано имя', `Имя клиента пустое или длиннее ${MAX_NAME_LENGTH} символов.`, `уточните у клиента имя (до ${MAX_NAME_LENGTH} символов)`);
    case 'bad_phone':
      return problem('неверный телефон', 'Номер не похож на узбекский: нужен код +998 и 9 цифр.', 'уточните номер у клиента, например +998 90 123-45-67');
    case 'bad_datetime':
      return problem('неверные дата или время', 'Нужен формат ГГГГ-ММ-ДДTЧЧ:ММ без часового пояса и существующая дата.', 'передайте дату и время, например 2026-12-15T14:00');
    case 'past':
      return problem('время в прошлом', 'Показ нельзя назначить на уже прошедшее время.', 'выберите дату и время в будущем');
    default: // 'hours'
      return problem('время вне часов показов', `Показы проводятся с ${WORK_START_HOUR}:00 до ${WORK_END_HOUR}:00.`, `выберите время начала с ${WORK_START_HOUR}:00 до ${WORK_END_HOUR - 1}:59`);
  }
}

// deps: { catalog, bookings (хранилище), now: () => Date }
function createHandlers({ catalog, bookings, now = () => new Date() }) {
  const find = (number) => catalog.find((a) => a.number === number);

  return {
    search_apartments({ rooms, max_price, min_area, floor }) {
      const found = catalog
        .filter((a) => a.status === 'for_sale')
        .filter((a) => rooms === undefined || a.rooms === rooms)
        .filter((a) => max_price === undefined || a.price <= max_price)
        .filter((a) => min_area === undefined || a.area >= min_area)
        .filter((a) => floor === undefined || a.floor === floor)
        .sort((a, b) => a.price - b.price || a.number - b.number);
      return ok({ count: found.length, apartments: found.map(view) });
    },

    get_apartment({ number }) {
      const a = find(number);
      if (!a) return fail(`Квартира ${number} не найдена в каталоге.`);
      return ok({ ...view(a), id: a.id, price_per_m2: Math.round(a.price / a.area), corner: a.corner });
    },

    calc_mortgage({ price, down_payment_percent, annual_rate_percent, term_years }) {
      return ok(calcMortgage({
        price,
        downPaymentPercent: down_payment_percent,
        annualRatePercent: annual_rate_percent,
        termYears: term_years,
      }));
    },

    async book_viewing({ name, phone, datetime, apartment_number }) {
      // 1–3. Квартира в продаже, данные клиента, дата и время (правила общие с сайтом: booking-rules.js)
      const checked = validateBooking({ name, phone, datetime, apartment_number }, { find, now });
      if (!checked.ok) return problemFor(checked);

      // 4. Запись: свободно ли время (не ближе 2 часов к другим записям этой квартиры) и сохранение
      try {
        const record = await bookings.add((list) => {
          const clash = findClash(list, apartment_number, checked.value.when);
          if (clash) {
            throw new BookingConflict(problemText(
              'время занято',
              `На квартиру ${apartment_number} уже есть запись на ${formatDateTime(clash.taken)} (${clash.id}), а показы одной квартиры идут с промежутком не менее 2 часов.`,
              `выберите время начала не позже ${formatTime(clash.before)} или не раньше ${formatTime(clash.after)} (показы ${WORK_START_HOUR}:00–${WORK_END_HOUR}:00) либо другой день`,
            ));
          }
          return buildRecord(list, checked.value, now);
        });
        return ok(record);
      } catch (e) {
        if (e instanceof BookingConflict) return fail(e.message);
        // Сбой файла (испорченный booking.json, нет прав): подробности только в журнал сервера
        process.stderr.write(`book_viewing: не удалось сохранить запись: ${e.message}\n`);
        return problem('не удалось сохранить запись', 'Хранилище записей сейчас недоступно.', 'повторите попытку позже, а если ошибка повторяется, сообщите администратору');
      }
    },
  };
}

// ---------- Регистрация в SDK ----------
const DESCRIPTIONS = {
  search_apartments: 'Поиск квартир в продаже по числу комнат, максимальной цене (сумы), минимальной площади (м²) и этажу. Все фильтры необязательны. Результат отсортирован по цене.',
  get_apartment: 'Данные одной квартиры по номеру: комнаты, площадь, этаж, цена и цена за м² в сумах, статус.',
  calc_mortgage: 'Аннуитетный платёж по ипотеке: цена, первоначальный взнос в процентах, ставка годовых, срок в годах. Суммы в сумах.',
  book_viewing: 'Записать клиента на показ квартиры в продаже: имя, телефон, дата и время, номер квартиры. Запись сохраняется в booking.json.',
};
const TITLES = {
  search_apartments: 'Поиск квартир',
  get_apartment: 'Карточка квартиры',
  calc_mortgage: 'Расчёт ипотеки',
  book_viewing: 'Запись на показ',
};
const READ_ONLY = new Set(['search_apartments', 'get_apartment', 'calc_mortgage']);

function registerTools(server, deps) {
  const handlers = createHandlers(deps);
  for (const name of Object.keys(schemas)) {
    server.registerTool(
      name,
      {
        title: TITLES[name],
        description: DESCRIPTIONS[name],
        inputSchema: schemas[name],
        annotations: { readOnlyHint: READ_ONLY.has(name), openWorldHint: false },
      },
      async (args) => handlers[name](args),
    );
  }
}

module.exports = { registerTools, createHandlers, normalizePhone, parseDateTime, schemas, WORK_START_HOUR, WORK_END_HOUR };
