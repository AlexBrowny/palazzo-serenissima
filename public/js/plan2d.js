// 2D-схема квартиры на Canvas в стиле хайтек: инженерная сетка, панорамные окна, размерные линии,
// подписи комнат и площадей, двери, мебель. Цвета берутся из темы сайта (UITheme.tokens('--plan-')).
// Анимация прорисовки: opts.progress от 0 до 1 — сканирующая линия проявляет стены,
// затем проёмы, мебель и подписи. PlanAnim.run запускает такую анимацию.
// Классический скрипт: нужны i18n.js (функция t), geometry.js и theme.js.
(function () {
  'use strict';

  const ROOM_TOKEN = {
    salotto: 'room-living', living: 'room-living', kitchenliving: 'room-living', room: 'room-living',
    bedroom: 'room-bed', kitchen: 'room-kitchen', hall: 'room-hall', gallery: 'room-hall', wardrobe: 'room-service',
    bath: 'room-wet', ensuite: 'room-wet', wc: 'room-wet',
  };
  const FONT = '"Manrope", "Segoe UI", system-ui, sans-serif';
  const MODULE = 125; // шаг стоек витража, см (как FACADE_MODULE в building.js)

  // Цвета на случай, если тема ещё не загрузилась (тёмная тема)
  const FALLBACK = {
    bg: '#0a0f16', grid: 'rgba(34,211,238,.06)', wall: '#d9e6f2', 'room-living': '#102331', 'room-bed': '#121b2b',
    'room-wet': '#0d2229', 'room-kitchen': '#171d27', 'room-hall': '#10161f', 'room-service': '#141a23',
    window: '#22d3ee', door: 'rgba(217,230,242,.45)', entrance: '#38bdf8', furn: 'rgba(217,230,242,.07)',
    'furn-stroke': 'rgba(217,230,242,.5)', label: '#e9f0f7', 'label-muted': '#8796aa', dim: '#22d3ee', balcony: 'rgba(34,211,238,.35)',
  };
  function palette() {
    const tk = window.UITheme ? window.UITheme.tokens('--plan-') : {};
    return tk.bg ? tk : FALLBACK;
  }

  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const easeOut = (v) => 1 - Math.pow(1 - clamp01(v), 3);
  // доля этапа: этап идёт от a до b по общему прогрессу p
  const phase = (p, a, b) => easeOut((p - a) / (b - a));

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  // Размерная линия с засечками и подписью посередине
  function dimLine(ctx, x0, y0, x1, y1, text, color) {
    const vertical = x0 === x1;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    for (const [x, y] of [[x0, y0], [x1, y1]]) {
      if (vertical) { ctx.moveTo(x - 5, y); ctx.lineTo(x + 5, y); } else { ctx.moveTo(x, y - 5); ctx.lineTo(x, y + 5); }
    }
    ctx.stroke();
    ctx.save();
    ctx.translate((x0 + x1) / 2, (y0 + y1) / 2);
    if (vertical) ctx.rotate(-Math.PI / 2);
    ctx.font = `700 11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(text).width + 10;
    ctx.fillStyle = palette().bg;
    ctx.fillRect(-tw / 2, -8, tw, 16);
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  // data: { layout, items }; opts: { furniture, labels, mini, rot180, northDown, progress }
  function drawApartmentPlan(canvas, data, opts) {
    const o = Object.assign({ furniture: true, labels: true, mini: false, rot180: false, northDown: false, progress: 1 }, opts);
    const p = clamp01(o.progress);
    const C = palette();
    const L = data.layout;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(1, rect.width);
    const H = Math.max(1, rect.height);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;

    const pad = o.mini ? 6 : 58;
    const scale = Math.max(0.05, Math.min((W - pad * 2) / L.w, (H - pad * 2) / L.d));
    const ox = (W - L.w * scale) / 2;
    const oy = (H - L.d * scale) / 2;
    // rot180 — квартира на плане этажа развёрнута на 180° (северная сторона дома)
    const X = (x) => (o.rot180 ? ox + (L.w - x) * scale : ox + x * scale);
    const Y = (y) => (o.rot180 ? oy + (L.d - y) * scale : oy + y * scale);
    const R = (r) => {
      const x0 = X(r.x);
      const x1 = X(r.x + r.w);
      const y0 = Y(r.y);
      const y1 = Y(r.y + r.l);
      return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
    };

    // ---------- Фон: инженерная сетка и уголки рамки ----------
    ctx.clearRect(0, 0, W, H);
    if (!o.mini) {
      ctx.fillStyle = C.bg;
      ctx.fillRect(0, 0, W, H);
      const step = Math.max(10, 50 * scale); // клетка — 50 см
      ctx.strokeStyle = C.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = ox % step; x < W; x += step) { ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, H); }
      for (let y = oy % step; y < H; y += step) { ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(W, Math.round(y) + 0.5); }
      ctx.stroke();
      ctx.strokeStyle = C.dim;
      ctx.lineWidth = 2;
      const k = 18;
      ctx.beginPath();
      for (const [cx, cy, dx, dy] of [[10, 10, 1, 1], [W - 10, 10, -1, 1], [10, H - 10, 1, -1], [W - 10, H - 10, -1, -1]]) {
        ctx.moveTo(cx, cy + dy * k); ctx.lineTo(cx, cy); ctx.lineTo(cx + dx * k, cy);
      }
      ctx.stroke();
    }

    // ---------- Комнаты (проявляются первыми) ----------
    ctx.globalAlpha = phase(p, 0, 0.45);
    for (const r of L.rooms) {
      const q = R(r);
      ctx.fillStyle = C[ROOM_TOKEN[r.type]] || C['room-hall'];
      ctx.fillRect(q.x, q.y, q.w, q.h);
    }
    ctx.globalAlpha = 1;

    // ---------- Мебель ----------
    const furnA = phase(p, 0.6, 0.9);
    if (o.furniture && data.items && furnA > 0) {
      ctx.globalAlpha = furnA;
      for (const it of data.items) {
        const f = window.Geometry.footprint(it);
        const q = R({ x: f.x, y: f.y, w: f.w, l: f.l });
        roundRect(ctx, q.x + 0.5, q.y + 0.5, q.w - 1, q.h - 1, o.mini ? 1 : 3);
        ctx.fillStyle = C.furn;
        ctx.fill();
        ctx.strokeStyle = C['furn-stroke'];
        ctx.lineWidth = o.mini ? 0.5 : 1;
        ctx.stroke();
        if (it.type === 'bed' && !o.mini) { // подушки
          ctx.fillStyle = C.balcony;
          const horizontal = it.rot === 90 || it.rot === 270;
          if (horizontal) ctx.fillRect(it.rot === 90 ? q.x + 3 : q.x + q.w - 12, q.y + 5, 9, q.h - 10);
          else ctx.fillRect(q.x + 5, it.rot === 0 ? q.y + 3 : q.y + q.h - 12, q.w - 10, 9);
        }
      }
      ctx.globalAlpha = 1;
    }

    // ---------- Стены: проявляются за сканирующей линией ----------
    const sweep = phase(p, 0.08, 0.7);
    const sweepX = ox + L.w * scale * sweep;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, sweepX + 1, H);
    ctx.clip();
    ctx.fillStyle = C.wall;
    for (const w of L.walls) {
      const q = R(w);
      ctx.fillRect(q.x, q.y, q.w, q.h);
    }
    ctx.restore();
    if (sweep > 0 && sweep < 1) {
      const grad = ctx.createLinearGradient(sweepX - 40, 0, sweepX, 0);
      grad.addColorStop(0, 'rgba(34, 211, 238, 0)');
      grad.addColorStop(1, C.dim);
      ctx.fillStyle = grad;
      ctx.globalAlpha = 0.25;
      ctx.fillRect(sweepX - 40, oy - 6, 40, L.d * scale + 12);
      ctx.globalAlpha = 1;
      ctx.fillStyle = C.dim;
      ctx.fillRect(sweepX - 1, oy - 10, 2, L.d * scale + 20);
    }

    // ---------- Окна: панорамное остекление на всю толщину стены ----------
    const openA = phase(p, 0.5, 0.8);
    ctx.globalAlpha = openA;
    for (const win of L.windows) {
      const horizontal = win.axis === 'x';
      const q = horizontal
        ? R({ x: win.c - win.w / 2, y: win.y - win.t / 2, w: win.w, l: win.t })
        : R({ x: win.x - win.t / 2, y: win.c - win.w / 2, w: win.t, l: win.w });
      ctx.fillStyle = C.bg;
      ctx.fillRect(q.x, q.y, q.w, q.h);
      ctx.fillStyle = C.window;
      ctx.globalAlpha = openA * 0.22;
      ctx.fillRect(q.x, q.y, q.w, q.h);
      ctx.globalAlpha = openA;
      ctx.strokeStyle = C.window;
      ctx.lineWidth = o.mini ? 0.8 : 1.4;
      ctx.beginPath();
      for (const k of [0.35, 0.65]) { // два стекла стеклопакета
        if (horizontal) { ctx.moveTo(q.x, q.y + q.h * k); ctx.lineTo(q.x + q.w, q.y + q.h * k); }
        else { ctx.moveTo(q.x + q.w * k, q.y); ctx.lineTo(q.x + q.w * k, q.y + q.h); }
      }
      ctx.stroke();
      if (!o.mini) { // стойки витража: по краям и через каждые 125 см от оси окна
        ctx.fillStyle = C.wall;
        const ticks = [-win.w / 2, win.w / 2];
        for (let k = MODULE; k < win.w / 2 - 10; k += MODULE) ticks.push(k, -k);
        if (win.w > 2 * MODULE - 30 || win.kind === 'polifora') ticks.push(0);
        for (const tk of ticks) {
          const c = win.c + tk;
          const m = horizontal ? R({ x: c - 2.5, y: win.y - win.t / 2, w: 5, l: win.t }) : R({ x: win.x - win.t / 2, y: c - 2.5, w: win.t, l: 5 });
          ctx.fillRect(m.x, m.y, Math.max(1.5, m.w), Math.max(1.5, m.h));
        }
      }
    }

    // ---------- Двери: створка и дуга открывания; арки — пунктир ----------
    const byId = new Map(L.rooms.map((r) => [r.id, r]));
    for (const d of L.doors) {
      const into = byId.get(d.into);
      const horizontal = d.axis === 'x';
      if (d.kind === 'arch') {
        ctx.strokeStyle = C.door;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        if (horizontal) { ctx.moveTo(X(d.x - d.w / 2), Y(d.y)); ctx.lineTo(X(d.x + d.w / 2), Y(d.y)); }
        else { ctx.moveTo(X(d.x), Y(d.y - d.w / 2)); ctx.lineTo(X(d.x), Y(d.y + d.w / 2)); }
        ctx.stroke();
        ctx.setLineDash([]);
        continue;
      }
      if (o.mini && d.kind !== 'entrance') continue;
      const start = d.hinge === 'start';
      // шарнир и направление открывания в системе плана (до отражения по y)
      let hx;
      let hy;
      let swingX = 0;
      let swingY = 0;
      let along = [0, 0];
      if (horizontal) {
        hx = start ? d.x - d.w / 2 : d.x + d.w / 2;
        hy = d.y;
        swingY = into.y + into.l / 2 > d.y ? 1 : -1;
        along = [start ? 1 : -1, 0];
      } else {
        hx = d.x;
        hy = start ? d.y - d.w / 2 : d.y + d.w / 2;
        swingX = into.x + into.w / 2 > d.x ? 1 : -1;
        along = [0, start ? 1 : -1];
      }
      if (d.kind === 'entrance') { swingX = 0; swingY = 1; }
      const sx = o.rot180 ? -1 : 1;
      const sy = o.rot180 ? -1 : 1;
      const px = X(hx);
      const py = Y(hy);
      const r = d.w * scale;
      const entrance = d.kind === 'entrance';
      ctx.strokeStyle = entrance ? C.entrance : C.wall;
      ctx.lineWidth = entrance ? 2.4 : 1.4;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + swingX * sx * r, py + swingY * sy * r);
      ctx.stroke();
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = entrance ? C.entrance : C.door;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      const a0 = Math.atan2(along[1] * sy, along[0] * sx);
      const a1 = Math.atan2(swingY * sy, swingX * sx);
      const ccw = (a1 - a0 + Math.PI * 4) % (Math.PI * 2) > Math.PI;
      ctx.arc(px, py, r, a0, a1, ccw);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.globalAlpha = 1;

    if (o.mini) return;

    // ---------- Подписи комнат ----------
    const labelA = phase(p, 0.72, 1);
    if (o.labels && labelA > 0) {
      ctx.globalAlpha = labelA;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const r of L.rooms) {
        if (r.type === 'gallery' && r.l * scale < 24) continue;
        const q = R(r);
        const fs = Math.max(9, Math.min(13.5, q.w / 9, q.h / 4));
        const showName = q.w > 56 && q.h > 30;
        const area = `${r.area.toFixed(1).replace('.', ',')} ${t('m2')}`;
        ctx.font = `700 ${fs}px ${FONT}`;
        const rows = [];
        if (showName) { // название может быть длинным: переносим по словам
          let cur = '';
          for (const w of t('type_' + r.type).split(' ')) {
            const test = cur ? cur + ' ' + w : w;
            if (ctx.measureText(test).width > q.w - 10 && cur) { rows.push(cur); cur = w; } else cur = test;
          }
          rows.push(cur);
        }
        const lh = fs * 1.25;
        const total = rows.length + 1;
        const y0 = q.y + q.h / 2 - ((total - 1) * lh) / 2;
        ctx.fillStyle = C.label;
        rows.forEach((row, i) => ctx.fillText(row, q.x + q.w / 2, y0 + i * lh));
        ctx.font = `600 ${fs * 0.92}px ${FONT}`;
        ctx.fillStyle = showName ? C.dim : C['label-muted'];
        ctx.fillText(showName ? area : r.area.toFixed(1).replace('.', ','), q.x + q.w / 2, y0 + rows.length * lh);
      }
      ctx.globalAlpha = 1;
    }

    // ---------- Размеры и подписи сторон ----------
    ctx.globalAlpha = phase(p, 0.55, 0.95);
    const right = ox + L.w * scale;
    const bottom = oy + L.d * scale;
    dimLine(ctx, ox, oy - 24, right, oy - 24, `${(L.w / 100).toFixed(2).replace('.', ',')} ${t('m')}`, C.dim);
    dimLine(ctx, ox - 26, oy, ox - 26, bottom, `${(L.d / 100).toFixed(2).replace('.', ',')} ${t('m')}`, C.dim);
    ctx.font = `700 10.5px ${FONT}`;
    ctx.fillStyle = C['label-muted'];
    ctx.textBaseline = 'middle';
    const entranceTop = !o.rot180;
    const upper = (entranceTop ? t('entranceLabel') : t('facadeLabel')).toUpperCase();
    const lower = (entranceTop ? t('facadeLabel') : t('entranceLabel')).toUpperCase();
    ctx.textAlign = 'right';
    ctx.fillText(upper + ' ▲', right, oy - 42);
    ctx.fillText(lower + ' ▼', right, bottom + 22);

    // Указатель севера в углу
    const cx = W - 40;
    const cy = 44;
    const north = o.northDown ? 1 : -1;
    ctx.strokeStyle = C.dim;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, 15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = C.dim;
    ctx.beginPath();
    ctx.moveTo(cx, cy + north * 13);
    ctx.lineTo(cx + 5, cy);
    ctx.lineTo(cx - 5, cy);
    ctx.closePath();
    ctx.fill();
    ctx.font = `800 10px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(t('northShort'), cx, cy - north * 7);
    ctx.globalAlpha = 1;
  }

  // Анимация прорисовки: draw(progress) вызывается каждый кадр. Новая анимация на том же
  // canvas отменяет предыдущую; stop(canvas) — сразу конечный вид не рисует, только отменяет.
  const runs = new WeakMap();
  const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const PlanAnim = {
    run(canvas, draw, ms = 1100, delay = 0) {
      const id = {};
      runs.set(canvas, id);
      if (reduced()) { draw(1); return; }
      draw(0);
      let t0 = null;
      const step = (now) => {
        if (runs.get(canvas) !== id) return;
        if (t0 === null) t0 = now + delay;
        const pr = clamp01((now - t0) / ms);
        draw(pr);
        if (pr < 1) requestAnimationFrame(step);
        else runs.delete(canvas);
      };
      requestAnimationFrame(step);
    },
    stop(canvas) { runs.delete(canvas); },
    running(canvas) { return runs.has(canvas); },
  };

  window.drawApartmentPlan = drawApartmentPlan;
  window.PlanAnim = PlanAnim;
})();
