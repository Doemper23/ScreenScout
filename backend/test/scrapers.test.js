import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { budapestIso, budapestDate, addDays, StructureChangedError } from '../src/scrapers/core.js';
import { parseRobots } from '../src/scrapers/http.js';
import * as etele from '../src/scrapers/etele.js';
import * as pannonia from '../src/scrapers/pannonia.js';
import * as gobuda from '../src/scrapers/gobuda.js';
import * as mom from '../src/scrapers/mom.js';
import * as urania from '../src/scrapers/urania.js';
import * as cirko from '../src/scrapers/cirko.js';
import { CINEMAS } from '../src/scrapers/registry.js';
import { runAll, sameContent } from '../src/run.js';

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const file = (n, enc = 'utf8') => (enc ? readFileSync(join(FIX, n), enc) : readFileSync(join(FIX, n)));
// Fixtures were captured on 2026-11-30 (Budapest). Freeze "now" to that day.
const NOW = new Date('2026-11-30T11:00:00+01:00');

/** fetchText stub serving fixtures by URL; anything else is a test failure. */
const stub = (routes) => async (url) => {
  if (!(url in routes)) throw new Error(`unexpected fetch ${url}`);
  const v = routes[url];
  return typeof v === 'function' ? v() : v;
};

// ---------------------------------------------------------------- core
test('budapestIso uses the right UTC offset in winter and summer', () => {
  assert.equal(budapestIso('2026-12-01', '17:30'), '2026-12-01T17:30:00+01:00');
  assert.equal(budapestIso('2026-07-15', '21:00'), '2026-07-15T21:00:00+02:00');
  assert.equal(budapestIso('2027-03-28', '10:00'), '2027-03-28T10:00:00+02:00'); // day DST starts (02:00 -> 03:00)
  assert.equal(budapestDate(new Date('2026-11-30T23:30:00Z')), '2026-12-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('robots.txt parser: specific rules, wildcard, HTML page counts as "no robots"', () => {
  const ok = parseRobots('User-agent: *\nDisallow: /booking\nAllow: /booking/info\nDisallow: /a*b$\n');
  assert.equal(ok('/musor'), true);
  assert.equal(ok('/booking/x'), false);
  assert.equal(ok('/booking/info'), true);
  assert.equal(ok('/axxb'), false);
  assert.equal(ok('/axxbc'), true);
  assert.equal(parseRobots('<!DOCTYPE html><html>')('/anything'), true);
  const named = parseRobots('User-agent: MoziScannerBot\nDisallow: /\nUser-agent: *\nAllow: /\n');
  assert.equal(named('/x'), false);
});

// ---------------------------------------------------------------- Etele
test('etele: parses the real API sample, skips past days, maps language and hall', () => {
  const list = etele.parse(JSON.parse(file('etele-screenings.json')), { now: NOW });
  assert.equal(list.length, 3, 'the 2026-03-20 screening and the 2026-11-30 10:00 ones before now are dropped');
  const [hu, ov] = [list.find((s) => s.title === 'Hogyan tudnék élni nélküled? 2.'), list.find((s) => s.title === 'Menyemre ütök')];
  assert.equal(hu.cinemaId, 'etele');
  assert.equal(hu.startsAt, '2026-11-30T11:00:00+01:00');
  assert.equal(hu.lang, 'HU');
  assert.equal(hu.hall, '1. Terem');
  assert.deepEqual(hu.formats, ['2D']);
  assert.match(hu.bookingUrl, /^https:\/\/etelecinema\.hu\/jegyvasarlas\/[0-9a-f-]{36}$/);
  assert.equal(ov.lang, 'OV');
  assert.equal(hu.prices, null, 'the API has no prices; none are invented');
  assert.ok(list.every((s) => s.startsAt >= '2026-11-30T11:00:00'));
});

test('etele: structure change is detected', () => {
  assert.throws(() => etele.parse({ foo: 1 }), StructureChangedError);
  assert.throws(() => etele.parse({ data: { a: { screenings: {} } } }), StructureChangedError);
});

// ---------------------------------------------------------------- GOBUDA / MOM (shared software)
test('pannonia listing: parses day tabs, ignores the "musorlista" tab', () => {
  const l = pannonia.parseListing(file('gobuda-home.html'));
  assert.equal(l.length, 56);
  assert.deepEqual(l[0], {
    orderId: '34535', rawTitle: 'Hexe - A varázslat birodalma', filmPath: 'film/hexe-a-varazslat-birodalma-954',
    startsAt: '2026-11-30T15:00:00+01:00',
  });
  assert.equal(new Set(l.map((x) => x.orderId)).size, l.length);
  assert.equal(pannonia.parseListing(file('mom-home.html')).length, 30);
});

test('pannonia order pages: language, hall, format and prices from real pages', () => {
  const dub = pannonia.parseOrder(file('gobuda-order-dub.html'));
  assert.equal(dub.lang, 'DUB');
  assert.equal(dub.hall, '6');
  assert.deepEqual(dub.prices, [
    { type: 'reduced', label: 'Kedvezményes jegy', huf: 2850, feeHuf: 140 },
    { type: 'full', label: 'Teljes árú jegy', huf: 3380, feeHuf: 140 },
  ]);
  const sub = pannonia.parseOrder(file('gobuda-order-ov-subtitled.html'));
  assert.equal(sub.lang, 'OV');
  assert.deepEqual(sub.prices.find((p) => p.type === 'full'), { type: 'full', label: 'Teljes árú jegy', validFrom: '2026-12-10', huf: 3490, feeHuf: 150 });
  const prem = pannonia.parseOrder(file('gobuda-order-ov-nosubs-premiere.html'));
  assert.equal(prem.lang, 'OV');
  assert.equal(prem.prices[0].type, 'other');
  const iv = pannonia.parseOrder(file('mom-order-infinity-vision.html'));
  assert.deepEqual(iv.formats, ['INFINITY VISION']);
  assert.equal(iv.lang, 'OV');
  assert.throws(() => pannonia.parseOrder('<html>nothing</html>'), StructureChangedError);
});

test('gobuda: end-to-end with stubbed network, uses and fills the detail cache', async () => {
  const calls = [];
  const order = file('gobuda-order-dub.html');
  const fetchText = async (url) => {
    calls.push(url);
    if (url === 'https://gobudamozi.hu/') return file('gobuda-home.html');
    if (/\/jegyrendeles\/\d+$/.test(url)) return order;
    if (/\/film\//.test(url)) return file('mom-film-dune.html');
    throw new Error(url);
  };
  const cache = {}, filmCache = {};
  const list = await gobuda.scrape({ fetchText, now: NOW, detailCache: cache, filmCache });
  assert.equal(list.length, 56);
  assert.equal(list[0].cinemaId, 'gobuda');
  assert.equal(list[0].bookingUrl, 'https://gobudamozi.hu/jegyrendeles/34535');
  assert.equal(Object.keys(cache.gobuda).length, 56, 'order cache is kept per site');
  assert.ok(list[0].film?.runtimeMin > 0 && /^https:\/\/gobudamozi\.hu\/film\//.test(list[0].film.sourceUrl));
  const before = calls.length;
  await gobuda.scrape({ fetchText, now: NOW, detailCache: cache, filmCache });
  assert.equal(calls.length, before + 1, 'second run only fetches the listing page');
});

test('mom: Cinema MOM uses cinemamom.hu, not Cinema City', async () => {
  const order = file('mom-order-infinity-vision.html');
  const list = await mom.scrape({
    now: NOW, detailCache: {},
    fetchText: async (url) => (url === 'https://cinemamom.hu/' ? file('mom-home.html') : order),
  });
  assert.equal(list.length, 30);
  assert.ok(list.every((s) => s.cinemaId === 'mom' && s.bookingUrl.startsWith('https://cinemamom.hu/jegyrendeles/')));
  assert.ok(list.every((s) => s.formats.includes('INFINITY VISION')), 'format taken from the (stubbed) order page');
});

test('pannonia: home page without day tabs is reported as structure change', async () => {
  await assert.rejects(() => gobuda.scrape({ fetchText: async () => '<html><body>redesign</body></html>', now: NOW }), StructureChangedError);
});

// ---------------------------------------------------------------- Uránia
test('urania: film list and film pages (relative and absolute dates)', () => {
  const links = urania.parseFilmLinks(file('urania-musoron.html'));
  assert.equal(links.length, 33);
  assert.ok(links.includes('/film/analog-szerelem'));

  const a = urania.parseFilm(file('urania-film-analog-szerelem.html'), { today: '2026-11-30', path: '/film/analog-szerelem' });
  assert.equal(a.length, 2);
  assert.equal(a[0].startsAt, '2026-11-30T19:30:00+01:00'); // "Ma 19:30"
  assert.equal(a[0].hall, 'Csortos terem');
  assert.equal(a[0].lang, 'OV'); // "francia nyelven, magyar felirattal"
  assert.equal(a[1].startsAt, '2026-12-01T15:30:00+01:00'); // "Holnap 15:30"
  assert.equal(a[0].bookingUrl, 'https://urania.jegy.hu/program/analog-szerelem-200401/1540507');

  const b = urania.parseFilm(file('urania-film-absolute-date.html'), { today: '2026-11-30', path: '/film/x' });
  assert.equal(b[0].startsAt, '2026-12-06T18:00:00+01:00'); // "2026. 12. 06. Vasárnap 18:00"
  assert.equal(b[0].lang, null, 'no language stated on that page -> unknown, not guessed');
});

test('urania: unknown page layout is reported', () => {
  assert.throws(() => urania.parseFilmLinks('<html></html>'), StructureChangedError);
  assert.throws(() => urania.parseFilm('<html></html>', { today: '2026-11-30', path: '/film/x' }), StructureChangedError);
});

// ---------------------------------------------------------------- Cirko-Gejzír
test('cirko: parses the iso-8859-2 program page', () => {
  const html = new TextDecoder('iso-8859-2').decode(file('cirko-home.html', null));
  const list = cirko.parse(html);
  assert.equal(list.length, 31);
  const first = list[0];
  assert.equal(first.rawTitle, 'Egy szobalány naplója');
  assert.equal(first.startsAt, '2026-11-30T15:30:00+01:00');
  assert.equal(first.lang, 'OV');
  assert.equal(first.bookingUrl, 'https://www.cirkogejzir.hu/foglalas/?id=48408');
  assert.equal(first.hall, null);
  assert.throws(() => cirko.parse('<html>x</html>'), StructureChangedError);
});

// ---------------------------------------------------------------- runner
test('registry: no adapter for cinemas whose terms forbid scraping or that have no source', () => {
  const byId = Object.fromEntries(CINEMAS.map((c) => [c.id, c]));
  for (const id of ['cc-arena', 'cc-westend', 'cc-allee', 'puskin', 'muvesz', 'toldi', 'taban', 'kino', 'bem']) {
    assert.equal(byId[id].adapter, undefined, id);
    assert.ok(byId[id].reason.length > 20, id);
  }
  for (const id of ['mom', 'etele', 'gobuda', 'urania', 'cirko']) assert.ok(byId[id].adapter, id);
  assert.equal(CINEMAS.length, 14);
});

test('runAll: per-cinema status ok / structure_changed / error / disabled, no data for failed cinemas', async () => {
  const cinemas = [
    { id: 'a', name: 'A', adapter: { scrape: async () => [{ id: 'a:1', cinemaId: 'a', startsAt: '2026-12-01T10:00:00+01:00' }] } },
    { id: 'b', name: 'B', adapter: { scrape: async () => { throw new StructureChangedError('layout'); } } },
    { id: 'c', name: 'C', adapter: { scrape: async () => { throw new Error('HTTP 500'); } } },
    { id: 'd', name: 'D', disabled: 'terms', reason: 'tiltva' },
  ];
  const previous = { cinemas: { b: { lastSuccessAt: '2026-11-29T08:00:00.000Z' } } };
  const doc = await runAll({ fetchText: null, now: NOW, cinemas, previous });
  assert.deepEqual(Object.fromEntries(Object.entries(doc.cinemas).map(([k, v]) => [k, v.status])),
    { a: 'ok', b: 'structure_changed', c: 'error', d: 'disabled' });
  assert.equal(doc.cinemas.a.lastRunAt, NOW.toISOString());
  assert.equal(doc.cinemas.a.lastSuccessAt, NOW.toISOString());
  assert.equal(doc.cinemas.b.lastSuccessAt, '2026-11-29T08:00:00.000Z');
  assert.equal(doc.cinemas.d.reason, 'tiltva');
  assert.equal(doc.showtimes.length, 1);
  assert.equal(sameContent(doc, { ...doc, generatedAt: 'x', cinemas: { ...doc.cinemas, a: { ...doc.cinemas.a, lastRunAt: 'y' } } }), true);
  assert.equal(sameContent(doc, { ...doc, showtimes: [] }), false);
});

test('runAll with the real adapters and fixture network', async () => {
  const eteleJson = file('etele-screenings.json');
  const order = file('gobuda-order-dub.html');
  const fetchText = stub({
    [etele.SCREENINGS_URL]: eteleJson,
    'https://gobudamozi.hu/': file('gobuda-home.html'),
    'https://cinemamom.hu/': file('mom-home.html'),
    'https://urania-nf.hu/musoron': '<html>layout changed</html>',
    [cirko.URL_PROGRAM]: new TextDecoder('iso-8859-2').decode(file('cirko-home.html', null)),
  });
  const wrapped = async (url) => (/\/jegyrendeles\/\d+$/.test(url) ? order : fetchText(url));
  const doc = await runAll({ fetchText: wrapped, now: NOW });
  const st = Object.fromEntries(Object.entries(doc.cinemas).map(([k, v]) => [k, v.status]));
  assert.deepEqual(st, {
    'cc-arena': 'disabled', 'cc-westend': 'disabled', 'cc-allee': 'disabled', mom: 'ok', etele: 'ok', gobuda: 'ok',
    puskin: 'disabled', muvesz: 'disabled', toldi: 'disabled', taban: 'disabled', kino: 'disabled',
    urania: 'structure_changed', bem: 'disabled', cirko: 'ok',
  });
  assert.equal(doc.showtimes.filter((s) => s.cinemaId === 'urania').length, 0);
  for (const s of doc.showtimes) {
    assert.ok(s.rawTitle && s.title && s.startsAt && s.bookingUrl, s.id);
    assert.ok(['OV', 'DUB', 'SUB-EN', 'HU', null].includes(s.lang));
  }
});

// ---------------------------------------------------------------- full-price discovery
import { extractFullPrice, findValidFrom, parsePannoniaPriceTable, discoverCinemaPrice, priceForShow } from '../src/scrapers/prices.js';

const priceRoutes = () => ({
  'https://api.etelecinema.hu/api/v1/faq': file('etele-faq.json'),
  'https://urania-nf.hu/jegyek': file('urania-jegyek.html'),
  'https://urania-nf.hu/gyik': file('urania-gyik.html'),
  'https://www.cirkogejzir.hu/jegyinfo/': new TextDecoder('iso-8859-2').decode(file('cirko-jegyinfo.html', null)),
  'https://gobudamozi.hu/jegyarak': file('gobuda-jegyarak.html'),
  'https://cinemamom.hu/jegyarak': file('mom-jegyarak.html'),
});

test('extractFullPrice: "teljes árú" first, then the single named ordinary price, else nothing', () => {
  assert.deepEqual(extractFullPrice('2D és 3D Teljes árú mozijegy: 3.500 Ft 2D és 3D Kedvezményes árú mozijegy: 3.000 Ft'),
    { huf: 3500, label: 'Teljes árú jegy', rule: 'full', validFrom: null });
  assert.deepEqual(extractFullPrice('Jegyárak: Alapár: 3500 Ft. Kedvezményes nap hétfő és kedd: 2500 Ft.'),
    { huf: 3500, label: 'Alapár', rule: 'only', validFrom: null });
  assert.equal(extractFullPrice('A normál mozijegy 2800 Ft.').huf, 2800);
  assert.equal(extractFullPrice('Kedvezményes jegy 2 500 Ft, diák 2 000 Ft'), null, 'no full/base price -> nothing is guessed');
  assert.equal(findValidFrom('Bruttó fogyasztói árak 2026. szeptember 17-től: Teljes árú mozijegy: 3.500 Ft', 60), '2026-09-17');
  assert.equal(findValidFrom('Teljes árú jegy 2026.12.10.-től', 5), '2026-12-10');
});

test('price discovery from real price / FAQ pages', async () => {
  const fetchText = stub(priceRoutes());
  const at = (id, now = NOW) => discoverCinemaPrice(id, { fetchText, now });

  const e = (await at('etele')).price;
  assert.equal(e.huf, 3500);
  assert.equal(e.validFrom, '2026-09-17');
  assert.equal(e.sourceKind, 'faq');
  assert.deepEqual(e.extra, { kidsHuf: 3200, premiumHuf: 12990 });

  const c = (await at('cirko')).price;
  assert.deepEqual([c.huf, c.label, c.rule], [3500, 'Alapár', 'only']);

  const u = (await at('urania')).price;
  assert.equal(u.huf, 3100, 'the dedicated price page wins over the FAQ');
  assert.deepEqual(u.conflicts.map((x) => x.huf), [2800], 'the FAQ disagrees; recorded, not hidden');

  const g = (await at('gobuda')).price;
  assert.equal(g.huf, 3380);
  assert.deepEqual(g.upcoming, [{ huf: 3490, validFrom: '2026-12-10' }]);
  assert.equal((await at('gobuda', new Date('2026-12-11T10:00:00+01:00'))).price.huf, 3490, 'newer list applies after its start date');
  assert.equal((await at('mom')).price.huf, 3690);
  assert.equal(parsePannoniaPriceTable(file('gobuda-jegyarak.html')).find((r) => r.label === 'Teljes árú jegy').huf, 3380);
});

test('price discovery: missing pages are reported, never estimated', async () => {
  const r = await discoverCinemaPrice('etele', { fetchText: async () => { throw new Error('HTTP 500'); }, now: NOW });
  assert.equal(r.status, 'error');
  assert.equal(r.price, undefined);
  const r2 = await discoverCinemaPrice('cirko', { fetchText: async () => '<html><body>nincs ár</body></html>', now: NOW });
  assert.equal(r2.status, 'not_found');
  assert.equal((await discoverCinemaPrice('bem', { fetchText: null, now: NOW })).status, 'not_found');
});

test('priceForShow: show-level price wins; ETELE rooms; Uránia special series; single-category rule', () => {
  const cin = (id, price) => ({ price });
  const eteleP = { huf: 3500, label: 'Teljes árú jegy', validFrom: '2026-09-17', extra: { kidsHuf: 3200, premiumHuf: 12990 } };
  const sh = (o) => ({ cinemaId: 'etele', startsAt: '2026-12-01T10:00:00+01:00', rawTitle: 'X', hall: '3. Terem', extra: { screenFeature: 'Twin seat,Standard Seat' }, ...o });
  assert.deepEqual(priceForShow(sh({}), cin('etele', eteleP)), { huf: 3500, label: 'Teljes árú jegy', basis: 'cinema' });
  assert.equal(priceForShow(sh({ hall: '10. Terem', extra: { screenFeature: "Kid's Room" } }), cin('etele', eteleP)).huf, 3200);
  assert.equal(priceForShow(sh({ hall: '12. Terem', extra: { screenFeature: 'Recliners,Premium Single Seat' } }), cin('etele', eteleP)).huf, 12990);
  assert.equal(priceForShow(sh({ hall: '19. Terem', extra: { screenFeature: 'Recliners,Premium Single Seat' } }), cin('etele', eteleP)), null, 'premium-seat hall not named in the FAQ -> no price');
  assert.equal(priceForShow(sh({ startsAt: '2026-08-01T10:00:00+02:00' }), cin('etele', eteleP)), null, 'price not yet valid at that date');
  assert.equal(priceForShow({ cinemaId: 'urania', startsAt: '2026-12-02T19:00:00+01:00', rawTitle: 'Metropolitan Opera Live in HD: Tosca' }, cin('urania', { huf: 3100, label: 'Teljes árú jegy' })), null);
  assert.equal(priceForShow({ cinemaId: 'urania', startsAt: '2026-12-02T19:00:00+01:00', rawTitle: 'Analóg szerelem' }, cin('urania', { huf: 3100, label: 'Teljes árú jegy' })).huf, 3100);
  const cirko = priceForShow({ cinemaId: 'cirko', startsAt: '2026-12-02T19:00:00+01:00', rawTitle: 'Rose' }, cin('cirko', { huf: 3500, label: 'Alapár' }));
  assert.equal(cirko.huf, 3500);
  assert.match(cirko.note, /2500/);
  // Pannónia: full price per show; a lone non-"teljes" category is used; several non-full categories -> nothing
  const g = (prices) => ({ cinemaId: 'gobuda', startsAt: '2026-12-02T19:00:00+01:00', rawTitle: 'X', prices });
  assert.equal(priceForShow(g([{ type: 'reduced', huf: 2850 }, { type: 'full', label: 'Teljes árú jegy', huf: 3380 }]), {}).huf, 3380);
  assert.deepEqual(priceForShow(g([{ type: 'other', label: 'ROH előadás', huf: 3900 }]), {}), { huf: 3900, label: 'ROH előadás', basis: 'show', note: 'only' });
  assert.equal(priceForShow(g([{ type: 'reduced', huf: 2850 }, { type: 'other', huf: 2000 }]), {}), null);
});

test('runAll attaches cinema-level full price to every showtime of that cinema', async () => {
  const routes = priceRoutes();
  const fetchText = async (url) => {
    if (url in routes) return routes[url];
    if (url === etele.SCREENINGS_URL) return file('etele-screenings.json');
    throw new Error(`unexpected ${url}`);
  };
  const doc = await runAll({ fetchText, now: NOW, cinemas: CINEMAS.filter((c) => c.id === 'etele') });
  assert.equal(doc.cinemas.etele.priceStatus, 'ok');
  assert.equal(doc.cinemas.etele.price.huf, 3500);
  const byHall = Object.fromEntries(doc.showtimes.map((s) => [s.hall, s.price]));
  assert.deepEqual(byHall['1. Terem'], { huf: 3500, label: 'Teljes árú jegy', basis: 'cinema' });
  assert.equal(byHall['19. Terem'], null, 'a premium-seat hall the FAQ does not price gets no price');
});
