// Каждый ключ материала, который код передаёт в V.material(…), должен существовать в three/hitech.js.
// Иначе material() бросает ошибку и падает сборка 3D (так однажды сломался тур: ключ 'wall:rosa'
// внутри условия остался после переименования).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const js = path.join(__dirname, '..', 'public', 'js');
const files = [
  ...fs.readdirSync(js).filter((f) => f.endsWith('.js')).map((f) => path.join(js, f)),
  ...fs.readdirSync(path.join(js, 'three')).filter((f) => f.endsWith('.js')).map((f) => path.join(js, 'three', f)),
];
const hitech = fs.readFileSync(path.join(js, 'three', 'hitech.js'), 'utf8');

// ключи из объекта MATERIALS: «  porcelain: () =>» и «  'led:cyan': () =>»
function knownKeys() {
  const start = hitech.indexOf('const MATERIALS = {');
  const end = hitech.indexOf('\n};', start);
  assert.ok(start >= 0 && end > start, 'в hitech.js нет объекта MATERIALS');
  const block = hitech.slice(start, end);
  return new Set([...block.matchAll(/^\s{2}'?([\w:]+)'?:\s*\(\)\s*=>/gm)].map((m) => m[1]));
}

// все строковые литералы внутри аргумента вызова material(…) / V.material(…), включая ветки условий
function usedKeys(source) {
  const out = [];
  const re = /\b(?:V\.)?material\(/g;
  let m;
  while ((m = re.exec(source))) {
    if (source.slice(Math.max(0, m.index - 9), m.index).includes('function')) continue; // само объявление
    let depth = 1;
    let i = re.lastIndex;
    while (i < source.length && depth > 0) {
      if (source[i] === '(') depth++;
      else if (source[i] === ')') depth--;
      i++;
    }
    const arg = source.slice(re.lastIndex, i - 1);
    // литералы в сравнениях (edge.side === 'E') — не ключи материалов
    for (const lit of arg.matchAll(/(===|!==)?\s*'([^']+)'/g)) if (!lit[1]) out.push(lit[2]);
  }
  return out;
}

test('все ключи V.material(…) существуют в hitech.js', () => {
  const known = knownKeys();
  assert.ok(known.size > 10);
  const missing = [];
  for (const file of files) {
    if (path.basename(file) === 'materials.js') continue; // там свой fm(…), не V.material
    for (const key of usedKeys(fs.readFileSync(file, 'utf8'))) {
      // 'led:' + kind собирается из префикса — проверяем сам префикс
      if (key.endsWith(':')) { assert.ok([...known].some((k) => k.startsWith(key)), `${path.basename(file)}: префикс ${key}`); continue; }
      if (!known.has(key)) missing.push(`${path.basename(file)}: ${key}`);
    }
  }
  assert.deepEqual(missing, []);
});
