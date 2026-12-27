// Gemini ile çeviri: kursun konusunu, dersin tamamını ve kullanıcının terimlerini birlikte görür.
(() => {
  const UTA = (globalThis.UTA ??= {});

  const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
  const MODEL = 'gemini-flash-lite-latest'; // Google bu adı her zaman güncel modele yönlendirir
  const TIMEOUT = 25000; // Chrome, 30 saniyeyi aşan yanıtta arka plan betiğini kapatır
  const RETRY_DELAY = 1500;
  const MINUTE = 60_000;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const PROMPT = `You translate the English subtitles of an online course into Turkish.
Read everything first; use the course name and the surrounding lines to pick the right meaning.
- Write natural, fluent spoken Turkish, as a Turkish instructor would say it. Translate meaning, not words; idioms become Turkish idioms.
- Keep technical terms that Turkish professionals in this field say in English (in software: props, state, hook, commit, branch...). Add Turkish suffixes with an apostrophe: props'u, branch'e. If an established Turkish term is what professionals actually say, use it.
- Never translate names of people, products, companies, libraries, or code identifiers.
- The subtitles come from speech recognition. If a word is clearly misheard, translate what was meant (use state -> useState, jason -> JSON).
- Follow the glossary exactly when it lists a term; a term mapped to itself stays in English.
- "transcript", when present, is the whole lecture and is only there for context.
- Return one translation for every id in "lines", in order. Never merge, split, skip or add lines. No notes.`;

  const FORMAT = {
    type: 'json_schema',
    json_schema: {
      name: 'subtitles',
      schema: {
        type: 'array',
        items: {
          type: 'object',
          properties: { i: { type: 'integer' }, tr: { type: 'string' } },
          required: ['i', 'tr'],
        },
      },
    },
  };

  // rest: bu anahtarın ne kadar süre denenmeyeceği.
  const problem = (message, rest) => Object.assign(new Error(message), { rest });

  const readDelay = (response, detail) => {
    const header = Number(response.headers?.get('retry-after'));
    const seconds = header > 0 ? header : detail.match(/(?:retry in |retryDelay"?\s*:\s*")([\d.]+)s/i)?.[1];
    return seconds ? Number(seconds) * 1000 : MINUTE;
  };

  const explain = async (response) => {
    const { status } = response;
    const detail = await response.text().catch(() => '');
    if (status === 429) {
      return problem('Gemini kullanım sınırı doldu.', /per ?day/i.test(detail) ? 60 * MINUTE : readDelay(response, detail));
    }
    if (status === 401 || status === 403 || /api key/i.test(detail)) {
      return problem('Gemini API anahtarı geçersiz.', 60 * MINUTE);
    }
    return problem(`Gemini hata verdi (${status}).`, 5 * MINUTE);
  };

  // texts: dersin bütün metinleri, ids: çevrilecek olanların sıra numaraları.
  // [[sıra, çeviri], …] döndürür; modelin atladığı satırlar listede olmaz.
  UTA.translateWithGemini = async ({ course, texts, ids, glossary }, { key, fetchImpl = fetch, sleep = wait }) => {
    const input = {
      course: course.replace(/-/g, ' '),
      glossary,
      ...(ids.length < texts.length && { transcript: texts.join(' ') }),
      lines: ids.map((i) => ({ i, en: texts[i] })),
    };
    const body = JSON.stringify({
      model: MODEL,
      reasoning_effort: 'low',
      messages: [
        { role: 'system', content: PROMPT },
        { role: 'user', content: JSON.stringify(input) },
      ],
      response_format: FORMAT,
    });

    let response;
    for (let attempt = 0; ; attempt++) {
      let failure;
      try {
        response = await fetchImpl(ENDPOINT, {
          method: 'POST',
          credentials: 'omit',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body,
          signal: AbortSignal.timeout(TIMEOUT),
        });
        if (response.ok) break;
        failure = await explain(response);
        if (response.status < 500) throw failure;
      } catch (error) {
        if (error.rest) throw error;
        if (error.name === 'TimeoutError') throw problem('Gemini zamanında yanıt vermedi.', 5 * MINUTE);
        failure = problem('Gemini’ye ulaşılamadı.', 5 * MINUTE);
      }
      if (attempt) throw failure;
      await sleep(RETRY_DELAY);
    }

    const wanted = new Set(ids);
    let lines = [];
    try {
      lines = JSON.parse((await response.json()).choices[0].message.content)
        .filter(({ i, tr }) => wanted.has(i) && typeof tr === 'string' && tr.trim())
        .map(({ i, tr }) => [i, tr.trim()]);
    } catch {
      // aşağıda boş yanıtla birlikte ele alınır
    }
    if (!lines.length) throw problem('Gemini beklenmeyen bir yanıt verdi.', 5 * MINUTE);
    return lines;
  };
})();
