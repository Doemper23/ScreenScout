import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { normAge, parseRuntime, buildFilms, cachedDetail, pruneCache } from '../src/films.js';
import * as pannonia from '../src/scrapers/pannonia.js';
import * as urania from '../src/scrapers/urania.js';
import * as cirko from '../src/scrapers/cirko.js';
import * as etele from '../src/scrapers/etele.js';

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const file = (n) => readFileSync(join(FIX, n), 'utf8');
const NOW = new Date('2026-11-30T11:00:00+01:00');

test('normAge maps Hungarian rating texts, numbers and icons; "tizenhat" is not "hat"', () => {
  assert.equal(normAge('Tizenhat éven aluliak számára nem ajánlott.'), '16');
  assert.equal(normAge('Hat éven aluliak számára nem ajánlott'), '6');
  assert.equal(normAge('12 éven aluliaknak nem ajánlott!'), '12');
  assert.equal(normAge('Tizennyolc éven aluliak számára nem ajánlott'), '18');
  assert.equal(normAge('Korhatárra való tekintet nélkül megtekinthető'), 'KN');
  assert.equal(normAge('12'), '12');
  assert.equal(normAge('kn'), 'KN');
  assert.equal(normAge('valami más'), null);
  assert.equal(normAge(null), null);
});

test('parseRuntime', () => {
  assert.equal(parseRuntime('2 óra 30 perc'), 150);
  assert.equal(parseRuntime('francia vígjáték, 114 perc, 2026'), 114);
  assert.equal(parseRuntime(107), 107);
  assert.equal(parseRuntime(''), null);
});

test('pannonia film page: original title, year, age, runtime, 540x800 poster', () => {
  const f = pannonia.parseFilmPage(file('mom-film-dune.html'));
  assert.deepEqual([f.originalTitle, f.year, f.ageRating, f.runtimeMin, f.director], ['Dune: Part Three', 2026, '16', 150, 'Denis Villeneuve']);
  assert.match(f.posterUrl, /^https:\/\/cinemamom\.hu\/cache\/images\/1111\/poster_540x800\.jpg/);
  assert.throws(() => pannonia.parseFilmPage('<html></html>'), /details-wrapper/);
});

test('urania film info: distributor, age icon, runtime, still (not a poster)', () => {
  const f = urania.parseFilmInfo(file('urania-film-analog-szerelem.html'), '/film/analog-szerelem');
  assert.deepEqual([f.originalTitle, f.runtimeMin, f.ageRating, f.distributor], ['Juste une illusion', 114, '12', 'Budapest Film']);
  assert.equal(f.posterUrl, undefined);
  assert.match(f.stillUrl, /^https:\/\/urania-nf\.hu\/images\//);
  const shows = urania.parseFilm(file('urania-film-analog-szerelem.html'), { today: '2026-11-30', path: '/film/analog-szerelem' });
  assert.equal(shows[0].film.distributor, 'Budapest Film');
});

test('cirko film page (iso-8859-2): original title, IMDb id, distributor, age', () => {
  const html = new TextDecoder('iso-8859-2').decode(readFileSync(join(FIX, 'cirko-film-hajfonat.html')));
  const f = cirko.parseFilmPage(html);
  assert.deepEqual([f.originalTitle, f.year, f.runtimeMin, f.ageRating, f.distributor, f.imdbId, f.director],
    ['The Braid', 2023, 121, '12', 'Cirko Film', 'tt19894774', 'Laetitia Colombani']);
});

test('etele: film details come from the screenings feed (no extra request)', () => {
  const list = etele.parse(JSON.parse(file('etele-screenings.json')), { now: NOW });
  const f = list[0].film;
  assert.ok(f.runtimeMin > 0 && /^https:\/\/api\.etelecinema\.hu\//.test(f.posterUrl));
  assert.ok(['KN', '6', '12', '16', '18'].includes(f.ageRating));
  assert.equal(f.year, undefined, 'Hungarian release date is not used as production year');
});

const show = (cinemaId, title, film) => ({ id: `${cinemaId}:${title}`, cinemaId, title, ...(film ? { film } : {}) });

test('buildFilms merges by original title, keeps per-field source and conflicts, separates posters from stills', () => {
  const shows = [
    show('mom', 'Dűne - Harmadik rész', { originalTitle: 'Dune: Part Three', year: 2026, runtimeMin: 150, ageRating: '16', posterUrl: 'https://cinemamom.hu/p.jpg' }),
    show('mom', 'Dune: Part Three', { originalTitle: 'Dune: Part Three', year: 2026, runtimeMin: 150 }),
    show('mom', 'Dűne - Harmadik rész'),
    show('urania', 'Dűne: Harmadik rész', { originalTitle: 'Dune: Part Three', year: 2026, runtimeMin: 155, distributor: 'InterCom', stillUrl: 'https://urania-nf.hu/s.jpg' }),
    show('etele', 'Dűne: Harmadik rész', { titleEn: 'Dune: Part Three', runtimeMin: 150, ageRating: '16', posterUrl: 'https://api.etelecinema.hu/p.png' }),
  ];
  const films = buildFilms(shows);
  assert.equal(Object.keys(films).length, 1, 'English-titled OV listing joins the Hungarian title');
  const f = Object.values(films)[0];
  assert.equal(f.title, 'Dűne - Harmadik rész');
  assert.equal(f.runtimeMin, 150);
  assert.equal(f.sources.runtimeMin, 'etele');
  assert.deepEqual(f.conflicts.runtimeMin, [{ cinemaId: 'urania', value: 155 }]);
  assert.equal(f.distributor, 'InterCom');
  assert.equal(f.sources.distributor, 'urania');
  assert.equal(f.posterUrl, 'https://api.etelecinema.hu/p.png');
  assert.equal(f.stillUrl, 'https://urania-nf.hu/s.jpg');
  assert.ok(shows.every((s) => s.filmId === f.id && !('film' in s)));
});

test('buildFilms does not merge same original title with different production years', () => {
  const shows = [
    show('urania', 'Hamlet', { originalTitle: 'Hamlet', year: 1948 }),
    show('cirko', 'Hamlet 2026', { originalTitle: 'Hamlet', year: 2026 }),
  ];
  assert.equal(Object.keys(buildFilms(shows)).length, 2);
});

test('buildFilms merges by IMDb id; missing data stays null', () => {
  const shows = [show('cirko', 'A hajfonat', { imdbId: 'tt1' }), show('urania', 'Hajfonat', { imdbId: 'tt1' }), show('mom', 'Más film')];
  const films = buildFilms(shows);
  assert.equal(Object.keys(films).length, 2);
  assert.equal(films['mas film'].runtimeMin, null);
  assert.equal(films['mas film'].posterUrl, null);
});

test('cachedDetail: fresh hit skips fetch, expired entry refetches, errors are not cached, prune drops unused', async () => {
  let calls = 0;
  const fetchText = async () => { calls++; return 'x'; };
  const cache = {}, used = new Set();
  await cachedDetail('u1', { fetchText, filmCache: cache, used, now: NOW, parse: () => ({ a: 1 }) });
  await cachedDetail('u1', { fetchText, filmCache: cache, used, now: new Date(NOW.getTime() + 864e5), parse: () => ({ a: 1 }) });
  assert.equal(calls, 1);
  await cachedDetail('u1', { fetchText, filmCache: cache, used, now: new Date(NOW.getTime() + 4 * 864e5), parse: () => ({ a: 2 }) });
  assert.equal(calls, 2);
  await assert.rejects(cachedDetail('u2', { fetchText, filmCache: cache, now: NOW, parse: () => { throw new Error('bad'); } }));
  assert.equal(cache.u2, undefined);
  cache.old = { fetchedAt: NOW.toISOString(), data: {} };
  pruneCache(cache, used);
  assert.deepEqual(Object.keys(cache), ['u1']);
});

test('pannonia: a Hungarian film page with only a year has no original title', () => {
  const html = file('mom-film-dune.html').replace('Dune: Part Three<br />2026', '2026');
  const f = pannonia.parseFilmPage(html);
  assert.equal(f.originalTitle, null);
  assert.equal(f.year, 2026);
});

test('buildFilms never links films through a bare year or number used as alternative title', () => {
  const shows = [show('mom', 'A pokol élővilága', { originalTitle: '2026' }), show('gobuda', 'Karácsonyra megjövök', { originalTitle: '2026' })];
  assert.equal(Object.keys(buildFilms(shows)).length, 2);
});

test('buildFilms shows the Hungarian title even when the original-language listing has more screenings', () => {
  const shows = [
    show('mom', 'Wild Horse Nine', { originalTitle: 'Wild Horse Nine', year: 2026 }), show('mom', 'Wild Horse Nine'), show('mom', 'Wild Horse Nine'),
    show('urania', 'Vadló Kilenc', { originalTitle: 'Wild Horse Nine', year: 2027 }),
  ];
  assert.equal(Object.values(buildFilms(shows))[0].title, 'Vadló Kilenc');
});
