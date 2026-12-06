// Film data sheet: merges the per-cinema film details that adapters attach to showtimes
// (show.film) into one record per film, and links showtimes to it (show.filmId).
//
// Grouping without TMDB:
//   - same folded Hungarian title  -> same film
//   - same folded original/English title -> same film, unless the known production years differ
//   - same IMDb id -> same film
// Every field keeps its source cinema; differing values are kept in `conflicts`, never averaged.

import { fold } from './titleParser.js';

/** Hungarian age classification (NMHH) -> 'KN' | '6' | '12' | '16' | '18' | null */
export function normAge(v) {
  if (v == null || v === '') return null;
  const s = String(v).toLowerCase().trim();
  if (/^(kn|0|korhat[áa]r\s*n[ée]lk[üu]l)/.test(s) || /korhat[áa]rra\s+val[óo]\s+tekintet\s+n[ée]lk[üu]l|minden\s+korosztály/.test(s)) return 'KN';
  if (/tizennyolc|^18\b|\b18\s*[ée]ven/.test(s)) return '18';
  if (/tizenhat|^16\b|\b16\s*[ée]ven/.test(s)) return '16';
  if (/tizenk[ée]t|^12\b|\b12\s*[ée]ven/.test(s)) return '12';
  if (/(^|\s)hat\s*[ée]ven|^6\b|\b6\s*[ée]ven/.test(s)) return '6';
  return null;
}

/** "2 óra 30 perc" | "114 perc" | 107 -> minutes */
export function parseRuntime(v) {
  if (typeof v === 'number') return v > 0 ? v : null;
  const s = String(v ?? '');
  const h = s.match(/(\d+)\s*óra/), m = s.match(/(\d+)\s*perc/);
  if (!h && !m) return null;
  return (h ? +h[1] * 60 : 0) + (m ? +m[1] : 0) || null;
}

// Which cinema's value wins for a field (first listed wins); others go to conflicts when they differ.
const POSTER_ORDER = ['etele', 'mom', 'gobuda'];
const ORDER = ['etele', 'mom', 'gobuda', 'urania', 'cirko'];
const FIELDS = ['originalTitle', 'year', 'runtimeMin', 'ageRating', 'distributor', 'director', 'imdbId'];

class UnionFind {
  constructor() { this.p = new Map(); }
  find(x) { if (!this.p.has(x)) this.p.set(x, x); const r = this.p.get(x); if (r === x) return x; const root = this.find(r); this.p.set(x, root); return root; }
  union(a, b) { const ra = this.find(a), rb = this.find(b); if (ra !== rb) this.p.set(rb, ra); return ra; }
}

const rank = (order, id) => { const i = order.indexOf(id); return i < 0 ? order.length : i; };

/**
 * Mutates showtimes: removes show.film, sets show.filmId. Returns { [filmId]: film }.
 */
export function buildFilms(showtimes) {
  const uf = new UnionFind();
  const tKey = (s) => 't:' + fold(s.title);
  // per title-group: collected records and known production years (for the year guard)
  const years = new Map();
  for (const s of showtimes) {
    const k = uf.find(tKey(s));
    if (s.film?.year) { const y = years.get(k) ?? new Set(); y.add(s.film.year); years.set(k, y); }
  }
  const yearsOf = (k) => years.get(uf.find(k)) ?? new Set();
  const compatible = (a, b) => {
    const ya = yearsOf(a), yb = yearsOf(b);
    if (!ya.size || !yb.size) return true;
    for (const x of ya) for (const y of yb) if (Math.abs(x - y) <= 1) return true;
    return false;
  };
  const link = (a, b) => {
    if (uf.find(a) === uf.find(b) || !compatible(a, b)) return;
    const ya = yearsOf(a), yb = yearsOf(b);
    const root = uf.union(a, b);
    years.set(root, new Set([...ya, ...yb]));
  };
  for (const s of showtimes) {
    const f = s.film;
    if (!f) continue;
    if (f.imdbId) link(tKey(s), 'imdb:' + f.imdbId);
    // a usable alternative title has letters and is not just a year or a number
    for (const alt of [f.originalTitle, f.titleEn]) if (alt && /\p{L}{2}/u.test(alt) && fold(alt).length >= 3) link(tKey(s), 'o:' + fold(alt));
  }

  const groups = new Map();
  for (const s of showtimes) {
    const g = uf.find(tKey(s));
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(s);
  }

  const films = {};
  for (const shows of groups.values()) {
    // display title: the Hungarian title with the most showtimes (original/English titles only as fallback)
    const titleCount = new Map();
    for (const s of shows) titleCount.set(s.title, (titleCount.get(s.title) ?? 0) + 1);
    // prefer a Hungarian title: one that is not the original/English title of the film
    const alts = new Set(shows.flatMap((s) => [s.film?.originalTitle, s.film?.titleEn]).filter(Boolean).map(fold));
    const title = [...titleCount.entries()].sort((a, b) => (alts.has(fold(a[0])) - alts.has(fold(b[0]))) || b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
    // id = folded title, the same key the app used before, so saved watchlists keep working
    let id = fold(title) || 'film';
    while (films[id]) id += '-x';

    // one detail record per cinema (first one found)
    const byCinema = new Map();
    for (const s of shows) if (s.film && !byCinema.has(s.cinemaId)) byCinema.set(s.cinemaId, s.film);
    const cinemasSorted = [...byCinema.keys()].sort((a, b) => rank(ORDER, a) - rank(ORDER, b));

    const film = { id, title, titles: [...titleCount.keys()].sort(), sources: {}, conflicts: {} };
    for (const field of FIELDS) {
      const vals = cinemasSorted.map((c) => [c, byCinema.get(c)[field]]).filter(([, v]) => v != null && v !== '');
      if (!vals.length) { film[field] = null; continue; }
      film[field] = vals[0][1];
      film.sources[field] = vals[0][0];
      const differ = vals.slice(1).filter(([, v]) => String(v).toLowerCase() !== String(vals[0][1]).toLowerCase());
      if (differ.length) film.conflicts[field] = differ.map(([cinemaId, value]) => ({ cinemaId, value }));
    }
    // poster: true posters only, in priority order; a still frame is stored separately
    const poster = [...byCinema.entries()].filter(([, f]) => f.posterUrl).sort((a, b) => rank(POSTER_ORDER, a[0]) - rank(POSTER_ORDER, b[0]))[0];
    film.posterUrl = poster ? poster[1].posterUrl : null;
    if (poster) film.sources.posterUrl = poster[0];
    const still = [...byCinema.entries()].find(([, f]) => f.stillUrl);
    film.stillUrl = still ? still[1].stillUrl : null;
    if (still) film.sources.stillUrl = still[0];
    film.genres = [...new Set([...byCinema.values()].flatMap((f) => f.genres ?? []).map((g) => g.toLowerCase()))];
    film.detailUrls = Object.fromEntries([...byCinema.entries()].filter(([, f]) => f.sourceUrl).map(([c, f]) => [c, f.sourceUrl]));
    if (!Object.keys(film.conflicts).length) delete film.conflicts;
    films[id] = film;

    for (const s of shows) { s.filmId = id; delete s.film; }
  }
  return films;
}

/**
 * Fetch a film detail page through a time-limited cache (url -> { fetchedAt, data }).
 * `parse` turns the page into the detail record. Errors are not cached.
 */
export async function cachedDetail(url, { fetchText, filmCache, used, now = new Date(), ttlDays = 3, encoding, parse }) {
  used?.add(url);
  const hit = filmCache?.[url];
  if (hit && now.getTime() - Date.parse(hit.fetchedAt) < ttlDays * 864e5) return hit.data;
  const data = parse(await fetchText(url, encoding ? { encoding } : {}));
  if (filmCache) filmCache[url] = { fetchedAt: now.toISOString(), data };
  return data;
}

/** Drop cache entries not used in this run. */
export function pruneCache(cache, usedUrls) {
  for (const k of Object.keys(cache)) if (!usedUrls.has(k)) delete cache[k];
}
