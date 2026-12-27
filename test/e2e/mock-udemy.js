// Udemy ders sayfasının, ders API'sinin ve (istenirse) çeviri hizmetinin taklidi.
const https = require('node:https');
const fs = require('node:fs');
const { createHash } = require('node:crypto');

const LINES = [
  'Welcome back. In this lecture we are going',
  'to build a small REST API with Node and Express,',
  'and then we will deploy it to the cloud.',
  "Don't worry if you have never used",
  'Express before, because we will start from scratch.',
  "Let's get started!",
];
const FAST = [
  'So what we are going', 'to do in this video', 'is create a new component',
  'and pass some props to it.', 'And if you look at', 'the browser right now,',
  'you can see that', 'nothing has changed yet.', 'Okay.', "That's because we",
  'have not saved the file.',
];
const stamp = (s) => `00:${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}.000`;
const vtt = (prefix) =>
  `WEBVTT\n\n${LINES.map((line, i) => `${stamp(i * 4)} --> ${stamp(i * 4 + 4)}\n${prefix}${line}`).join('\n\n')}\n`;

const fastVtt = `WEBVTT\n\n${FAST.map((line, i) => `${stamp(i * 2)} --> ${stamp(i * 2 + 2)}\n${line}`).join('\n\n')}\n`;

const caption = (locale_id, lecture) => ({
  locale_id,
  source: 'auto',
  url: `https://vtt-c.udemycdn.com/${lecture}/${locale_id}.vtt?Expires=1`,
});
const LECTURES = {
  101: [caption('en_US', 101), caption('es_ES', 101)],
  102: [caption('en_US', 102)],
  103: [caption('en_US', 103), caption('tr_TR', 103)],
  104: [caption('es_ES', 104)],
  105: [caption('en_US', 105)],
  106: [caption('en_US', 106)],
  107: [caption('en_US', 107)],
  108: [caption('en_US', 108)],
  109: [caption('en_US', 109)],
};

const page = `<!doctype html><html><head><meta charset="utf-8"><title>Udemy taklidi</title><style>
body{margin:0;font-family:sans-serif;background:#fff}
.layout{display:flex}.side{width:280px;padding:20px;border-left:1px solid #ddd}
.video-player--container--x1{position:relative;width:960px;height:540px;background:#000}
.video-player--container--x1:fullscreen{width:100%;height:100%}
.wrap{position:absolute;inset:0}
video{width:100%;height:100%;object-fit:contain}
.captions-display-module-scss-module__Ab1__captions-container{position:absolute;bottom:64px;left:0;right:0;text-align:center}
[data-purpose="captions-cue-text"]{display:inline-block;background:rgba(28,29,31,.75);color:#fff;font-size:22px;padding:4px 10px}
.controls{position:absolute;left:0;right:0;bottom:0;height:44px;background:rgba(0,0,0,.8);color:#fff;display:flex;align-items:center;padding:0 14px}
.cover{position:absolute;inset:0;z-index:50}.controls{z-index:60}
</style></head><body>
<div class="ud-app-loader" data-module-id="course-taking" data-module-args="{&quot;courseId&quot;:4242}"></div>
<div class="layout"><div id="player" class="video-player--container--x1"></div><div class="side">Course content</div></div>
<script>
const LINES=${JSON.stringify(LINES)};
function mount(){
  document.getElementById('player').innerHTML='<div class="wrap"><video muted src="/media.webm"></video></div><div class="captions-display-module-scss-module__Ab1__captions-container"><div data-purpose="captions-cue-text"></div></div><div class="cover"></div><div class="controls"><button data-purpose="captions-dropdown-button">CC</button><button id="fs">Tam ekran</button></div>';
  document.querySelector('.cover').onclick=()=>{const m=document.querySelector('video');m.paused?m.play():m.pause()};
  document.getElementById('fs').onclick=()=>document.getElementById('player').requestFullscreen();
  const v=document.querySelector('video'),c=document.querySelector('[data-purpose="captions-cue-text"]');
  v.addEventListener('timeupdate',()=>{c.textContent=LINES[Math.floor(v.currentTime/4)]||''});
}
mount();
window.go=(id)=>{history.pushState({},'','/course/demo/learn/lecture/'+id);mount()};
</script></body></html>`;

// demo: README görselleri için örnek ders ({ html, vtt, translate, dictionary }); bkz. tools/gorseller.js
module.exports.startMock = ({ key, cert, media, demo }) => {
  const state = { lookups: 0, translateCalls: 0, translateStatus: 200, translateDelay: 0, sent: [], geminiByKey: {}, geminiDelay: 0, gemini: [], apiCalls: [], github: { version: '0.0.1', files: {} } };
  const video = fs.readFileSync(media);
  const server = https.createServer({ key, cert }, async (req, res) => {
    const { pathname } = new URL(req.url, 'https://x');
    const send = (status, type, body, headers = {}) => res.writeHead(status, { 'Content-Type': type, ...headers }).end(body);

    if (/github/.test(req.headers.host)) {
      const { version, files } = state.github; // files: { 'extension/…': Buffer }
      const open = { 'Access-Control-Allow-Origin': '*' };
      if (pathname.endsWith('/releases/latest')) return send(200, 'application/json', JSON.stringify({ tag_name: `v${version}` }), open);
      if (pathname.endsWith(`/git/trees/v${version}`)) {
        const sha = (data) => createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
        return send(200, 'application/json', JSON.stringify({ tree: Object.entries(files).map(([path, data]) => ({ path, type: 'blob', sha: sha(data) })) }), open);
      }
      const data = files[pathname.split(`/v${version}/`)[1]];
      return send(data ? 200 : 404, 'text/plain', state.github.broken ? 'bozuk' : data ?? 'yok', open);
    }

    if (req.headers.host.startsWith('generativelanguage.')) {
      let body = '';
      for await (const chunk of req) body += chunk;
      const input = JSON.parse(JSON.parse(body).messages[1].content);
      const key = req.headers.authorization.slice(7);
      state.gemini.push({ key, ...input });
      const { status = 200, message = 'x', headers } = state.geminiByKey[key] ?? {};
      await new Promise((resolve) => setTimeout(resolve, state.geminiDelay));
      if (status !== 200) return send(status, 'application/json', JSON.stringify([{ error: { code: status, message } }]), headers);
      const lines = input.lines.map(({ i, en }) => ({ i, tr: demo ? demo.translate(en) : `GEMİNİ ${en}` }));
      return send(200, 'application/json', JSON.stringify({ choices: [{ message: { content: JSON.stringify(lines) } }] }));
    }

    if (req.headers.host.startsWith('translate.')) {
      let body = '';
      for await (const chunk of req) body += chunk;
      state.translateCalls++;
      const status = state.translateStatus;
      await new Promise((resolve) => setTimeout(resolve, state.translateDelay));
      const query = new URL(req.url, 'https://x').searchParams;
      if (status === 302) return res.writeHead(302, { Location: 'https://www.google.com/sorry/index' }).end();
      if (pathname.endsWith('/single')) {
        state.lookups++;
        const word = query.get('q');
        if (demo) return send(200, 'application/json', JSON.stringify(demo.dictionary(word)));
        return send(status, 'application/json', JSON.stringify({
          dict: [{ pos: 'isim', terms: [`${word}-anlam`, 'başka', 'öteki'] }],
          definitions: [{ pos: 'isim', entry: [{ example: `an example with ${word} inside` }] }],
        }));
      }
      const q = new URLSearchParams(body).getAll('q');
      const html = query.get('format') === 'html';
      if (demo) return send(200, 'application/json', JSON.stringify(q.map(demo.translate)));
      const isWord = html && q.some((text) => text.includes('<b>'));
      if (!isWord) state.sent.push(...q);
      return send(status, 'application/json', JSON.stringify(
        q.map((text) => (isWord ? `Türkçe ${text.replace(/<b>(.*?)<\/b>/, (_, w) => `<b>${w.toLowerCase()}-anlamını</b>`)}` : `ÇEVİRİ ${text}`)),
      ));
    }
    if (req.headers.host.startsWith('vtt-c.')) {
      return send(200, 'text/vtt', demo ? demo.vtt : pathname.startsWith('/106/') ? fastVtt : vtt(pathname.startsWith('/101/') ? '' : `${pathname.split('/')[1]} `), {
        'Access-Control-Allow-Origin': '*',
      });
    }
    const lecture = pathname.match(/^\/api-2\.0\/users\/me\/subscribed-courses\/4242\/lectures\/(\d+)\/$/);
    if (lecture) {
      state.apiCalls.push(req.url);
      return send(200, 'application/json', JSON.stringify({ asset: { asset_type: 'Video', captions: LECTURES[lecture[1]] } }));
    }
    if (pathname === '/media.webm') {
      const range = req.headers.range?.match(/bytes=(\d+)-(\d*)/);
      const from = range ? Number(range[1]) : 0;
      const to = range?.[2] ? Number(range[2]) : video.length - 1;
      return send(range ? 206 : 200, 'video/webm', video.subarray(from, to + 1), {
        'Accept-Ranges': 'bytes',
        ...(range && { 'Content-Range': `bytes ${from}-${to}/${video.length}` }),
      });
    }
    if (pathname.startsWith('/course/')) return send(200, 'text/html', demo?.html ?? page);
    return send(404, 'text/plain', 'yok');
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, state, port: server.address().port })));
};
