// Runs every adapter and builds the document written to app/data/showtimes.json.

import { CINEMAS } from './scrapers/registry.js';
import { StructureChangedError, dedupe } from './scrapers/core.js';
import { discoverCinemaPrice, priceForShow } from './scrapers/prices.js';

/**
 * @param {object} o { fetchText, now, previous, detailCache, cinemas }
 * @returns {Promise<object>} the showtimes document
 */
export async function runAll({ fetchText, now = new Date(), previous = null, detailCache = {}, cinemas = CINEMAS, log = () => {} }) {
  const runAt = now.toISOString();
  const status = {};
  const showtimes = [];

  for (const c of cinemas) {
    const prev = previous?.cinemas?.[c.id] ?? {};
    const base = { name: c.name, website: c.website, lastRunAt: runAt, lastSuccessAt: prev.lastSuccessAt ?? null };
    if (!c.adapter) {
      status[c.id] = { ...base, status: 'disabled', disabledBy: c.disabled, reason: c.reason, count: 0 };
      continue;
    }
    try {
      const list = dedupe(await c.adapter.scrape({ fetchText, now, detailCache }));
      const pr = await discoverCinemaPrice(c.id, { fetchText, now });
      status[c.id] = { ...base, status: 'ok', count: list.length, lastSuccessAt: runAt, priceStatus: pr.status, ...(pr.price ? { price: pr.price } : {}), ...(pr.error ? { priceError: pr.error.slice(0, 300) } : {}) };
      for (const s of list) { const p = priceForShow(s, status[c.id]); s.price = p; }
      showtimes.push(...list);
      log(`${c.id}: price ${pr.status}${pr.price ? ' ' + pr.price.huf + ' Ft' : ''}`);
      log(`${c.id}: ok (${list.length})`);
    } catch (e) {
      const sc = e instanceof StructureChangedError;
      status[c.id] = { ...base, status: sc ? 'structure_changed' : 'error', count: 0, error: String(e.message).slice(0, 300) };
      log(`${c.id}: ${status[c.id].status} - ${e.message}`);
    }
  }

  showtimes.sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.cinemaId.localeCompare(b.cinemaId));
  return { schema: 1, generatedAt: runAt, timezone: 'Europe/Budapest', cinemas: status, showtimes };
}

/** True when two documents differ in anything but run timestamps. */
export function sameContent(a, b) {
  if (!a || !b) return false;
  const strip = (d) => JSON.stringify({
    cinemas: Object.fromEntries(Object.entries(d.cinemas).map(([k, v]) => [k, { ...v, lastRunAt: undefined, lastSuccessAt: undefined }])),
    showtimes: d.showtimes,
  });
  return strip(a) === strip(b);
}
