// Yeni sürüm denetimi ve kurulumu. Klasörden yüklenen eklentiyi Chrome güncellemez;
// kullanıcı izin verirse eklenti, yayımlanan sürümün dosyalarını kendi klasörüne yazar.
(() => {
  const UTA = (globalThis.UTA ??= {});

  const REPO = 'emir-can-tr/udemy-turkce-altyazi';
  const API = `https://api.github.com/repos/${REPO}`;
  const RAW = `https://raw.githubusercontent.com/${REPO}`;
  const SOURCE = 'extension/'; // depoda eklentinin durduğu klasör
  const BROKEN = 'İnen dosyalar eksik ya da bozuk, hiçbir şey değiştirilmedi. Biraz sonra yeniden dene.';

  UTA.isNewer = (a, b) => {
    const [left, right] = [a, b].map((version) => version.split('.').map(Number));
    const i = [0, 1, 2, 3].find((i) => (left[i] ?? 0) !== (right[i] ?? 0));
    return i !== undefined && (left[i] ?? 0) > (right[i] ?? 0);
  };

  async function request(url) {
    const response = await fetch(url, { cache: 'no-store', credentials: 'omit' }).catch(() => null);
    if (response?.ok || response?.status === 404) return response;
    throw new Error('GitHub’a şu an ulaşılamıyor. Biraz sonra yeniden dene.');
  }

  // Kurulu olandan yeni, yayımlanmış sürüm; yoksa null.
  UTA.findUpdate = async () => {
    const response = await request(`${API}/releases/latest`);
    const latest = response.ok ? (await response.json()).tag_name.replace(/^v/, '') : '';
    const usable = /^\d+(\.\d+){1,3}$/.test(latest) && UTA.isNewer(latest, chrome.runtime.getManifest().version);
    const version = usable ? latest : null;
    await chrome.storage.local.set({ update: { version, checkedAt: Date.now() } });
    return version;
  };

  UTA.knownUpdate = async () => {
    const version = (await chrome.storage.local.get('update')).update?.version;
    return version && UTA.isNewer(version, chrome.runtime.getManifest().version) ? version : null;
  };

  // Git'in dosyalara verdiği özet; GitHub'ın listesiyle karşılaştırılır.
  async function gitHash(data) {
    const head = new TextEncoder().encode(`blob ${data.length}\0`);
    const all = new Uint8Array(head.length + data.length);
    all.set(head);
    all.set(data, head.length);
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', all));
    return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  // Bütün dosyalar inip doğrulanmadan sonuç dönmez: [{ path, data }], manifest en sonda.
  UTA.downloadUpdate = async (version) => {
    const list = await request(`${API}/git/trees/v${version}?recursive=1`);
    const { tree = [] } = list.ok ? await list.json() : {};
    const files = await Promise.all(
      tree
        .filter(({ type, path }) => type === 'blob' && path.startsWith(SOURCE))
        .map(async ({ path, sha }) => {
          const response = await request(`${RAW}/v${version}/${encodeURI(path)}`);
          const data = new Uint8Array(await response.arrayBuffer());
          if ((await gitHash(data)) !== sha) throw new Error(BROKEN);
          return { path: path.slice(SOURCE.length), data };
        }),
    );
    const manifest = files.find(({ path }) => path === 'manifest.json');
    if (!manifest || JSON.parse(new TextDecoder().decode(manifest.data)).version !== version) throw new Error(BROKEN);
    return [...files.filter((file) => file !== manifest), manifest];
  };

  UTA.writeFiles = async (folder, files) => {
    for (const { path, data } of files) {
      const names = path.split('/');
      const name = names.pop();
      let target = folder;
      for (const part of names) target = await target.getDirectoryHandle(part, { create: true });
      const writable = await (await target.getFileHandle(name, { create: true })).createWritable();
      await writable.write(data);
      await writable.close();
    }
  };

  // Yazma yarıda kalırsa manifest eski sürümde kalır ve kurulum bir sonraki denetimde baştan yapılır.
  UTA.installUpdate = async (folder, version) => UTA.writeFiles(folder, await UTA.downloadUpdate(version));

  // Kullanıcının seçtiği klasör. Klasör tutamacı chrome.storage'a konamadığı için IndexedDB'de durur.
  function folders(mode, use) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open('update', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('folders');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const transaction = open.result.transaction('folders', mode);
        const request = use(transaction.objectStore('folders'));
        transaction.oncomplete = () => resolve(request.result);
        transaction.onerror = () => reject(transaction.error);
        open.result.close();
      };
    });
  }
  UTA.loadFolder = () => folders('readonly', (store) => store.get('extension'));
  UTA.saveFolder = (folder) => folders('readwrite', (store) => store.put(folder, 'extension'));
  UTA.forgetFolder = () => folders('readwrite', (store) => store.delete('extension'));
  UTA.canWrite = async (folder) => (await folder.queryPermission({ mode: 'readwrite' })) === 'granted';

  // Arka plan: izin varsa ve kimse eklentiyi kullanmıyorsa kurup yeniden başlatır.
  UTA.autoUpdate = async () => {
    const version = await UTA.findUpdate();
    const folder = version && (await UTA.loadFolder());
    if (!folder || !(await UTA.canWrite(folder))) return;
    const lessons = await chrome.tabs.query({ url: 'https://*.udemy.com/*' });
    const pages = await chrome.runtime.getContexts({ contextTypes: ['TAB', 'POPUP'] });
    if (lessons.length || pages.length) return; // izlenen ders ve açık sayfa yarıda kesilmesin
    await UTA.installUpdate(folder, version);
    chrome.runtime.reload();
  };
})();
