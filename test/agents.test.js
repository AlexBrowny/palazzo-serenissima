// Файлы субагентов в .claude/agents/: у каждого есть описание, по которому основной ассистент
// передаёт работу, и точный набор инструментов MCP-сервера NEWAPT (никаких лишних).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { schemas } = require('../mcp-server/tools.js');

const dir = path.join(__dirname, '..', '.claude', 'agents');
const EXPECTED = {
  'apartment-advisor': ['search_apartments', 'get_apartment'],
  'mortgage-calculator': ['calc_mortgage'],
  'viewing-booker': ['book_viewing'],
};

function readAgent(name) {
  const text = fs.readFileSync(path.join(dir, `${name}.md`), 'utf8').replace(/\r\n/g, '\n');
  const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  assert.ok(m, `${name}: нет frontmatter`);
  const meta = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { meta, body: m[2] };
}

for (const [name, tools] of Object.entries(EXPECTED)) {
  test(`${name}: имя, описание и ровно нужные инструменты`, () => {
    const { meta, body } = readAgent(name);
    assert.equal(meta.name, name);
    assert.ok(meta.description.length > 60, 'описание слишком короткое для выбора субагента');
    assert.ok(/используй/i.test(meta.description), 'в описании нет «когда использовать»');
    const got = meta.tools.split(',').map((t) => t.trim()).sort();
    assert.deepEqual(got, tools.map((t) => `mcp__NEWAPT__${t}`).sort());
    for (const t of tools) assert.ok(schemas[t], `на сервере нет инструмента ${t}`);
    assert.ok(body.trim().length > 200, 'пустая инструкция');
  });
}

test('ипотечный консультант: всегда переплата и никаких чужих ставок', () => {
  const { body } = readAgent('mortgage-calculator');
  assert.match(body, /переплат/i);
  assert.match(body, /всегда/i);
  assert.match(body, /не называй банки/i);
});

test('менеджер записи: подтверждение перед book_viewing', () => {
  const { body } = readAgent('viewing-booker');
  assert.match(body, /имя/i);
  assert.match(body, /телефон/i);
  assert.match(body, /подтверд/i);
  assert.match(body, /не вызывай/i);
});
