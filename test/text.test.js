const test = require('node:test');
const assert = require('node:assert/strict');
require('../extension/src/vtt.js');
require('../extension/src/sentences.js');
const { parseVtt, cueIndexAt, groupCues, splitTranslation } = globalThis.UTA;

test('parseVtt: saat, etiket, kaçış ve çok satır', () => {
  const vtt = '\uFEFFWEBVTT\r\n\r\nNOTE yorum\r\nsatır\r\n\r\n1\r\n00:01.500 --> 00:03.000 align:start\r\n<v Bob>Hello &amp; <i>welcome</i>\r\nback\r\n\r\n01:00:00.000 --> 01:00:02.250\r\na &lt;div&gt; tag\r\n';
  assert.deepEqual(parseVtt(vtt), [
    { start: 1.5, end: 3, text: 'Hello & welcome back' },
    { start: 3600, end: 3602.25, text: 'a <div> tag' },
  ]);
});

test('parseVtt: boş metinli ve bozuk bloklar atlanır, sıralanır', () => {
  const vtt = 'WEBVTT\n\n00:05.000 --> 00:06.000\nsecond\n\n00:01.000 --> 00:02.000\n \n\nbozuk\n\n00:02.000 --> 00:03.000\nfirst';
  assert.deepEqual(parseVtt(vtt).map((c) => c.text), ['first', 'second']);
  assert.deepEqual(parseVtt(''), []);
});

test('cueIndexAt: içinde, boşlukta, sınırda', () => {
  const cues = [{ start: 1, end: 2 }, { start: 2, end: 3 }, { start: 5, end: 6 }];
  assert.equal(cueIndexAt(cues, 0.5), -1);
  assert.equal(cueIndexAt(cues, 1), 0);
  assert.equal(cueIndexAt(cues, 2), 1);
  assert.equal(cueIndexAt(cues, 4), -1);
  assert.equal(cueIndexAt(cues, 5.9), 2);
  assert.equal(cueIndexAt(cues, 6), -1);
});

const cue = (text, i, gap = 0) => ({ start: i * 2 + gap, end: i * 2 + 2 + gap, text });

test('groupCues: cümle bitene kadar birleştirir', () => {
  const cues = ['In this lecture we', 'will build an API.', 'Ready?', 'He said "go."', 'Then we'].map((t, i) => cue(t, i));
  assert.deepEqual(groupCues(cues), [
    { from: 0, to: 1, text: 'In this lecture we will build an API.' },
    { from: 2, to: 2, text: 'Ready?' },
    { from: 3, to: 3, text: 'He said "go."' },
    { from: 4, to: 4, text: 'Then we' },
  ]);
});

test('groupCues: noktalamasız altyazıda 6 satır ve 300 karakter sınırı', () => {
  const short = Array.from({ length: 14 }, (_, i) => cue('word word', i));
  assert.deepEqual(groupCues(short).map((g) => [g.from, g.to]), [[0, 5], [6, 11], [12, 13]]);
  const long = Array.from({ length: 4 }, (_, i) => cue('x'.repeat(140), i));
  for (const g of groupCues(long)) assert.ok(g.text.length <= 300);
});

test('groupCues: uzun sessizlikte böler', () => {
  const groups = groupCues([cue('first part', 0), cue('second part', 1, 5)]);
  assert.equal(groups.length, 2);
});

test('splitTranslation: bütün kelimeler sırayla korunur', () => {
  const tr = 'Bu dersimizde Node ve Express ile bir REST API oluşturacağız ve ardından onu dağıtacağız.';
  const parts = splitTranslation(tr, [30, 40, 20]);
  assert.equal(parts.length, 3);
  assert.equal(parts.join(' '), tr);
  for (const p of parts) assert.ok(p.length > 0);
});

test('splitTranslation: yakınsa noktalamadan böler', () => {
  assert.deepEqual(splitTranslation('Merhaba arkadaşlar, bugün yeni konuya geçiyoruz.', [20, 26]),
    ['Merhaba arkadaşlar,', 'bugün yeni konuya geçiyoruz.']);
});

test('splitTranslation: kelime azsa satır boş kalmaz', () => {
  assert.deepEqual(splitTranslation('Hadi başlayalım!', [10, 10, 10, 10]).filter((p) => !p), []);
  assert.deepEqual(splitTranslation('Evet.', [5, 5]), ['Evet.', 'Evet.']);
  assert.deepEqual(splitTranslation('Tek satır.', [9]), ['Tek satır.']);
});

test('bozuk karakter kodu dersi durdurmaz, yalnızca o kod atlanır', () => {
  const read = (text) => UTA.parseVtt(`WEBVTT\n\n00:01.000 --> 00:02.000\n${text}\n`)[0].text;
  assert.equal(read('a &#99999999; b &#xD800; c'), 'a b c');
  assert.equal(read('it&#x27;s &#39;ok&#39;'), "it's 'ok'");
  assert.equal(read('&constructor; &amp;lt;'), '&constructor; &lt;');
});
