// Чистая геометрия планировщика: без DOM, работает в браузере и в Node.
// Все размеры в сантиметрах. Предмет: { id, name, w, l, h, x, y, rot }, rot = 0 | 90 | 180 | 270.
// rot — куда смотрит перед предмета: 0 — вниз по плану, 90 — вправо, 180 — вверх, 270 — влево.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Geometry = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Прямоугольник, который предмет занимает на плане, с учётом поворота.
  function footprint(item) {
    const turned = item.rot === 90 || item.rot === 270;
    return {
      x: item.x,
      y: item.y,
      w: turned ? item.l : item.w,
      l: turned ? item.w : item.l,
    };
  }

  // Пересекаются ли два прямоугольника. Касание краями не считается пересечением.
  function intersects(a, b) {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.l && b.y < a.y + a.l;
  }

  // Причины, по которым предмет стоит неправильно. Пустой список — всё хорошо.
  function validate(item, room, others) {
    const reasons = [];
    const f = footprint(item);

    if (f.x < 0) reasons.push({ type: 'wall', side: 'left', cm: -f.x });
    if (f.y < 0) reasons.push({ type: 'wall', side: 'top', cm: -f.y });
    if (f.x + f.w > room.width) reasons.push({ type: 'wall', side: 'right', cm: f.x + f.w - room.width });
    if (f.y + f.l > room.length) reasons.push({ type: 'wall', side: 'bottom', cm: f.y + f.l - room.length });
    if (item.h > room.height) reasons.push({ type: 'height', cm: item.h - room.height });

    for (const other of others || []) {
      if (other.id === item.id) continue;
      if (intersects(f, footprint(other))) reasons.push({ type: 'overlap', with: other });
    }
    return reasons;
  }

  // Поворот на 90° по часовой стрелке вокруг центра: 0 → 90 → 180 → 270 → 0.
  // Координаты округляются до 1 см.
  function rotate(item) {
    const f = footprint(item);
    const cx = f.x + f.w / 2;
    const cy = f.y + f.l / 2;
    const rot = ((item.rot || 0) + 90) % 360;
    const nf = footprint({ ...item, rot });
    return { ...item, rot, x: Math.round(cx - nf.w / 2), y: Math.round(cy - nf.l / 2) };
  }

  // Первая свободная позиция для предмета или null.
  // Кандидаты — стены и края других предметов: любую свободную позицию можно
  // сдвинуть влево-вверх до одного из таких краёв, поэтому перебор точный.
  function searchPosition(item, room, others) {
    if (item.h > room.height) return null;
    const rest = (others || []).filter((o) => o.id !== item.id).map(footprint);
    // Сначала текущий поворот, потом соседний: двух хватает, у 180 и 270 те же габариты
    const current = item.rot || 0;
    const rotations = [current, (current + 90) % 360];

    for (const rot of rotations) {
      const f = footprint({ ...item, rot });
      const maxX = room.width - f.w;
      const maxY = room.length - f.l;
      if (maxX < 0 || maxY < 0) continue;

      const xs = new Set([0, maxX]);
      const ys = new Set([0, maxY]);
      for (const o of rest) {
        xs.add(o.x + o.w); xs.add(o.x - f.w);
        ys.add(o.y + o.l); ys.add(o.y - f.l);
      }
      const sortedX = [...xs].filter((v) => v >= 0 && v <= maxX).sort((a, b) => a - b);
      const sortedY = [...ys].filter((v) => v >= 0 && v <= maxY).sort((a, b) => a - b);

      for (const y of sortedY) {
        for (const x of sortedX) {
          const box = { x, y, w: f.w, l: f.l };
          if (!rest.some((o) => intersects(box, o))) return { x, y, rot };
        }
      }
    }
    return null;
  }

  // Минимальное уменьшение размера key ('w' или 'l'), при котором предмет помещается.
  // null — не помещается даже при размере 1 см.
  function minShrink(item, room, others, key) {
    const size = item[key];
    if (size <= 1 || !searchPosition({ ...item, [key]: 1 }, room, others)) return null;
    let lo = 1;
    let hi = size - 1; // ответ лежит в [1, size - 1]
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (searchPosition({ ...item, [key]: size - mid }, room, others)) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  }

  // Найти место для предмета.
  // { ok: true, x, y, rot } или { ok: false, deficit: { height } | { width, length } }.
  function findPlace(item, room, others) {
    const pos = searchPosition(item, room, others);
    if (pos) return { ok: true, ...pos };

    if (item.h > room.height) return { ok: false, deficit: { height: item.h - room.height } };
    return {
      ok: false,
      deficit: {
        width: minShrink(item, room, others, 'w'),
        length: minShrink(item, room, others, 'l'),
      },
    };
  }

  return { footprint, intersects, validate, rotate, findPlace };
});
