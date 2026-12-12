// Главная (/): цифры дома, карточки квартир, раздел «Пространства» с ходом в 3D-тур и форма записи на показ.
// Данные — /api/building (квартиры с ценой и статусом). Если запрос не прошёл, страница остаётся с фото и подписями,
// без чисел. Три.js не нужен: тур подгружается только по клику.

const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const money = (n) => n.toLocaleString('ru-RU');
const area1 = (v) => v.toFixed(1).replace('.', ',');

let building = null;
let lastMsg = null; // { kind, key, params }: сообщение под формой, чтобы перевести его при смене языка

// ---------- Шапка: прозрачная только на самом верху поверх фото, при прокрутке — сплошная ----------
const bar = $('topbar');
function syncHeader() {
  bar.classList.toggle('solid', window.scrollY > 24);
}
window.addEventListener('scroll', syncHeader, { passive: true });
window.addEventListener('resize', syncHeader);
syncHeader();

// ---------- Параллакс первого экрана: фото уходит медленнее страницы, текст бледнеет ----------
const hero = $('hero');
const heroMedia = $('heroMedia');
const heroInner = hero.querySelector('.heroInner');
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
let parallaxQueued = false;
function parallax() {
  parallaxQueued = false;
  const h = hero.offsetHeight;
  const y = window.scrollY;
  if (y > h) return; // первый экран ушёл
  heroMedia.style.transform = `translate3d(0, ${Math.min(y * 0.25, h * 0.1).toFixed(1)}px, 0)`;
  heroInner.style.opacity = String(Math.max(0, 1 - y / (h * 0.7)).toFixed(3));
}
if (!calm.matches) {
  window.addEventListener('scroll', () => {
    if (parallaxQueued) return;
    parallaxQueued = true;
    requestAnimationFrame(parallax);
  }, { passive: true });
}

// ---------- Данные дома ----------
const flatsOf = (rooms) => building.flats.filter((f) => f.rooms === rooms);

let heroCounted = false; // цифры набегают один раз, при смене языка — сразу
function renderHero() {
  const lang = window.UILang.get();
  $('heroLead').textContent = building.tagline[lang] || building.tagline.ru;
  const areas = building.flats.map((f) => f.area.total);
  const facts = [
    [building.floorsCount, t('statFloors')],
    [building.flats.length, t('statFlats')],
    [`${Math.round(Math.min(...areas))}–${Math.round(Math.max(...areas))} ${t('m2')}`, t('statArea')],
    [`${(building.ceiling / 100).toFixed(2).replace('.', ',')} ${t('m')}`, t('statCeiling')],
  ];
  $('heroFacts').innerHTML = facts.map(() => '<div><dt></dt><dd></dd></div>').join('');
  $('heroFacts').querySelectorAll('div').forEach((div, i) => {
    const value = String(facts[i][0]);
    if (heroCounted || !window.Motion) div.querySelector('dt').textContent = value;
    else window.Motion.countUp(div.querySelector('dt'), value, { delay: 900 + i * 120 });
    div.querySelector('dd').textContent = facts[i][1];
  });
  if (!heroCounted) setTimeout(() => $('heroFacts').classList.add('done'), 3200);
  heroCounted = true;
}

function renderCards() {
  document.querySelectorAll('.flatCard').forEach((card) => {
    const flats = flatsOf(Number(card.dataset.rooms));
    if (!flats.length) return;
    const areas = flats.map((f) => f.area.total);
    card.querySelector('.meta').textContent =
      `${t('flatArea', { from: Math.round(Math.min(...areas)), to: Math.round(Math.max(...areas)) })} · ${t('flatCount', { n: flats.length })}`;
    const prices = flats.filter((f) => f.sale && f.sale.status === 'for_sale').map((f) => f.sale.price);
    card.querySelector('.price').textContent = prices.length ? t('flatFrom', { price: money(Math.min(...prices)) }) : t('flatNoPrice');
  });
}

function renderAbout() {
  const areas = building.flats.map((f) => f.area.total);
  $('aboutP1').textContent = t('aboutP1', {
    floors: building.floorsCount,
    flats: building.flats.length,
    min: Math.round(Math.min(...areas)),
    max: Math.round(Math.max(...areas)),
  });
}

// Список квартир в продаже для формы; выбранная квартира сохраняется при смене языка
function renderFlatSelect() {
  const select = $('visitFlat');
  const current = select.value;
  const free = building.flats
    .filter((f) => f.sale && f.sale.status === 'for_sale')
    .sort((a, b) => a.number - b.number);
  select.replaceChildren();
  const first = new Option(free.length ? t('visitFlatPick') : t('visitFlatNone'), '');
  select.add(first);
  for (const f of free) {
    select.add(new Option(
      `${f.number} · ${t('rooms' + f.rooms)} · ${area1(f.area.total)} ${t('m2')} · ${money(f.sale.price)} ${t('currency')}`,
      String(f.number),
    ));
  }
  if (current) select.value = current;
}

function renderAll() {
  if (!building) return;
  renderHero();
  renderCards();
  renderAbout();
  renderFlatSelect();
  showMsg(lastMsg);
}

// ---------- Форма записи ----------
function fillDateAndTimes() {
  const date = $('visitDate');
  const today = new Date();
  const last = new Date(today.getTime() + 90 * 24 * 3600 * 1000);
  const tomorrow = new Date(today.getTime() + 24 * 3600 * 1000);
  date.min = isoDate(today);
  date.max = isoDate(last);
  date.value = isoDate(tomorrow);
  const time = $('visitTime');
  for (let h = 9; h < 19; h++) {
    for (const m of [0, 30]) time.add(new Option(`${pad(h)}:${pad(m)}`, `${pad(h)}:${pad(m)}`));
  }
  time.value = '12:00';
}

function showMsg(msg) {
  lastMsg = msg;
  const el = $('visitMsg');
  el.className = `visitMsg${msg ? ' ' + msg.kind : ''}`;
  el.textContent = msg ? t(msg.key, msg.params) : '';
}

// Текст ошибки по коду ответа сервера; неизвестный код — общий
function errorKey(code) {
  const key = `bookErr_${code}`;
  return t(key) === key ? 'bookErr_bad_request' : key;
}

$('visitForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const data = new FormData(form);
  const flat = Number(data.get('apartment_number'));
  const body = {
    name: String(data.get('name') || ''),
    phone: String(data.get('phone') || ''),
    apartment_number: flat || null,
    datetime: `${data.get('date')}T${data.get('time')}`,
  };
  const button = $('visitSubmit');
  button.disabled = true;
  showMsg({ kind: '', key: 'visitSending' });
  try {
    const res = await fetch('/api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const answer = await res.json();
    if (res.ok) {
      const [d, time] = answer.datetime.split('T');
      const [y, mo, day] = d.split('-');
      showMsg({ kind: 'ok', key: 'visitDone', params: { id: answer.booking_id, n: answer.apartment_number, when: `${day}.${mo}.${y} ${time}` } });
      form.elements.name.value = '';
      form.elements.phone.value = '';
    } else {
      showMsg({ kind: 'error', key: errorKey(answer.error), params: { before: answer.before, after: answer.after } });
    }
  } catch (err) {
    showMsg({ kind: 'error', key: 'bookErr_network' });
  } finally {
    button.disabled = false;
  }
});

// ---------- Тур по дому с карточек и кнопок ----------
function startTourAt(level) {
  import('./tour.js')
    .then((m) => m.startTour({ level }))
    .catch((err) => {
      console.error('Тур не открылся:', err);
      if (window.pageToast) window.pageToast(t('tourError'));
    });
}
document.querySelectorAll('[data-tour]').forEach((el) => el.addEventListener('click', () => startTourAt(Number(el.dataset.tour))));
$('aboutTour').addEventListener('click', () => startTourAt(1));

// ---------- Запуск ----------
fillDateAndTimes();
document.addEventListener('langchange', renderAll);
fetch('/api/building')
  .then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  })
  .then((data) => {
    building = data;
    renderAll();
  })
  .catch((err) => {
    console.error('Данные дома не загрузились:', err); // страница остаётся с фото; форма без списка квартир
    $('visitFlat').add(new Option(t('visitFlatNone'), ''));
  });
