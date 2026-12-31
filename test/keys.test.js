const test = require('node:test');
const assert = require('node:assert/strict');

const area = () => {
  const data = {};
  return {
    data,
    get: async (keys) => structuredClone(Object.fromEntries([].concat(keys).filter((key) => key in data).map((key) => [key, data[key]]))),
    set: async (items) => void Object.assign(data, structuredClone(items)),
    remove: async (keys) => [].concat(keys).forEach((key) => delete data[key]),
  };
};
const [local, session] = [area(), area()];
globalThis.chrome = { storage: { local, session } };
// Tarayıcıdaki IndexedDB'nin yerine; gerçeği uçtan uca testlerde denenir.
const secret = new Map();
globalThis.UTA = {
  database: () => ({
    get: async (key) => structuredClone(secret.get(key)),
    put: async (key, value) => void secret.set(key, structuredClone(value)),
  }),
};
require('../extension/src/gemini.js');
require('../extension/src/keys.js');
const { loadKeys, addKeys, removeKey, loadRests, clearRests, translateWithKeys, testKey, migrateKeys } = globalThis.UTA;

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
  secret.clear();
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

test('anahtarlar ders sayfasındaki betiğin okuyabildiği depoya yazılmaz', async () => {
  await reset('cok-gizli');
  assert.ok(!JSON.stringify(local.data).includes('cok-gizli'));
  const before = local.data.keysChanged;
  await new Promise((resolve) => setTimeout(resolve, 2));
  await addKeys('baska');
  assert.notEqual(local.data.keysChanged, before, 'açık ders ve sayfalar değişikliği duyar');
});

test('eski sürümlerin anahtarları yeni yerine taşınır, eski yerinden silinir', async () => {
  await reset('b');
  Object.assign(local.data, { geminiKey: 'en-eski', geminiKeys: [{ id: '1', key: 'a' }, { id: '2', key: 'b' }] });
  await migrateKeys();
  await migrateKeys();
  assert.deepEqual(await names(), ['b', 'a', 'en-eski']);
  assert.equal((await loadKeys())[1].id, '1');
  assert.ok(!('geminiKey' in local.data) && !('geminiKeys' in local.data));
});
