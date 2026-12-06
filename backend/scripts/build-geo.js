// One-off builder for app/data/geo.json: Budapest postcode centroids and cinema coordinates.
// Source: OpenStreetMap via Nominatim (data © OpenStreetMap contributors, ODbL 1.0).
// The postcode list comes from GeoNames (CC BY 4.0); its own coordinates are not used,
// because every Budapest code there sits on the same city-centre point.
// Usage: node backend/scripts/build-geo.js <path to GeoNames HU.txt>
// Nominatim policy: max 1 request/second, identifying User-Agent; this script waits 1.2 s.
import fs from 'node:fs';
import { UA } from '../src/scrapers/core.js';

// Each query must return an OSM object in the expected district; checked below.
const CINEMAS = {
  'cc-arena': ['Cinema City Aréna, Budapest', 'VIII. kerület'],
  'cc-westend': ['Cinema City WestEnd, Budapest', 'VI. kerület'],
  'cc-allee': ['Cinema City Allee, Budapest', 'XI. kerület'],
  mom: ['Cinema MOM, Budapest', 'XII. kerület'],
  etele: ['ETELE Cinema, Budapest', 'XI. kerület'],
  gobuda: ['GOBUDA Mall, Budapest', 'III. kerület'],
  puskin: ['Puskin mozi, Budapest', 'V. kerület'],
  muvesz: ['Művész artmozi, Budapest', 'VI. kerület'],
  toldi: ['Toldi mozi, Budapest', 'V. kerület'],
  taban: ['Tabán mozi, Budapest', 'I. kerület'],
  kino: ['Kino Cafe, Budapest', 'XIII. kerület'],
  urania: ['Uránia Nemzeti Filmszínház, Budapest', 'VIII. kerület'],
  bem: ['Bem mozi, Budapest', 'II. kerület'],
  cirko: ['Cirko-Gejzír, Budapest', 'V. kerület'],
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function nominatim(params) {
  await sleep(1200);
  const u = new URL('https://nominatim.openstreetmap.org/search');
  for (const [k, v] of Object.entries({ format: 'jsonv2', countrycodes: 'hu', limit: '1', ...params })) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { 'user-agent': UA } });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${u}`);
  return (await r.json())[0] ?? null;
}
const round = (x) => Math.round(Number(x) * 1e5) / 1e5;

const src = process.argv[2];
if (!src) { console.error('usage: build-geo.js <GeoNames HU.txt>'); process.exit(1); }
const codes = [...new Set(fs.readFileSync(src, 'utf8').split('\n').map((l) => l.split('\t'))
  .filter((f) => f[2] === 'Budapest' && /^1\d{3}$/.test(f[1])).map((f) => f[1]))].sort();

const postcodes = {}, missing = [];
for (const pc of codes) {
  const r = await nominatim({ postalcode: pc });
  if (r && r.addresstype === 'postcode' && r.display_name.includes('Budapest')) postcodes[pc] = [round(r.lat), round(r.lon)];
  else missing.push(pc);
}

const cinemas = {}, rejected = {};
for (const [id, [q, district]] of Object.entries(CINEMAS)) {
  const r = await nominatim({ q });
  if (r && r.display_name.includes(district)) cinemas[id] = { lat: round(r.lat), lon: round(r.lon), osm: `${r.osm_type}/${r.osm_id}`, match: r.display_name };
  else rejected[id] = r ? r.display_name : 'no result';
}

const out = {
  generatedAt: new Date().toISOString(),
  attribution: 'Koordináták: © OpenStreetMap közreműködői (ODbL 1.0); irányítószám-lista: GeoNames (CC BY 4.0)',
  postcodes, missingPostcodes: missing, cinemas, rejectedCinemas: rejected,
};
fs.writeFileSync(new URL('../../app/data/geo.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(`postcodes ${Object.keys(postcodes).length}/${codes.length}, missing ${missing.join(',') || '-'}`);
for (const [id, c] of Object.entries(cinemas)) console.log('OK ', id, c.match.slice(0, 100));
for (const [id, m] of Object.entries(rejected)) console.log('REJ', id, m.slice(0, 100));
