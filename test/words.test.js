const test = require('node:test');
const assert = require('node:assert/strict');

let data = {};
globalThis.chrome = {
  storage: { local: {
    get: async (defaults) => structuredClone(typeof defaults === 'string' ? { [defaults]: data[defaults] } : { ...defaults, ...data }),
    set: async (items) => void Object.assign(data, structuredClone(items)),
  } },
};
require('../extension/src/words.js');
const { wordId, loadWords, addWord, removeWord } = globalThis.UTA;

const bank = { word: 'Bank', meaning: 'kıyısında', base: 'kıyı', sentence: 'I sat on the bank.' };

test('kelime eklenir, aynı anlam iki kez eklenmez, yeni eklenen üstte', async () => {
  await addWord(bank, 1);
  await addWord({ ...bank, word: 'bank', meaning: 'kıyıya' }, 2);
  await addWord({ word: 'bank', meaning: 'bankada', base: 'banka' }, 3);
  const words = await loadWords();
  assert.deepEqual(words.map((w) => w.base), ['banka', 'kıyı']);
  assert.equal(words[1].addedAt, 1);
});

test('kelime silinir', async () => {
  await removeWord(wordId(bank));
  assert.deepEqual((await loadWords()).map((w) => w.base), ['banka']);
});

test('aynı anda eklenen kelimeler birbirini ezmez', async () => {
  data = {};
  await Promise.all(['a', 'b', 'c'].map((word) => addWord({ word, meaning: word, base: '' })));
  assert.equal((await loadWords()).length, 3);
});
