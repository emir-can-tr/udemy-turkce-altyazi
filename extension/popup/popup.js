const $ = (id) => document.getElementById(id);

const DEFAULTS = { enabled: true, mode: 'tr', pace: 'slow', fontSize: 28, opacity: 78, engine: 'google' };

const TEXTS = {
  off: 'Kapalı. Açınca Udemy derslerinde çalışır.',
  idle: 'Bir video dersi açınca çeviri kendiliğinden başlar.',
  loading: 'İngilizce altyazı alınıyor…',
  ready: 'Bu ders Türkçeye çevrildi.',
  'has-turkish': 'Bu derste zaten Türkçe altyazı var. Oynatıcının altyazı menüsünden seçebilirsin.',
  'no-english': 'Bu derste İngilizce altyazı yok, bu yüzden çevrilemiyor.',
  absent: 'Udemy’de bir video dersi aç. Zaten açıksa sayfayı yenile.',
};

async function askTab(type) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return (await chrome.tabs.sendMessage(tab.id, { type })) ?? { state: 'absent' };
  } catch {
    return { state: 'absent' };
  }
}

function describe({ state, message, notice, engine, done, total }) {
  const percent = Math.floor((100 * done) / total);
  if (state === 'error') return message;
  if (state === 'translating') {
    return engine === 'gemini' ? `Gemini çeviriyor: %${percent}. Bu sırada Google çevirisi gösterilir.` : `Çevriliyor: %${percent}`;
  }
  if (state === 'ready' && notice) return `${notice} Google çevirisi gösteriliyor.`;
  if (state === 'ready' && engine === 'gemini') return 'Bu ders Gemini ile çevrildi.';
  return TEXTS[state];
}

const toneOf = ({ state, notice }) => {
  if (state === 'error' || notice) return 'problem';
  if (state === 'loading' || state === 'translating') return 'busy';
  return state === 'ready' ? 'good' : '';
};

function show(status) {
  const { state, notice, done, total } = status;
  const translating = state === 'translating';
  $('status').textContent = describe(status);
  $('statusBox').dataset.tone = toneOf(status);
  $('progress').hidden = !translating;
  if (translating) $('progress').value = done / total;
  $('retry').hidden = state !== 'error' && !(state === 'ready' && notice);
}

const refresh = async () => {
  show(await askTab('getStatus'));
  await showKeys();
};

$('enabled').addEventListener('change', (event) => chrome.storage.local.set({ enabled: event.target.checked }).then(refresh));
$('retry').addEventListener('click', async () => {
  await UTA.clearRests();
  show(await askTab('retry'));
});
for (const name of ['mode', 'pace', 'engine']) {
  $(name).addEventListener('change', (event) => {
    chrome.storage.local.set({ [name]: event.target.value });
    showSections();
  });
}

// Geçerli sayı yazıldığı anda uygulanır; geçersizse kutudan çıkınca sınıra çekilir.
for (const name of ['fontSize', 'opacity']) {
  const input = $(name);
  const save = () => chrome.storage.local.set({ [name]: input.valueAsNumber });
  input.addEventListener('input', () => input.validity.valid && save());
  input.addEventListener('change', async () => {
    if (input.validity.valid) return;
    const value = Math.round(input.valueAsNumber);
    input.value = Number.isNaN(value)
      ? (await chrome.storage.local.get(DEFAULTS))[name]
      : Math.min(input.max, Math.max(input.min, value));
    save();
  });
}

for (const button of document.querySelectorAll('[data-step]')) {
  button.addEventListener('click', () => {
    const input = $(button.dataset.for);
    const next = (input.valueAsNumber || 0) + Number(button.dataset.step);
    input.value = Math.min(input.max, Math.max(input.min, next));
    input.dispatchEvent(new Event('input'));
  });
}

function showSections() {
  $('hint').hidden = !document.querySelector('input[value="dual"]').checked;
  $('keys').hidden = !document.querySelector('input[value="gemini"]').checked;
}

async function showKeys() {
  const [keys, rests] = await Promise.all([UTA.loadKeys(), UTA.loadRests()]);
  const resting = keys.filter(({ id }) => rests[id]?.until > Date.now()).length;
  $('keyCount').textContent = !keys.length
    ? 'Henüz API anahtarı yok.'
    : `${keys.length} anahtar${resting ? `, ${resting} tanesi beklemede` : ''}.`;
}

chrome.storage.local.get(DEFAULTS).then(({ enabled, mode, pace, fontSize, opacity, engine }) => {
  $('enabled').checked = enabled;
  document.querySelector(`input[name="mode"][value="${mode}"]`).checked = true;
  document.querySelector(`input[name="pace"][value="${pace}"]`).checked = true;
  document.querySelector(`input[name="engine"][value="${engine}"]`).checked = true;
  $('fontSize').value = fontSize;
  $('opacity').value = opacity;
  showSections();
});
UTA.loadWords().then((words) => {
  document.querySelector('#words span').textContent = words.length;
});
UTA.loadTerms().then((terms) => {
  document.querySelector('#terms span').textContent = terms.length;
});
UTA.knownUpdate().then((version) => {
  $('update').textContent = `Sürüm ${version} çıktı, güncelle`;
  $('update').hidden = !version;
  $('guide').hidden = Boolean(version);
});
refresh();
setInterval(refresh, 500);
