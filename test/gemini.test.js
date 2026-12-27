const test = require('node:test');
const assert = require('node:assert/strict');
require('../extension/src/gemini.js');
const { translateWithGemini } = globalThis.UTA;

const MINUTE = 60_000;
const answer = (content) => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) });
const reply = (content) => answer(JSON.stringify(content));
const fail = (status, message, headers = {}) => ({ ok: false, status, headers: new Headers(headers), text: async () => JSON.stringify([{ error: { code: status, message } }]) });
const job = { course: 'react-guide', texts: ['Pass props.', 'Every hook.', 'Bye.'], ids: [0, 1, 2], glossary: { hook: 'kanca' } };
const run = (fetchImpl, extra = {}) => translateWithGemini({ ...job, ...extra }, { key: 'k', fetchImpl, sleep: async () => {} });
const failure = (fetchImpl) => run(fetchImpl).then(() => assert.fail(), (error) => error);

test('kursu, terimleri ve satırları gönderir, çevirileri sıra numarasıyla döndürür', async () => {
  let sent;
  const result = await run(async (url, init) => {
    sent = { url, headers: init.headers, body: JSON.parse(init.body) };
    return reply([{ i: 1, tr: 'Her kanca.' }, { i: 0, tr: 'Props geçir.' }, { i: 2, tr: ' ' }, { i: 9, tr: 'yok' }]);
  });
  assert.deepEqual(result, [[1, 'Her kanca.'], [0, 'Props geçir.']], 'boş ve istenmeyen satırlar atılır');
  assert.match(sent.url, /^https:\/\/generativelanguage\.googleapis\.com\//);
  assert.equal(sent.headers.Authorization, 'Bearer k');
  const user = JSON.parse(sent.body.messages[1].content);
  assert.deepEqual(user.glossary, { hook: 'kanca' });
  assert.equal(user.course, 'react guide');
  assert.deepEqual(user.lines, [{ i: 0, en: 'Pass props.' }, { i: 1, en: 'Every hook.' }, { i: 2, en: 'Bye.' }]);
  assert.equal(user.transcript, undefined, 'bütün satırlar zaten istekte');
});

test('dersin bir parçası istenince bütün metin bağlam olarak gider', async () => {
  let user;
  await run(async (_url, init) => ((user = JSON.parse(JSON.parse(init.body).messages[1].content)), reply([{ i: 1, tr: 'x' }])), { ids: [1] });
  assert.deepEqual(user.lines, [{ i: 1, en: 'Every hook.' }]);
  assert.equal(user.transcript, 'Pass props. Every hook. Bye.');
});

test('günlük sınır bir saat, dakikalık sınır Google’ın söylediği süre kadar dinlendirir', async () => {
  const rest = async (...args) => (await failure(async () => fail(...args))).rest;
  assert.match((await failure(async () => fail(429, 'x'))).message, /sınırı doldu/);
  assert.equal(await rest(429, 'GenerateRequestsPerDayPerProjectPerModel-FreeTier. Please retry in 12.5s.'), 60 * MINUTE);
  assert.equal(await rest(429, 'Quota exceeded. Please retry in 12.5s.'), 12_500);
  assert.equal(await rest(429, 'x', { 'retry-after': '7' }), 7000);
  assert.equal(await rest(429, 'x'), MINUTE);
});

test('geçersiz anahtar söylenir, yeniden denenmez', async () => {
  let calls = 0;
  for (const response of [fail(400, 'Please pass a valid API key'), fail(401, 'x'), fail(403, 'x')]) {
    const error = await failure(async () => (calls++, response));
    assert.match(error.message, /anahtarı geçersiz/);
    assert.equal(error.rest, 60 * MINUTE);
  }
  assert.equal(calls, 3);
});

test('geçici hatada bir kez daha dener; zaman aşımında denemez', async () => {
  let calls = 0;
  assert.equal((await run(async () => (++calls === 1 ? fail(503, 'overloaded') : reply([{ i: 0, tr: 'a' }])))).length, 1);
  calls = 0;
  const error = await failure(async () => (calls++, fail(503, 'overloaded')));
  assert.match(error.message, /503/);
  assert.equal(error.rest, 5 * MINUTE);
  assert.equal(calls, 2);
  assert.match((await failure(async () => { throw new TypeError('ağ'); })).message, /ulaşılamadı/);
  calls = 0;
  assert.match((await failure(async () => { calls++; throw new DOMException('x', 'TimeoutError'); })).message, /zamanında yanıt vermedi/);
  assert.equal(calls, 1);
});

test('bozuk ya da boş yanıt hatadır', async () => {
  assert.match((await failure(async () => answer('[{"i":0,'))).message, /beklenmeyen/);
  assert.match((await failure(async () => reply([]))).message, /beklenmeyen/);
});
