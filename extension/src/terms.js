// Terim sözlüğü: çeviride İngilizce kalacak ya da hep aynı karşılıkla yazılacak sözler.
// Kural { en, tr }: tr '' ise İngilizce kalır, null ise (hazır terim için) normal çevrilir.
(() => {
  const UTA = (globalThis.UTA ??= {});

  const KEY = 'terms';

  // Google'ın yazılım derslerinde yanlış ya da alışılmadık çevirdiği terimler.
  const BUILTIN = [
    'props', 'closure', 'callback', 'middleware', 'framework', 'boilerplate', 'payload', 'endpoint',
    'pull request', 'merge request', 'string', 'token', 'heap', 'pod', 'pandas',
  ];
  // Fiil de olabilenler; yalnızca önlerinde bir belirteç varken ("the commit") isim sayılır.
  const BUILTIN_NOUNS = ['hook', 'branch', 'commit', 'promise', 'thread', 'build', 'pipeline'];
  const BEFORE_NOUN = new Set(
    ('a an the this these those our your my its his her their another each every any some no one two three many ' +
      'first last latest next previous new old custom main master single separate git feature remote local worker').split(' '),
  );

  const SOFTWARE = new Set(
    ('javascript typescript python java golang rust kotlin php ruby laravel react angular vue svelte redux node nodejs ' +
      'npm webpack django flask spring flutter android ios api rest graphql html css json sql mysql postgresql mongodb ' +
      'database github git docker kubernetes devops aws azure linux terminal backend frontend browser server component ' +
      'compiler localhost repository algorithm programming developer coding code debug hacking webdev').split(' '),
  );

  // "React's" → "React"; baştaki ve sondaki noktalama atılır, "C#" ve "Node.js" bozulmaz.
  const tokensOf = (text) =>
    [...text.matchAll(/\S+/g)].flatMap((match) => {
      const [, lead, word] = match[0].match(/^(["“‘'([{]*)(.*?)(?:['’]s)?["”’')\]},.;:!?…]*$/s);
      const start = match.index + lead.length;
      return word ? [{ start, end: start + word.length, word }] : [];
    });

  const singular = (word) => {
    const lower = word.toLowerCase();
    if (/(ch|sh|x|ss)es$/.test(lower)) return lower.slice(0, -2);
    if (/[^aeiou]ies$/.test(lower)) return `${lower.slice(0, -3)}y`;
    return lower.length > 3 && /[^s]s$/.test(lower) && !/(us|is)$/.test(lower) ? lower.slice(0, -1) : lower;
  };
  const isPlural = (word) => singular(word) !== word.toLowerCase();

  const pluralize = (turkish) => {
    if (/l[ae]r$/i.test(turkish)) return turkish;
    const vowel = turkish.toLocaleLowerCase('tr').match(/[aeıioöuü](?=[^aeıioöuü]*$)/)?.[0];
    return turkish + ('aıou'.includes(vowel ?? 'e') ? 'lar' : 'ler');
  };

  UTA.termId = (en) => tokensOf(en).map(({ word }) => singular(word)).join(' ');

  const builtins = new Map([
    ...BUILTIN.map((en) => [UTA.termId(en), { en, tr: '', builtin: true }]),
    ...BUILTIN_NOUNS.map((en) => [UTA.termId(en), { en, tr: '', builtin: true, noun: true }]),
  ]);
  UTA.builtinTerms = [...builtins.values()].map(({ en }) => en).sort();

  // Geçerli kurallar: kullanıcınınkiler, yazılım dersindeyse altında hazır terimler.
  UTA.termRules = (terms, software) =>
    new Map([...(software ? builtins : []), ...terms.map(({ en, tr }) => [UTA.termId(en), { en, tr }])]);

  // Metinde geçen terimler; text, çeviride görünecek hâlidir.
  UTA.findTerms = (text, rules) => {
    if (!rules.size) return [];
    const longest = Math.max(...[...rules.keys()].map((id) => id.split(' ').length));
    const tokens = tokensOf(text);
    const found = [];
    for (let i = 0; i < tokens.length; i++) {
      for (let size = Math.min(longest, tokens.length - i); size > 0; size--) {
        const part = tokens.slice(i, i + size);
        const { start } = part[0];
        const { end, word } = part.at(-1);
        const rule = rules.get(part.map((token) => singular(token.word)).join(' '));
        if (!rule) continue;
        // Araya noktalama girmişse aynı söz değildir.
        if (part.some((token, n) => n && /\S/.test(text.slice(part[n - 1].end, token.start)))) continue;
        if (rule.noun && !BEFORE_NOUN.has(tokens[i - 1]?.word.toLowerCase())) continue;
        if (rule.tr !== null) {
          const plural = rule.tr && isPlural(word) && !isPlural(tokensOf(rule.en).at(-1).word);
          found.push({ start, end, en: rule.en, tr: rule.tr, text: plural ? pluralize(rule.tr) : rule.tr || text.slice(start, end) });
        }
        i += size - 1;
        break;
      }
    }
    return found;
  };

  // Bir satırın hangi kurallarla çevrildiği; kural değişince satır yeniden çevrilir.
  UTA.termSignature = (found) => found.map(({ en, tr }) => `${UTA.termId(en)}>${tr}`).join('|');

  UTA.isSoftware = (slug, texts) => {
    const seen = new Set();
    for (const { word } of tokensOf([slug.replace(/-/g, ' '), ...texts].join(' '))) {
      const plain = singular(word);
      if (SOFTWARE.has(plain) || SOFTWARE.has(word.toLowerCase())) seen.add(plain);
      if (seen.size >= 2) return true;
    }
    return false;
  };

  UTA.loadTerms = async () => (await chrome.storage.local.get(KEY))[KEY] ?? [];

  let queue = Promise.resolve();
  const update = (change) => {
    const result = queue.then(async () => chrome.storage.local.set({ [KEY]: change(await UTA.loadTerms()) }));
    queue = result.catch(() => {});
    return result;
  };
  const without = (terms, en) => terms.filter((term) => UTA.termId(term.en) !== UTA.termId(en));

  UTA.saveTerm = ({ en, tr }) => update((terms) => [{ en, tr }, ...without(terms, en)]);
  UTA.removeTerm = (en) => update((terms) => without(terms, en));
  // Terimi normal çeviriye bırakır.
  UTA.releaseTerm = (en) =>
    update((terms) => [...(builtins.has(UTA.termId(en)) ? [{ en, tr: null }] : []), ...without(terms, en)]);
})();
