// Video üstündeki altyazı kutusu.
(() => {
  const UTA = (globalThis.UTA ??= {});

  const ORIGINAL_RATIO = 0.74; // İngilizce satırın Türkçeye göre boyutu

  // Satırın ekranda nasıl görüneceği. Çeviri yoksa İngilizce ana satıra geçer, iki kez yazılmaz.
  UTA.pickLines = (cue, mode) => {
    if (!cue) return { main: '', lang: 'tr', original: '' };
    if (!cue.tr) return { main: cue.en, lang: 'en', original: '' };
    return { main: cue.tr, lang: 'tr', original: mode === 'dual' && cue.tr !== cue.en ? cue.en : '' };
  };

  // actions: kelime kartının işlemleri (hover.js)
  UTA.createOverlay = (actions) => {
    const box = document.createElement('div');
    box.className = 'uta-overlay';
    const block = document.createElement('div');
    block.className = 'uta-block';
    block.hidden = true;
    const originalLine = document.createElement('div');
    originalLine.className = 'uta-original';
    originalLine.lang = 'en';
    const mainLine = document.createElement('div');
    mainLine.className = 'uta-line';
    block.append(originalLine, mainLine);
    box.append(block);

    let video = null;
    let cue = null;
    let fontSize = 28;
    let windowedHeight = 0; // videonun tam ekran dışındaki yüksekliği

    const hover = UTA.createWordHover({ box, line: originalLine, getVideo: () => video, getCue: () => cue, actions });

    // Udemy'nin yerleşimine dokunmamak için kutu, videonun ölçülen yerine konur.
    const place = () => {
      if (!video || !box.isConnected) return;
      const rect = video.getBoundingClientRect();
      const origin = (box.offsetParent ?? document.body).getBoundingClientRect();
      const raise = Math.max(56, rect.height * 0.11); // oynatma çubuğunun üstünde kalır
      box.style.left = `${rect.left - origin.left}px`;
      box.style.width = `${rect.width}px`;
      box.style.bottom = `${origin.bottom - rect.bottom + raise}px`;

      // Seçilen boyut normal görünüm içindir; tam ekranda yazı videoyla birlikte büyür.
      if (!document.fullscreenElement) windowedHeight = rect.height;
      const scale = document.fullscreenElement && windowedHeight ? Math.max(1, rect.height / windowedHeight) : 1;
      mainLine.style.fontSize = `${fontSize * scale}px`;
      originalLine.style.fontSize = `${fontSize * scale * ORIGINAL_RATIO}px`;
      hover.place();
    };
    const observer = new ResizeObserver(place);
    document.addEventListener('fullscreenchange', place);

    return {
      attach(target) {
        if (target !== video) {
          observer.disconnect();
          video = target;
          observer.observe(video);
        }
        if (box.parentElement !== video.parentElement) video.parentElement.append(box);
        place();
      },
      setCue(next, mode) {
        cue = next;
        const { main, lang, original } = UTA.pickLines(cue, mode);
        if (mainLine.textContent !== main) mainLine.textContent = main;
        if (mainLine.lang !== lang) mainLine.lang = lang;
        if (originalLine.textContent !== original) {
          hover.close();
          UTA.renderWords(originalLine, original);
        }
        block.hidden = !main;
      },
      setStyle(style) {
        fontSize = style.fontSize;
        block.style.backgroundColor = `rgb(0 0 0 / ${style.opacity}%)`;
        place();
      },
      destroy() {
        hover.destroy();
        observer.disconnect();
        document.removeEventListener('fullscreenchange', place);
        box.remove();
      },
    };
  };
})();
