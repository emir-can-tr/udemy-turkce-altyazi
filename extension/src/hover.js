// İngilizce kelimenin üstüne gelince videoyu durdurup anlam kartını açar.
(() => {
  const UTA = (globalThis.UTA ??= {});

  const OPEN_DELAY = 150; // altyazının üstünden geçerken video durmasın
  const CLOSE_DELAY = 300; // kelimeden karta geçecek kadar süre
  const MARGIN = 8;
  const KEYS = ['keydown', 'keypress', 'keyup'];
  const CLICKS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick'];

  const make = (tag, className, text = '') => {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
  };

  // Satırı, her kelimesi ayrı bir öğe olacak şekilde yazar.
  UTA.renderWords = (line, text) => {
    const parts = [];
    let end = 0;
    for (const match of text.matchAll(/[\p{L}][\p{L}\d]*(?:['’-][\p{L}\d]+)*/gu)) {
      parts.push(text.slice(end, match.index));
      const word = make('span', 'uta-word', match[0]);
      word.dataset.at = match.index;
      parts.push(word);
      end = match.index + match[0].length;
    }
    line.replaceChildren(...parts, text.slice(end));
  };

  // box: altyazı kutusu, line: İngilizce satır. actions: { lookup, isSaved, save, remove, termAt, setTerm, releaseTerm }
  UTA.createWordHover = ({ box, line, getVideo, getCue, actions }) => {
    const card = make('div', 'uta-card');
    card.hidden = true;
    box.append(card);

    let active = null; // kartı açık olan kelime
    let pending = null; // üstünde beklenen kelime
    let openTimer = 0;
    let closeTimer = 0;
    let pausedByCard = false;
    const isEditing = () => document.activeElement?.tagName === 'INPUT' && card.contains(document.activeElement);

    const inside = (element, x, y) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return x >= left && x <= right && y >= top && y <= bottom;
    };

    // Oynatıcının saydam katmanları altyazıyı örtebilir; bu yüzden o noktadaki bütün öğelere bakılır.
    const hit = (x, y) => {
      if (!card.hidden && inside(card, x, y)) return card;
      if (!line.childElementCount || !inside(line, x, y)) return null;
      return document.elementsFromPoint(x, y).find((element) => element.parentElement === line) ?? null;
    };

    const place = () => {
      if (card.hidden || !active) return;
      const video = getVideo().getBoundingClientRect();
      const area = box.getBoundingClientRect();
      const word = active.getBoundingClientRect();
      card.style.maxHeight = `${Math.max(120, area.top - video.top - 2 * MARGIN)}px`;
      const left = word.left + word.width / 2 - area.left - card.offsetWidth / 2;
      card.style.left = `${Math.max(MARGIN, Math.min(left, area.width - card.offsetWidth - MARGIN))}px`;
    };

    const show = (...content) => {
      card.replaceChildren(...content);
      card.hidden = false;
      place();
    };

    const close = () => {
      clearTimeout(openTimer);
      clearTimeout(closeTimer);
      openTimer = closeTimer = 0;
      pending = null;
      active?.classList.remove('uta-word-active');
      active = null;
      card.hidden = true;
      if (pausedByCard) {
        pausedByCard = false;
        getVideo()?.play().catch(() => {});
      }
    };

    const makeButton = (className, label, onClick) => {
      const button = make('button', className, label);
      button.type = 'button';
      button.addEventListener('click', onClick);
      return button;
    };

    // Kelimenin altyazıda nasıl yazılacağı: İngilizce, kullanıcının karşılığı ya da normal çeviri.
    const makeTermBlock = (word, query) => {
      const block = make('div', 'uta-card-term');
      const apply = async (change, next) => {
        try {
          await change();
          render(next);
        } catch {
          block.replaceChildren('Kaydedilemedi. Sayfayı yenileyip tekrar dene.');
        }
      };
      const edit = (en, value) => {
        const input = make('input', 'uta-card-input');
        input.value = value;
        input.placeholder = 'Türkçe karşılığı';
        input.setAttribute('aria-label', `“${en}” için Türkçe karşılık`);
        const save = makeButton('uta-card-small uta-card-submit', 'Kaydet', () => {
          const tr = input.value.trim();
          if (tr) apply(() => actions.setTerm(en, tr), { en, tr });
        });
        const row = make('div', 'uta-card-row');
        row.append(input, save);
        block.replaceChildren(row);
        input.focus();
      };
      const render = (rule) => {
        const en = rule?.en ?? word.replace(/['’]s$/, '');
        const row = make('div', 'uta-card-row');
        if (!rule || rule.tr) {
          row.append(makeButton('uta-card-small', 'İngilizce kalsın', () => apply(() => actions.setTerm(en, ''), { en, tr: '' })));
        }
        if (rule) row.append(makeButton('uta-card-small', 'Normal çevir', () => apply(() => actions.releaseTerm(en))));
        row.append(makeButton('uta-card-small', rule?.tr ? 'Değiştir' : 'Hep şöyle çevir…', () => edit(en, rule?.tr ?? '')));
        const state = rule && (rule.tr ? `“${en}” hep “${rule.tr}” yazılıyor` : `“${en}” İngilizce kalıyor`);
        block.replaceChildren(...(state ? [make('div', 'uta-card-label', `Altyazıda ${state}`)] : []), row);
        place();
      };
      render(actions.termAt(query));
      return block;
    };

    const renderResult = (word, query, result, saved) => {
      const head = make('div', 'uta-card-head');
      head.append(make('span', 'uta-card-word', word), make('span', 'uta-card-pos', result.pos));

      const meaning = make('div', 'uta-card-meaning', result.meaning);
      if (result.base && result.base !== result.meaning) meaning.append(make('span', 'uta-card-base', ` (${result.base})`));

      const body = make('div', 'uta-card-body');
      const content = [head, make('div', 'uta-card-label', result.inContext ? 'Bu cümlede' : 'Genel anlamı'), meaning];
      if (result.example) {
        content.push(
          make('div', 'uta-card-label', result.example.sameSense ? 'Örnek' : 'Başka bir anlamda örnek'),
          make('div', 'uta-card-example', result.example.en),
          make('div', 'uta-card-translation', result.example.tr),
        );
      }
      if (result.others.length) {
        content.push(make('div', 'uta-card-label', 'Diğer anlamları'), make('div', 'uta-card-translation', result.others.join(', ')));
      }

      const label = () => {
        button.textContent = saved ? 'Listeden çıkar' : 'Listeye ekle';
        button.classList.toggle('uta-card-saved', saved);
      };
      const button = makeButton('uta-card-button', '', async () => {
        try {
          await (saved ? actions.remove(result) : actions.save(result));
          saved = !saved;
          label();
        } catch {
          button.textContent = 'Kaydedilemedi, tekrar dene';
        }
      });
      label();
      // Kart videoya sığmazsa yalnızca açıklama kayar, düğmeler hep görünür.
      body.append(...content);
      show(body, button, makeTermBlock(word, query));
    };

    const open = async (span) => {
      active?.classList.remove('uta-word-active');
      active = span;
      span.classList.add('uta-word-active');
      const video = getVideo();
      if (!video.paused) {
        pausedByCard = true;
        video.pause();
      }
      const word = span.textContent;
      const cue = getCue();
      show(make('div', 'uta-card-word', word), make('div', 'uta-card-translation', 'Anlamına bakılıyor…'));
      try {
        const query = { word, context: cue.context, index: cue.offset + Number(span.dataset.at) };
        const result = await actions.lookup(query);
        const saved = await actions.isSaved(result);
        if (active === span) renderResult(word, query, result, saved);
      } catch (error) {
        if (active === span) show(make('div', 'uta-card-word', word), make('div', 'uta-card-translation', error.message));
      }
    };

    const follow = (target) => {
      if (isEditing()) return; // karşılık yazılırken imleç kartı kapatmaz
      if (target) {
        clearTimeout(closeTimer);
        closeTimer = 0;
      } else if (active && !closeTimer) {
        closeTimer = setTimeout(close, CLOSE_DELAY);
      }
      const word = target && target !== card && target !== active ? target : null;
      if (word === pending) return;
      clearTimeout(openTimer);
      pending = word;
      if (word) {
        openTimer = setTimeout(() => {
          pending = null;
          open(word);
        }, OPEN_DELAY);
      }
    };

    const onMove = (event) => follow(hit(event.clientX, event.clientY));
    const onLeave = () => follow(null);

    // Karttaki ve kelimelerdeki tıklamalar oynatıcıya ulaşıp videoyu oynatmasın.
    const onClick = (event) => {
      if (event.detail === 0 && event.type === 'click') return; // klavyeyle basılan düğme
      const target = hit(event.clientX, event.clientY);
      if (!target) {
        if (isEditing()) {
          document.activeElement.blur();
          follow(null);
        }
        return;
      }
      event.stopImmediatePropagation();
      event.preventDefault();
      if (event.type !== 'click' || target !== card) return;
      const control = [...card.querySelectorAll('button, input')].find((item) => inside(item, event.clientX, event.clientY));
      if (control?.tagName === 'INPUT') control.focus();
      else control?.click();
    };

    const onWheel = (event) => {
      if (hit(event.clientX, event.clientY) !== card) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      card.querySelector('.uta-card-body')?.scrollBy(0, event.deltaY);
    };

    // Karta yazılanlar oynatıcının kısayollarını (boşluk, f, m…) çalıştırmasın.
    const onKey = (event) => {
      if (!card.contains(document.activeElement)) return;
      event.stopImmediatePropagation();
      if (event.type !== 'keydown') return;
      if (event.key === 'Escape') close();
      if (event.key === 'Enter' && isEditing()) card.querySelector('.uta-card-submit').click();
    };

    // Kart açıkken kullanıcı videoyu kendisi oynattı.
    const onPlay = (event) => {
      if (!active || event.target !== getVideo()) return;
      pausedByCard = false;
      close();
    };

    window.addEventListener('pointermove', onMove, true);
    document.documentElement.addEventListener('pointerleave', onLeave);
    document.addEventListener('play', onPlay, true);
    for (const type of CLICKS) window.addEventListener(type, onClick, true);
    for (const type of KEYS) window.addEventListener(type, onKey, true);
    window.addEventListener('wheel', onWheel, { capture: true, passive: false });

    return {
      place,
      close,
      destroy() {
        close();
        window.removeEventListener('pointermove', onMove, true);
        document.documentElement.removeEventListener('pointerleave', onLeave);
        document.removeEventListener('play', onPlay, true);
        for (const type of CLICKS) window.removeEventListener(type, onClick, true);
        for (const type of KEYS) window.removeEventListener(type, onKey, true);
        window.removeEventListener('wheel', onWheel, true);
      },
    };
  };
})();
