const $ = (id) => document.getElementById(id);

function make(tag, className, ...content) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.append(...content);
  return element;
}

const pair = (en, tr) => make('p', '', en, make('span', 'translation', tr));

function renderWord({ id, word, meaning, base, pos, sentence, sentenceTr, example }) {
  const title = make('div', '');
  title.append(
    make('h2', '', word, ' ', make('span', 'pos', pos)),
    make('span', 'meaning', base && base !== meaning ? `${meaning} (${base})` : meaning),
  );
  const remove = make('button', '', 'Sil');
  remove.type = 'button';
  remove.setAttribute('aria-label', `${word} kelimesini sil`);
  remove.addEventListener('click', () => UTA.removeWord(id));

  const item = make('li', 'word', title, remove, pair(sentence, sentenceTr));
  if (example && example.en !== sentence) item.append(pair(example.en, example.tr));
  return item;
}

async function render() {
  const words = await UTA.loadWords();
  $('count').textContent = words.length ? `(${words.length})` : '';
  $('empty').hidden = words.length > 0;
  $('list').replaceChildren(...words.map(renderWord));
}

chrome.storage.onChanged.addListener((changes) => changes.words && render());
render();
