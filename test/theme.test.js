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

test('все страницы подключают движение: motion.css после стилей, motion.js после nav.js', () => {
  for (const page of ['index', 'building', 'floor', 'apartment', 'parking', 'planner', 'bookings']) {
    const html = fs.readFileSync(path.join(pub, page + '.html'), 'utf8');
    const iStyle = html.lastIndexOf('rel="stylesheet"');
    assert.ok(html.indexOf('css/motion.css') > html.indexOf('href="style.css"'), `${page}: motion.css должен идти после style.css`);
    assert.ok(html.indexOf('css/motion.css') >= iStyle - 'css/motion.css" rel="stylesheet" href="'.length, `${page}: motion.css должен быть последним из стилей`);
    assert.ok(html.indexOf('js/motion.js') > html.indexOf('js/nav.js'), `${page}: motion.js должен идти после nav.js`);
  }
});

test('движение не прячет контент без скрипта: скрытое состояние только у .rv и только при допустимом движении', () => {
  const css = fs.readFileSync(path.join(pub, 'css', 'motion.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const at = css.indexOf('@media (prefers-reduced-motion: no-preference)');
  assert.ok(at >= 0, 'нет блока prefers-reduced-motion: no-preference');
  const outside = css.slice(0, at);
  assert.ok(!/opacity\s*:\s*0|\.rv|clip-path|animation/.test(outside), 'вне блока no-preference есть скрытие или анимации');
  // у каждого правила, прячущего элемент (opacity: 0 / clip-path: inset), селектор — только .rv
  const hidden = [...css.matchAll(/([^{}]+)\{[^{}]*(?:opacity\s*:\s*0\s*;|clip-path\s*:\s*inset\(0 0 100%)[^{}]*\}/g)].map((m) => m[1].trim());
  for (const sel of hidden) {
    if (/^(from|to|\d+%)$/.test(sel)) continue; // шаги @keyframes: анимация сама заканчивается видимым состоянием (fill-mode both)
    assert.ok(/\.rv\b/.test(sel), `скрывающее правило не через .rv: ${sel}`);
  }
  const js = fs.readFileSync(path.join(pub, 'js', 'motion.js'), 'utf8');
  assert.match(js, /prefers-reduced-motion: reduce/, 'motion.js должен учитывать «уменьшить движение»');
  assert.match(js, /IntersectionObserver/);
});
