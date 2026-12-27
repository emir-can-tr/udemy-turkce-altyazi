// README ve rehber görsellerindeki örnek ders: kendi yazdığımız metin, gerçek Gemini çevirileriyle.
const CUES = [
  [0, 3, 'So now that our project is running,'],
  [3, 6, "let's create our first component."],
  [6, 9, 'A component is just a function'],
  [9, 12, 'that returns some markup.'],
  [12, 15, 'We can reuse it anywhere we want'],
  [15, 18, 'and pass props to customize it.'],
  [18, 21, "Don't worry if this looks like magic,"],
  [21, 24, 'we will break it down step by step.'],
];
const TRANSLATIONS = {
  "So now that our project is running, let's create our first component.": 'Projemiz çalıştığına göre, ilk component’imizi oluşturalım.',
  'A component is just a function that returns some markup.': 'Component, sadece bir miktar markup döndüren bir fonksiyondur.',
  'We can reuse it anywhere we want and pass props to customize it.':
    'Onu istediğimiz her yerde yeniden kullanabilir ve özelleştirmek için props geçebiliriz.',
  "Don't worry if this looks like magic, we will break it down step by step.":
    'Bu sihir gibi görünüyorsa endişelenmeyin, adım adım inceleyeceğiz.',
  "So now that our project is running, let's create our first <b>component</b>.": 'Artık projemiz çalıştığına göre, ilk <b>bileşenimizi</b> oluşturalım.',
  'stereo <b>components</b>': 'stereo <b>bileşenler</b>',
};
const DICTIONARY = {
  component: {
    dict: [{ pos: 'isim', terms: ['bileşen', 'parça', 'eleman', 'öğe', 'tamamlayıcı parça'] }],
    definitions: [{ pos: 'isim', entry: [{ example: 'stereo components' }] }],
  },
};

const stamp = (s) => `00:00:${String(s).padStart(2, '0')}.000`;
const vtt = `WEBVTT\n\n${CUES.map(([start, end, text]) => `${stamp(start)} --> ${stamp(end)}\n${text}`).join('\n\n')}\n`;

// Çevirisi yazılmamış bir metin görsele sessizce girmesin.
const find = (table, key) => {
  if (!(key in table)) throw new Error(`Örnek derste karşılığı yok: ${key}`);
  return table[key];
};
const plain = (text) => text.replace(/<\/?span[^>]*>/g, '').replace(/&#39;/g, "'");

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Örnek ders</title><style>
body{margin:0;background:#0b0d13;font-family:Inter,system-ui,sans-serif}
#player{position:relative;width:960px;height:540px;overflow:hidden}
.wrap{position:absolute;inset:0} video{display:block;width:100%;height:100%}
.controls{position:absolute;inset:auto 0 0;height:48px;box-sizing:border-box;padding:0 18px;display:flex;align-items:center;gap:16px;background:linear-gradient(transparent,#000c);color:#fff;font-size:13px}
.controls svg{width:20px;height:20px;fill:#fff}
.track{flex:1;height:4px;border-radius:2px;background:#fff4}.track i{display:block;height:100%;border-radius:2px;background:#fff}
#cursor{position:fixed;left:-50px;top:0;z-index:999;width:22px;height:22px;pointer-events:none;filter:drop-shadow(0 1px 2px #0009)}
</style></head><body>
<div class="ud-app-loader" data-module-args="{&quot;courseId&quot;:4242}"></div>
<div id="player"><div class="wrap"><video muted src="/media.webm"></video></div>
<div class="controls"><svg viewBox="0 0 24 24"><path id="state" d="M7 4v16l13-8z"/></svg><div class="track"><i></i></div><span id="time"></span></div></div>
<svg id="cursor" viewBox="0 0 24 24"><path d="M5 2v18l4.600-4.300 3 6.600 2.900-1.300-3-6.500H19z" fill="#fff" stroke="#111" stroke-width="1.400"/></svg>
<script>
const v=document.querySelector('video'),q=(s)=>document.querySelector(s);
const draw=()=>{q('.track i').style.width=100*v.currentTime/24+'%';q('#time').textContent='0:'+String(Math.floor(v.currentTime)).padStart(2,'0')+' / 0:24';q('#state').setAttribute('d',v.paused?'M7 4v16l13-8z':'M6 4h4v16H6zM14 4h4v16h-4z');requestAnimationFrame(draw)};draw();
window.addEventListener('pointermove',(e)=>{q('#cursor').style.left=e.clientX>950?'-50px':e.clientX-4+'px';q('#cursor').style.top=e.clientY-2+'px'},true);
</script></body></html>`;

// Videonun kareleri: kod düzenleyici ve yanında sonucu.
const CODE = [
  '<k>function</k> <f>Welcome</f>({ name }) {',
  '  <k>return</k> &lt;<t>h1</t>&gt;Hello, {name}!&lt;/<t>h1</t>&gt;;',
  '}',
  '',
  '<k>export default function</k> <f>App</f>() {',
  '  <k>return</k> (',
  '    &lt;<t>main</t>&gt;',
  '      &lt;<f>Welcome</f> name=<s>"Ada"</s> /&gt;',
  '      &lt;<f>Welcome</f> name=<s>"Linus"</s> /&gt;',
  '    &lt;/<t>main</t>&gt;',
  '  );',
  '}',
];
const slide = (code, titles) => `<!doctype html><meta charset="utf-8"><style>
body{margin:0;width:960px;height:540px;box-sizing:border-box;padding:26px 30px;display:flex;gap:22px;background:#1a2133;font-family:Inter,sans-serif;color:#dfe6f7}
.pane{border-radius:10px;background:#0f1524;overflow:hidden;height:470px}.code{flex:1.700}.web{flex:1;background:#fff;color:#1b2233}
.tab{height:34px;padding-left:16px;font-size:13px;line-height:34px;background:#ffffff12;color:#aab6d3}.web .tab{background:#e6eaf3;color:#5b6680}
pre{margin:14px 0;font:16px/25px "JetBrains Mono",monospace}pre div{padding-left:16px;white-space:pre}pre i{display:inline-block;width:32px;font-style:normal;color:#56627f}
k{color:#ff9fb0}f{color:#8fc7ff}t{color:#8fe0b8}s{color:#ffd38a;text-decoration:none}
h1{margin:18px 20px 0;font-size:25px}
</style><div class="pane code"><div class="tab">App.jsx</div><pre>${code.map((line, i) => `<div><i>${i + 1}</i>${line}</div>`).join('')}</pre></div>
<div class="pane web"><div class="tab">localhost:5173</div>${titles.map((title) => `<h1>${title}</h1>`).join('')}</div>`;
const START = ['<k>export default function</k> <f>App</f>() {', '  <k>return</k> &lt;<t>h1</t>&gt;My project&lt;/<t>h1</t>&gt;;', '}'];
const slides = [
  { seconds: 6, html: slide(START, ['My project']) },
  { seconds: 6, html: slide([...CODE.slice(0, 4), ...START], ['My project']) },
  { seconds: 12, html: slide(CODE, ['Hello, Ada!', 'Hello, Linus!']) },
];

module.exports = {
  slides,
  demo: { html, vtt, translate: (text) => find(TRANSLATIONS, plain(text)), dictionary: (word) => find(DICTIONARY, word) },
};
