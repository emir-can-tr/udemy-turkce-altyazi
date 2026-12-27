// Çevrilen dersleri tarayıcıda saklama.
(() => {
  const UTA = (globalThis.UTA ??= {});

  const INDEX = 'cacheIndex'; // { anahtar: son kullanım zamanı }
  const MAX_LECTURES = 300;

  UTA.cacheKey = (text) => {
    let a = 0xdeadbeef;
    let b = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      a = Math.imul(a ^ code, 2654435761);
      b = Math.imul(b ^ code, 1597334677);
    }
    return `tr:${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${text.length.toString(36)}`;
  };

  // { tr: çeviriler (yoksa null), sig: her satırın çevrildiği terim kuralları }
  UTA.loadCache = async (key, length) => {
    let saved = (await chrome.storage.local.get(key))[key];
    if (Array.isArray(saved)) saved = { tr: saved, sig: saved.map(() => '') }; // 1.2.0 ve öncesi
    return saved?.tr.length === length ? saved : { tr: Array(length).fill(null), sig: Array(length).fill('') };
  };

  UTA.saveCache = async (key, entry, now = Date.now()) => {
    const index = (await chrome.storage.local.get(INDEX))[INDEX] ?? {};
    index[key] = now;
    const excess = Object.keys(index)
      .sort((a, b) => index[b] - index[a])
      .slice(MAX_LECTURES);
    for (const old of excess) delete index[old];
    if (excess.length) await chrome.storage.local.remove(excess);
    await chrome.storage.local.set({ [key]: entry, [INDEX]: index });
  };
})();
