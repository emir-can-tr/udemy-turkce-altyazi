const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');

let data = {};
let github;
globalThis.chrome = {
  runtime: { getManifest: () => ({ version: '1.7.0', permissions: ['storage'], host_permissions: ['https://*.udemy.com/*'], content_scripts: [{ matches: ['https://*.udemy.com/*'] }] }) },
  storage: { local: {
    get: async (key) => structuredClone({ [key]: data[key] }),
    set: async (items) => void Object.assign(data, structuredClone(items)),
  } },
};
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Mozilla/5.0 Chrome/140.0.0.0 Safari/537.36' } });
require('../extension/src/database.js');
require('../extension/src/update.js');
const { isNewer, findUpdate, knownUpdate, downloadUpdate, writeFiles, installUpdate } = globalThis.UTA;

const API = 'https://api.github.com/repos/emir-can-tr/udemy-turkce-altyazi';
const RAW = 'https://raw.githubusercontent.com/emir-can-tr/udemy-turkce-altyazi';
const sha = (text) => createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0${text}`).digest('hex');

// files: { 'extension/manifest.json': metin }; served: indirilirken gelen farklı içerik
function release(version, files, served = {}) {
  github = {
    [`${API}/releases/latest`]: JSON.stringify({ tag_name: `v${version}` }),
    [`${API}/git/trees/v${version}?recursive=1`]: JSON.stringify({
      tree: [
        { path: 'extension', type: 'tree', sha: 'x' },
        ...Object.entries(files).map(([path, text]) => ({ path, type: 'blob', sha: sha(text) })),
      ],
    }),
  };
  for (const [path, text] of Object.entries({ ...files, ...served })) github[`${RAW}/v${version}/${path}`] = text;
}
globalThis.fetch = async (url) => (github[url] === undefined ? new Response('yok', { status: 404 }) : new Response(github[url]));

// Bellekteki klasör: { ad: metin ya da alt klasör }
function makeFolder(entries = {}, log = []) {
  return {
    entries,
    log,
    getDirectoryHandle: async (name) => makeFolder((entries[name] ??= {}), log),
    getFileHandle: async (name) => ({
      createWritable: async () => {
        const parts = [];
        return {
          write: async (part) => void parts.push(Buffer.from(part)),
          close: async () => {
            entries[name] = Buffer.concat(parts).toString();
            log.push(name);
          },
        };
      },
    }),
  };
}

const manifest = (version, more) => JSON.stringify({ version, ...more });

test('sürümler sayı olarak karşılaştırılır', () => {
  assert.equal(isNewer('1.10.0', '1.9.3'), true);
  assert.equal(isNewer('2.0', '1.9.9'), true);
  assert.equal(isNewer('1.7.0', '1.7'), false);
  assert.equal(isNewer('1.6.9', '1.7.0'), false);
});

test('yalnızca kurulu olandan yeni sürüm bildirilir ve saklanır', async () => {
  release('1.8.0', {});
  assert.equal(await findUpdate(), '1.8.0');
  assert.equal(data.update.version, '1.8.0');
  release('1.7.0', {});
  assert.equal(await findUpdate(), null);
  assert.equal(data.update.version, null);
});

test('henüz sürüm yayımlanmamışsa ya da etiket sürüm değilse güncelleme yok sayılır', async () => {
  github = {};
  assert.equal(await findUpdate(), null);
  github = { [`${API}/releases/latest`]: JSON.stringify({ tag_name: 'deneme/../x' }) };
  assert.equal(await findUpdate(), null);
});

test('yalnızca eklenti dosyaları indirilir, manifest en sonda durur', async () => {
  release('1.8.0', { 'README.md': 'x', 'extension/manifest.json': manifest('1.8.0'), 'extension/src/a.js': 'ş', 'extension/icons/b.svg': 'b' });
  const files = await downloadUpdate('1.8.0');
  assert.deepEqual(files.map(({ path }) => path), ['src/a.js', 'icons/b.svg', 'manifest.json']);
});

test('bozuk inen dosya ya da yanlış sürüm varsa klasöre hiçbir şey yazılmaz', async () => {
  const folder = makeFolder({ 'manifest.json': 'eski' });
  release('1.8.0', { 'extension/a.js': 'a', 'extension/manifest.json': manifest('1.8.0') }, { 'extension/a.js': 'başka' });
  await assert.rejects(installUpdate(folder, '1.8.0'), /eksik ya da bozuk/);
  release('1.8.0', { 'extension/manifest.json': manifest('1.9.0') });
  await assert.rejects(installUpdate(folder, '1.8.0'), /eksik ya da bozuk/);
  release('1.8.0', { 'extension/a.js': 'a' });
  await assert.rejects(installUpdate(folder, '1.8.0'), /eksik ya da bozuk/);
  assert.deepEqual(folder.entries, { 'manifest.json': 'eski' });
});

test('yeni izin isteyen sürüm kurulmaz, istediği izinler söylenir', async () => {
  const folder = makeFolder({ 'manifest.json': 'eski' });
  for (const more of [
    { permissions: ['storage', 'cookies'] },
    { optional_permissions: ['cookies'] },
    { host_permissions: ['https://*.udemy.com/*', '<all_urls>'] },
    { optional_host_permissions: ['<all_urls>'] },
    { content_scripts: [{ matches: ['https://*.udemy.com/*'] }, { matches: ['<all_urls>'] }] },
  ]) {
    release('1.8.0', { 'extension/manifest.json': manifest('1.8.0', more) });
    await assert.rejects(installUpdate(folder, '1.8.0'), /yeni izin istiyor: (cookies|<all_urls>)\./);
  }
  assert.deepEqual(folder.entries, { 'manifest.json': 'eski' });
  release('1.8.0', { 'extension/manifest.json': manifest('1.8.0', { permissions: ['storage'] }) });
  await installUpdate(folder, '1.8.0');
  assert.match(folder.entries['manifest.json'], /1\.8\.0/);
});

test('daha yeni Chrome isteyen sürüm kurulmaz', async () => {
  const folder = makeFolder({ 'manifest.json': 'eski' });
  release('1.8.0', { 'extension/manifest.json': manifest('1.8.0', { minimum_chrome_version: '141' }) });
  await assert.rejects(installUpdate(folder, '1.8.0'), /Chrome 141/);
  assert.deepEqual(folder.entries, { 'manifest.json': 'eski' });
  release('1.8.0', { 'extension/manifest.json': manifest('1.8.0', { minimum_chrome_version: '140' }) });
  await installUpdate(folder, '1.8.0');
});

test('arka plan uzun süredir bakmadıysa menü yeni sürüme kendisi bakar', async () => {
  release('1.8.0', {});
  data = { update: { version: null, checkedAt: Date.now() - 60_000 } };
  assert.equal(await knownUpdate(), null);
  data = { update: { version: null, checkedAt: Date.now() - 7 * 3_600_000 } };
  assert.equal(await knownUpdate(), '1.8.0');
});

test('dosyalar alt klasörleriyle yazılır, klasördeki öteki dosyalara dokunulmaz', async () => {
  const folder = makeFolder({ 'manifest.json': 'eski', 'notlarım.txt': 'kalsın', src: { 'a.js': 'eski' } });
  const bytes = (text) => new TextEncoder().encode(text);
  await writeFiles(folder, [{ path: 'src/a.js', data: bytes('yeni') }, { path: 'x/y/z.js', data: bytes('z') }, { path: 'manifest.json', data: bytes('m') }]);
  assert.deepEqual(folder.entries, { 'manifest.json': 'm', 'notlarım.txt': 'kalsın', src: { 'a.js': 'yeni' }, x: { y: { 'z.js': 'z' } } });
  assert.equal(folder.log.at(-1), 'manifest.json');
});

test('GitHub yanıt vermezse anlaşılır bir hata döner', async () => {
  globalThis.fetch = async () => new Response('sınır', { status: 403 });
  await assert.rejects(findUpdate(), /GitHub/);
  data = { update: { version: '1.8.0', checkedAt: 0 } };
  assert.equal(await knownUpdate(), '1.8.0');
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(findUpdate(), /GitHub/);
});
