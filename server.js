const express = require('express');
const fs = require('fs');
const path = require('path');
const Building = require('./public/js/building.js');
const Furnish = require('./public/js/furnish.js');

const app = express();
const PORT = process.env.PORT || 3000;
const CATALOG = path.join(__dirname, 'catalog.json');

app.use(express.static(path.join(__dirname, 'public')));
// Three.js из локального node_modules: без CDN и интернета
app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules', 'three')));

// Дом и парковка считаются один раз при старте: планировки зависят только от building.json
const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'building.json'), 'utf8'));
const catalog = JSON.parse(fs.readFileSync(CATALOG, 'utf8'));
const building = Building.buildBuilding(config);
const parking = Building.buildParking(config);
const furnitureCache = new Map();
const parkingCache = new Map();

// Мебель квартиры: variant — вариант расстановки (0 — основной)
function itemsOf(id, variant) {
  const key = `${id}#${variant}`;
  if (!furnitureCache.has(key)) {
    if (furnitureCache.size > 600) furnitureCache.clear();
    furnitureCache.set(key, Furnish.furnish(building.layoutOf(id), catalog, config.seed, variant));
  }
  return furnitureCache.get(key);
}
const readVariant = (q) => {
  const v = Number.parseInt(q, 10);
  return Number.isFinite(v) && v >= 0 ? v : 0;
};

app.get('/api/catalog', (req, res) => {
  fs.readFile(CATALOG, 'utf8', (err, text) => {
    if (err) return res.status(500).json({ error: 'catalog read error' });
    try {
      res.json(JSON.parse(text));
    } catch (e) {
      res.status(500).json({ error: 'catalog parse error' });
    }
  });
});

// Сводка: этажи и квартиры без полных планировок
app.get('/api/building', (req, res) => {
  res.json(building.summary());
});

// Квартира целиком: планировка и мебель
app.get('/api/apartments/:id', (req, res) => {
  const flat = building.flat(req.params.id);
  if (!flat) return res.status(404).json({ error: 'apartment not found' });
  const variant = readVariant(req.query.variant);
  res.json({ flat, layout: building.layoutOf(flat.id), items: itemsOf(flat.id, variant), variant, ceiling: config.ceiling });
});

// Этаж: квартиры с планировками (без мебели)
app.get('/api/floors/:n', (req, res) => {
  const floor = building.floors.find((f) => String(f.n) === req.params.n);
  if (!floor) return res.status(404).json({ error: 'floor not found' });
  const withItems = req.query.items === '1';
  res.json({
    floor,
    ceiling: config.ceiling,
    flats: floor.flats.map((id) => ({
      flat: building.flat(id),
      layout: building.layoutOf(id),
      ...(withItems ? { items: itemsOf(id, 0), variant: 0 } : {}),
    })),
  });
});

// Парковка: variant — вариант случайной расстановки машин
app.get('/api/parking', (req, res) => {
  const variant = readVariant(req.query.variant);
  if (!parkingCache.has(variant)) {
    if (parkingCache.size > 50) parkingCache.clear();
    parkingCache.set(variant, variant === 0 ? parking : Building.buildParking(config, variant));
  }
  res.json(parkingCache.get(variant));
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`${config.name.ru}: http://localhost:${PORT}`);
  });
}

module.exports = app;
