#!/usr/bin/env node
// Usage: node backend/scripts/scrape.js   (writes app/data/showtimes.json)
// The file is rewritten only when something other than run timestamps changed,
// so "lastRunAt" means: the last run that changed the data.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFetcher } from '../src/scrapers/http.js';
import { runAll, sameContent } from '../src/run.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = resolve(root, 'app/data/showtimes.json');
const CACHE = resolve(root, 'backend/cache/pannonia-orders.json');
const FILM_CACHE = resolve(root, 'backend/cache/films.json');

const readJson = async (p, d) => { try { return JSON.parse(await readFile(p, 'utf8')); } catch { return d; } };

const previous = await readJson(OUT, null);
const cache = await readJson(CACHE, {});
// pre-2026-12 format was one flat orderId map shared by both sites; it is now keyed by cinema id
for (const k of Object.keys(cache)) if (/^\d+$/.test(k)) delete cache[k];
const filmCache = await readJson(FILM_CACHE, {});
const doc = await runAll({ fetchText: createFetcher({ delayMs: 1000 }), previous, detailCache: cache, filmCache, log: (m) => console.log(m) });

await mkdir(dirname(CACHE), { recursive: true });
await writeFile(CACHE, JSON.stringify(cache, null, 1) + '\n');
await writeFile(FILM_CACHE, JSON.stringify(filmCache, null, 1) + '\n');
if (sameContent(previous, doc)) {
  console.log('No data change; showtimes.json left untouched.');
} else {
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(doc, null, 1) + '\n');
  console.log(`Wrote ${OUT} (${doc.showtimes.length} showtimes).`);
}
