// Cirko-Gejzír – server-rendered PHP page (iso-8859-2). One tab pane per day: <div id="YYYY-MM-DD_n">.

import { StructureChangedError, budapestIso, makeShowtime, stripTags } from './core.js';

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
        extra: { description: desc || null },
      }));
    }
  });
  return out;
}

export async function scrape({ fetchText, now = new Date() }) {
  const html = await fetchText(URL_PROGRAM, { encoding: 'iso-8859-2' });
  const nowMs = now.getTime();
  return parse(html).filter((s) => Date.parse(s.startsAt) >= nowMs);
}
