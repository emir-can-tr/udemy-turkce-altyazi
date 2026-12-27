// Kelime listesi. Aynı kelime aynı anlamla bir kez tutulur, en yeni üsttedir.
(() => {
  const UTA = (globalThis.UTA ??= {});

  const KEY = 'words';
  let queue = Promise.resolve();

  UTA.wordId = ({ word, base, meaning }) => `${word.toLowerCase()}|${(base || meaning).toLocaleLowerCase('tr')}`;

  UTA.loadWords = async () => (await chrome.storage.local.get(KEY))[KEY] ?? [];

  // Değişiklikler sıraya girer; art arda eklenen kelimeler birbirini ezmez.
  const update = (change) => {
    const result = queue.then(async () => {
      const words = await UTA.loadWords();
      const next = change(words);
      if (next !== words) await chrome.storage.local.set({ [KEY]: next });
    });
    queue = result.catch(() => {});
    return result;
  };

  UTA.addWord = (entry, now = Date.now()) =>
    update((words) => {
      const id = UTA.wordId(entry);
      return words.some((word) => word.id === id) ? words : [{ ...entry, id, addedAt: now }, ...words];
    });

  UTA.removeWord = (id) => update((words) => words.filter((word) => word.id !== id));
})();
