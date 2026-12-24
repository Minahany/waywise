/* An independent question set, written by someone other than the person who wrote the keyword lists.
   The 45 cases in evidence/guide.test.js were written by the same hand as the words in js/guide.js, so they prove
   the detector works on wording it was built for. This set was written by Gemini (چيچي) on 24 Dec 2026 from a
   prompt that named only the topics, never the vocabulary: 20 Arabic questions (Modern Standard and Egyptian
   colloquial, some without punctuation) and 20 English ones, casual and formal. The expected topic for each line was
   labelled by hand afterwards, without changing a single question.
   Run: node evidence/guide-independent.test.js    (writes evidence/guide-independent-results.json) */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const sandbox = { window: {}, console, Math, Intl, Map, Set, JSON, String, Number, Object, Array, Date, isFinite };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, 'js/guide.js'), 'utf8'), sandbox, { filename: 'js/guide.js' });
const GUIDE = sandbox.window.WW_GUIDE;

// [question, expected topic] — the questions are Gemini's, the labels are ours
const CASES = [
  ['في سلم في الطريق ولا كله ماشي عادي', 'stairs'],
  ['هل يوجد سلالم او درجات في هذا المسار؟', 'stairs'],
  ['ممكن امشي الطريق ده من غير ما اطلع او انزل اي سلم', 'stairs'],
  ['الشارع بالليل منور كويس ولا ضلمه', 'lighting'],
  ['هل الإضاءة كافية في المسار ده لو مشيت فيه متأخر بالليل؟', 'lighting'],
  ['الأرضية هنا متسفلته وحلوة ولا كلها حفر وبلاط مكسر', 'surface'],
  ['ما هي طبيعة سطح الطريق طوال المسار؟', 'surface'],
  ['فيه بلاط بارز للمكفوفين على الرصيف ولا لاء', 'tactile'],
  ['هل تتوفر أرضية مخصصة لتحسس العصا البيضاء في هذا المسار؟', 'tactile'],
  ['في مطلع جامد او نزلة حادة ممكن تتعبني في المشي', 'slope'],
  ['ما هو متوسط درجة انحدار الطريق وهل به مرتفعات شديدة؟', 'slope'],
  ['الطريق ده ياخد كام دقيقة مشي وبعيد قد إيه تقريبا', 'distance'],
  ['كم تبلغ المسافة الإجمالية لهذا المسار والزمن المتوقع للوصول؟', 'distance'],
  ['ايه الحاجات اللي لسه مش متوفرة عندك عن الطريق ده', 'unknown'],
  ['هل توجد أي تفاصيل أو بيانات مفقودة حول حالة الرصيف أو المعوقات؟', 'unknown'],
  ['انت ليه اخترت السكة دي بالذات ومشيتني منها', 'why'],
  ['ما هو السبب الرئيسي لاقتراح هذا المسار تحديدا؟', 'why'],
  ['الطريق ده بيفرق إيه عن أسرع طريق موجود في الخريطة', 'alternative'],
  ['بماذا يختلف هذا المسار عن الطريق الأسرع من حيث المسافة والوقت؟', 'alternative'],
  ['ينفع حد على كرسي متحرك يعدي من هنا لوحده من غير مساعدة', 'suitable'],
  ['are there any steps on this way or is it all flat', 'stairs'],
  ['Does this route include any stairs, staircases, or elevated footbridges?', 'stairs'],
  ['is it well lit at night or kinda sketchy', 'lighting'],
  ['How adequate is the street lighting along this path after dark?', 'lighting'],
  ["what's the pavement like, smooth or all cracked up", 'surface'],
  ['Is the walking surface paved, cobblestone, gravel, or uneven?', 'surface'],
  ['does it have those bumpy tiles at the crossings', 'tactile'],
  ['Is there tactile paving installed along the sidewalks and curb ramps?', 'tactile'],
  ['is it super steep anywhere', 'slope'],
  ['What is the elevation gain and maximum slope gradient of this route?', 'slope'],
  ['how far is this and how long will it take me to walk', 'distance'],
  ['What is the exact total distance and estimated walking duration for this path?', 'distance'],
  ['what details are you missing about this route', 'unknown'],
  ['Are there any gaps or unverified segments in the data for this path?', 'unknown'],
  ['why did you pick this way instead of another one', 'why'],
  ['What criteria were used to select this specific route?', 'why'],
  ['how is this different from the quickest way to get there', 'alternative'],
  ['In what ways does this option differ from the fastest available route?', 'alternative'],
  ['can someone in a wheelchair actually use this whole route', 'suitable'],
  ['would this be safe for a blind person using a white cane', 'suitable']
];

const rows = CASES.map(([q, want]) => {
  const got = GUIDE.detect(q);
  return { q, want, got: got || null, ok: got === want };
});
const correct = rows.filter(r => r.ok).length;
const byTopic = {};
rows.forEach(r => { byTopic[r.want] = byTopic[r.want] || { total: 0, ok: 0 }; byTopic[r.want].total++; if (r.ok) byTopic[r.want].ok++; });

// The first run of this set, before any word was added to js/guide.js. It is kept here because the second run is
// no longer an independent measure: the vocabulary was widened to cover the phrasing this set uses.
const FIRST_RUN = {
  runAt: '2026-12-24T12:45:20Z',
  correct: 33,
  total: 40,
  pct: 82.5,
  misses: [
    { q: 'ما هو متوسط درجة انحدار الطريق وهل به مرتفعات شديدة؟', want: 'slope', got: null },
    { q: 'ايه الحاجات اللي لسه مش متوفرة عندك عن الطريق ده', want: 'unknown', got: null },
    { q: 'هل توجد أي تفاصيل أو بيانات مفقودة حول حالة الرصيف أو المعوقات؟', want: 'unknown', got: 'surface' },
    { q: 'does it have those bumpy tiles at the crossings', want: 'tactile', got: null },
    { q: 'why did you pick this way instead of another one', want: 'why', got: 'alternative' },
    { q: 'What criteria were used to select this specific route?', want: 'why', got: null },
    { q: 'how is this different from the quickest way to get there', want: 'alternative', got: null }
  ]
};

const out = {
  generatedBy: 'evidence/guide-independent.test.js',
  runAt: new Date().toISOString(),
  firstRun: FIRST_RUN,
  heldOut: false,
  source: 'Gemini (چيچي), 24 Dec 2026, prompted with the topics only and not the vocabulary of js/guide.js',
  total: rows.length,
  correct,
  pct: Math.round(correct / rows.length * 1000) / 10,
  byTopic,
  misses: rows.filter(r => !r.ok),
  rows
};
fs.writeFileSync(path.join(root, 'evidence/guide-independent-results.json'), JSON.stringify(out, null, 2) + '\n');

console.log('independent set: ' + correct + '/' + rows.length + ' (' + out.pct + '%)');
Object.keys(byTopic).forEach(k => console.log('  ' + k + ': ' + byTopic[k].ok + '/' + byTopic[k].total));
rows.filter(r => !r.ok).forEach(r => console.log('  miss: "' + r.q + '" -> want ' + r.want + ', got ' + r.got));
