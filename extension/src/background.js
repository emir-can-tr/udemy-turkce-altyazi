// Sayfanın güvenlik kurallarına takılmadan dış istekleri yapan arka plan betiği.
importScripts('database.js', 'vtt.js', 'translate.js', 'gemini.js', 'keys.js', 'lookup.js', 'update.js');

async function fetchVtt(url) {
  const { protocol, hostname } = new URL(url);
  if (protocol !== 'https:' || !/\.(udemycdn|udemy)\.com$/.test(hostname)) {
    throw new Error(`Altyazı dosyası beklenmeyen bir adreste: ${hostname}`);
  }
  const response = await fetch(url, { credentials: 'omit' });
  if (!response.ok) throw new Error(`Altyazı dosyası indirilemedi (${response.status}).`);
  return response.text();
}

chrome.runtime.onInstalled.addListener(({ reason }) => {
  UTA.loadKeys(); // eski sürümden kalan anahtarları hemen yeni yerine taşır
  if (reason === 'install') chrome.tabs.create({ url: 'guide/guide.html' });
});

// Yeni sürüm denetimi. Alarmlar yeniden başlatmada silinebildiği için her açılışta bakılır.
const UPDATE = 'update';
chrome.alarms.get(UPDATE).then((alarm) => alarm ?? chrome.alarms.create(UPDATE, { delayInMinutes: 1, periodInMinutes: 180 }));
chrome.alarms.onAlarm.addListener(({ name }) => {
  if (name === UPDATE) UTA.autoUpdate().catch(() => {}); // başarısızsa bir sonraki alarmda yeniden denenir
});

// Güncelleme sayfasından kurulan sürümün ilk açılışı.
chrome.storage.local.get('updated').then(async ({ updated }) => {
  if (!updated) return;
  await chrome.storage.local.remove('updated');
  for (const { id } of await chrome.tabs.query({ url: 'https://*.udemy.com/*' })) chrome.tabs.reload(id);
  chrome.tabs.create({ url: 'update/update.html' });
});

const handlers = {
  translate: ({ texts, terms }) => UTA.translateTexts(texts, { terms }),
  gemini: ({ job }) => UTA.translateWithKeys(job), // anahtarlar ders sayfasındaki betiğe hiç ulaşmaz
  testKey: ({ id }) => UTA.testKey(id),
  lookup: ({ query }) => UTA.lookupWord(query),
  fetchVtt: ({ url }) => fetchVtt(url),
};

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const handler = handlers[message?.type];
  if (!handler) return false;
  handler(message).then(
    (result) => sendResponse({ ok: true, result }),
    (error) => sendResponse({ ok: false, error: error.message }),
  );
  return true;
});
