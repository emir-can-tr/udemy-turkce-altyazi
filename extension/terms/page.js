const $ = (id) => document.getElementById(id);

function make(tag, className, ...content) {
  const element = document.createElement(tag);
  element.className = className;
  element.append(...content);
  return element;
}

function makeButton(label, description, onClick) {
  const button = make('button', '', label);
  button.type = 'button';
  button.setAttribute('aria-label', description);
  button.addEventListener('click', onClick);
  return button;
}

function renderTerm({ en, tr }) {
  const meaning = tr === null ? 'normal çevrilir' : tr || 'İngilizce kalır';
  const title = make('div', '', make('h2', '', en), make('span', tr ? 'meaning' : 'pos', meaning));
  return make('li', 'word', title, makeButton('Sil', `${en} kuralını sil`, () => UTA.removeTerm(en)));
}

async function render() {
  const terms = await UTA.loadTerms();
  const own = new Set(terms.map(({ en }) => UTA.termId(en)));
  $('count').textContent = terms.length ? `(${terms.length})` : '';
  $('list').replaceChildren(...terms.map(renderTerm));
  $('builtin').replaceChildren(
    ...UTA.builtinTerms
      .filter((en) => !own.has(UTA.termId(en)))
      .map((en) => makeButton(en, `${en} normal çevrilsin`, () => UTA.releaseTerm(en))),
  );
}

$('add').addEventListener('submit', async (event) => {
  event.preventDefault();
  const en = $('en').value.trim();
  if (!UTA.termId(en)) return;
  await UTA.saveTerm({ en, tr: $('tr').value.trim() });
  $('add').reset();
  $('en').focus();
});

chrome.storage.onChanged.addListener((changes) => changes.terms && render());
render();
