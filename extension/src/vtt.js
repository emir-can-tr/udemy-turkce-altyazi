// WebVTT çözümleme ve zamana göre satır bulma.
(() => {
  const UTA = (globalThis.UTA ??= {});

  const ENTITIES = new Map(Object.entries({ amp: '&', lt: '<', gt: '>', nbsp: ' ', quot: '"', apos: "'", lrm: '', rlm: '' }));

  // Geçersiz karakter kodları atlanır.
  const fromCode = (code) => (code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '');

  UTA.decodeEntities = (text) =>
    text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (whole, hex, decimal, name) =>
      name ? (ENTITIES.get(name) ?? whole) : fromCode(hex ? parseInt(hex, 16) : Number(decimal)),
    );

  const toSeconds = (stamp) =>
    stamp.replace(',', '.').split(':').reduce((total, part) => total * 60 + Number(part), 0);

  function cleanText(lines) {
    return UTA.decodeEntities(lines.join(' ').replace(/<[^>]*>/g, ''))
      .replace(/\s+/g, ' ')
      .trim();
  }

  UTA.parseVtt = (source) => {
    const timing = /^\s*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{3})\s+-->\s+((?:\d+:)?\d{1,2}:\d{2}[.,]\d{3})/;
    const cues = [];
    for (const block of source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
      const lines = block.split('\n');
      const at = lines.findIndex((line) => timing.test(line));
      if (at === -1) continue;
      const [, start, end] = lines[at].match(timing);
      const text = cleanText(lines.slice(at + 1));
      if (text) cues.push({ start: toSeconds(start), end: toSeconds(end), text });
    }
    return cues.sort((a, b) => a.start - b.start);
  };

  // t anında ekranda olması gereken satır; yoksa -1.
  UTA.cueIndexAt = (cues, t) => {
    let low = 0;
    let high = cues.length - 1;
    let found = -1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (cues[mid].start <= t) {
        found = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    return found !== -1 && t < cues[found].end ? found : -1;
  };
})();
