// Release matching rules. Run: cd server && npm test
// Each case: a store book, a release name from a real indexer, and whether we should auto-grab it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'bookreaderr-test-'));
const { _judge } = await import('../src/prowlarr.js');

const cases = [
  ['The Woods', { authors: ['Harlan Coben'] }, 'Harlan Coben  The Boy from the Woods mp3', false, 'longer, different title'],
  ['The Woods', { authors: ['Harlan Coben'] }, 'Harlan Coben - The Woods (Unabridged) mp3', true],
  ['Secrets', { authors: ['Bob Woodward'], subtitle: "A Reporter's Memoir" }, 'Vibe: The Secrets of Strong Connections in a Lonely World audiobook', false, 'title inside another title'],
  ['Close to Home: A Yorkshire Murder Mystery (DCI Harry Grimm Book 1)', { authors: ['David J. Gatward'] }, 'Aitch  Close To Home (2022) Mp3 320kbps [PMEDIA]', false, 'music album'],
  ['Close to Home: A Yorkshire Murder Mystery (DCI Harry Grimm Book 1)', { authors: ['David J. Gatward'], series: [{ title: 'DCI Harry Grimm', sequence: '1' }] }, 'David J Gatward - Close to Home - DCI Harry Grimm 01 [m4b]', true],
  ['Hell Difficulty Tutorial 7: A LitRPG Adventure', { authors: ['Cerim'], series: [{ title: 'Hell Difficulty Tutorial', sequence: '7' }] }, 'Hell Difficulty Tutorial series by Cerim (1 3)', false, 'wrong book number'],
  ['Hell Difficulty Tutorial 7: A LitRPG Adventure', { authors: ['Cerim'] }, 'Cerim - Hell Difficulty Tutorial 7 [M4B]', true],
  ['Heroes', { authors: ['Stephen Fry'] }, 'Heroes by Stephen Fry (M4B, 64 Kbps)', true],
  ['Spawn World', { authors: ['B.V. Larson'], series: [{ title: 'Undying Mercenaries', sequence: '26' }] }, 'B V Larson  Spawn World Undying Mercenaries Book 26', true],
  ['Middlemarch', { authors: ['George Eliot'] }, 'Middlemarch - George Eliot Read by Juliet Stevenson', true],
  ['The Forest', { authors: ['Mark Dawson'] }, 'The Forest 2016 1080p BluRay x264', false, 'movie'],
  ['Project Hail Mary', { authors: ['Andy Weir'] }, 'Project Hail Mary.epub', false, 'ebook'],
  ['Project Hail Mary', { authors: ['Andy Weir'] }, 'Project Hail Mary - Andy Weir [Audiobook]', true],
  ['Vietnam', { authors: ['Max Hastings'], subtitle: 'An Epic Tragedy, 1945-1975' }, 'Vietnam: An Epic Tragedy, 1945-1975 by Max Hastings (.mp3)', true, 'own subtitle after title'],
  ['Vietnam', { authors: ['Max Hastings'], subtitle: 'An Epic Tragedy, 1945-1975' }, 'Vietnam War - Photographs By A Combat Medic', false],
  ['The Infinite Extent', { authors: ['Dennis E. Taylor'], series: [{ title: 'Bobiverse', sequence: '6' }] }, 'Dennis E Taylor   Bobiverse 6   The Infinite Extent m4b', true, 'series before title'],
  ['The Infinite Extent', { authors: ['Dennis E. Taylor'], series: [{ title: 'Bobiverse', sequence: '6' }] }, 'Not Till We Are Lost: Bobiverse, Book 5 - Dennis E. Taylor', false, 'other book in series'],
  ['Henry VIII: King and Court', { authors: ['Alison Weir'] }, 'The Six Wives of Henry VIII by Alison Weir', false, 'other book by author'],
  ['Redwood', { authors: ['Ben Macintyre'] }, 'Redwood m4b', false, 'short title without author'],
  ['Time After Time', { authors: ['Chris Atkins'] }, 'Various Artists After Work All Time Hits (2022) Mp3 320kbps', false, 'music'],
];

for (const [title, book, release, want, why] of cases) {
  test(`${want ? 'grab' : 'skip'}: "${release}" for "${title}"${why ? ` (${why})` : ''}`, () => {
    assert.equal(!!_judge(release, { title, ...book }).confident, want);
  });
}

test('grab: title from another store counts ("Vietnam: An Epic Tragedy" in the US store)', () => {
  const book = { title: 'Vietnam', subtitle: 'An Epic History of a Divisive War 1945-1975', authors: ['Max Hastings'], _alts: [{ title: 'Vietnam', subtitle: 'An Epic Tragedy, 1945-1975' }] };
  assert.equal(!!_judge('Vietnam: An Epic Tragedy, 1945-1975 by Max Hastings (.mp3)', book).confident, true);
  assert.equal(!!_judge('Vietnam: An Epic Tragedy, 1945-1975 by Max Hastings (.mp3)', { ...book, _alts: [] }).confident, false);
});
