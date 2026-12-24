/* Tests for the route guide (js/guide.js), run against the shipped data files and the site's own router.
   Two things are measured, and both are printed:
     1. intent: can the guide tell which question was asked, over a list of phrasings people really use, in Arabic
        (including Egyptian wording) and in English?
     2. answers: for every area and every need, does every answer the guide writes read as a sentence, and does it
        pass the same guard a model's answer has to pass? An answer built from the facts that fails the guard
        would mean the guard and the answers disagree about what this route contains.
   Run: node evidence/guide.test.js     (writes evidence/guide-results.json) */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const sandbox = { window: {}, console, Math, Intl, Map, Set, Promise, JSON, String, Number, Object, Array, Date, isFinite };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
const load = f => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), sandbox, { filename: f });

load('data/areas.js');
load('js/graph.js');
load('js/routing.js');
load('js/guide.js');
const W = sandbox.window;
const AREAS = W.WW_AREA_INDEX, G = W.WW_GRAPH, R = W.WW_ROUTE, GUIDE = W.WW_GUIDE;
const PERSONAS = ['wheelchair', 'blind', 'night', 'child'];

// ---- 1. intent detection, on phrasings not written from the keyword lists ----
const INTENT_CASES = [
  // Arabic, Modern Standard
  ['هل هذا الطريق ينفع لكرسي متحرك؟', 'suitable'], ['هل الطريق آمن لمستخدم الكرسي المتحرك؟', 'suitable'],
  ['فيه سلالم على الطريق؟', 'stairs'], ['هل يوجد درج في الطريق؟', 'stairs'],
  ['هل الشوارع مضاءة ليلًا؟', 'lighting'], ['الإنارة موجودة؟', 'lighting'], ['هل الطريق مظلم؟', 'lighting'],
  ['ما نوع السطح؟', 'surface'], ['هل الأرض مستوية وملساء؟', 'surface'], ['فيه حفر أو مطبات؟', 'surface'],
  ['هل يوجد رصيف تحسس؟', 'tactile'], ['فيه برايل على الرصيف؟', 'tactile'],
  ['ما ميل الطريق؟', 'slope'], ['هل الطريق صاعد؟', 'slope'],
  ['ما المعلومات الناقصة؟', 'unknown'], ['إيه اللي مش معروف في البيانات؟', 'unknown'],
  ['كام المسافة؟', 'distance'], ['الطريق بياخد وقت قد إيه؟', 'distance'], ['هل هو بعيد؟', 'distance'],
  ['ليه اخترت الطريق ده؟', 'why'], ['ما سبب اختيار هذا الطريق؟', 'why'], ['هل ده أفضل طريق؟', 'why'],
  ['إيه الفرق عن الطريق الأسرع؟', 'alternative'], ['فيه طريق أسرع؟', 'alternative'],
  // Egyptian dialect as it is actually typed
  ['الطريق ده ينفع لعربية الطفل؟', 'suitable'], ['أقدر أمشي فيه لوحدي؟', 'suitable'],
  ['فيه سلالم ولا لأ؟', 'stairs'], ['نور الشارع موجود؟', 'lighting'],
  ['الأرض ناعمة؟', 'surface'], ['فيه تحسس؟', 'tactile'], ['الطريق طالع ولا نازل؟', 'slope'],
  ['إيه اللي ناقص؟', 'unknown'], ['المسافة كام متر؟', 'distance'], ['ليه مش الأسرع؟', 'why'],
  // English
  ['Is this route suitable for a wheelchair?', 'suitable'], ['Can I walk this with a cane?', 'suitable'],
  ['Are there stairs on the way?', 'stairs'], ['Is it lit at night?', 'lighting'],
  ['What is the surface like?', 'surface'], ['Is there tactile paving?', 'tactile'],
  ['How steep is it?', 'slope'], ['What data is missing?', 'unknown'],
  ['How long is the route?', 'distance'], ['Why did you choose this route?', 'why'],
  ['Is there a faster way?', 'alternative']
];

// ---- 2. answers, built from real routes in the shipped data ----
function loadArea(id) {
  const f = 'data/' + id + '.js';
  if (!fs.existsSync(path.join(root, f))) return null;
  load(f);
  return W.WW_AREAS.find(a => a.id === id);
}
function routeFacts(area, persona) {
  const graph = G.build(area);
  R.use(graph);
  const pair = (area.demo.pairs && area.demo.pairs[persona] && area.demo.pairs[persona][0]) || [area.demo.start, area.demo.end];
  const a = graph.placeNode(pair[0], false), b = graph.placeNode(pair[1], true);
  if (!a || !b || a === b) return null;
  const chosen = R.dijkstra(a, b, persona, [], false), fast = R.dijkstra(a, b, persona, [], true);
  if (!chosen || !fast) return null;
  const label = v => { const pl = graph.placeByValue.get(v); if (!pl) return { ar: v, en: v }; if (pl.kind === 'junction') return { ar: pl.n1 + ' و' + pl.n2, en: pl.n1 + ' at ' + pl.n2 }; return { ar: pl.name || pl.value, en: pl.name || pl.value }; };
  return GUIDE.facts({
    persona, chosenEdges: chosen.edges, fastestEdges: fast.edges,
    from: label(pair[0]), to: label(pair[1]),
    area: { ar: area.name.ar, en: area.name.en },
    nameOf: w => w.name || ''
  });
}

const QUESTIONS = [
  'هل ينفع؟', 'فيه سلالم؟', 'الشوارع مضاءة؟', 'السطح إيه؟', 'فيه رصيف تحسس؟', 'الميل إيه؟',
  'إيه اللي مش معروف؟', 'كام المسافة؟', 'ليه اخترت الطريق ده؟', 'إيه الفرق عن الأسرع؟',
  'does it work for me?', 'any stairs?', 'is it lit?', 'what is the surface?', 'tactile paving?',
  'how steep?', 'what is unknown?', 'how far is it?', 'why this route?', 'how is it different from the fastest?',
  'سؤال لا معنى له تمامًا', 'blah blah'
];

const problems = [];
const answerCount = { ar: 0, en: 0 };
const intentsSeen = {};
const samples = [];
const guardFailures = [];
for (const meta of AREAS) {
  const area = loadArea(meta.id);
  if (!area) continue;
  for (const persona of PERSONAS) {
    const f = routeFacts(area, persona);
    if (!f) { problems.push(meta.id + '/' + persona + ': no route for the demo pair'); continue; }
    for (const lang of ['ar', 'en']) {
      const brief = GUIDE.briefing(f, lang);
      check(brief, f, lang, meta.id + '/' + persona + '/briefing');
      GUIDE.chips(f, lang).forEach(c => {
        const r = GUIDE.answer(c.q, f, lang);
        check(r.text, f, lang, meta.id + '/' + persona + '/' + c.intent);
        intentsSeen[c.intent] = (intentsSeen[c.intent] || 0) + 1;
      });
      for (const q of QUESTIONS) {
        const r = GUIDE.answer(q, f, lang);
        check(r.text, f, lang, meta.id + '/' + persona + '/' + r.intent);
        intentsSeen[r.intent] = (intentsSeen[r.intent] || 0) + 1;
        if (samples.length < 8 && r.intent !== 'fallback' && persona === 'wheelchair' && meta.id === 'berkeley') samples.push({ lang, q, intent: r.intent, text: r.text });
      }
    }
  }
}

function check(text, f, lang, where) {
  answerCount[lang]++;
  if (!text || typeof text !== 'string') { problems.push(where + ': empty answer'); return; }
  if (/undefined|NaN|null|\[object/.test(text)) problems.push(where + ': bad token in answer');
  if (!/[.!؟?]/.test(text)) problems.push(where + ': answer has no sentence end');
  const v = GUIDE.verify(text, f);
  if (!v.ok) guardFailures.push({ where, why: v.why, text });
  // and the claim guard: a missing tag must never be read as a condition (see evidence/guide-unknown.test.js)
  const cl = GUIDE.claims(text, f);
  if (!cl.ok) problems.push(where + ': claim ' + cl.bad.map(b => b.why + ':' + b.field).join(','));
  if (!GUIDE.rightLanguage(text, lang)) problems.push(where + ': wrong language');
}

// ---- 3. the guard must reject what it exists to reject ----
const guardCases = [];
{
  const area = loadArea('berkeley');
  const f = routeFacts(area, 'wheelchair');
  const good = GUIDE.answer('هل ينفع؟', f, 'ar').text;
  const cases = [
    ['the real answer', good, true],
    ['an invented number', 'الطريق ٤٧ دقيقة ومسافته ٩٩٩ مترًا.', false],
    ['an invented street', 'الطريق يمر بشارع «Zzyzx Road» وهو مناسب.', false],
    ['markdown', '**الطريق مناسب**', false],
    ['a link', 'تفاصيل أكثر على https://example.com', false],
    ['a meta answer', 'As an AI I cannot check the street.', false],
    ['empty', '', false]
  ];
  cases.forEach(([name, text, want]) => {
    const got = GUIDE.verify(text, f).ok;
    guardCases.push({ name, want, got, pass: got === want });
    if (got !== want) problems.push('guard: ' + name + ' expected ' + want + ' got ' + got);
  });
}

const intentOk = INTENT_CASES.filter(([q, want]) => GUIDE.detect(q) === want);
const misses = INTENT_CASES.filter(([q, want]) => GUIDE.detect(q) !== want).map(([q, want]) => ({ q, want, got: GUIDE.detect(q) }));

const out = {
  generatedBy: 'evidence/guide.test.js',
  runAt: new Date().toISOString(),
  intent: { total: INTENT_CASES.length, correct: intentOk.length, pct: Math.round(intentOk.length / INTENT_CASES.length * 1000) / 10, misses },
  answers: { total: answerCount.ar + answerCount.en, arabic: answerCount.ar, english: answerCount.en, guardFailures: guardFailures.length, problems },
  guard: { cases: guardCases.length, passed: guardCases.filter(c => c.pass).length, detail: guardCases },
  intentsSeen,
  samples
};
fs.writeFileSync(path.join(root, 'evidence/guide-results.json'), JSON.stringify(out, null, 2) + '\n');

console.log('intent: ' + out.intent.correct + '/' + out.intent.total + ' (' + out.intent.pct + '%)');
if (misses.length) console.log('  misses: ' + JSON.stringify(misses));
console.log('answers: ' + out.answers.total + ' (ar ' + out.answers.arabic + ', en ' + out.answers.english + '), guard failures: ' + guardFailures.length + ', problems: ' + problems.length);
problems.slice(0, 12).forEach(p => console.log('  problem: ' + p));
guardFailures.slice(0, 6).forEach(g => console.log('  guard: ' + g.where + ' -> ' + g.why + ' :: ' + g.text.slice(0, 120)));
console.log('guard cases: ' + out.guard.passed + '/' + out.guard.cases);
console.log('--- samples ---');
samples.forEach(s => console.log('[' + s.lang + '] ' + s.q + '  ->  ' + s.text));
