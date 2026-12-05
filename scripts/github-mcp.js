#!/usr/bin/env node
// Запуск официального GitHub MCP-сервера (github/github-mcp-server) локально, по stdio.
// Токен берётся из переменной GITHUB_ACCESS_TOKEN в файле .env в корне проекта
// (если там пусто — из окружения) и передаётся серверу как GITHUB_PERSONAL_ACCESS_TOKEN.
// В stdout пишет только сам сервер: stdout — канал протокола MCP, сообщения об ошибках идут в stderr.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const root = path.resolve(__dirname, '..');
const exe = path.join(root, '.tools', 'github-mcp-server', 'bin', process.platform === 'win32' ? 'github-mcp-server.exe' : 'github-mcp-server');

// Мини-разбор .env: KEY=VALUE, строки с # — комментарии, значения можно брать в кавычки
function readEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    out[key] = value;
  }
  return out;
}

const fromFile = readEnvFile(path.join(root, '.env')).GITHUB_ACCESS_TOKEN;
const token = (fromFile || process.env.GITHUB_ACCESS_TOKEN || '').trim();

if (!token) {
  process.stderr.write(
    'GITHUB_ACCESS_TOKEN не задан. Создайте токен на https://github.com/settings/personal-access-tokens/new ' +
    'и впишите его в файл .env в корне проекта строкой GITHUB_ACCESS_TOKEN=... (см. CLAUDE.md).\n'
  );
  process.exit(1);
}
if (!fs.existsSync(exe)) {
  process.stderr.write(`Не найден ${exe}. Скачайте github-mcp-server с https://github.com/github/github-mcp-server/releases (см. CLAUDE.md).\n`);
  process.exit(1);
}

const child = spawn(exe, ['stdio'], {
  stdio: 'inherit',
  env: { ...process.env, GITHUB_PERSONAL_ACCESS_TOKEN: token },
});
child.on('exit', (code, signal) => process.exit(signal ? 1 : code || 0));
child.on('error', (e) => { process.stderr.write(`Не удалось запустить сервер: ${e.message}\n`); process.exit(1); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
