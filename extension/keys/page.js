const $ = (id) => document.getElementById(id);
const testing = new Set(); // şu anda denenen anahtarlar
const working = new Set(); // bu sayfa açıkken denenip çalışanlar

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

const clock = (time) => new Date(time).toLocaleTimeString('tr', { hour: '2-digit', minute: '2-digit' });

function describe(id, rest) {
  if (testing.has(id)) return make('span', 'pos', 'Deneniyor…');
  if (rest?.until > Date.now()) return make('span', 'problem', `${rest.reason} Yeniden deneme: ${clock(rest.until)}`);
  return make('span', 'pos', working.has(id) ? 'Çalışıyor' : 'Hazır');
}

async function test(id) {
  testing.add(id);
  working.delete(id);
  await render();
  const reply = await chrome.runtime.sendMessage({ type: 'testKey', id });
  testing.delete(id);
  if (reply?.ok) working.add(id);
  await render();
}

async function render() {
  const [keys, rests] = await Promise.all([UTA.loadKeys(), UTA.loadRests()]);
  $('count').textContent = keys.length ? `(${keys.length})` : '';
  $('list').replaceChildren(
    ...keys.map(({ id, key }) => {
      const name = `…${key.slice(-4)}`;
      const actions = make(
        'div',
        'actions',
        makeButton('Dene', `${name} anahtarını dene`, () => test(id)),
        makeButton('Sil', `${name} anahtarını sil`, () => UTA.removeKey(id)),
      );
      return make('li', 'word', make('div', '', make('h2', '', name), describe(id, rests[id])), actions);
    }),
  );
}

$('add').addEventListener('submit', async (event) => {
  event.preventDefault();
  const added = await UTA.addKeys($('new').value);
  $('add').reset();
  $('message').textContent = added.length ? `${added.length} anahtar eklendi.` : 'Bu anahtarlar zaten listede.';
  await Promise.all(added.map(({ id }) => test(id)));
});

chrome.storage.onChanged.addListener((changes) => (changes.keysChanged || changes.keyRests) && render());
render();
