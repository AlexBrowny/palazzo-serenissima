// Проверка токена доступа: заголовок Authorization: Bearer <токен>.
const crypto = require('crypto');

const digest = (value) => crypto.createHash('sha256').update(value).digest();

// Достаёт токен из заголовка; схема Bearer — без учёта регистра. Не заголовок или другая схема — null.
function extractBearer(header) {
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

// Сравнивает SHA-256 обоих значений через timingSafeEqual: время ответа не зависит от того, сколько
// первых символов угадано, а разная длина токенов не даёт исключения. Пустой ожидаемый токен
// не пускает никого: сервер без настроенного токена всё равно закрыт.
function isAuthorized(header, expectedToken) {
  if (typeof expectedToken !== 'string' || expectedToken === '') return false;
  const given = extractBearer(header);
  if (given === null) return false;
  return crypto.timingSafeEqual(digest(given), digest(expectedToken));
}

module.exports = { isAuthorized, extractBearer };
