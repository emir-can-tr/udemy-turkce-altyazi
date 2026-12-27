const test = require('node:test');
const assert = require('node:assert/strict');
require('../extension/src/vtt.js');
require('../extension/src/translate.js');
const { makeBatches, translateTexts } = globalThis.UTA;

const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
const noSleep = async () => {};

test('makeBatches: izlenen yerden başlar, başa döner, hepsini kapsar', () => {
  const texts = Array.from({ length: 100 }, (_, i) => `cümle ${i}`);
  const batches = makeBatches(texts, 60);
  assert.equal(batches[0][0], 60);
  assert.ok(batches.every((b) => b.length <= 40));
  assert.deepEqual(batches.flat().sort((a, b) => a - b), texts.map((_, i) => i));
});

test('makeBatches: karakter sınırı ve hazır olanları atlama', () => {
  const texts = Array.from({ length: 30 }, () => 'x'.repeat(300));
  for (const b of makeBatches(texts, 0)) assert.ok(b.length * 300 <= 4000);
  assert.deepEqual(makeBatches(['a', 'b', 'c'], 0, ['A', null, 'C']), [[1]]);
  assert.deepEqual(makeBatches(['a'], 0, ['A']), []);
});

test('translateTexts: metinleri ayrı q alanlarında gönderir', async () => {
  let sent;
  const out = await translateTexts(['a & b', 'c'], {
    sleep: noSleep,
    fetchImpl: async (url, init) => {
      sent = { url, q: new URLSearchParams(init.body).getAll('q'), method: init.method };
      return reply(200, ['A ve B', 'C']);
    },
  });
  assert.deepEqual(out, ['A ve B', 'C']);
  assert.deepEqual(sent.q, ['a & b', 'c']);
  assert.equal(sent.method, 'POST');
  assert.match(sent.url, /^https:\/\/translate\.googleapis\.com\/.*sl=en&tl=tr/);
});

test('translateTexts: 429 ve ağ hatasında yeniden dener', async () => {
  let n = 0;
  const waits = [];
  const out = await translateTexts(['a'], {
    sleep: async (ms) => waits.push(ms),
    fetchImpl: async () => {
      n++;
      if (n === 1) return reply(429);
      if (n === 2) throw new TypeError('Failed to fetch');
      return reply(200, ['A']);
    },
  });
  assert.deepEqual(out, ['A']);
  assert.equal(waits.length, 2);
  assert.ok(waits[1] > waits[0]);
});

test('translateTexts: ısrarlı 429 anlaşılır hata olur, 400 yeniden denenmez', async () => {
  let n = 0;
  await assert.rejects(translateTexts(['a'], { sleep: noSleep, fetchImpl: async () => (n++, reply(429)) }), /sınırladı/);
  assert.equal(n, 4);
  n = 0;
  await assert.rejects(translateTexts(['a'], { sleep: noSleep, fetchImpl: async () => (n++, reply(400)) }), /400/);
  assert.equal(n, 1);
});

test('translateTexts: beklenmeyen yanıt kabul edilmez', async () => {
  await assert.rejects(translateTexts(['a', 'b'], { sleep: noSleep, fetchImpl: async () => reply(200, ['A']) }), /beklenmeyen/);
});

test('translateTexts: "Okay." Google\'a "Ok." diye gider ("Tamam aşkım" çevirisini önler)', async () => {
  let q;
  await translateTexts(['Okay. So this is it.', 'Not yet. OKAY!', 'Okay, so let us go', 'Okay?'], {
    sleep: noSleep,
    fetchImpl: async (_url, init) => reply(200, (q = new URLSearchParams(init.body).getAll('q'))),
  });
  assert.deepEqual(q, ['Ok. So this is it.', 'Not yet. Ok!', 'Okay, so let us go', 'Ok?']);
});

test('translateTexts: Google robot denetimine yönlendirirse sınırlama olarak anlaşılır', async () => {
  let init;
  const redirected = { ok: false, status: 0, type: 'opaqueredirect', json: async () => ({}) };
  await assert.rejects(translateTexts(['a'], { sleep: noSleep, fetchImpl: async (_url, options) => ((init = options), redirected) }), /sınırladı/);
  assert.equal(init.redirect, 'manual');
});

test('translateTexts: korunan terimler işaretlenir, işaretler ve kodlar yanıttan temizlenir', async () => {
  let sent;
  const out = await translateTexts(['Okay. A & the hooks here.', 'Hi'], {
    terms: [[{ start: 14, end: 19, text: 'kancalar' }], []],
    fetchImpl: async (url, init) => {
      sent = { url, q: new URLSearchParams(init.body).getAll('q') };
      return { ok: true, json: async () => ['Tamam. A &amp; <span translate="no" class="notranslate">kancalar</span> burada&#39;dır .', 'Selam'] };
    },
  });
  assert.match(sent.url, /format=html/);
  assert.deepEqual(sent.q, ['Ok. A &amp; the <span translate="no" class="notranslate">kancalar</span> here.', 'Hi']);
  assert.deepEqual(out, ["Tamam. A & kancalar burada'dır.", 'Selam']);
});

test('translateTexts: terim yoksa düz metin gönderilir', async () => {
  let url;
  await translateTexts(['a'], { terms: [[]], fetchImpl: async (u) => ((url = u), { ok: true, json: async () => ['b'] }) });
  assert.match(url, /format=text/);
});

test('makeBatches: sınırlar değiştirilebilir', () => {
  assert.deepEqual(makeBatches(['aaaa', 'bbbb', 'cccc'], 1, [], { maxTexts: 99, maxChars: 8 }), [[1, 2], [0]]);
});
