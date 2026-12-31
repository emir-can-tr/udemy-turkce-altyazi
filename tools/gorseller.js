// README, rehber ve eklenti içindeki rehber sayfasının görsellerini yeniden üretir: `npm run gorseller`
// Gerçek eklenti, gerçek Chromium'da örnek bir ders sayfasında çalışır (Playwright, ffmpeg ve openssl gerekir).
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startMock } = require('../test/e2e/mock-udemy.js');
const { slides, demo } = require('./ornek-ders.js');

const ROOT = path.join(__dirname, '..');
const EXTENSION = path.join(ROOT, 'extension');
const OUT = path.join(ROOT, 'docs/gorseller');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'uta-gorsel-'));
const file = (name) => path.join(tmp, name);
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args]);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const HIDDEN = [955, 535];

async function makeLesson() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  const list = [];
  for (const [i, { seconds, html }] of slides.entries()) {
    await page.setContent(html);
    await page.screenshot({ path: file(`${i}.png`) });
    list.push(`file '${file(`${i}.png`)}'\nduration ${seconds}`);
  }
  await browser.close();
  fs.writeFileSync(file('list.txt'), `${list.join('\n')}\nfile '${file(`${slides.length - 1}.png`)}'\n`);
  ffmpeg('-f', 'concat', '-safe', '0', '-i', file('list.txt'), '-r', '5', '-c:v', 'libvpx', '-b:v', '6M', '-crf', '6', '-deadline', 'realtime', '-cpu-used', '4', '-g', '5', file('media.webm'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=www.udemy.com',
    '-keyout', file('key.pem'), '-out', file('cert.pem')], { stdio: 'ignore' });
  return { key: fs.readFileSync(file('key.pem')), cert: fs.readFileSync(file('cert.pem')), media: file('media.webm') };
}

async function openChrome(port, scale) {
  const hosts = ['*.udemy.com', '*.udemycdn.com', 'api.github.com', 'translate.googleapis.com', 'generativelanguage.googleapis.com'];
  const context = await chromium.launchPersistentContext(file(`profil-${scale}`), {
    channel: 'chromium',
    headless: true,
    locale: 'tr',
    env: { ...process.env, LANGUAGE: 'tr' },
    viewport: { width: 960, height: 540 },
    deviceScaleFactor: scale,
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`, '--lang=tr', '--ignore-certificate-errors', '--no-proxy-server',
      `--host-resolver-rules=${hosts.map((h) => `MAP ${h} 127.0.0.1:${port}`).join(',')}`],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const page = context.pages()[0];
  const guide = context.pages()[1] ?? (await context.waitForEvent('page'));
  await guide.close();
  const set = (values) => worker.evaluate((values) => chrome.storage.local.set(values), values);
  const addKeys = (text) => worker.evaluate((text) => UTA.addKeys(text), text);
  const seek = async (t) => {
    await page.evaluate((t) => new Promise((resolve) => {
      const v = document.querySelector('video');
      const go = () => { v.addEventListener('seeked', resolve, { once: true }); v.currentTime = t; };
      v.readyState ? go() : v.addEventListener('loadedmetadata', go, { once: true });
    }), t);
    await wait(350);
  };
  const wordAt = (word) => page.evaluate((word) => {
    const { left, top, width, height } = [...document.querySelectorAll('.uta-word')].find((w) => w.textContent === word).getBoundingClientRect();
    return [left + width / 2, top + height / 2];
  }, word);
  const open = async () => {
    await page.goto('https://www.udemy.com/course/react-for-beginners/learn/lecture/101');
    await page.waitForSelector('.uta-overlay', { state: 'attached' });
    await page.mouse.move(...HIDDEN);
    await wait(1200);
  };
  return { context, page, set, addKeys, seek, wordAt, open, url: (name) => `chrome-extension://${new URL(worker.url()).host}/${name}` };
}

// -frames: tek görsel. Metin keskin kalsın diye yüksek kalite.
const toWebp = (from, to, width) => ffmpeg('-i', from, '-vf', `scale=${width}:-1:flags=lanczos`, '-c:v', 'libwebp', '-quality', '88', '-frames:v', '1', to);

async function takeStills(port) {
  const { context, page, set, addKeys, seek, wordAt, open, url } = await openChrome(port, 2);
  const shot = async (target, name, width, options) => {
    await target.screenshot({ path: file(`${name}.png`), ...options });
    toWebp(file(`${name}.png`), path.join(OUT, `${name}.webp`), width);
  };

  await addKeys('ornek-anahtar-7Kq2 ornek-anahtar-m4Xd');
  await set({ fontSize: 26, engine: 'gemini' });
  await open();
  await seek(13);
  await shot(page, 'turkce', 1440);
  await set({ mode: 'dual' });
  await seek(13);
  await shot(page, 'cift', 1440);
  await seek(1);
  await page.mouse.move(...(await wordAt('component')), { steps: 4 });
  await page.waitForSelector('.uta-card-meaning');
  await wait(200);
  await shot(page, 'kart', 1440);
  toWebp(file('kart.png'), path.join(EXTENSION, 'guide/kart.webp'), 1440);
  await page.mouse.move(...HIDDEN);

  const popup = await context.newPage();
  await popup.setViewportSize({ width: 348, height: 420 });
  await popup.addInitScript(() => {
    const query = chrome.tabs.query.bind(chrome.tabs);
    chrome.tabs.query = async () => (await query({})).slice(0, 1);
  });
  await popup.goto(url('popup/popup.html'));
  await wait(800);
  await shot(popup, 'menu', 696, { fullPage: true });
  await popup.emulateMedia({ colorScheme: 'dark' });
  await wait(300);
  await shot(popup, 'menu-koyu', 696, { fullPage: true });
  await popup.close();

  const day = 86_400_000;
  await set({
    words: [
      ['customize', 'özelleştirmek', '', 'fiil', 'We can reuse it anywhere we want and pass props to customize it.', 'Onu istediğimiz her yerde yeniden kullanabilir ve özelleştirmek için props geçebiliriz.'],
      ['component', 'bileşenimizi', 'bileşen', 'isim', "So now that our project is running, let's create our first component.", 'Artık projemiz çalıştığına göre, ilk bileşenimizi oluşturalım.'],
      ['anywhere', 'her yerde', '', 'zarf', 'We can reuse it anywhere we want and pass props to customize it.', 'Onu istediğimiz her yerde yeniden kullanabilir ve özelleştirmek için props geçebiliriz.'],
    ].map(([word, meaning, base, pos, sentence, sentenceTr], i) => ({ id: word, word, meaning, base, pos, sentence, sentenceTr, example: null, addedAt: day * i })),
    terms: [{ en: 'Spring Boot', tr: '' }, { en: 'dependency', tr: 'bağımlılık' }, { en: 'edge case', tr: 'uç durum' }],
  });
  const pages = await context.newPage();
  await pages.setViewportSize({ width: 960, height: 600 });
  for (const [name, address] of [['kelimeler', 'words/words.html'], ['terimler', 'terms/terms.html'], ['anahtarlar', 'keys/keys.html'], ['guncelleme-sayfasi', 'update/update.html'], ['rehber', 'guide/guide.html']]) {
    await pages.goto(url(address));
    await wait(300);
    if (name === 'rehber') await pages.screenshot({ path: file('rehber.png'), fullPage: true });
    else await shot(pages, name, 1440);
  }
  await context.close();
}

// Kapak hareketli görseli: kelimenin üstüne gelince video durur, imleç çekilince sürer.
async function recordDemo(port) {
  const { context, page, set, seek, wordAt, open } = await openChrome(port, 1);
  await set({ mode: 'dual', fontSize: 26 });
  await open();
  await seek(1.5);
  const frames = [];
  const cdp = await context.newCDPSession(page);
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const name = file(`f${String(frames.length).padStart(4, '0')}.png`);
    fs.writeFileSync(name, Buffer.from(data, 'base64'));
    frames.push({ name, at: metadata.timestamp });
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  const glide = async ([x0, y0], [x1, y1]) => {
    for (let i = 1; i <= 24; i++) {
      const t = 0.5 - Math.cos((Math.PI * i) / 24) / 2;
      await page.mouse.move(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
      await wait(22);
    }
  };
  const rest = [440, 330]; // kartın dışında
  await page.mouse.move(...rest);
  await page.evaluate(() => document.querySelector('video').play());
  await wait(1300);
  const word = await wordAt('component');
  await glide(rest, word);
  await wait(3400);
  await glide(word, rest);
  await wait(3600);
  await cdp.send('Page.stopScreencast');
  await context.close();
  const list = frames.map(({ name, at }, i) => `file '${name}'\nduration ${Math.max(0.001, (frames[i + 1]?.at ?? at + 0.8) - at).toFixed(4)}`);
  fs.writeFileSync(file('demo.txt'), `${list.join('\n')}\nfile '${frames.at(-1).name}'\n`);
  ffmpeg('-f', 'concat', '-safe', '0', '-i', file('demo.txt'), '-vf',
    'fps=12.5,split[a][b];[a]palettegen=max_colors=160:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', path.join(OUT, 'demo.gif'));
}

// Kurulum ve güncelleme: Chrome'un kendi eklentiler sayfası, basılacak yerler işaretli.
async function takeInstallSteps() {
  const context = await chromium.launchPersistentContext(file('profil-kurulum'), {
    channel: 'chromium',
    headless: true,
    env: { ...process.env, LANGUAGE: 'tr' },
    viewport: { width: 1100, height: 700 },
    deviceScaleFactor: 2,
    args: ['--lang=tr', `--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
  });
  const page = await context.newPage();
  await page.goto('chrome://extensions/');
  await page.click('#devMode');
  const mark = async (selector, label = '', spot = '') => {
    // Düğmeler kayarak açılır; yeri yarım saniye değişmeyene kadar beklenir.
    let place = '';
    for (let same = 0; same < 5; await wait(100)) {
      const now = JSON.stringify(await page.locator(selector).first().boundingBox());
      same = now === place && now !== 'null' ? same + 1 : 0;
      place = now;
    }
    const { x, y, width, height } = JSON.parse(place);
    await page.evaluate(([x, y, width, height, label, spot]) => {
      const ring = document.createElement('div');
      ring.style.cssText = `position:fixed;z-index:9999;left:${x - 7}px;top:${y - 7}px;width:${width + 8}px;height:${height + 8}px;border:3px solid #d9480f;border-radius:16px;pointer-events:none`;
      const badge = document.createElement('div');
      badge.style.cssText = `position:absolute;${spot};width:26px;height:26px;border-radius:50%;background:#d9480f;color:#fff;font:700 15px/26px Inter,sans-serif;text-align:center`;
      badge.textContent = label;
      if (label) ring.append(badge);
      document.body.append(ring);
    }, [x, y, width, height, label, spot]);
  };
  const save = async (name, clip) => {
    await page.screenshot({ path: file(`${name}.png`), clip });
    toWebp(file(`${name}.png`), path.join(OUT, `${name}.webp`), Math.round(clip.width * 2));
    await page.evaluate(() => document.body.querySelectorAll('div[style*="d9480f"]').forEach((item) => item.remove()));
  };
  await page.evaluate(() => (document.querySelector('extensions-manager').shadowRoot.querySelector('extensions-toolbar').style.paddingLeft = '24px'));
  await mark('#devMode', '1', 'left:50%;top:100%;margin:10px 0 0 -13px');
  await mark('#loadUnpacked', '2', 'left:-36px;top:50%;margin-top:-13px');
  await save('kurulum', { x: 0, y: 0, width: 1100, height: 114 });
  await page.locator('#dev-reload-button').scrollIntoViewIfNeeded();
  await mark('#dev-reload-button');
  const { x, y, width, height } = await page.locator('extensions-item #card').first().boundingBox();
  await save('guncelleme', { x: x - 14, y: y - 14, width: width + 28, height: height + 28 });
  await context.close();
}

const SIGN = '.sign{display:inline-flex;align-items:center;gap:9.700px;font-size:17.600px;color:#94a3b8}.sign img{width:35px;height:35px}';
const svg = (name) => `data:image/svg+xml;base64,${fs.readFileSync(path.join(EXTENSION, `icons/${name}.svg`)).toString('base64')}`;

async function makeCover() {
  const image = (name, type) => `data:image/${type};base64,${fs.readFileSync(name).toString('base64')}`;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 640 } });
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
body{margin:0;width:1280px;height:640px;position:relative;overflow:hidden;background:#0f2557;color:#fff;font-family:Inter,system-ui,sans-serif}
.text{position:absolute;left:64px;top:0;bottom:0;width:440px;display:flex;flex-direction:column;justify-content:center}
.text img{width:92px}
h1{margin:28px 0 14px;font-size:52px;line-height:1.080;letter-spacing:-1px}p{margin:0;font-size:23px;line-height:1.450;color:#ccd9fb;text-wrap:balance}
.shot{position:absolute;left:540px;top:125px;width:692px;border-radius:14px;box-shadow:0 24px 70px #0008}
.sign{position:absolute;left:64px;bottom:40px}
${SIGN}
</style><div class="text"><img src="${svg('icon')}"><h1>Udemy Türkçe Altyazı</h1><p>Türkçe altyazısı olmayan dersleri Türkçe izle.</p></div>
<img class="shot" src="${image(file('kart.png'), 'png')}"><div class="sign">Made by <img src="${svg('ec')}"></div>`);
  await page.screenshot({ path: path.join(OUT, 'kapak.png') });

  // README'deki imza
  const sign = await browser.newPage({ deviceScaleFactor: 3 });
  await sign.setContent(`<style>body{margin:0;font-family:Inter,system-ui,sans-serif}.sign{padding:2px}${SIGN}</style><span class="sign">Made by <img src="${svg('ec')}"></span>`);
  await sign.locator('.sign').screenshot({ path: path.join(OUT, 'imza.png'), omitBackground: true });
  await browser.close();
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const mock = await startMock({ ...(await makeLesson()), demo });
  await Promise.all([takeStills(mock.port), recordDemo(mock.port), takeInstallSteps()]);
  await makeCover();
  mock.server.close();
  if (process.env.TASLAK) fs.cpSync(tmp, process.env.TASLAK, { recursive: true, filter: (from) => !/profil-|\/f\d{4}/.test(from) });
  fs.rmSync(tmp, { recursive: true, force: true });
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
