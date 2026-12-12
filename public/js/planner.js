// План комнаты сверху на Canvas: масштаб, отрисовка и перетаскивание мышью.
// hooks: getView() -> { room, items, selectedId, nameOf(item), isBad(item) }
//        select(id), move(id, x, y), drop(id)
function createPlanner(canvas, hooks) {
  const ctx = canvas.getContext('2d');
  const PAD = 36;
  let view = { scale: 1, ox: 0, oy: 0, w: 0, h: 0 };
  let drag = null; // { id, dx, dy, fx, fy } — fx, fy дробные, для плавного движения

  // Цвета берутся из темы сайта при каждой отрисовке (тёмная или светлая)
  const FONT = '"Manrope", "Segoe UI", system-ui, sans-serif';
  let COLORS = null;
  function colors() {
    const p = window.UITheme.tokens('--plan-');
    const ui = window.UITheme.tokens('--');
    return {
      floor: p['room-hall'],
      wall: p.wall,
      grid: p.grid,
      label: p.dim,
      item: p['room-living'],
      itemStroke: p['furn-stroke'],
      bad: 'rgba(251, 113, 133, 0.28)',
      badStroke: ui.danger,
      selected: ui.accent,
      text: p.label,
    };
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    view.w = rect.width;
    view.h = rect.height;
    draw();
  }

  function layout(room) {
    const scale = Math.max(0.01, Math.min((view.w - PAD * 2) / room.width, (view.h - PAD * 2) / room.length));
    view.scale = scale;
    view.ox = (view.w - room.width * scale) / 2;
    view.oy = (view.h - room.length * scale) / 2;
  }

  const px = (cm) => cm * view.scale;
  const toCm = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left - view.ox) / view.scale, y: (e.clientY - r.top - view.oy) / view.scale };
  };

  // Предмет с дробной позицией, если его сейчас тащат.
  function drawn(item) {
    return drag && drag.id === item.id ? { ...item, x: drag.fx, y: drag.fy } : item;
  }

  function draw() {
    const v = hooks.getView();
    const { room } = v;
    ctx.clearRect(0, 0, view.w, view.h);
    if (!room) return;
    COLORS = colors();
    layout(room);

    // Пол
    ctx.fillStyle = COLORS.floor;
    ctx.fillRect(view.ox, view.oy, px(room.width), px(room.length));

    // Сетка через 50 см
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 50; x < room.width; x += 50) {
      const X = Math.round(view.ox + px(x)) + 0.5;
      ctx.moveTo(X, view.oy); ctx.lineTo(X, view.oy + px(room.length));
    }
    for (let y = 50; y < room.length; y += 50) {
      const Y = Math.round(view.oy + px(y)) + 0.5;
      ctx.moveTo(view.ox, Y); ctx.lineTo(view.ox + px(room.width), Y);
    }
    ctx.stroke();

    // Мебель: перетаскиваемый предмет рисуем последним, поверх остальных
    const items = v.items.slice().sort((a, b) => (drag && a.id === drag.id) - (drag && b.id === drag.id));
    for (const item of items) drawItem(drawn(item), v);

    // Стены
    ctx.strokeStyle = COLORS.wall;
    ctx.lineWidth = 4;
    ctx.strokeRect(view.ox - 2, view.oy - 2, px(room.width) + 4, px(room.length) + 4);

    // Размеры комнаты
    ctx.fillStyle = COLORS.label;
    ctx.font = `700 11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`${room.width} ${t('cm')}`, view.ox + px(room.width) / 2, view.oy - 8);
    ctx.save();
    ctx.translate(view.ox - 10, view.oy + px(room.length) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(`${room.length} ${t('cm')}`, 0, 0);
    ctx.restore();
  }

  function drawItem(item, v) {
    const f = Geometry.footprint(item);
    const x = view.ox + px(f.x);
    const y = view.oy + px(f.y);
    const w = px(f.w);
    const h = px(f.l);
    const bad = v.isBad(item);
    const selected = item.id === v.selectedId;

    ctx.fillStyle = bad ? COLORS.bad : COLORS.item;
    ctx.fillRect(x, y, w, h);
    ctx.lineWidth = selected ? 3 : 1.5;
    ctx.strokeStyle = bad ? COLORS.badStroke : selected ? COLORS.selected : COLORS.itemStroke;
    ctx.strokeRect(x, y, w, h);

    // Метка «передней» стороны: показывает, как предмет повёрнут
    ctx.fillStyle = bad ? COLORS.badStroke : COLORS.itemStroke;
    if (item.rot === 90) ctx.fillRect(x + w - 4, y + 2, 2, h - 4);
    else if (item.rot === 180) ctx.fillRect(x + 2, y + 2, w - 4, 2);
    else if (item.rot === 270) ctx.fillRect(x + 2, y + 2, 2, h - 4);
    else ctx.fillRect(x + 2, y + h - 4, w - 4, 2);

    // Подпись, если хватает места
    const name = v.nameOf(item);
    const size = `${item.w}×${item.l}`;
    const fs = Math.max(9, Math.min(13, h / 3.2));
    if (w > 30 && h > 18) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.fillStyle = COLORS.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${fs}px ${FONT}`;
      const twoLines = h > fs * 2.6;
      ctx.fillText(name, x + w / 2, y + h / 2 - (twoLines ? fs * 0.6 : 0));
      if (twoLines) {
        ctx.font = `500 ${fs - 1}px ${FONT}`;
        ctx.fillText(size, x + w / 2, y + h / 2 + fs * 0.7);
      }
      ctx.restore();
    }
  }

  function hitTest(p) {
    const items = hooks.getView().items;
    for (let i = items.length - 1; i >= 0; i--) {
      const f = Geometry.footprint(items[i]);
      if (p.x >= f.x && p.x <= f.x + f.w && p.y >= f.y && p.y <= f.y + f.l) return items[i];
    }
    return null;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const p = toCm(e);
    const item = hitTest(p);
    hooks.select(item ? item.id : null);
    if (!item) return;
    drag = { id: item.id, dx: p.x - item.x, dy: p.y - item.y, fx: item.x, fy: item.y };
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
    draw();
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = toCm(e);
    if (!drag) {
      canvas.style.cursor = hitTest(p) ? 'grab' : 'default';
      return;
    }
    drag.fx = p.x - drag.dx;
    drag.fy = p.y - drag.dy;
    hooks.move(drag.id, Math.round(drag.fx), Math.round(drag.fy)); // шаг привязки 1 см
    draw();
  });

  function endDrag(e) {
    if (!drag) return;
    const id = drag.id;
    drag = null;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    canvas.style.cursor = 'grab';
    hooks.drop(id);
    draw();
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  new ResizeObserver(resize).observe(canvas);
  resize();

  return { draw };
}
