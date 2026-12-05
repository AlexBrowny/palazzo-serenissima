// Расстановка мебели в квартире. Без DOM, работает в браузере и в Node.
// Каждая комната обставляется в своей системе координат (0, 0 — левый верхний угол внутренней
// области); проверки — те же Geometry.validate, что и в планировщике: предмет не выходит за стены
// и не пересекает другие. Перед дверями остаются свободные зоны, чтобы проходы не перекрывались.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./geometry.js'), require('./rng.js'));
  else root.Furnish = factory(root.Geometry, root.RNG);
})(typeof self !== 'undefined' ? self : this, function (Geometry, RNG) {
  'use strict';

  const DOOR_ZONE = 90; // свободная глубина перед дверью
  const ARCH_ZONE = 50;
  const WINDOW_ZONE = 40; // перед окном не ставим высокую мебель
  const TALL = 100;

  const ROT_BY_WALL = { top: 0, right: 270, bottom: 180, left: 90 };
  const WALL_BY_ROT = { 0: 'top', 270: 'right', 180: 'bottom', 90: 'left' };
  const OPPOSITE = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
  const FRONT = { 0: [0, 1], 90: [1, 0], 180: [0, -1], 270: [-1, 0] };

  // Зоны, которые нельзя занимать мебелью, в координатах квартиры:
  // перед каждой дверью комнаты и (отдельно) перед окнами.
  function doorZones(apt, room) {
    const zones = [];
    for (const dr of apt.doors) {
      if (dr.a !== room.id && dr.b !== room.id) continue;
      const depth = dr.kind === 'arch' ? ARCH_ZONE : DOOR_ZONE;
      if (dr.axis === 'x') {
        const below = room.y + room.l / 2 > dr.y; // комната под стеной (дальше от y = 0)
        zones.push({ x: dr.x - dr.w / 2, y: below ? dr.y : dr.y - depth, w: dr.w, l: depth });
      } else {
        const right = room.x + room.w / 2 > dr.x;
        zones.push({ x: right ? dr.x : dr.x - depth, y: dr.y - dr.w / 2, w: depth, l: dr.w });
      }
    }
    return zones;
  }

  function windowZones(apt, room) {
    const zones = [];
    for (const win of apt.windows) {
      if (win.room !== room.id) continue;
      if (win.wall === 'F') zones.push({ x: win.c - win.w / 2, y: apt.d - win.t - WINDOW_ZONE, w: win.w, l: win.t + WINDOW_ZONE });
      else {
        const x = win.wall === 'L' ? 0 : apt.w - win.t - WINDOW_ZONE;
        zones.push({ x, y: win.c - win.w / 2, w: win.t + WINDOW_ZONE, l: win.w });
      }
    }
    return zones;
  }

  // variant — номер варианта расстановки: тот же вариант даёт ту же расстановку, другой — другую
  function furnish(apt, catalog, seed, variant = 0) {
    const byType = new Map(catalog.map((c) => [c.type, c]));
    const rnd = RNG.create(`${seed || 'x'}:${apt.id}:furnish:${variant}`);
    const out = [];

    for (const room of apt.rooms) {
      const recipe = RECIPES[room.type];
      if (!recipe) continue;
      const inner = room.inner;
      if (inner.w < 60 || inner.l < 60) continue;
      const frame = { width: inner.w, length: inner.l, height: 300 };
      const toLocal = (z) => ({ id: 'zone', x: z.x - inner.x, y: z.y - inner.y, w: z.w, l: z.l, rot: 0, h: 0 });
      const ctx = {
        frame,
        rnd,
        blockers: doorZones(apt, room).map(toLocal),
        winZones: windowZones(apt, room).map(toLocal),
        placed: [],
        n: 0,
      };
      ctx.make = (type, size) => {
        const c = byType.get(type);
        if (!c) return null;
        return {
          id: `${apt.id}:${room.id}:${++ctx.n}`,
          type,
          name: c.name,
          w: (size && size.w) || c.w,
          l: (size && size.l) || c.l,
          h: (size && size.h) || c.h,
          x: 0, y: 0, rot: 0,
        };
      };
      recipe(ctx, room);
      keepPassable(ctx, doorEntries(apt, room, inner));
      for (const it of ctx.placed) {
        out.push({ ...it, x: it.x + inner.x, y: it.y + inner.y, room: room.id });
      }
    }
    return out;
  }

  // ---------- Проходимость ----------
  const WALK_R = 28; // радиус человека с запасом на плечи
  const GRID = 10;

  // Точки сразу за дверями комнаты (в системе координат комнаты)
  function doorEntries(apt, room, inner) {
    const pts = [];
    for (const dr of apt.doors) {
      if (dr.a !== room.id && dr.b !== room.id) continue;
      if (dr.axis === 'x') {
        const below = room.y + room.l / 2 > dr.y;
        pts.push({ x: dr.x - inner.x, y: dr.y + (below ? 60 : -60) - inner.y });
      } else {
        const right = room.x + room.w / 2 > dr.x;
        pts.push({ x: dr.x + (right ? 60 : -60) - inner.x, y: dr.y - inner.y });
      }
    }
    return pts;
  }

  function circleHits(cx, cy, r, f) {
    const nx = Math.max(f.x, Math.min(cx, f.x + f.w));
    const ny = Math.max(f.y, Math.min(cy, f.y + f.l));
    return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
  }

  // От двери можно дойти до других дверей и до середины комнаты, а не упереться в мебель
  function isPassable(ctx, entries) {
    const { width, length } = ctx.frame;
    const rects = ctx.placed.map(Geometry.footprint);
    const free = (x, y) => x >= WALK_R && y >= WALK_R && x <= width - WALK_R && y <= length - WALK_R
      && !rects.some((f) => circleHits(x, y, WALK_R, f));
    const cols = Math.floor(width / GRID) + 1;
    const rows = Math.floor(length / GRID) + 1;
    const snap = (p) => ({
      i: Math.max(0, Math.min(cols - 1, Math.round(p.x / GRID))),
      j: Math.max(0, Math.min(rows - 1, Math.round(p.y / GRID))),
    });
    // ближайшая свободная клетка к точке (в пределах 30 см), иначе null
    const nearestFree = (p) => {
      const c = snap(p);
      let best = null;
      let bd = Infinity;
      for (let dj = -3; dj <= 3; dj++) {
        for (let di = -3; di <= 3; di++) {
          const i = c.i + di;
          const j = c.j + dj;
          if (i < 0 || j < 0 || i >= cols || j >= rows || !free(i * GRID, j * GRID)) continue;
          const d = di * di + dj * dj;
          if (d < bd) { bd = d; best = { i, j }; }
        }
      }
      return best;
    };
    const targets = entries.map(nearestFree);
    if (targets.some((t0) => !t0)) return false;
    const center = nearestFree({ x: width / 2, y: length / 2 });
    if (center) targets.push(center);
    if (!targets.length) return true;
    const seen = new Uint8Array(cols * rows);
    const stack = [targets[0].i + targets[0].j * cols];
    seen[stack[0]] = 1;
    while (stack.length) {
      const k = stack.pop();
      const i = k % cols;
      const j = (k - i) / cols;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = i + di;
        const nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
        const nk = ni + nj * cols;
        if (!seen[nk] && free(ni * GRID, nj * GRID)) { seen[nk] = 1; stack.push(nk); }
      }
    }
    return targets.every((t0) => seen[t0.i + t0.j * cols]);
  }

  // Если мебель загородила проход, убираем её с конца списка, пока проход не откроется
  function keepPassable(ctx, entries) {
    while (ctx.placed.length && !isPassable(ctx, entries)) ctx.placed.pop();
  }

  // ---------- Инструменты расстановки (в системе координат комнаты) ----------
  const fits = (ctx, item) => {
    const others = [...ctx.blockers, ...ctx.placed];
    if (item.h > TALL) others.push(...ctx.winZones);
    return Geometry.validate(item, ctx.frame, others).length === 0;
  };

  // Предмет у стены: передом в комнату. along — 'start' | 'center' | 'end' | число (см от угла)
  function against(ctx, item, wall, along) {
    const rot = ROT_BY_WALL[wall];
    const f = Geometry.footprint({ ...item, rot });
    const horizontal = wall === 'top' || wall === 'bottom';
    const span = horizontal ? ctx.frame.width - f.w : ctx.frame.length - f.l;
    let a = along === 'start' ? 0 : along === 'end' ? span : along === 'center' ? span / 2 : along;
    a = Math.round(a);
    const pos = {
      top: { x: a, y: 0 },
      bottom: { x: a, y: ctx.frame.length - f.l },
      left: { x: 0, y: a },
      right: { x: ctx.frame.width - f.w, y: a },
    }[wall];
    return { ...item, rot, x: pos.x, y: pos.y };
  }

  const center = (item) => {
    const f = Geometry.footprint(item);
    return { x: f.x + f.w / 2, y: f.y + f.l / 2 };
  };

  // Первое подходящее место из перебора стен и выравниваний; region — {x0,x1,y0,y1} для центра
  function put(ctx, item, walls, aligns, region) {
    if (!item) return null;
    for (const wall of walls) {
      for (const along of aligns) {
        const cand = against(ctx, item, wall, along);
        if (region) {
          const c = center(cand);
          if (c.x < region.x0 || c.x > region.x1 || c.y < region.y0 || c.y > region.y1) continue;
        }
        if (fits(ctx, cand)) {
          ctx.placed.push(cand);
          return cand;
        }
      }
    }
    return null;
  }

  // Поставить в точку (x, y) — левый верхний угол — с поворотом
  function at(ctx, item, x, y, rot) {
    const cand = { ...item, x: Math.round(x), y: Math.round(y), rot };
    if (fits(ctx, cand)) {
      ctx.placed.push(cand);
      return cand;
    }
    return null;
  }

  // Предмет перед другим предметом (журнальный столик перед диваном)
  function inFront(ctx, base, anchor, gap) {
    const f = Geometry.footprint(anchor);
    const dir = FRONT[anchor.rot];
    const cand = { ...base, rot: anchor.rot };
    const tf = Geometry.footprint(cand);
    const half = (dir[0] ? f.w : f.l) / 2;
    const thalf = (dir[0] ? tf.w : tf.l) / 2;
    const c = center(anchor);
    const d = half + gap + thalf;
    return at(ctx, base, c.x + dir[0] * d - tf.w / 2, c.y + dir[1] * d - tf.l / 2, anchor.rot);
  }

  // Рядом с предметом, стоящим у стены: сбоку от его края
  function beside(ctx, base, anchor, atEnd) {
    const wall = WALL_BY_ROT[anchor.rot];
    const f = Geometry.footprint(anchor);
    const horizontal = wall === 'top' || wall === 'bottom';
    const start = horizontal ? f.x : f.y;
    const size = horizontal ? f.w : f.l;
    const own = Geometry.footprint({ ...base, rot: anchor.rot });
    const ownSize = horizontal ? own.w : own.l;
    const along = atEnd ? start + size : start - ownSize;
    const cand = against(ctx, base, wall, along);
    if (fits(ctx, cand)) {
      ctx.placed.push(cand);
      return cand;
    }
    return null;
  }

  // Обеденная группа: стол и стулья вокруг. target — куда хотим поставить центр
  function dining(ctx, tableBase, chairBase, seats, target) {
    if (!tableBase || !chairBase) return null;
    const { width, length } = ctx.frame;
    const cands = [];
    for (let y = 0; y <= length - tableBase.l; y += 20) {
      for (let x = 0; x <= width - tableBase.w; x += 20) {
        cands.push({ x, y, d: (x + tableBase.w / 2 - target.x) ** 2 + (y + tableBase.l / 2 - target.y) ** 2 });
      }
    }
    cands.sort((a, b) => a.d - b.d);
    // сначала ищем место с запасом под стулья, потом — просто стол
    for (const m of [50, 0]) {
      for (const cd of cands) {
        const x0 = Math.max(0, cd.x - m);
        const y0 = Math.max(0, cd.y - m);
        const x1 = Math.min(width, cd.x + tableBase.w + m);
        const y1 = Math.min(length, cd.y + tableBase.l + m);
        const probe = { id: 'probe', x: x0, y: y0, w: x1 - x0, l: y1 - y0, rot: 0, h: 0 };
        if (!fits(ctx, probe)) continue;
        const table = { ...tableBase, x: cd.x, y: cd.y, rot: 0 };
        ctx.placed.push(table);
        const top = Math.ceil(seats / 2);
        const place = (count, yy, rot) => {
          for (let i = 0; i < count; i++) {
            const cx = table.x + ((i + 0.5) * table.w) / count;
            at(ctx, { ...chairBase }, cx - chairBase.w / 2, yy, rot);
          }
        };
        place(top, table.y - chairBase.l - 5, 0);
        place(seats - top, table.y + table.l + 5, 180);
        return table;
      }
    }
    return null;
  }

  const WALLS = ['left', 'right', 'top', 'bottom'];
  const ALIGNS = ['center', 'start', 'end'];

  // Углы комнаты: у стены вплотную к углу
  const corner = (ctx, item, walls) => put(ctx, item, ctx.rnd.shuffle(walls || WALLS), ctx.rnd.shuffle(['start', 'end']));

  // ---------- Рецепты по типам комнат ----------
  // Везде порядок стен и выравниваний перемешивается: при каждом варианте мебель стоит по-разному.
  const sleeping = (ctx, roomy) => {
    const { rnd } = ctx;
    const bed = put(
      ctx,
      ctx.make('bed', { w: rnd.pick([160, 160, 180, 140]) }),
      [...rnd.shuffle(['left', 'right']), ...rnd.shuffle(['top', 'bottom'])],
      rnd.shuffle(ALIGNS)
    );
    if (bed) {
      const both = rnd.chance(0.8);
      beside(ctx, ctx.make('bedside'), bed, false);
      if (both) beside(ctx, ctx.make('bedside'), bed, true);
    }
    const sizes = rnd.shuffle([180, 150, 120]);
    for (const w of sizes) {
      if (put(ctx, ctx.make('wardrobe', { w }), rnd.shuffle(WALLS), rnd.shuffle(['start', 'end', 'center']))) break;
    }
    if (roomy && rnd.chance(0.5)) {
      const desk = put(ctx, ctx.make('table', { w: 120, l: 60, h: 75 }), rnd.shuffle(WALLS), rnd.shuffle(ALIGNS));
      if (desk) inFront(ctx, ctx.make('chair'), desk, 5);
    }
    return bed;
  };

  const RECIPES = {
    bedroom(ctx) {
      const { rnd } = ctx;
      sleeping(ctx, true);
      if (rnd.chance(0.75)) put(ctx, ctx.make('dresser', { w: rnd.pick([100, 120]) }), rnd.shuffle(WALLS), rnd.shuffle(ALIGNS));
      if (rnd.chance(0.5)) corner(ctx, ctx.make('armchair'));
      if (rnd.chance(0.6)) corner(ctx, ctx.make('plant'));
    },

    room(ctx) {
      const { rnd } = ctx;
      sleeping(ctx, false);
      const sofa = put(ctx, ctx.make('sofa', { w: rnd.pick([160, 180]) }), rnd.shuffle(WALLS), rnd.shuffle(ALIGNS));
      if (sofa) inFront(ctx, ctx.make('table', { w: 90, l: 50, h: 45 }), sofa, 40);
      if (rnd.chance(0.5)) corner(ctx, ctx.make('plant'));
    },

    living(ctx) {
      const { rnd } = ctx;
      const sofa = put(ctx, ctx.make('sofa', { w: rnd.pick([180, 200, 220]) }), rnd.shuffle(WALLS), rnd.shuffle(ALIGNS));
      if (sofa) {
        if (rnd.chance(0.9)) inFront(ctx, ctx.make('table', { w: rnd.pick([90, 100, 110]), l: 60, h: 45 }), sofa, 45);
        if (rnd.chance(0.7)) {
          put(ctx, ctx.make('dresser', { w: rnd.pick([120, 140, 160]) }), [OPPOSITE[WALL_BY_ROT[sofa.rot]], ...rnd.shuffle(WALLS)], rnd.shuffle(ALIGNS));
        }
        if (rnd.chance(0.5)) beside(ctx, ctx.make('lamp'), sofa, rnd.chance(0.5));
      }
      if (rnd.chance(0.6)) corner(ctx, ctx.make('armchair'));
      for (let i = rnd.int(0, 2); i > 0; i--) put(ctx, ctx.make('shelf'), rnd.shuffle(WALLS), rnd.shuffle(['start', 'end']));
      if (rnd.chance(0.7)) corner(ctx, ctx.make('plant'));
    },

    kitchen(ctx) {
      const { frame, rnd } = ctx;
      let counter = null;
      for (const size of [300, 240, 180]) {
        counter = put(ctx, ctx.make('kitchenset', { w: size }), rnd.shuffle(WALLS), rnd.shuffle(['start', 'end', 'center']));
        if (counter) break;
      }
      if (counter) beside(ctx, ctx.make('fridge'), counter, false) || beside(ctx, ctx.make('fridge'), counter, true);
      if (rnd.chance(0.85)) dining(ctx, ctx.make('table', { w: 90, l: 70, h: 75 }), ctx.make('chair'), rnd.pick([2, 3, 4]), { x: frame.width / 2, y: frame.length / 2 });
    },

    kitchenliving(ctx) {
      const { frame, rnd } = ctx;
      const kitchenWall = rnd.chance(0.5) ? 'left' : 'right';
      let counter = null;
      for (const s of [300, 240, 180]) {
        counter = put(ctx, ctx.make('kitchenset', { w: s }), [kitchenWall, OPPOSITE[kitchenWall], 'bottom'], rnd.shuffle(['start', 'end', 'center']));
        if (counter) break;
      }
      if (counter) beside(ctx, ctx.make('fridge'), counter, false) || beside(ctx, ctx.make('fridge'), counter, true);
      dining(ctx, ctx.make('table', { w: rnd.pick([140, 160]), l: 80, h: 75 }), ctx.make('chair'), rnd.pick([4, 6]), { x: frame.width / 2, y: frame.length / 2 });
      const sofa = put(ctx, ctx.make('sofa', { w: rnd.pick([180, 200]) }), [OPPOSITE[kitchenWall], kitchenWall, 'bottom', 'top'], rnd.shuffle(ALIGNS));
      if (sofa) {
        if (rnd.chance(0.85)) inFront(ctx, ctx.make('table', { w: 100, l: 60, h: 45 }), sofa, 45);
        if (rnd.chance(0.5)) beside(ctx, ctx.make('lamp'), sofa, rnd.chance(0.5));
      }
      if (rnd.chance(0.6)) put(ctx, ctx.make('shelf'), rnd.shuffle(['bottom', 'top']), rnd.shuffle(['start', 'end']));
      if (rnd.chance(0.6)) corner(ctx, ctx.make('plant'));
    },

    // Салотто: кухня у входной стены, обеденная группа, диван у окон
    salotto(ctx) {
      const { frame, rnd } = ctx;
      for (const s of [300, 240, 180]) {
        const counter = put(ctx, ctx.make('kitchenset', { w: s }), ['top'], rnd.shuffle(['start', 'end', 'center']));
        if (counter) {
          beside(ctx, ctx.make('fridge'), counter, false) || beside(ctx, ctx.make('fridge'), counter, true);
          break;
        }
      }
      dining(ctx, ctx.make('table', { w: rnd.pick([160, 180, 200]), l: 90, h: 75 }), ctx.make('chair'), rnd.pick([4, 6, 6]), { x: frame.width / 2, y: frame.length * rnd.pick([0.28, 0.32, 0.36]) });
      const sofa = put(ctx, ctx.make('sofa', { w: rnd.pick([200, 220, 240]) }), ['bottom'], rnd.shuffle(ALIGNS));
      const lower = { x0: 0, x1: frame.width, y0: frame.length * 0.55, y1: frame.length };
      if (sofa) {
        inFront(ctx, ctx.make('table', { w: 110, l: 60, h: 45 }), sofa, 50);
        const sides = rnd.shuffle(['left', 'right']);
        put(ctx, ctx.make('shelf'), sides, ['end', 'start'], lower);
        put(ctx, ctx.make('dresser', { w: 140 }), sides.slice().reverse(), ['end', 'start'], lower);
        if (rnd.chance(0.6)) beside(ctx, ctx.make('lamp'), sofa, rnd.chance(0.5));
      }
      if (rnd.chance(0.7)) put(ctx, ctx.make('armchair'), rnd.shuffle(['left', 'right']), ['end', 'start', 'center'], lower);
      if (rnd.chance(0.7)) corner(ctx, ctx.make('plant'), ['left', 'right', 'bottom']);
    },

    bath(ctx) {
      const { rnd } = ctx;
      put(ctx, ctx.make('bathtub'), rnd.shuffle(['bottom', 'top', 'left', 'right']), rnd.shuffle(['start', 'end']));
      put(ctx, ctx.make('toilet'), rnd.shuffle(WALLS), rnd.shuffle(['start', 'end']));
      put(ctx, ctx.make('vanity', { w: 60, l: 45 }), rnd.shuffle(WALLS), rnd.shuffle(['end', 'start', 'center']));
    },

    ensuite(ctx) {
      const { rnd } = ctx;
      put(ctx, ctx.make('bathtub', { w: 160, l: 70 }), rnd.shuffle(['bottom', 'right', 'left', 'top']), rnd.shuffle(['start', 'end']));
      put(ctx, ctx.make('toilet'), rnd.shuffle(WALLS), rnd.shuffle(['start', 'end']));
      put(ctx, ctx.make('vanity', { w: 60, l: 45 }), rnd.shuffle(WALLS), rnd.shuffle(['end', 'start', 'center']));
    },

    wc(ctx) {
      const { rnd } = ctx;
      put(ctx, ctx.make('toilet'), rnd.shuffle(['bottom', 'top', 'left', 'right']), rnd.shuffle(ALIGNS));
      put(ctx, ctx.make('vanity', { w: 45, l: 35 }), rnd.shuffle(WALLS), rnd.shuffle(['end', 'start', 'center']));
    },

    wardrobe(ctx) {
      const { rnd } = ctx;
      for (let i = 0; i < 4; i++) {
        if (!put(ctx, ctx.make('wardrobe', { w: 100 }), rnd.shuffle(WALLS), rnd.shuffle(['start', 'end', 'center']))) break;
      }
    },

    hall(ctx) {
      const { rnd } = ctx;
      put(ctx, ctx.make('dresser', { w: rnd.pick([100, 120]) }), rnd.shuffle(WALLS), rnd.shuffle(ALIGNS));
      if (rnd.chance(0.6)) put(ctx, ctx.make('chair'), rnd.shuffle(WALLS), rnd.shuffle(['end', 'start']));
      if (rnd.chance(0.4)) corner(ctx, ctx.make('plant'));
    },
  };

  return { furnish, doorZones, windowZones, DOOR_ZONE };
});
