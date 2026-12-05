// Ходьба по комнате: столкновения игрока со стенами и мебелью, точка появления.
// Чистая логика без DOM (как geometry.js). Всё в сантиметрах, плоскость плана: x, y.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./geometry.js'));
  else root.Walk = factory(root.Geometry);
})(typeof self !== 'undefined' ? self : this, function (Geometry) {
  'use strict';

  const PLAYER_RADIUS = 20;

  // Пересекается ли круг (cx, cy, r) с прямоугольником f. Касание не считается.
  function circleHitsRect(cx, cy, r, f) {
    const nx = Math.max(f.x, Math.min(cx, f.x + f.w));
    const ny = Math.max(f.y, Math.min(cy, f.y + f.l));
    const dx = cx - nx;
    const dy = cy - ny;
    return dx * dx + dy * dy < r * r;
  }

  // Границы области ходьбы: room = { width, length } от нуля или { x0, y0, width, length }
  function limits(room, r) {
    const x0 = room.x0 || 0;
    const y0 = room.y0 || 0;
    return { minX: x0 + r, minY: y0 + r, maxX: x0 + room.width - r, maxY: y0 + room.length - r };
  }

  function isFree(x, y, room, rects, r) {
    const b = limits(room, r);
    if (x < b.minX || y < b.minY || x > b.maxX || y > b.maxY) return false;
    return !rects.some((f) => circleHitsRect(x, y, r, f));
  }

  // Сдвинуть игрока на (dx, dy). Сначала по X, потом по Y: так игрок скользит
  // вдоль стены или мебели, а не останавливается целиком.
  function collide(pos, move, room, items, r = PLAYER_RADIUS) {
    const rects = items.map(Geometry.footprint);
    const b = limits(room, r);
    let { x, y } = pos;

    const nx = Math.max(b.minX, Math.min(b.maxX, x + move.dx));
    if (!rects.some((f) => circleHitsRect(nx, y, r, f))) x = nx;

    const ny = Math.max(b.minY, Math.min(b.maxY, y + move.dy));
    if (!rects.some((f) => circleHitsRect(x, ny, r, f))) y = ny;

    return { x, y };
  }

  // Где встать при входе: желаемая точка near (по умолчанию центр комнаты) или ближайшая
  // к ней свободная точка (перебор с шагом 10 см). null — встать негде.
  function spawnPoint(room, items, r = PLAYER_RADIUS, near = null) {
    const rects = items.map(Geometry.footprint);
    const b = limits(room, r);
    const cx = near ? near.x : (room.x0 || 0) + room.width / 2;
    const cy = near ? near.y : (room.y0 || 0) + room.length / 2;
    if (isFree(cx, cy, room, rects, r)) return { x: cx, y: cy };

    let best = null;
    let bestD = Infinity;
    for (let y = b.minY; y <= b.maxY; y += 10) {
      for (let x = b.minX; x <= b.maxX; x += 10) {
        const d = (x - cx) ** 2 + (y - cy) ** 2;
        if (d < bestD && isFree(x, y, room, rects, r)) {
          best = { x, y };
          bestD = d;
        }
      }
    }
    return best;
  }

  return { PLAYER_RADIUS, circleHitsRect, collide, spawnPoint };
});
