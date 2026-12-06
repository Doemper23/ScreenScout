// ETELE Cinema – the site is a Nuxt SPA that reads https://api.etelecinema.hu/api/v1/screenings
// (the same endpoint the public website uses). One request returns every screening, past ones included.

import { StructureChangedError, budapestIso, budapestDate, makeShowtime } from './core.js';
import { normAge, parseRuntime } from '../films.js';

export const CINEMA_ID = 'etele';
export const SCREENINGS_URL = 'https://api.etelecinema.hu/api/v1/screenings';

function lang(s) {
  if (s.speaking_type === 'DUB' && s.language === 'HU') return 'DUB';
  if (s.speaking_type === 'ORG') return s.language === 'HU' ? 'HU' : s.language ? 'OV' : null;
  return null;
}

// Only formats we can name with certainty. print_type "IV 2D" (seen in the data) is
// not documented by the site, so it is kept verbatim in extra.printType, not mapped.
function formats(printType) {
  const out = [];
  if (/\b3D\b/.test(printType)) out.push('3D');
  if (/\b2D\b/.test(printType)) out.push('2D');
  return out;
}

export function parse(json, { now = new Date() } = {}) {
  if (!json || typeof json.data !== 'object' || json.data === null) throw new StructureChangedError('etele: missing "data" object');
  const today = budapestDate(now);
  const nowMs = now.getTime();
  const out = [];
  for (const entry of Object.values(json.data)) {
    const movie = entry?.movie, screenings = entry?.screenings;
    if (!movie || typeof screenings !== 'object') throw new StructureChangedError('etele: entry without movie/screenings');
    const tr = movie.translations?.find((t) => t.locale === 'hu') ?? movie.translations?.[0];
    if (!tr?.title) throw new StructureChangedError('etele: movie without title');
    const en = movie.translations?.find((t) => t.locale === 'en');
    // premier_date is the Hungarian release date, not the production year, so it is not used as `year`.
    const film = {
      titleEn: en?.title ?? null,
      runtimeMin: parseRuntime(movie.duration),
      ageRating: normAge(tr.rating_value ?? tr.rating_description),
      ageText: tr.rating_description ?? null,
      director: movie.director || null,
      posterUrl: movie.poster_url || null,
      genres: (tr.genres ?? '').split(',').map((g) => g.trim()).filter(Boolean),
      releaseHu: movie.premier_date ?? null,
    };
    for (const [day, times] of Object.entries(screenings)) {
      if (day < today) continue;
      for (const byId of Object.values(times)) {
        for (const s of Object.values(byId)) {
          const startsAt = budapestIso(s.screening_time_day, s.screening_time_time);
          if (Date.parse(startsAt) < nowMs) continue;
          const hall = s.screen?.translations?.find((t) => t.locale === 'hu')?.name ?? (s.screen?.number != null ? `${s.screen.number}. Terem` : null);
          out.push(makeShowtime({
            cinemaId: CINEMA_ID,
            sourceId: s.id,
            rawTitle: tr.title,
            startsAt,
            hall,
            lang: lang(s),
            formats: formats(s.print_type ?? ''),
            // Route taken from the site's own router table (jegyvasarlas/:screening); not fetched (robots.txt disallows /jegyvasarlas/ for crawlers).
            bookingUrl: `https://etelecinema.hu/jegyvasarlas/${s.id}`,
            film,
            extra: { screenFeature: s.screen?.feature ?? null, printType: s.print_type ?? null, originalLanguage: s.language ?? null, subtitles: s.subtitles ?? null },
          }));
        }
      }
    }
  }
  return out.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

export async function scrape({ fetchText, now = new Date() }) {
  const json = JSON.parse(await fetchText(SCREENINGS_URL));
  return parse(json, { now });
}
