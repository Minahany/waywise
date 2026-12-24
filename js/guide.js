/* The route guide: answers a question about the route on screen from the route's own numbers.
   This file is the half of the guide that cannot invent anything. It reads a plain facts object (built by app.js
   from the same route the page draws), works out which of a small set of questions was asked, and writes the
   answer out of those facts alone. It runs with no network, so the guide still answers when the model is slow,
   down or out of quota.
   The other half (js/guide-ai.js) asks a model for the same answer in freer words, and every answer it returns
   is checked here by verify() before the page is allowed to show it.
   Language: Arabic is Modern Standard, matching the rest of the site. Numbers in Arabic use Arabic-Indic digits. */
(function () {
  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  const toAr = s => String(s).replace(/[0-9]/g, d => AR_DIGITS[+d]);
  const fmt = (n, lang) => (lang === 'ar' ? toAr(Math.round(n)) : String(Math.round(n)));

  // ---- counted nouns: Arabic gives one and two their own word, 3-10 take the plural, 11+ the singular ----
  const NOUNS = {
    seg: [['مقطع واحد', 'مقطعان', 'مقاطع', 'مقطعًا'], ['segment', 'segments']],
    stair: [['مقطع واحد فيه سلالم', 'مقطعان فيهما سلالم', 'مقاطع فيها سلالم', 'مقطعًا فيه سلالم'], ['segment with stairs', 'segments with stairs']],
    unlit: [['مقطع واحد غير مضاء', 'مقطعان غير مضاءين', 'مقاطع غير مضاءة', 'مقطعًا غير مضاء'], ['unlit segment', 'unlit segments']],
    rough: [['مقطع واحد غير أملس', 'مقطعان غير أملسيْن', 'مقاطع غير ملساء', 'مقطعًا غير أملس'], ['segment that is not smooth', 'segments that are not smooth']],
    tact: [['مقطع واحد فيه رصيف تحسس', 'مقطعان فيهما رصيف تحسس', 'مقاطع فيها رصيف تحسس', 'مقطعًا فيه رصيف تحسس'], ['segment with tactile paving', 'segments with tactile paving']],
    unk: [['مقطع واحد مجهول', 'مقطعان مجهولان', 'مقاطع مجهولة', 'مقطعًا مجهولًا'], ['unknown segment', 'unknown segments']],
    min: [['دقيقة واحدة', 'دقيقتان', 'دقائق', 'دقيقة'], ['minute', 'minutes']],
    m: [['متر واحد', 'مترين', 'أمتار', 'مترًا'], ['metre', 'metres']],
    lit: [['مقطع واحد مضاء', 'مقطعان مضاءان', 'مقاطع مضاءة', 'مقطعًا مضاء'], ['lit segment', 'lit segments']]
  };
  function count(n, key, lang) {
    const [ar, en] = NOUNS[key];
    if (lang === 'en') return n === 1 ? '1 ' + en[0] : n + ' ' + en[1];
    if (n === 1) return ar[0];
    if (n === 2) return ar[1];
    return fmt(n, 'ar') + ' ' + (n <= 10 ? ar[2] : ar[3]);
  }

  // ---- the question: which of the questions this guide knows was asked ----
  // Arabic is written with and without hamza, with ة or ه, with ى or ي, and with diacritics, and people type it
  // any of those ways. Everything is folded to one form before matching, so "إنارة" and "اناره" are one word.
  const fold = s => String(s || '').toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[\u060C\u061B\u061F\u066D\u06D4\u066B\u066C]/g, ' ') // Arabic comma, semicolon, question mark, star, full stop
    .replace(/[^\w\u0600-\u06FF\s]/g, ' ')
    .replace(/\s+/g, ' ').trim();

  // Each intent owns the words that ask for it. Words are matched on whole-word boundaries so "بلا" inside
  // "بلاط" does not count, and the longest matching word decides, so "غير مضاء" beats "مضاء".
  const INTENTS = [
    ['stairs', ['سلالم', 'سلم', 'درج', 'درجات', 'stairs', 'stair', 'steps']],
    ['tactile', ['رصيف تحسس', 'تحسس', 'برايل', 'بارز', 'ملموس', 'بلاط', 'tactile', 'braille', 'bumpy', 'tile', 'tiles']],
    ['lighting', ['اناره', 'مضاء', 'مضاءه', 'مضيا', 'مضيء', 'منور', 'نور', 'اضاءه', 'مظلم', 'معتم', 'لمبات', 'اشوف', 'شوف', 'see', 'lit', 'lighting', 'light', 'dark', 'unlit', 'visibility']],
    ['unknown', ['مجهول', 'مجهوله', 'مجهولين', 'معروف', 'معروفه', 'ناقص', 'ناقصه', 'معلومات', 'بيانات', 'عارف', 'عارفه', 'مفقود', 'مفقوده', 'متوفر', 'متوفره', 'unknown', 'missing', 'data', 'know', 'gap', 'gaps', 'unverified', 'incomplete']],
    ['surface', ['سطح', 'اسفلت', 'رصيف', 'مطبات', 'املس', 'ملساء', 'ناعم', 'ناعمه', 'خشن', 'خشونه', 'حفر', 'surface', 'smooth', 'pavement', 'rough']],
    ['slope', ['ميل', 'منحدر', 'منحدرات', 'انحدار', 'صاعد', 'هابط', 'طالع', 'نازل', 'طلع', 'نزله', 'slope', 'incline', 'steep', 'hill', 'gradient', 'elevation']],
    ['alternative', ['اسرع', 'بديل', 'اقصر', 'تاني', 'اخر', 'الفرق', 'بيفرق', 'يختلف', 'faster', 'fastest', 'quicker', 'quickest', 'alternative', 'other', 'instead', 'shorter', 'differ', 'different']],
    ['distance', ['مسافه', 'وقت', 'كام', 'دقيقه', 'دقايق', 'متر', 'امتار', 'بعيد', 'قريب', 'distance', 'time', 'how long', 'how far', 'metres', 'meters', 'minutes']],
    ['why', ['ليه', 'لماذا', 'ليش', 'السبب', 'سبب', 'افضل', 'احسن', 'ميزه', 'اختار', 'اخترت', 'why', 'better', 'reason', 'best', 'pick', 'picked', 'choose', 'chose', 'select', 'selected', 'criteria', 'decided']],
    ['suitable', ['ينفع', 'يصلح', 'تصلح', 'نفع', 'مناسب', 'مناسبه', 'اقدر', 'امشي', 'استخدم', 'امن', 'امنه', 'اعتمد', 'اتكل', 'اثق', 'اضمن', 'خطر', 'مشكله', 'مشاكل', 'suitable', 'ok', 'okay', 'safe', 'can i', 'usable', 'wheelchair', 'rely', 'trust', 'depend']]
  ];

  // Arabic glues its definite article and its prepositions onto the word: السطح، بالطريق، للكرسي. Each token is
  // compared with those prefixes stripped, so "السطح" answers the word "سطح" without a list of every form.
  const stripPrefix = w => w.replace(/^(وال|بال|فال|كال|لل|ال|و|ب|ف|ك)/, '');

  function detect(question) {
    const q = fold(question);
    if (!q) return null;
    const tokens = q.split(' '), bare = tokens.map(stripPrefix);
    const hasToken = f => tokens.indexOf(f) >= 0 || bare.indexOf(f) >= 0;
    const score = {};
    INTENTS.forEach(([intent, words]) => {
      let n = 0;
      words.forEach(w => {
        const fw = fold(w);
        if (!fw) return;
        if (fw.indexOf(' ') >= 0) { if (q.indexOf(fw) >= 0) n += 4; return; } // a phrase beats a word
        const f = stripPrefix(fw);
        if (hasToken(f)) n += 2;
        else if (f.length >= 4 && bare.some(x => x.length > f.length && x.indexOf(f) >= 0)) n += 1; // a stem inside a longer form
      });
      if (n) score[intent] = n;
    });
    const intents = Object.keys(score);
    if (!intents.length) return null;
    const top = Math.max.apply(null, intents.map(k => score[k]));
    const winners = intents.filter(k => score[k] === top);
    // "why is it not the fastest?" carries both a why-word and a comparison; the why answer already compares the
    // two routes, so a tie between the two is settled in favour of the question about the reason
    if (winners.indexOf('why') >= 0 && winners.indexOf('alternative') >= 0) return 'why';
    return INTENTS.map(x => x[0]).filter(i => winners.indexOf(i) >= 0)[0];
  }

  // ---- answers, built only out of the facts ----
  const t = (lang, ar, en) => (lang === 'en' ? en : ar);
  const list = (items, lang) => items.filter(Boolean).join(lang === 'en' ? ', ' : '، ');
  const FIELD_AR = { s: 'السطح', i: 'الميل', l: 'الإنارة', w: 'مناسب للكرسي', t: 'رصيف التحسس' };
  const FIELD_EN = { s: 'surface', i: 'slope', l: 'lighting', w: 'wheelchair access', t: 'tactile paving' };
  const fields = (keys, lang) => list((keys || []).map(k => (lang === 'en' ? FIELD_EN[k] : FIELD_AR[k])), lang);

  function names(arr, lang) { return list((arr || []).map(x => (lang === 'en' ? x.en : x.ar)), lang); }

  function distanceLine(f, lang) {
    const c = f.chosen;
    return t(lang,
      'المسافة ' + count(c.distance_m, 'm', 'ar') + '، أي نحو ' + count(c.minutes, 'min', 'ar') + ' مشي على سرعة ١٫٣ م/ث.',
      'The route is ' + count(c.distance_m, 'm', 'en') + ', about ' + count(c.minutes, 'min', 'en') + ' of walking at 1.3 m/s.');
  }

  // what a route of this shape means for this need, said as a verdict on the data and never as a promise of safety
  function verdict(f, lang) {
    const c = f.chosen, p = f.persona;
    if (c.stairs > 0) {
      if (p === 'wheelchair' || p === 'child') {
        return t(lang,
          'لا يصلح هذا الطريق لك: فيه ' + count(c.stairs, 'stair', 'ar') + '، والسلالم غير قابلة للمرور على الكرسي المتحرك ولا مع عربة طفل.',
          'This route does not work for you: it has ' + count(c.stairs, 'stair', 'en') + ', and stairs cannot be passed with a wheelchair or a stroller.');
      }
      return t(lang,
        'على هذا الطريق ' + count(c.stairs, 'stair', 'ar') + '. السلالم ليست مستحيلة على الماشي بالعصا في حسابنا، لكنها مكلفة جدًا، فمررنا بها لأنه لا يوجد بديل قريب.',
        'This route has ' + count(c.stairs, 'stair', 'en') + '. Stairs are not impassable for a cane user in our model, only very expensive, so the route takes them when there is no close alternative.');
    }
    if (c.unknown === 0) {
      return t(lang,
        'في البيانات المتاحة، كل مقاطع الطريق (' + count(c.segments, 'seg', 'ar') + ') معروفة لهذا الاحتياج: لا سلالم، ولا معلومة ناقصة تسألها هذه الحاجة. هذا ما تقوله البيانات، لا أكثر.',
        'In the available data every segment of this route (' + count(c.segments, 'seg', 'en') + ') is known for this need: no stairs, and nothing this need asks for is missing. That is what the data says, and no more.');
    }
    const all = c.unknown === c.segments;
    const ar = all
      ? 'لا نعرف ما يكفي عن هذا الطريق: مقاطعه كلها (' + fmt(c.segments, 'ar') + ') تنقصها معلومات يحتاجها هذا الاحتياج (' + fields(c.missing, 'ar') + '). ولا نعدّ المقطع المجهول آمنًا.'
      : 'نعرف بعض الطريق وليس كله: ' + count(c.unknown, 'unk', 'ar') + ' من ' + fmt(c.segments, 'ar') + ' تنقصها معلومة يحتاجها هذا الاحتياج (' + fields(c.missing, 'ar') + '). ولا نعدّ المقطع المجهول آمنًا.';
    const en = all
      ? 'We do not know enough about this route: every one of its ' + count(c.segments, 'seg', 'en') + ' is missing facts this need depends on (' + fields(c.missing, 'en') + '). We never count an unknown segment as safe.'
      : 'We know part of this route, not all of it: ' + count(c.unknown, 'unk', 'en') + ' of its ' + count(c.segments, 'seg', 'en') + ' are missing a fact this need depends on (' + fields(c.missing, 'en') + '). We never count an unknown segment as safe.';
    return t(lang, ar, en);
  }

  // a count that may be zero: "no segment is lit" reads better than "0 segments are lit", and in Arabic a lone
  // zero numeral reads as a dot, so a zero is always said in words.
  const nz = (n, key, lang, zeroAr, zeroEn) => (n ? count(n, key, lang) : t(lang, zeroAr, zeroEn));

  const ANSWERS = {
    suitable: (f, lang) => [verdict(f, lang), distanceLine(f, lang)].join(' '),

    stairs: (f, lang) => {
      const c = f.chosen;
      if (c.stairs === 0) {
        return t(lang,
          'لا سلالم على هذا الطريق في البيانات المتاحة (' + count(c.segments, 'seg', 'ar') + ').' + (f.persona === 'wheelchair' || f.persona === 'child' ? ' والسلالم هي ما يمنع الكرسي المتحرك وعربة الطفل، فغيابها لا يعني أن الطريق مناسب من كل ناحية.' : ''),
          'No stairs on this route in the available data (' + count(c.segments, 'seg', 'en') + ').' + (f.persona === 'wheelchair' || f.persona === 'child' ? ' Stairs are what blocks a wheelchair or a stroller, so their absence is not the whole answer.' : ''));
      }
      return t(lang,
        'على هذا الطريق ' + count(c.stairs, 'stair', 'ar') + (c.stairsStreets && c.stairsStreets.length ? ': ' + names(c.stairsStreets, 'ar') : '') + '.',
        'This route has ' + count(c.stairs, 'stair', 'en') + (c.stairsStreets && c.stairsStreets.length ? ': ' + names(c.stairsStreets, 'en') : '') + '.');
    },

    lighting: (f, lang) => {
      const c = f.chosen;
      if (!c.litKnown) {
        return t(lang,
          'لا نعرف إنارة أي مقطع على هذا الطريق (' + count(c.segments, 'seg', 'ar') + '). المجهول هنا احتمال خطر، وليس بالضرورة مظلمًا.',
          'We do not know the lighting on any segment of this route (' + count(c.segments, 'seg', 'en') + '). Unknown here is a possible hazard, not necessarily darkness.');
      }
      return t(lang,
        'الإنارة معروفة على ' + fmt(c.litKnown, 'ar') + ' من ' + count(c.segments, 'seg', 'ar') + ': ' +
        nz(c.lit, 'lit', 'ar', 'لا مقطع مضاء', '') + ' و' + nz(c.unlit, 'unlit', 'ar', 'لا مقطع غير مضاء', '') + '.' +
        (c.unlitStreets && c.unlitStreets.length ? ' غير المضاءة: ' + names(c.unlitStreets, 'ar') + '.' : '') +
        (c.derived.litUnknown ? ' والباقي (' + count(c.derived.litUnknown, 'seg', 'ar') + ') لا نعرف إنارته.' : ''),
        'Lighting is known on ' + c.litKnown + ' of ' + count(c.segments, 'seg', 'en') + ': ' +
        (c.lit ? count(c.lit, 'lit', 'en') : 'none lit') + ', ' + (c.unlit ? count(c.unlit, 'unlit', 'en') : 'none tagged unlit') + '.' +
        (c.unlitStreets && c.unlitStreets.length ? ' The unlit ones: ' + names(c.unlitStreets, 'en') + '.' : '') +
        (c.derived.litUnknown ? ' The remaining ' + count(c.derived.litUnknown, 'seg', 'en') + ' have no lighting tag.' : ''));
    },

    surface: (f, lang) => {
      const c = f.chosen;
      if (!c.surfaceKnown) {
        return t(lang,
          'لا نعرف سطح أي مقطع على هذا الطريق (' + count(c.segments, 'seg', 'ar') + ')، ولا نعدّ السطح المجهول أملس.',
          'We do not know the surface of any segment on this route (' + count(c.segments, 'seg', 'en') + '), and we never treat an unknown surface as smooth.');
      }
      return t(lang,
        'السطح موسوم على ' + fmt(c.surfaceKnown, 'ar') + ' من ' + count(c.segments, 'seg', 'ar') + '، ومنه ' + nz(c.rough, 'rough', 'ar', 'لا شيء غير أملس', '') + '.' +
        (c.roughStreets && c.roughStreets.length ? ' غير الملساء: ' + names(c.roughStreets, 'ar') + '.' : '') +
        (c.derived.surfaceUnknown ? ' و' + count(c.derived.surfaceUnknown, 'seg', 'ar') + ' بلا وسم سطح.' : ''),
        'The surface is tagged on ' + c.surfaceKnown + ' of ' + count(c.segments, 'seg', 'en') + ', and ' + nz(c.rough, 'rough', 'en', '', 'none of them is rough') + '.' +
        (c.roughStreets && c.roughStreets.length ? ' Not smooth: ' + names(c.roughStreets, 'en') + '.' : '') +
        (c.derived.surfaceUnknown ? ' ' + count(c.derived.surfaceUnknown, 'seg', 'en') + ' carry no surface tag.' : ''));
    },

    tactile: (f, lang) => {
      const c = f.chosen;
      return t(lang,
        (c.tactile ? 'على هذا الطريق ' + count(c.tactile, 'tact', 'ar') + '.' : 'لا مقطع على هذا الطريق موسوم بوجود رصيف تحسس.') +
        (c.derived.tactileUnknown ? ' و' + count(c.derived.tactileUnknown, 'seg', 'ar') + ' بلا وسم رصيف تحسس، فلا نعرف هل الرصيف موجود أم لا.' : '') +
        ' والفرق بين غير الموسوم وغير الموجود فرق كبير.',
        (c.tactile ? 'This route has ' + count(c.tactile, 'tact', 'en') + '.' : 'No segment on this route is tagged with tactile paving.') +
        (c.derived.tactileUnknown ? ' ' + count(c.derived.tactileUnknown, 'seg', 'en') + ' carry no tactile tag, so we do not know whether the paving is there.' : '') +
        ' Not tagged and not there are two different things.');
    },

    slope: (f, lang) => {
      const c = f.chosen;
      if (!c.slopeKnown) {
        return t(lang,
          'لا نعرف ميل أي مقطع على هذا الطريق. ولهذا لا نستطيع أن نقول إنه سهل على الكرسي المتحرك، ولا أن نقول إنه صعب.',
          'We do not know the slope of any segment on this route, so we cannot call it easy for a wheelchair, nor call it hard.');
      }
      return t(lang,
        'الميل موسوم على ' + fmt(c.slopeKnown, 'ar') + ' من ' + count(c.segments, 'seg', 'ar') + '، ومنها ' + nz(c.slopeUpDown, 'seg', 'ar', 'لا شيء', '') + ' صاعد أو هابط.' +
        (c.derived.slopeUnknown ? ' و' + count(c.derived.slopeUnknown, 'seg', 'ar') + ' بلا وسم ميل.' : ''),
        'Slope is tagged on ' + c.slopeKnown + ' of ' + count(c.segments, 'seg', 'en') + ', and ' + nz(c.slopeUpDown, 'seg', 'en', '', 'none of them') + ' go up or down.' +
        (c.derived.slopeUnknown ? ' ' + count(c.derived.slopeUnknown, 'seg', 'en') + ' carry no slope tag.' : ''));
    },

    unknown: (f, lang) => {
      const c = f.chosen;
      if (!c.unknown) {
        return t(lang,
          'لا شيء ناقص لهذا الاحتياج على هذا الطريق: ' + count(c.segments, 'seg', 'ar') + '، وكل معلومة تحتاجها هذه الحاجة موجودة.',
          'Nothing is missing for this need on this route: ' + count(c.segments, 'seg', 'en') + ', and every fact this need depends on is there.');
      }
      if (c.unknown === c.segments) {
        return t(lang,
          'لا نعرف شيئًا عن مقاطع هذا الطريق الـ' + fmt(c.segments, 'ar') + ' كما يحتاجها احتياجك. المعلومات الناقصة: ' + fields(c.missing, 'ar') + '. والمقطع المجهول احتمال خطر عندنا، لا شهادة سلامة.',
          'We know nothing about the segments of this route (' + count(c.segments, 'seg', 'en') + ') as far as your need goes. Missing: ' + fields(c.missing, 'en') + '. An unknown segment is a possible hazard here, not a clean bill of health.');
      }
      return t(lang,
        'لا نعرف ' + count(c.unknown, 'unk', 'ar') + ' من ' + fmt(c.segments, 'ar') + ' على هذا الطريق. المعلومات الناقصة: ' + fields(c.missing, 'ar') + '. والمقطع المجهول احتمال خطر عندنا، لا شهادة سلامة.',
        'We do not know ' + count(c.unknown, 'unk', 'en') + ' of ' + count(c.segments, 'seg', 'en') + ' on this route. Missing: ' + fields(c.missing, 'en') + '. An unknown segment is a possible hazard here, not a clean bill of health.');
    },

    distance: (f, lang) => {
      const a = f.fastest;
      if (f.sameAsFastest) return distanceLine(f, lang) + ' ' + t(lang, 'وهو نفسه الطريق الأسرع.', 'It is the fastest route too.');
      return distanceLine(f, lang) + ' ' + t(lang,
        'والأسرع ' + count(a.distance_m, 'm', 'ar') + ' في نحو ' + count(a.minutes, 'min', 'ar') + '.',
        'The fastest is ' + count(a.distance_m, 'm', 'en') + ' in about ' + count(a.minutes, 'min', 'en') + '.');
    },

    // the sentence app.js already writes for the route panel, reused so the guide and the page cannot disagree;
    // when the page has not supplied one, the comparison is built here from the two routes
    why: (f, lang) => (f.whyText ? (lang === 'en' ? f.whyText.en : f.whyText.ar) : ANSWERS.alternative(f, lang)),

    alternative: (f, lang) => {
      const a = f.fastest, c = f.chosen;
      if (f.sameAsFastest) {
        return t(lang,
          'الطريق الأسرع هو نفسه الطريق المختار لك في البيانات المتاحة، فلم نغيّره. لا يوجد بديل أقصر يختلف في شيء يهم احتياجك.',
          'The fastest route is the one chosen for you in the available data, so we did not change it. There is no shorter alternative that differs in anything your need cares about.');
      }
      const bits = (s, lang2) => [
        s.stairs ? (lang2 === 'en' ? 'with ' + count(s.stairs, 'stair', 'en') : 'وفيه ' + count(s.stairs, 'stair', 'ar')) : '',
        s.unlit ? (lang2 === 'en' ? 'including ' + count(s.unlit, 'unlit', 'en') : 'ومنه ' + count(s.unlit, 'unlit', 'ar')) : '',
        s.unknown ? (lang2 === 'en' ? 'and ' + count(s.unknown, 'unk', 'en') : 'و' + count(s.unknown, 'unk', 'ar')) : ''
      ].filter(Boolean);
      const arB = bits(a, 'ar'), enB = bits(a, 'en');
      return t(lang,
        'الطريق الأسرع ' + count(a.distance_m, 'm', 'ar') + ' في نحو ' + count(a.minutes, 'min', 'ar') + (arB.length ? '، ' + list(arB, 'ar') : '') + '. ' +
        'والمختار لك ' + count(c.distance_m, 'm', 'ar') + ' في نحو ' + count(c.minutes, 'min', 'ar') + (c.unknown ? '، وفيه ' + count(c.unknown, 'unk', 'ar') : '') + '.',
        'The fastest route is ' + count(a.distance_m, 'm', 'en') + ' in about ' + count(a.minutes, 'min', 'en') + (enB.length ? ', ' + list(enB, 'en') : '') + '. ' +
        'The one chosen for you is ' + count(c.distance_m, 'm', 'en') + ' in about ' + count(c.minutes, 'min', 'en') + (c.unknown ? ', with ' + count(c.unknown, 'unk', 'en') : '') + '.');
    }
  };

  // the one answer for a question this guide does not recognise: say so, and say what it can answer
  function fallback(lang) {
    return t(lang,
      'لم أفهم السؤال. أستطيع أن أجيب عن: السلالم، والإنارة، والسطح، ورصيف التحسس، والميل، والمسافة والوقت، والمعلومات الناقصة، وسبب اختيار هذا الطريق.',
      'I did not understand the question. I can answer about: stairs, lighting, surface, tactile paving, slope, distance and time, missing facts, and why this route was chosen.');
  }
  function greeting(lang, f) {
    return t(lang,
      'أنا دليل Waywise. أجيب من بيانات هذا الطريق نفسها، ولا أخمّن. ' + (f ? 'اسألني عن السلالم أو الإنارة أو المعلومات الناقصة.' : ''),
      'I am the Waywise guide. I answer from this route\'s own data, and I do not guess. ' + (f ? 'Ask me about stairs, lighting or missing facts.' : ''));
  }

  // the opening paragraph of the panel: the verdict and the two numbers that matter for this need
  function briefing(f, lang) {
    const c = f.chosen;
    const lead = verdict(f, lang);
    const tail = t(lang,
      'المسافة ' + count(c.distance_m, 'm', 'ar') + '، ونحو ' + count(c.minutes, 'min', 'ar') + ' مشي.' +
      (c.unknown ? ' و' + count(c.unknown, 'unk', 'ar') + ' تحتاج معلومة ناقصة.' : ''),
      count(c.distance_m, 'm', 'en') + ', about ' + count(c.minutes, 'min', 'en') + ' of walking.' +
      (c.unknown ? ' ' + count(c.unknown, 'unk', 'en') + ' to check before you go.' : ''));
    return lead + ' ' + tail;
  }

  // ---- the questions offered as buttons, chosen for the need that is walking ----
  const CHIPS = {
    wheelchair: [['suitable', 'هل يصلح لكرسي متحرك؟', 'Does it work for a wheelchair?'], ['stairs', 'هل به سلالم؟', 'Any stairs?'], ['surface', 'ما نوع السطح؟', 'What is the surface?'], ['slope', 'ماذا عن الميل؟', 'What about the slope?'], ['unknown', 'ما المعلومات غير المعروفة؟', 'What is unknown?']],
    blind: [['suitable', 'هل يصلح للمشي بالعصا؟', 'Does it work with a cane?'], ['stairs', 'هل به سلالم؟', 'Any stairs?'], ['tactile', 'هل به رصيف تحسس؟', 'Tactile paving?'], ['surface', 'ما نوع السطح؟', 'What is the surface?'], ['unknown', 'ما المعلومات غير المعروفة؟', 'What is unknown?']],
    night: [['suitable', 'هل يصلح للمشي ليلًا؟', 'Is it OK at night?'], ['lighting', 'هل الشوارع مضاءة؟', 'Is it lit?'], ['distance', 'كم المسافة والوقت؟', 'How far, how long?'], ['unknown', 'ما المعلومات غير المعروفة؟', 'What is unknown?']],
    child: [['suitable', 'هل يصلح مع عربة طفل؟', 'Does it work with a stroller?'], ['stairs', 'هل به سلالم؟', 'Any stairs?'], ['lighting', 'هل الشوارع مضاءة؟', 'Is it lit?'], ['surface', 'ما نوع السطح؟', 'What is the surface?']]
  };
  function chips(f, lang) {
    const base = CHIPS[f.persona] || CHIPS.wheelchair;
    const extra = [['why', 'لماذا اختير هذا الطريق؟', 'Why this route?']];
    const alt = f.sameAsFastest ? [] : [['alternative', 'ما الفرق عن الأسرع؟', 'How is it different from the fastest?']];
    return base.concat(extra, alt).map(([intent, ar, en]) => ({ intent, q: lang === 'en' ? en : ar }));
  }

  // ---- the guard: an answer written by a model is only shown if everything it says checks out ----
  // Every number in the answer must be a number of this route, and every quoted name must be a street on it.
  // A model that adds a number we never gave it, or invents a street, is caught here and its answer dropped.
  const norm = s => String(s || '').replace(/[٠-٩]/g, d => String(AR_DIGITS.indexOf(d))).replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  function allowedNumbers(f) {
    const out = new Set();
    const add = v => { if (typeof v === 'number' && isFinite(v)) { out.add(String(Math.round(v))); out.add(String(Math.floor(v))); } };
    const walk = o => { if (!o || typeof o !== 'object') return; Object.keys(o).forEach(k => { const v = o[k]; if (typeof v === 'number') add(v); else if (Array.isArray(v)) v.forEach(x => (typeof x === 'number' ? add(x) : walk(x))); else if (v && typeof v === 'object') walk(v); }); };
    walk(f);
    ['1', '2', '3'].forEach(n => out.add(n)); // small counts a sentence may need ("two streets"), never a route fact
    return out;
  }
  function allowedNames(f) {
    const set = new Set();
    const put = o => { if (!o) return; if (typeof o === 'string') { set.add(fold(o)); return; } if (o.ar) set.add(fold(o.ar)); if (o.en) set.add(fold(o.en)); };
    [f.from, f.to].forEach(put);
    ['stairsStreets', 'unlitStreets', 'roughStreets'].forEach(k => (f.chosen[k] || []).forEach(put));
    return set;
  }
  function verify(text, f) {
    const s = String(text || '').trim();
    if (!s) return { ok: false, why: 'empty' };
    if (s.length > 700) return { ok: false, why: 'tooLong' };
    if (/[*#`]|https?:\/\/|<\/?[a-z]/i.test(s)) return { ok: false, why: 'markup' };
    if (/\bas an ai\b|\bI cannot\b|كذكاء اصطناعي/i.test(s)) return { ok: false, why: 'meta' };
    const nums = allowedNumbers(f);
    const found = norm(s).match(/\d+/g) || [];
    for (const n of found) if (!nums.has(n)) return { ok: false, why: 'number:' + n };
    const quoted = [];
    const re = /[«"“]([^»"”]{2,60})[»"”]/g;
    let m;
    while ((m = re.exec(s))) quoted.push(m[1]);
    const names = allowedNames(f);
    for (const q of quoted) if (!names.has(fold(q))) return { ok: false, why: 'name:' + q };
    return { ok: true };
  }

  // ---- the second guard: a missing tag must never become a condition, and a gap must never become a pass ----
  // The number guard above catches an invented number. It cannot catch the failure that matters most for this
  // project: turning "7 segments carry no lighting tag" into "7 unlit segments", or a route whose surface is
  // unmapped into "a smooth route". So each sentence is read on its own. A sentence that says what a field's value
  // is, when the route does not have that value, is a claim the data cannot support; so is a sentence that calls
  // the route safe or suitable while facts are missing, unless it says plainly that it only speaks for one aspect.
  // Each entry is a value a sentence can assert, and the test for whether this route actually carries it. A claim
  // about a value the route does not have is exactly the failure this guard exists for: "7 unlit segments" when the
  // truth is "7 segments with no lighting tag" fails here because unlit is 0, while "1 segment that is not smooth"
  // passes because the route does carry one rough segment.
  const VALUE_WORDS = {
    l: [
      { ar: [/غير\s*مضاء/g], en: [/\bunlit\b/g], has: c => c.unlit > 0 },
      { ar: [/(?<!غير\s*)مضاء/g], en: [/(?<!un)\blit\b/g], has: c => c.lit > 0 },
      { ar: [/مظلم/g], en: [/\bdark\b/g], has: c => c.unlit > 0 }
    ],
    s: [
      { ar: [/أملس|املس/g], en: [/\bsmooth\b/g], has: c => c.surfaceKnown - c.rough > 0 },
      { ar: [/خشن/g], en: [/\brough\b|\buneven\b/g], has: c => c.rough > 0 }
    ],
    t: [{ ar: [/تحسس|برايل/g], en: [/\btactile\b|\bbraille\b/g], has: c => c.tactile > 0 }],
    i: [{ ar: [/ميل|منحدر|صاعد|هابط/g], en: [/\bslope\b|\bsteep\b|\bincline\b|\buphill\b|\bdownhill\b/g], has: c => c.slopeKnown > 0 }],
    w: [{ ar: [/(?:مناسب|صالح|مهيأ)\s*(?:ل|لل)\s*كرسي|ينفع\s*للكرسي/g], en: [/wheelchair[- ]accessible/gi, /suitable for a wheelchair/gi, /works for a wheelchair/gi], has: c => (c.missing || []).indexOf('w') < 0 }]
  };
  const UNKNOWN_WORDS = [
    /لا\s*نعرف/g, /لا\s*تعرف/g, /غير\s*معروف/g, /غير\s*معروفة/g, /مجهول/g, /ناقص/g, /ناقصة/g, /لا\s*يمكن\s*التأكد/g, /لم\s*نتحقق/g, /مش\s*معروف/g, /مش\s*متأكد/g,
    /بلا\s*وسم/g, /دون\s*وسم/g, /غير\s*موسوم/g, /موسوم/g, /بلا\s*بيانات/g,
    /\bunknown\b/gi, /\bnot know\b/gi, /\bdon'?t know\b/gi, /\bmissing\b/gi, /\bno data\b/gi, /\bnot tagged\b/gi, /\btagged\b/gi, /\bno tag\b/gi, /\bcannot confirm\b/gi, /\bcan'?t confirm\b/gi, /\bnot sure\b/gi, /\bunverified\b/gi
  ];
  const NEGATIONS = [/لا\s/, /ليس/, /ليست/, /دون\s/, /بلا\s/, /لم\s/, /مش\s/, /\bnot\b/gi, /\bno\b/gi, /\bnever\b/gi, /\bwithout\b/gi, /\bcannot\b/gi, /\bcan'?t\b/gi];
  const QUALIFIERS = [/من\s*هذه\s*الناحية/, /من\s*ناحية/, /من\s*حيث/, /لا\s*سلالم/, /in that respect/gi, /on that count/gi, /no stairs/gi, /for stairs/gi, /as far as stairs/gi];
  const POSITIVE = { ar: [/ينفع/g, /مناسب/g, /آمن|امن/g, /صالح/g, /ممكن\s*تمشي/g, /تقدر\s*تمشي/g], en: [/\bsuitable\b/gi, /\bsafe\b/gi, /\busable\b/gi, /\bworks for you\b/gi, /\byou can use\b/gi] };
  const sentences = text => String(text || '').split(/[.!?؟\n]+/).map(x => x.trim()).filter(Boolean);
  const any = (list, s) => list.some(re => { re.lastIndex = 0; return re.test(s); });
  // where a value is named, so the words just before it can be read: "no unlit segment" negates the value, "7 unlit
  // segments" asserts it
  const at = (list, s) => { for (const re of list) { re.lastIndex = 0; const m = re.exec(s); if (m) return m.index; } return -1; };
  const NEG_BEFORE = [/(^|\s)(لا|ولا|ليس|ليست|بلا|دون|لم|مش)\s/, /\b(no|none|not|never|without|zero)\b/i];

  // which fields the route does not fully know, for this need
  function unknownFields(f) {
    const c = f.chosen || {}, out = {};
    if (c.litKnown < c.segments) out.l = true;
    if (c.surfaceKnown < c.segments) out.s = true;
    if (c.slopeKnown < c.segments) out.i = true;
    if ((c.tactile || 0) < c.segments) out.t = true;
    if ((c.missing || []).indexOf('w') >= 0) out.w = true;
    return out;
  }

  function claims(text, f) {
    if (!f || !f.chosen) return { ok: true, bad: [] };
    const miss = unknownFields(f), bad = [];
    const c = f.chosen || {};
    sentences(text).forEach(sentence => {
      const knows = any(UNKNOWN_WORDS, sentence);
      Object.keys(VALUE_WORDS).forEach(k => {
        VALUE_WORDS[k].forEach(v => {
          let i = at(v.ar, sentence);
          if (i < 0) i = at(v.en, sentence);
          if (i < 0) return;
          if (v.has(c)) return;                       // the route carries this value, so saying it is not a guess
          if (knows) return;                          // the sentence says the fact is unknown, so it is not asserting it
          const before = sentence.slice(Math.max(0, i - 18), i);
          if (any(NEG_BEFORE, before)) return;        // "no unlit segment" names the value to deny it
          bad.push({ field: k, why: 'value-without-data', sentence: sentence.slice(0, 120) });
        });
      });
      // "it is safe" / "it works for you" while something this need depends on is missing
      const gaps = Object.keys(miss).length > 0;
      if (gaps && (any(POSITIVE.ar, sentence) || any(POSITIVE.en, sentence))) {
        const qualified = any(QUALIFIERS, sentence);
        const negated = any(NEGATIONS, sentence);
        if (!knows && !qualified && !negated) bad.push({ field: 'verdict', why: 'passability-without-unknown', sentence: sentence.slice(0, 120) });
      }
    });
    return { ok: bad.length === 0, bad };
  }

  // A language check, so a model that answers in English on the Arabic page is caught before it is read out.
  const arabicShare = s => { const letters = String(s).match(/[\u0600-\u06FF]/g) || []; return letters.length / Math.max(1, String(s).replace(/\s/g, '').length); };
  function rightLanguage(text, lang) {
    const share = arabicShare(text);
    return lang === 'ar' ? share > 0.5 : share < 0.1;
  }

  function answer(question, f, lang) {
    lang = lang === 'en' ? 'en' : 'ar';
    const intent = detect(question);
    if (!intent || !ANSWERS[intent] || !f) return { intent: 'fallback', text: f ? fallback(lang) : greeting(lang), grounded: true };
    let text;
    try { text = ANSWERS[intent](f, lang); } catch (e) { return { intent: 'fallback', text: fallback(lang), grounded: true }; }
    return { intent, text, grounded: true };
  }

  // ---- the facts: one place that turns the route on screen into the numbers every answer is built from ----
  // app.js calls this with the two routes it already computed, so the guide and the page read the same objects.
  // The tag predicates come from js/routing.js, which is the only place that decides what a tag means.
  function facts(o) {
    const R = window.WW_ROUTE;
    const nameOf = o.nameOf || (w => w.name || '');
    const minutes = len => Math.max(1, Math.ceil(len / 78)); // 78 m a minute, the walking speed the site prints
    const uniq = edges => [...new Map(edges.map(e => [e.way.id, e.way])).values()];
    const side = (edges, persona) => {
      const ways = uniq(edges), tags = ways.map(w => R.effectiveTags(w, o.contributions || [])), len = edges.reduce((s, e) => s + e.length, 0);
      const pick = f => {
        const out = [];
        ways.forEach((w, i) => { if (w.name && nameOf(w) && f(tags[i], w)) out.push({ ar: nameOf(w), en: nameOf(w) }); });
        return out;
      };
      const missing = [];
      tags.forEach(t => R.missingFields(t, persona).forEach(k => { if (missing.indexOf(k) < 0) missing.push(k); }));
      const order = ['s', 'i', 'l', 'w', 't'];
      return {
        distance_m: Math.round(len), minutes: minutes(len), segments: ways.length,
        stairs: ways.filter((w, i) => R.hasSteps(w, tags[i])).length,
        stairsStreets: pick((t, w) => R.hasSteps(w, t)),
        litKnown: tags.filter(t => t.l).length, lit: tags.filter(t => t.l === 'yes').length, unlit: tags.filter(t => t.l === 'no').length,
        unlitStreets: pick(t => t.l === 'no'),
        surfaceKnown: tags.filter(t => t.s).length, rough: tags.filter(t => t.s && !R.SMOOTH.has(t.s)).length,
        roughStreets: pick(t => t.s && !R.SMOOTH.has(t.s)),
        slopeKnown: tags.filter(t => t.i).length, slopeUpDown: tags.filter(t => t.i && ['up', 'down', 'steep'].indexOf(t.i) >= 0).length,
        tactile: tags.filter(t => t.t === 'yes').length,
        unknown: tags.filter(t => R.isUnknown(t, persona)).length,
        missing: order.filter(k => missing.indexOf(k) >= 0),
        // the numbers the answers derive from the counts above, kept here so that the guard allows them too:
        // anything a sentence may say is a number of this object, and nothing else can be said
        derived: {
          litUnknown: ways.length - tags.filter(t => t.l).length,
          surfaceUnknown: ways.length - tags.filter(t => t.s).length,
          slopeUnknown: ways.length - tags.filter(t => t.i).length,
          tactileUnknown: ways.length - tags.filter(t => t.t).length
        }
      };
    };
    const c = side(o.chosenEdges, o.persona), f = side(o.fastestEdges, o.persona);
    const ce = o.chosenEdges, fe = o.fastestEdges;
    return {
      persona: o.persona, personaName: o.personaName || { ar: '', en: '' },
      area: o.area || { ar: '', en: '' }, from: o.from || { ar: '', en: '' }, to: o.to || { ar: '', en: '' },
      chosen: c, fastest: f,
      sameAsFastest: ce.length === fe.length && ce.every((e, i) => e.way.id === fe[i].way.id),
      areaCoverage: o.areaCoverage || null,
      whyText: o.whyText || null
    };
  }

  window.WW_GUIDE = {
    answer, briefing, chips, fallback, greeting, facts,
    verify, claims, rightLanguage, detect, fold, count, unknownFields,
    // exported for the tests: the same numbers a model would be allowed to say
    _allowedNumbers: allowedNumbers, _allowedNames: allowedNames
  };
})();
