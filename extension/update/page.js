const $ = (id) => document.getElementById(id);
const installed = chrome.runtime.getManifest().version;
let version = null; // kurulabilecek yeni sürüm
let folder; // kullanıcının seçtiği eklenti klasörü

function problem(text) {
  $('problem').textContent = text;
  $('problem').hidden = !text;
}

async function render() {
  const writable = Boolean(folder) && (await UTA.canWrite(folder));
  const [state, tone, about, action] = !folder
    ? [
        'Kapalı',
        '',
        'Açarsan yeni sürümler kendiliğinden kurulur. Bunun için kurulumda seçtiğin klasörü, yani içinde manifest.json olan udemy-turkce-altyazi klasörünü bir kez göster.',
        version ? 'Klasörü seç ve güncelle' : 'Klasörü seç ve aç',
      ]
    : !writable
      ? [
          'İzin bekliyor',
          'problem',
          'Chrome klasör iznini yeniden soruyor. Çıkan kutuda “Her ziyarette izin ver”i seçersen bir daha sormaz, sonraki sürümler kendiliğinden kurulur.',
          version ? 'İzin ver ve güncelle' : 'İzin ver',
        ]
      : [
          'Açık',
          'good',
          'Yeni sürüm, açık bir Udemy sekmesi yokken kendiliğinden kurulur. Chrome klasör iznini yeniden sorarsa “Her ziyarette izin ver”i seç.',
          version && 'Güncelle',
        ];
  $('state').textContent = state;
  $('state').dataset.tone = tone;
  $('about').textContent = about;
  $('go').textContent = action;
  $('go').hidden = !action;
  $('off').hidden = !folder;
  $('auto').hidden = false;
}

// Klasör, Chrome'un eklentiyi okuduğu klasör mü? İçine konan deneme dosyası eklentinin adresinden okunabilmeli.
async function isOwn(chosen) {
  const found = await chosen.getFileHandle('manifest.json').catch(() => null);
  if (!found) return false;
  const name = `deneme-${crypto.randomUUID()}.txt`;
  await UTA.writeFiles(chosen, [{ path: name, data: new Uint8Array([49]) }]);
  const read = await fetch(chrome.runtime.getURL(name)).catch(() => null);
  await chosen.removeEntry(name);
  return Boolean(read?.ok);
}

async function choose() {
  const chosen = await showDirectoryPicker({ id: 'eklenti', mode: 'readwrite', startIn: 'documents' });
  if (!(await isOwn(chosen))) {
    throw new Error('Bu, eklentinin kurulu olduğu klasör değil. İçinde manifest.json olan udemy-turkce-altyazi klasörünü seç.');
  }
  await UTA.saveFolder(chosen);
  folder = chosen;
}

async function install() {
  $('version').textContent = `Sürüm ${version} kuruluyor…`;
  await UTA.installUpdate(folder, version);
  await chrome.storage.local.set({ updated: true }); // yeniden başlayınca bu sayfa ve ders sekmeleri yenilenir
  chrome.runtime.reload();
}

const describe = () => {
  $('version').textContent = version ? `Sürüm ${version} çıktı. Sende ${installed} kurulu.` : `Sürüm ${installed} kurulu. En yenisi bu.`;
};

$('auto').addEventListener('submit', async (event) => {
  event.preventDefault();
  problem('');
  $('go').disabled = true;
  try {
    if (!folder) await choose();
    else if ((await folder.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('İzin verilmediği için güncellenemedi.');
    if (version) await install();
  } catch (error) {
    if (error.name === 'NotFoundError') {
      await UTA.forgetFolder();
      folder = undefined;
      problem('Klasör bulunamadı; taşınmış ya da silinmiş olabilir. Yeniden seç.');
    } else if (error.name !== 'AbortError') problem(error.message); // AbortError: pencere seçim yapılmadan kapatıldı
    if (version) describe();
  }
  $('go').disabled = false;
  await render();
});

$('off').addEventListener('click', async () => {
  await UTA.forgetFolder();
  folder = undefined;
  problem('');
  await render();
});

(async () => {
  folder = await UTA.loadFolder();
  try {
    version = await UTA.findUpdate();
    describe();
  } catch (error) {
    version = await UTA.knownUpdate();
    $('version').textContent = `Sürüm ${installed} kurulu. ${error.message}`;
  }
  await render();
})();
