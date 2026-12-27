const test = require('node:test');
const assert = require('node:assert/strict');
require('../extension/src/udemy.js');
const { parseLectureUrl, findCourseIds, chooseCaption, fetchCaptions } = globalThis.UTA;

test('parseLectureUrl', () => {
  assert.deepEqual(parseLectureUrl('https://www.udemy.com/course/react-kursu/learn/lecture/123456#overview'),
    { slug: 'react-kursu', lectureId: '123456' });
  assert.deepEqual(parseLectureUrl('https://acme.udemy.com/course/x/learn/lecture/9?start=15'),
    { slug: 'x', lectureId: '9' });
  assert.equal(parseLectureUrl('https://www.udemy.com/course/x/learn/quiz/55'), null);
  assert.equal(parseLectureUrl('https://www.udemy.com/course/x/'), null);
});

test('findCourseIds: sayfa ve ağ kayıtlarından, tekrarsız', () => {
  const html = '<div data-module-args="{&quot;courseId&quot;:777,&quot;x&quot;:1}"></div>';
  const urls = [
    'https://www.udemy.com/api-2.0/users/me/subscribed-courses/777/lectures/1/',
    'https://www.udemy.com/api-2.0/users/me/subscribed-courses/888/progress/',
    'https://www.udemy.com/static/a.js',
  ];
  assert.deepEqual(findCourseIds(html, urls), ['777', '888']);
  assert.deepEqual(findCourseIds('<p>boş</p>', []), []);
});

const cap = (locale_id, source, extra = {}) => ({ locale_id, source, url: `https://vtt/${locale_id}-${source}`, ...extra });

test('chooseCaption: elle yazılmış İngilizce otomatikten önce gelir', () => {
  const r = chooseCaption([cap('es_ES', 'manual'), cap('en_US', 'auto'), cap('en_GB', 'manual')]);
  assert.equal(r.status, 'ok');
  assert.equal(r.caption.locale_id, 'en_GB');
  assert.equal(chooseCaption([cap('en_US', 'auto')]).caption.source, 'auto');
});

test('chooseCaption: Türkçe varsa karışmaz, İngilizce yoksa bildirir', () => {
  assert.equal(chooseCaption([cap('en_US', 'manual'), cap('tr_TR', 'auto')]).status, 'has-turkish');
  assert.equal(chooseCaption([cap('es_ES', 'manual')]).status, 'no-english');
  assert.equal(chooseCaption([]).status, 'no-english');
  assert.equal(chooseCaption(undefined).status, 'no-english');
});

test('chooseCaption: eski biçimler (locale nesnesi, yalnızca etiket)', () => {
  assert.equal(chooseCaption([{ locale: { locale: 'en_US' }, url: 'https://v/1' }]).status, 'ok');
  assert.equal(chooseCaption([{ video_label: 'English [Auto]', url: 'https://v/1' }]).status, 'ok');
  assert.equal(chooseCaption([{ locale_id: 'en_US', url: null }]).status, 'no-english');
});

const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });

test('fetchCaptions: ilk kurs numarası tutmazsa sıradakini dener', async () => {
  const calls = [];
  const captions = await fetchCaptions({ slug: 's', lectureId: '5' }, ['1', '2'], async (url) => {
    calls.push(url);
    return url.includes('/subscribed-courses/2/') ? reply(200, { asset: { captions: [cap('en_US', 'auto')] } }) : reply(404, {});
  });
  assert.equal(captions.length, 1);
  assert.equal(calls.length, 2);
  assert.match(calls[1], /^\/api-2\.0\/users\/me\/subscribed-courses\/2\/lectures\/5\/\?/);
});

test('fetchCaptions: numara bulunamazsa kursun adından sorar', async () => {
  const captions = await fetchCaptions({ slug: 'react', lectureId: '5' }, [], async (url) => {
    if (url.startsWith('/api-2.0/courses/react/')) return reply(200, { id: 42 });
    if (url.includes('/subscribed-courses/42/')) return reply(200, { asset: { captions: [] } });
    return reply(404, {});
  });
  assert.deepEqual(captions, []);
});

test('fetchCaptions: hiçbiri olmazsa hata verir', async () => {
  await assert.rejects(fetchCaptions({ slug: 's', lectureId: '5' }, ['1'], async () => reply(403, {})), /403/);
});

// Aralık 2026'da gerçek kurs sayfasında görülen biçim.
const modern = (language, source, videoLabel) => ({ id: '1', language, source, videoLabel, status: 'SUCCESS', url: `https://vtt-cf.udemycdn.com/1/${language}.vtt` });

test('chooseCaption: yeni biçim (language, videoLabel, AUTO)', () => {
  const r = chooseCaption([modern('ar-SA', 'AUTO', 'Arabic (Saudi Arabia) [Auto]'), modern('en-US', 'AUTO', 'English [Auto]'), modern('en-GB', 'MANUAL', 'English (UK)')]);
  assert.equal(r.status, 'ok');
  assert.equal(r.caption.language, 'en-GB');
  assert.equal(chooseCaption([modern('en-US', 'AUTO', 'English'), modern('tr-TR', 'AUTO', 'Turkish [Auto]')]).status, 'has-turkish');
});

test('findCourseIds: betik içine gömülü, kaçışlı veri', () => {
  assert.deepEqual(findCourseIds('<script>x("{\\"courseId\\":1565838}")</script>', []), ['1565838']);
});
