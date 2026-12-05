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
  const layout = building.layoutOf(flat.id);
  if (!furnitureCache.has(flat.id)) furnitureCache.set(flat.id, Furnish.furnish(layout, catalog, config.seed));
  res.json({ flat, layout, items: furnitureCache.get(flat.id), ceiling: config.ceiling });
});

// Этаж: квартиры с планировками (без мебели)
app.get('/api/floors/:n', (req, res) => {
  const floor = building.floors.find((f) => String(f.n) === req.params.n);
  if (!floor) return res.status(404).json({ error: 'floor not found' });
  res.json({
    floor,
    flats: floor.flats.map((id) => ({ flat: building.flat(id), layout: building.layoutOf(id) })),
  });
});

app.get('/api/parking', (req, res) => {
  res.json(parking);
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`${config.name.ru}: http://localhost:${PORT}`);
  });
}

module.exports = app;
