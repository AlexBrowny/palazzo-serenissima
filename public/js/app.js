// Связка интерфейса: состояние, формы, список мебели, сообщения, localStorage.
(function () {
  'use strict';

  const STORAGE_KEY = 'room-planner-v1';
  const MAX_CM = 10000;

  const state = {
    room: { width: 400, length: 300, height: 270 },
    items: [],
    lang: 'ru',
  };
  let selectedId = null;
  let catalog = [];
  let message = null; // () => { kind, text } — пересчитывается при смене языка
  const lastValid = {}; // id -> { x, y, rot }: куда вернуть предмет после неудачного перетаскивания

  const $ = (id) => document.getElementById(id);
  const roomForm = $('roomForm');
  const addForm = $('addForm');
  const catalogSelect = $('catalogSelect');
  const itemList = $('itemList');
  const messageEl = $('message');

  // ---------- Состояние ----------
  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && saved.room && Array.isArray(saved.items)) {
        state.room = saved.room;
        state.items = saved.items;
      }
    } catch (e) { /* хранилище недоступно — начинаем с пустого плана */ }
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* не страшно */ }
  }

  const nameOf = (item) => (item.name && (item.name[state.lang] || item.name.ru)) || item.type;
  const reasonsOf = (item) => Geometry.validate(item, state.room, state.items);
  const findItem = (id) => state.items.find((i) => i.id === id);
  const selected = () => findItem(selectedId);

  function rememberIfValid(item) {
    if (reasonsOf(item).length === 0) lastValid[item.id] = { x: item.x, y: item.y, rot: item.rot };
  }

  // ---------- Сообщения ----------
  function reasonText(r) {
    if (r.type === 'wall') return t('wall_' + r.side, { cm: r.cm });
    if (r.type === 'height') return t('height_over', { cm: r.cm });
    if (r.type === 'overlap') return t('overlap', { name: nameOf(r.with) });
    return '';
  }

  function reasonsText(item, reasons) {
    return `«${nameOf(item)}»: ` + reasons.map(reasonText).join('; ');
  }

  function deficitText(d) {
    if (d.height != null) return t('noPlaceHeight', { cm: d.height });
    if (d.width != null && d.length != null) return t('noPlaceBoth', { w: d.width, l: d.length });
    if (d.width != null) return t('noPlaceW', { w: d.width });
    if (d.length != null) return t('noPlaceL', { l: d.length });
    return t('noPlaceAny');
  }

  function say(fn) {
    message = fn;
    renderMessage();
  }

  function renderMessage() {
    const m = message ? message() : null;
    messageEl.className = 'message' + (m ? ' ' + m.kind : '');
    messageEl.textContent = m ? m.text : '';
  }

  // ---------- Отрисовка панели ----------
  function renderCatalog() {
    const current = catalogSelect.value;
    catalogSelect.innerHTML = '';
    catalog.forEach((c, i) => {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = c.name[state.lang] || c.name.ru;
      catalogSelect.appendChild(opt);
    });
    if (current) catalogSelect.value = current;
  }

  function fillItemDefaults() {
    const c = catalog[Number(catalogSelect.value)];
    if (!c) return;
    addForm.w.value = c.w;
    addForm.l.value = c.l;
    addForm.h.value = c.h;
  }

  function renderRoomForm() {
    roomForm.width.value = state.room.width;
    roomForm.length.value = state.room.length;
    roomForm.height.value = state.room.height;
  }

  function renderList() {
    itemList.innerHTML = '';
    if (state.items.length === 0) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = t('empty');
      itemList.appendChild(li);
    }
    for (const item of state.items) {
      const reasons = reasonsOf(item);
      const li = document.createElement('li');
      li.className = (item.id === selectedId ? 'selected ' : '') + (reasons.length ? 'bad' : '');
      li.title = reasons.map(reasonText).join('\n');
      li.innerHTML = '<span class="dot"></span><span class="name"></span><span class="size"></span>';
      li.querySelector('.name').textContent = nameOf(item);
      li.querySelector('.size').textContent = `${item.w}×${item.l}×${item.h}`;
      li.addEventListener('click', () => select(item.id));
      itemList.appendChild(li);
    }
    const has = !!selected();
    $('rotateBtn').disabled = !has;
    $('findBtn').disabled = !has;
    $('deleteBtn').disabled = !has;
  }

  // Сообщить 3D-просмотру (room3d.js), что план изменился
  function notify3d() {
    if (window.onPlannerChange) window.onPlannerChange();
  }

  function render() {
    renderList();
    planner.draw();
    notify3d();
  }

  // ---------- Действия ----------
  function select(id) {
    selectedId = id;
    const item = selected();
    if (item) {
      const reasons = reasonsOf(item);
      if (reasons.length) say(() => ({ kind: 'error', text: reasonsText(item, reasons) }));
    }
    render();
  }

  function readSize(value) {
    const n = Number(value);
    return Number.isInteger(n) && n >= 1 && n <= MAX_CM ? n : null;
  }

  function applyRoom(e) {
    e.preventDefault();
    const width = readSize(roomForm.width.value);
    const length = readSize(roomForm.length.value);
    const height = readSize(roomForm.height.value);
    if (!width || !length || !height) return say(() => ({ kind: 'error', text: t('badRoom') }));

    state.room = { width, length, height };
    state.items.forEach(rememberIfValid);
    save();
    render();
    say(() => {
      const bad = state.items.filter((i) => reasonsOf(i).length);
      if (bad.length) return { kind: 'error', text: t('someInvalid', { names: bad.map(nameOf).join(', ') }) };
      return { kind: 'ok', text: t('roomApplied', { w: width, l: length, h: height }) };
    });
  }

  function place(item, res) {
    item.x = res.x;
    item.y = res.y;
    item.rot = res.rot;
    rememberIfValid(item);
    say(() => ({ kind: 'ok', text: t('placedOk', { name: nameOf(item), x: item.x, y: item.y }) }));
  }

  function addItem(e) {
    e.preventDefault();
    const c = catalog[Number(catalogSelect.value)];
    const w = readSize(addForm.w.value);
    const l = readSize(addForm.l.value);
    const h = readSize(addForm.h.value);
    if (!c) return;
    if (!w || !l || !h) return say(() => ({ kind: 'error', text: t('badItem') }));

    const item = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      type: c.type,
      name: c.name,
      w, l, h,
      x: 0, y: 0, rot: 0,
    };
    const res = Geometry.findPlace(item, state.room, state.items);
    if (!res.ok) {
      say(() => ({ kind: 'error', text: `${deficitText(res.deficit)}. ${t('notAdded')}` }));
      return;
    }
    state.items.push(item);
    selectedId = item.id;
    place(item, res);
    save();
    render();
  }

  function rotateSelected() {
    const item = selected();
    if (!item) return say(() => ({ kind: 'error', text: t('selectFirst') }));
    Object.assign(item, Geometry.rotate(item));
    const reasons = reasonsOf(item);
    if (reasons.length) say(() => ({ kind: 'error', text: reasonsText(item, reasonsOf(item)) }));
    else {
      rememberIfValid(item);
      say(() => ({ kind: 'ok', text: t('placedOk', { name: nameOf(item), x: item.x, y: item.y }) }));
    }
    save();
    render();
  }

  function findForSelected() {
    const item = selected();
    if (!item) return say(() => ({ kind: 'error', text: t('selectFirst') }));
    const res = Geometry.findPlace(item, state.room, state.items);
    if (res.ok) place(item, res);
    else say(() => ({ kind: 'error', text: `«${nameOf(item)}»: ${deficitText(res.deficit)}` }));
    save();
    render();
  }

  function deleteSelected() {
    const item = selected();
    if (!item) return;
    state.items = state.items.filter((i) => i.id !== item.id);
    delete lastValid[item.id];
    selectedId = null;
    say(() => ({ kind: 'ok', text: t('removed', { name: nameOf(item) }) }));
    save();
    render();
  }

  // ---------- Перетаскивание (вызывается из planner.js) ----------
  function move(id, x, y) {
    const item = findItem(id);
    if (!item || (item.x === x && item.y === y)) return;
    item.x = x;
    item.y = y;
    const reasons = reasonsOf(item);
    if (reasons.length) say(() => ({ kind: 'error', text: reasonsText(item, reasons) }));
    else {
      rememberIfValid(item);
      say(() => ({ kind: 'ok', text: t('placedOk', { name: nameOf(item), x: item.x, y: item.y }) }));
    }
    renderList();
    notify3d();
  }

  function drop(id) {
    const item = findItem(id);
    if (!item) return;
    const reasons = reasonsOf(item);
    const back = lastValid[id];
    if (reasons.length && back) {
      const why = reasonsText(item, reasons);
      Object.assign(item, back);
      say(() => ({ kind: 'error', text: `${why}. ${t('returned')}` }));
    }
    save();
    render();
  }

  // Для 3D-комнаты (room3d.js): копия текущего состояния и вывод сообщения
  window.PlannerState = () => JSON.parse(JSON.stringify(state));
  window.PlannerView = () => ({ ...window.PlannerState(), selectedId });
  window.PlannerSay = (kind, key, params) => say(() => ({ kind, text: t(key, params) }));

  // ---------- Запуск ----------
  load();
  state.lang = window.UILang.get();
  setLang(state.lang);

  // ?w=&l=&h= — размеры комнаты из карточки квартиры (см)
  const q = new URLSearchParams(location.search);
  const qRoom = { width: readSize(q.get('w')), length: readSize(q.get('l')), height: readSize(q.get('h')) };
  if (qRoom.width && qRoom.length && qRoom.height) state.room = qRoom;
  renderRoomForm();

  const planner = createPlanner($('plan'), {
    getView: () => ({
      room: state.room,
      items: state.items,
      selectedId,
      nameOf,
      isBad: (item) => reasonsOf(item).length > 0,
    }),
    select,
    move,
    drop,
  });

  state.items.forEach(rememberIfValid);
  render();

  roomForm.addEventListener('submit', applyRoom);
  addForm.addEventListener('submit', addItem);
  catalogSelect.addEventListener('change', fillItemDefaults);
  $('rotateBtn').addEventListener('click', rotateSelected);
  $('findBtn').addEventListener('click', findForSelected);
  $('deleteBtn').addEventListener('click', deleteSelected);

  document.addEventListener('langchange', (e) => {
    state.lang = e.detail;
    renderCatalog();
    renderMessage();
    save();
    render();
  });
  document.addEventListener('themechange', () => planner.draw());
  if (document.fonts) document.fonts.ready.then(() => planner.draw());

  document.addEventListener('keydown', (e) => {
    if (document.documentElement.classList.contains('in3d')) return; // в 3D свои клавиши
    if (e.target.closest && e.target.closest('input, select, textarea')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return; // Ctrl+R — перезагрузка страницы, не поворот
    if (e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') { e.preventDefault(); rotateSelected(); }
    if (e.key === 'Delete') { e.preventDefault(); deleteSelected(); }
  });

  fetch('/api/catalog')
    .then((r) => r.json())
    .then((data) => {
      catalog = data;
      renderCatalog();
      fillItemDefaults();
    })
    .catch(() => say(() => ({ kind: 'error', text: t('catalogError') })));
})();
