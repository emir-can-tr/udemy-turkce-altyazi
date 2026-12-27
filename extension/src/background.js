// Sayfanın güvenlik kurallarına takılmadan dış istekleri yapan arka plan betiği.
importScripts('vtt.js', 'translate.js', 'gemini.js', 'keys.js', 'lookup.js');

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
  UTA.migrateKey();
  if (reason === 'install') chrome.tabs.create({ url: 'guide/guide.html' });
});

const handlers = {
  translate: ({ texts, terms }) => UTA.translateTexts(texts, { terms }),
  gemini: ({ job }) => UTA.translateWithKeys(job), // anahtarlar ders sayfasındaki betiğe hiç gönderilmez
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
