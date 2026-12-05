// 2D-схема квартиры на Canvas в венецианском стиле: пергамент, золотая рамка,
// полы с терраццо, подписи комнат и площадей, двери, окна, мебель.
// Классический скрипт: нужен i18n.js (функция t) и Layout (LIVING_TYPES не требуется).
(function () {
  'use strict';

  const FILL = {
    salotto: '#f1d2c6', living: '#f5e2b9', kitchenliving: '#f5e2b9', room: '#d9e7dc', bedroom: '#d6e6dd',
    kitchen: '#efe6d2', hall: '#ece3d1', gallery: '#f2ead9', wardrobe: '#e8dfcd',
    bath: '#d9e8ee', ensuite: '#d9e8ee', wc: '#d9e8ee',
  };
  const INK = '#3b2f27';
  const GOLD = '#b4863a';
  const PAPER = '#f7f0e1';

  function hashStr(s) {
    let h = 7;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h;
  }

  // Мелкие крапинки терраццо в комнате (детерминированно по номеру комнаты)
  function speckle(ctx, x, y, w, h, seed, dark) {
    let a = hashStr(seed) || 1;
    const rnd = () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296);
    const n = Math.min(260, Math.round((w * h) / 90));
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = dark ? 'rgba(90, 60, 40, 0.10)' : 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(x + rnd() * w, y + rnd() * h, 1.5 + rnd() * 2, 1.5 + rnd() * 2);
    }
    ctx.restore();
  }

  // data: { layout, items }; opts: { furniture, labels, mini, flipY }
  function drawApartmentPlan(canvas, data, opts) {
    const o = Object.assign({ furniture: true, labels: true, mini: false, rot180: false }, opts);
    const L = data.layout;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(1, rect.width);
    const H = Math.max(1, rect.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pad = o.mini ? 6 : 46;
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

    // Пергамент и рамка
    ctx.clearRect(0, 0, W, H);
    if (!o.mini) {
      ctx.fillStyle = PAPER;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 3;
      ctx.strokeRect(6, 6, W - 12, H - 12);
      ctx.lineWidth = 1;
      ctx.strokeRect(11, 11, W - 22, H - 22);
    }

    // Комнаты
    for (const r of L.rooms) {
      const q = R(r);
      ctx.fillStyle = FILL[r.type] || '#eee';
      ctx.fillRect(q.x, q.y, q.w, q.h);
      if (!o.mini) speckle(ctx, q.x, q.y, q.w, q.h, L.id + r.id, r.type === 'bath' || r.type === 'ensuite' || r.type === 'wc');
    }

    // Мебель
    if (o.furniture && data.items) {
      for (const it of data.items) {
        const f = window.Geometry.footprint(it);
        const q = R({ x: f.x, y: f.y, w: f.w, l: f.l });
        ctx.fillStyle = 'rgba(255, 252, 244, 0.92)';
        ctx.fillRect(q.x, q.y, q.w, q.h);
        ctx.strokeStyle = 'rgba(120, 88, 52, 0.85)';
        ctx.lineWidth = o.mini ? 0.5 : 1;
        ctx.strokeRect(q.x + 0.5, q.y + 0.5, q.w - 1, q.h - 1);
        if (it.type === 'bed' && !o.mini) { // подушки
          ctx.fillStyle = 'rgba(190, 160, 120, 0.55)';
          const horizontal = it.rot === 90 || it.rot === 270;
          if (horizontal) ctx.fillRect(it.rot === 90 ? q.x + 2 : q.x + q.w - 12, q.y + 4, 10, q.h - 8);
          else ctx.fillRect(q.x + 4, it.rot === 0 ? q.y + 2 : q.y + q.h - 12, q.w - 8, 10);
        }
      }
    }

    // Стены
    ctx.fillStyle = INK;
    for (const w of L.walls) {
      const q = R(w);
      ctx.fillRect(q.x, q.y, q.w, q.h);
    }

    // Окна: белая вставка в стене и три линии остекления
    for (const win of L.windows) {
      const horizontal = win.axis === 'x';
      const q = horizontal
        ? R({ x: win.c - win.w / 2, y: win.y - win.t / 2, w: win.w, l: win.t })
        : R({ x: win.x - win.t / 2, y: win.c - win.w / 2, w: win.t, l: win.w });
      ctx.fillStyle = '#fbfaf5';
      ctx.fillRect(q.x, q.y, q.w, q.h);
      ctx.strokeStyle = '#4a7ca6';
      ctx.lineWidth = o.mini ? 0.7 : 1.2;
      ctx.beginPath();
      for (const k of [0.25, 0.5, 0.75]) {
        if (horizontal) { ctx.moveTo(q.x, q.y + q.h * k); ctx.lineTo(q.x + q.w, q.y + q.h * k); }
        else { ctx.moveTo(q.x + q.w * k, q.y); ctx.lineTo(q.x + q.w * k, q.y + q.h); }
      }
      ctx.stroke();
      if (win.kind === 'polifora') { // стойки между окнами
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (const k of [1 / 3, 2 / 3]) {
          if (horizontal) { ctx.moveTo(q.x + q.w * k, q.y); ctx.lineTo(q.x + q.w * k, q.y + q.h); }
          else { ctx.moveTo(q.x, q.y + q.h * k); ctx.lineTo(q.x + q.w, q.y + q.h * k); }
        }
        ctx.stroke();
      }
    }

    // Двери: створка и дуга открывания; арки — пунктир
    const byId = new Map(L.rooms.map((r) => [r.id, r]));
    for (const d of L.doors) {
      const into = byId.get(d.into);
      const horizontal = d.axis === 'x';
      if (d.kind === 'arch') {
        ctx.strokeStyle = GOLD;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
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
      const endX = px + swingX * sx * r;
      const endY = py + swingY * sy * r;
      ctx.strokeStyle = d.kind === 'entrance' ? '#6b4a32' : INK;
      ctx.lineWidth = d.kind === 'entrance' ? 2.5 : 1.4;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = 'rgba(59, 47, 39, 0.55)';
      ctx.beginPath();
      const a0 = Math.atan2(along[1] * sy, along[0] * sx);
      const a1 = Math.atan2(swingY * sy, swingX * sx);
      const ccw = (a1 - a0 + Math.PI * 4) % (Math.PI * 2) > Math.PI;
      ctx.arc(px, py, r, a0, a1, ccw);
      ctx.stroke();
    }

    if (o.mini) return;

    // Подписи комнат
    if (o.labels) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const r of L.rooms) {
        if (r.type === 'gallery' && r.l * scale < 24) continue;
        const q = R(r);
        const fs = Math.max(9, Math.min(14, q.w / 9, q.h / 4));
        const showName = q.w > 56 && q.h > 30;
        const lines = showName ? [t('type_' + r.type), `${r.area.toFixed(1).replace('.', ',')} ${t('m2')}`] : [r.area.toFixed(1).replace('.', ',')];
        ctx.fillStyle = INK;
        ctx.font = `600 ${fs}px Georgia, "Palatino Linotype", serif`;
        // название может быть длинным: переносим по словам
        const words = lines[0].split(' ');
        const rows = [];
        let cur = '';
        for (const w of words) {
          const test = cur ? cur + ' ' + w : w;
          if (ctx.measureText(test).width > q.w - 8 && cur) { rows.push(cur); cur = w; } else cur = test;
        }
        rows.push(cur);
        if (showName) rows.push(lines[1]);
        else rows.splice(0, rows.length, lines[0]);
        const lh = fs * 1.2;
        const y0 = q.y + q.h / 2 - ((rows.length - 1) * lh) / 2;
        rows.forEach((row, i) => {
          ctx.font = `${i === rows.length - 1 && showName ? '' : '600 '}${fs}px Georgia, "Palatino Linotype", serif`;
          ctx.fillText(row, q.x + q.w / 2, y0 + i * lh);
        });
      }
    }

    // Размеры по краям
    ctx.fillStyle = GOLD;
    ctx.font = '12px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`${(L.w / 100).toFixed(2).replace('.', ',')} ${t('m')}`, ox + (L.w * scale) / 2, oy - 22);
    ctx.save();
    ctx.translate(ox - 24, oy + (L.d * scale) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(`${(L.d / 100).toFixed(2).replace('.', ',')} ${t('m')}`, 0, 0);
    ctx.restore();

    // Подписи сторон: вход и фасад
    ctx.fillStyle = INK;
    ctx.font = 'italic 12px Georgia, serif';
    ctx.textBaseline = 'middle';
    const entranceY = o.rot180 ? oy + L.d * scale + 22 : oy - 8;
    const facadeY = o.rot180 ? oy - 8 : oy + L.d * scale + 22;
    ctx.textAlign = 'left';
    ctx.fillText('▲ ' + t('entranceLabel'), ox, entranceY + (o.rot180 ? 0 : -10));
    ctx.textAlign = 'right';
    ctx.fillText(t('facadeLabel') + ' ▼', ox + L.w * scale, facadeY);

    // Роза ветров: маленький компас в углу
    const cx = W - 34;
    const cy = 38;
    ctx.strokeStyle = GOLD;
    ctx.fillStyle = GOLD;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - 18); ctx.lineTo(cx + 4, cy); ctx.lineTo(cx, cy + 18); ctx.lineTo(cx - 4, cy);
    ctx.closePath();
    ctx.fill();
  }

  window.drawApartmentPlan = drawApartmentPlan;
})();
