// Shared building blocks for all cinema adapters.
//
// Every adapter exports `async scrape({ fetchText, now })` and returns an array
// of Showtime objects (see makeShowtime). Adapters never guess: a field the
// source does not state stays null.

import { parseTitle } from '../titleParser.js';

export const UA = 'MoziScannerBot/0.1 (+https://github.com/doemper23/screenscout; showtime aggregator, obeys robots.txt)';
export const TZ = 'Europe/Budapest';

export class StructureChangedError extends Error {
  constructor(message) { super(message); this.name = 'StructureChangedError'; }
}

/** Offset (minutes east of UTC) of Europe/Budapest at the given UTC instant. */
function tzOffsetMinutes(utcMs) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]),
  );
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - utcMs) / 60000);
}

/** "2026-12-01", "17:30" (Budapest wall clock) -> "2026-12-01T17:30:00+01:00". */
export function budapestIso(date, time) {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let off = tzOffsetMinutes(guess);
  let t = guess - off * 60000;
  const off2 = tzOffsetMinutes(t);
  if (off2 !== off) { off = off2; t = guess - off * 60000; }
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date}T${pad(h)}:${pad(mi)}:00${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

/** Today's date (YYYY-MM-DD) in Budapest for a given instant. */
export function budapestDate(now = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(now).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}`;
}

export function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function decodeHtml(s) {
  return String(s)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}
export const stripTags = (s) => decodeHtml(String(s).replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

const LANGS = new Set(['OV', 'DUB', 'SUB-EN', 'HU']);

/**
 * Build the common showtime record. `lang` / `formats` given by the adapter come
 * from structured source fields and win over what titleParser finds in the raw title.
 */
export function makeShowtime({
  cinemaId, sourceId, rawTitle, startsAt, hall = null, lang = null, formats = [],
  bookingUrl = null, soldOut = null, prices = null, extra = null, film = null,
}) {
  if (!cinemaId || !sourceId || !rawTitle || !startsAt) throw new Error('showtime: missing required field');
  if (lang != null && !LANGS.has(lang)) throw new Error(`showtime: bad lang ${lang}`);
  const parsed = parseTitle(rawTitle);
  const fmts = [...new Set([...formats, ...parsed.formats])];
  return {
    id: `${cinemaId}:${sourceId}`,
    cinemaId,
    rawTitle: String(rawTitle).trim(),
    title: parsed.title || String(rawTitle).trim(),
    startsAt,
    hall: hall == null ? null : String(hall),
    lang: lang ?? parsed.lang ?? null,
    formats: fmts,
    bookingUrl,
    soldOut,
    prices,
    ...(parsed.tags.length ? { tags: parsed.tags } : {}),
    ...(extra ? { extra } : {}),
    ...(film ? { film } : {}),
  };
}

/** Fixed-window de-duplication on the (cinema, source id) key; keeps first occurrence. */
export function dedupe(list) {
  const seen = new Set();
  return list.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
}
