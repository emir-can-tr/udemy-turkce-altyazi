// Gerçek Chromium + gerçek eklenti + taklit Udemy.
// `node test/e2e/run.js`            → çeviri hizmeti de taklit
// `node test/e2e/run.js --google`   → gerçek Google Çeviri; ekran görüntülerini SHOTS klasörüne yazar
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startMock } = require('./mock-udemy.js');

const REAL = process.argv.includes('--google');
const ONLY = process.argv.slice(2).filter((arg) => !arg.startsWith('--')); // ör. `run.js hız çift`
const SHOTS = process.env.SHOTS;
const EXTENSION = path.join(__dirname, '../../extension');
const readFiles = (dir) => // { 'extension/src/a.js': Buffer }
  Object.fromEntries(fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .map((file) => [`extension/${path.relative(dir, file)}`, fs.readFileSync(file)]));
const url = (id) => `https://www.udemy.com/course/demo/learn/lecture/${id}`;

// Bütün grupların kullandığı sertifika ve video.
function makeFixtures() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uta-ortak-'));
  const file = (name) => path.join(dir, name);
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=www.udemy.com',
    '-keyout', file('key.pem'), '-out', file('cert.pem')], { stdio: 'ignore' });
  execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=0x22304a:s=960x540:r=10:d=30', '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-g', '10', file('media.webm')]);
  return { dir, key: fs.readFileSync(file('key.pem')), cert: fs.readFileSync(file('cert.pem')), media: file('media.webm') };
}

// Eklentinin kopyası ve kullanıcının o klasör için "Her ziyarette izin ver" dediği profil.
// Klasör penceresi ve izin kutusu başsız tarayıcıda açılamadığı için bu iki adım taklit edilir.
function prepareUpdate(tmp) {
  const extension = path.join(tmp, 'udemy-turkce-altyazi');
  fs.cpSync(EXTENSION, extension, { recursive: true });
  const id = [...createHash('sha256').update(extension).digest('hex').slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
  const site = (setting) => ({ [`chrome-extension://${id}/,*`]: { last_modified: '13442845380824210', setting } });
  const other = path.join(tmp, 'baska');
  fs.mkdirSync(other);
  const objects = [extension, other].map((dir) => ({ 'display-name': path.basename(dir), 'is-directory': true, path: dir, readable: true, writable: true }));
  fs.mkdirSync(path.join(tmp, 'profile/Default'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'profile/Default/Preferences'), JSON.stringify({
    profile: { content_settings: { exceptions: {
      file_system_access_chooser_data: site({ 'chosen-objects': objects }),
      file_system_access_extended_permission: site(1),
    } } },
  }));
  return extension;
}

async function run(group, fixtures) {
  const started = Date.now();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'uta-'));
  const mock = await startMock(fixtures);
  const extension = group === 'güncelleme' ? prepareUpdate(tmp) : EXTENSION;

  const hosts = ['*.udemy.com', '*.udemycdn.com', 'api.github.com', 'raw.githubusercontent.com', ...(REAL ? [] : ['translate.googleapis.com', 'generativelanguage.googleapis.com'])];
  const proxy = REAL && process.env.HTTPS_PROXY;
  const context = await chromium.launchPersistentContext(path.join(tmp, 'profile'), {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 640 },
    deviceScaleFactor: SHOTS ? 2 : 1,
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
      '--ignore-certificate-errors',
      `--host-resolver-rules=${hosts.map((h) => `MAP ${h} 127.0.0.1:${mock.port}`).join(',')}`,
      ...(proxy ? [`--proxy-server=${proxy}`, `--proxy-bypass-list=${hosts.join(';')}`] : ['--no-proxy-server']),
    ],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const page = context.pages()[0];
  // İlk kurulumda rehber açılır; ders sekmesi önde kalsın diye kapatılır.
  const guide = context.pages()[1] ?? (await context.waitForEvent('page'));
  await guide.waitForURL(/\/guide\/guide\.html$/);
  await guide.close();
  console.log(`# ${group} hazır: ${((Date.now() - started) / 1000).toFixed(1)} sn`);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  const message = (type) =>
    worker.evaluate(async (type) => {
      const [tab] = await chrome.tabs.query({ url: 'https://www.udemy.com/*' }).then((t) => (t.length ? t : chrome.tabs.query({})));
      return chrome.tabs.sendMessage(tab.id, { type });
    }, type);
  const waitState = async (state, timeout = 20000) => {
    const end = Date.now() + timeout;
    let last;
    while (Date.now() < end) {
      last = await message('getStatus').catch((error) => ({ error: error.message }));
      if (last.state === state) return last;
      await page.waitForTimeout(100);
    }
    throw new Error(`"${state}" beklenirken: ${JSON.stringify(last)}`);
  };
  const seek = async (t, settle = 400) => {
    await page.evaluate((t) => new Promise((resolve) => {
      const v = document.querySelector('video');
      const go = () => { v.addEventListener('seeked', resolve, { once: true }); v.currentTime = t; };
      v.readyState ? go() : v.addEventListener('loadedmetadata', go, { once: true });
    }), t);
    await page.waitForTimeout(settle);
  };
  // Eklenti adres değişimini yarım saniyede bir denetler; eski dersin durumunu okumamak için beklenir.
  const go = async (id) => {
    await page.evaluate((id) => window.go(id), id);
    await page.waitForTimeout(600);
  };
  const shown = () => page.evaluate(() => document.querySelector('.uta-line')?.textContent ?? null);
  const udemyCaption = () => page.evaluate(() => getComputedStyle(document.querySelector('[data-purpose="captions-cue-text"]')).visibility);
  const original = () => page.evaluate(() => document.querySelector('.uta-original')?.textContent ?? null);
  const box = (selector) => page.evaluate((selector) => {
    const element = document.querySelector(selector);
    const { left, right, top, bottom, height } = element.getBoundingClientRect();
    return { left, right, top, bottom, height, font: parseFloat(getComputedStyle(element).fontSize) };
  }, selector);
  const step = async (name, body) => {
    const from = Date.now();
    await body();
    console.log(`ok - [${group}] ${name} (${((Date.now() - from) / 1000).toFixed(1)} sn)`);
  };

  try {
    if (group === 'google') {
      await page.goto(url(101));
      await waitState('ready');
      await go(106);
      await waitState('ready');
      let last = '';
      for (let t = 0.5; t < 24; t += 1) {
        await seek(t, 60);
        const text = await shown();
        if (text !== last) console.log(`${String(Math.floor(t)).padStart(2)}s  ${text}`);
        last = text;
        if (SHOTS && t === 1.5) {
          await page.screenshot({ path: path.join(SHOTS, 'tek.png') });
          await worker.evaluate(() => chrome.storage.local.set({ mode: 'dual' }));
          await page.waitForTimeout(300);
          await page.screenshot({ path: path.join(SHOTS, 'cift.png') });
        }
      }
      await worker.evaluate(() => chrome.storage.local.set({ mode: 'dual' }));
      for (const [t, word] of [[1, 'component'], [9, 'browser'], [15, 'saved']]) {
        await seek(t);
        await page.mouse.move(300, 80);
        await page.waitForTimeout(400);
        const [x, y] = await page.evaluate((word) => {
          const { left, top, width, height } = [...document.querySelectorAll('.uta-word')].find((w) => w.textContent === word).getBoundingClientRect();
          return [left + width / 2, top + height / 2];
        }, word);
        await page.mouse.move(x, y, { steps: 3 });
        await page.waitForSelector('.uta-card-meaning', { timeout: 8000 });
        console.log(`--- ${word}\n${await page.innerText('.uta-card')}`);
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `kart-${word}.png`) });
        const [bx, by] = await page.evaluate(() => {
          const { left, top, width, height } = document.querySelector('.uta-card button').getBoundingClientRect();
          return [left + width / 2, top + height / 2];
        });
        await page.mouse.click(bx, by);
        await page.waitForTimeout(200);
      }
      if (SHOTS) {
        const id = new URL(worker.url()).host;
        const popup = await context.newPage();
        await popup.setViewportSize({ width: 304, height: 500 });
        await popup.addInitScript(() => {
          const query = chrome.tabs.query.bind(chrome.tabs);
          chrome.tabs.query = async () => (await query({})).slice(0, 1);
        });
        await popup.goto(`chrome-extension://${id}/popup/popup.html`);
        await popup.waitForTimeout(700);
        await popup.screenshot({ path: path.join(SHOTS, 'menu.png') });
        await popup.setViewportSize({ width: 900, height: 640 });
        await popup.goto(`chrome-extension://${id}/words/words.html`);
        await popup.waitForTimeout(300);
        await popup.screenshot({ path: path.join(SHOTS, 'liste.png') });
      }
      return;
    }

    if (group === 'tek') {
      await step('Türkçe satır görünür, Udemy altyazısı gizlenir', async () => {
        await page.goto(url(101));
        const status = await waitState('ready');
        assert.equal(status.done, status.total);
        await seek(1);
        assert.match(await shown(), /^ÇEVİRİ/);
        assert.equal(await udemyCaption(), 'hidden');
        assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('[class*="captions-container"]')).visibility), 'hidden');
        assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('[data-purpose="captions-dropdown-button"]')).visibility), 'visible');
        await seek(26);
        assert.equal(await shown(), '');
      });

      await step('oynatırken satır videoyla değişir', async () => {
        await seek(3);
        const before = await shown();
        await page.evaluate(() => document.querySelector('video').play());
        await page.waitForTimeout(1800);
        await page.evaluate(() => document.querySelector('video').pause());
        assert.notEqual(await shown(), before);
      });

      await step('altyazı videonun içinde, oynatma çubuğunun üstünde', async () => {
        const inside = () => page.evaluate(() => {
          const l = document.querySelector('.uta-line').getBoundingClientRect();
          const v = document.querySelector('video').getBoundingClientRect();
          return l.height > 0 && l.left >= v.left && l.right <= v.right && l.bottom <= v.bottom - 44 && l.top > v.top + v.height / 2;
        });
        await seek(5);
        assert.ok(await inside());
        await page.click('#fs');
        await page.waitForTimeout(700);
        assert.ok(await page.evaluate(() => document.fullscreenElement?.contains(document.querySelector('.uta-line'))));
        assert.ok(await inside());
        await page.evaluate(() => document.exitFullscreen());
        await page.waitForTimeout(300);
      });

      await step('yazı boyutu ve opaklık verilen sayıyı kullanır, tam ekranda yazı büyür', async () => {
        const look = () => page.evaluate(() => {
          const style = (selector) => getComputedStyle(document.querySelector(selector));
          return { font: parseFloat(style('.uta-line').fontSize), background: style('.uta-block').backgroundColor };
        });
        assert.deepEqual(await look(), { font: 28, background: 'rgba(0, 0, 0, 0.78)' });
        await worker.evaluate(() => chrome.storage.local.set({ fontSize: 37, opacity: 25 }));
        await page.waitForTimeout(300);
        assert.deepEqual(await look(), { font: 37, background: 'rgba(0, 0, 0, 0.25)' });
        await page.click('#fs');
        await page.waitForTimeout(700);
        assert.ok((await look()).font > 37);
        await page.evaluate(() => document.exitFullscreen());
        await page.waitForTimeout(700);
        assert.equal((await look()).font, 37);
      });

      await step('ikinci açılışta yeniden çevrilmez', async () => {
        const calls = mock.state.translateCalls;
        await page.reload();
        await waitState('ready');
        await seek(1);
        assert.match(await shown(), /^ÇEVİRİ/);
        assert.equal(mock.state.translateCalls, calls);
      });
    }

    if (group === 'kelime') {
      const paused = () => page.evaluate(() => document.querySelector('video').paused);
      const card = () => page.evaluate(() => {
        const element = document.querySelector('.uta-card');
        return element && !element.hidden ? element.innerText : null;
      });
      const centre = (selector, text) => page.evaluate(([selector, text]) => {
        const element = [...document.querySelectorAll(selector)].find((item) => !text || item.textContent === text);
        const { left, top, width, height } = element.getBoundingClientRect();
        return [left + width / 2, top + height / 2];
      }, [selector, text]);
      const hover = async (selector, text) => {
        await page.mouse.move(...(await centre(selector, text)), { steps: 3 });
        await page.waitForTimeout(500);
      };
      const away = async () => {
        await page.mouse.move(1200, 300, { steps: 2 }); // kartın her zaman dışında
        await page.waitForTimeout(600);
      };
      const play = () => page.evaluate(() => document.querySelector('video').play());

      await worker.evaluate(() => chrome.storage.local.set({ mode: 'dual' }));
      await page.goto(url(101));
      await waitState('ready');

      await step('kelimenin üstüne gelince video durur, bağlama göre anlam ve örnek çıkar', async () => {
        await seek(0.2);
        await play();
        await page.waitForTimeout(300);
        assert.equal(await paused(), false);
        await hover('.uta-word', 'lecture');
        assert.equal(await paused(), true);
        const text = await card();
        assert.match(text, /lecture/);
        assert.match(text, /lecture-anlamını/);
        assert.match(text, /an example with lecture inside/);
        assert.match(text, /başka/);
        const [c, v, b] = [await box('.uta-card'), await box('video'), await box('.uta-block')];
        assert.ok(c.top >= v.top && c.left >= v.left && c.right <= v.right && c.bottom <= b.top + 1, 'kart videonun içinde, altyazının üstünde');
      });

      await step('karta geçince açık kalır, listeye eklenir, video durumu bozulmaz', async () => {
        await hover('.uta-card');
        assert.ok(await card());
        assert.equal(await paused(), true);
        await page.mouse.click(...(await centre('.uta-card button')));
        await page.waitForTimeout(300);
        assert.match(await card(), /Listeden çıkar/);
        assert.equal(await paused(), true);
        const { words } = await worker.evaluate(() => chrome.storage.local.get('words'));
        assert.equal(words.length, 1);
        assert.equal(words[0].word, 'lecture');
        assert.equal(words[0].sentence, 'In this lecture we are going to build a small REST API with Node and Express, and then we will deploy it to the cloud.');
      });

      await step('imleç çekilince kart kapanır, video sürer', async () => {
        const at = await page.evaluate(() => document.querySelector('video').currentTime);
        await away();
        assert.equal(await card(), null);
        assert.equal(await paused(), false);
        await page.waitForTimeout(300);
        assert.ok((await page.evaluate(() => document.querySelector('video').currentTime)) > at);
      });

      await step('hızla üstünden geçince video durmaz', async () => {
        await seek(0.2);
        await play();
        const [x, y] = await centre('.uta-word', 'lecture');
        await page.mouse.move(x, y);
        await page.mouse.move(300, 80);
        await page.waitForTimeout(500);
        assert.equal(await paused(), false);
        assert.equal(await card(), null);
      });

      await step('kelimeden kelimeye geçince kart değişir, video duruk kalır', async () => {
        await seek(0.2);
        await play();
        await hover('.uta-word', 'Welcome');
        assert.match(await card(), /welcome-anlamını/);
        await hover('.uta-word', 'back');
        assert.match(await card(), /back-anlamını/);
        assert.equal(await paused(), true);
        await away();
        assert.equal(await paused(), false);
      });

      await step('zaten duruyorsa duruk kalır; kart açıkken oynatırsan kart kapanır', async () => {
        await page.evaluate(() => document.querySelector('video').pause());
        await seek(1);
        await hover('.uta-word', 'lecture');
        assert.ok(await card());
        assert.match(await card(), /Listeden çıkar/, 'listede olduğu hatırlanır');
        await away();
        assert.equal(await paused(), true);
        await play();
        await hover('.uta-word', 'lecture');
        assert.equal(await paused(), true);
        await play();
        await page.waitForTimeout(200);
        assert.equal(await card(), null);
        assert.equal(await paused(), false);
        await page.evaluate(() => document.querySelector('video').pause());
      });

      await step('aynı kelime ikinci kez sorulmaz', async () => {
        const lookups = mock.state.lookups;
        await away();
        await seek(1);
        await hover('.uta-word', 'lecture');
        assert.ok(await card());
        assert.equal(mock.state.lookups, lookups);
        await away();
      });

      await step('tam ekranda da çalışır', async () => {
        await page.click('#fs');
        await page.waitForTimeout(700);
        await hover('.uta-word', 'lecture');
        assert.match(await card(), /lecture-anlamını/);
        assert.ok(await page.evaluate(() => document.fullscreenElement.contains(document.querySelector('.uta-card'))));
        await away();
        await page.evaluate(() => document.exitFullscreen());
        await page.waitForTimeout(500);
      });

      await step('anlam alınamazsa kart bunu söyler, imleç çekilince video yine sürer', async () => {
        mock.state.translateStatus = 400;
        await seek(1);
        await play();
        await hover('.uta-word', 'going');
        assert.match(await card(), /hata verdi/);
        await away();
        assert.equal(await paused(), false);
        mock.state.translateStatus = 200;
        await page.evaluate(() => document.querySelector('video').pause());
      });

      await step('yalnızca Türkçe modunda kart çıkmaz', async () => {
        await worker.evaluate(() => chrome.storage.local.set({ mode: 'tr' }));
        await seek(1);
        await hover('.uta-line');
        assert.equal(await card(), null);
      });

      await step('kelime listesi sayfası: görünür ve silinir', async () => {
        const id = new URL(worker.url()).host;
        const popup = await context.newPage();
        await popup.goto(`chrome-extension://${id}/popup/popup.html`);
        assert.match(await popup.innerText('#words'), /1/);
        const [list] = await Promise.all([context.waitForEvent('page'), popup.click('#words')]);
        await list.waitForSelector('.word');
        assert.match(await list.innerText('.word'), /lecture/);
        assert.match(await list.innerText('.word'), /In this lecture we are going/);
        await list.click('.word button');
        await list.waitForSelector('.word', { state: 'detached' });
        assert.match(await list.innerText('body'), /Listen boş/);
        await list.close();
        await popup.close();
      });
    }

    const openPopup = async () => {
      const popup = await context.newPage();
      // Test menüsü ayrı sekmede açıldığı için "etkin sekme" olarak ders gösterilir.
      await popup.addInitScript(() => {
        const query = chrome.tabs.query.bind(chrome.tabs);
        chrome.tabs.query = async () => (await query({})).slice(0, 1);
      });
      await popup.goto(`chrome-extension://${new URL(worker.url()).host}/popup/popup.html`);
      return popup;
    };

    if (group === 'terim') {
      const point = (selector, text) => page.evaluate(([selector, text]) => {
        const element = [...document.querySelectorAll(selector)].find((item) => !text || item.textContent === text);
        const { left, top, width, height } = element.getBoundingClientRect();
        return [left + width / 2, top + height / 2];
      }, [selector, text]);
      const hover = async (word) => {
        await page.mouse.move(1200, 300);
        await page.waitForSelector('.uta-card', { state: 'hidden' });
        await page.mouse.move(...(await point('.uta-word', word)), { steps: 3 });
        await page.waitForSelector('.uta-card-term');
      };
      const press = async (label) => page.mouse.click(...(await point('.uta-card button', label)));
      const termText = () => page.innerText('.uta-card-term');
      const paused = () => page.evaluate(() => document.querySelector('video').paused);
      const saved = async () => (await worker.evaluate(() => chrome.storage.local.get('terms'))).terms;
      const resent = async (body) => {
        const before = mock.state.sent.length;
        await body();
        await page.waitForTimeout(300);
        await waitState('ready');
        return mock.state.sent.slice(before);
      };
      const kept = (text) => `<span translate="no" class="notranslate">${text}</span>`;

      const everyLine = async () => {
        const lines = [];
        for (let t = 0.5; t < 22; t += 2) {
          await seek(t, 60);
          lines.push(await shown());
        }
        return lines.join(' ');
      };

      await worker.evaluate(() => chrome.storage.local.set({ mode: 'dual', pace: 'normal' }));
      await page.goto(url(106));
      await waitState('ready');

      await step('yazılım dersinde hazır terim korunur', async () => {
        assert.equal(mock.state.sent.length, 4);
        assert.ok(mock.state.sent[0].includes(`some ${kept('props')} to it`));
        await seek(1);
        assert.match(await shown(), /^ÇEVİRİ So what/);
      });

      await step('karttan "İngilizce kalsın": yalnızca o satır yeniden çevrilir, kart açık kalır', async () => {
        await seek(4.1, 0);
        await page.evaluate(() => document.querySelector('video').play());
        await hover('component');
        const [card, video] = [await box('.uta-card'), await box('video')];
        const last = await page.evaluate(() => [...document.querySelectorAll('.uta-card button')].at(-1).getBoundingClientRect().bottom);
        assert.ok(card.top >= video.top && last <= card.bottom, 'bütün düğmeler görünür');
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'kart-terim.png') });
        const texts = await resent(() => press('İngilizce kalsın'));
        assert.equal(texts.length, 1);
        assert.ok(texts[0].includes(kept('component')) && texts[0].includes(kept('props')));
        assert.deepEqual(await saved(), [{ en: 'component', tr: '' }]);
        assert.match(await termText(), /“component” İngilizce kalıyor/);
        assert.equal(await paused(), true);
        await page.mouse.move(1200, 300);
        await page.waitForTimeout(500);
        assert.equal(await paused(), false);
        await page.evaluate(() => document.querySelector('video').pause());
      });

      await step('karttan karşılık yazılır; yazarken kart kapanmaz, oynatıcı kısayolları çalışmaz', async () => {
        await page.evaluate(() => {
          window.keys = 0;
          document.addEventListener('keydown', () => window.keys++);
        });
        await seek(2.5);
        await hover('video');
        await press('Hep şöyle çevir…');
        await page.mouse.move(1200, 300);
        await page.keyboard.type('ders filmi');
        await page.waitForTimeout(500);
        assert.equal(await page.inputValue('.uta-card-input'), 'ders filmi');
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'kart-yazarken.png') });
        const texts = await resent(() => page.keyboard.press('Enter'));
        assert.equal(await page.evaluate(() => window.keys), 0);
        assert.ok(texts.length === 1 && texts[0].includes(kept('ders filmi')));
        assert.match(await termText(), /“video” hep “ders filmi” yazılıyor/);
        assert.match(await everyLine(), /this ders filmi is/);
      });

      await step('"Normal çevir" kuralı kaldırır', async () => {
        await seek(2.5);
        await hover('video');
        const texts = await resent(() => press('Normal çevir'));
        assert.ok(texts.length === 1 && !texts[0].includes('ders filmi'));
        assert.deepEqual(await saved(), [{ en: 'component', tr: '' }]);
        await page.mouse.move(1200, 300);
        assert.match(await everyLine(), /this video is/);
      });

      await step('Terimlerim sayfası: ekler, siler, hazır terimi kapatır; ders güncellenir', async () => {
        const popup = await openPopup();
        const [list] = await Promise.all([context.waitForEvent('page'), popup.click('#terms')]);
        await popup.close();
        await list.waitForSelector('.word');
        assert.match(await list.innerText('.word'), /component\s+İngilizce kalır/);
        await list.fill('#en', 'browser');
        await list.fill('#tr', 'gezgin');
        const texts = await resent(() => list.click('#add button'));
        assert.ok(texts.length === 1 && texts[0].includes(kept('gezgin')));
        const released = await resent(() => list.click('#builtin button:text-is("props")'));
        assert.ok(released.length === 1 && !released[0].includes(kept('props')));
        if (SHOTS) {
          await list.setViewportSize({ width: 900, height: 760 });
          await list.screenshot({ path: path.join(SHOTS, 'terimler.png') });
        }
        await list.click('[aria-label="browser kuralını sil"]');
        await list.waitForTimeout(200);
        assert.deepEqual(await saved(), [{ en: 'props', tr: null }, { en: 'component', tr: '' }]);
        await list.close();
      });
    }

    if (group === 'gemini') {
      const status = () => message('getStatus');
      await page.goto(url(101));
      await waitState('ready');
      const popup = await openPopup();

      const daily = { status: 429, message: 'Quota exceeded: GenerateRequestsPerDayPerProjectPerModel-FreeTier' };
      const keysOf = (from) => mock.state.gemini.slice(from).map(({ key }) => key);

      await step('anahtar yokken Gemini seçilirse Google çevirisi sürer, menü nedenini yazar', async () => {
        await popup.click('text=Gemini');
        await page.waitForTimeout(300);
        assert.match((await waitState('ready')).notice, /anahtarı girilmemiş/);
        await seek(1);
        assert.match(await shown(), /^ÇEVİRİ/);
        assert.equal(mock.state.gemini.length, 0);
        await popup.waitForTimeout(600);
        assert.match(await popup.innerText('#status'), /girilmemiş\. Google çevirisi gösteriliyor/);
        assert.match(await popup.innerText('#keys'), /Henüz API anahtarı yok/);
      });

      const [list] = await Promise.all([context.waitForEvent('page'), popup.click('#keys a')]);

      await step('anahtarlar alt alta eklenip denenir, ders kendiliğinden Gemini’ye geçer', async () => {
        mock.state.geminiByKey.bozuk = { status: 400, message: 'Please pass a valid API key' };
        await list.fill('#new', 'bozuk\n key-bir \nkey-iki');
        await list.click('#add button');
        await list.waitForSelector('li:nth-child(1) >> text=/anahtarı geçersiz.*Yeniden deneme/');
        await list.waitForSelector('li:nth-child(2) >> text=Çalışıyor');
        await list.waitForSelector('li:nth-child(3) >> text=Çalışıyor');
        assert.equal(await list.inputValue('#new'), '');
        assert.ok(!(await list.innerText('body')).includes('key-bir'), 'anahtarın tamamı görünmez');
        // chrome.storage.local'i ders sayfasındaki betik de okuyabilir.
        const readable = await worker.evaluate(async () => JSON.stringify(await chrome.storage.local.get()));
        assert.ok(!readable.includes('key-bir'), 'anahtar ders sayfasından okunamaz');
        await waitState('ready');
        await seek(1);
        assert.match(await shown(), /^GEMİNİ Welcome/);
        assert.equal((await status()).notice, '');
        await popup.waitForTimeout(600);
        assert.match(await popup.innerText('#status'), /Gemini ile çevrildi/);
        assert.match(await popup.innerText('#keys'), /3 anahtar, 1 tanesi beklemede/);
        await list.click('[aria-label="…ozuk anahtarını sil"]');
        await list.waitForSelector('li:nth-child(3)', { state: 'detached' });
      });

      await step('ders tek istekte, ilk anahtarla çevrilir', async () => {
        const before = mock.state.gemini.length;
        await go(107);
        await waitState('ready');
        const [{ key, course, lines, transcript }, ...rest] = mock.state.gemini.slice(before);
        assert.equal(rest.length, 0);
        assert.deepEqual([key, course, transcript], ['key-bir', 'demo', undefined]);
        assert.equal(lines.length, (await status()).total);
      });

      await step('Gemini beklenirken Google çevirisi görünür, sonra yerini Gemini alır', async () => {
        mock.state.geminiDelay = 1500;
        await go(102);
        await seek(1);
        assert.match(await shown(), /^ÇEVİRİ 102/);
        assert.equal((await status()).state, 'translating');
        await waitState('ready');
        assert.match(await shown(), /^GEMİNİ 102/);
        mock.state.geminiDelay = 0;
      });

      await step('terim değişince Gemini yalnızca o satırı, dersin tamamını görerek çevirir', async () => {
        await worker.evaluate(() => chrome.storage.local.set({ pace: 'normal' }));
        await go(106);
        await waitState('ready');
        const before = mock.state.gemini.length;
        await worker.evaluate(() => chrome.storage.local.set({ terms: [{ en: 'browser', tr: 'gezgin' }] }));
        await page.waitForTimeout(300);
        await waitState('ready');
        const [request, ...rest] = mock.state.gemini.slice(before);
        assert.equal(rest.length, 0);
        assert.equal(request.lines.length, 1);
        assert.deepEqual(request.glossary, { browser: 'gezgin' });
        assert.match(request.transcript, /So what we are going.*saved the file/);
      });

      await step('kotası biten anahtardan sıradakine geçilir, biten anahtar yeniden denenmez', async () => {
        mock.state.geminiByKey['key-bir'] = daily;
        const before = mock.state.gemini.length;
        await go(105);
        await waitState('ready');
        await seek(1);
        assert.match(await shown(), /^GEMİNİ 105/);
        assert.equal((await status()).notice, '');
        await go(108);
        await waitState('ready');
        assert.deepEqual(keysOf(before), ['key-bir', 'key-iki', 'key-iki']);
        await list.waitForSelector('li:nth-child(1) >> text=/sınırı doldu.*Yeniden deneme/');
        if (SHOTS) {
          await list.setViewportSize({ width: 900, height: 620 });
          await list.screenshot({ path: path.join(SHOTS, 'anahtarlar.png') });
          await popup.setViewportSize({ width: 304, height: 620 });
          await popup.waitForTimeout(600);
          await popup.screenshot({ path: path.join(SHOTS, 'menu-anahtar.png') });
        }
      });

      await step('dakikalık sınırda beklenip sürdürülür', async () => {
        mock.state.geminiByKey['key-iki'] = { status: 429, headers: { 'Retry-After': '1' } };
        await go(109);
        await waitState('translating');
        await page.waitForTimeout(500);
        delete mock.state.geminiByKey['key-iki'];
        assert.equal((await waitState('ready')).notice, '');
        await seek(1);
        assert.match(await shown(), /^GEMİNİ 109/);
      });

      await step('bütün anahtarlar dolunca Google’da kalır; tekrar dene hepsini yeniden dener', async () => {
        mock.state.geminiByKey['key-iki'] = daily;
        await worker.evaluate(() => chrome.storage.local.set({ pace: 'slow' }));
        await page.waitForTimeout(300);
        assert.match((await waitState('ready')).notice, /sınırı doldu/);
        await seek(1);
        assert.match(await shown(), /^ÇEVİRİ 109/);
        await popup.waitForTimeout(600);
        mock.state.geminiByKey = {};
        const before = mock.state.gemini.length;
        await popup.click('#retry');
        await page.waitForTimeout(300);
        await waitState('ready');
        await seek(1);
        assert.match(await shown(), /^GEMİNİ 109/);
        assert.deepEqual(keysOf(before), ['key-bir']);
        await worker.evaluate(() => chrome.storage.local.set({ pace: 'normal' }));
      });

      await step('yeniden açınca ve Google’a dönünce yeniden çevrilmez', async () => {
        const calls = [mock.state.gemini.length, mock.state.translateCalls];
        await go(106);
        await waitState('ready');
        await seek(1);
        assert.match(await shown(), /^GEMİNİ So/);
        await popup.click('text=Google Çeviri');
        await page.waitForTimeout(300);
        await waitState('ready');
        await seek(1);
        assert.match(await shown(), /^ÇEVİRİ So/);
        assert.equal(await popup.isVisible('#keys'), false);
        assert.deepEqual([mock.state.gemini.length, mock.state.translateCalls], calls);
      });
      await list.close();
      await popup.close();
    }

    if (group === 'gezinme') {
      await page.goto(url(101));
      await waitState('ready');

      await step('çeviri sürerken ders değişirse sonuçlar karışmaz', async () => {
        mock.state.translateDelay = 1500;
        await go(102);
        await waitState('translating');
        await seek(1);
        assert.match(await shown(), /^102 Welcome/, 'çeviri gelene kadar İngilizce');
        await go(105);
        await page.waitForTimeout(700);
        mock.state.translateDelay = 0;
        await waitState('ready');
        await page.waitForTimeout(1500);
        await seek(1);
        assert.match(await shown(), /^ÇEVİRİ 105/);
        assert.equal(await page.evaluate(() => document.querySelectorAll('.uta-overlay').length), 1);
      });

      await step('Türkçesi olan derse karışmaz', async () => {
        await go(103);
        await waitState('has-turkish');
        assert.equal(await shown(), null);
        assert.equal(await udemyCaption(), 'visible');
      });

      await step('İngilizce altyazı yoksa bildirir', async () => {
        await go(104);
        await waitState('no-english');
        assert.equal(await udemyCaption(), 'visible');
      });
    }

    if (group === 'ayar') {
      await step('imza her sayfada siteye gider, menüdeki rehber açılır', async () => {
        const base = `chrome-extension://${new URL(worker.url()).host}`;
        const tab = await context.newPage();
        for (const name of ['popup/popup', 'words/words', 'terms/terms', 'keys/keys', 'guide/guide', 'update/update']) {
          await tab.goto(`${base}/${name}.html`);
          await tab.getByRole('link', { name: 'Made by EC', exact: true }).waitFor();
          assert.equal(await tab.getAttribute('.sign', 'href'), 'https://emircan.tr', name);
          assert.ok(await tab.evaluate(() => [...document.images].every((image) => image.naturalWidth > 0)), `${name} görselleri`);
        }
        await tab.goto(`${base}/popup/popup.html`);
        const [opened] = await Promise.all([context.waitForEvent('page'), tab.click('text=Nasıl kullanılır?')]);
        assert.match(await opened.innerText('h1'), /üç adımda başla/);
        await opened.close();
        await tab.close();
        await page.bringToFront();
      });

      await page.goto(url(101));
      await waitState('ready');

      await step('menüdeki seçimler derse anında yansır', async () => {
        const popup = await context.newPage();
        await popup.goto(`chrome-extension://${new URL(worker.url()).host}/popup/popup.html`);
        assert.equal(await popup.isChecked('input[value="slow"]'), true);
        assert.equal(await popup.isChecked('input[value="tr"]'), true);
        await popup.click('text=Normal');
        await popup.click('text=Türkçe + İngilizce');
        await popup.fill('#fontSize', '33');
        await popup.fill('#opacity', '40');
        await popup.waitForTimeout(200);
        const read = () => worker.evaluate(() => chrome.storage.local.get(['mode', 'pace', 'fontSize', 'opacity']));
        assert.deepEqual(await read(), { mode: 'dual', pace: 'normal', fontSize: 33, opacity: 40 });
        // yazarken geçilen geçersiz değerler kaydedilmez, kutudan çıkınca sınıra çekilir
        await popup.fill('#fontSize', '');
        await popup.fill('#fontSize', '500');
        await popup.waitForTimeout(100);
        assert.equal((await read()).fontSize, 33);
        await popup.press('#fontSize', 'Tab');
        await popup.waitForTimeout(100);
        assert.equal((await read()).fontSize, 80);
        assert.equal(await popup.inputValue('#fontSize'), '80');
        await popup.click('[aria-label="Yazıyı büyüt"]');
        assert.equal(await popup.inputValue('#fontSize'), '80', 'sınırı geçmez');
        await popup.click('[aria-label="Yazıyı küçült"]');
        await popup.click('[aria-label="Opaklığı azalt"]');
        await popup.waitForTimeout(100);
        assert.deepEqual([(await read()).fontSize, (await read()).opacity], [79, 35]);
        // Chrome menüyü 600 pikselde keser: her şey görünürken de sığmalı.
        const height = await popup.evaluate(() => {
          for (const id of ['hint', 'keys', 'retry']) document.getElementById(id).hidden = false;
          document.getElementById('keyCount').textContent = '12 anahtar, 12 tanesi beklemede.';
          document.getElementById('status').textContent = 'Gemini kullanım sınırı doldu. Gemini API anahtarı geçersiz. Google çevirisi gösteriliyor.';
          return document.body.getBoundingClientRect().height;
        });
        assert.ok(height <= 600, `menü ${height} piksel`);
        console.log(`# menü en fazla ${Math.round(height)} piksel`);
        await popup.close();
        await waitState('ready');
        await seek(1);
        assert.equal(await original(), 'Welcome back. In this lecture we are going');
        await worker.evaluate(() => chrome.storage.local.set({ mode: 'tr', pace: 'slow', fontSize: 28, opacity: 78 }));
        await page.waitForTimeout(300);
        await waitState('ready');
      });

      await step('kapatınca Udemy altyazısı geri gelir', async () => {
        await go(101);
        await waitState('ready');
        await worker.evaluate(() => chrome.storage.local.set({ enabled: false }));
        await waitState('off');
        assert.equal(await shown(), null);
        assert.equal(await udemyCaption(), 'visible');
        await worker.evaluate(() => chrome.storage.local.set({ enabled: true }));
        await waitState('ready');
      });
    }

    if (group === 'güncelleme') {
      const base = `chrome-extension://${new URL(worker.url()).host}`;
      const saved = {
        words: [{ id: 'a', word: 'a', meaning: 'b', base: '', pos: '', sentence: '', sentenceTr: '', addedAt: 1 }],
        terms: [{ en: 'hook', tr: '' }], geminiKeys: [{ id: 'k', key: 'gizli-1234' }], mode: 'dual', fontSize: 33,
      };
      // Anahtarlar burada 1.7.0'daki yerinde başlar; güncellemeden sonra oradan silinmiş ve taşınmış olmalı.
      const readSaved = (from) => from.evaluate(async (keys) => {
        const { geminiKeys = 'taşındı', ...others } = await chrome.storage.local.get(keys);
        return { ...others, geminiKeys: geminiKeys === 'taşındı' ? await UTA.loadKeys() : 'eski yerinde' };
      }, Object.keys(saved));
      const onDisk = () => JSON.parse(fs.readFileSync(path.join(extension, 'manifest.json'))).version;
      const current = onDisk();
      // Yayımlanan sürüm: aynı eklenti, yeni sürüm numarası ve yeni bir dosya.
      const publish = (version, change = () => {}) => {
        const files = { ...readFiles(extension), 'extension/src/yeni.js': Buffer.from(`// ${version}`), 'README.md': Buffer.from('x') };
        files['extension/manifest.json'] = Buffer.from(String(files['extension/manifest.json']).replace(/"version": ".*?"/, `"version": "${version}"`));
        change(files);
        mock.state.github = { version, files };
      };
      // Klasör penceresi yerine gerçek klasör sayfaya bırakılır; dönen tutamaç Chrome'un gerçek tutamacıdır.
      const pick = async (tab, dir) => {
        await tab.evaluate(() => {
          window.ondragover = (event) => event.preventDefault();
          window.ondrop = (event) => {
            event.preventDefault();
            const handle = event.dataTransfer.items[0].getAsFileSystemHandle();
            window.showDirectoryPicker = () => handle;
          };
        });
        const cdp = await context.newCDPSession(tab);
        for (const type of ['dragEnter', 'dragOver', 'drop']) {
          await cdp.send('Input.dispatchDragEvent', { type, x: 300, y: 20, data: { items: [], files: [dir], dragOperationsMask: 1 } });
        }
        await tab.waitForFunction(() => !String(window.showDirectoryPicker).includes('native code'));
      };
      const openPage = async () => {
        const tab = await context.newPage();
        await tab.goto(`${base}/update/update.html`);
        await tab.waitForSelector('#auto:not([hidden])');
        return tab;
      };
      const alarm = (from) => from.evaluate(() => chrome.alarms.create('update', { when: Date.now() }));
      // Alarmın yaptığı iş, bitmesi beklenerek; "kurulmadı" demek için süre tahmin edilmez.
      const check = (from) => from.evaluate(() => UTA.autoUpdate().then(() => '', (error) => error.message));
      const restarted = () => context.waitForEvent('serviceworker', { timeout: 15000 });

      await worker.evaluate((saved) => chrome.storage.local.set(saved), saved);
      // Kullanıcıda kurulumdan beri açık olan mod; kapalıyken Chrome, klasörden yüklenen eklentiyi yeniden başlatmaz.
      const settings = await context.newPage();
      await settings.goto('chrome://extensions');
      await settings.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));
      await settings.close();

      await step('yeni sürüm yoksa bunu söyler, otomatik güncelleme kapalı başlar', async () => {
        const tab = await openPage();
        assert.equal(await tab.innerText('#version'), `Sürüm ${current} kurulu. En yenisi bu.`);
        assert.equal(await tab.innerText('#state'), 'Kapalı');
        assert.ok((await worker.evaluate(() => chrome.alarms.get('update'))).periodInMinutes === 180);
        await tab.close();
      });

      await step('yeni sürüm menüde görünür; izin yokken hiçbir şey kurulmaz', async () => {
        publish('99.0.0');
        assert.equal(await check(worker), '');
        assert.equal(onDisk(), current);
        const popup = await context.newPage();
        await popup.goto(`${base}/popup/popup.html`);
        await popup.waitForSelector('#update:not([hidden])');
        assert.equal(await popup.innerText('#update'), 'Sürüm 99.0.0 çıktı, güncelle');
        const footer = await popup.evaluate(() => ({ height: document.querySelector('footer').offsetHeight, wide: document.body.scrollWidth }));
        assert.ok(footer.height <= 46 && footer.wide <= 348, JSON.stringify(footer));
        const [opened] = await Promise.all([context.waitForEvent('page'), popup.click('#update')]);
        assert.match(opened.url(), /update\/update\.html$/);
        await opened.close();
        await popup.close();
      });

      await step('yanlış klasör kabul edilmez, bozuk inen sürüm kurulmaz', async () => {
        const tab = await openPage();
        assert.equal(await tab.innerText('#version'), `Sürüm 99.0.0 çıktı. Sende ${current} kurulu.`);
        await pick(tab, path.join(tmp, 'baska'));
        await tab.click('#go');
        await tab.waitForSelector('#problem:not([hidden])', { timeout: 5000 });
        assert.match(await tab.innerText('#problem'), /kurulu olduğu klasör değil/);
        const files = mock.state.github.files;
        mock.state.github.broken = true;
        await tab.close();
        const second = await openPage();
        await pick(second, extension);
        await second.click('#go');
        await second.waitForSelector('#problem:not([hidden])', { timeout: 5000 });
        assert.match(await second.innerText('#problem'), /eksik ya da bozuk/);
        assert.equal(onDisk(), current);
        assert.equal(await second.innerText('#state'), 'Açık', 'klasör bir kez seçilince hatırlanır');
        assert.deepEqual(fs.readdirSync(extension).filter((name) => name.startsWith('deneme')), []);
        mock.state.github = { version: '99.0.0', files };
        await second.close();
      });

      let next;
      await step('Güncelle’ye basınca kurulur, kelimeler, terimler, anahtarlar ve ayarlar kalır', async () => {
        await page.goto(url(101));
        await waitState('ready');
        const tab = await openPage();
        const [, opened] = await Promise.all([
          restarted().then((w) => (next = w)),
          context.waitForEvent('page', { predicate: (p) => p !== tab, timeout: 15000 }),
          tab.click('#go'),
        ]);
        await opened.waitForSelector('#auto:not([hidden])');
        assert.equal(await opened.innerText('#version'), 'Sürüm 99.0.0 kurulu. En yenisi bu.');
        assert.equal(await opened.innerText('#state'), 'Açık');
        assert.equal(await next.evaluate(() => chrome.runtime.getManifest().version), '99.0.0');
        assert.equal(fs.readFileSync(path.join(extension, 'src/yeni.js'), 'utf8'), '// 99.0.0');
        assert.ok(!fs.existsSync(path.join(extension, 'README.md')));
        assert.deepEqual(await readSaved(next), saved);
        await page.waitForSelector('.uta-overlay', { state: 'attached', timeout: 10000 }); // ders sekmesi yenilendi
        await opened.close();
      });

      await step('ders açıkken bekler, sekme kapanınca kendiliğinden kurar', async () => {
        publish('99.1.0');
        assert.equal(await check(next), '');
        assert.equal(onDisk(), '99.0.0');
        await page.goto('about:blank');
        const again = restarted();
        await alarm(next);
        next = await again;
        assert.equal(await next.evaluate(() => chrome.runtime.getManifest().version), '99.1.0');
        assert.deepEqual(await readSaved(next), saved);
      });

      await step('yeni izin isteyen sürüm kendiliğinden kurulmaz, sayfa nedenini söyler', async () => {
        publish('99.1.5', (files) => {
          const manifest = JSON.parse(files['extension/manifest.json']);
          manifest.permissions.push('cookies');
          files['extension/manifest.json'] = Buffer.from(JSON.stringify(manifest));
        });
        assert.match(await check(next), /yeni izin istiyor/);
        assert.equal(onDisk(), '99.1.0');
        const tab = await openPage();
        await tab.click('#go');
        await tab.waitForSelector('#problem:not([hidden])', { timeout: 5000 });
        assert.match(await tab.innerText('#problem'), /yeni izin istiyor: cookies\./);
        assert.equal(onDisk(), '99.1.0');
        await tab.close();
      });

      await step('arka planı bozuk bir sürüm menüden onarılır', async () => {
        publish('99.1.6', (files) => {
          files['extension/src/background.js'] = Buffer.concat([Buffer.from('throw new Error("bozuk");\n'), files['extension/src/background.js']]);
        });
        const background = fs.readFileSync(path.join(extension, 'src/background.js'));
        const stopped = new Promise((resolve) => next.once('close', resolve));
        await alarm(next);
        await stopped;
        assert.equal(onDisk(), '99.1.6');
        let popup;
        for (let i = 0; i < 20; i++) { // Chrome eklentiyi yeniden başlatırken sayfası açılmaz
          popup = await context.newPage();
          await popup.goto(`${base}/popup/popup.html`, { timeout: 3000 }).catch(() => {});
          if (await popup.evaluate(() => chrome.runtime?.getManifest?.().version === '99.1.6').catch(() => false)) break;
          await popup.close();
          await page.waitForTimeout(200);
        }
        publish('99.1.7', (files) => { files['extension/src/background.js'] = background; });
        await popup.evaluate(() => chrome.storage.local.set({ update: { version: null, checkedAt: Date.now() - 7 * 3_600_000 } }));
        await popup.reload();
        const [tab] = await Promise.all([context.waitForEvent('page'), popup.click('#update:not([hidden])', { timeout: 5000 })]);
        await popup.close();
        const again = restarted();
        await tab.click('#go');
        next = await again;
        assert.equal(await next.evaluate(() => chrome.runtime.getManifest().version), '99.1.7');
        assert.deepEqual(await readSaved(next), saved);
        for (const opened of context.pages().slice(1)) await opened.close();
      });

      await step('kapatılınca kendiliğinden kurmaz', async () => {
        const tab = await openPage();
        await tab.click('#off');
        await tab.waitForFunction(() => document.getElementById('state').textContent === 'Kapalı');
        await tab.close();
        publish('99.2.0');
        assert.equal(await check(next), '');
        assert.equal(onDisk(), '99.1.7');
      });
    }

    if (group === 'sınır') {
      await page.goto(url(101));
      await waitState('ready');

      await step('Google sınırlarsa hata görünür, İngilizce kalır, tekrar dene çalışır', async () => {
        await worker.evaluate(async () => {
          const keys = Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith('tr:'));
          await chrome.storage.local.remove(keys);
        });
        mock.state.translateStatus = 302; // Google'ın gerçekte yaptığı gibi robot denetimine yönlendirme
        await go(102);
        const status = await waitState('error', 30000);
        assert.match(status.message, /sınırladı/);
        await seek(1);
        assert.match(await shown(), /^102 Welcome/);
        mock.state.translateStatus = 200;
        await message('retry');
        await waitState('ready');
        await seek(1);
        assert.match(await shown(), /^ÇEVİRİ 102/);
      });
    }

    if (group === 'hız') {
      const pace = async (value) => {
        await worker.evaluate((value) => chrome.storage.local.set({ pace: value }), value);
        await page.waitForTimeout(300);
        return waitState('ready');
      };
      // 22 saniyelik derste art arda görünen farklı altyazılar
      const blocks = async () => {
        const seen = [];
        for (let t = 0.5; t < 22; t += 1) {
          await seek(t, 60);
          seen.push(await shown());
        }
        return seen.filter((text, n) => text !== seen[n - 1]);
      };

      await step('Yavaş (varsayılan): kısa satırlar birleşir, en çok iki satır', async () => {
        await page.goto(url(106));
        await waitState('ready');
        const slow = await blocks();
        assert.ok(slow.length <= 4, `22 saniyede ${slow.length} altyazı`);
        assert.ok(slow.every((text) => text.split(' ').length >= 5), slow.join(' | '));
        await seek(1);
        const line = await box('.uta-line');
        assert.ok(line.height / line.font < 3.3, 'en çok iki satır');
      });

      await step('Normal: ilk sürümdeki gibi Udemy satırlarını izler, sayfa yenilenmez', async () => {
        const requests = mock.state.apiCalls.length;
        await pace('normal');
        const normal = await blocks();
        assert.equal(normal.length, 11);
        assert.ok(normal.every((text) => text.length > 0));
        assert.equal(mock.state.apiCalls.length, requests);
        assert.equal(await page.evaluate(() => document.querySelectorAll('.uta-overlay').length), 1);
      });

      await step('hızlar arasında dönünce yeniden çevrilmez, seçim hatırlanır', async () => {
        const calls = mock.state.translateCalls;
        await pace('slow');
        assert.ok((await blocks()).length <= 4);
        await pace('normal');
        await page.reload();
        await waitState('ready');
        assert.equal((await blocks()).length, 11);
        assert.equal(mock.state.translateCalls, calls);
      });

      await step('çeviri sürerken hız değişirse sonuçlar karışmaz', async () => {
        mock.state.translateDelay = 1500;
        await go(105);
        await waitState('translating');
        await worker.evaluate(() => chrome.storage.local.set({ pace: 'slow' }));
        await page.waitForTimeout(200);
        const status = await waitState('ready');
        assert.equal(status.done, status.total);
        await page.waitForTimeout(1700);
        assert.deepEqual(await message('getStatus'), status);
        await seek(9);
        const text = await shown();
        await seek(13);
        assert.equal(await shown(), text, 'yavaş hızda iki satır tek blok');
        assert.match(text, /cloud\. 105 Don't worry/);
      });
    }

    if (group === 'çift') {
      await step('çift modda İngilizce üstte küçük, Türkçe altta büyük', async () => {
        await page.goto(url(101));
        await waitState('ready');
        await seek(1);
        assert.equal(await original(), '');
        const calls = mock.state.translateCalls;
        const single = await box('.uta-line');
        await worker.evaluate(() => chrome.storage.local.set({ mode: 'dual' }));
        await page.waitForTimeout(300);
        assert.equal(await original(), 'Welcome back. In this lecture we are going');
        assert.match(await shown(), /^ÇEVİRİ/);
        const [en, tr] = [await box('.uta-original'), await box('.uta-line')];
        assert.ok(en.bottom <= tr.top + 1, 'İngilizce üstte');
        assert.ok(en.font < tr.font, 'İngilizce daha küçük');
        assert.ok(Math.abs(tr.bottom - single.bottom) < 1, 'Türkçenin yeri değişmez');
        assert.equal(await udemyCaption(), 'hidden');
        assert.equal(mock.state.translateCalls, calls, 'yeniden çevrilmez');
      });

      await step('çift modda büyük yazı videoya sığar, sessizlikte kutu kalmaz', async () => {
        await worker.evaluate(() => chrome.storage.local.set({ fontSize: 34 }));
        await seek(5);
        const [block, video] = [await box('.uta-block'), await box('video')];
        assert.ok(block.left >= video.left && block.right <= video.right && block.top > video.top && block.bottom <= video.bottom - 44);
        await seek(26);
        assert.equal((await box('.uta-block')).height, 0);
      });

      await step('mod sayfa yenilenince hatırlanır, tek moda dönülür', async () => {
        await page.reload();
        await waitState('ready');
        await seek(1);
        assert.equal(await original(), 'Welcome back. In this lecture we are going');
        await worker.evaluate(() => chrome.storage.local.set({ mode: 'tr' }));
        await page.waitForTimeout(300);
        assert.equal(await original(), '');
        assert.match(await shown(), /^ÇEVİRİ/);
      });

      await step('çift modda çevrilmemiş satır iki kez yazılmaz', async () => {
        await worker.evaluate(() => chrome.storage.local.set({ mode: 'dual' }));
        mock.state.translateDelay = 1500;
        await go(102);
        await waitState('translating');
        await seek(1);
        assert.match(await shown(), /^102 Welcome/);
        assert.equal(await original(), '');
        await waitState('ready');
        assert.match(await original(), /^102 Welcome/);
        assert.match(await shown(), /^ÇEVİRİ 102/);
      });
    }

    assert.deepEqual(errors, []);
    console.log(`# ${group}: ${((Date.now() - started) / 1000).toFixed(1)} sn`);
  } finally {
    await context.close();
    mock.server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const GROUPS = REAL ? ['google'] : ['tek', 'hız', 'çift', 'kelime', 'terim', 'gemini', 'gezinme', 'ayar', 'sınır', 'güncelleme'].filter((name) => !ONLY.length || ONLY.includes(name));

const fixtures = makeFixtures();
Promise.allSettled(GROUPS.map((group) => run(group, fixtures))).then((results) => {
  fs.rmSync(fixtures.dir, { recursive: true, force: true });
  const failed = results.filter((result) => result.status === 'rejected');
  for (const { reason } of failed) console.error(reason);
  console.log(failed.length ? `${failed.length} grup başarısız.` : 'Tüm uçtan uca testler geçti.');
  process.exit(failed.length ? 1 : 0);
});
