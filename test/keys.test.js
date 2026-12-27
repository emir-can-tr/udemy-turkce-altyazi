const test = require('node:test');
const assert = require('node:assert/strict');

const area = () => {
  const data = {};
  return {
    data,
    get: async (key) => (key in data ? { [key]: structuredClone(data[key]) } : {}),
    set: async (items) => void Object.assign(data, structuredClone(items)),
    remove: async (keys) => [].concat(keys).forEach((key) => delete data[key]),
  };
};
const [local, session] = [area(), area()];
globalThis.chrome = { storage: { local, session } };
require('../extension/src/gemini.js');
require('../extension/src/keys.js');
const { loadKeys, addKeys, removeKey, loadRests, clearRests, translateWithKeys, testKey, migrateKey } = globalThis.UTA;

const job = { course: 'c', texts: ['Hi.'], ids: [0], glossary: {} };
const ok = { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '[{"i":0,"tr":"Selam."}]' } }] }) };
const limited = (message) => ({ ok: false, status: 429, headers: new Headers(), text: async () => message });
// Anahtara göre yanıt veren sahte Gemini; hangi anahtarların denendiğini tutar.
const network = (responses) => {
  const used = [];
  return { used, fetchImpl: async (_url, init) => {
    const key = init.headers.Authorization.slice(7);
    used.push(key);
    return responses[key];
  } };
};
const reset = async (text = '') => {
  delete local.data.geminiKeys;
  await clearRests();
  await addKeys(text);
};
const names = async () => (await loadKeys()).map(({ key }) => key);

test('birkaç anahtar alt alta eklenir, aynısı iki kez eklenmez, silinir', async () => {
  await reset(' a\nb \n\n a');
  assert.deepEqual(await names(), ['a', 'b']);
  assert.deepEqual((await addKeys('b, c')).map(({ key }) => key), ['c']);
  assert.deepEqual(await names(), ['a', 'b', 'c']);
  await removeKey((await loadKeys())[1].id);
  assert.deepEqual(await names(), ['a', 'c']);
});

test('kotası biten anahtar atlanır, sıradakine geçilir; sonraki istekte boşuna denenmez', async () => {
  await reset('a b c');
  const { used, fetchImpl } = network({ a: limited('PerDay'), b: limited('PerDay'), c: ok });
  assert.deepEqual(await translateWithKeys(job, { fetchImpl, now: () => 1000 }), { lines: [[0, 'Selam.']] });
  await translateWithKeys(job, { fetchImpl, now: () => 2000 });
  assert.deepEqual(used, ['a', 'b', 'c', 'c']);
});

test('dinlenme süresi dolunca ilk anahtara dönülür', async () => {
  await reset('a b');
  await translateWithKeys(job, { ...network({ a: limited('PerDay'), b: ok }), now: () => 0 });
  const later = network({ a: ok, b: ok });
  await translateWithKeys(job, { fetchImpl: later.fetchImpl, now: () => 3_600_001 });
  assert.deepEqual(later.used, ['a']);
  assert.deepEqual(await loadRests(), {});
});

test('hepsi dolunca en kısa bekleme ve neden döner', async () => {
  await reset('a b');
  const { used, fetchImpl } = network({ a: limited('PerDay'), b: limited('Please retry in 20s.') });
  assert.deepEqual(await translateWithKeys(job, { fetchImpl, now: () => 0 }), { waitMs: 20_000, reason: 'Gemini kullanım sınırı doldu.' });
  assert.equal((await translateWithKeys(job, { fetchImpl, now: () => 5000 })).waitMs, 15_000);
  assert.equal(used.length, 2);
});

test('anahtar yoksa söylenir', async () => {
  await reset();
  await assert.rejects(translateWithKeys(job), /anahtarı girilmemiş/);
});

test('testKey: yalnızca seçileni dener, sonucu dinlenmeye yansıtır', async () => {
  await reset('a b');
  const [, second] = await loadKeys();
  await assert.rejects(testKey(second.id, network({ b: limited('PerDay') })), /sınırı doldu/);
  assert.deepEqual(Object.keys(await loadRests()), [second.id]);
  await testKey(second.id, network({ b: ok }));
  assert.deepEqual(await loadRests(), {});
});

test('1.3.0’daki anahtar listeye taşınır', async () => {
  await reset();
  local.data.geminiKey = 'eski';
  await migrateKey();
  await migrateKey();
  assert.deepEqual(await names(), ['eski']);
  assert.ok(!('geminiKey' in local.data));
});
