/* Tests the model half of the guide against the deployed Worker, and measures the thing that matters: how often a
   model answer is allowed onto the page after the guard has checked it, and how long it takes.
   Each answer is checked with the same js/guide.js verify() the page uses, so this measures the guard in production
   conditions rather than a copy of it.
   Run: node evidence/guide-model.test.js        (writes evidence/guide-model-results.json)
   Needs the network: it calls https://waywise-ai.minahany.workers.dev with the site's own Origin header. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const https = require('https');

const root = path.join(__dirname, '..');
const sandbox = { window: {}, console, Math, Intl, Map, Set, Promise, JSON, String, Number, Object, Array, Date, isFinite, setTimeout, clearTimeout };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
const load = f => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), sandbox, { filename: f });
load('data/areas.js'); load('data/berkeley.js'); load('js/graph.js'); load('js/routing.js'); load('js/guide.js');
const W = sandbox.window, G = W.WW_GRAPH, R = W.WW_ROUTE, GUIDE = W.WW_GUIDE;

const area = W.WW_AREAS.find(a => a.id === 'berkeley');
const graph = G.build(area); R.use(graph);
const pair = area.demo.pairs.wheelchair[0];
const a = graph.placeNode(pair[0], false), b = graph.placeNode(pair[1], true);
const chosen = R.dijkstra(a, b, 'wheelchair', [], false), fast = R.dijkstra(a, b, 'wheelchair', [], true);
const label = v => { const pl = graph.placeByValue.get(v); return { ar: (pl && (pl.name || pl.value)) || v, en: (pl && (pl.name || pl.value)) || v }; };
const facts = GUIDE.facts({ persona: 'wheelchair', chosenEdges: chosen.edges, fastestEdges: fast.edges, from: label(pair[0]), to: label(pair[1]), area: { ar: area.name.ar, en: area.name.en }, nameOf: w => w.name || '' });

const CASES = [
  ['ar', 'answer', 'هل الطريق ده ينفع لواحد قاعد على كرسي متحرك ومحتاج يوصل؟'],
  ['ar', 'answer', 'لو أنا ماشي في نص الليل، إيه اللي يقلقني في الطريق ده؟'],
  ['ar', 'answer', 'إيه أسوأ حاجة في الطريق ده بالنسبة لاحتياجي؟'],
  ['ar', 'more', 'اشرح لي أكثر'],
  ['ar', 'answer', 'هل ممكن أعتمد على الطريق ده من غير ما أسأل حد؟'],
  ['en', 'answer', 'If I use this route tomorrow morning, what should I watch out for?'],
  ['en', 'answer', 'Would you trust this route with a wheelchair?'],
  ['en', 'more', 'Explain more'],
  ['en', 'answer', 'What is the single biggest risk on this route?'],
  ['en', 'answer', 'Is there anything about this route the data cannot tell me?']
];

function payload(f) {
  const pick = s => ({ distance_m: s.distance_m, minutes: s.minutes, segments: s.segments, stairs: s.stairs, unlit: s.unlit, unknown: s.unknown, lit: s.lit, litKnown: s.litKnown, surfaceKnown: s.surfaceKnown, rough: s.rough, slopeKnown: s.slopeKnown, tactile: s.tactile, missing: s.missing });
  return { persona: f.persona, from: f.from, to: f.to, area: f.area, chosen: pick(f.chosen), fastest: pick(f.fastest), sameAsFastest: f.sameAsFastest, stairsStreets: f.chosen.stairsStreets.slice(0, 4), unlitStreets: f.chosen.unlitStreets.slice(0, 4) };
}

function post(body, origin) {
  return new Promise(resolve => {
    const data = JSON.stringify(body);
    const started = Date.now();
    const req = https.request({ hostname: 'waywise-ai.minahany.workers.dev', path: '/', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data), Origin: origin || 'https://minahany.github.io' }, timeout: 20000 }, res => {
      let out = '';
      res.on('data', c => { out += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(out); } catch (e) {}
        resolve({ status: res.statusCode, json, ms: Date.now() - started });
      });
    });
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, json: null, ms: Date.now() - started, error: 'timeout' }); });
    req.on('error', e => resolve({ status: 0, json: null, ms: Date.now() - started, error: String(e.message || e) }));
    req.write(data); req.end();
  });
}

(async () => {
  const rows = [];
  for (const [lang, mode, q] of CASES) {
    const r = await post({ q, facts: payload(facts), lang, mode });
    const answer = r.json && r.json.answer ? String(r.json.answer).trim() : '';
    const v = answer ? GUIDE.verify(answer, facts) : { ok: false, why: 'no answer' };
    const cl = answer ? GUIDE.claims(answer, facts) : { ok: false, bad: [] };
    const langOk = answer ? GUIDE.rightLanguage(answer, lang) : false;
    rows.push({ lang, mode, q, ms: r.ms, status: r.status, model: (r.json && r.json.model) || '', answer, shown: v.ok && langOk && cl.ok, why: !v.ok ? v.why : (!langOk ? 'language' : (cl.ok ? '' : 'claim:' + cl.bad.map(b => b.why + ':' + b.field).join(','))), error: r.error || (r.json && r.json.error) || '' });
    console.log('[' + lang + '/' + mode + '] ' + q + '\n   -> ' + (answer || '(none: ' + (r.error || (r.json && r.json.error) || r.status) + ')') + '\n   guard: ' + (v.ok ? 'ok' : 'rejected ' + v.why) + ' | lang: ' + langOk + ' | ' + r.ms + 'ms');
  }
  const times = rows.map(r => r.ms).sort((x, y) => x - y);
  const summary = {
    generatedBy: 'evidence/guide-model.test.js',
    runAt: new Date().toISOString(),
    endpoint: 'https://waywise-ai.minahany.workers.dev/',
    cases: rows.length,
    shown: rows.filter(r => r.shown).length,
    rejected: rows.filter(r => !r.shown).length,
    medianMs: times[Math.floor(times.length / 2)],
    maxMs: times[times.length - 1],
    rows
  };
  fs.writeFileSync(path.join(root, 'evidence/guide-model-results.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log('\nshown ' + summary.shown + '/' + summary.cases + ', median ' + summary.medianMs + 'ms, max ' + summary.maxMs + 'ms');
})();
