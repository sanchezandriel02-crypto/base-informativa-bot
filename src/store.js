// Registro de ítems ya publicados, para no duplicar.
// Archivo: data/seen.json  { "<clave>": "<ISO fecha en que se vio>", ... }
// Clave = enlace del ítem (o guid si no hay enlace). Se podan entradas de más de 7 días.
const fs = require('fs');
const path = require('path');

const SEEN_PATH = path.join(__dirname, '..', 'data', 'seen.json');
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 2000;

function load() {
  try {
    const raw = fs.readFileSync(SEEN_PATH, 'utf8');
    const data = JSON.parse(raw);
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

function save(seen) {
  fs.mkdirSync(path.dirname(SEEN_PATH), { recursive: true });
  fs.writeFileSync(SEEN_PATH, JSON.stringify(seen, null, 2));
}

function prune(seen) {
  const now = Date.now();
  const keys = Object.keys(seen);
  for (const k of keys) {
    const t = Date.parse(seen[k]);
    if (!t || now - t > MAX_AGE_MS) delete seen[k];
  }
  const remaining = Object.keys(seen).sort((a, b) => Date.parse(seen[a]) - Date.parse(seen[b]));
  while (remaining.length > MAX_ENTRIES) delete seen[remaining.shift()];
  return seen;
}

function keyOf(item) {
  return (item.link || item.guid || item.title || '').trim();
}

module.exports = { load, save, prune, keyOf, SEEN_PATH };
