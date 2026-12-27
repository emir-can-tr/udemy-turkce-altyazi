const test = require('node:test');
const assert = require('node:assert/strict');
require('../extension/src/overlay.js');
const { pickLines } = globalThis.UTA;

const cue = { en: 'Hello there', tr: 'Merhaba' };

test('pickLines: tek mod yalnızca Türkçe', () => {
  assert.deepEqual(pickLines(cue, 'tr'), { main: 'Merhaba', lang: 'tr', original: '' });
});

test('pickLines: çift mod iki satır', () => {
  assert.deepEqual(pickLines(cue, 'dual'), { main: 'Merhaba', lang: 'tr', original: 'Hello there' });
});

test('pickLines: çeviri yoksa İngilizce bir kez görünür', () => {
  const pending = { en: 'Hello there', tr: null };
  for (const mode of ['tr', 'dual']) {
    assert.deepEqual(pickLines(pending, mode), { main: 'Hello there', lang: 'en', original: '' });
  }
});

test('pickLines: çeviri İngilizceyle aynıysa tekrarlanmaz, satır yoksa boş', () => {
  assert.equal(pickLines({ en: 'Node.js', tr: 'Node.js' }, 'dual').original, '');
  assert.deepEqual(pickLines(undefined, 'dual'), { main: '', lang: 'tr', original: '' });
});
