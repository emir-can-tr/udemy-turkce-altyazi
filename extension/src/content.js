// Ders sayfasını izler; altyazıyı alır, çevirtir ve videoyla eşzamanlı gösterir.
(() => {
  const UTA = globalThis.UTA;
  const DEFAULTS = {
    enabled: true,
    mode: 'tr', // 'tr': yalnızca Türkçe, 'dual': Türkçe + İngilizce
    pace: 'slow', // 'normal': Udemy'nin satırları, 'slow': birleştirilmiş uzun satırlar
    fontSize: 28, // piksel
    opacity: 78, // altyazı arka planı, yüzde
    engine: 'google', // 'google' ya da 'gemini'
    terms: [], // terim sözlüğü (terms.js)
  };
  const TICK = 500;
  const GEMINI_BATCH = { maxTexts: Infinity, maxChars: 6000 };
  const MAX_WAIT = 65_000; // dakikalık sınırın açılması beklenir, günlük sınırınki beklenmez
  const MAX_WAITS = 3;

  const settings = { ...DEFAULTS };
  const lookups = new Map(); // bu sayfada bakılan kelimeler
  const stores = new Map(); // bu sayfada açılan çeviri kayıtları

  const wordActions = {
    lookup(query) {
      const key = JSON.stringify(query);
      if (!lookups.has(key)) {
        const result = ask({ type: 'lookup', query });
        lookups.set(key, result);
        result.catch(() => lookups.delete(key));
      }
      return lookups.get(key);
    },
    isSaved: async (entry) => (await UTA.loadWords()).some((word) => word.id === UTA.wordId(entry)),
    save: ({ word, meaning, base, pos, sentence, sentenceTr, example }) =>
      UTA.addWord({ word, meaning, base, pos, sentence, sentenceTr, example: example?.sameSense ? example : null }),
    remove: (entry) => UTA.removeWord(UTA.wordId(entry)),
    // Kelimenin bu derste uyduğu terim kuralı; yoksa undefined.
    termAt: ({ context, index }) =>
      UTA.findTerms(context, session.rules).find(({ start, end }) => index >= start && index < end),
    setTerm: (en, tr) => UTA.saveTerm({ en, tr }),
    releaseTerm: (en) => UTA.releaseTerm(en),
  };

  let session = null; // açık ders; ders değişince yenisi kurulur
  let video = null;
  let frame = 0;

  async function ask(message) {
    const reply = await chrome.runtime.sendMessage(message);
    if (!reply?.ok) throw new Error(reply?.error ?? 'Eklenti yanıt vermedi. Sayfayı yenile.');
    return reply.result;
  }

  // Oynatıcı da bu dosyayı sayfadan indirdiği için önce aynı yol, olmazsa arka plan denenir.
  async function downloadVtt(url) {
    try {
      const response = await fetch(url, { credentials: 'omit' });
      if (response.ok) return await response.text();
    } catch {
      // aşağıdaki yol denenecek
    }
    return ask({ type: 'fetchVtt', url });
  }

  function startSession(lecture) {
    const own = {
      lectureId: lecture.lectureId,
      slug: lecture.slug,
      state: 'loading',
      message: '',
      notice: '', // Gemini kullanılamadıysa nedeni
      engine: '',
      rules: new Map(), // bu derste geçerli terim kuralları
      source: null, // Udemy'nin satırları
      version: 0, // hız, motor ya da terim değişince artar; öncekinin geciken sonuçları yok sayılır
      cues: [], // ekranda görünen satırlar: { start, end, en, tr }
      done: 0,
      total: 0,
      overlay: null,
    };
    session = own;
    load(own, lecture).catch((error) => {
      own.state = 'error';
      own.message = error.message;
    });
  }

  function stopSession() {
    session?.overlay?.destroy();
    session = null;
    watchVideo(null);
    document.documentElement.classList.remove('uta-active');
  }

  // Dersin İngilizce altyazısını alır.
  async function load(own, lecture) {
    const courseIds = UTA.findCourseIds(
      document.documentElement.outerHTML,
      performance.getEntriesByType('resource').map((entry) => entry.name),
    );
    const captions = await UTA.fetchCaptions(lecture, courseIds, (...args) => fetch(...args));
    const { status, caption } = UTA.chooseCaption(captions);
    if (status !== 'ok') {
      own.state = status;
      return;
    }
    const source = UTA.parseVtt(await downloadVtt(caption.url));
    if (!source.length) throw new Error('İngilizce altyazı dosyası boş ya da okunamadı.');
    if (session !== own) return;
    own.source = source;
    await present(own);
  }

  // Dersin bir motorla yapılmış çevirileri. Aynı kayıt sayfada tek nesne olarak durur;
  // ayar değişirken yolda olan bir yanıt, yenisinin kaydını ezmez.
  async function openStore(key, found) {
    if (!stores.has(key)) stores.set(key, await UTA.loadCache(key, found.length));
    const entry = stores.get(key);
    const wanted = found.map(UTA.termSignature);
    const isFresh = (i) => entry.tr[i] !== null && entry.sig[i] === wanted[i];
    return {
      found,
      isFresh,
      get: (i) => entry.tr[i],
      put(i, translation, current) {
        if (!current && entry.tr[i] !== null) return;
        entry.tr[i] = translation;
        entry.sig[i] = wanted[i];
      },
      save: () => UTA.saveCache(key, entry).catch(() => {}), // kayıt olmasa da altyazı gösterilir
    };
  }

  // Satırları seçili hıza göre kurar, eksik çevirileri tamamlar.
  async function present(own) {
    const version = ++own.version;
    const isCurrent = () => session === own && own.version === version;

    const cues = settings.pace === 'normal' ? own.source : UTA.mergeCues(own.source);
    const groups = UTA.groupCues(cues);
    const texts = groups.map((group) => group.text);
    const key = UTA.cacheKey(texts.join('\n'));
    const useGemini = settings.engine === 'gemini';
    // Hazır terimler Google'ın yanlışları içindir; Gemini'ye yalnızca kullanıcının kuralları gider.
    const googleRules = UTA.termRules(settings.terms, UTA.isSoftware(own.slug, texts));
    const geminiRules = UTA.termRules(settings.terms, false);
    own.rules = useGemini ? geminiRules : googleRules;

    const google = await openStore(key, texts.map((text) => UTA.findTerms(text, googleRules)));
    const gemini = useGemini
      ? await openStore(`${key}:gemini`, texts.map((text) => UTA.findTerms(text, geminiRules)))
      : null;
    if (!isCurrent()) return;

    // Gösterilecek çeviri: önce güncel kurallarla yapılanlar, yoksa eskisi.
    const choices = gemini ? [gemini, google] : [google];
    const refresh = (i) => {
      const best = choices.find((store) => store.isFresh(i)) ?? choices.find((store) => store.get(i) !== null);
      if (!best) return;
      const lines = own.cues.slice(groups[i].from, groups[i].to + 1);
      const parts = UTA.splitTranslation(best.get(i), lines.map((line) => line.en.length));
      lines.forEach((line, n) => {
        line.tr = parts[n];
      });
    };
    const countDone = () => {
      own.done = texts.filter((_, i) => choices[0].isFresh(i)).length;
    };

    own.cues = cues.map(({ start, end, text }) => ({ start, end, en: text, tr: null }));
    // Kelime kartı için: satırın geçtiği bütün metin ve satırın o metindeki yeri.
    for (const { from, to, text } of groups) {
      let offset = 0;
      for (const line of own.cues.slice(from, to + 1)) {
        line.context = text;
        line.offset = offset;
        offset += line.en.length + 1;
      }
    }
    texts.forEach((_, i) => refresh(i));
    own.total = texts.length;
    own.engine = settings.engine;
    own.notice = '';
    own.state = 'translating';
    countDone();
    if (!own.overlay) {
      own.overlay = UTA.createOverlay(wordActions);
      own.overlay.setStyle(settings);
    }
    tick();
    render();

    const now = video?.currentTime ?? 0;
    const startGroup = Math.max(0, groups.findIndex((group) => cues[group.to].end > now));

    const receive = async (store, batch, results) => {
      for (const [i, translation] of results) store.put(i, translation || texts[i], isCurrent());
      await store.save();
      if (!isCurrent()) return;
      batch.forEach(refresh);
      countDone();
      render();
    };

    // Eksik satırlar izlenen yerden başlayarak çevrilir.
    const runGoogle = async () => {
      const skip = texts.map((_, i) => choices.some((store) => store.isFresh(i)));
      for (const batch of UTA.makeBatches(texts, startGroup, skip)) {
        if (!isCurrent()) return;
        const terms = batch.map((i) => google.found[i]);
        const results = await ask({ type: 'translate', texts: batch.map((i) => texts[i]), terms });
        await receive(google, batch, batch.map((i, n) => [i, results[n].trim()]));
      }
    };

    const askGemini = async (batch) => {
      const terms = batch.flatMap((i) => gemini.found[i]);
      const glossary = Object.fromEntries(terms.map(({ en, tr }) => [en, tr || en]));
      for (let waits = 0; ; waits++) {
        const reply = await ask({ type: 'gemini', job: { course: own.slug, texts, ids: batch, glossary } });
        if (reply.lines) return reply.lines;
        if (reply.waitMs > MAX_WAIT || waits >= MAX_WAITS) throw new Error(reply.reason);
        await new Promise((resolve) => setTimeout(resolve, reply.waitMs + 200));
        if (!isCurrent()) return [];
      }
    };

    const runGemini = async () => {
      const skip = texts.map((_, i) => gemini.isFresh(i));
      for (const batch of UTA.makeBatches(texts, startGroup, skip, GEMINI_BATCH)) {
        if (!isCurrent()) return;
        await receive(gemini, batch, await askGemini(batch));
      }
    };

    const jobs = gemini ? [runGoogle(), runGemini()] : [runGoogle()];
    const failures = (await Promise.allSettled(jobs)).map((result) => result.reason?.message ?? '');
    if (!isCurrent()) return;
    const [googleFailure, geminiFailure = ''] = failures;
    const complete = texts.every((_, i) => choices.some((store) => store.isFresh(i)));
    if (complete) {
      own.state = 'ready';
      own.notice = geminiFailure;
    } else {
      own.state = 'error';
      own.message = [geminiFailure, googleFailure].filter(Boolean).join(' ') || 'Bazı satırlar çevrilemedi.';
    }
  }

  function render() {
    if (!session?.overlay || !video) return;
    session.overlay.setCue(session.cues[UTA.cueIndexAt(session.cues, video.currentTime)], settings.mode);
  }

  function loop() {
    render();
    frame = video && !video.paused ? requestAnimationFrame(loop) : 0;
  }

  function onVideoEvent() {
    if (!frame) loop();
  }

  const VIDEO_EVENTS = ['play', 'pause', 'seeking', 'seeked', 'timeupdate'];

  function watchVideo(next) {
    if (next === video) return;
    for (const type of VIDEO_EVENTS) video?.removeEventListener(type, onVideoEvent);
    cancelAnimationFrame(frame);
    frame = 0;
    video = next;
    for (const type of VIDEO_EVENTS) video?.addEventListener(type, onVideoEvent);
    if (video) onVideoEvent();
  }

  // Sayfadaki en büyük video ders videosudur; küçük önizlemeler atlanır.
  function findVideo() {
    let best = null;
    let bestArea = 0;
    for (const candidate of document.querySelectorAll('video')) {
      const area = candidate.clientWidth * candidate.clientHeight;
      if (area > bestArea) [best, bestArea] = [candidate, area];
    }
    return best;
  }

  // Udemy dersler arasında sayfayı yenilemeden geçtiği için adres ve video düzenli denetlenir.
  function tick() {
    if (!chrome.runtime?.id) {
      // Eklenti güncellendi ya da kaldırıldı; bu eski kopya geri çekilir.
      clearInterval(timer);
      stopSession();
      return;
    }
    const lecture = settings.enabled ? UTA.parseLectureUrl(location.href) : null;
    if (session && session.lectureId !== lecture?.lectureId) stopSession();
    if (lecture && !session) startSession(lecture);

    watchVideo(session ? findVideo() : null);
    const visible = Boolean(session?.overlay && video);
    if (visible) session.overlay.attach(video);
    document.documentElement.classList.toggle('uta-active', visible);
  }

  function getStatus() {
    if (!settings.enabled) return { state: 'off' };
    if (!session) return { state: 'idle' };
    const { state, message, notice, engine, done, total } = session;
    return { state, message, notice, engine, done, total };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'retry') {
      stopSession();
      tick();
    }
    if (message?.type === 'retry' || message?.type === 'getStatus') sendResponse(getStatus());
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const before = { ...settings };
    for (const name of Object.keys(DEFAULTS)) {
      if (changes[name]) settings[name] = changes[name].newValue ?? DEFAULTS[name];
    }
    const changed = (name) => settings[name] !== before[name];
    if (changed('fontSize') || changed('opacity')) session?.overlay?.setStyle(settings);
    if (changed('mode')) render();
    const newKeys = changes.keysChanged && (session?.notice || session?.state === 'error'); // yeni anahtar denensin
    if ((['pace', 'engine', 'terms'].some(changed) || newKeys) && session?.source) present(session);
    if (changed('enabled')) tick();
  });

  let timer = 0;
  chrome.storage.local.get(DEFAULTS).then((saved) => {
    Object.assign(settings, saved);
    timer = setInterval(tick, TICK);
    tick();
  });
})();
