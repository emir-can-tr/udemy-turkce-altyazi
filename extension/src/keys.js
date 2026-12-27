// Kullanıcının Gemini anahtarları: sırayla denenir, sınırı dolan bir süre dinlendirilip atlanır.
(() => {
  const UTA = (globalThis.UTA ??= {});

  const KEY = 'geminiKeys'; // [{ id, key }]
  const RESTS = 'keyRests'; // { id: { until, reason } }; tarayıcı kapanınca sıfırlanır

  UTA.loadKeys = async () => (await chrome.storage.local.get(KEY))[KEY] ?? [];
  UTA.loadRests = async () => (await chrome.storage.session.get(RESTS))[RESTS] ?? {};
  UTA.clearRests = () => chrome.storage.session.remove(RESTS);

  let queue = Promise.resolve();
  const inOrder = (task) => {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  };
  const update = (change) => inOrder(async () => chrome.storage.local.set({ [KEY]: change(await UTA.loadKeys()) }));
  const setRest = (id, rest) =>
    inOrder(async () => {
      const { [id]: _old, ...others } = await UTA.loadRests();
      await chrome.storage.session.set({ [RESTS]: rest ? { ...others, [id]: rest } : others });
    });

  // text: bir ya da alt alta birkaç anahtar. Yeni eklenenleri döndürür.
  UTA.addKeys = async (text) => {
    const added = [];
    await update((keys) => {
      const known = new Set(keys.map(({ key }) => key));
      for (const key of new Set(text.split(/[\s,;]+/).filter(Boolean))) {
        if (!known.has(key)) added.push({ id: crypto.randomUUID(), key });
      }
      return [...keys, ...added];
    });
    return added;
  };
  UTA.removeKey = (id) => update((keys) => keys.filter((item) => item.id !== id));

  const attempt = async ({ id, key }, job, { now = Date.now, ...options }) => {
    try {
      const lines = await UTA.translateWithGemini(job, { ...options, key });
      if ((await UTA.loadRests())[id]) await setRest(id, null);
      return lines;
    } catch (error) {
      await setRest(id, { until: now() + (error.rest ?? 60_000), reason: error.message });
      throw error;
    }
  };

  // İlk çevirebilen anahtarın sonucunu ({ lines }) döndürür; hiçbiri çeviremezse
  // { waitMs, reason }: en yakın hangisi, ne kadar sonra yeniden denenebilir.
  UTA.translateWithKeys = async (job, options = {}) => {
    const { now = Date.now } = options;
    const keys = await UTA.loadKeys();
    if (!keys.length) throw new Error('Gemini API anahtarı girilmemiş.');
    for (const item of keys) {
      if ((await UTA.loadRests())[item.id]?.until > now()) continue;
      try {
        return { lines: await attempt(item, job, options) };
      } catch {
        // nedeni dinlenme kaydında; sıradakine geçilir
      }
    }
    const rests = await UTA.loadRests();
    const resting = keys.map(({ id }) => rests[id]).filter(Boolean);
    return {
      waitMs: Math.max(0, Math.min(...resting.map(({ until }) => until)) - now()),
      reason: [...new Set(resting.map(({ reason }) => reason))].join(' '),
    };
  };

  UTA.testKey = async (id, options = {}) => {
    const item = (await UTA.loadKeys()).find((candidate) => candidate.id === id);
    await attempt(item, { course: 'test', texts: ['Welcome to the course.'], ids: [0], glossary: {} }, options);
  };

  // 1.3.0'da tek bir anahtar vardı.
  UTA.migrateKey = async () => {
    const { geminiKey } = await chrome.storage.local.get('geminiKey');
    if (geminiKey) await UTA.addKeys(geminiKey);
    await chrome.storage.local.remove('geminiKey');
  };
})();
