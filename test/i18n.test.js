const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const pub = path.join(__dirname, '..', 'public');
// i18n.js — обычный браузерный скрипт без экспорта: выполняем его в песочнице и берём словарь
const I18N = vm.runInNewContext(fs.readFileSync(path.join(pub, 'js', 'i18n.js'), 'utf8') + '\n;I18N', { document: {} });

test('i18n: русские и узбекские ключи совпадают', () => {
  const ru = Object.keys(I18N.ru).sort();
  const uz = Object.keys(I18N.uz).sort();
  assert.deepEqual(ru.filter((k) => !(k in I18N.uz)), [], 'нет в uz');
  assert.deepEqual(uz.filter((k) => !(k in I18N.ru)), [], 'нет в ru');
});

test('i18n: подписи aria не пустые и параметры {n} совпадают в ru и uz', () => {
  const keys = Object.keys(I18N.ru).filter((k) => /^aria/.test(k));
  assert.ok(keys.length >= 4);
  for (const k of keys) {
    assert.ok(I18N.ru[k].trim() && I18N.uz[k].trim(), k);
    assert.equal(/\{n\}/.test(I18N.ru[k]), /\{n\}/.test(I18N.uz[k]), k);
  }
});

test('у каждого canvas на страницах есть data-i18n-aria с существующим ключом', () => {
  for (const page of ['building', 'apartment', 'parking', 'planner']) {
    const html = fs.readFileSync(path.join(pub, page + '.html'), 'utf8');
    const canvases = html.match(/<canvas\b[^>]*>/g) || [];
    assert.ok(canvases.length > 0, page);
    for (const tag of canvases) {
      const key = (tag.match(/data-i18n-aria="([^"]+)"/) || [])[1];
      assert.ok(key, `${page}: ${tag} без data-i18n-aria`);
      assert.ok(key in I18N.ru && key in I18N.uz, `${page}: нет ключа ${key}`);
    }
  }
});
