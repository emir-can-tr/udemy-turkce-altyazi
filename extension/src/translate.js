// İngilizce → Türkçe çeviri. Başka bir hizmete geçmek için yalnızca bu dosya değişir.
(() => {
  const UTA = (globalThis.UTA ??= {});

  const BASE = 'https://translate.googleapis.com/translate_a/';
  const MAX_TEXTS = 40;
  const MAX_CHARS = 4000;
  const RETRY_DELAYS = [1000, 3000, 8000];
  const TIMEOUT = 20000;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // Google "Okay." sözünü "Tamam aşkım." diye çeviriyor; "Ok." doğru çevriliyor.
  const prepare = (text) => text.replace(/\bokay(?=[.!?])/gi, 'Ok');

  // Çevrilecek metinlerin sıra numaralarını, startIndex'ten başlayıp başa dönerek paketler.
  UTA.makeBatches = (texts, startIndex, done = [], { maxTexts = MAX_TEXTS, maxChars = MAX_CHARS } = {}) => {
    const batches = [];
    let batch = [];
    let chars = 0;
    for (let n = 0; n < texts.length; n++) {
      const i = (startIndex + n) % texts.length;
      if (done[i]) continue;
      if (batch.length && (batch.length >= maxTexts || chars + texts[i].length > maxChars)) {
        batches.push(batch);
        batch = [];
        chars = 0;
      }
      batch.push(i);
      chars += texts[i].length;
    }
    if (batch.length) batches.push(batch);
    return batches;
  };

  // Çeviri hizmetine istek; geçici hatalarda bekleyip yeniden dener. body yoksa GET.
  UTA.requestGoogle = async (path, { body, delays = RETRY_DELAYS, fetchImpl = fetch, sleep = wait } = {}) => {
    for (let attempt = 0; ; attempt++) {
      let failure;
      try {
        const response = await fetchImpl(BASE + path, {
          method: body ? 'POST' : 'GET',
          credentials: 'omit',
          redirect: 'manual', // Google sınırladığında robot denetimi sayfasına yönlendirir
          ...(body && { headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body }),
          signal: AbortSignal.timeout(TIMEOUT),
        });
        if (response.ok) return await response.json();
        failure =
          response.status === 429 || response.type === 'opaqueredirect'
            ? { message: 'Google çeviriyi geçici olarak sınırladı. Biraz sonra yeniden dene.', retry: true }
            : { message: `Çeviri hizmeti hata verdi (${response.status}).`, retry: response.status >= 500 };
      } catch {
        failure = { message: 'Çeviri hizmetine ulaşılamadı. İnternet bağlantını kontrol et.', retry: true };
      }
      if (!failure.retry || attempt >= delays.length) throw new Error(failure.message);
      await sleep(delays[attempt]);
    }
  };

  UTA.escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  UTA.plainText = (html) => UTA.decodeEntities(html.replace(/<[^>]*>/g, '')).replace(/\s+([.,!?;:])/g, '$1').trim();

  // Terimler (terms.js) Google'ın dokunmayacağı şekilde işaretlenir.
  const protect = (text, found) => {
    let html = '';
    let end = 0;
    for (const term of found) {
      html += UTA.escapeHtml(prepare(text.slice(end, term.start)));
      html += `<span translate="no" class="notranslate">${UTA.escapeHtml(term.text)}</span>`;
      end = term.end;
    }
    return html + UTA.escapeHtml(prepare(text.slice(end)));
  };

  // Metinleri aynı sırayla çevirir. format 'html' ise işaretler (<b>) çeviride korunur.
  // terms: her metin için korunacak terimler.
  UTA.translateTexts = async (texts, { format = 'text', terms, ...options } = {}) => {
    if (terms?.some((found) => found.length)) {
      const marked = texts.map((text, i) => protect(text, terms[i]));
      return (await UTA.translateTexts(marked, { ...options, format: 'html' })).map(UTA.plainText);
    }
    const body = new URLSearchParams(texts.map((text) => ['q', prepare(text)])).toString();
    const result = await UTA.requestGoogle(`t?client=gtx&sl=en&tl=tr&format=${format}`, { ...options, body });
    const valid =
      Array.isArray(result) && result.length === texts.length && result.every((item) => typeof item === 'string');
    if (!valid) throw new Error('Çeviri hizmeti beklenmeyen bir yanıt verdi.');
    return result;
  };
})();
