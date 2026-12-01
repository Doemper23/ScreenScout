// Full-price ("teljes árú") ticket discovery from each cinema's own price and FAQ pages.
//
// Rule (per product owner): always report the full-price ticket. If the page does not call
// any ticket "teljes árú" but names exactly one ordinary price (e.g. "Alapár", "normál mozijegy"),
// that one is used (rule: 'only'). Nothing is estimated: no match -> no price.
//
// Every cinema lists the pages to read; candidates from several pages are reconciled:
// the dedicated price page wins over the FAQ, and a disagreement is recorded in `conflicts`.

import { StructureChangedError, decodeHtml, stripTags, budapestDate } from './core.js';

const NUM = '(\\d{1,2}[ .\\u00a0]?\\d{3})';
export const hufNum = (s) => Number(String(s).replace(/\D/g, ''));

const MONTHS = { január: 1, február: 2, március: 3, április: 4, május: 5, június: 6, július: 7, augusztus: 8, szeptember: 9, október: 10, november: 11, december: 12 };
const pad = (n) => String(n).padStart(2, '0');

/** Last "valid from" date mentioned in the 160 characters before `index` (or right after it). */
export function findValidFrom(text, index) {
  const win = text.slice(Math.max(0, index - 160), index + 80);
  let last = null;
  for (const m of win.matchAll(/(\d{4})\.\s*(január|február|március|április|május|június|július|augusztus|szeptember|október|november|december)\s*(\d{1,2})\.?\s*-?\s*t[őo]l/gi)) last = `${m[1]}-${pad(MONTHS[m[2].toLowerCase()])}-${pad(+m[3])}`;
  for (const m of win.matchAll(/(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?\s*-?\s*t[őo]l/gi)) last = `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  return last;
}

/**
 * Find the full-price ticket in plain text.
 * @returns {{huf:number,label:string,rule:'full'|'only',validFrom:string|null}|null}
 */
export function extractFullPrice(text) {
  let m = new RegExp(`(teljes\\s*árú\\s*(?:mozi)?jegy)[^\\d]{0,14}${NUM}\\s*(?:Ft|forint)`, 'i').exec(text);
  if (m) return { huf: hufNum(m[2]), label: 'Teljes árú jegy', rule: 'full', validFrom: findValidFrom(text, m.index) };
  m = new RegExp(`(alapár|normál\\s*(?:mozi)?jegy)[^\\d]{0,14}${NUM}\\s*(?:Ft|forint)`, 'i').exec(text);
  if (m) {
    const label = m[1].replace(/\s+/g, ' ');
    return { huf: hufNum(m[2]), label: label[0].toUpperCase() + label.slice(1), rule: 'only', validFrom: findValidFrom(text, m.index) };
  }
  return null;
}

/** Visible text of an HTML page (or of an HTML fragment): script/style blocks dropped one by one. */
function plain(html) {
  const b = html.search(/<body\b/i);
  if (b > 0) html = html.slice(b); // head sections hold conditional comments that confuse comment stripping
  html = html.replace(/<!--[\s\S]*?-->/g, ' '); // comments first: commented-out <script> blocks would otherwise swallow real content
  let out = '', i = 0;
  const lower = html.toLowerCase();
  while (i < html.length) {
    const m = /<(script|style)\b/.exec(lower.slice(i));
    if (!m) { out += html.slice(i); break; }
    out += html.slice(i, i + m.index);
    const end = lower.indexOf(`</${m[1]}>`, i + m.index);
    i = end < 0 ? i + m.index + m[0].length : end + m[1].length + 3;
  }
  return stripTags(out);
}

/** Pannónia price table rows: [{label, validFrom, huf}] */
export function parsePannoniaPriceTable(html) {
  const rows = [...html.matchAll(/<tr>\s*<td><strong>([^<]+)<\/strong>[\s\S]*?<td class="nowrap text-right"><strong>([\d  ]+)\s*Ft<\/strong>/g)];
  if (!rows.length) throw new StructureChangedError('prices: no price table rows');
  return rows.map((m) => {
    const raw = decodeHtml(m[1]).trim();
    const from = raw.match(/(\d{4})\.(\d{2})\.(\d{2})\.?\s*-?\s*t[őo]l/i);
    return { label: raw.replace(/\s*-?\s*\d{4}\.\d{2}\.\d{2}\.?\s*-?\s*t[őo]l/i, '').trim(), validFrom: from ? `${from[1]}-${from[2]}-${from[3]}` : null, huf: hufNum(m[2]) };
  });
}

// ------------------------------------------------------------------ per-cinema page lists
// kind 'price' = dedicated price page, 'faq' = FAQ. `candidates(raw)` returns [{huf,label,rule,validFrom,extra?}].
const textCandidates = (raw) => { const c = extractFullPrice(plain(raw)); return c ? [c] : []; };

export const PRICE_SOURCES = {
  etele: [{
    kind: 'faq', url: 'https://api.etelecinema.hu/api/v1/faq',
    candidates(raw) {
      const items = JSON.parse(raw).data ?? [];
      const item = items.find((i) => /mennyibe kerül/i.test(i.title)) ?? null;
      if (!item) return [];
      const text = plain(item.content);
      const c = extractFullPrice(text);
      if (!c) return [];
      const num = (re) => { const m = re.exec(text); return m ? hufNum(m[1]) : null; };
      c.extra = {
        kidsHuf: num(new RegExp(`KIDS[^\\d]{0,60}${NUM}\\s*Ft`, 'i')),
        premiumHuf: num(new RegExp(`PREMIUM[^\\d]{0,40}${NUM}\\s*Ft`, 'i')),
      };
      return [c];
    },
  }],
  gobuda: [{ kind: 'price', url: 'https://gobudamozi.hu/jegyarak', candidates: pannoniaCandidates }],
  mom: [{ kind: 'price', url: 'https://cinemamom.hu/jegyarak', candidates: pannoniaCandidates }],
  urania: [
    { kind: 'price', url: 'https://urania-nf.hu/jegyek', candidates: textCandidates },
    { kind: 'faq', url: 'https://urania-nf.hu/gyik', candidates: textCandidates },
  ],
  cirko: [
    { kind: 'price', url: 'https://www.cirkogejzir.hu/jegyinfo/', encoding: 'iso-8859-2', candidates: textCandidates },
  ],
};

function pannoniaCandidates(raw) {
  return parsePannoniaPriceTable(raw)
    .filter((r) => /^teljes árú jegy$/i.test(r.label))
    .map((r) => ({ huf: r.huf, label: 'Teljes árú jegy', rule: 'full', validFrom: r.validFrom }));
}

/**
 * Read every page of a cinema and reconcile. Never throws for a missing price: returns a status.
 * @returns {Promise<{status:'ok'|'not_found'|'error', price?:object, error?:string}>}
 */
export async function discoverCinemaPrice(cinemaId, { fetchText, now = new Date() }) {
  const sources = PRICE_SOURCES[cinemaId];
  if (!sources) return { status: 'not_found', error: 'no price pages configured' };
  const found = [];
  const errors = [];
  for (const src of sources) {
    try {
      const raw = await fetchText(src.url, src.encoding ? { encoding: src.encoding } : {});
      for (const c of src.candidates(raw)) found.push({ ...c, kind: src.kind, sourceUrl: src.url });
    } catch (e) { errors.push(`${src.url}: ${e.message}`); }
  }
  if (!found.length) return { status: errors.length ? 'error' : 'not_found', error: errors.join('; ') || 'no full price found on the price/FAQ pages' };

  // Among a page's dated candidates take the newest one already valid; undated ones count as always valid.
  const today = budapestDate(now);
  const byPage = new Map();
  for (const c of found) (byPage.get(c.sourceUrl) ?? byPage.set(c.sourceUrl, []).get(c.sourceUrl)).push(c);
  const perPage = [...byPage.values()].map((list) => {
    const valid = list.filter((c) => !c.validFrom || c.validFrom <= today).sort((a, b) => (b.validFrom ?? '').localeCompare(a.validFrom ?? ''));
    return valid[0] ?? null;
  }).filter(Boolean);
  if (!perPage.length) return { status: 'not_found', error: 'only prices valid from a future date were found' };

  const primary = perPage.find((c) => c.kind === 'price') ?? perPage[0];
  const conflicts = perPage.filter((c) => c !== primary && c.huf !== primary.huf).map((c) => ({ huf: c.huf, label: c.label, sourceUrl: c.sourceUrl }));
  // All dated alternatives (later price changes) are kept for transparency.
  const upcoming = found.filter((c) => c.validFrom && c.validFrom > today && c.sourceUrl === primary.sourceUrl).map((c) => ({ huf: c.huf, validFrom: c.validFrom }));
  return { status: 'ok', price: { huf: primary.huf, label: primary.label, rule: primary.rule, validFrom: primary.validFrom ?? null, sourceUrl: primary.sourceUrl, sourceKind: primary.kind, ...(primary.extra ? { extra: primary.extra } : {}), ...(conflicts.length ? { conflicts } : {}), ...(upcoming.length ? { upcoming } : {}) } };
}

// ------------------------------------------------------------------ per-show price
const SPECIAL_URANIA = /met(ropolitan)? opera|nt live|national theatre|royal (ballet|opera)|exhibition on screen/i;

/**
 * Headline price for one showtime. Show-level data (Pannónia order page) wins; otherwise the cinema-level price.
 * @returns {{huf:number,label:string,basis:'show'|'cinema',note?:string}|null}
 */
export function priceForShow(show, cinema) {
  // 1. price stated for this very screening
  if (show.prices?.length) {
    const full = show.prices.find((p) => p.type === 'full' && !p.validFrom) ?? show.prices.find((p) => p.type === 'full');
    if (full) return { huf: full.huf, label: full.label, basis: 'show' };
    if (show.prices.length === 1) return { huf: show.prices[0].huf, label: show.prices[0].label, basis: 'show', note: 'only' };
    return null; // several non-full categories: no "the" price, not guessed
  }
  const p = cinema?.price;
  if (!p) return null;
  const day = show.startsAt.slice(0, 10);
  if (p.validFrom && p.validFrom > day) return null;
  const base = { huf: p.huf, label: p.label, basis: 'cinema' };

  if (show.cinemaId === 'etele') {
    const feat = show.extra?.screenFeature ?? '';
    const hallNo = Number(String(show.hall ?? '').match(/\d+/)?.[0]);
    if (/kid/i.test(feat)) return p.extra?.kidsHuf ? { huf: p.extra.kidsHuf, label: 'KIDS termi jegy', basis: 'cinema' } : null;
    if (hallNo === 11 || hallNo === 12) return p.extra?.premiumHuf ? { huf: p.extra.premiumHuf, label: 'Premium jegy', basis: 'cinema' } : null; // FAQ: Premium = 11. és 12. terem
    if (/premium/i.test(feat)) return null; // other halls with premium seats: price not stated on the site
    return base;
  }
  if (show.cinemaId === 'urania' && SPECIAL_URANIA.test(show.rawTitle)) return null; // special series have their own price list
  if (show.cinemaId === 'cirko') return { ...base, note: 'Hétfő–kedd kedvezményes nap: 2500 Ft (ünnepnapok és rendezvények kivételével)' };
  return base;
}
