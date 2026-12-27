const test = require('node:test');
const assert = require('node:assert/strict');

const data = {};
globalThis.chrome = {
  storage: {
    local: {
      get: async (key) => (key in data ? { [key]: structuredClone(data[key]) } : {}),
      set: async (items) => void Object.assign(data, structuredClone(items)),
      remove: async (keys) => [].concat(keys).forEach((k) => delete data[k]),
    },
  },
};
require('../extension/src/cache.js');
const { cacheKey, loadCache, saveCache } = globalThis.UTA;

test('cacheKey: aynı altyazı aynı, farklı altyazı farklı anahtar', () => {
  assert.equal(cacheKey('WEBVTT a'), cacheKey('WEBVTT a'));
  assert.notEqual(cacheKey('WEBVTT a'), cacheKey('WEBVTT b'));
});

test('kaydedilen çeviri, yarım kalmış olsa da terim imzalarıyla geri gelir', async () => {
  await saveCache('tr:1', { tr: ['A', null, 'C'], sig: ['', '', 'hook:'] });
  assert.deepEqual(await loadCache('tr:1', 3), { tr: ['A', null, 'C'], sig: ['', '', 'hook:'] });
  assert.deepEqual(await loadCache('tr:yok', 2), { tr: [null, null], sig: ['', ''] });
  assert.deepEqual(await loadCache('tr:1', 1), { tr: [null], sig: [''] }, 'uzunluk tutmuyorsa kullanılmaz');
});

test('eski sürümün kayıtları kullanılmaya devam eder', async () => {
  data['tr:eski'] = ['A', null];
  assert.deepEqual(await loadCache('tr:eski', 2), { tr: ['A', null], sig: ['', ''] });
  delete data['tr:eski'];
});

test('en çok 300 ders tutulur, en eski silinir', async () => {
  for (let i = 0; i < 305; i++) await saveCache(`tr:d${i}`, { tr: ['x'], sig: [''] }, 1000 + i);
  const kept = Object.keys(data).filter((k) => k.startsWith('tr:'));
  assert.equal(kept.length, 300);
  assert.ok(!('tr:d0' in data));
  assert.ok('tr:d304' in data);
});
