// Uránia Nemzeti Filmszínház – server-rendered pages.
//   /musoron            -> list of film pages (past and present)
//   /film/<slug>        -> <li class='vetites'> entries: "Ma 19:30 - Csortos terem",
//                          "Holnap 15:30 - Díszterem" or "2026. 12. 06. Vasárnap 18:00 - Díszterem",
//                          each linked to a urania.jegy.hu booking page.

import { StructureChangedError, addDays, budapestDate, budapestIso, decodeHtml, makeShowtime, stripTags } from './core.js';
import { normAge, parseRuntime } from '../films.js';

export const CINEMA_ID = 'urania';
export const BASE = 'https://urania-nf.hu';

export function parseFilmLinks(html) {
  if (!/film_panel/.test(html)) throw new StructureChangedError('urania: /musoron has no film_panel entries');
  return [...new Set([...html.matchAll(/href='(\/film\/[^']+)'\s+class='film_panel'/g)].map((m) => m[1]))];
}

function langFromInfo(info) {
  const t = info.toLowerCase();
  if (/nyelven,\s*magyar felirattal|eredeti nyelven/.test(t)) return 'OV';
  if (/angol felirattal/.test(t)) return 'SUB-EN';
  if (/szinkroniz/.test(t)) return 'DUB';
  if (/magyar nyelven|magyar nyelvű/.test(t)) return 'HU';
  return null;
}

/** Data sheet from the same page: original title, "genre, 114 perc, 2026", age icon, director, distributor, still image. */
export function parseFilmInfo(html, path = null) {
  const box = html.match(/<div class='film_fontos_infok'>([\s\S]*?)<\/div>/)?.[1] ?? '';
  const orig = stripTags(box.match(/<b>([\s\S]*?)<\/b>/)?.[1] ?? '') || null;
  const lines = box.split(/<br\s*\/?>/).map((l) => stripTags(l));
  const facts = lines.find((l) => /\d+\s*perc/.test(l)) ?? '';
  const years = [...facts.matchAll(/\b(19\d{2}|20\d{2})\b/g)].map((m) => +m[1]);
  const field = (name) => { const m = html.match(new RegExp(`${name}:</strong>\\s*([^<]+)`)); return m ? decodeHtml(m[1]).trim() || null : null; };
  const still = html.match(/<meta property='og:image' content='([^']+)'/)?.[1]?.replace('urania-nf.hu//', 'urania-nf.hu/') ?? null;
  const age = html.match(/class='film_ikon_c' src='\/images\/icons\/kor_([a-z0-9]+)_c\.png'/i)?.[1] ?? null;
  return {
    originalTitle: orig,
    year: years.length ? years[years.length - 1] : null,
    runtimeMin: parseRuntime(facts),
    ageRating: normAge(age),
    director: field('Rendező'),
    distributor: field('Forgalmazó'),
    stillUrl: still,
    genres: [],
    sourceUrl: path ? BASE + path : null,
  };
}

export function parseFilm(html, { today, path }) {
  if (!/class='film_box'/.test(html)) throw new StructureChangedError(`urania: ${path} has no film_box`);
  const rawTitle = stripTags(html.match(/<h1 class='film_cim'>([\s\S]*?)<\/h1>/)?.[1] ?? '');
  if (!rawTitle) throw new StructureChangedError(`urania: ${path} has no film_cim`);
  const info = stripTags(html.match(/<div class='film_fontos_infok'>([\s\S]*?)<\/div>/)?.[1] ?? '');
  const lang = langFromInfo(info);
  const film = parseFilmInfo(html, path);
  const out = [];
  for (const li of html.split("<li class='vetites'>").slice(1)) {
    const a = li.match(/<a target='_blank' href='([^']+)'>\s*<span class='date_terem'>([^<]+)<\/span>/);
    if (!a) continue; // entry without a ticket link (e.g. phone-only) is not a bookable showtime row
    const label = decodeHtml(a[2]).trim();
    let m, date;
    if ((m = label.match(/^Ma\s+(\d{1,2}:\d{2})\s+-\s+(.+)$/))) date = today;
    else if ((m = label.match(/^Holnap\s+(\d{1,2}:\d{2})\s+-\s+(.+)$/))) date = addDays(today, 1);
    else if ((m = label.match(/^(\d{4})\.\s*(\d{2})\.\s*(\d{2})\.\s+\S+\s+(\d{1,2}:\d{2})\s+-\s+(.+)$/))) {
      date = `${m[1]}-${m[2]}-${m[3]}`; m = [null, m[4], m[5]];
    } else throw new StructureChangedError(`urania: unknown date label "${label}" on ${path}`);
    const sourceId = a[1].match(/\/(\d+)\/?$/)?.[1] ?? `${path}-${date}-${m[1]}`;
    out.push(makeShowtime({
      cinemaId: CINEMA_ID, sourceId, rawTitle, startsAt: budapestIso(date, m[1].padStart(5, '0')),
      hall: m[2].trim(), lang, formats: [], bookingUrl: a[1].replace('jegy.hu//', 'jegy.hu/'),
      extra: { info },
      film,
    }));
  }
  return out;
}

export async function scrape({ fetchText, now = new Date() }) {
  const today = budapestDate(now);
  const links = parseFilmLinks(await fetchText(`${BASE}/musoron`));
  const out = [];
  for (const path of links) out.push(...parseFilm(await fetchText(BASE + path), { today, path }));
  return out.filter((s) => Date.parse(s.startsAt) >= now.getTime());
}
