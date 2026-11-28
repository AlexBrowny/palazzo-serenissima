const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const CATALOG = path.join(__dirname, 'catalog.json');

app.use(express.static(path.join(__dirname, 'public')));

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

app.listen(PORT, () => {
  console.log(`Планировщик комнаты: http://localhost:${PORT}`);
});
