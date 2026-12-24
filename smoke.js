const { JSDOM } = require('jsdom');
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = '/workspace/waywise';
const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.woff2':'font/woff2', '.json':'application/json' };
const server = http.createServer((req, res) => {
  let f = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
  if (f === '/') f = '/index.html';
  const p = path.join(root, f);
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end('nope'); }
  res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

server.listen(0, async () => {
  const port = server.address().port;
  const url = `http://localhost:${port}/index.html#area=berkeley&persona=wheelchair`;
  const errors = [];
  const dom = await JSDOM.fromURL(url, {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true,
    beforeParse(w) {
      w.matchMedia = q => ({ matches: false, media: q, addEventListener(){}, removeEventListener(){}, addListener(){}, removeListener(){} });
      w.fetch = () => Promise.reject(new Error('offline in smoke test'));
      w.scrollTo = () => {};
      w.SpeechSynthesisUtterance = function(){}; w.speechSynthesis = { getVoices: () => [], speak(){}, cancel(){}, speaking:false, pending:false, addEventListener(){} };
      w.addEventListener('error', e => errors.push('error: ' + (e.message || e.type)));
      w.addEventListener('unhandledrejection', e => errors.push('rejection: ' + (e.reason && e.reason.message || e.reason)));
    }
  });
  const w = dom.window, d = w.document;
  await new Promise(r => setTimeout(r, 2500));
  const log = [];
  log.push('title: ' + d.title + ' | panels: ' + [...d.querySelectorAll('[role=tabpanel]')].map(x=>x.id).join(','));
  const tabBtn = d.querySelector('[data-tab="route"]');
  if (tabBtn) { tabBtn.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await new Promise(r => setTimeout(r, 600)); }
  log.push('after route tab, panel: ' + ([...d.querySelectorAll('[role=tabpanel]')].map(x=>x.id).join(',')) + ' compare: ' + !!d.querySelector('.compare') + ' steps: ' + d.querySelectorAll('[data-step]').length);
  const guide = d.querySelector('.guide');
  log.push('guide card present: ' + !!guide);
  log.push('briefing: ' + (d.querySelector('.guide-brief') ? d.querySelector('.guide-brief').textContent.slice(0, 160) : 'MISSING'));
  const chips = [...d.querySelectorAll('.guide-chips button')];
  log.push('chips: ' + chips.length + ' -> ' + chips.map(c => c.textContent).join(' | '));
  // ask the first chip
  if (chips[0]) {
    chips[0].dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await new Promise(r => setTimeout(r, 400));
    const a = d.querySelector('.qa-a'), src = d.querySelector('.qa-src');
    log.push('answer: ' + (a ? a.textContent : 'MISSING'));
    log.push('source: ' + (src ? src.textContent : 'MISSING'));
    log.push('log entries: ' + d.querySelectorAll('.qa').length);
  }
  // typed question through the form
  const input = d.getElementById('gq');
  if (input) {
    input.value = 'هل الطريق ده ينفع لكرسي متحرك؟';
    d.getElementById('gform').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    await new Promise(r => setTimeout(r, 400));
    const answers = [...d.querySelectorAll('.qa-a')];
    log.push('after submit, entries: ' + answers.length + ' last: ' + (answers[answers.length-1] ? answers[answers.length-1].textContent.slice(0,120) : ''));
  }
  // "explain more" with the network off: must fall back, never hang or blank
  const more = d.querySelector('[data-act="guide-more"]');
  if (more) {
    more.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await new Promise(r => setTimeout(r, 600));
    const answers = [...d.querySelectorAll('.qa-a')];
    log.push('after explain-more, entries: ' + answers.length + ' last: ' + (answers[answers.length-1] ? answers[answers.length-1].textContent.slice(0,120) : ''));
    log.push('source last: ' + [...d.querySelectorAll('.qa-src')].slice(-1).map(x=>x.textContent)[0]);
  }
  log.push('console errors: ' + JSON.stringify(errors.slice(0, 5)));
  console.log(log.join('\n'));
  server.close(); dom.window.close(); process.exit(0);
});
