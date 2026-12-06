// GOBUDA Mozi and Cinema MOM run the same site software (Pannónia Movie Kft.).
//   /                   -> day tabs (data-date) + <div class="day tab-N"> with movie boxes and
//                          <div class="movie-time"><a href="jegyrendeles/<id>">…<em>HH:MM</em>
//   /jegyrendeles/<id>  -> order page: language line, start + hall, ticket prices (HUF, incl. current price list)
// Order pages never change for a given id, so details are cached by the runner (see detailCache).

import { StructureChangedError, budapestIso, decodeHtml, makeShowtime, stripTags } from './core.js';
import { cachedDetail, normAge, parseRuntime } from '../films.js';

const FORMAT_WORDS = [[/INFINITY VISION/i, 'INFINITY VISION'], [/\b3D\b/, '3D'], [/\bIMAX\b/i, 'IMAX']];

export function parseListing(html) {
  const tabs = [...html.matchAll(/<div class="swiper-slide" data-tab="(\d+)" data-date="([^"]+)">/g)];
  if (!tabs.length) throw new StructureChangedError('pannonia: no day tabs on the home page');
  const dateByTab = Object.fromEntries(tabs.map((m) => [m[1], m[2]]));
  const days = [...html.matchAll(/<div class="day tab-(\d+)[^"]*">/g)];
  if (!days.length) throw new StructureChangedError('pannonia: no day blocks on the home page');
  const out = [];
  days.forEach((d, i) => {
    const date = dateByTab[d[1]];
    if (date === undefined) throw new StructureChangedError(`pannonia: tab ${d[1]} has no date`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return; // "musorlista" = the plain film list, not a day
    const body = html.slice(d.index, i + 1 < days.length ? days[i + 1].index : html.indexOf('<script', d.index));
    for (const box of body.split('<div class="movie-box">').slice(1)) {
      const title = box.match(/<div class="title"><a href="([^"]+)">([\s\S]*?)<\/a><\/div>/);
      if (!title) throw new StructureChangedError('pannonia: movie-box without title');
      for (const t of box.matchAll(/<a href="jegyrendeles\/(\d+)"><span class="time"><em>(\d{1,2}:\d{2})<\/em>/g)) {
        out.push({ orderId: t[1], rawTitle: stripTags(title[2]), filmPath: title[1], startsAt: budapestIso(date, t[2].padStart(5, '0')) });
      }
    }
  });
  return out;
}

function langFromLine(line) {
  const l = line.toLowerCase();
  if (l.startsWith('szinkroniz')) return 'DUB';
  if (l.startsWith('magyar nyelv')) return 'HU';
  if (l.startsWith('feliratos') || l.startsWith('eredeti nyelv')) return 'OV';
  return null;
}

/** "Teljes árú jegy - 2026.12.10-től" -> { type: 'full', label: 'Teljes árú jegy', validFrom: '2026-12-10', huf, feeHuf } */
function priceRow(label, huf, feeHuf) {
  const from = label.match(/[-–]?\s*(\d{4})\.(\d{2})\.(\d{2})\.?\s*-?\s*t[őo]l/i);
  const clean = label.replace(/\s*[-–]?\s*\d{4}\.\d{2}\.\d{2}\.?\s*-?\s*t[őo]l/i, '').trim();
  const type = /^teljes árú jegy$/i.test(clean) ? 'full' : /^kedvezményes jegy$/i.test(clean) ? 'reduced' : 'other';
  return { type, label: clean, ...(from ? { validFrom: `${from[1]}-${from[2]}-${from[3]}` } : {}), huf, feeHuf };
}

/** Parse one order page. Throws StructureChangedError when the expected blocks are missing. */
export function parseOrder(html) {
  const head = html.match(/<div class="meta">([\s\S]*?)<br\s*\/>[\s\S]*?<div class="meta"><strong>Kezd[^<]*<\/strong><br\s*\/>([^<]*)<\/div>/);
  if (!head) throw new StructureChangedError('pannonia: order page header not found');
  const langLine = stripTags(head[1]);
  const hall = head[2].match(/(\d+)\.\s*terem/i)?.[1] ?? null;
  const prices = [...html.matchAll(/<tr>\s*<td><strong>([^<]+)<\/strong>[\s\S]*?<select name="prices\[\d+\]" data-price="(\d+)" data-fee="(\d+)"/g)]
    .map((m) => priceRow(decodeHtml(m[1]).trim(), +m[2], +m[3]));
  if (!prices.length) throw new StructureChangedError('pannonia: no price rows on order page');
  const formats = FORMAT_WORDS.filter(([re]) => re.test(langLine)).map(([, f]) => f);
  return { lang: langFromLine(langLine), hall, formats, prices, langLine };
}

/** Film page (/film/<slug>-<id>): original title + year, director, age rating, runtime, poster, genres. */
export function parseFilmPage(html) {
  const box = html.match(/<div id="details-wrapper">([\s\S]*?)<div class="description">/);
  if (!box) throw new StructureChangedError('pannonia: film page without details-wrapper');
  const row = (name) => {
    const m = box[1].match(new RegExp(`<td>${name}</td>\\s*<td>([\\s\\S]*?)</td>`));
    return m ? stripTags(m[1]).replace(/\.$/, '').trim() || null : null;
  };
  const orig = box[1].match(/<p class="title-original">([\s\S]*?)<\/p>/)?.[1] ?? '';
  // "Dune: Part Three<br />2026"; Hungarian films only have "2026" (no original title)
  const parts = orig.split(/<br\s*\/?>/).map((x) => stripTags(x ?? '')).filter(Boolean);
  const yearPart = parts.find((x) => /^\d{4}$/.test(x));
  const origTitle = parts.find((x) => !/^\d{4}$/.test(x));
  const poster = html.match(/poster_270x400\.jpg[^"]*"\s+srcset="[^"]*?(https:[^"\s]*poster_540x800\.jpg[^"\s]*)\s+2x"/)?.[1]
    ?? html.match(/<meta property="og:image" content="([^"]*poster[^"]*)"/)?.[1] ?? null;
  const genres = (html.match(/data-genres="([^"]*)"/)?.[1] ?? '').split(',').map((g) => decodeHtml(g).trim()).filter(Boolean);
  const ageText = row('Korhatár');
  return {
    originalTitle: origTitle || null,
    year: /^\d{4}$/.test(yearPart ?? '') ? +yearPart : null,
    director: row('Rendező'),
    ageRating: normAge(ageText),
    ageText,
    runtimeMin: parseRuntime(row('Időtartam')),
    posterUrl: poster ? decodeHtml(poster) : null,
    genres,
  };
}

/**
 * @param {object} cfg { cinemaId, base }
 * @param {object} ctx { fetchText, now, detailCache }  detailCache: plain object, mutated (orderId -> details)
 */
export async function scrapeSite(cfg, { fetchText, now = new Date(), detailCache: allCaches = {}, filmCache, usedFilmUrls, log = () => {} }) {
  // order ids are per site: keep each site's cache separate so one site's run does not evict or shadow the other's
  const detailCache = (allCaches[cfg.cinemaId] ??= {});
  const filmInfo = new Map();
  const listing = parseListing(await fetchText(`${cfg.base}/`));
  const seen = new Set();
  const out = [];
  for (const row of listing) {
    if (seen.has(row.orderId) || Date.parse(row.startsAt) < now.getTime()) continue;
    seen.add(row.orderId);
    let d = detailCache[row.orderId];
    if (!d) { d = parseOrder(await fetchText(`${cfg.base}/jegyrendeles/${row.orderId}`)); detailCache[row.orderId] = d; }
    const filmUrl = new URL(row.filmPath, `${cfg.base}/`).href;
    if (!filmInfo.has(filmUrl)) {
      let info = null;
      try { info = { ...(await cachedDetail(filmUrl, { fetchText, filmCache, used: usedFilmUrls, now, parse: parseFilmPage })), sourceUrl: filmUrl }; }
      catch (e) { log(`${cfg.cinemaId}: film page skipped (${e.message})`); }
      filmInfo.set(filmUrl, info);
    }
    out.push(makeShowtime({
      film: filmInfo.get(filmUrl),
      cinemaId: cfg.cinemaId, sourceId: row.orderId, rawTitle: row.rawTitle, startsAt: row.startsAt,
      hall: d.hall, lang: d.lang, formats: d.formats, bookingUrl: `${cfg.base}/jegyrendeles/${row.orderId}`,
      prices: d.prices, extra: { langLine: d.langLine, pricesNote: 'huf = jegyár; feeHuf = online kényelmi díj, a pénztári árhoz nem tartozik' },
    }));
  }
  // forget cache entries for shows that are gone
  for (const k of Object.keys(detailCache)) if (!seen.has(k)) delete detailCache[k];
  return out;
}
