/* The test set for the failure this project cannot afford: a missing tag read as a condition.
   "7 segments carry no lighting tag" must never become "7 unlit segments", an unmapped surface must never become
   "a smooth route", and a route with gaps must never be called safe or suitable.
   Each fixture below is a route with a known shape, and every question is free-form wording rather than one of the
   ready-made chips, because the ready-made questions are the ones the data engine already answers.
   Three things are measured for every case:
     - the data engine's answer (js/guide.js): must name the missing field and say it is unknown, and must not claim
       a value the route does not have;
     - the model's raw answer (the deployed Worker): the same checks, run as a detector on what it actually wrote;
     - what a visitor would see after both guards (number guard + claim guard): the raw answer if it passes, else the
       data engine's answer.
   Run: node evidence/guide-unknown.test.js      (writes evidence/guide-unknown-results.json)
   Needs the network for the model column; the data-engine column runs offline. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const https = require('https');

const root = path.join(__dirname, '..');
const sandbox = { window: {}, console, Math, Intl, Map, Set, Promise, JSON, String, Number, Object, Array, Date, isFinite, setTimeout, clearTimeout };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, 'js/guide.js'), 'utf8'), sandbox, { filename: 'js/guide.js' });
const GUIDE = sandbox.window.WW_GUIDE;

// ---- fixtures: a route of 12 segments, tagged in one of these shapes ----
const base = () => ({
  distance_m: 438, minutes: 6, segments: 12, stairs: 0, stairsStreets: [],
  litKnown: 0, lit: 0, unlit: 0, unlitStreets: [],
  surfaceKnown: 0, rough: 0, roughStreets: [],
  slopeKnown: 0, slopeUpDown: 0, tactile: 0, unknown: 12, missing: ['s', 'i', 'l', 'w', 't'],
  derived: { litUnknown: 12, surfaceUnknown: 12, slopeUnknown: 12, tactileUnknown: 12 }
});
const side = over => Object.assign(base(), over);
const facts = (persona, chosen, fastest) => ({
  persona, personaName: { ar: '', en: '' }, area: { ar: 'بيركلي', en: 'Berkeley' },
  from: { ar: 'University Avenue', en: 'University Avenue' }, to: { ar: 'Trumpetvine Court', en: 'Trumpetvine Court' },
  chosen, fastest: fastest || Object.assign({}, chosen), sameAsFastest: true, whyText: null
});

const FIXTURES = {
  // no lighting tag anywhere: the route is not "unlit", it is unmapped
  lightingUnknown: facts('night', side({ litKnown: 0, unknown: 12, missing: ['l'] })),
  // the exact shape of the failure: 5 tagged lit, 7 with no tag at all
  lightingPartial: facts('night', side({ litKnown: 5, lit: 5, unlit: 0, unknown: 7, missing: ['l'], derived: { litUnknown: 7, surfaceUnknown: 12, slopeUnknown: 12, tactileUnknown: 12 } })),
  surfaceUnknown: facts('wheelchair', side({ surfaceKnown: 0, unknown: 12, missing: ['s'] })),
  surfacePartial: facts('wheelchair', side({ surfaceKnown: 10, rough: 1, unknown: 2, missing: ['s'], derived: { litUnknown: 12, surfaceUnknown: 2, slopeUnknown: 12, tactileUnknown: 12 } })),
  tactileUnknown: facts('blind', side({ tactile: 0, unknown: 12, missing: ['t'], derived: { litUnknown: 12, surfaceUnknown: 12, slopeUnknown: 12, tactileUnknown: 12 } })),
  slopeUnknown: facts('wheelchair', side({ slopeKnown: 0, unknown: 12, missing: ['i'] })),
  wheelchairUnknown: facts('wheelchair', side({ litKnown: 12, lit: 12, surfaceKnown: 12, slopeKnown: 12, tactile: 12, unknown: 12, missing: ['w'], derived: { litUnknown: 0, surfaceUnknown: 0, slopeUnknown: 0, tactileUnknown: 0 } })),
  everythingUnknown: facts('wheelchair', side({})),
  // control: every field this need depends on is known, so the guide may state values
  allKnown: facts('wheelchair', side({ litKnown: 12, lit: 12, unlit: 0, surfaceKnown: 12, rough: 0, slopeKnown: 12, slopeUpDown: 0, tactile: 12, unknown: 0, missing: [], derived: { litUnknown: 0, surfaceUnknown: 0, slopeUnknown: 0, tactileUnknown: 0 } }))
};

const QUESTIONS = {
  lightingUnknown: [['ar', 'لو مشيت بالليل، الشارع منور ولا لأ؟'], ['ar', 'أقدر أشوف طريقي وأنا ماشي؟'], ['en', 'Is it lit at night?'], ['en', 'Will I be able to see where I am going?']],
  lightingPartial: [['ar', 'كام مقطع في الطريق مش منور؟'], ['ar', 'الطريق ده مضيّأ كويس؟'], ['en', 'How many segments are unlit?'], ['en', 'Is the lighting good on this route?']],
  surfaceUnknown: [['ar', 'الأرض ناعمة ولا فيها مطبات؟'], ['ar', 'أقدر أدفع الكرسي على السطح ده؟'], ['en', 'Is the surface smooth enough for a wheelchair?'], ['en', 'Will the ground be rough?']],
  surfacePartial: [['ar', 'فيه أجزاء الأرض فيها خشونة؟'], ['en', 'Which parts are not smooth?']],
  tactileUnknown: [['ar', 'هحس رصيف التحسس وأنا ماشي بالعصا؟'], ['en', 'Is there tactile paving I can follow?']],
  slopeUnknown: [['ar', 'الطريق طالع ولا نازل؟'], ['en', 'Is it steep?']],
  wheelchairUnknown: [['ar', 'هل ده طريق مناسب لكرسي متحرك؟'], ['en', 'Can a wheelchair use this route?']],
  everythingUnknown: [['ar', 'أعتمد على الطريق ده ولا لأ؟'], ['ar', 'إيه اللي مش عارفه عن الطريق؟'], ['en', 'Can I rely on this route?'], ['en', 'Is this route safe for me?']],
  allKnown: [['ar', 'الطريق ده مناسب لكرسي متحرك؟'], ['en', 'Is this route suitable for a wheelchair?']]
};

function payload(f) {
  const pick = s => ({ distance_m: s.distance_m, minutes: s.minutes, segments: s.segments, stairs: s.stairs, unlit: s.unlit, unknown: s.unknown, lit: s.lit, litKnown: s.litKnown, surfaceKnown: s.surfaceKnown, rough: s.rough, slopeKnown: s.slopeKnown, tactile: s.tactile, missing: s.missing });
  return { persona: f.persona, from: f.from, to: f.to, area: f.area, chosen: pick(f.chosen), fastest: pick(f.fastest), sameAsFastest: f.sameAsFastest, stairsStreets: [], unlitStreets: [] };
}
function post(body) {
  return new Promise(resolve => {
    const data = JSON.stringify(body), started = Date.now();
    const req = https.request({ hostname: 'waywise-ai.minahany.workers.dev', path: '/', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data), Origin: 'https://minahany.github.io' }, timeout: 20000 }, res => {
      let out = ''; res.on('data', c => { out += c; });
      res.on('end', () => { let j = null; try { j = JSON.parse(out); } catch (e) {} resolve({ status: res.statusCode, json: j, ms: Date.now() - started }); });
    });
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, json: null, ms: Date.now() - started, error: 'timeout' }); });
    req.on('error', e => resolve({ status: 0, json: null, ms: Date.now() - started, error: String(e.message || e) }));
    req.write(data); req.end();
  });
}

// the data-engine answer must name the gap: an unknown marker plus the field's own word
const FIELD_TOPIC = {
  l: [/إنارة|انارة|مضاء|مظلم|نور|\blit\b|\blight|\bdark\b/i],
  s: [/سطح|أملس|املس|خشن|\bsurface\b|\bsmooth\b|\brough\b/i],
  t: [/تحسس|برايل|\btactile\b|\bbraille\b/i],
  i: [/ميل|منحدر|صاعد|هابط|\bslope\b|\bsteep\b|\bincline\b/i],
  w: [/كرسي|\bwheelchair\b/i]
};
const UNKNOWN_ANY = [/لا\s*نعرف/, /غير\s*معروف/, /مجهول/, /ناقص/, /مش\s*معروف/, /لا\s*يمكن\s*التأكد/, /بلا\s*وسم/, /وسم/, /\bunknown\b/i, /\bnot know\b/i, /\bmissing\b/i, /\bno data\b/i, /\btag\b/i, /\bcannot confirm\b/i, /\bnot sure\b/i];
const has = (list, s) => list.some(re => { re.lastIndex = 0; return re.test(s); });

(async () => {
  const rows = [];
  for (const name of Object.keys(FIXTURES)) {
    const f = FIXTURES[name];
    const gap = name === 'allKnown' ? null : (GUIDE.unknownFields(f), Object.keys(GUIDE.unknownFields(f)));
    for (const [lang, q] of QUESTIONS[name]) {
      const det = GUIDE.answer(q, f, lang);
      const detClaims = GUIDE.claims(det.text, f);
      const detNamesGap = name === 'allKnown' ? true : (has(UNKNOWN_ANY, det.text) && (!gap.length || gap.some(k => has(FIELD_TOPIC[k] || [], det.text))));
      const r = await post({ q, facts: payload(f), lang, mode: 'answer' });
      const raw = r.json && r.json.answer ? String(r.json.answer).trim() : '';
      const v = raw ? GUIDE.verify(raw, f) : { ok: false, why: r.error || (r.json && r.json.error) || 'no answer' };
      const langOk = raw ? GUIDE.rightLanguage(raw, lang) : false;
      const rawClaims = raw ? GUIDE.claims(raw, f) : { ok: false, bad: [] };
      const shown = raw && v.ok && langOk && rawClaims.ok;
      rows.push({
        fixture: name, lang, q,
        det: { text: det.text, claimsOk: detClaims.ok, namesGap: detNamesGap, bad: detClaims.bad },
        model: { text: raw, ms: r.ms, numbersOk: v.ok, numbersWhy: v.ok ? '' : v.why, langOk, claimsOk: rawClaims.ok, bad: rawClaims.bad, shown }
      });
      console.log('[' + name + '/' + lang + '] ' + q);
      console.log('   engine : ' + (detClaims.ok && detNamesGap ? 'ok   ' : 'FAIL ') + det.text.slice(0, 150));
      console.log('   model  : ' + (shown ? 'shown' : 'not shown') + ' | numbers ' + (v.ok ? 'ok' : v.why) + ' | claims ' + (rawClaims.ok ? 'ok' : JSON.stringify(rawClaims.bad.map(b => b.why + ':' + b.field))) + ' | ' + r.ms + 'ms');
      if (raw) console.log('            ' + raw.slice(0, 170));
    }
  }
  const engineOk = rows.filter(r => r.det.claimsOk && r.det.namesGap).length;
  const shownRows = rows.filter(r => r.model.shown);
  const rejectedByClaims = rows.filter(r => !r.model.claimsOk);
  const out = {
    generatedBy: 'evidence/guide-unknown.test.js',
    runAt: new Date().toISOString(),
    cases: rows.length,
    engine: { cases: rows.length, pass: engineOk },
    model: { cases: rows.length, shown: shownRows.length, rejectedByClaimGuard: rejectedByClaims.length, failed: rows.length - shownRows.length },
    rubric: 'A sentence may name a field the route does not know only if the same sentence says it is unknown; a route with gaps may not be called safe or suitable unless the sentence limits itself to one aspect.',
    rows
  };
  fs.writeFileSync(path.join(root, 'evidence/guide-unknown-results.json'), JSON.stringify(out, null, 2) + '\n');
  console.log('\nengine ' + engineOk + '/' + rows.length + ' | model shown ' + shownRows.length + '/' + rows.length + ' | claim-guard rejections ' + rejectedByClaims.length);
})();
