// Страница этажа: коридор, лифты и квартиры; у каждой квартиры своя мини-схема, клик открывает её.
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  // ?f= — целый номер этажа; мусор или пусто — 2-й этаж; несуществующий номер обработает main()
  const rawFloor = params.get('f');
  const floorNo = rawFloor && /^\d{1,3}$/.test(rawFloor) ? Number(rawFloor) : 2;
  const fmt = (v) => v.toFixed(1).replace('.', ',');

  let building = null;
  let data = null; // { floor, flats: [{ flat, layout }] }
  let filter = 0;
  const canvases = []; // { canvas, entry }

  function renderPicker() {
    const box = $('floorPicker');
    box.innerHTML = '';
    for (let n = building.floorsCount; n >= 1; n--) {
      const a = document.createElement('a');
      a.href = `/floor.html?f=${n}`;
      a.textContent = n;
      a.className = n === floorNo ? 'active' : '';
      a.title = n === 1 ? t('lobbyTitle') : t('floorN', { n });
      box.appendChild(a);
    }
  }

  function renderHeader() {
    $('floorTitle').textContent = floorNo === 1 ? t('lobbyTitle') : t('floorN', { n: floorNo });
    const counts = { 1: 0, 2: 0, 3: 0 };
    data.flats.forEach(({ flat }) => { counts[flat.rooms]++; });
    $('floorSub').textContent = data.flats.length
      ? `${t('flatsCount', { n: data.flats.length })} · ` +
        [1, 2, 3].map((r) => `${r}${t('roomsShort')}: ${counts[r]}`).join(' · ')
      : '';
    document.querySelectorAll('[data-rooms]').forEach((b) => b.classList.toggle('active', Number(b.dataset.rooms) === filter));
    $('filter').hidden = !data.flats.length;
  }

  function buildPlan() {
    const plan = $('floorPlan');
    plan.innerHTML = '';
    canvases.length = 0;
    const P = building.plate;
    const pct = (v, total) => `${(v / total) * 100}%`;
    const box = (cls, x, y, w, h) => {
      const el = document.createElement('div');
      el.className = cls;
      el.style.cssText = `left:${pct(x, P.width)};top:${pct(y, P.depth)};width:${pct(w, P.width)};height:${pct(h, P.depth)}`;
      plan.appendChild(el);
      return el;
    };

    const corridor = box('fpCorridor', 0, P.flatDepth, P.width, P.corridor);
    corridor.innerHTML = `<span>${t('corridorLabel')}</span>`;
    const core = box('fpCore', P.coreX, P.flatDepth + P.corridor, P.coreWidth, P.flatDepth);
    core.innerHTML = `<div class="lift">${t('lifts')}</div><div class="stairs">${t('stairs')}</div>`;

    for (const entry of data.flats) {
      const f = entry.flat;
      const y = f.side === 'N' ? 0 : P.flatDepth + P.corridor;
      const link = document.createElement('a');
      link.className = 'fpFlat';
      link.href = `/apartment.html?id=${f.id}`;
      link.dataset.rooms = f.rooms;
      link.style.cssText = `left:${pct(f.x, P.width)};top:${pct(y, P.depth)};width:${pct(f.w, P.width)};height:${pct(f.d, P.depth)}`;
      link.innerHTML = '<canvas></canvas><span class="fpLabel"><b></b><i></i></span>';
      const miniPlan = link.querySelector('canvas');
      miniPlan.setAttribute('role', 'img');
      miniPlan.setAttribute('aria-label', t('ariaFlatPlan', { n: f.number }));
      link.querySelector('b').textContent = f.number;
      link.querySelector('i').textContent = `${f.rooms}${t('roomsShort')} · ${fmt(f.area.total)} ${t('m2')}`;
      link.title = `${t('aptTitle', { n: f.number })} · ${f.corner ? t('cornerFlat') : t('rowFlat')}`;
      if (f.sale) {
        const price = `${f.sale.price.toLocaleString('ru-RU')} ${t('currency')}`;
        link.title += f.sale.status === 'sold' ? ` · ${t('statusSold')}` : ` · ${price}`;
        link.classList.toggle('sold', f.sale.status === 'sold');
        if (f.sale.status === 'sold') link.querySelector('i').textContent += ` · ${t('statusSold')}`;
      }
      link.style.setProperty('--i', canvases.length);
      plan.appendChild(link);
      canvases.push({ canvas: link.querySelector('canvas'), entry, link });
    }
    applyFilter();
  }

  // animate — при первом показе схемы квартир прорисовываются по очереди
  function draw(animate) {
    canvases.forEach(({ canvas, entry }, i) => {
      const paint = (progress) => window.drawApartmentPlan(canvas, { layout: entry.layout, items: [] }, {
        mini: true, furniture: false, labels: false, rot180: entry.flat.rot180, progress,
      });
      if (animate === true) window.PlanAnim.run(canvas, paint, 750, 150 + i * 45);
      else if (!window.PlanAnim.running(canvas)) paint(1);
    });
  }

  function applyFilter() {
    for (const { link, entry } of canvases) link.classList.toggle('dim', filter && entry.flat.rooms !== filter);
  }

  function render() {
    if (!data) return;
    renderHeader();
    renderPicker();
    document.title = (floorNo === 1 ? t('lobbyTitle') : t('floorN', { n: floorNo })) + ' — ' + building.name[window.UILang.get()];
    if (floorNo === 1) {
      $('lobby').hidden = false;
      $('floorPlan').hidden = true;
      return;
    }
    $('lobby').hidden = true;
    $('floorPlan').hidden = false;
    buildPlan();
    draw($('floorPlan').classList.contains('reveal'));
  }

  async function main() {
    try {
      [building, data] = await Promise.all([
        fetch('/api/building').then((r) => r.json()),
        fetch('/api/floors/' + floorNo).then((r) => {
          if (!r.ok) throw new Error('no floor');
          return r.json();
        }),
      ]);
    } catch (e) {
      $('floorTitle').textContent = t('floorNotFound');
      $('startTour').disabled = true;
      return;
    }
    $('floorPlan').classList.add('reveal'); // квартиры появляются по очереди только при первом показе
    render();
    setTimeout(() => $('floorPlan').classList.remove('reveal'), 2000);
    new ResizeObserver(() => draw(false)).observe($('floorPlan'));
    document.addEventListener('themechange', () => draw(false));
  }

  document.querySelectorAll('[data-rooms]').forEach((b) =>
    b.addEventListener('click', () => {
      filter = Number(b.dataset.rooms);
      renderHeader();
      applyFilter();
    })
  );
  $('startTour').addEventListener('click', () => {
    if (!data) return; // этаж не загрузился
    import('./tour.js').then((m) => m.startTour({ level: floorNo }));
  });
  document.addEventListener('langchange', render);
  document.addEventListener('keydown', (e) => {
    if (!building) return;
    if (document.documentElement.classList.contains('in3d')) return; // в туре стрелки свои
    if (e.key === 'ArrowUp' && floorNo < building.floorsCount) location.href = `/floor.html?f=${floorNo + 1}`;
    if (e.key === 'ArrowDown' && floorNo > 1) location.href = `/floor.html?f=${floorNo - 1}`;
  });
  main();
})();
