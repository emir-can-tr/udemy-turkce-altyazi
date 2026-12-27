const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');

let data = {};
let github;
globalThis.chrome = {
  runtime: { getManifest: () => ({ version: '1.7.0' }) },
  storage: { local: {
    get: async (key) => structuredClone({ [key]: data[key] }),
    set: async (items) => void Object.assign(data, structuredClone(items)),
  } },
};
require('../extension/src/update.js');
const { isNewer, findUpdate, downloadUpdate, writeFiles, installUpdate } = globalThis.UTA;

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

const manifest = (version) => JSON.stringify({ version });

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
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(findUpdate(), /GitHub/);
});
