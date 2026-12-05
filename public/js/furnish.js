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

  function furnish(apt, catalog, seed) {
    const byType = new Map(catalog.map((c) => [c.type, c]));
    const rnd = RNG.create(`${seed || 'x'}:${apt.id}:furnish`);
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
      for (const it of ctx.placed) {
        out.push({ ...it, x: it.x + inner.x, y: it.y + inner.y, room: room.id });
      }
    }
    return out;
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

  // ---------- Рецепты по типам комнат ----------
  const sleeping = (ctx) => {
    const { rnd } = ctx;
    const side = rnd.chance(0.5) ? ['left', 'right'] : ['right', 'left'];
    const bed = put(ctx, ctx.make('bed'), [...side, 'top', 'bottom'], ['center', 'start', 'end']);
    if (bed) {
      beside(ctx, ctx.make('bedside'), bed, false);
      beside(ctx, ctx.make('bedside'), bed, true);
    }
    const wide = ctx.make('wardrobe', { w: 180 });
    const narrow = ctx.make('wardrobe', { w: 120 });
    const order = ['top', 'bottom', 'left', 'right'];
    put(ctx, wide, order, ['start', 'end', 'center']) || put(ctx, narrow, order, ['start', 'end', 'center']);
    return bed;
  };

  const RECIPES = {
    bedroom(ctx) {
      sleeping(ctx);
      put(ctx, ctx.make('dresser'), ['bottom', 'top', 'left', 'right'], ['center', 'start', 'end']);
    },

    room(ctx) {
      sleeping(ctx);
      const sofa = put(ctx, ctx.make('sofa', { w: 180 }), ['bottom', 'top', 'right', 'left'], ['center', 'start', 'end']);
      if (sofa) inFront(ctx, ctx.make('table', { w: 90, l: 50, h: 45 }), sofa, 40);
    },

    living(ctx) {
      const { rnd } = ctx;
      const walls = rnd.chance(0.5) ? ['bottom', 'left', 'right', 'top'] : ['left', 'bottom', 'right', 'top'];
      const sofa = put(ctx, ctx.make('sofa'), walls, ['center', 'start', 'end']);
      if (sofa) {
        inFront(ctx, ctx.make('table', { w: 100, l: 60, h: 45 }), sofa, 45);
        put(ctx, ctx.make('dresser', { w: 140 }), [OPPOSITE[WALL_BY_ROT[sofa.rot]], 'top', 'bottom', 'left', 'right'], ['center', 'start', 'end']);
      }
      put(ctx, ctx.make('shelf'), ['left', 'right', 'top'], ['start', 'end']);
      put(ctx, ctx.make('shelf'), ['right', 'left', 'top'], ['end', 'start']);
    },

    kitchen(ctx) {
      const { frame } = ctx;
      let counter = null;
      for (const size of [300, 240, 180]) {
        counter = put(ctx, ctx.make('kitchenset', { w: size }), ['left', 'right', 'bottom', 'top'], ['start', 'end', 'center']);
        if (counter) break;
      }
      if (counter) beside(ctx, ctx.make('fridge'), counter, false) || beside(ctx, ctx.make('fridge'), counter, true);
      dining(ctx, ctx.make('table', { w: 90, l: 70, h: 75 }), ctx.make('chair'), 2, { x: frame.width / 2, y: frame.length / 2 });
    },

    kitchenliving(ctx) {
      const { frame, rnd } = ctx;
      const kitchenWall = rnd.chance(0.5) ? 'left' : 'right';
      let counter = null;
      for (const s of [300, 240, 180]) {
        counter = put(ctx, ctx.make('kitchenset', { w: s }), [kitchenWall, OPPOSITE[kitchenWall], 'bottom'], ['end', 'start', 'center']);
        if (counter) break;
      }
      if (counter) beside(ctx, ctx.make('fridge'), counter, false) || beside(ctx, ctx.make('fridge'), counter, true);
      dining(ctx, ctx.make('table', { w: 140, l: 80, h: 75 }), ctx.make('chair'), 4, { x: frame.width / 2, y: frame.length / 2 });
      const sofa = put(ctx, ctx.make('sofa'), [OPPOSITE[kitchenWall], kitchenWall, 'bottom', 'top'], ['center', 'start', 'end'], null);
      if (sofa) inFront(ctx, ctx.make('table', { w: 100, l: 60, h: 45 }), sofa, 45);
      put(ctx, ctx.make('shelf'), ['bottom', 'top'], ['start', 'end']);
    },

    // Салотто: кухня у входной стены, обеденная группа, диван у окон
    salotto(ctx) {
      const { frame, rnd } = ctx;
      for (const s of [300, 240, 180]) {
        const counter = put(ctx, ctx.make('kitchenset', { w: s }), ['top'], ['start', 'end', 'center']);
        if (counter) {
          beside(ctx, ctx.make('fridge'), counter, false) || beside(ctx, ctx.make('fridge'), counter, true);
          break;
        }
      }
      dining(ctx, ctx.make('table', { w: 180, l: 90, h: 75 }), ctx.make('chair'), 6, { x: frame.width / 2, y: frame.length * 0.3 });
      const sofa = put(ctx, ctx.make('sofa', { w: 220 }), ['bottom'], ['center', 'start', 'end']);
      if (sofa) {
        inFront(ctx, ctx.make('table', { w: 110, l: 60, h: 45 }), sofa, 50);
        const shelfWalls = rnd.chance(0.5) ? ['left', 'right'] : ['right', 'left'];
        put(ctx, ctx.make('shelf'), shelfWalls, ['end', 'start'], { x0: 0, x1: frame.width, y0: frame.length * 0.55, y1: frame.length });
        put(ctx, ctx.make('dresser', { w: 140 }), shelfWalls.slice().reverse(), ['end', 'start'], { x0: 0, x1: frame.width, y0: frame.length * 0.55, y1: frame.length });
      }
    },

    bath(ctx) {
      put(ctx, ctx.make('bathtub'), ['bottom', 'top', 'left', 'right'], ['start', 'end']);
      put(ctx, ctx.make('toilet'), WALLS, ['start', 'end']);
      put(ctx, ctx.make('vanity', { w: 60, l: 45 }), WALLS, ['end', 'start', 'center']);
    },

    ensuite(ctx) {
      put(ctx, ctx.make('bathtub', { w: 160, l: 70 }), ['bottom', 'right', 'left', 'top'], ['start', 'end']);
      put(ctx, ctx.make('toilet'), WALLS, ['start', 'end']);
      put(ctx, ctx.make('vanity', { w: 60, l: 45 }), WALLS, ['end', 'start', 'center']);
    },

    wc(ctx) {
      put(ctx, ctx.make('toilet'), ['bottom', 'top', 'left', 'right'], ['center', 'start', 'end']);
      put(ctx, ctx.make('vanity', { w: 45, l: 35 }), WALLS, ['end', 'start', 'center']);
    },

    wardrobe(ctx) {
      for (let i = 0; i < 4; i++) {
        if (!put(ctx, ctx.make('wardrobe', { w: 100 }), ['left', 'right', 'top', 'bottom'], ['start', 'end', 'center'])) break;
      }
    },

    hall(ctx) {
      put(ctx, ctx.make('dresser', { w: 120 }), ['left', 'right', 'bottom', 'top'], ['center', 'start', 'end']);
      put(ctx, ctx.make('chair'), ['right', 'left', 'bottom'], ['end', 'start']);
    },
  };

  return { furnish, doorZones, windowZones, DOOR_ZONE };
});
