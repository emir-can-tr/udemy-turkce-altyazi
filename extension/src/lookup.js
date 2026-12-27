// Bir İngilizce kelimenin cümledeki anlamı ve o anlamda örnek kullanımı.
// Cümle, kelime <b> ile işaretlenip çevrilir; Google işareti çeviride karşılığına taşır.
(() => {
  const UTA = (globalThis.UTA ??= {});

  const MAX_EXAMPLES = 16;
  const MAX_OTHERS = 4;
  const RETRY = [700];
  // Tek başına karşılığı olmayan kelimelerde işaret komşu kelimeye kayar, sözlük de yanıltır
  // (will → irade). Bunların görevi buradan açıklanır.
  const TO_BE = '-dir / -dır (“olmak” fiilinin şimdiki hâli)';
  const TO_BE_PAST = '-di / idi (“olmak” fiilinin geçmiş hâli)';
  const HELPER = 'soru, olumsuzluk ya da vurgu için yardımcı fiil; tek başına “yapmak”';
  const GRAMMAR = new Map(
    Object.entries({
      the: 'belirli bir şeyi gösterir; Türkçede ayrı bir karşılığı yoktur',
      a: 'bir',
      an: 'bir',
      to: '-mek / -mak (fiilden önce); -e / -a (yön bildirirken)',
      of: '-in / -ın (aitlik)',
      is: TO_BE,
      are: TO_BE,
      am: TO_BE,
      was: TO_BE_PAST,
      were: TO_BE_PAST,
      be: 'olmak',
      been: 'olmak (be fiilinin üçüncü hâli)',
      being: 'olmak, oluş',
      do: HELPER,
      does: HELPER,
      did: `${HELPER} (geçmiş zaman)`,
      will: '-ecek / -acak (gelecek zaman)',
      would: '-erdi / -ardı; nazik istek ya da varsayım',
    }),
  );
  const NEGATIVE = 'olumsuzluk bildirir: -me / -ma, değil';
  const explainGrammar = (term) => GRAMMAR.get(term.toLowerCase()) ?? (/n['’]t$/i.test(term) ? NEGATIVE : '');
  const CONTRACTION = /^(it|that|what|let|he|she|there|here|who|where|how)['’]s$/i;

  const mark = (text, at, length) =>
    `${UTA.escapeHtml(text.slice(0, at))}<b>${UTA.escapeHtml(text.slice(at, at + length))}</b>${UTA.escapeHtml(text.slice(at + length))}`;
  const plain = (html) => UTA.plainText(html);
  const marked = (html) =>
    [...html.matchAll(/<b>(.*?)<\/b>/gs)]
      .map((match) => plain(match[1]).replace(/^[\s.,!?;:"“”]+|[\s.,!?;:"“”]+$/g, ''))
      .filter(Boolean)
      .join(' … ');

  // index'teki kelimenin geçtiği cümle ve kelimenin o cümledeki yeri.
  UTA.sentenceAt = (text, index) => {
    let start = 0;
    let end = text.length;
    for (const match of text.matchAll(/[.?!…]["'”’)]*\s+/g)) {
      const next = match.index + match[0].length;
      if (next <= index) start = next;
      else {
        end = next;
        break;
      }
    }
    return { sentence: text.slice(start, end).trim(), at: index - start };
  };

  // İki Türkçe kelime aynı kökü paylaşıyorsa ortak baş kısmın uzunluğu, değilse 0.
  UTA.sameRoot = (first, second) => {
    const [a, b] = [first, second].map((word) => word.toLocaleLowerCase('tr').replace(/(?<=..)m[ae]k$/, ''));
    const shortest = Math.min(a.length, b.length);
    let shared = 0;
    while (shared < shortest && a[shared] === b[shared]) shared++;
    const whole = shared === shortest && shared >= 2;
    return whole || (shared >= 3 && shared >= shortest / 2) ? shared : 0;
  };

  const bestBy = (items, score) => {
    let best = null;
    let bestScore = 0;
    for (const item of items) {
      const value = score(item);
      if (value > bestScore) [best, bestScore] = [item, value];
    }
    return best;
  };

  // Sözlükteki örnek cümleler, kelime işaretlenmiş hâlde.
  function collectExamples(dictionary, forms) {
    const pattern = new RegExp(
      `\\b(?:${forms.map((form) => form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?:s|es|d|ed|ing)?\\b`,
      'i',
    );
    const texts = [
      ...(dictionary.definitions ?? []).flatMap((group) => group.entry.map((entry) => entry.example)),
      ...(dictionary.examples?.example ?? []).map((example) => example.text),
    ];
    const found = new Map();
    for (const text of texts) {
      if (!text) continue;
      const clean = plain(text);
      const match = clean.match(pattern);
      if (match && !found.has(clean)) found.set(clean, mark(clean, match.index, match[0].length));
    }
    return [...found].slice(0, MAX_EXAMPLES).map(([en, html]) => ({ en, html }));
  }

  UTA.lookupWord = async ({ word, context, index }, options = {}) => {
    const request = { delays: RETRY, ...options };
    const { sentence, at } = UTA.sentenceAt(context, index);
    const stem = CONTRACTION.test(word) ? word : word.replace(/['’]s$/, '');
    const term = /^[A-Z][^A-Z]*$/.test(stem) ? stem.toLowerCase() : stem;

    const grammar = explainGrammar(term);
    const [[sentenceHtml], dictionary] = await Promise.all([
      UTA.translateTexts([mark(sentence, at, word.length)], { ...request, format: 'html' }),
      grammar
        ? null
        : UTA.requestGoogle(
            `single?client=gtx&sl=en&tl=tr&hl=tr&dt=t&dt=bd&dt=ex&dt=md&dj=1&q=${encodeURIComponent(term)}`,
            request,
          ),
    ]);

    const sentenceTr = plain(sentenceHtml);
    if (grammar) {
      const example = { en: sentence, tr: sentenceTr, sameSense: true };
      return { word, meaning: grammar, inContext: false, base: '', pos: '', others: [], sentence, sentenceTr, example };
    }

    const senses = (dictionary.dict ?? []).flatMap(({ pos, terms, entry }) =>
      terms.map((text, i) => ({ pos, text, score: entry?.[i]?.score ?? 0 })),
    );
    let meaning = marked(sentenceHtml);
    const inContext = Boolean(meaning);
    if (!inContext) meaning = senses[0]?.text ?? dictionary.sentences?.[0]?.trans ?? '';
    if (!meaning) throw new Error('Bu kelimenin anlamı bulunamadı.');
    // Türkçesi cümle başına denk geldiği için büyük harfle başlıyorsa küçültülür.
    if (/^[a-z]/.test(word) && meaning !== word) meaning = meaning[0].toLocaleLowerCase('tr') + meaning.slice(1);

    // Önce kök benzerliği; eşitse kelimenin asıl türü, sonra yaygınlık (score 0-1 arasıdır).
    const mainPos = dictionary.definitions?.[0]?.pos;
    const closeness = (sense) => {
      const shared = UTA.sameRoot(meaning, sense.text);
      return shared && shared + (sense.pos === mainPos ? 0.5 : 0) + Math.min(sense.score, 1) * 0.4;
    };
    const base = inContext ? bestBy(senses, closeness) : null;
    const pos = base?.pos ?? (inContext ? '' : (senses[0]?.pos ?? ''));
    const others = senses
      .filter((sense) => (!pos || sense.pos === pos) && sense.text !== base?.text && sense.text !== meaning)
      .slice(0, MAX_OTHERS)
      .map((sense) => sense.text);

    let example = null;
    const candidates = collectExamples(dictionary, [term, dictionary.dict?.[0]?.base_form].filter(Boolean));
    if (candidates.length) {
      const translated = await UTA.translateTexts(
        candidates.map((candidate) => candidate.html),
        { ...request, format: 'html' },
      ).catch(() => null); // örnek gelmese de anlam gösterilir
      if (translated) {
        const pairs = candidates.map(({ en }, i) => ({ en, tr: plain(translated[i]), target: marked(translated[i]) }));
        const match = bestBy(pairs, (pair) =>
          Math.max(UTA.sameRoot(meaning, pair.target), base ? UTA.sameRoot(base.text, pair.target) : 0),
        );
        const { en, tr } = match ?? pairs[0];
        example = { en, tr, sameSense: Boolean(match) || !inContext };
      }
    }

    return { word, meaning, inContext, base: base?.text ?? '', pos, others, sentence, sentenceTr, example };
  };
})();
