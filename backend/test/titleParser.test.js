import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTitle, resolveFilm, similarity, fold } from '../src/titleParser.js';

test('Hungarian dubbed marker', () => {
  assert.deepEqual(parseTitle('Dűne: Harmadik rész (szink.)'), {
    title: 'Dűne: Harmadik rész', lang: 'DUB', formats: [], tags: [],
  });
});

test('IMAX 2D OV', () => {
  assert.deepEqual(parseTitle('Dune: Part Three IMAX 2D OV'), {
    title: 'Dune: Part Three', lang: 'OV', formats: ['IMAX', '2D'], tags: [],
  });
});

test('Dolby Atmos, ScreenX, 4DX, 35mm, VIP', () => {
  assert.deepEqual(parseTitle('Neon Meridian - Dolby Atmos [VIP]').formats.sort(), ['Atmos', 'VIP']);
  assert.deepEqual(parseTitle('Rakéta Rex 3 ScreenX 3D szinkron').formats.sort(), ['3D', 'ScreenX']);
  assert.deepEqual(parseTitle('Casablanca 35mm feliratos').formats, ['35mm']);
  assert.equal(parseTitle('Rakéta Rex 4DX').formats[0], '4DX');
});

test('English subtitles win over generic OV', () => {
  assert.equal(parseTitle('Kékhold (English subtitles)').lang, 'SUB-EN');
  assert.equal(parseTitle('Kékhold angol felirattal').lang, 'SUB-EN');
});

test('plain title is untouched', () => {
  assert.deepEqual(parseTitle('Az utolsó szezon'), { title: 'Az utolsó szezon', lang: null, formats: [], tags: [] });
});

test('similarity ignores diacritics and case', () => {
  assert.equal(similarity('Dűne', 'DUNE'), 1);
  assert.ok(similarity('Mélyvíz', 'Melyviz') === 1);
});

const TMDB = [
  { id: 1, title: 'Dűne: Harmadik rész', original_title: 'Dune: Part Three', year: 2026 },
  { id: 2, title: 'Dűne: Második rész', original_title: 'Dune: Part Two', year: 2024 },
  { id: 3, title: 'Mélyvíz', original_title: 'Deep Water', year: 2022 },
];

test('resolveFilm picks the right Dune part from both languages', () => {
  assert.equal(resolveFilm('Dűne: Harmadik rész (szink.)', TMDB).match.id, 1);
  assert.equal(resolveFilm('Dune: Part Three IMAX 2D OV', TMDB).match.id, 1);
  assert.equal(resolveFilm('Dune: Part Two OV', TMDB).match.id, 2);
});

test('resolveFilm returns null below threshold (manual review queue)', () => {
  assert.equal(resolveFilm('Teljesen ismeretlen film', TMDB).match, null);
});

test('"- Original language with Hungarian subtitles" suffix (Cinema MOM) is stripped and means OV', () => {
  assert.deepEqual(parseTitle('Dune: Part Three - Original language with Hungarian subtitles'), {
    title: 'Dune: Part Three', lang: 'OV', formats: [], tags: [],
  });
  assert.equal(parseTitle('Hexe - A varázslat birodalma').title, 'Hexe - A varázslat birodalma');
});

test('premiere / preview labels are stripped into tags so the film groups with its other screenings', () => {
  assert.deepEqual(parseTitle('Alattunk dobog | PREMIER'), { title: 'Alattunk dobog', lang: null, formats: [], tags: ['premiere'] });
  assert.deepEqual(parseTitle('Szikrázó csók | PREMIER ELŐTT').tags, ['preview']);
  assert.equal(parseTitle('Dűne - Harmadik rész | Premier előtti vetítés').title, 'Dűne - Harmadik rész');
  assert.equal(fold(parseTitle('Dűne - Harmadik rész | Premier előtti vetítés').title), fold('Dűne: Harmadik rész'));
  assert.equal(parseTitle('Premier').title, 'Premier', 'a bare title is not a label');
});

test('Infinity Vision suffix is a format, not part of the title', () => {
  const p = parseTitle('Bosszúállók: Doctor Doom ébredése - Infinity Vision');
  assert.equal(p.title, 'Bosszúállók: Doctor Doom ébredése');
  assert.deepEqual(p.formats, ['INFINITY VISION']);
});
