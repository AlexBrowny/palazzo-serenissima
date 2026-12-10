// Материалы «как в жизни»: краска, крупный керамогранит и кварц, дерево, ткани, кожа, сталь, керамика
// (старые обои и майолика тоже остались — ими пользуется планировщик). Всё рисуется кодом на Canvas
// и кэшируется. Для мокрых зон есть составной материал: внизу плитка, выше краска (граница по высоте).
import * as THREE from 'three';
import { canvasTexture, wrapDraw } from './hitech.js';

const cache = new Map();
const rng = (seed) => window.RNG.create(seed);

// Текстура на метр: size px = meters метров
function tex(name, size, meters, draw) {
  if (cache.has('t:' + name)) return cache.get('t:' + name);
  const t = canvasTexture(size, draw);
  t.repeat.set(1 / meters, 1 / meters);
  cache.set('t:' + name, t);
  return t;
}

const shadeHex = (hex, amt) => {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, amt);
  return '#' + c.getHexString();
};

// ---------- Дерево ----------
const WOODS = { oak: '#b98c58', walnut: '#5b3b26', white: '#efebe2', ebony: '#2b221d', ash: '#cdb894' };
function woodTex(kind) {
  return tex('wood:' + kind, 256, 0.8, (g, S) => {
    const r = rng('wood' + kind);
    g.fillStyle = WOODS[kind];
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 90; i++) {
      const x = r.next() * S;
      const dark = r.chance(0.65);
      g.strokeStyle = dark ? `rgba(40,25,10,${0.05 + r.next() * 0.13})` : `rgba(255,240,210,${0.04 + r.next() * 0.08})`;
      g.lineWidth = 0.6 + r.next() * 2.4;
      g.beginPath();
      const ph = r.next() * 6;
      for (let y = 0; y <= S; y += 8) {
        const xx = x + Math.sin(y / 38 + ph) * 3;
        y ? g.lineTo(xx, y) : g.moveTo(xx, y);
      }
      g.stroke();
    }
    for (let k = 0; k < 2; k++) { // сучки
      const x = r.next() * S;
      const y = r.next() * S;
      for (let i = 4; i > 0; i--) {
        g.strokeStyle = `rgba(50,30,12,${0.1 + i * 0.03})`;
        g.beginPath();
        g.ellipse(x, y, i * 3, i * 7, 0, 0, Math.PI * 2);
        g.stroke();
      }
    }
  });
}

// ---------- Ткань, кожа, металл ----------
const weave = () => tex('weave', 128, 0.25, (g, S) => {
  const r = rng('weave');
  g.fillStyle = '#d7d7d7';
  g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 4) {
    for (let x = 0; x < S; x += 4) {
      const v = 200 + r.int(-18, 14);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, y, 3, 3);
    }
  }
});
const leatherGrain = () => tex('leather', 128, 0.3, (g, S) => {
  const r = rng('leather');
  g.fillStyle = '#cfcfcf';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 700; i++) {
    g.fillStyle = `rgba(0,0,0,${0.04 + r.next() * 0.08})`;
    g.beginPath();
    g.arc(r.next() * S, r.next() * S, 1 + r.next() * 2.2, 0, Math.PI * 2);
    g.fill();
  }
});
const brushed = () => tex('brushed', 256, 0.5, (g, S) => {
  const r = rng('brushed');
  g.fillStyle = '#c9cdd0';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 700; i++) {
    const v = 150 + r.int(0, 90);
    g.strokeStyle = `rgba(${v},${v},${v},0.35)`;
    g.lineWidth = 1;
    const y = r.next() * S;
    g.beginPath(); g.moveTo(0, y); g.lineTo(S, y + (r.next() - 0.5) * 3); g.stroke();
  }
});

// ---------- Обои ----------
function damask(g, S, base, ink) {
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  const motif = (cx, cy) => {
    g.save();
    g.translate(cx, cy);
    g.strokeStyle = ink;
    g.fillStyle = ink;
    g.lineWidth = 3;
    g.globalAlpha = 0.5;
    g.beginPath(); // стрельчатая рамка
    g.moveTo(0, -150); g.bezierCurveTo(95, -80, 95, 80, 0, 150); g.bezierCurveTo(-95, 80, -95, -80, 0, -150); g.stroke();
    g.globalAlpha = 0.42;
    for (let i = 0; i < 8; i++) { // цветок
      g.save(); g.rotate((i / 8) * Math.PI * 2);
      g.beginPath(); g.ellipse(0, -34, 11, 30, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    g.beginPath(); g.arc(0, 0, 11, 0, Math.PI * 2); g.fill();
    for (const sy of [-1, 1]) { // листья
      for (const sx of [-1, 1]) {
        g.save(); g.scale(sx, sy);
        g.beginPath(); g.moveTo(10, 62); g.bezierCurveTo(60, 60, 70, 100, 30, 118); g.bezierCurveTo(34, 96, 20, 80, 10, 62); g.fill();
        g.restore();
      }
    }
    g.beginPath(); g.arc(0, -128, 8, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(0, 128, 8, 0, Math.PI * 2); g.fill();
    g.restore();
  };
  for (const [x, y] of [[S / 2, S / 2], [0, 0], [S, 0], [0, S], [S, S]]) motif(x, y);
}

function stripes(g, S, base, ink) {
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 128) {
    g.fillStyle = ink;
    g.globalAlpha = 0.16;
    g.fillRect(x + 32, 0, 64, S);
    g.globalAlpha = 0.55;
    g.fillRect(x + 30, 0, 2, S);
    g.fillRect(x + 96, 0, 2, S);
    g.globalAlpha = 1;
  }
}

function floral(g, S, base, ink) {
  const r = rng('floral' + base);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 16; i++) {
    const x = r.next() * S;
    const y = r.next() * S;
    const size = 12 + r.next() * 10;
    wrapDraw(S, x, y, size * 2, (px, py) => {
      g.fillStyle = ink;
      g.globalAlpha = 0.5;
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        g.beginPath(); g.arc(px + Math.cos(a) * size * 0.7, py + Math.sin(a) * size * 0.7, size * 0.5, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 0.8;
      g.fillStyle = shadeHex(base, -0.25);
      g.beginPath(); g.arc(px, py, size * 0.35, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 0.28;
      g.fillStyle = ink;
      g.beginPath(); g.ellipse(px + size * 1.6, py + size * 0.5, size * 0.9, size * 0.3, 0.6, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
    });
  }
}

function trellis(g, S, base, ink) {
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  g.strokeStyle = ink;
  g.globalAlpha = 0.4;
  g.lineWidth = 3;
  const step = 128;
  for (let i = -S; i < S * 2; i += step) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + S, S); g.stroke();
    g.beginPath(); g.moveTo(i, S); g.lineTo(i + S, 0); g.stroke();
  }
  g.globalAlpha = 0.55;
  g.fillStyle = ink;
  for (let x = 0; x <= S; x += step / 2) for (let y = 0; y <= S; y += step) { g.beginPath(); g.arc(x, y + ((x / (step / 2)) % 2 ? step / 2 : 0), 5, 0, Math.PI * 2); g.fill(); }
  g.globalAlpha = 1;
}

function silk(g, S, base, ink) {
  const r = rng('silk' + base);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 160; i++) {
    g.fillStyle = r.chance(0.5) ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)';
    g.fillRect(r.next() * S, 0, 1 + r.next() * 3, S);
  }
  g.fillStyle = ink;
  g.globalAlpha = 0.07;
  for (let x = 0; x < S; x += 64) g.fillRect(x, 0, 2, S);
  g.globalAlpha = 1;
}

const PATTERNS = { damask, stripes, floral, trellis, silk };
export const WALLPAPERS = {
  // название: [узор, фон, рисунок]
  rosso: ['damask', '#7c2824', '#d8b46c'],
  ocra: ['damask', '#d9a64c', '#fff2c8'],
  verde: ['stripes', '#cfdccb', '#6f9a82'],
  celeste: ['floral', '#dbe6ec', '#7fa3bb'],
  salvia: ['trellis', '#d9dfc6', '#7d8f5e'],
  crema: ['silk', '#efe5d1', '#b48a3c'],
  rosa: ['floral', '#f1d9d0', '#c46f63'],
  azzurro: ['stripes', '#e3ecf2', '#5d86a8'],
  champagne: ['damask', '#e9dcc0', '#b5995b'],
};
export function wallpaperTex(name) {
  const [pattern, base, ink] = WALLPAPERS[name];
  return tex('wp:' + name, 512, 0.64, (g, S) => {
    PATTERNS[pattern](g, S, base, ink);
    const r = rng('wpn' + name);
    for (let i = 0; i < 2600; i++) { // тиснение бумаги
      g.fillStyle = r.chance(0.5) ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.035)';
      g.fillRect(r.next() * S, r.next() * S, 2, 2);
    }
  });
}

// ---------- Кафель ----------
function grout(g, x, y, w, h, color = 'rgba(120,112,100,0.9)', lw = 2) {
  g.strokeStyle = color;
  g.lineWidth = lw;
  g.strokeRect(x, y, w, h);
}

const TILES = {
  // белая плитка «кабанчик» 30×15 см (кладка вразбежку), блестящая
  subway: () => tex('tile:subway', 512, 1.2, (g, S) => {
    const r = rng('subway');
    g.fillStyle = '#e8e6df';
    g.fillRect(0, 0, S, S);
    const tw = 128;
    const th = 64;
    for (let j = 0; j < S / th; j++) {
      for (let i = -1; i < S / tw + 1; i++) {
        const x = i * tw + (j % 2 ? tw / 2 : 0);
        const v = 244 + r.int(-5, 3);
        g.fillStyle = `rgb(${v},${v - 1},${v - 5})`;
        g.fillRect(x + 1, j * th + 1, tw - 2, th - 2);
        const grd = g.createLinearGradient(x, j * th, x, j * th + th);
        grd.addColorStop(0, 'rgba(255,255,255,0.35)');
        grd.addColorStop(0.5, 'rgba(255,255,255,0)');
        grd.addColorStop(1, 'rgba(60,50,40,0.08)');
        g.fillStyle = grd;
        g.fillRect(x + 1, j * th + 1, tw - 2, th - 2);
      }
    }
  }),
  // крупный кафель 60×30 под камень: бежевый с прожилками
  stone: () => tex('tile:stone', 512, 1.2, (g, S) => {
    const r = rng('tilestone');
    const tw = 256;
    const th = 128;
    for (let j = 0; j < S / th; j++) {
      for (let i = 0; i < S / tw; i++) {
        const v = 224 + r.int(-10, 8);
        g.fillStyle = `rgb(${v},${v - 8},${v - 22})`;
        g.fillRect(i * tw, j * th, tw, th);
        g.strokeStyle = 'rgba(120,100,80,0.22)';
        for (let k = 0; k < 5; k++) {
          g.lineWidth = 0.7 + r.next();
          g.beginPath();
          let x = i * tw + r.next() * tw;
          let y = j * th;
          g.moveTo(x, y);
          for (let s = 0; s < 8; s++) { x += (r.next() - 0.5) * 38; y += th / 8; g.lineTo(x, y); }
          g.stroke();
        }
        grout(g, i * tw, j * th, tw, th, 'rgba(150,140,125,0.95)', 3);
      }
    }
  }),
  // кухонный фартук: белая плитка 10×10 с синими майоликовыми вставками
  majolica: () => tex('tile:majolica', 512, 0.6, (g, S) => {
    const r = rng('majolica');
    const n = 6;
    const ts = S / n;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        g.fillStyle = '#f3f1ea';
        g.fillRect(i * ts, j * ts, ts, ts);
        if ((i + j * 2) % 5 === 0 || r.chance(0.06)) {
          const cx = i * ts + ts / 2;
          const cy = j * ts + ts / 2;
          g.fillStyle = '#e9eef5';
          g.fillRect(i * ts, j * ts, ts, ts);
          g.strokeStyle = '#2c5da3';
          g.fillStyle = '#2c5da3';
          g.lineWidth = 2;
          for (let k = 0; k < 4; k++) {
            g.save(); g.translate(cx, cy); g.rotate((k * Math.PI) / 2);
            g.beginPath(); g.ellipse(0, -ts * 0.24, ts * 0.09, ts * 0.2, 0, 0, Math.PI * 2); g.fill();
            g.beginPath(); g.arc(ts * 0.3, -ts * 0.3, ts * 0.05, 0, Math.PI * 2); g.fill();
            g.restore();
          }
          g.beginPath(); g.arc(cx, cy, ts * 0.07, 0, Math.PI * 2); g.fill();
          g.strokeRect(i * ts + 4, j * ts + 4, ts - 8, ts - 8);
        }
        grout(g, i * ts, j * ts, ts, ts, 'rgba(140,134,120,0.9)', 2);
      }
    }
  }),
  // пол ванной: полированный мрамор 60×60
  floorMarble: () => tex('tile:floorMarble', 512, 1.2, (g, S) => {
    const r = rng('floormarble');
    const ts = S / 2;
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < 2; i++) {
        g.fillStyle = `rgb(${236 + r.int(-6, 4)},${232 + r.int(-6, 4)},${224 + r.int(-6, 4)})`;
        g.fillRect(i * ts, j * ts, ts, ts);
        g.strokeStyle = 'rgba(110,115,128,0.3)';
        for (let k = 0; k < 6; k++) {
          g.lineWidth = 0.6 + r.next() * 1.6;
          g.beginPath();
          let x = i * ts + r.next() * ts;
          let y = j * ts + r.next() * ts;
          g.moveTo(x, y);
          for (let s = 0; s < 14; s++) { x += (r.next() - 0.5) * 30; y += (r.next() - 0.5) * 30; g.lineTo(x, y); }
          g.stroke();
        }
        grout(g, i * ts, j * ts, ts, ts, 'rgba(160,152,140,0.95)', 3);
      }
    }
  }),
  // пол кухни: керамогранит «кото» 60×30
  floorCotto: () => tex('tile:floorCotto', 512, 1.2, (g, S) => {
    const r = rng('cotto');
    const tw = 256;
    const th = 128;
    for (let j = 0; j < S / th; j++) {
      for (let i = -1; i < S / tw + 1; i++) {
        const x = i * tw + (j % 2 ? tw / 2 : 0);
        const v = r.int(-14, 14);
        g.fillStyle = `rgb(${190 + v},${136 + v},${100 + v})`;
        g.fillRect(x, j * th, tw, th);
        for (let k = 0; k < 40; k++) {
          g.fillStyle = r.chance(0.5) ? 'rgba(255,230,200,0.12)' : 'rgba(80,40,20,0.12)';
          g.fillRect(x + r.next() * tw, j * th + r.next() * th, 3, 3);
        }
        grout(g, x, j * th, tw, th, 'rgba(110,95,80,0.95)', 3);
      }
    }
  }),
  // шахматный мрамор для прихожей
  checker: () => tex('tile:checker', 512, 0.8, (g, S) => {
    const r = rng('checker');
    const ts = S / 2;
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < 2; i++) {
        const dark = (i + j) % 2 === 1;
        g.fillStyle = dark ? '#2a2a2f' : '#f1efe9';
        g.fillRect(i * ts, j * ts, ts, ts);
        g.strokeStyle = dark ? 'rgba(210,210,220,0.18)' : 'rgba(110,115,128,0.25)';
        for (let k = 0; k < 6; k++) {
          g.lineWidth = 0.6 + r.next() * 1.4;
          g.beginPath();
          let x = i * ts + r.next() * ts;
          let y = j * ts + r.next() * ts;
          g.moveTo(x, y);
          for (let s = 0; s < 12; s++) { x += (r.next() - 0.5) * 32; y += (r.next() - 0.5) * 32; g.lineTo(x, y); }
          g.stroke();
        }
      }
    }
  }),
  // створка двери: филёнки
  // крупноформатный керамогранит стен ванной 60 × 120 см: тёплый светло-серый камень, тонкий шов
  largeStone: () => tex('tile:largeStone', 512, 2.4, (g, S) => {
    const r = rng('largestone');
    const tw = S / 4;
    const th = S / 2;
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < 4; i++) {
        const v = r.int(-4, 4);
        g.fillStyle = `rgb(${222 + v},${221 + v},${217 + v})`;
        g.fillRect(i * tw, j * th, tw, th);
        for (let k = 0; k < 900; k++) {
          g.fillStyle = r.chance(0.5) ? 'rgba(255,255,255,0.18)' : 'rgba(90,92,96,0.06)';
          g.fillRect(i * tw + r.next() * tw, j * th + r.next() * th, 1.5, 1.5);
        }
        grout(g, i * tw, j * th, tw, th, 'rgba(160,162,166,0.9)', 1.5);
      }
    }
  }),
  // белый кварц фартука и столешниц: мелкие искры
  quartz: () => tex('tile:quartz', 512, 1.2, (g, S) => {
    const r = rng('quartz');
    g.fillStyle = '#f2f2f0';
    g.fillRect(0, 0, S, S);
    for (let k = 0; k < 2600; k++) {
      g.fillStyle = r.chance(0.6) ? 'rgba(150,154,160,0.16)' : 'rgba(255,255,255,0.6)';
      const s = 1 + r.next() * 2;
      g.fillRect(r.next() * S, r.next() * S, s, s);
    }
  }),
  // гладкая белая дверь «под покраску» с тонким вертикальным швом
  doorFlush: () => tex('doorFlush', 256, 1, (g, S) => {
    g.fillStyle = '#f1f1ef';
    g.fillRect(0, 0, S, S);
    g.fillStyle = 'rgba(120,124,130,0.18)';
    g.fillRect(S * 0.78, 0, 2, S);
  }),
  // входная дверь: графит с вертикальными фрезерованными линиями
  doorFlushDark: () => tex('doorFlushDark', 256, 1, (g, S) => {
    g.fillStyle = '#2a3038';
    g.fillRect(0, 0, S, S);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (let x = 24; x < S; x += 32) g.fillRect(x, 0, 2, S);
    g.fillStyle = 'rgba(255,255,255,0.05)';
    for (let x = 26; x < S; x += 32) g.fillRect(x, 0, 1, S);
  }),
  doorPanel: () => tex('doorPanel', 256, 1, (g, S) => {
    g.fillStyle = '#f2eee5';
    g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(80,70,55,0.5)';
    g.lineWidth = 3;
    for (const [x, y, w, h] of [[40, 30, 176, 78], [40, 128, 176, 98]]) {
      g.strokeRect(x, y, w, h);
      g.strokeStyle = 'rgba(255,255,255,0.7)';
      g.strokeRect(x + 3, y + 3, w - 6, h - 6);
      g.strokeStyle = 'rgba(80,70,55,0.5)';
    }
  }),
  doorPanelDark: () => tex('doorPanelDark', 256, 1, (g, S) => {
    g.fillStyle = '#5b3b26';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 60; i++) {
      g.strokeStyle = `rgba(20,10,0,${0.1 + Math.random() * 0.1})`;
      g.beginPath(); const x = Math.random() * S; g.moveTo(x, 0); g.lineTo(x + 4, S); g.stroke();
    }
    g.strokeStyle = 'rgba(25,12,4,0.75)';
    g.lineWidth = 4;
    for (const [x, y, w, h] of [[34, 24, 188, 84], [34, 124, 188, 108]]) g.strokeRect(x, y, w, h);
  }),
};

export function tileTex(name) {
  return TILES[name]();
}

// ---------- Материалы ----------
const shared = (m) => { m.userData.shared = true; return m; };

// Материал мебели и отделки по ключу: 'wood:oak', 'fabric:#a33', 'leather:#222', 'steel', 'chrome', ...
export function fm(key) {
  if (cache.has('m:' + key)) return cache.get('m:' + key);
  const [kind, arg] = key.split(':');
  let m;
  switch (kind) {
    case 'wood': m = new THREE.MeshStandardMaterial({ map: woodTex(arg), roughness: 0.5 }); break;
    case 'fabric': m = new THREE.MeshStandardMaterial({ map: weave(), color: arg, roughness: 0.95 }); break;
    case 'velvet': m = new THREE.MeshStandardMaterial({ map: weave(), color: arg, roughness: 0.75, metalness: 0.0 }); break;
    case 'leather': m = new THREE.MeshStandardMaterial({ map: leatherGrain(), color: arg, roughness: 0.42 }); break;
    case 'steel': m = new THREE.MeshStandardMaterial({ map: brushed(), roughness: 0.4, metalness: 0.85 }); break;
    case 'chrome': m = new THREE.MeshStandardMaterial({ color: 0xe6eaed, roughness: 0.08, metalness: 1 }); break;
    case 'brass': m = new THREE.MeshStandardMaterial({ color: 0xc19a46, roughness: 0.28, metalness: 0.9 }); break;
    case 'ceramic': m = new THREE.MeshStandardMaterial({ color: 0xf8f7f3, roughness: 0.3, metalness: 0.0 }); break;
    case 'stone': m = new THREE.MeshStandardMaterial({ color: arg, roughness: 0.22, metalness: 0.05 }); break;
    case 'glass': m = new THREE.MeshStandardMaterial({ color: 0xcfe6ee, roughness: 0.03, metalness: 0.0, transparent: true, opacity: 0.28, depthWrite: false }); break;
    case 'mirror': m = new THREE.MeshStandardMaterial({ color: 0xdfe8ec, roughness: 0.02, metalness: 1 }); break;
    case 'leaf': m = new THREE.MeshStandardMaterial({ color: arg || '#3f7a4a', roughness: 0.7, side: THREE.DoubleSide }); break;
    case 'terracotta': m = new THREE.MeshStandardMaterial({ color: 0xb8643f, roughness: 0.85 }); break;
    case 'soil': m = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 1 }); break;
    case 'shade': m = new THREE.MeshStandardMaterial({ color: 0xfff1d4, emissive: 0xffd9a0, emissiveIntensity: 0.7, roughness: 0.9, side: THREE.DoubleSide }); break;
    case 'plain': m = new THREE.MeshStandardMaterial({ color: arg, roughness: 0.7 }); break;
    case 'gloss': m = new THREE.MeshStandardMaterial({ color: arg, roughness: 0.4, metalness: 0.05 }); break;
    case 'black': m = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.25, metalness: 0.3 }); break;
    case 'doorLeaf': m = new THREE.MeshStandardMaterial({ map: tileTex('doorFlush'), roughness: 0.4 }); break;
    case 'doorDark': m = new THREE.MeshStandardMaterial({ map: tileTex('doorFlushDark'), roughness: 0.35, metalness: 0.2 }); break;
    case 'paint': m = new THREE.MeshStandardMaterial({ map: paintTex(arg), roughness: 0.9 }); break;
    case 'handle': m = new THREE.MeshStandardMaterial({ color: 0x17191c, roughness: 0.35, metalness: 0.6 }); break;
    case 'rug': m = new THREE.MeshStandardMaterial({ map: rugTex(arg), roughness: 1 }); break;
    case 'curtain': m = new THREE.MeshStandardMaterial({ map: curtainTex(arg), roughness: 0.95, side: THREE.DoubleSide }); break;
    case 'sheer': m = new THREE.MeshStandardMaterial({ color: 0xf6f1e6, roughness: 1, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }); break;
    case 'canvas': m = new THREE.MeshStandardMaterial({ map: paintingTex(arg), roughness: 0.8 }); break;
    case 'tile': m = new THREE.MeshStandardMaterial({ map: tileTex(arg), roughness: arg.startsWith('floor') || arg === 'checker' ? 0.55 : 0.5 }); break;
    case 'paper': m = new THREE.MeshStandardMaterial({ map: wallpaperTex(arg), roughness: 0.75 }); break;
    default: throw new Error('нет материала ' + key);
  }
  cache.set('m:' + key, shared(m));
  return m;
}

// Ковёр: однотонный низкий ворс с тонкой каймой
function rugTex(color) {
  return tex('rug:' + color, 256, 1, (g, S) => {
    const r = rng('rug' + color);
    g.fillStyle = color;
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 4000; i++) { // ворс
      g.fillStyle = r.chance(0.5) ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
      g.fillRect(r.next() * S, r.next() * S, 1.5, 1.5);
    }
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 3;
    g.strokeRect(10, 10, S - 20, S - 20);
  });
}

// Краска стен: ровный цвет с едва заметной фактурой
function paintTex(hex) {
  return tex('paint:' + hex, 256, 1.2, (g, S) => {
    const r = rng('paint' + hex);
    g.fillStyle = hex;
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 3000; i++) {
      g.fillStyle = r.chance(0.5) ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.025)';
      g.fillRect(r.next() * S, r.next() * S, 2, 2);
    }
  });
}

// Складки штор: мягкие вертикальные тени (лён)
function curtainTex(color) {
  return tex('curtain:' + color, 128, 0.5, (g, S) => {
    g.fillStyle = color;
    g.fillRect(0, 0, S, S);
    for (let x = 0; x < S; x += 16) {
      const grd = g.createLinearGradient(x, 0, x + 16, 0);
      grd.addColorStop(0, 'rgba(0,0,0,0.12)');
      grd.addColorStop(0.5, 'rgba(255,255,255,0.12)');
      grd.addColorStop(1, 'rgba(0,0,0,0.12)');
      g.fillStyle = grd;
      g.fillRect(x, 0, 16, S);
    }
  });
}

// Картина: геометрическая абстракция (круги, полосы, плоскости) в приглушённой гамме.
// Семян немного (apartment3d берёт seed по модулю), поэтому кэш картин ограничен.
function paintingTex(seed) {
  return tex('painting:' + seed, 256, 1, (g, S) => {
    const r = rng('paint' + seed);
    const kind = r.int(0, 2);
    const ink = ['#1f2a33', '#c9a46a', '#5f7a86', '#22a3b8', '#d9d4cc', '#8a8f94', '#b85c38'];
    g.fillStyle = r.pick(['#ecebe7', '#e3e6e8', '#1d232b', '#f2efe9']);
    g.fillRect(0, 0, S, S);
    g.globalAlpha = 0.85;
    if (kind === 0) { // круги
      for (let i = 0; i < 3; i++) {
        g.fillStyle = r.pick(ink);
        g.beginPath();
        g.arc(S * (0.25 + r.next() * 0.5), S * (0.25 + r.next() * 0.5), S * (0.12 + r.next() * 0.22), 0, Math.PI * 2);
        g.fill();
      }
    } else if (kind === 1) { // полосы
      for (let i = 0; i < 5; i++) {
        g.fillStyle = r.pick(ink);
        g.fillRect(0, r.next() * S, S, 6 + r.next() * 40);
      }
    } else { // плоскости и голубая линия
      for (let i = 0; i < 4; i++) {
        g.fillStyle = r.pick(ink);
        g.fillRect(r.next() * S * 0.6, r.next() * S * 0.6, 40 + r.next() * 120, 40 + r.next() * 120);
      }
      g.globalAlpha = 1;
      g.strokeStyle = '#22a3b8';
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(0, S * r.next()); g.lineTo(S, S * r.next()); g.stroke();
    }
    g.globalAlpha = 1;
  });
}

// ---------- Составной материал стены: низ — кафель, верх — обои ----------
// splitY — высота границы над полом (м). Работает для плит, у которых локальный y — высота над полом.
export function splitWallMaterial(upperKey, lowerTile, splitY, borderHex = '#b4a58a') {
  const key = `split:${upperKey}:${lowerTile}:${splitY}`;
  if (cache.has('m:' + key)) return cache.get('m:' + key);
  const upper = upperKey.startsWith('tile:') ? tileTex(upperKey.slice(5))
    : upperKey.startsWith('paint:') ? paintTex(upperKey.slice(6)) : wallpaperTex(upperKey);
  const lower = tileTex(lowerTile);
  const m = new THREE.MeshStandardMaterial({ map: upper, roughness: 0.75 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.lowerMap = { value: lower };
    shader.uniforms.uSplit = { value: splitY };
    shader.uniforms.uLowerScale = { value: new THREE.Vector2(lower.repeat.x / upper.repeat.x, lower.repeat.y / upper.repeat.y) };
    shader.uniforms.uBorder = { value: new THREE.Color(borderHex) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vLocalY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocalY = position.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLocalY;\nuniform sampler2D lowerMap;\nuniform float uSplit;\nuniform vec2 uLowerScale;\nuniform vec3 uBorder;')
      .replace('#include <map_fragment>', `
        vec4 sampledDiffuseColor = texture2D( map, vMapUv );
        vec4 lowerColor = texture2D( lowerMap, vMapUv * uLowerScale );
        float up = smoothstep( uSplit - 0.004, uSplit + 0.004, vLocalY );
        sampledDiffuseColor = mix( lowerColor, sampledDiffuseColor, up );
        float band = 1.0 - smoothstep( 0.0, 0.03, abs( vLocalY - uSplit - 0.01 ) );
        sampledDiffuseColor.rgb = mix( sampledDiffuseColor.rgb, uBorder, band * 0.9 );
        diffuseColor *= sampledDiffuseColor;`);
  };
  m.customProgramCacheKey = () => 'splitwall';
  cache.set('m:' + key, shared(m));
  return m;
}
