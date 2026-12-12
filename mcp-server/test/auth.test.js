const test = require('node:test');
const assert = require('node:assert/strict');
const { isAuthorized, extractBearer } = require('../auth.js');

const TOKEN = 'test-token-0123456789abcdef';

test('верный токен проходит, схема Bearer — без учёта регистра', () => {
  assert.equal(isAuthorized(`Bearer ${TOKEN}`, TOKEN), true);
  assert.equal(isAuthorized(`bearer ${TOKEN}`, TOKEN), true);
  assert.equal(isAuthorized(`  BEARER   ${TOKEN}  `, TOKEN), true);
});

test('нет заголовка, не строка, пустой токен — не пускает', () => {
  for (const header of [undefined, null, '', 'Bearer', 'Bearer ', 42, ['Bearer ' + TOKEN]]) {
    assert.equal(isAuthorized(header, TOKEN), false, String(header));
  }
});

test('неверный токен: другой, короче, длиннее, с лишним символом, регистр важен', () => {
  for (const given of ['wrong', TOKEN.slice(0, -1), TOKEN + 'x', 'x' + TOKEN, TOKEN.toUpperCase(), 'a'.repeat(5000)]) {
    assert.equal(isAuthorized(`Bearer ${given}`, TOKEN), false, given.slice(0, 20));
  }
});

test('другая схема и токен без схемы — не пускает', () => {
  assert.equal(isAuthorized(`Basic ${TOKEN}`, TOKEN), false);
  assert.equal(isAuthorized(`Token ${TOKEN}`, TOKEN), false);
  assert.equal(isAuthorized(TOKEN, TOKEN), false);
  assert.equal(isAuthorized(`Bearer ${TOKEN} extra`, TOKEN), false);
});

test('не настроенный токен на сервере не пускает никого, даже пустой заголовок', () => {
  for (const expected of [undefined, null, '', 0]) {
    assert.equal(isAuthorized('Bearer ', expected), false);
    assert.equal(isAuthorized('Bearer anything', expected), false);
    assert.equal(isAuthorized(`Bearer ${TOKEN}`, expected), false);
  }
});

test('extractBearer', () => {
  assert.equal(extractBearer(`Bearer ${TOKEN}`), TOKEN);
  assert.equal(extractBearer('Basic abc'), null);
  assert.equal(extractBearer(undefined), null);
});
