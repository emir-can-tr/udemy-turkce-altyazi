// Udemy cümleleri satırlara böler. Türkçede sözcük sırası farklı olduğundan satırlar
// önce cümlelere birleştirilip çevrilir, sonra çeviri satırlara geri dağıtılır.
(() => {
  const UTA = (globalThis.UTA ??= {});

  const MAX_CUES = 6;
  const MAX_CHARS = 300;
  const MAX_SILENCE = 2; // saniye
  const SENTENCE_END = /[.?!…]["'”’)\]]*$/;

  const BLOCK_CHARS = 90; // ekranda yaklaşık iki satır
  const BLOCK_SECONDS = 8;
  const BLOCK_GAP = 1;
  const ENOUGH_SECONDS = 5; // bu kadar sürmüş bir blok cümle sonunda kapanabilir
  const HOLD_SECONDS = 1.5;

  // Udemy'nin kısa kısa satırlarını, okumaya yetecek kadar ekranda kalan bloklara birleştirir.
  // Ardından sessizlik gelen blok biraz daha uzun tutulur.
  UTA.mergeCues = (cues) => {
    const blocks = [];
    for (const cue of cues) {
      const last = blocks.at(-1);
      const fits =
        last &&
        cue.start - last.end <= BLOCK_GAP &&
        cue.end - last.start <= BLOCK_SECONDS &&
        last.text.length + 1 + cue.text.length <= BLOCK_CHARS &&
        !(SENTENCE_END.test(last.text) && last.end - last.start >= ENOUGH_SECONDS);
      if (fits) {
        last.end = Math.max(last.end, cue.end);
        last.text += ` ${cue.text}`;
      } else {
        blocks.push({ ...cue });
      }
    }
    blocks.forEach((block, i) => {
      const held = Math.max(block.end, Math.min(block.end + HOLD_SECONDS, block.start + BLOCK_SECONDS));
      block.end = Math.min(held, blocks[i + 1]?.start ?? Infinity);
    });
    return blocks;
  };

  UTA.groupCues = (cues) => {
    const groups = [];
    let current = null;
    cues.forEach((cue, i) => {
      const fits =
        current &&
        i - current.from < MAX_CUES &&
        current.text.length + 1 + cue.text.length <= MAX_CHARS &&
        cue.start - cues[i - 1].end <= MAX_SILENCE;
      if (fits) {
        current.to = i;
        current.text += ` ${cue.text}`;
      } else {
        current = { from: i, to: i, text: cue.text };
        groups.push(current);
      }
      if (SENTENCE_END.test(cue.text)) current = null;
    });
    return groups;
  };

  // Çeviriyi, özgün satırların uzunluk oranına göre weights.length parçaya böler.
  // Yakında noktalama varsa bölme noktası oraya kayar; bunun için payının yarısından
  // kısa bir parça bırakılmaz.
  UTA.splitTranslation = (translation, weights) => {
    const words = translation.trim().split(/\s+/);
    const count = weights.length;
    if (count === 1) return [words.join(' ')];
    if (words.length < count) return weights.map(() => words.join(' '));

    const ends = []; // ends[i]: i. kelimenin bittiği karakter konumu
    let length = 0;
    for (const word of words) ends.push((length += word.length + 1));

    const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
    const slack = (length / count) * 0.3;
    const share = (k) => (length * weights[k]) / totalWeight;
    const parts = [];
    let first = 0;
    let weight = 0;
    for (let k = 1; k < count; k++) {
      weight += weights[k - 1];
      const target = (length * weight) / totalWeight;
      let best = first;
      let bestCost = Infinity;
      for (let last = first; last < words.length - (count - k); last++) {
        const before = ends[last] - (first ? ends[first - 1] : 0);
        const after = target + share(k) - ends[last];
        const balanced = before >= share(k - 1) / 2 && after >= share(k) / 2;
        const pause = SENTENCE_END.test(words[last]) ? slack : /[,;:]$/.test(words[last]) ? slack / 2 : 0;
        const bonus = balanced ? pause : 0;
        const cost = Math.abs(ends[last] - target) - bonus;
        if (cost < bestCost) {
          bestCost = cost;
          best = last;
        }
      }
      parts.push(words.slice(first, best + 1).join(' '));
      first = best + 1;
    }
    parts.push(words.slice(first).join(' '));
    return parts;
  };
})();
