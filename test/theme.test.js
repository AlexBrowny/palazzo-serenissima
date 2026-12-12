// Темы: тёмная и светлая задают одинаковые переменные, стили и скрипты не ссылаются на несуществующие
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const pub = path.join(__dirname, '..', 'public');
const tokens = fs.readFileSync(path.join(pub, 'css', 'tokens.css'), 'utf8');
const style = fs.readFileSync(path.join(pub, 'style.css'), 'utf8');

// Переменные, объявленные внутри блока, который начинается с селектора sel
function declared(css, sel) {
  const at = css.indexOf(sel);
  assert.ok(at >= 0, `нет блока ${sel}`);
  const open = css.indexOf('{', at);
  const close = css.indexOf('}', open);
  return new Set([...css.slice(open, close).matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
}

const common = declared(tokens, ':root {');
const dark = declared(tokens, 'html[data-theme="dark"] {');
const light = declared(tokens, 'html[data-theme="light"] {');

test('тёмная и светлая темы задают одинаковый набор цветов', () => {
  assert.deepEqual([...dark].filter((v) => !light.has(v)), [], 'есть в тёмной, нет в светлой');
  assert.deepEqual([...light].filter((v) => !dark.has(v)), [], 'есть в светлой, нет в тёмной');
});

test('style.css использует только объявленные переменные', () => {
  // .scene3d переопределяет часть переменных у себя — они тоже объявлены
  const local = new Set([...style.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  const used = new Set([...style.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]));
  const missing = [...used].filter((v) => !common.has(v) && !dark.has(v) && !local.has(v) && v !== '--i');
  assert.deepEqual(missing, []);
});

test('theme.js читает только существующие токены', () => {
  const ctx = {
    document: { documentElement: { dataset: {}, classList: { add() {}, remove() {} } }, querySelector: () => null, dispatchEvent() {} },
    localStorage: { getItem: () => null, setItem() {} },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    setTimeout,
    CustomEvent: class {},
  };
  ctx.window = ctx;
  vm.runInNewContext(fs.readFileSync(path.join(pub, 'js', 'theme.js'), 'utf8'), ctx);
  for (const [prefix, names] of Object.entries(ctx.UITheme.NAMES)) {
    for (const n of names) assert.ok(dark.has(prefix + n) && light.has(prefix + n), `${prefix}${n} нет в одной из тем`);
  }
  assert.equal(ctx.document.documentElement.dataset.theme, 'dark', 'тёмная по умолчанию');
});

test('все страницы подключают тему в <head> до стилей', () => {
  for (const page of ['index', 'building', 'floor', 'apartment', 'parking', 'planner', 'bookings']) {
    const html = fs.readFileSync(path.join(pub, page + '.html'), 'utf8');
    const head = html.slice(0, html.indexOf('</head>'));
    const iTheme = head.indexOf('js/theme.js');
    const iCss = head.indexOf('style.css');
    assert.ok(iTheme > 0 && iTheme < iCss, `${page}: theme.js должен идти до style.css`);
    assert.ok(head.includes('css/tokens.css'), `${page}: нет tokens.css`);
  }
});
