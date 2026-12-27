const test = require('node:test');
const assert = require('node:assert/strict');

const data = {};
globalThis.chrome = {
  storage: {
    local: {
      get: async (key) => (key in data ? { [key]: structuredClone(data[key]) } : {}),
      set: async (items) => void Object.assign(data, structuredClone(items)),
    },
  },
};
require('../extension/src/terms.js');
const { termId, termRules, findTerms, termSignature, isSoftware, loadTerms, saveTerm, removeTerm, releaseTerm } = globalThis.UTA;

const texts = (text, rules) => findTerms(text, rules).map((found) => [text.slice(found.start, found.end), found.text]);

test('termId: çoğul, büyük harf ve iyelik eki aynı terime düşer', () => {
  assert.equal(termId('Hooks'), termId('hook'));
  assert.equal(termId('branches'), termId('branch'));
  assert.equal(termId('Queries'), termId('query'));
  assert.equal(termId("React's"), termId('react'));
  assert.equal(termId('Pull  Requests'), termId('pull request'));
  assert.notEqual(termId('class'), termId('clas'));
  assert.notEqual(termId('C#'), termId('C'));
});

test('findTerms: kullanıcının terimleri, ekleri ve noktalamasıyla bulunur', () => {
  const rules = termRules([{ en: 'Spring Boot', tr: '' }, { en: 'hook', tr: 'kanca' }, { en: 'C#', tr: '' }], false);
  assert.deepEqual(texts("Now spring boot, C# and React's hooks. A hook!", rules), [
    ['spring boot', 'spring boot'],
    ['C#', 'C#'],
    ['hooks', 'kancalar'],
    ['hook', 'kanca'],
  ]);
  assert.deepEqual(texts('In spring. Boot it in C.', rules), [], 'cümle sınırını aşmaz, C ile C# karışmaz');
});

test('findTerms: çoğul eki ünlü uyumuna uyar, zaten çoğul karşılığa eklenmez', () => {
  const rules = termRules([{ en: 'node', tr: 'düğüm' }, { en: 'props', tr: 'özellikler' }], false);
  assert.deepEqual(texts('nodes and props', rules), [['nodes', 'düğümler'], ['props', 'özellikler']]);
});

test('hazır terimler yalnızca yazılım dersinde korunur', () => {
  assert.deepEqual(texts('We pass the props down.', termRules([], true)), [['props', 'props']]);
  assert.deepEqual(texts('We pass the props down.', termRules([], false)), []);
});

test('fiil de olabilen hazır terim yalnızca isimken korunur', () => {
  const rules = termRules([], true);
  assert.deepEqual(texts("Let's commit this.", rules), []);
  assert.deepEqual(texts('Look at the last commit.', rules), [['commit', 'commit']]);
  assert.deepEqual(texts('Create a new branch.', rules), [['branch', 'branch']]);
});

test('kullanıcının kuralı hazır terimi ezer; null normal çeviri demektir', () => {
  assert.deepEqual(texts('the props', termRules([{ en: 'props', tr: 'özellikler' }], true)), [['props', 'özellikler']]);
  assert.deepEqual(texts('the props', termRules([{ en: 'props', tr: null }], true)), []);
});

test('termSignature: kural değişince değişir, terim yoksa boştur', () => {
  const sign = (terms) => termSignature(findTerms('a hook', termRules(terms, false)));
  assert.equal(sign([]), '');
  assert.notEqual(sign([{ en: 'hook', tr: '' }]), sign([{ en: 'hook', tr: 'kanca' }]));
  assert.notEqual(sign([{ en: 'hook', tr: '' }]), '');
});

test('isSoftware: kurs adresi ve altyazıdan anlaşılır', () => {
  assert.equal(isSoftware('react-the-complete-guide', ['Open the browser.']), true);
  assert.equal(isSoftware('demo', ['We send JSON to the API.']), true);
  assert.equal(isSoftware('photography-masterclass', ['The aperture controls light.', 'Use props in the scene.']), false);
  assert.equal(isSoftware('songwriting', ['Every song needs a hook.', 'Tune the string.']), false);
});

test('terimler saklanır, aynı terim güncellenir, silinir', async () => {
  await Promise.all([saveTerm({ en: 'hook', tr: '' }), saveTerm({ en: 'React', tr: '' })]);
  await saveTerm({ en: 'Hooks', tr: 'kanca' });
  assert.deepEqual(await loadTerms(), [{ en: 'Hooks', tr: 'kanca' }, { en: 'React', tr: '' }]);
  await removeTerm('hook');
  assert.deepEqual(await loadTerms(), [{ en: 'React', tr: '' }]);
});

test('releaseTerm: hazır terim kapatılır, ötekinin kuralı silinir', async () => {
  await releaseTerm('React');
  await releaseTerm('props');
  assert.deepEqual(await loadTerms(), [{ en: 'props', tr: null }]);
});
