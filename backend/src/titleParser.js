// Entity resolution, step 1: strip language / format flags from a cinema's
// raw film title and return them as structured parameters.
//   "Dune: Part Three IMAX 2D OV"  -> { title: "Dune: Part Three", lang: "OV", formats: ["IMAX","2D"] }
//   "Dűne: Harmadik rész (szink.)" -> { title: "Dűne: Harmadik rész", lang: "DUB", formats: [] }

const FORMAT_RULES = [
  ['IMAX', /\bimax\b/i],
  ['INFINITY VISION', /\binfinity\s*vision\b/i],
  ['Atmos', /\b(dolby\s*)?atmos\b/i],
  ['ScreenX', /\bscreen\s*x\b/i],
  ['4DX', /\b4\s*dx\b/i],
  ['VIP', /\bvip\b/i],
  ['35mm', /\b35\s*mm\b/i],
  ['3D', /\b3\s*d\b/i],
  ['2D', /\b2\s*d\b/i],
];

// Order matters: the more specific rule wins (English subtitles before generic OV).
const LANG_RULES = [
  ['SUB-EN', /\b(eng(lish)?\s*sub(s|titles?)?|angol\s*felirat(tal)?)\b/i],
  ['DUB', /\b(szink(ron(izált)?)?|magyarul|magyar\s*hang|hun(garian)?\s*dub(bed)?)(?![a-záéíóöőúüű])\.?/i],
  ['OV', /\s*[-–]\s*original\s+language(\s+with\s+hungarian\s+subtitles)?|\b(ov|eredeti\s*nyelv(en)?|feliratos|felirattal|orig(inal)?\s*version|vo(st)?)\b/i],
];

// Event labels a cinema appends to the title ("Dűne - Harmadik rész | Premier előtti vetítés").
// Only stripped after a separator (| - –) at the end, so a film actually named "Premier" survives.
const TAG_RULES = [
  ['preview', /\s*[|\-–]\s*(premier\s*el[őo]tt(i\s*vet[ií]t[ée]s)?|el[őo]bemutat[óo])\s*$/i],
  ['premiere', /\s*[|\-–]\s*premier\s*$/i],
];

const NOISE = /[\[\(]\s*[\]\)]/g;

export function parseTitle(raw) {
  let s = String(raw ?? '').trim();
  const formats = [];
  let lang = null;
  const tags = [];

  for (const [code, re] of TAG_RULES) {
    if (re.test(s)) { tags.push(code); s = s.replace(re, ''); }
  }

  for (const [code, re] of LANG_RULES) {
    if (re.test(s)) {
      lang ??= code;
      s = s.replace(new RegExp(re.source, 'gi'), ' ');
    }
  }
  for (const [code, re] of FORMAT_RULES) {
    if (re.test(s)) {
      formats.push(code);
      s = s.replace(new RegExp(re.source, 'gi'), ' ');
    }
  }

  s = s
    .replace(NOISE, ' ')
    .replace(/[\[\(\]\)]/g, ' ')
    .replace(/\s*[-–—|/,]\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return { title: s, lang, formats, tags };
}

export function fold(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ő/g, 'o').replace(/ű/g, 'u')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function bigrams(s) {
  const t = ` ${s} `;
  const out = new Map();
  for (let i = 0; i < t.length - 1; i++) {
    const g = t.slice(i, i + 2);
    out.set(g, (out.get(g) ?? 0) + 1);
  }
  return out;
}

// Sørensen–Dice similarity on character bigrams, 0..1.
export function similarity(a, b) {
  const x = fold(a), y = fold(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const bx = bigrams(x), by = bigrams(y);
  let inter = 0, total = 0;
  for (const [, n] of bx) total += n;
  for (const [, n] of by) total += n;
  for (const [g, n] of bx) inter += Math.min(n, by.get(g) ?? 0);
  return (2 * inter) / total;
}

/**
 * Match a raw cinema title to the best TMDB candidate.
 * candidates: [{ id, title, original_title, titles?: string[] , year? }]
 * Returns { match, score, parsed } where match is null below `threshold`.
 * Anything below the threshold should go to a manual review queue.
 */
export function resolveFilm(rawTitle, candidates, { threshold = 0.72, year = null } = {}) {
  const parsed = parseTitle(rawTitle);
  let best = null;
  let bestScore = 0;
  for (const c of candidates) {
    const names = [c.title, c.original_title, ...(c.titles ?? [])].filter(Boolean);
    let score = Math.max(...names.map((n) => similarity(parsed.title, n)));
    if (year && c.year) score -= Math.min(0.2, Math.abs(year - c.year) * 0.05);
    if (score > bestScore) { best = c; bestScore = score; }
  }
  return { match: bestScore >= threshold ? best : null, score: bestScore, parsed };
}
