// Cirko-Gejzír – server-rendered PHP page (iso-8859-2). One tab pane per day: <div id="YYYY-MM-DD_n">.

import { StructureChangedError, budapestIso, decodeHtml, makeShowtime, stripTags } from './core.js';
import { cachedDetail, normAge, parseRuntime } from '../films.js';

export const CINEMA_ID = 'cirko';
export const BASE = 'https://www.cirkogejzir.hu';
export const URL_PROGRAM = `${BASE}/`;

function langFromDescription(d) {
  const t = d.toLowerCase();
  if (/eredeti nyelven|\bnyelven, magyar felirattal/.test(t)) return 'OV';
  if (/magyar nyelven|magyarul/.test(t) && !/felirat/.test(t)) return 'HU';
  if (/szinkroniz/.test(t)) return 'DUB';
  return null; // not stated -> unknown
}

export function parse(html) {
  const paneRe = /<div class="movie-list-tab-pane[^"]*"\s+id="(\d{4}-\d{2}-\d{2})_\d+">/g;
  const panes = [...html.matchAll(paneRe)];
  if (!panes.length) throw new StructureChangedError('cirko: no day panes (movie-list-tab-pane) found');
  const out = [];
  panes.forEach((m, i) => {
    const date = m[1];
    const body = html.slice(m.index, i + 1 < panes.length ? panes[i + 1].index : html.length);
    for (const item of body.split('<div class="movie-list-item">').slice(1)) {
      const time = item.match(/<time[^>]*>\s*(\d{1,2}:\d{2})\s*<\/time>/)?.[1];
      const link = item.match(/<a class="link--black" href="([^"]+)">([\s\S]*?)(?:<!--|<\/a>)/);
      if (!time || !link) throw new StructureChangedError(`cirko: item without time/title on ${date}`);
      const desc = stripTags(item.match(/<p>\(([\s\S]*?)\)<\/p>/)?.[1] ?? item.match(/<p>([\s\S]*?)<\/p>/)?.[1] ?? '');
      const booking = item.match(/href="(\/foglalas\/\?id=(\d+))"/);
      const rawTitle = stripTags(link[2]);
      out.push(makeShowtime({
        cinemaId: CINEMA_ID,
        sourceId: booking ? booking[2] : `${date}-${time}-${link[1]}`,
        rawTitle,
        startsAt: budapestIso(date, time.padStart(5, '0')),
        hall: null, // single hall; the site does not state it per screening
        lang: langFromDescription(desc),
        formats: [],
        bookingUrl: booking ? BASE + booking[1] : null,
        extra: { description: desc || null, filmPath: link[1] },
      }));
    }
  });
  return out;
}

/**
 * Film page (/filmek/<slug>/<id>/): "(The Braid, színes francia… film, eredeti nyelven, magyar felirattal, 2023, 121 perc)",
 * age icon, "Forgalmazza:", director, IMDb link, still image (og:image is a landscape frame, not a poster).
 */
export function parseFilmPage(html) {
  const head = html.match(/<div class="article__header">([\s\S]*?)<div class="article__content">/)?.[1];
  if (!head) throw new StructureChangedError('cirko: film page without article__header');
  const facts = stripTags(head.match(/<p class="text text--normal">\(([\s\S]*?)\)<\/p>/)?.[1] ?? '');
  const parts = facts.split(',').map((x) => x.trim());
  const isTitle = parts.length > 1 && !/\bfilm\b|színes|fekete|nyelven|felirat|\d+\s*perc|^\d{4}$/i.test(parts[0]);
  const years = [...facts.matchAll(/\b(19\d{2}|20\d{2})\b/g)].map((m) => +m[1]);
  const age = head.match(/icon--age-([a-z0-9]+)/i)?.[1] ?? null;
  const cell = (name) => {
    const m = html.match(new RegExp(`${name}:\\s*</div>\\s*<div class="table__cell">([\\s\\S]*?)</div>`));
    return m ? stripTags(m[1]).trim() || null : null;
  };
  return {
    originalTitle: isTitle ? decodeHtml(parts[0]) : null,
    year: years.length ? years[years.length - 1] : null,
    runtimeMin: parseRuntime(facts),
    ageRating: normAge(age),
    director: cell('Rendezte'),
    distributor: stripTags(html.match(/Forgalmazza:([^<]*)</)?.[1] ?? '').trim() || null,
    imdbId: html.match(/imdb\.com\/title\/(tt\d+)/)?.[1] ?? null,
    stillUrl: html.match(/<meta property="og:image" content="([^"]+)"/)?.[1] ?? null,
    genres: [],
  };
}

export async function scrape({ fetchText, now = new Date(), filmCache, usedFilmUrls, log = () => {} }) {
  const html = await fetchText(URL_PROGRAM, { encoding: 'iso-8859-2' });
  const nowMs = now.getTime();
  const list = parse(html).filter((s) => Date.parse(s.startsAt) >= nowMs);
  const info = new Map();
  for (const s of list) {
    const url = new URL(s.extra.filmPath, URL_PROGRAM).href;
    if (!info.has(url)) {
      let d = null;
      try { d = { ...(await cachedDetail(url, { fetchText, filmCache, used: usedFilmUrls, now, encoding: 'iso-8859-2', parse: parseFilmPage })), sourceUrl: url }; }
      catch (e) { log(`cirko: film page skipped (${e.message})`); }
      info.set(url, d);
    }
    if (info.get(url)) s.film = info.get(url);
  }
  return list;
}
