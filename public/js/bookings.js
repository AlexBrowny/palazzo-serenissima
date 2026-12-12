// Страница «Заявки на показ»: читает /api/bookings и каждые 3 секунды обновляет таблицу без перезагрузки.
(function () {
  'use strict';

  const POLL_MS = 3000;
  const body = document.getElementById('bookingsBody');
  const wrap = document.getElementById('bookingsWrap');
  const empty = document.getElementById('bookingsEmpty');
  const state = document.getElementById('bookingsState');

  const seen = new Set(); // номера заявок, которые уже показаны
  let firstRender = true;
  let lastKey = null; // что нарисовано сейчас: таблица меняется, только если данные изменились
  let lastError = null; // 'offline' | 'forbidden' | null — для подписи состояния
  let timer = 0;

  const pad = (n) => String(n).padStart(2, '0');

  // «2026-12-15T14:00» → «15.12.2026 14:00»: разбор текстом, без часовых поясов (время показа задано по часам офиса)
  function formatViewing(text) {
    const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(text));
    return m ? `${m[3]}.${m[2]}.${m[1]} ${m[4]}:${m[5]}` : String(text);
  }

  // время создания записи (ISO с поясом) — в местном времени браузера
  function formatCreated(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function cell(text, className) {
    const td = document.createElement('td');
    td.textContent = text; // textContent: имя из файла не превращается в разметку
    if (className) td.className = className;
    return td;
  }

  function render(list) {
    const rows = list.map((b) => {
      const tr = document.createElement('tr');
      if (!firstRender && !seen.has(b.booking_id)) tr.className = 'fresh'; // пришла новая заявка
      seen.add(b.booking_id);
      tr.append(
        cell(formatCreated(b.created_at), 'num'),
        cell(b.name),
        cell(b.phone, 'num'),
        cell(b.apartment_number, 'num'),
        cell(formatViewing(b.datetime), 'num'),
      );
      return tr;
    });
    body.replaceChildren(...rows);
    firstRender = false;
    wrap.hidden = list.length === 0;
    empty.hidden = list.length !== 0;
  }

  function showState() {
    if (lastError === 'forbidden') state.textContent = t('bookingsForbidden');
    else if (lastError === 'offline') state.textContent = t('bookingsOffline');
    else state.textContent = '';
    state.hidden = !state.textContent;
    state.classList.toggle('bad', Boolean(lastError));
  }

  async function load() {
    try {
      const res = await fetch('/api/bookings', { cache: 'no-store' });
      if (res.status === 403) {
        lastError = 'forbidden';
        lastKey = null;
        render([]);
        wrap.hidden = true;
        empty.hidden = true; // без доступа «Заявок пока нет» было бы неправдой
      } else if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      } else {
        const data = await res.json();
        lastError = null;
        const key = JSON.stringify(data.bookings);
        if (key !== lastKey) {
          lastKey = key;
          render(data.bookings);
        }
      }
    } catch (e) {
      lastError = 'offline'; // таблица остаётся прежней, пока связь не вернётся
    }
    showState();
  }

  // Следующий запрос — после ответа на предыдущий, чтобы они не накладывались; скрытая вкладка не опрашивает
  async function tick() {
    if (!document.hidden) await load();
    timer = setTimeout(tick, POLL_MS);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    clearTimeout(timer);
    tick();
  });
  document.addEventListener('langchange', showState);

  tick();
})();
