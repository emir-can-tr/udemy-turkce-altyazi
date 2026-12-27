const test = require('node:test');
const assert = require('node:assert/strict');
require('../extension/src/vtt.js');
require('../extension/src/translate.js');
require('../extension/src/lookup.js');
const { sentenceAt, sameRoot, lookupWord } = globalThis.UTA;

const reply = (body) => ({ ok: true, status: 200, json: async () => body });
// contexts: işaretli İngilizce → işaretli Türkçe
const google = (dictionary, contexts, log = []) => async (url, init) => {
  if (url.includes('/single')) return reply(dictionary);
  const q = new URLSearchParams(init.body).getAll('q');
  log.push(...q);
  return reply(q.map((text) => contexts[text] ?? text));
};

test('sentenceAt: kelimenin geçtiği cümle ve oradaki yeri', () => {
  const text = 'Okay. Click the button. Then wait.';
  assert.deepEqual(sentenceAt(text, text.indexOf('button')), { sentence: 'Click the button.', at: 10 });
  assert.deepEqual(sentenceAt('Use Node.js here', 4), { sentence: 'Use Node.js here', at: 4 });
});

test('sameRoot: çekimli Türkçe kelimeler', () => {
  for (const [a, b] of [['düğmeye', 'düğme'], ['kıyısında', 'kıyıya'], ['çalıştıralım', 'çalıştırmak'], ['durumunu', 'durum'], ['ağacı', 'ağaç'], ['koşuya', 'koşu']]) {
    assert.ok(sameRoot(a, b) > 0, `${a} ~ ${b}`);
  }
  for (const [a, b] of [['kıyısında', 'banka'], ['durumunu', 'devlet'], ['yapacağımız', 'yakmak'], ['', 'x']]) {
    assert.equal(sameRoot(a, b), 0, `${a} !~ ${b}`);
  }
});

const BANK = {
  dict: [{ pos: 'isim', terms: ['banka', 'kıyı', 'yığın', 'set', 'küme', 'sıra'] }, { pos: 'fiil', terms: ['yatırmak', 'yana yatmak'] }],
  definitions: [{ pos: 'isim', entry: [{ gloss: 'x', example: 'I paid the money into my bank' }, { gloss: 'y', example: 'willows lined the bank' }] }],
};
const BANK_TR = {
  'I sat on the river <b>bank</b> yesterday.': 'Dün nehrin <b>kıyısında</b> oturdum.',
  'I paid the money into my <b>bank</b>': 'Parayı <b>bankama</b> ödedim',
  'willows lined the <b>bank</b>': 'söğütler <b>kıyıya</b> dizildi',
};

test('lookupWord: anlam ve örnek cümledeki bağlama göre', async () => {
  const context = 'It was sunny. I sat on the river bank yesterday.';
  const result = await lookupWord({ word: 'bank', context, index: context.indexOf('bank') }, { fetchImpl: google(BANK, BANK_TR) });
  assert.deepEqual(result, {
    word: 'bank',
    meaning: 'kıyısında',
    inContext: true,
    base: 'kıyı',
    pos: 'isim',
    others: ['banka', 'yığın', 'set', 'küme'],
    sentence: 'I sat on the river bank yesterday.',
    sentenceTr: 'Dün nehrin kıyısında oturdum.',
    example: { en: 'willows lined the bank', tr: 'söğütler kıyıya dizildi', sameSense: true },
  });
});

test('lookupWord: aynı anlamda örnek yoksa belirtilir', async () => {
  const context = 'Pass the props.';
  const result = await lookupWord({ word: 'props', context, index: 9 }, {
    fetchImpl: google(
      { dict: [{ pos: 'isim', terms: ['destekler'] }], examples: { example: [{ text: 'Erika gets <b>props</b> for it' }] } },
      { 'Pass the <b>props</b>.': '<b>Özellikleri</b> geçir.', 'Erika gets <b>props</b> for it': 'Erika bunun için <b>övgü</b> alıyor' },
    ),
  });
  assert.equal(result.meaning, 'özellikleri');
  assert.equal(result.base, '');
  assert.equal(result.pos, '', 'sözlükle eşleşmeyen anlamın türü bilinmez');
  assert.equal(result.example.sameSense, false);
});

test('lookupWord: dilbilgisi kelimeleri tablodan, örnek olarak dersin cümlesi', async () => {
  const dict = { dict: [{ pos: 'isim', terms: ['irade', 'niyet'] }], definitions: [{ pos: 'isim', entry: [{ example: 'an iron will' }] }] };
  const tr = { 'We <b>will</b> go.': '<b>Gideceğiz</b>.', "<b>Don't</b> worry.": '<b>Endişelenmeyin</b>.' };
  const urls = [];
  const fetchImpl = (url, init) => (urls.push(url), google(dict, tr)(url, init));
  const will = await lookupWord({ word: 'will', context: 'We will go.', index: 3 }, { fetchImpl });
  assert.equal(will.inContext, false);
  assert.ok(!urls.some((url) => url.includes('/single')), 'sözlüğe boşuna sorulmaz');
  assert.match(will.meaning, /-ecek/);
  assert.deepEqual(will.others, []);
  assert.equal(will.pos, '');
  assert.deepEqual(will.example, { en: 'We will go.', tr: 'Gideceğiz.', sameSense: true });
  const dont = await lookupWord({ word: "Don't", context: "Don't worry.", index: 0 }, { fetchImpl: google(dict, tr) });
  assert.match(dont.meaning, /olumsuz/);
});

test('lookupWord: işaret çeviride kaybolursa sözlükteki ilk anlam', async () => {
  const dict = { dict: [{ pos: 'zarf', terms: ['yukarı', 'yukarıda'] }] };
  const lost = await lookupWord({ word: 'up', context: 'Set up', index: 4 }, { fetchImpl: google(dict, { 'Set <b>up</b>': 'Kur <b></b>' }) });
  assert.equal(lost.inContext, false);
  assert.equal(lost.meaning, 'yukarı');
  assert.deepEqual(lost.others, ['yukarıda']);
});

test('lookupWord: özel karakterler kaçışlanır, sözlüksüz kelime de çalışır', async () => {
  const log = [];
  const context = 'If <div> & useState match';
  const result = await lookupWord({ word: 'useState', context, index: context.indexOf('useState') }, {
    fetchImpl: google({}, { 'If &lt;div&gt; &amp; <b>useState</b> match': '&lt;div&gt; &amp; <b>useState</b> eşleşirse' }, log),
  });
  assert.equal(log[0], 'If &lt;div&gt; &amp; <b>useState</b> match');
  assert.equal(result.meaning, 'useState');
  assert.equal(result.sentenceTr, '<div> & useState eşleşirse');
  assert.equal(result.example, null);
});

test('lookupWord: aynı anlam iki türde varsa sözlüğün asıl tanımındaki tür seçilir', async () => {
  // Google'ın "component" için verdiği gerçek kayıt: iki türün puanı aynı
  const dict = {
    dict: [
      { pos: 'sıfat', terms: ['bileşen', 'tamamlayıcı'], entry: [{ word: 'bileşen', score: 0.18 }, { word: 'tamamlayıcı', score: 0.0007 }] },
      { pos: 'isim', terms: ['bileşen', 'parça'], entry: [{ word: 'bileşen', score: 0.18 }, { word: 'parça', score: 0.03 }] },
    ],
    definitions: [{ pos: 'isim', entry: [{ gloss: 'x' }] }],
  };
  const result = await lookupWord({ word: 'component', context: 'a component', index: 2 }, { fetchImpl: google(dict, { 'a <b>component</b>': 'bir <b>bileşen</b>' }) });
  assert.equal(result.pos, 'isim');
  assert.deepEqual(result.others, ['parça']);
});
