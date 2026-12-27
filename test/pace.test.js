const test = require('node:test');
const assert = require('node:assert/strict');
require('../extension/src/sentences.js');
const { mergeCues, splitTranslation } = globalThis.UTA;

// [metin, süre, önceki satırdan sonraki sessizlik]
const cues = (...rows) => {
  let t = 0;
  return rows.map(([text, length, gap = 0]) => {
    const start = t + gap;
    t = start + length;
    return { start, end: t, text };
  });
};

test('mergeCues: kısa satırlar birleşir, ekranda daha uzun kalır', () => {
  const merged = mergeCues(cues(['So what we are going', 2], ['to do in this video', 2], ['is create a component.', 2], ['And then', 1], ['we will style it.', 2]));
  assert.deepEqual(merged.map((c) => c.text), [
    'So what we are going to do in this video is create a component.',
    'And then we will style it.',
  ]);
  assert.equal(merged[0].start, 0);
  assert.equal(merged[0].end, 6);
});

test('mergeCues: iki satırlık yazı ve 8 saniye sınırı aşılmaz', () => {
  const rows = Array.from({ length: 30 }, () => ['some words without any stop', 2.5]);
  for (const c of mergeCues(cues(...rows))) {
    assert.ok(c.text.length <= 90, c.text);
    assert.ok(c.end - c.start <= 8);
  }
});

test('mergeCues: çok kısa cümle tek başına parlayıp geçmez', () => {
  const merged = mergeCues(cues(['Okay.', 0.8], ['So this is the main file.', 2.5]));
  assert.deepEqual(merged.map((c) => c.text), ['Okay. So this is the main file.']);
});

test('mergeCues: sessizlikte birleşmez, son satır okunacak kadar ekranda tutulur', () => {
  const merged = mergeCues(cues(['Click on save', 1], ['Now it works', 2, 5], ['Great', 1, 0.5]));
  assert.deepEqual(merged.map((c) => c.text), ['Click on save', 'Now it works Great']);
  assert.equal(merged[0].end, 2.5, '1,5 saniye daha kalır');
});

test('mergeCues: uzatma sonraki satırın üstüne binmez; çakışan satırlar bozulmaz', () => {
  const long = 'x'.repeat(80);
  const merged = mergeCues([
    { start: 0, end: 3, text: long },
    { start: 3.4, end: 6, text: long },
    { start: 5.5, end: 9, text: long },
  ]);
  assert.equal(merged.length, 3);
  assert.equal(merged[0].end, 3.4);
  assert.equal(merged[1].end, 5.5);
  assert.deepEqual(mergeCues([]), []);
});

test('mergeCues: 5 saniyeden kısa cümle sonrakiyle birleşir', () => {
  const merged = mergeCues(cues(['nothing has changed yet.', 2], ['Okay.', 2], ["That's because we", 2], ['have not saved the file.', 2]));
  assert.equal(merged.length, 1);
});

test('splitTranslation: noktalama uğruna tek kelimelik parça bırakmaz', () => {
  const tr = 'Bu videoda yeni bir bileşen oluşturacağız ve ona bazı özellikler aktaracağız. Şu anda tarayıcıya bakarsanız henüz hiçbir şeyin değişmediğini görebilirsiniz. Tamam.';
  const parts = splitTranslation(tr, [67, 86, 30]);
  assert.equal(parts.join(' '), tr);
  assert.ok(parts[2].split(' ').length >= 2, parts.join(' | '));
});
