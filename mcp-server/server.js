// MCP-сервер NEWAPART: HTTP, порт 3001, доступ по токену MCP_TOKEN из .env (без токена — 401).
// Запуск: npm start (из папки mcp-server) или node mcp-server/server.js из корня проекта.
const fs = require('fs');
const http = require('http');
const path = require('path');
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { isAuthorized } = require('./auth.js');
const { loadCatalog, createBookingStore } = require('./data.js');
const { registerTools } = require('./tools.js');

const DEFAULT_PORT = 3001;
const HOST = '127.0.0.1'; // только этот компьютер: токен по обычному HTTP не должен уходить в сеть
const MAX_BODY_BYTES = 1024 * 1024;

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

const sendJson = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(body));
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('body too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// Собирает HTTP-сервер (без listen): токен, каталог квартир и хранилище записей передаются снаружи
function createApp({ token, catalog, bookings, now }) {
  return http.createServer(async (req, res) => {
    // 1. Токен проверяется раньше всего: до маршрутов и до чтения тела. Все отказы одинаковы.
    if (!isAuthorized(req.headers.authorization, token)) {
      return sendJson(res, 401, { error: 'unauthorized' }, { 'WWW-Authenticate': 'Bearer' });
    }
    const pathname = (req.url || '').split('?')[0];
    if (pathname !== '/mcp') return sendJson(res, 404, { error: 'not found' });
    // Сервер без сеансов: каждый запрос самостоятельный, поэтому только POST
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' }, { Allow: 'POST' });

    try {
      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch (e) {
        if (e.status === 413) return sendJson(res, 413, { error: 'body too large' });
        return sendJson(res, 400, { jsonrpc: '2.0', error: { code: -32700, message: 'Parse error' }, id: null });
      }
      const server = new McpServer({ name: 'NEWAPART', version: '0.1.0' });
      registerTools(server, { catalog, bookings, now });
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on('close', () => {
        transport.close();
        server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (e) {
      process.stderr.write(`Ошибка запроса: ${e.message}\n`);
      if (!res.headersSent) sendJson(res, 500, { jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null });
    }
  });
}

function main() {
  const fromFile = readEnvFile(path.resolve(__dirname, '..', '.env')).MCP_TOKEN;
  const token = (fromFile || process.env.MCP_TOKEN || '').trim();
  if (!token) {
    process.stderr.write('MCP_TOKEN не задан: впишите строку MCP_TOKEN=... в файл .env в корне проекта (образец — .env.example).\n');
    process.exit(1);
  }
  let catalog;
  try {
    catalog = loadCatalog();
  } catch (e) {
    process.stderr.write(`Не удалось загрузить данные: ${e.message}\n`);
    process.exit(1);
  }
  const port = Number(process.env.MCP_PORT) || DEFAULT_PORT;
  const app = createApp({ token, catalog, bookings: createBookingStore() });
  app.listen(port, HOST, () => {
    process.stdout.write(`NEWAPART MCP: http://${HOST}:${port}/mcp (квартир в каталоге: ${catalog.length})\n`);
  });
}

if (require.main === module) main();

module.exports = { createApp, readEnvFile, HOST, DEFAULT_PORT };
