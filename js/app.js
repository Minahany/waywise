/* Waywise interface. Plain JavaScript, no framework. State lives in one object; render() redraws the page
   and puts keyboard focus back where it was. Markup and class names match css/styles.css. */
(function () {
  const GB = window.WW_GRAPH, R = window.WW_ROUTE;
  // Areas load one at a time: data/areas.js lists them, and an area's data file is fetched only when that area
  // is selected. The files are classic scripts, so this still works when index.html is opened from the file system.
  const INDEX = window.WW_AREA_INDEX || [], AREAS = (window.WW_AREAS = window.WW_AREAS || []);
  let G, ways, names, counts, area; // the selected area: graph, ways, coverage counts and its data record
  const fmtAr = new Intl.NumberFormat('ar-EG'), fmtEn = new Intl.NumberFormat('en'), plural = new Intl.PluralRules('ar');
  const isEn = () => S.lang === 'en';
  const L = (ar, en) => (isEn() ? en.replace(/«/g, '"').replace(/»/g, '"') : ar);              // pick a string for the current language
  const F = n => (isEn() ? fmtEn : fmtAr).format(n);       // numbers: Arabic-Indic digits in Arabic, Western digits in English
  const MIN = n => isEn() ? F(n) + (n === 1 ? ' minute' : ' minutes')
    : n === 1 ? 'دقيقة' : n === 2 ? 'دقيقتان' : F(n) + ' ' + (n <= 10 ? 'دقائق' : 'دقيقة');
  const SECS = n => n <= 0 ? L('أقل من ثانية', 'less than a second')
    : isEn() ? F(n) + (n === 1 ? ' second' : ' seconds')
    : n === 1 ? 'ثانية واحدة' : n === 2 ? 'ثانيتان' : F(n) + ' ' + (n <= 10 ? 'ثوانٍ' : 'ثانية');
  // A counted noun inside a sentence. Arabic gives 1 and 2 their own word with no numeral (دقيقة، دقيقتين),
  // 3-10 take the plural (٣ دقائق), and 11 and above the singular accusative (١١ دقيقة). English needs only
  // singular and plural, with words for one and two so a sentence never reads "1 minutes".
  const UNITS = {
    min: [['دقيقة', 'دقيقتين', 'دقائق', 'دقيقة'], ['one minute', 'two minutes', 'minutes']],
    m: [['متر واحد', 'مترين', 'أمتار', 'مترًا'], ['one metre', 'two metres', 'metres']],
    seg: [['مقطع واحد', 'مقطعين', 'مقاطع', 'مقطعًا'], ['one segment', 'two segments', 'segments']],
    segX: [['مقطع واحد إضافي', 'مقطعين إضافيين', 'مقاطع إضافية', 'مقطعًا إضافيًا'], ['one more segment', 'two more segments', 'more segments']],
    unlit: [['مقطع واحد غير مضاء', 'مقطعين غير مضاءين', 'مقاطع غير مضاءة', 'مقطعًا غير مضاء'], ['one unlit segment', 'two unlit segments', 'unlit segments']],
    rough: [['مقطع واحد غير مُصنّف كأملس', 'مقطعين غير مُصنّفين كأملس', 'مقاطع غير مُصنّفة كأملس', 'مقطعًا غير مُصنّف كأملس'], ['one segment not tagged smooth', 'two segments not tagged smooth', 'segments not tagged smooth']],
    tactile: [['مقطع واحد من رصيف التحسس', 'مقطعين من رصيف التحسس', 'مقاطع من رصيف التحسس', 'مقطعًا من رصيف التحسس'], ['one tactile-paving segment', 'two tactile-paving segments', 'tactile-paving segments']],
    unknown: [['مقطع واحد مجهول', 'مقطعين مجهولين', 'مقاطع مجهولة', 'مقطعًا مجهولًا'], ['one unknown segment', 'two unknown segments', 'unknown segments']],
    wheel: [['مقطع واحد موسوم بأنه مناسب للكراسي المتحركة', 'مقطعين موسومين بذلك', 'مقاطع موسومة بذلك', 'مقطعًا موسومًا بذلك'], ['one tagged segment', 'two tagged segments', 'tagged segments']],
    wheelIn: [['مقطع واحد موسوم بأنه مناسب للكراسي المتحركة', 'مقطعان موسومان بذلك', 'مقاطع موسومة بذلك', 'مقطعًا موسومًا بذلك'], ['one tagged segment', 'two tagged segments', 'tagged segments']],
    lit: [['مقطع واحد مضاء', 'مقطعان مضاءان', 'مقاطع مضاءة', 'مقطعًا مضاء'], ['one lit segment', 'two lit segments', 'lit segments']],
    ans: [['إجابة محفوظة واحدة', 'إجابتان محفوظتان', 'إجابات محفوظة', 'إجابة محفوظة'], ['one answer', 'two answers', 'answers']],
    fact: [['معلومة واحدة', 'معلومتان', 'معلومات', 'معلومة'], ['one fact', 'two facts', 'facts']]
  };
  function CNT(n, u) {
    const [ar, en] = UNITS[u];
    if (isEn()) return n === 1 ? en[0] : n === 2 ? en[1] : F(n) + ' ' + en[2];
    return n === 1 ? ar[0] : n === 2 ? ar[1] : F(n) + ' ' + (n <= 10 ? ar[2] : ar[3]);
  }
  // "longer by N minutes" / "shorter by N metres": Arabic joins 1 and 2 straight onto بـ (بدقيقة، بدقيقتين)
  function BY(n, u, dir) {
    if (isEn()) return CNT(n, u) + ' ' + dir;
    const ar = UNITS[u][0];
    const joined = n === 1 ? 'ب' + ar[0] : n === 2 ? 'ب' + ar[1] : 'بـ ' + F(n) + ' ' + (n <= 10 ? ar[2] : ar[3]);
    return (dir === 'longer' ? 'أطول ' : 'أقصر ') + joined;
  }
  const cap = s => (isEn() && s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  // a zero printed as a numeral reads as a dot in Arabic, so zero is said in words wherever it stands alone
  const NZ = n => (n === 0 ? L('لا شيء', 'none') : F(n));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  // Every write says whether it reached the device. A failed write is a session-only change, and the page says so
  // instead of reporting a save it did not make. Reads never throw, so a blocked storage cannot stop boot.
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); return { ok: true }; } catch (e) { return { ok: false, code: (e && e.name) || 'error' }; } },
    del: k => { try { localStorage.removeItem(k); return { ok: true }; } catch (e) { return { ok: false, code: (e && e.name) || 'error' }; } }
  };
  const STORAGE_OK = (() => { try { localStorage.setItem('ww-probe', '1'); localStorage.removeItem('ww-probe'); return true; } catch (e) { return false; } })();
  // A saved contribution is only ever rebuilt from fields we know; anything else is dropped, and the page says
  // that something on the device could not be read, without freezing or throwing.
  const CONTRIB_V = 2, ANSWER_KEYS = ['lit', 'sidewalk', 'steps', 'obstacles', 'crowded'], ANSWER_VALS = ['yes', 'no', 'unsure'];
  function loadContribs() {
    const raw = store.get('ww-contributions');
    if (!raw) return { list: [], bad: false };
    let data;
    try { data = JSON.parse(raw); } catch (e) { return { list: [], bad: true }; }
    if (!Array.isArray(data)) return { list: [], bad: true };
    let dropped = 0;
    const list = [];
    data.forEach(c => {
      if (!c || typeof c !== 'object' || Array.isArray(c) || typeof c.street !== 'string' || !c.street || !c.answers || typeof c.answers !== 'object' || Array.isArray(c.answers)) { dropped++; return; }
      const answers = {};
      ANSWER_KEYS.forEach(k => { if (ANSWER_VALS.indexOf(c.answers[k]) >= 0) answers[k] = c.answers[k]; });
      if (!Object.keys(answers).length) { dropped++; return; }
      list.push({
        id: typeof c.id === 'number' && isFinite(c.id) ? c.id : Date.now() + Math.random(),
        v: CONTRIB_V,
        area: typeof c.area === 'string' ? c.area : '',
        street: c.street,
        answers,
        recorded: typeof c.recorded === 'number' && c.recorded > 0 ? Math.min(5, c.recorded) : undefined,
        recording: typeof c.recording === 'string' && /^rec-[a-z0-9-]+$/i.test(c.recording) ? c.recording : undefined,
        recDur: typeof c.recDur === 'number' && c.recDur > 0 ? Math.min(5, c.recDur) : undefined,
        recDurable: c.recDurable === true ? true : undefined
      });
    });
    return { list, bad: dropped > 0 };
  }
  const loadInit = loadContribs();

  const tabs = [{ id: 'map', label: 'الخريطة' }, { id: 'route', label: 'الطريق' }, { id: 'contribute', label: 'ساهم' }, { id: 'about', label: 'عن المشروع' }];
  const personas = {
    blind: { en: { name: 'Blind or low vision', line: 'I walk with a cane or audio guidance and need a route with clear texture and no surprises.', priorities: 'We prefer segments with tactile paving and a known, even surface. We avoid stairs and unknown surfaces. Lighting matters less in this case.' }, name: 'مكفوف أو ضعيف البصر', line: 'أمشي بالعصا أو بمساعدة الصوت، وأحتاج طريقًا واضح الملمس وبلا مفاجآت.', priorities: 'نفضّل المقاطع التي فيها رصيف تحسس، وسطحها معروف ومستوٍ. نتجنب السلالم والأسطح غير المعروفة. والإنارة أقل أهمية في هذه الحالة.' },
    wheelchair: { en: { name: 'Wheelchair user', line: 'I need a route with no stairs, a gentle slope and a smooth surface.', priorities: 'We rule out stairs completely. We prefer segments tagged as wheelchair-friendly, then a gentle slope, then a smooth surface. If a fact is unknown we treat it as a possible hazard, never as safe.' }, name: 'مستخدم كرسي متحرك', line: 'أحتاج طريقًا بلا سلالم، وبميل خفيف، وسطح أملس.', priorities: 'نستبعد السلالم نهائيًا. نفضّل المقاطع الموسومة بأنها مناسبة للكراسي المتحركة، ثم الميل الخفيف، ثم السطح الأملس. وإذا كانت المعلومة غير معروفة نحسبها احتمال خطر ولا نحسبها آمنة.' },
    night: { en: { name: 'Walking at night', line: 'I walk in the dark and want lit streets where I can see and be seen.', priorities: 'We prefer lit segments and avoid unlit ones and ones we know nothing about. Where you have reported crowding or obstacles, we take that into account.' }, name: 'السير ليلًا', line: 'أمشي في الظلام وأريد شوارع مضاءة أراها وتراني.', priorities: 'نفضّل المقاطع المضاءة. نتجنب المقاطع غير المضاءة والمقاطع التي لا نعرف عنها شيئًا. ونأخذ في الحساب ملاحظاتك عن الازدحام والعوائق إذا أضفتها.' },
    child: { en: { name: 'With a young child', line: 'I push a stroller or hold a child by the hand and want a calm, easy route.', priorities: 'We avoid stairs because a stroller cannot cross them. We prefer a gentle slope and a smooth surface, then lighting. We avoid unknown segments where we can.' }, name: 'مع طفل صغير', line: 'أدفع عربة أو أمسك يد طفل، وأريد طريقًا هادئًا وسهلًا.', priorities: 'نتجنب السلالم لأن العربة لا تعبرها. نفضّل الميل الخفيف والسطح الأملس، ثم الإنارة. نتجنب المقاطع غير المعروفة قدر الإمكان.' }
  };
  const PP = (p, f) => (isEn() ? personas[p].en[f] : personas[p][f]);
  // the four personas get real drawn icons, not punctuation marks
  const personaIcon = { blind: 'persona-blind', wheelchair: 'persona-wheelchair', night: 'persona-night', child: 'persona-child' };
  const typeNames = { P: 'طريق رئيسي', S: 'طريق ثانوي', T: 'طريق ثالثي', R: 'شارع سكني', L: 'شارع مشترك', F: 'ممر مشاة', X: 'سلالم', D: 'منطقة مشاة', U: 'طريق غير مصنف', A: 'مسار', C: 'مسار دراجات', V: 'طريق خدمة' };
  const typeEn = { P: 'Primary road', S: 'Secondary road', T: 'Tertiary road', R: 'Residential street', L: 'Shared street', F: 'Footpath', X: 'Stairs', D: 'Pedestrian area', U: 'Unclassified road', A: 'Path', C: 'Cycleway', V: 'Service road' };
  const TN = t => (isEn() ? typeEn[t] : typeNames[t]);
  const icons = {
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
    spark: '<path d="M12 3Q13.6 10.4 21 12Q13.6 13.6 12 21Q10.4 13.6 3 12Q10.4 10.4 12 3Z"/>',
    sparkF: '<path fill="currentColor" stroke="none" d="M12 2.4Q13.75 10.25 21.6 12Q13.75 13.75 12 21.6Q10.25 13.75 2.4 12Q10.25 10.25 12 2.4Z"/>',
    sparkP: '<path fill="currentColor" stroke="none" d="M10.3 3.2Q11.65 9.95 18.4 11.3Q11.65 12.65 10.3 19.4Q8.95 12.65 2.2 11.3Q8.95 9.95 10.3 3.2Z"/><path fill="currentColor" stroke="none" d="M18.9 2.3Q19.45 4.85 22 5.4Q19.45 5.95 18.9 8.5Q18.35 5.95 15.8 5.4Q18.35 4.85 18.9 2.3Z"/>',
    spark2: '<path d="M10.4 3.6Q11.7 10.1 18.2 11.4Q11.7 12.7 10.4 19.2Q9.1 12.7 2.6 11.4Q9.1 10.1 10.4 3.6Z"/><path d="M18.6 2.6Q19.2 5 21.6 5.6Q19.2 6.2 18.6 8.6Q18 6.2 15.6 5.6Q18 5 18.6 2.6Z"/>',
    chat: '<path d="M4 5.5h16v10.5H9.5L4 20V5.5Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 15.5A8 8 0 0 1 8.5 4 8 8 0 1 0 20 15.5Z"/>',
    sound: '<path d="M5 10v4h3l4 3V7L8 10H5Zm10-1a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10"/>',
    mic: '<path d="M12 3.5a2.6 2.6 0 0 1 2.6 2.6v4.8a2.6 2.6 0 0 1-5.2 0V6.1A2.6 2.6 0 0 1 12 3.5Z"/><path d="M6.6 11.4a5.4 5.4 0 0 0 10.8 0M12 16.8v3.2m-3.2 0h6.4"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    swap: '<path d="m7 7 3-3m-3 3 3 3M7 7h10m0 10-3 3m3-3-3-3M17 17H7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
    locate: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
    pin: '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
    route: '<path d="M6 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm12-8a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8.5 14.5l7-5"/>',
    warn: '<path d="M12 4.2 2.7 20h18.6L12 4.2Z"/><path d="M12 10v4.4M12 17.4v.1"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5.5 15V6.5a2 2 0 0 1 2-2H16"/>',
    download: '<path d="M12 4v10m0 0 4-4m-4 4-4-4M5 19h14"/>',
    check: '<path d="m5 13 4 4L19 7"/>',
    'persona-blind': '<circle cx="11.5" cy="6" r="2.1"/><path d="M11.5 9v5.5M11.5 9 7 11m4.5 3.5L7 21m4.5-7.5L16 21"/><path d="M4 4.5c1.6-1 3.4-1.5 5.2-1.5"/>',
    'persona-wheelchair': '<circle cx="12" cy="4.3" r="2"/><path d="M12 7v5.5h4.6l2.4 6"/><path d="M9.2 12.6a4.6 4.6 0 1 0 4.4 7.2"/><path d="M8 21h6"/>',
    'persona-night': '<path d="M20 15.5A8 8 0 0 1 8.5 4 8 8 0 1 0 20 15.5Z"/>',
    'persona-child': '<path d="M4.5 8.5h9a5 5 0 0 1 5 5V16H4.5z"/><path d="M4.5 8.5V5"/><circle cx="7.6" cy="19" r="1.7"/><circle cx="16.4" cy="19" r="1.7"/><path d="M18.5 16v1.3"/>'
  };
  const icon = n => '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + icons[n] + '</svg>';

  // map projection (rebuilt for each area by loadArea)
  let B, KX, KY, DATA, areas, pathCache, roadOrder, labelWays;
  const project = p => [(p[1] - B.minLon) * KX, (B.maxLat - p[0]) * KY];
  // fit the view to the street data with a small padding, filling the panel (at most 15% of the data is cropped on one axis)
  function fitBox(cw, ch) {
    const pad = 14, meet = Math.min(cw / (DATA.w + 2 * pad), ch / (DATA.h + 2 * pad)), cover = Math.max(cw / (DATA.w + 2 * pad), ch / (DATA.h + 2 * pad)), k = Math.min(cover, meet * 1.15);
    const w = cw / k, h = ch / k;
    return { x: DATA.w / 2 - w / 2, y: DATA.h / 2 - h / 2, w, h };
  }
  const pathD = w => w.points.map((p, i) => (i ? 'L' : 'M') + project(p).join(',')).join(' ');
  // names: Arabic street names where the data has them (the key stays the name in the data)
  const ARD = s => String(s).replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[+d]); // a Latin digit inside an Arabic name becomes an Arabic one
  const NM = n => { const v = (!isEn() && area && area.namesAr && area.namesAr[n]) || n; return isEn() ? v : ARD(v); };
  const nameLang = () => (isEn() ? 'en' : (area && area.nameLang) || 'en');
  const areaName = a => (a || area).name[isEn() ? 'en' : 'ar'];
  const areaShort = a => (a || area).short[isEn() ? 'en' : 'ar'];
  // approximate size of the area in metres, rounded to 50
  // Two different things: the nominal box the extract was asked for (area.bbox) and the footprint the decoded
  // geometry actually covers. The page reports the second, and never calls the first a clipped footprint.
  const areaBox = () => { const b = area.bbox, h = (b[2] - b[0]) * 111320, w = (b[3] - b[1]) * 111320 * Math.cos((b[0] + b[2]) / 2 * Math.PI / 180); return [w, h]; };
  const areaExt = () => { const b = B, h = (b.maxLat - b.minLat) * 111320, w = (b.maxLon - b.minLon) * 111320 * Math.cos((b.minLat + b.maxLat) / 2 * Math.PI / 180); const r = x => Math.round(x / 50) * 50; return F(r(w)) + ' × ' + F(r(h)); };
  // fetch one area's data file on demand, then build its graph. A classic <script> is used on purpose: fetch()
  // and XHR are blocked on file://, and this app has to run by double-clicking index.html with no server.
  const loading = new Map();
  // One attempt at one area file, with a timeout. A host that never answers is the failure this exists for: without
  // a timeout the page waits forever and looks broken, which is what a visitor on weak mobile data actually sees.
  function loadAreaFile(file, timeoutMs) {
    return new Promise((res, rej) => {
      const sc = document.createElement('script');
      let done = false;
      const timer = setTimeout(() => { if (done) return; done = true; sc.remove(); rej(new Error('timeout ' + file)); }, timeoutMs);
      sc.src = file;
      sc.onload = () => { if (done) return; done = true; clearTimeout(timer); res(); };
      sc.onerror = () => { if (done) return; done = true; clearTimeout(timer); sc.remove(); rej(new Error('could not load ' + file)); };
      document.head.appendChild(sc);
    });
  }
  function ensureArea(id) {
    const rec = INDEX.find(a => a.id === id) || INDEX[0];
    if (!rec) return Promise.reject(new Error('no areas listed'));
    if (AREAS.some(a => a.id === rec.id)) return Promise.resolve();
    if (loading.has(rec.id)) return loading.get(rec.id);
    const p = (async () => {
      let last = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await loadAreaFile(rec.file, 12000 + attempt * 8000);
          if (AREAS.some(a => a.id === rec.id)) return;
          last = new Error('data file did not register ' + rec.id);
        } catch (e) { last = e; }
        await new Promise(r => setTimeout(r, 600 * (attempt + 1)));
      }
      throw last || new Error('could not load ' + rec.file);
    })();
    p.catch(() => loading.delete(rec.id));
    loading.set(rec.id, p);
    return p;
  }
  function loadArea(id) {
    area = AREAS.find(a => a.id === id) || AREAS[0];
    G = area.graph || (area.graph = GB.build(area)); R.use(G);
    ways = G.ways; names = G.names; counts = G.counts;
    const pts = ways.flatMap(w => w.points);
    B = { minLat: Math.min(...pts.map(p => p[0])), maxLat: Math.max(...pts.map(p => p[0])), minLon: Math.min(...pts.map(p => p[1])), maxLon: Math.max(...pts.map(p => p[1])) };
    // equirectangular projection with the correct longitude scale (cos latitude), so the map is not stretched. 1 unit is about 0.7 m.
    KX = Math.cos((B.minLat + B.maxLat) / 2 * Math.PI / 180) * 111320 * 1.45; KY = 111320 * 1.45;
    DATA = { w: (B.maxLon - B.minLon) * KX, h: (B.maxLat - B.minLat) * KY };
    areas = (area.areas || []).map(([kind, flat]) => {
      let lat = flat[0], lon = flat[1]; const q = [project([lat / 1e5, lon / 1e5])];
      for (let i = 2; i < flat.length; i += 2) { lat += flat[i]; lon += flat[i + 1]; q.push(project([lat / 1e5, lon / 1e5])); }
      return { kind, d: q.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ') + 'Z' };
    });
    pathCache = new Map(ways.map(w => [w.id, pathD(w)]));
    roadOrder = ways.slice().sort((a, b) => ROAD[a.type][2] - ROAD[b.type][2]);
    // street names along the longest named roads (quiet labels)
    const byName = new Map(); const len = w => w.points.slice(1).reduce((t, p, i) => t + GB.distance(w.points[i], p), 0);
    ways.filter(w => w.name && !'FXAC'.includes(w.type)).forEach(w => { const l = len(w); if (!byName.has(w.name) || l > byName.get(w.name).l) byName.set(w.name, { w, l }); });
    labelWays = [...byName.values()].filter(x => x.l > 90 && NM(x.w.name).length * 5.3 < x.l * 1.4).sort((a, b) => b.l - a.l).slice(0, 6).map(x => x.w);
  }

  // Static Arabic strings -> English. The Arabic text stays in the markup; when the language is English,
  // translateDom() swaps every exact match (text nodes, aria-label, option labels). Sentences that contain
  // numbers are built with L(arabic, english) in the views instead.
  const EN = {
    'الخريطة': 'Map', 'الطريق': 'Route', 'ساهم': 'Contribute', 'عن المشروع': 'About',
    'تخطَّ إلى المحتوى الرئيسي': 'Skip to main content', 'التنقل الرئيسي': 'Main navigation',
    'فتح القائمة': 'Open menu', 'أغلق القائمة': 'Close menu', 'القائمة': 'Menu',
    'الوضع الليلي': 'Night mode', 'الوضع النهاري': 'Day mode', 'استمع': 'Listen', 'تباين عالٍ': 'High contrast',
    'طريق يناسب احتياجك، لا الأسرع فقط · نموذج تجريبي': 'The route that fits, not just the fastest · a prototype', 'أين تريد أن تذهب؟': 'Where do you want to go?',
    'اختر نقطتين في إحدى المناطق التجريبية الثلاث، واختر احتياجك، ودع Waywise يوازن بين الإنارة والسطح والميل والسلالم — بوضوح ومن دون تخمين.': 'Pick two points in one of three demo areas, choose what you need, and let Waywise weigh lighting, surface, slope and stairs, without guessing.',
    'نقطة البداية': 'Start point', 'نقطة النهاية': 'End point', 'اختر شارعًا أو تقاطعًا': 'Choose a street or junction', 'بدّل البداية والنهاية': 'Swap start and end',
    'اختر من القائمة، أو انقر على الخريطة.': 'Choose from the list, or pick a point on the map.', 'من سيمشي؟': 'Who is walking?', 'كيف نختار؟': 'How do we choose?',
    'احسب الطريق': 'Find the route', 'جارٍ حساب الطريق…': 'Finding the route…',
    'تكبير': 'Zoom in', 'تصغير': 'Zoom out', 'إعادة ضبط الخريطة': 'Reset map',
    'انقر على شارع لاختياره': 'Tap a street to select it',
    'مفتاح الألوان والأشكال': 'Colour and shape key', 
    'إغلاق': 'Close', 'الإنارة': 'Lighting', 'مناسب للكرسي': 'Wheelchair access', 'الميل': 'Slope', 'السطح': 'Surface', 'رصيف التحسس': 'Tactile paving', 'أضف معلومة': 'Add information',
    'شارع بلا اسم في الخريطة': 'Street unnamed on the map',
    'نتيجة شفافة خطوة بخطوة': 'A transparent, step-by-step result', 'طريقك': 'Your route',
    'لم تحسب طريقًا بعد. اختر البداية والنهاية ومن سيمشي في تبويب «الخريطة»، ثم اضغط «احسب الطريق».': 'You have not chosen a route yet. Choose a start, an end and who is walking in the Map tab, then press "Find the route".',
    'اذهب إلى الخريطة': 'Go to the map', 'الأسرع': 'Fastest', 'المختار لك': 'Chosen for you',
    'تنبيهات قبل أن تبدأ': 'Before you start', 'الخطوات': 'Steps',
    'لم نجد تحذيرات في البيانات المتاحة لهذا الطريق.': 'No warnings found in the available data for this route.',
    '«Waywise» لا يغني عن الحذر. تحقق دائمًا من الواقع أمامك.': 'Waywise is no substitute for caution. Always check the real situation in front of you.',
    'أوقف الاستماع': 'Stop listening', 'استمع إلى الخطوات': 'Listen to the steps', 'شارك الطريق': 'Share route',
    'الطريق الأنسب': 'Chosen for you', 'المسافة': 'Distance', 'المقاطع': 'Segments', 'معلومات ناقصة لهذا الاحتياج': 'Missing facts for this need', 'م': 'm', 'من': 'From', 'إلى': 'to',
    'كل معلومة تجعل الطريق أوضح': 'Every piece of information makes the route clearer', 'ساهم بمعلومة عن شارع': 'Add information about a street',
    'المساهمة هي ما يجعل الخريطة أدق للجميع. في هذا العرض التجريبي تُحفظ على جهازك فقط.': 'A contribution is what makes the map more accurate for everyone. In this demo it is saved on your device only.',
    'اختر الشارع': 'Choose the street', 'ابحث عن شارع': 'Find a street',
    'هل الشارع مضاء ليلًا؟': 'Is the street lit at night?', 'هل الرصيف مناسب للمشي أو للكرسي المتحرك؟': 'Is the pavement suitable for walking or a wheelchair?',
    'هل توجد سلالم؟': 'Are there stairs?', 'هل توجد عوائق، مثل أعمدة أو حفر أو سيارات متوقفة؟': 'Are there obstacles, such as poles, holes or parked cars?', 'هل الشارع مزدحم؟': 'Is the street crowded?',
    'نعم': 'Yes', 'لا': 'No', 'غير متأكد': 'Not sure',
    'تسجيل صوتي (اختياري)': 'Voice note (optional)', 'سجّل ملاحظة مدتها ٥ ثوانٍ كحد أقصى، ويمكنك تشغيلها وتنزيلها.': 'Record a note of up to 5 seconds. You can play it back and download it.',
    'ابدأ التسجيل': 'Start recording', 'أوقف التسجيل': 'Stop recording', 'جارٍ التسجيل…': 'Recording…', 'احذف التسجيل': 'Delete recording',
    'أضف': 'Add', 'آخر مساهماتك': 'Your latest contributions', 'لا توجد مساهمات بعد.': 'No contributions yet.',
    'اختر شارعًا أولًا.': 'Choose a street first.', 'أجب عن سؤال واحد على الأقل.': 'Answer at least one question.',
    'لم يُسمح بالميكروفون. يمكنك إضافة مساهمتك دون تسجيل.': 'Microphone access was not allowed. You can add your contribution without a recording.',
    'اختر نقطة البداية أولًا.': 'Choose a start point first.', 'اختر نقطة النهاية أولًا.': 'Choose an end point first.',
    'البداية والنهاية هي نفس المكان. اختر نقطتين مختلفتين.': 'The start and the end are the same place. Choose two different points.',
    'آمن: خط أخضر متصل': 'Safe: solid green line', 'تحذير: خط أصفر متقطع': 'Caution: dashed amber line', 'خطر: خط أحمر مع علامة': 'Danger: red line with a marker', 'غير معروف: نقاط رمادية': 'Unknown: grey dots', 'سلالم': 'Stairs', 'طريقك المختار': 'Chosen for you',
    'Waywise — الصفحة الرئيسية': 'Waywise — home'
  };
  function translateDom(node) {
    if (!isEn()) return;
    const w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), todo = [];
    while (w.nextNode()) todo.push(w.currentNode);
    todo.forEach(t => { const k = t.nodeValue.trim(); if (EN[k]) t.nodeValue = t.nodeValue.replace(k, EN[k]); });
    node.querySelectorAll('[aria-label]').forEach(el => { const v = el.getAttribute('aria-label'); if (EN[v]) el.setAttribute('aria-label', EN[v]); });
  }

  // Page, language and mode changes are animated with the View Transitions API (a cross-fade of the old and new
  // page). Browsers without it, and people who ask for reduced motion, get an instant change.
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function animate(kind, change) {
    const h = document.documentElement;
    if (reduced() || !document.startViewTransition) { change(); return; }
    h.dataset.vt = kind;
    h.style.setProperty('--vtx', kind === 'lang' ? (S.lang === 'ar' ? '34px' : '-34px') : '0px'); // slide towards the new reading direction
    const t = document.startViewTransition(change);
    // a second change while the first is still animating skips the first one and rejects its promises with
    // AbortError; that is expected, so both are handled here instead of reaching the console
    t.ready.catch(() => {});
    t.finished.catch(() => {}).finally(() => { delete h.dataset.vt; });
  }

  const S = {
    vb: null, area: '', lang: store.get('ww-lang') || (String((navigator.languages && navigator.languages[0]) || navigator.language || 'ar').toLowerCase().slice(0, 2) === 'ar' ? 'ar' : 'en'), tab: 'map', theme: store.get('ww-theme') || 'day', contrast: store.get('ww-contrast') === 'true', drawer: false,
    persona: 'wheelchair', start: '', end: '', selected: null, pickNext: 'start', copied: null, pairTouched: false, legend: false, recalc: false,
    zoom: 1, pan: { x: 0, y: 0 }, calculating: false, errCode: '', result: null, live: '', speaking: false, voiceWait: false, voiceCode: '', speechIndex: 0, speechTotal: 0,
    contribStreet: '', answers: {}, contribCode: '', contribDelta: null, recording: false, recorded: 0, recId: '', recReady: false, recDurable: null,
    contributions: loadInit.list, contribWarn: loadInit.bad, contribSaved: true,
    guide: { log: [], code: '', mic: false, rev: -1, open: false, mode: store.get('ww-guide-mode') === 'local' ? 'local' : 'model' }, switching: false
  };
  function saveContribs() {
    const r = store.set('ww-contributions', JSON.stringify(S.contributions));
    S.contribSaved = !!r.ok;
    return S.contribSaved;
  }
  const root = document.getElementById('root');
  let recorder = null, recStream = null;

  // Real audio, stored locally. The recording itself (a Blob) is kept in IndexedDB under its own id; the
  // contribution only carries that id. If IndexedDB is unavailable or full, the blob stays in memory for this
  // session and the interface says so instead of claiming a durable save.
  const RECDB = (() => {
    let dbp = null;
    // a failed open is not remembered: the next recording tries again instead of calling itself session-only forever
    const open = () => dbp || (dbp = new Promise((res, rej) => {
      const fail = e => { dbp = null; rej(e); };
      let r;
      try { r = indexedDB.open('waywise-recordings', 1); } catch (e) { return fail(e); }
      r.onupgradeneeded = () => { try { if (!r.result.objectStoreNames.contains('recs')) r.result.createObjectStore('recs'); } catch (e) {} };
      r.onsuccess = () => res(r.result); r.onerror = () => fail(r.error || new Error('idb')); r.onblocked = () => fail(new Error('blocked'));
      setTimeout(() => fail(new Error('idb timeout')), 10000);
    }));
    const tx = (mode, fn) => open().then(db => new Promise((res, rej) => {
      let t;
      try { t = db.transaction('recs', mode); } catch (e) { return rej(e); }
      let req;
      try { req = fn(t.objectStore('recs')); } catch (e) { return rej(e); }
      t.oncomplete = () => res(req && req.result); t.onerror = () => rej(t.error || new Error('idb tx')); t.onabort = () => rej(t.error || new Error('idb abort'));
    }));
    return { put: (id, v) => tx('readwrite', st => st.put(v, id)), get: id => tx('readonly', st => st.get(id)), del: id => tx('readwrite', st => st.delete(id)) };
  })();
  const recBlobs = new Map(), recUrls = new Map(); // id -> Blob (this session), id -> object URL
  function recUrl(id) {
    if (!id) return '';
    if (!recUrls.has(id) && recBlobs.has(id)) { try { recUrls.set(id, URL.createObjectURL(recBlobs.get(id))); } catch (e) { return ''; } }
    return recUrls.get(id) || '';
  }
  function revokeRec(id) { const u = recUrls.get(id); if (u) { try { URL.revokeObjectURL(u); } catch (e) {} recUrls.delete(id); } }
  // recordings saved in an earlier visit live only in IndexedDB, so load their bytes back when the page needs them
  let hydrating = false;
  async function hydrateRecs() {
    if (hydrating) return;
    const ids = S.contributions.map(c => c.recording).filter(id => id && !recUrls.has(id));
    if (!ids.length) return;
    hydrating = true;
    let got = false;
    for (const id of ids) {
      try { const b = await RECDB.get(id); if (b && b.size) { recBlobs.set(id, b); got = true; } } catch (e) {}
    }
    hydrating = false;
    if (got) render();
  }
  let calcToken = 0; // every calculation takes a token; only the newest one may commit
  let speechToken = 0; // same idea for speech: only the newest request may start talking
  let routeRev = 0; // bumped whenever the route on screen changes, so a delayed narrator cannot speak an old one

  const status = w => R.status(w, S.persona, S.contributions);
  // Every message the interface shows is stored as a code and turned into words at render time, so switching
  // the language never leaves an English sentence on the Arabic page (or the other way round).
  const MSG = {
    otherVoice: lang => L('لا يوجد صوت لهذه اللغة على الجهاز، فسيُقرأ الرد بالصوت المتاح (' + lang + '). قد لا يكون واضحًا. ثبّت صوتًا للغة الصفحة من الإعدادات ← إمكانية الوصول ← تحويل النص إلى كلام.', 'This device has no voice for this language, so the answer is read in the only voice it has (' + lang + '). It may not sound right. Install a voice for this language in Settings → Accessibility → Text-to-speech.'),
    noStart: () => L('اختر نقطة البداية أولًا.', 'Choose a start point first.'),
    noEnd: () => L('اختر نقطة النهاية أولًا.', 'Choose an end point first.'),
    badLink: () => L('لم نتعرّف على جزء من هذا الرابط، فتجاهلناه.', 'Part of this link was not recognised, so it was ignored.'),
    badLinkPartial: () => L('لم نتعرّف على جزء من هذا الرابط، فتجاهلناه. اختر النقطة الناقصة.', 'Part of this link was not recognised, so it was ignored. Choose the missing point.'),
    samePoint: () => L('البداية والنهاية هي نفس المكان. اختر نقطتين مختلفتين.', 'The start and the end are the same place. Choose two different points.'),
    noRoute: () => L('لم نجد طريقًا يناسب «' + PP(S.persona, 'name') + '» بين هاتين النقطتين في بيانات هذه المنطقة. قد يكون السبب أن كل طريق ممكن يمر بسلالم أو بمقاطع لا تناسب هذا الاحتياج. جرّب احتياجًا آخر أو نقطتين مختلفتين.', 'We found no route that suits "' + PP(S.persona, 'name') + '" between these two points in this area\'s data. Every possible path may include stairs, or segments that do not suit you. Try another need, or two different points.'),
    noTTS: () => L('جهازك لا يدعم القراءة بصوت عالٍ. يمكنك قراءة الخطوات نصًا.', 'Your device cannot read aloud. You can read the steps as text.'),
    noVoice: () => L('لا يوجد صوت لهذه اللغة على هذا الجهاز. ثبّت صوتًا من إعدادات الجهاز ← إمكانية الوصول ← تحويل النص إلى كلام، أو اقرأ الرد نصًا.', 'This device has no voice for this language. Install one in Settings → Accessibility → Text-to-speech, or read the answer as text.'),
    noStart: () => L('بدأ التشغيل ولم يخرج صوت. ارفع مستوى صوت الوسائط، أو ثبّت صوتًا من إعدادات الجهاز ← إمكانية الوصول ← تحويل النص إلى كلام.', 'Playback started but no sound came out. Raise the media volume, or install a voice in Settings → Accessibility → Text-to-speech.'),
    noEngine: () => L('«استمع» لا يعمل على هذا الجهاز لأنه لا يوجد فيه صوت يقرأ. الخطوات مكتوبة في القائمة أدناه، ويمكنك قراءتها بقارئ الشاشة أو بعينيك. وإن أردت أن يقرأها لك الجهاز، فاتبع ما يلي لإضافة صوت.', '"Listen" cannot play on this device because it has no voice to read the steps with. The steps are written in the list below, so you can read them with your screen reader or on the screen. To have the device read them aloud, add a voice as described here.'),
    voiceNoStart: () => L('حاولنا تشغيل الصوت لكنه لم يبدأ، فغالبًا لا يوجد صوت يعمل في جهازك. الخطوات مكتوبة في القائمة أدناه. وإن أردت أن يقرأها لك الجهاز، فاتبع ما يلي.', 'We tried to start the voice, but it did not begin, so there is probably no working voice on your device. The steps are written in the list below. To have the device read them aloud, follow the instructions here.'),
    mic: () => L('لم يُسمح بالميكروفون. يمكنك إضافة مساهمتك دون تسجيل.', 'Microphone access was not allowed. You can add your contribution without a recording.'),
    recEmpty: () => L('لم يصل أي صوت من الميكروفون، فلم نحفظ تسجيلًا. جرّب مرة أخرى.', 'No sound arrived from the microphone, so no recording was saved. Try again.'),
    savedSession: () => L('أُضيفت المساهمة لهذه الجلسة، لكن المتصفح لم يسمح بحفظها على جهازك، فستختفي عند إغلاق الصفحة.', 'The contribution was added for this session, but the browser did not let us save it on your device, so it will be gone when you close the page.'),
    contribUnread: () => L('تعذّرت قراءة بعض المساهمات المحفوظة، فتجاهلناها. الباقي كما هو.', 'Some saved contributions could not be read, so they were ignored. The rest are as they were.'),
    storageOff: () => L('المتصفح يمنع التخزين المحلي هنا، فما تضيفه يبقى في هذه الجلسة فقط.', 'This browser blocks local storage here, so what you add lasts only for this session.'),
    noStreet: () => L('اختر شارعًا أولًا.', 'Choose a street first.'),
    noAnswers: () => L('أجب عن سؤال واحد على الأقل.', 'Answer at least one question.'),
    saved: () => L('شكرًا. حُفظت مساهمتك على جهازك، وأُعيد حساب الطريق بها.', 'Thank you. Your contribution was saved on this device, and the route was recomputed with it.')
  };

  function navTabs(mobile) {
    return '<div role="tablist" aria-label="التنقل الرئيسي" class="' + (mobile ? 'bottom-tabs' : 'nav-tabs') + '">' +
      tabs.map((t, i) => '<button role="tab" aria-selected="' + (S.tab === t.id) + '" tabindex="' + (S.tab === t.id ? 0 : -1) + '" data-tab="' + t.id + '" data-idx="' + i + '" aria-controls="panel-' + t.id + '"><span class="tab-dot"></span>' + t.label + '</button>').join('') + '</div>';
  }
  // place values: a street name, "j:A|B" for a junction, "u:<id>" for an unnamed way. Labels follow the language.
  const placeLabel = v => {
    const pl = G.placeByValue.get(v); if (!pl) return v;
    if (pl.kind === 'junction') return L('تقاطع ' + NM(pl.n1) + ' مع ' + NM(pl.n2), pl.n1 + ' at ' + pl.n2);
    if (pl.kind === 'way') {
      const base = pl.name ? NM(pl.name) : (isEn() ? 'Unnamed ' + typeEn[pl.type].toLowerCase() + (pl.near ? ' near ' + pl.near : ' in the area') : typeNames[pl.type] + ' بلا اسم' + (pl.near ? ' قرب ' + NM(pl.near) : ' في المنطقة'));
      return base + ' · ' + (pl.end ? L('الطرف الثاني', 'second end') : L('الطرف الأول', 'first end'));
    }
    if (pl.kind === 'unnamed') { const num = pl.of > 1 ? ' (' + F(pl.nth) + ')' : ''; return isEn() ? 'Unnamed ' + typeEn[pl.type].toLowerCase() + (pl.near ? ' near ' + pl.near : ' in the area') + num : typeNames[pl.type] + ' بلا اسم' + (pl.near ? ' قرب ' + NM(pl.near) : ' في المنطقة') + num; }
    return NM(v);
  };
  const optList = (list, sel) => list.map(pl => '<option value="' + esc(pl.value) + '"' + (pl.value === sel ? ' selected' : '') + '>' + esc(placeLabel(pl.value)) + '</option>').join('');
  const opts = (sel, ph, onlyStreets) => {
    const by = k => G.places.filter(pl => pl.kind === k);
    // a value that came from the map or from a link is shown as the chosen place even when it is not one of the
    // listed options: the field must never read empty while a start or end is set
    const keep = html => (sel && html.indexOf('value="' + esc(sel) + '"') < 0
      ? '<option value="' + esc(sel) + '" selected>' + esc(placeLabel(sel)) + '</option>' : '');
    if (onlyStreets) return '<option value="">' + ph + '</option>' + keep('') + optList(by('street'), sel);
    return '<option value="">' + ph + '</option>' + keep(optList(by('street'), sel)) +
      '<optgroup label="' + L('شوارع', 'Streets') + '">' + optList(by('street'), sel) + '</optgroup>' +
      (by('junction').length ? '<optgroup label="' + L('تقاطعات', 'Junctions') + '">' + optList(by('junction'), sel) + '</optgroup>' : '') +
      (by('unnamed').length ? '<optgroup label="' + L('طرق بلا اسم في الخريطة', 'Ways with no name on the map') + '">' + optList(by('unnamed'), sel) + '</optgroup>' : '');
  };
  const logo = () => S.theme === 'night' || S.contrast ? 'assets/waywise-c-dark.png' : 'assets/waywise-c-light.png';

  // ---- map drawing: a small cartographic style rendered from the area data files (no tiles) ----
  // fill width, casing extra width, and draw order (low = underneath) for each OpenStreetMap road class
  const ROAD = { P: [22, 3.4, 9], S: [18, 3.2, 8], T: [13, 3, 7], U: [9.5, 2.8, 6], R: [9, 2.8, 6], L: [8, 2.6, 5], V: [5, 2.2, 3], D: [7, 2.4, 4], C: [2.8, 1.6, 2], A: [2, 1.4, 1], F: [2.4, 1.6, 1], X: [5, 1.6, 4] };
  const overlayW = w => Math.max(1.6, Math.min(3.6, ROAD[w.type][0] * .32));
  const labelPath = w => { const q = w.points.map(project); if (q[0][0] > q[q.length - 1][0]) q.reverse(); return q.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '); };
  const hazard = (w, cls) => { const p = project(w.points[Math.floor(w.points.length / 2)]); return '<g class="mk ' + cls + '" transform="translate(' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + ')"><circle r="6"/><path d="' + (cls === 'safe' || cls === 'unknown' ? 'M0 0v.1' : 'M0-2.7v2.9M0 2.8v.1') + '"/></g>'; };
  // ordered route edges -> path strings; edges that touch (within the 3 m snap) continue one path, otherwise a new one starts
  function edgesPath(edges) {
    const out = []; let cur = '', last = null;
    edges.forEach(e => {
      const a = project(e.a), b = project(e.b), f = q => q[0].toFixed(1) + ',' + q[1].toFixed(1);
      if (cur && last && window.WW_GRAPH.distance(last, e.a) <= window.WW_GRAPH.SNAP_M) cur += (f(a) === f(project(last)) ? '' : ' L' + f(a)) + ' L' + f(b);
      else { if (cur) out.push(cur); cur = 'M' + f(a) + ' L' + f(b); }
      last = e.b;
    });
    if (cur) out.push(cur);
    return out;
  }
  // street labels: a candidate is dropped when its text box would overlap a label already placed, or when the text
  // would sit on the route stroke. The longest street is always kept, so the map is never nameless.
  function placedLabels() {
    const segs = [];
    if (S.result) [S.result.chosen, S.result.fast].forEach(r => r.edges.forEach(e => segs.push([project(e.a), project(e.b)])));
    const d2 = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy; let t = l ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const x = a[0] + t * dx - p[0], y = a[1] + t * dy - p[1]; return x * x + y * y; };
    const kept = [], out = [];
    labelWays.forEach(w => {
      const q = w.points.map(project);
      if (q.length < 2) return;
      const cum = [0]; let total = 0;
      for (let i = 1; i < q.length; i++) { total += Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]); cum.push(total); }
      let pts = q.filter((x, i) => cum[i] >= total * .3 && cum[i] <= total * .7);
      if (!pts.length) pts = [q[Math.floor(q.length / 2)]];
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      pts.forEach(x => { x0 = Math.min(x0, x[0]); y0 = Math.min(y0, x[1]); x1 = Math.max(x1, x[0]); y1 = Math.max(y1, x[1]); });
      const pad = 7, box = [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
      const overlaps = kept.some(k => !(box[2] < k[0] || box[0] > k[2] || box[3] < k[1] || box[1] > k[3]));
      const onRoute = segs.length > 0 && pts.some(x => segs.some(sg => d2(x, sg[0], sg[1]) < 100));
      if ((overlaps || onRoute) && out.length) return;
      kept.push(box); out.push(w);
    });
    return out;
  }
  function mapLayers(chosenIds, fastIds) {
    const D = w => pathCache.get(w.id), rt = S.result;
    let out = '';
    out += '<g class="areas">' + areas.map(a => '<path class="ar-' + a.kind + '" d="' + a.d + '"/>').join('') + '</g>';
    // 1. casings, then fills, so crossings merge cleanly like a real map
    out += '<g class="rd-case">' + roadOrder.map(w => '<path class="rc-' + w.type + '" style="stroke-width:' + (ROAD[w.type][0] + ROAD[w.type][1]) + 'px" d="' + D(w) + '"/>').join('') + '</g>';
    out += '<g class="rd-fill">' + roadOrder.map(w => '<path class="rf-' + w.type + '" style="stroke-width:' + ROAD[w.type][0] + 'px" d="' + D(w) + '"/>').join('') + '</g>';
    // 2. street names
    out += '<g class="rd-names" aria-hidden="true">' + placedLabels().map((w, i) => '<path id="lp' + i + '" d="' + labelPath(w) + '" fill="none"/><text class="rd-name"><textPath href="#lp' + i + '" startOffset="50%" text-anchor="middle">' + esc(NM(w.name)) + '</textPath></text>').join('') + '</g>';
    // 3. selected street
    if (S.selected) out += '<path class="sel-ring" style="stroke-width:' + (ROAD[S.selected.type][0] + 7) + 'px" d="' + D(S.selected) + '"/>';
    // 5. route: white casing, then the route line; fastest is a quiet dashed line underneath
    let pins = '';
    if (rt) {
      // the route is drawn from its own ordered edges (each edge's real a and b), never from the whole way
      const fd = edgesPath(rt.fast.edges), cd = edgesPath(rt.chosen.edges);
      out += '<g class="route-layer">' + fd.map(d => '<path class="fast-route" d="' + d + '"/>').join('') + cd.map(d => '<path class="chosen-case" d="' + d + '"/>').join('') + cd.map(d => '<path class="chosen-route" d="' + d + '"/>').join('') + '</g>';
      const e0 = rt.chosen.edges[0], e1 = rt.chosen.edges[rt.chosen.edges.length - 1], a = project(e0.a), b = project(e1.b);
      pins = '<circle class="pin-start" cx="' + a[0].toFixed(1) + '" cy="' + a[1].toFixed(1) + '" r="7"/><circle class="pin-end" cx="' + b[0].toFixed(1) + '" cy="' + b[1].toFixed(1) + '" r="7.5"/><circle class="pin-end-dot" cx="' + b[0].toFixed(1) + '" cy="' + b[1].toFixed(1) + '" r="2.6"/>';
    }
    // accessibility layer, drawn over the route so its colour shows along the centreline: halo, line along the centreline, one hazard marker
    let ov = '', mk = '';
    ways.forEach(w => {
      const s = status(w), steps = R.hasSteps(w, R.effectiveTags(w, S.contributions)), d = D(w), ow = overlayW(w);
      ov += '<g class="ov ' + s + '" style="--ow:' + ow + 'px">' + (s === 'unknown' ? '' : '<path class="ov-halo" d="' + d + '"/>') + (steps && s !== 'unknown' ? '' : '<path class="ov-line" d="' + d + '"/>') + (s === 'danger' && !steps ? '<path class="ov-stripe" d="' + d + '"/>' : '') + '</g>';
    });
    out += '<g class="ov-layer">' + ov + '</g>';
    if (S.selected && S.selected.points.length > 1) mk += hazard(S.selected, status(S.selected));
    out += '<g class="mk-layer">' + mk + '</g><g class="pins">' + pins + '</g>';
    // 6. invisible, wider hit targets so thin footways stay clickable
    out += '<g class="hits">' + ways.map(w => '<g class="way-hit" data-way="' + w.id + '"><path class="hit" d="' + D(w) + '"/>' + (w.points.length > 1 ? hazard(w, status(w)).replace('class="mk ', 'class="mk mk-hover ') : '') + '</g>').join('') + '</g>';
    return out;
  }
  // legend swatch: a tiny road with the same overlay style as the map
  function swatch(k) {
    const line = '<path d="M3 8H35"/>';
    if (k === 'stairs') return '<svg class="sw" viewBox="0 0 38 16" aria-hidden="true"><path class="rc-X sw-case" d="M3 8H35" style="stroke-width:7px"/><path class="rf-X sw-fill" d="M3 8H35" style="stroke-width:4.5px"/></svg>';
    if (k === 'route') return '<svg class="sw" viewBox="0 0 38 16" aria-hidden="true"><path class="chosen-case sw-solid" d="M3 8H35"/><path class="chosen-route sw-solid" d="M3 8H35"/></svg>';
    if (k === 'fast') return '<svg class="sw" viewBox="0 0 38 16" aria-hidden="true"><path class="fast-route" d="M3 8H35"/></svg>';
    return '<svg class="sw" viewBox="0 0 38 16" aria-hidden="true"><path class="rc-T sw-case" d="M3 8H35" style="stroke-width:10px"/><path class="rf-T sw-fill" d="M3 8H35" style="stroke-width:7px"/><g class="ov ' + k + '" style="--ow:3px">' + (k === 'unknown' ? '' : '<path class="ov-halo" d="M3 8H35"/>') + '<path class="ov-line" d="M3 8H35"/>' + (k === 'danger' ? '<path class="ov-stripe" d="M3 8H35"/>' : '') + '</g>' + (k === 'danger' ? '<g class="mk danger" transform="translate(19 8)"><circle r="6"/><path d="M0-2.8v3M0 2.8v.1"/></g>' : '') + '</svg>';
  }

  // The map key sits behind a small button in the map corner, closed by default, so the map is not crowded.
  function legendUI() {
    const items = [['safe', 'آمن: خط أخضر متصل'], ['medium', 'تحذير: خط أصفر متقطع'], ['danger', 'خطر: خط أحمر مع علامة'], ['unknown', 'غير معروف: نقاط رمادية'], ['stairs', 'سلالم'], ['route', 'طريقك المختار'], ['fast', 'الأسرع']];
    return '<button type="button" class="legend-btn" data-act="legend" aria-expanded="' + S.legend + '" aria-controls="legendpanel" aria-label="' + L('مفتاح الخريطة', 'Map key') + '">' + L('؟', '?') + '</button>' +
      '<div class="legend-panel" id="legendpanel"' + (S.legend ? '' : ' hidden') + '><strong>' + L('مفتاح الألوان والأشكال', 'Colour and shape key') + '</strong><div class="lg-list">' +
      items.map(([k, t]) => '<span class="lg-item">' + swatch(k) + '<small>' + t + '</small></span>').join('') + '</div></div>';
  }
  function areaPicker() {
    return '<div class="area-picker" role="group" aria-label="' + L('اختر المنطقة', 'Choose an area') + '"><span class="area-label">' + L('المنطقة', 'Area') + '</span>' +
      INDEX.map(a => '<button type="button" id="area-' + a.id + '" data-act="area" data-area="' + a.id + '" aria-pressed="' + (a.id === area.id) + '"' + (a.id === area.id ? ' class="on"' : '') + '><span class="area-city">' + areaShort(a) + '</span><small>' + a.place[isEn() ? 'en' : 'ar'] + '</small></button>').join('') + '</div>';
  }

  // ---- the two candidates, what each costs, and what the data does not know ----
  function computeResult(s, e, p) {
    const a = R.streetNode(s), b = R.streetNode(e, true);
    if (!a || !b) return null;
    // two different values can resolve to the same node: that is an already-arrived trip, not a route with no edges
    if (a === b) return { same: true };
    const chosen = R.dijkstra(a, b, p, S.contributions, false), fast = R.dijkstra(a, b, p, S.contributions, true);
    if (!chosen || !fast) return null;
    // a tie in the persona cost goes to the fastest route, and the fastest is the shorter distance at the
    // same speed, so the chosen route is never worse than it on the factors the persona is scored on
    const pc = edges => edges.reduce((t, ed) => t + R.edgeWeight(ed, p, S.contributions, false), 0);
    // the persona optimum wins whenever it is finite, even when the page has no count-based sentence for it;
    // the fastest route is used only on a real score tie (documented tolerance), and a route the persona
    // cannot pass is never presented as a choice
    const TIE = 1e-6;
    const cc = pc(chosen.edges), fc = pc(fast.edges);
    const snap = { area: area.id, start: s, end: e, persona: p }; // what this result was computed for
    if (isFinite(cc) && cc < fc - TIE) return { chosen, fast, snap };
    if (isFinite(fc)) return { chosen: fast, fast, snap };
    if (isFinite(cc)) return { chosen, fast, snap };
    return null;
  }
  // the map never opens empty: the persona's own pair is routed as soon as an area is ready
  function autoRoute() {
    if (!S.start || !S.end || S.start === S.end) return;
    const r = computeResult(S.start, S.end, S.persona);
    if (r && !r.same) { S.result = r; S.recalc = false; } routeRev++;
  }
  // the same two routes scored with the persona's own weights, so the candidates can be compared honestly
  const costOf = (edges, p) => edges.reduce((t, e) => t + R.edgeWeight(e, p, S.contributions, false), 0);
  const costMin = v => (isFinite(v) ? F(Math.round(v / 6) / 10) : L('غير قابل للمرور', 'not passable'));
  // the score is minutes of walking under the persona weights, so the number carries that unit
  const costCell = edges => { const v = costOf(edges, S.persona); return costMin(v) + (isFinite(v) ? ' <span class="cand-unit">' + L('دقيقة مكافئة', 'equivalent minutes') + '</span>' : ''); };
  function gaps(edges) {
    const uniq = [...new Map(edges.map(e => [e.way.id, e.way])).values()];
    const tags = uniq.map(w => R.effectiveTags(w, S.contributions));
    return { n: uniq.length, noLit: tags.filter(t => !t.l).length, noSurface: tags.filter(t => !t.s).length,
      noIncline: tags.filter(t => !t.i).length, noTactile: tags.filter(t => !t.t).length,
      noWheel: tags.filter(t => !t.w).length, unknown: tags.filter(t => R.isUnknown(t, S.persona)).length };
  }
  // the concrete reasons this route won, each one a number read off the two routes
  function reasons(chosen, fast) {
    const c = routeStats(chosen.edges), f = routeStats(fast.edges), out = [], pl = n => (n === 1 ? '' : 's');
    if (c.steps < f.steps) out.push(L('يتجنب السلالم في ' + CNT(f.steps - c.steps, 'seg'), 'avoids stairs on ' + CNT(f.steps - c.steps, 'seg')));
    if (c.unlit < f.unlit) out.push(L('يتجنب ' + CNT(f.unlit - c.unlit, 'unlit'), 'avoids ' + CNT(f.unlit - c.unlit, 'unlit')));
    if (c.unknown < f.unknown) out.push(c.unknown === 0
      ? L('لا يترك أي مقطع مجهول', 'leaves no unknown segment')
      : L('يقلّل المقاطع غير المعروفة من ' + (f.unknown < 3 ? CNT(f.unknown, 'seg') : F(f.unknown)) + ' إلى ' + (c.unknown < 3 ? CNT(c.unknown, 'seg') : F(c.unknown)), 'cuts unknown segments from ' + F(f.unknown) + ' to ' + F(c.unknown)));
    if (c.rough < f.rough) out.push(L('سطح أملس في ' + CNT(f.rough - c.rough, 'segX'), 'a smooth surface on ' + CNT(f.rough - c.rough, 'segX')));
    if (c.tactile > f.tactile) out.push(L('يمرّ على ' + CNT(c.tactile - f.tactile, 'tactile'), 'passes ' + CNT(c.tactile - f.tactile, 'tactile')));
    return out;
  }
  // ready examples: each one loads a pair that is really stored in that area's data
  function presetsUI() {
    const ps = [['berkeley', 'wheelchair', L('بيركلي: كرسي متحرك', 'Berkeley · wheelchair')],
      ['alexandria', 'blind', L('الإسكندرية: مكفوف أو ضعيف البصر', 'Alexandria · blind or low vision')],
      ['riyadh', 'night', L('الرياض: ليلًا', 'Riyadh · night')]];
    return '<div class="presets" role="group" aria-label="' + L('أمثلة', 'Examples') + '"><span class="presets-label">' + L('أمثلة', 'Examples') + '</span>' +
      ps.map(([a, pe, t]) => '<button type="button" data-act="preset" data-area="' + a + '" data-persona="' + pe + '">' + t + '</button>').join('') + '</div>' +
      // below 1200px the same three examples are one compact row, so the planner keeps the button above the fold
      '<label class="presets-compact"><span>' + L('أمثلة', 'Examples') + '</span><select id="presetSel"><option value="">' + L('اختر مثالًا', 'Choose one') + '</option>' +
      ps.map(([a, pe, t]) => '<option value="' + a + '|' + pe + '">' + t + '</option>').join('') + '</select></label>';
  }
  let presetOpensRoute = false;
  function preset(id, persona) {
    if (area && area.id === id) {
      S.persona = persona; S.pairTouched = false; S.result = null; routeRev++; S.selected = null; S.errCode = ''; S.recalc = false; S.legend = false;
      personaPair(true); autoRoute();
      S.live = L('مثال جاهز: ' + areaShort() + '، احتياج «' + PP(persona, 'name') + '».', 'Ready example: ' + areaShort() + ', ' + PP(persona, 'name') + '.');
      if (S.result) S.tab = 'route'; // an example shows its result, like the main button does
      return render();
    }
    presetOpensRoute = true;
    switchArea(id, persona);
  }
  // the small result strip under the map: distance, time, how much of the route the data does not know, and the trade
  // the same three numbers as the strip under the map, in one line in the map header, so the result is on screen
  // at 1366x768 without scrolling. It reads the same result object, so the two can never disagree.
  function quickBar() {
    const r = S.result; if (!r) return '';
    const g = gaps(r.chosen.edges), cm = Math.max(1, Math.ceil(r.chosen.length / 78)), share = g.n ? Math.round(g.unknown / g.n * 100) : 0;
    const item = v => '<span class="qi">' + v + '</span>', dot = '<i class="dot" aria-hidden="true">·</i>';
    const c = routeStats(r.chosen.edges), f = routeStats(r.fast.edges), fm = Math.max(1, Math.ceil(r.fast.length / 78));
    // the line leads with what the route was chosen for; the distance and the time follow, and no bare percentage
    return '<div class="map-quick">' + item('<b>' + esc(leadPhrase(c, f, cm, fm)) + '</b>') + dot +
      item(F(Math.round(r.chosen.length)) + L(' م', ' m')) + dot + item(MIN(cm)) + '</div>';
  }
  function mapResultStrip() {
    const r = S.result;
    if (!r) return '';
    const cm = Math.max(1, Math.ceil(r.chosen.length / 78)), fm = Math.max(1, Math.ceil(r.fast.length / 78));
    const c = routeStats(r.chosen.edges), f = routeStats(r.fast.edges), miss = unknownCompare(c, f);
    return '<div class="map-result"><dl>' +
      '<div><dt>' + L('لماذا اختير', 'Why this route') + '</dt><dd>' + esc(leadPhrase(c, f, cm, fm)) + '</dd></div>' +
      '<div><dt>' + L('المسافة', 'Distance') + '</dt><dd>' + F(Math.round(r.chosen.length)) + L(' م', ' m') + '</dd></div>' +
      '<div><dt>' + L('الوقت', 'Time') + '</dt><dd>' + MIN(cm) + '</dd></div></dl>' +
      (miss ? '<p class="why-unknown">' + esc(miss) + '</p>' : '') +
      '<p class="trade">' + esc(bought(cm, fm)) + '</p>' +
      '<button type="button" class="link-btn" data-tab="route">' + L('التفاصيل والخطوات', 'Details and steps') + '</button></div>';
  }

  function mapView() {
    const rt = S.result, chosenIds = new Set(rt ? rt.chosen.edges.map(e => e.way.id) : []), fastIds = new Set(rt ? rt.fast.edges.map(e => e.way.id) : []);
    const layers = mapLayers(chosenIds, fastIds);
    const sel = S.selected;
    const sheet = sel ? '<div class="street-sheet"><button class="sheet-close" aria-label="إغلاق" data-act="close-sheet">' + icon('close') + '</button><p class="eyebrow">' + TN(sel.type) + '</p><h2><bdi lang="' + nameLang() + '">' + esc(sel.name ? NM(sel.name) : 'شارع بلا اسم في الخريطة') + '</bdi></h2><dl>' +
      [['الإنارة', 'l'], ['مناسب للكرسي', 'w'], ['الميل', 'i'], ['السطح', 's'], ['رصيف التحسس', 't']].map(([l, k]) => '<div><dt>' + l + '</dt><dd>' + esc(tagWord(k, sel.tags[k])) + '</dd></div>').join('') + '</dl><button class="primary" data-act="add-tag">أضف معلومة</button>' + (S.result && S.selPv ? '<div class="sheet-actions"><button type="button" data-act="sheet-start">' + L('ابدأ من هذا الشارع', 'Start from this street') + '</button><button type="button" data-act="sheet-end">' + L('انتهِ عند هذا الشارع', 'End at this street') + '</button></div>' : '') + '</div>' : '';
    return '<section role="tabpanel" id="panel-map" aria-labelledby="h1"><div class="hero"><div><p class="eyebrow">طريق يناسب احتياجك، لا الأسرع فقط · نموذج تجريبي</p><h1 id="h1" tabindex="-1">أين تريد أن تذهب؟</h1><p class="lead">اختر نقطتين في إحدى المناطق التجريبية الثلاث، واختر احتياجك، ودع Waywise يوازن بين الإنارة والسطح والميل والسلالم — بوضوح ومن دون تخمين.</p><p class="lead-short">' + L('يوازن Waywise بين الإنارة والسطح والميل والسلالم، ولا يخمّن.', 'Waywise weighs lighting, surface, slope and stairs, and never guesses.') + '</p></div><p class="data-chip"><span class="pulse" aria-hidden="true"></span>' + L('بيانات OpenStreetMap من ' + areaShort(), 'OpenStreetMap data from ' + areaShort()) + ' · ' + L(F(ways.length) + ' مقطع شارع', F(ways.length) + ' street segments') + '</p></div>' +
      '<div class="map-layout"><div class="planner card">' + presetsUI() + '<div class="fields-pair"><label>نقطة البداية<select id="start">' + opts(S.start, 'اختر شارعًا أو تقاطعًا') + '</select></label><button class="swap" aria-label="بدّل البداية والنهاية" data-act="swap">' + icon('swap') + '</button><label>نقطة النهاية<select id="end">' + opts(S.end, 'اختر شارعًا أو تقاطعًا') + '</select></label></div><p class="hint">اختر من القائمة، أو انقر على الخريطة.</p>' +
      '<fieldset class="persona-field"><legend>من سيمشي؟</legend><div class="persona-grid">' + Object.keys(personas).map(p => '<label class="' + (S.persona === p ? 'persona selected' : 'persona') + '"><input type="radio" name="persona" value="' + p + '"' + (S.persona === p ? ' checked' : '') + '><span class="persona-icon" aria-hidden="true">' + icon(personaIcon[p]) + '</span><strong>' + PP(p, 'name') + '</strong><small>' + PP(p, 'line') + '</small>' + (S.persona === p ? '<span class="persona-check" aria-hidden="true">' + icon('check') + '</span>' : '') + '</label>').join('') + '</div></fieldset>' +
      '<div class="priority-note"><strong>كيف نختار؟</strong><p>' + PP(S.persona, 'priorities') + '</p></div>' + (S.errCode ? '<p class="alert" role="alert">' + esc(MSG[S.errCode]()) + '</p>' : '') +
      '<p class="recalc-hint" role="status">' + (S.recalc ? L('اضغط «احسب الطريق» مرة أخرى.', 'Press "Find the route" again.') : '') + '</p><button class="primary calc" data-act="calc" aria-disabled="' + (S.calculating || !(S.start && S.end) ? 'true' : 'false') + '"' + (S.calculating ? ' disabled' : '') + '>' + icon('route') + (S.calculating ? 'جارٍ حساب الطريق…' : (S.result ? L('احسب الطريق من جديد', 'Recalculate route') : 'احسب الطريق')) + '</button></div>' +
      '<div class="map-card card">' + areaPicker() + '<div class="map-toolbar"><div class="map-label"><span class="map-pin">' + icon('pin') + '</span><div class="map-label-text"><strong>' + areaName() + '</strong><small>' + L('منطقة تجريبية: ' + areaExt() + ' مترًا من الشوارع المرسومة', 'A demo area: ' + areaExt() + ' m of mapped streets') + '</small></div></div><div><button aria-label="تكبير" data-act="zin">' + icon('plus') + '</button><button aria-label="تصغير" data-act="zout">' + icon('minus') + '</button><button aria-label="إعادة ضبط الخريطة" data-act="zreset">' + icon('locate') + '</button></div></div>' +
      '<div class="map-wrap" dir="ltr" role="group" aria-label="' + L('خريطة تجريبية لمنطقة ' + areaName() + '. يمكنك الاستغناء عنها واستخدام القوائم بدلًا منها.', 'Demo map of ' + areaName() + '. You can skip it and use the lists instead.') + '" tabindex="0" id="mapwrap"><svg id="mapsvg" viewBox="' + S.vb.x.toFixed(1) + ' ' + S.vb.y.toFixed(1) + ' ' + S.vb.w.toFixed(1) + ' ' + S.vb.h.toFixed(1) + '" aria-hidden="true"><defs><pattern id="steps" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="currentColor" stroke-width="3"/></pattern></defs><g id="mapg" transform="translate(' + S.pan.x + ' ' + S.pan.y + ') scale(' + S.zoom + ')" style="transform-origin:' + (S.vb.x + S.vb.w / 2).toFixed(1) + 'px ' + (S.vb.y + S.vb.h / 2).toFixed(1) + 'px">' + layers + '</g></svg><div class="map-caption">انقر على شارع لاختياره</div>' +
      legendUI() + '</div>' + sheet + quickBar() + mapResultStrip() + '</div></div></section>';
  }

  function stepGroups() {
    if (!S.result) return [];
    return S.result.chosen.edges.reduce((a, e) => { const l = a[a.length - 1]; if (l && l[0].way.id === e.way.id) l.push(e); else a.push([e]); return a; }, []);
  }
  // What the data says about one segment. A missing tag is always "unknown", never "safe".
  const SURF_AR = { asphalt: 'أسفلت', concrete: 'خرسانة', paving_stones: 'حجر رصيف', brick: 'طوب', wood: 'خشب', decomposed_granite: 'جرانيت مفكك', glass: 'زجاج', 'glass;metal': 'زجاج ومعدن', 'anti-slip': 'مانع للانزلاق', terrazzo: 'تيرازو', paved: 'مرصوف', dirt: 'تراب', compacted: 'تراب مدكوك', 'concrete:plates': 'ألواح خرسانة', stepping_stones: 'حجارة متفرقة' };
  const SURF_EN = { asphalt: 'asphalt', concrete: 'concrete', paving_stones: 'paving stones', brick: 'brick', wood: 'wood', decomposed_granite: 'decomposed granite', glass: 'glass', 'glass;metal': 'glass and metal', 'anti-slip': 'anti-slip', terrazzo: 'terrazzo', paved: 'paved', dirt: 'dirt', compacted: 'compacted dirt', 'concrete:plates': 'concrete slabs', stepping_stones: 'stepping stones' };
  const surfName = v => (isEn() ? (SURF_EN[v] || v) : (SURF_AR[v] || v));
  const incName = v => (v === 'up' ? L('صاعد', 'up') : v === 'down' ? L('هابط', 'down') : v === 'steep' ? L('حاد', 'steep') : v);
  // a tag value as words, for the street sheet: the data stores "yes" and "asphalt", not a sentence
  const tagWord = (k, v) => {
    if (!v) return L('غير معروف', 'unknown');
    if (k === 'l') return v === 'yes' ? L('مضاء', 'lit') : L('غير مضاء', 'unlit');
    if (k === 'w') return v === 'yes' ? L('نعم', 'yes') : v === 'no' ? L('لا', 'no') : L('محدود', 'limited');
    if (k === 'i') return incName(v);
    if (k === 's') return surfName(v);
    if (k === 't') return v === 'yes' ? L('موجود', 'present') : L('غير موجود', 'none');
    return v;
  };
  function segState(way) {
    const t = R.effectiveTags(way, S.contributions);
    return { steps: way.type === 'X' || t.steps === 'yes', lit: t.l === 'yes' ? 'yes' : t.l === 'no' ? 'no' : 'unknown', surface: t.s || '', incline: t.i || '', tactile: t.t === 'yes' ? 'yes' : t.t === 'no' ? 'no' : 'unknown' };
  }
  const litChip = v => '<span class="chip ' + (v === 'yes' ? 'ok' : v === 'no' ? 'bad' : 'unk') + '">' + (v === 'yes' ? L('مضاء', 'lit') : v === 'no' ? L('غير مضاء', 'unlit') : L('الإنارة غير معروفة', 'lighting unknown')) + '</span>';
  const tacChip = v => '<span class="chip ' + (v === 'yes' ? 'ok' : v === 'no' ? 'warn' : 'unk') + '">' + (v === 'yes' ? L('رصيف تحسس', 'tactile paving') : v === 'no' ? L('بلا رصيف تحسس', 'no tactile paving') : L('رصيف التحسس غير معروف', 'tactile unknown')) + '</span>';
  const stepName = w => (w.name ? NM(w.name) : L('شارع بلا اسم في الخريطة', 'a street unnamed on the map'));
  // the chips under a step: what is known, and what is not. A chip only says "unknown" for a field the chosen
  // need actually requires, so the chips and the unknown count in the summary cannot read as a disagreement
  function stepChips(way) {
    const st = segState(way), t = R.effectiveTags(way, S.contributions), req = R.missingFields(t, S.persona);
    const need = k => req.includes(k);
    return (st.steps ? '<span class="chip bad">' + L('سلالم', 'stairs') + '</span>' : '') +
      (st.lit !== 'unknown' || need('l') ? litChip(st.lit) : '') +
      (st.surface || need('s') ? '<span class="chip ' + (st.surface ? (R.SMOOTH.has(st.surface) ? 'ok' : 'warn') : 'unk') + '">' + (st.surface ? L('السطح: ' + surfName(st.surface), 'surface: ' + surfName(st.surface)) : L('السطح غير معروف', 'surface unknown')) + '</span>' : '') +
      (st.incline || need('i') ? '<span class="chip ' + (st.incline ? (['0', 'no', 'yes'].includes(st.incline) ? 'ok' : 'warn') : 'unk') + '">' + (st.incline ? L('الميل: ' + incName(st.incline), 'slope: ' + incName(st.incline)) : L('الميل غير معروف', 'slope unknown')) + '</span>' : '') +
      (st.tactile !== 'unknown' || need('t') ? tacChip(st.tactile) : '');
  }
  // a warning mark only when this segment is bad, or unknown, for the persona that is walking
  function stepWarn(way) {
    const st = status(way), t = R.effectiveTags(way, S.contributions);
    if (st === 'danger') return '<span class="step-warn bad">' + icon('warn') + L('مقطع غير مناسب لك', 'a segment that does not suit you') + '</span>';
    // the same predicate the headline counts with, so the steps and the summary can never disagree
    if (R.isUnknown(t, S.persona)) return '<span class="step-warn unk">' + icon('warn') + L('معلومات غير معروفة عن هذا الاحتياج', 'information that is unknown for this need') + '</span>';
    return '';
  }
  // the line on the page: the street and the distance. The state of the street is shown as chips under it.
  function stepLine(i, way, len) {
    return isEn() ? (i ? 'Keep walking on ' : 'Start on ') + stepName(way) + ' for ' + F(Math.round(len)) + ' m.'
      : (i ? 'تابع المشي على ' : 'ابدأ من ') + stepName(way) + ' لمسافة ' + CNT(Math.round(len), 'm') + '.';
  }
  // the same step as words, for Listen: the line plus every fact the chips show, and the same warning
  function stepBody(i, way, len) {
    const st = segState(way), stt = status(way);
    // the facts of a segment as one spoken sentence, in the shape each language uses
    const facts = (st.steps ? [L('به سلالم', 'it has stairs')] : []).concat([
      st.lit === 'yes' ? L('وهو مضاء', 'it is lit') : st.lit === 'no' ? L('وهو غير مضاء', 'it is unlit') : L('وإنارته غير معروفة', 'its lighting is unknown'),
      st.surface ? L('وسطحه ' + surfName(st.surface), 'the surface is ' + surfName(st.surface)) : L('وسطحه غير معروف', 'the surface is unknown'),
      st.incline ? L('وميله ' + incName(st.incline), 'the slope is ' + incName(st.incline)) : L('وميله غير معروف', 'the slope is unknown'),
      st.tactile === 'yes' ? L('وبه رصيف تحسس', 'there is tactile paving') : st.tactile === 'no' ? L('ولا رصيف تحسس به', 'there is no tactile paving') : L('ورصيف التحسس غير معروف', 'tactile paving is unknown')]);
    const spoken = isEn()
      ? facts.map((f, k) => (k ? f : f.charAt(0).toUpperCase() + f.slice(1))).join(', ').replace(/, ([^,]*)$/, ' and $1')
      : facts.join('، ');
    return stepLine(i, way, len) + ' ' + spoken + '.' +
      (stt === 'danger' ? L(' تنبيه: هذا المقطع غير مناسب لك.', ' Warning: this segment does not suit you.')
        : stt === 'unknown' ? L(' تنبيه: معلومات غير معروفة عن هذا الاحتياج.', ' Warning: information is unknown for this need.') : '');
  }
  function stepTexts() {
    const gs = stepGroups();
    return gs.map((g, i) => F(i + 1) + '. ' + stepBody(i, g[0].way, g.reduce((s, e) => s + e.length, 0)))
      .concat(F(gs.length + 1) + L('. وصلت إلى وجهتك: ', '. You have arrived: ') + placeLabel(S.end) + '.');
  }
  // the numbers one route is made of, so two routes can be compared on facts and not on adjectives
  function routeStats(edges) {
    // the same edges are scored several times per screen; the answer only changes with the route or the persona
    const side = S.result ? (edges === S.result.chosen.edges ? 'c' : edges === S.result.fast.edges ? 'f' : '') : '';
    if (side && S.result._st && S.result._stPersona === S.persona && S.result._stRev === routeRev && S.result._st[side]) return S.result._st[side];
    const uniq = [...new Map(edges.map(e => [e.way.id, e.way])).values()];
    const tags = uniq.map(w => R.effectiveTags(w, S.contributions));
    const out = { uniq, tags, steps: uniq.filter((w, i) => R.hasSteps(w, tags[i])).length, lit: tags.filter(t => t.l === 'yes').length, knownLit: tags.filter(t => t.l).length,
      unlit: tags.filter(t => t.l === 'no').length, tactile: tags.filter(t => t.t === 'yes').length,
      rough: tags.filter(t => t.s && !R.SMOOTH.has(t.s)).length, unknown: tags.filter(t => R.isUnknown(t, S.persona)).length };
    if (side) { S.result._st = S.result._st || {}; S.result._st[side] = out; S.result._stPersona = S.persona; S.result._stRev = routeRev; }
    return out;
  }
  // one sentence saying what the chosen route bought over the fastest one, computed from the two routes
  // the reasons the chosen route is the one shown, in the same words the cards and the route panel use
  function winsOf(c, f) {
    const wins = [];
    if (c.steps < f.steps) wins.push(c.steps === 0 ? L('بلا سلالم', 'no stairs') : L('سلالم أقل', 'fewer stairs'));
    if (c.unlit < f.unlit) wins.push(c.unlit === 0 ? L('بلا مقاطع غير مضاءة', 'no unlit segments') : L('مقاطع غير مضاءة أقل', 'fewer unlit segments'));
    else if (f.knownLit && c.knownLit && c.lit / c.knownLit > f.lit / f.knownLit + 0.05) wins.push(L('مقاطع أكثر إنارة', 'more lit segments'));
    if (c.tactile > f.tactile) wins.push(L('رصيف تحسس أكثر', 'more tactile paving'));
    if (c.rough < f.rough) wins.push(L('سطح أملس أكثر', 'a smoother surface'));
    if (c.unknown < f.unknown) wins.push(L('معلومات ناقصة أقل', 'fewer missing facts'));
    return wins;
  }
  // the one phrase the strip leads with: what this route was chosen for, not a percentage
  function leadPhrase(c, f, cm, fm) {
    const wins = winsOf(c, f);
    if (wins.length) return isEn() ? wins.slice(0, -1).join(', ') + (wins.length > 1 ? ' and ' : '') + wins[wins.length - 1] : wins.join(' و');
    const d = cm - fm;
    return d > 0 ? BY(d, 'min', 'longer')
      : d < 0 ? BY(-d, 'min', 'shorter')
        : L('نفس وقت الأسرع', 'the same time as the fastest');
  }
  // missing facts are named and compared with the fastest, never shown as a bare percentage
  function unknownCompare(c, f) {
    if (!c.unknown) return '';
    const fields = missingList(c.tags);
    const named = fields.map(k => FIELD_NAMES[k]());
    const list = isEn() ? named.join(', ') : named.join('، ');
    const all = c.unknown === c.uniq.length, allF = f.unknown === f.uniq.length;
    const of = all ? '' : L(' من ' + CNT(c.uniq.length, 'seg'), ' of ' + F(c.uniq.length) + ' segments');
    const ofF = allF ? L(' في كل مقاطع الأسرع', ' on every segment of the fastest') : L(' من ' + F(f.uniq.length) + ' في الأسرع', ' of ' + F(f.uniq.length) + ' on the fastest');
    // plain words, the way a person would say it: this route is missing three facts, and here is how the fastest
    // route compares, without a clause that has to be read twice
    const countWord = all ? L('كل مقاطعه', 'every segment') : L(F(c.unknown) + of, F(c.unknown) + of);
    const head = L('هذا الطريق ينقصه', 'This route is missing') + ' ' + (fields.length ? CNT(fields.length, 'fact') : L('بعض المعلومات', 'some facts')) + ' ' + L('في', 'on') + ' ' + countWord;
    const tail = allF ? L('، والأسرع ينقصه الشيء نفسه في كل مقاطعه.', ', and the fastest route is missing the same facts on all of its segments.')
                      : L('، والأسرع ينقصه ' + F(f.unknown) + ofF + '.', ', and the fastest route is missing ' + F(f.unknown) + ofF + '.');
    return head + (list ? ': ' + list : '') + tail;
  }
  function bought(cm, fm) { return boughtBase(cm, fm); }
  function boughtNotes(cm, fm) {
    const d0 = cm - fm, extra = [];
    // the honest case the room found: nothing on this route is tagged for this need, so the comparison the sentence
    // makes is about stairs alone, and the sentence has to say that instead of implying the need was weighed
    const blind = S.result.chosen.edges.length > 0 && R && R.isUnknown && S.result.chosen.edges.every(e => R.isUnknown(e.way.tags, S.persona));
    if (blind) extra.push(L('لا مقطع على هذا الطريق موسوم لهذا الاحتياج، فلم نستطع وزنه: الاختيار قام على ما هو موسوم فقط.', 'No segment on this route is tagged for this need, so it could not be weighed: the choice rests on what is tagged.'));
    if (d0 > 0 && fm > 0 && cm > fm * 1.5) extra.push(L('الطريق يستغرق ' + (Math.round(cm / fm * 10) / 10) + ' أضعاف الأسرع، لأن الترتيب يقوم على احتياجك لا على السرعة.', 'This route takes ' + (Math.round(cm / fm * 10) / 10) + ' times the fastest, because the route is scored on your need, not on speed.'));
    return extra;
  }
  function boughtBase(cm, fm) {
    const c = routeStats(S.result.chosen.edges), f = routeStats(S.result.fast.edges), d = cm - fm;
    const dm = Math.round(S.result.chosen.length) - Math.round(S.result.fast.length); // the difference of the two printed distances, for when the minutes tie
    const head = d > 0 ? BY(d, 'min', 'longer') + L('، لكن ', ', but ')
      : d === 0 ? (Math.abs(dm) >= 20
        ? BY(Math.abs(dm), 'm', dm > 0 ? 'longer' : 'shorter') + L('، لكن ', ', but ')
        : L('نفس وقت الأسرع، لكن ', 'the same time as the fastest, but '))
        : BY(-d, 'min', 'shorter') + L('، و', ', and ');
    const wins = winsOf(c, f);
    if (!wins.length) {
      // the sentence must describe the route that was actually chosen: when the chosen route is not the fastest,
      // the honest difference is the score itself, not a fact we could count
      const ce = S.result.chosen.edges, fe = S.result.fast.edges;
      const same = ce.length === fe.length && ce.every((e, i) => e.way.id === fe[i].way.id);
      if (same) return L('الطريق الأسرع هو نفسه الأنسب لك في البيانات المتاحة، فلم نغيّره.', 'The fastest route is also the one that suits you best in the available data, so we did not change it.');
      const cc = costOf(ce, S.persona), fc = costOf(fe, S.persona);
      // the first clause is the difference the two cards show; the weighted cost is the second clause. The weighted
      // delta is never printed as a duration, so a negative number cannot reach the page, and the strip and the
      // panel read the same difference.
      const word = cc < fc ? L('أقل', 'lower') : cc > fc ? L('أعلى', 'higher') : L('متعادلة', 'the same');
      return cap(head + L('درجة التكلفة بمعايير احتياجك ' + word + ': ' + costMin(cc) + ' مقابل ' + costMin(fc) + ' للأسرع.',
        'the cost under your weights is ' + word + ': ' + costMin(cc) + ' against ' + costMin(fc) + ' for the fastest.'));
    }
    return cap(head + (isEn() ? wins.slice(0, -1).join(', ') + (wins.length > 1 ? ' and ' : '') + wins[wins.length - 1] : wins.join(' و')) + '.');
  }

  // a number as words, so the two cards can be read at a glance: "no stairs" against "2 stairs"
  function stepsWord(n) {
    if (n === 0) return L('بلا سلالم', 'no stairs');
    if (n === 1) return L('سلم واحد', '1 stair');
    if (n === 2) return L('سلمتان', '2 stairs');
    return L(F(n) + (n <= 10 ? ' سلالم' : ' سلمًا'), n + ' stairs');
  }
  // the fields the count is made of, named in the same words the explanation uses, so a number can never sit
  // beside a sentence that reads as if the data were known
  const FIELD_NAMES = {
    s: () => L('السطح', 'surface'), i: () => L('الميل', 'incline'), l: () => L('الإنارة', 'lighting'),
    w: () => L('مناسب للكرسي', 'wheelchair access'), t: () => L('رصيف التحسس', 'tactile paving')
  };
  const FIELD_ORDER = ['s', 'i', 'l', 'w', 't'];
  function missingList(tags) {
    const seen = new Set();
    tags.forEach(t => R.missingFields(t, S.persona).forEach(k => seen.add(k)));
    return FIELD_ORDER.filter(k => seen.has(k));
  }
  function unknownWord(n, fields) {
    if (n === 0) return L('بلا مقاطع غير معروفة', 'no unknown segments');
    const count = n === 1 ? L('مقطع واحد مجهول', '1 unknown segment') : n === 2 ? L('مقطعان مجهولان', '2 unknown segments') : L(F(n) + (n <= 10 ? ' مقاطع مجهولة' : ' مقطعًا مجهولًا'), n + ' unknown segments');
    const named = (fields || []).map(k => FIELD_NAMES[k]());
    if (!named.length) return count;
    return L(count + ' · معلومات ناقصة: ' + named.join('، '), count + ' · missing facts: ' + named.join(', '));
  }
  // the two cards must differ on the facts that matter: steps and unknown data, with time and distance kept small
  function compareCards(r, cm, fm) {
    const c = routeStats(r.chosen.edges), f = routeStats(r.fast.edges);
    const stepsTie = c.steps === f.steps, unknownTie = c.unknown === f.unknown;
    // each fact is a list item: a screen reader then says "list, 2 items" and pauses between them, instead of
    // reading "no stairs 17 unknown segments" as one run-on phrase. The long unknown line also steps down from the
    // short decisive one, so "no stairs" is the line the eye lands on and the caveat sits under it.
    const row = (v, tie, wide) => '<li class="cmp-fact' + (wide ? ' wide' : '') + '"><b>' + v + '</b>' + (tie ? '<em>' + L('لا فرق بينهما', 'same on both') + '</em>' : '') + '</li>';
    const card = (cls, who, st, min, len) => '<article class="' + cls + '"><span class="cmp-who">' + who + '</span><ul class="cmp-facts">' +
      row(stepsWord(st.steps), stepsTie) + row(unknownWord(st.unknown, missingList(st.tags)), unknownTie, true) +
      '</ul><small class="cmp-meta">' + MIN(min) + ' · ' + F(Math.round(len)) + L(' م', ' m') + '</small></article>';
    return '<div class="compare">' + card('', L('الأسرع', 'Fastest'), f, fm, r.fast.length) + card('chosen', L('المختار لك', 'Chosen for you'), c, cm, r.chosen.length) +
      '<p class="bought">' + esc(bought(cm, fm)) + '</p>' +
      (boughtNotes(cm, fm).length ? '<p class="bought-note">' + boughtNotes(cm, fm).map(esc).join(' ') + '</p>' : '') + '</div>';
  }

  // ---- the route guide: questions about this route, answered from this route ----
  // Two halves, on purpose. js/guide.js answers from the facts with no network at all, so the guide works on a
  // plane, on a bad connection, or when the model is out of quota. js/guide-ai.js asks a model only for the answers
  // the templates cannot write, and every number it returns is checked against the facts before it reaches the
  // page: a fluent wrong answer about a street is worse than a plain right one.
  const GUIDE = () => window.WW_GUIDE || null;
  const GUIDE_AI = () => window.WW_GUIDE_AI || { ask: () => Promise.resolve({ source: 'none', why: 'off' }) };

  // the facts object every answer is built from, and the only thing the model is ever shown
  function guideFacts() {
    const G = GUIDE(); if (!G || !S.result) return null;
    const cm = Math.max(1, Math.ceil(S.result.chosen.length / 78)), fm = Math.max(1, Math.ceil(S.result.fast.length / 78));
    const label = v => ({ ar: placeLabel(v), en: placeLabel(v) });
    try {
      return G.facts({
        persona: S.persona,
        chosenEdges: S.result.chosen.edges,
        fastestEdges: S.result.fast.edges,
        area: { ar: area.name.ar, en: area.name.en },
        from: label(S.start), to: label(S.end),
        contributions: S.contributions,
        nameOf: w => (w.name ? NM(w.name) : ''),
        whyText: { ar: bought(cm, fm), en: bought(cm, fm) },
        areaCoverage: { segments: counts.total, wheelchairTagged: counts.wheelchairTagged, tactileTagged: counts.tactileTagged, litKnown: counts.litKnown, lit: counts.lit }
      });
    } catch (e) { return null; }
  }
  // where an answer came from, said on the page: the data itself, or a model whose numbers we checked
  const GUIDE_SRC = () => ({
    data: L('محسوبة من بيانات هذا الطريق', 'computed from this route\'s data'),
    model: L('صياغة نموذج لغوي، وكل رقم فيها مطابق لبيانات الطريق', 'worded with a language model; every number in it matches the route data'),
    rejected: L('صياغة النموذج لم تطابق بيانات الطريق، فهذه الإجابة محسوبة من البيانات مباشرة', 'the wording from the model did not match the route data, so this answer is computed from the data itself'),
    pending: L('جارٍ البحث في بيانات الطريق…', 'looking through the route data…'),
    refusal: L('المساعد يجيب عن هذا الطريق فقط', 'the assistant answers only about this route')
  });
  // the conversation, one bubble per turn: the visitor on one side, the assistant on the other
  function guideEntry(i) {
    const e = S.guide.log[i]; if (!e) return '';
    const src = GUIDE_SRC()[e.src] || GUIDE_SRC().data;
    const last = i === S.guide.log.length - 1;
    // "explain more" belongs to the answer above it, so it sits with that answer, not under the input row
    const acts = e.a
      ? '<div class="chat-actions">' +
        '<button type="button" class="text-button" data-act="guide-speak" data-idx="' + i + '">' + icon('sound') + L('استمع للرد', 'Listen to the answer') + '</button>' +
        (last && e.src !== 'refusal'
          ? '<button type="button" class="text-button" data-act="guide-more">' + L('اشرح لي أكثر', 'Explain more') + '</button>'
          : '') +
        '</div>'
      : '';
    return '<div class="chat-msg me" data-qa="' + i + '"><p class="chat-bubble">' + esc(e.q) + '</p></div>' +
      '<div class="chat-msg ai">' + (e.a
        ? '<p class="chat-bubble">' + esc(e.a) + '</p><p class="chat-src">' + esc(src) + '</p>' + acts
        : '<p class="chat-bubble pending" aria-busy="true">' + esc(src) + '</p>') + '</div>';
  }
  // the two refusals he asked for, in his wording, each with its English line
  function refuseNoRoute() {
    return L('عذراً، يجب اختيار الطريق أولاً.', 'Sorry, you need to choose the route first.');
  }
  function refuseOutOfScope() {
    return L('لا أستطيع الوصول للمعلومة المطلوبة', 'I cannot reach the information you asked for.');
  }
  // a small button at the bottom of the screen opens the assistant; nothing of it sits in the page
  function guideAssistant() {
    const G = GUIDE(); if (!G) return '';
    const hasRoute = !!(S.result && guideFacts());
    const open = !!S.guide.open;
    let chat = '';
    if (!hasRoute) {
      chat = '<div class="chat-msg ai"><p class="chat-bubble">' + esc(refuseNoRoute()) + '</p></div>';
    } else if (S.guide.log.length) {
      chat = S.guide.log.map((_, i) => guideEntry(i)).join('');
    } else {
      const f = guideFacts();
      chat = '<div class="chat-msg ai"><p class="chat-bubble">' + esc(G.briefing(f, S.lang)) + '</p></div>';
    }
    // the suggested questions are there to start a conversation; once it has started they give the room to it
    const chips = (hasRoute && !S.guide.log.length)
      ? '<div class="guide-chips" role="group" aria-label="' + L('أسئلة جاهزة', 'Ready-made questions') + '">' +
        G.chips(guideFacts(), S.lang).map(c => '<button type="button" data-act="guide-ask" data-q="' + esc(c.q) + '">' + esc(c.q) + '</button>').join('') + '</div>'
      : '';
    const mic = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
    const form = hasRoute
      ? '<form id="gform" class="guide-form">' +
        '<label class="sr-only" for="gq">' + L('سؤالك عن هذا الطريق', 'Your question about this route') + '</label>' +
        '<input id="gq" type="text" autocomplete="off" placeholder="' + L('اكتب سؤالك…', 'Ask anything…') + '">' +
        (mic ? '<button type="button" class="guide-mic" data-act="guide-mic" aria-pressed="' + S.guide.mic + '" aria-label="' + L('اسأل بصوتك', 'Ask by voice') + '">' + icon(S.guide.mic ? 'stop' : 'mic') + '</button>' : '') +
        '<button type="submit" class="primary">' + L('اسأل', 'Ask') + '</button></form>'
      : '';
    const modeUI = hasRoute
      ? '<div class="guide-mode" role="group" aria-label="' + L('كيف يُكتب الرد', 'How the answer is written') + '">' +
        '<button type="button" data-act="guide-mode" data-mode="local" aria-pressed="' + (S.guide.mode === 'local') + '">' + L('على جهازك فقط', 'On this device only') + '</button>' +
        '<button type="button" data-act="guide-mode" data-mode="model" aria-pressed="' + (S.guide.mode === 'model') + '">' + L('بصياغة نموذج لغوي', 'Worded by a language model') + '</button>' +
        '<p class="guide-mode-note">' + (S.guide.mode === 'local'
          ? L('لا يخرج شيء من هذه الصفحة. الرد هو المحسوب من بيانات الطريق: أقصر وأبسط.', 'Nothing leaves this page. The answer is the one computed from the route data: shorter and plainer.')
          : L('يُرسل سؤالك وبيانات هذا الطريق إلى نموذج لغوي يصوغ الرد. لا يُرسل حساب ولا اسم ولا موقع جهاز.', 'Your question and this route\'s data go to a language model that words the reply. No account, name or device location is sent.')) + '</p></div>'
      : '';
    return '<button type="button" class="guide-fab" id="guidefab" data-act="guide-open" aria-label="' + L('افتح مساعد الطريق', 'Open the route guide') + '" aria-expanded="' + open + '" aria-controls="guidesheet">' + icon('sparkP') + '</button>' +
      (open
        ? '<div class="guide-sheet' + (hasRoute ? '' : ' compact') + '" id="guidesheet" role="dialog" aria-modal="true" aria-labelledby="guide-title">' +
          '<div class="guide-sheet-head"><h2 id="guide-title">' + L('مساعد الطريق', 'Route guide') + '</h2>' +
          '<button type="button" class="guide-close" data-act="guide-close" aria-label="' + L('إغلاق', 'Close') + '">' + icon('close') + '</button></div>' +
          '<div class="guide-chat" role="log" aria-live="polite">' + chat + '</div>' +
          (S.voiceCode ? '<p class="guide-voice' + (S.voiceCode === 'otherVoice' ? ' info' : '') + '" role="status">' + esc(S.voiceCode === 'noTTS' ? MSG.noTTS() : S.voiceCode === 'noVoice' ? MSG.noVoice() : S.voiceCode === 'otherVoice' ? MSG.otherVoice(S.voiceOther || '') : MSG.noStart()) + '</p>' : '') + modeUI + chips + form +
          '<p class="guide-privacy">' + (hasRoute
            ? (S.guide.mode === 'local'
              ? L('الوضع: على هذا الجهاز.', 'Mode: on this device.')
              : L('الوضع: نموذج لغوي.', 'Mode: language model.'))
            : L('لا شيء يُرسل قبل اختيار طريق.', 'Nothing is sent before a route is chosen.')) + '</p>' +
          (S.guide.code ? '<p class="note" role="status">' + esc(S.guide.code) + '</p>' : '') +
          '</div>'
        : '');
  }
  let guideToken = 0;
  async function askGuide(question, mode) {
    const G = GUIDE(); if (!G) return;
    const q = String(question || '').trim();
    if (!q) return;
    // no route yet: the assistant says so and answers nothing else
    const f = guideFacts();
    if (!f) { S.guide.log.push({ q, a: refuseNoRoute(), src: 'refusal' }); S.live = refuseNoRoute(); return render('gq'); }
    // the same request typed instead of tapped means the same thing
    if (!mode && /^(explain more|tell me more|more detail|more details|اشرح( لي)? أكثر|المزيد|تفاصيل أكثر)/i.test(q)) mode = 'more';
    const lang = S.lang, rev = routeRev, token = ++guideToken;
    const det = G.answer(q, f, lang);
    S.guide.code = ''; S.voiceCode = '';
    // a question the templates can answer is answered at once, with no network: the answer is the same, and the
    // voice starts without waiting for a model that could only put it in other words
    // outside the route: a plain refusal, with no model call and no guess
    if (det.intent === 'fallback' && mode !== 'more') {
      S.guide.log.push({ q, a: refuseOutOfScope(), src: 'refusal' });
      S.live = refuseOutOfScope();
      return render('gq');
    }
    if (det.intent !== 'fallback' && mode !== 'more') {
      S.guide.log.push({ q, a: det.text, src: 'data' });
      S.live = det.text;
      return render('gq');
    }
    // on-device mode: the answer is the computed one, and nothing is fetched. A question the templates cannot answer
    // is refused in the same words, and "explain more" gives the computed briefing.
    if (S.guide.mode === 'local') {
      const text = mode === 'more' ? G.briefing(f, lang) : (det.intent === 'fallback' ? refuseOutOfScope() : det.text);
      S.guide.log.push({ q, a: text, src: mode === 'more' ? 'data' : (det.intent === 'fallback' ? 'refusal' : 'data') });
      S.live = text;
      return render('gq');
    }
    const idx = S.guide.log.push({ q, a: '', src: 'pending' }) - 1;
    render('gq');
    const r = await GUIDE_AI().ask(q, f, lang, mode);
    if (token !== guideToken || rev !== routeRev || lang !== S.lang) return; // the route changed under the answer
    const entry = S.guide.log[idx]; if (!entry) return;
    if (r.source === 'model') { entry.a = r.text; entry.src = 'model'; }
    else { entry.a = mode === 'more' ? G.briefing(f, lang) : det.text; entry.src = r.source === 'rejected' ? 'rejected' : 'data'; }
    S.live = entry.a;
    render('gq');
  }
  // a guide answer read aloud through the same engine the route uses, so the speech rules are written once
  function guideSpeak(i) {
    const e = S.guide.log[i]; if (!e || !e.a) return;
    const nar = NAR();
    if (!nar.supported) return guideVoiceFail('noTTS');
    if (S.speaking) { ++speechToken; stopSpeech(); }
    const token = ++speechToken;
    // no voice list yet is not a reason to refuse: Android fills it late, and the engine may still speak. The tap
    // stays synchronous, and if nothing has started shortly after it, the panel says what is wrong.
    nar.refresh && nar.refresh();
    // silence is the worst outcome for a blind user: with no voice for this language but some other voice on the
    // device, the answer is still read, and the panel says which voice and that it is not the page language. Only a
    // device with no voices at all gets the "nothing to speak with" message.
    const list = nar.voices();
    if (!list.length) { /* Android publishes its list late: ask the engine anyway and watch for a start */ }
    else if (!nar.hasVoice(S.lang)) {
      const any = nar.anyVoice();
      if (!any) return guideVoiceFail('noVoice');
      S.voiceCode = 'otherVoice';
      S.voiceOther = any.lang;
    } else { S.voiceCode = ''; S.voiceOther = ''; }
    S.speaking = true; S.speakingGuide = true; S.speechIndex = 0; S.speechTotal = 1; S.voiceWait = true;
    render();
    const mine = nar.speak([e.a], S.lang, st => {
      if (token !== speechToken) return;
      if (st.type === 'step' || st.type === 'start') { if (S.voiceWait) { S.voiceWait = false; render(); } return; }
      if (st.type === 'end') { S.speaking = false; S.speakingGuide = false; S.voiceWait = false; S.speechIndex = 0; S.speechTotal = 0; render(); }
      else if (st.type === 'error') { S.speaking = false; S.speakingGuide = false; S.voiceWait = false; guideVoiceFail(st.code || 'noEngine'); }
    });
    if (!mine) { S.speaking = false; S.speakingGuide = false; S.voiceWait = false; return guideVoiceFail('noEngine'); }
    setTimeout(() => {
      if (token !== speechToken || !S.voiceWait) return;
      // the engine never started: name the reason the device actually has
      S.speaking = false; S.speakingGuide = false; S.voiceWait = false;
      guideVoiceFail(nar.hasVoice(S.lang) ? 'noStart' : 'noVoice');
    }, 1400);
  }
  // the assistant keeps its own failure line, inside the panel, where the button that failed is
  function guideVoiceFail(code) {
    S.voiceCode = code === 'noTTS' ? 'noTTS' : (code === 'noVoice' ? 'noVoice' : 'noStart');
    S.speaking = false; S.speakingGuide = false; S.voiceWait = false;
    S.live = code === 'noTTS' ? MSG.noTTS() : (code === 'noVoice' ? MSG.noVoice() : MSG.noStart());
    render();
  }
  // asking by voice, where the browser has a recogniser; the typed box is always there as the way that works
  let recog = null;
  function guideMic() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    if (recog) { try { recog.stop(); } catch (e) {} recog = null; S.guide.mic = false; return render(); }
    try { recog = new SR(); } catch (e) { recog = null; return; }
    recog.lang = isEn() ? 'en-US' : 'ar-EG';
    recog.interimResults = false; recog.maxAlternatives = 1;
    S.guide.mic = true; render();
    recog.onresult = ev => {
      const t = ev.results && ev.results[0] && ev.results[0][0] && ev.results[0][0].transcript;
      recog = null; S.guide.mic = false;
      if (t) askGuide(t); else render();
    };
    recog.onerror = () => { recog = null; S.guide.mic = false; S.guide.code = L('لم نسمع سؤالك. اكتبه، أو جرّب مرة أخرى.', 'We did not catch the question. Type it, or try again.'); render(); };
    recog.onend = () => { if (recog) { recog = null; S.guide.mic = false; render(); } };
    try { recog.start(); } catch (e) { recog = null; S.guide.mic = false; render(); }
  }

  function routeView() {
    if (!S.result) return '<section role="tabpanel" id="panel-route" aria-labelledby="h1" class="content-page route-page"><p class="eyebrow">نتيجة شفافة خطوة بخطوة</p><h1 id="h1" tabindex="-1">طريقك</h1><div class="empty card"><img src="assets/waywise-icon-navy.png" alt=""><p>لم تحسب طريقًا بعد. اختر البداية والنهاية ومن سيمشي في تبويب «الخريطة»، ثم اضغط «احسب الطريق».</p><button class="primary" data-tab="map">اذهب إلى الخريطة</button></div></section>';
    const r = S.result, cm = Math.max(1, Math.ceil(r.chosen.length / 78)), fm = Math.max(1, Math.ceil(r.fast.length / 78));
    const unique = [...new Map(r.chosen.edges.map(e => [e.way.id, e.way])).values()];
    const tags = unique.map(w => R.effectiveTags(w, S.contributions));
    const unknown = tags.filter(t => R.isUnknown(t, S.persona)).length, steps = unique.filter((w, i) => R.hasSteps(w, tags[i])).length, dark = tags.filter(t => t.l === 'no').length,
      rough = tags.filter(t => t.s && !R.SMOOTH.has(t.s)).length, tactile = tags.filter(t => t.t === 'yes').length, wheel = tags.filter(t => t.w === 'yes').length,
      knownSurface = tags.filter(t => t.s).length, knownLit = tags.filter(t => t.l), lit = knownLit.filter(t => t.l === 'yes').length;
    const gs = stepGroups(), rs = reasons(r.chosen, r.fast), gp = gaps(r.chosen.edges);
    const parts = [];
    if (tactile > 0) parts.push(L('يمر الطريق على ' + CNT(tactile, 'tactile') + ' ' + (tactile === 1 ? 'فيه' : tactile === 2 ? 'فيهما' : 'فيها') + ' رصيف تحسس.', 'The route passes ' + CNT(tactile, 'tactile') + ' with tactile paving.'));
    if (wheel > 0) parts.push(L('وفيه ' + CNT(wheel, 'wheelIn') + '.', F(wheel) + ' of its segments ' + (wheel === 1 ? 'is' : 'are') + ' tagged as wheelchair-friendly.'));
    const N = unique.length, pct = k => F(Math.round(k / N * 100));
    const where = k => (k === 0 ? (N === 1 ? L('في المقطع الوحيد', 'on the only segment') : L('في كل المقاطع', 'on every segment'))
      : k === N ? (N === 1 ? L('في المقطع الوحيد', 'on the only segment') : L('في كل المقاطع', 'on every segment'))
        : L('في ' + pct(k) + '٪ من المقاطع', 'on ' + pct(k) + '% of the segments'));
    parts.push(knownLit.length
      ? L('الإنارة معروفة ' + where(knownLit.length) + (lit === knownLit.length ? (N === 1 ? '، وهو مضاء.' : '، وكلها مضاءة.') : '، ومنها ' + CNT(lit, 'lit') + '.'),
        'Lighting is known ' + where(knownLit.length) + (lit === knownLit.length ? (N === 1 ? ', and it is lit.' : ', and all of them are lit.') : ', and ' + F(lit) + ' of them ' + (lit === 1 ? 'is' : 'are') + ' lit.'))
      : L('الإنارة غير معروفة ' + where(0) + ' على هذا الطريق.', 'Lighting is unknown ' + where(0) + ' of this route.'));
    parts.push(L('السطح ' + (knownSurface ? 'معروف ' : 'غير معروف ') + where(knownSurface) + '.',
      'The surface is ' + (knownSurface ? 'known ' : 'unknown ') + where(knownSurface) + '.'));
    if (unknown > 0) parts.push(L('ولم نعتبر المقطع المجهول آمنًا.', 'We did not count any unknown segment as safe.'));
    parts.push(L('هذا الاختيار مبني على بيانات OpenStreetMap لهذه المنطقة فقط، وقد يختلف الواقع.', 'This choice is based on OpenStreetMap data for this area only, and reality may differ.'));
    const explain = parts.join(' ');
    const warnItems = (steps > 0 && S.persona !== 'wheelchair' ? '<li>' + L('على هذا الطريق السلالم في ' + CNT(steps, 'seg') + '.', F(steps) + ' segment' + (steps === 1 ? ' has' : 's have') + ' stairs on this route.') + '</li>' : '') + (dark > 0 ? '<li>' + L('على هذا الطريق ' + CNT(dark, 'unlit') + '.', F(dark) + ' segment' + (dark === 1 ? '' : 's') + (dark === 1 ? ' is unlit.' : ' are unlit.')) + '</li>' : '') + (rough > 0 ? '<li>' + L('على هذا الطريق ' + CNT(rough, 'rough') + '.', F(rough) + ' segment' + (rough === 1 ? ' has' : 's have') + ' an uneven surface.') + '</li>' : '') + (unknown > 0 ? '<li>' + L('لا نعرف حالة ' + CNT(unknown, 'seg') + (unknown === unique.length ? '، أي كل مقاطع الطريق، فانتبه.' : ' من أصل ' + F(unique.length) + '، فانتبه.'), (unknown === unique.length ? 'We do not know the state of any segment on this route, so take care.' : 'We do not know the state of ' + F(unknown) + ' of the ' + F(unique.length) + ' segments, so take care.')) + '</li>' : '');
    const stepLis = gs.map((g, i) => { const w = g[0].way, len = g.reduce((s, e) => s + e.length, 0); return '<li data-step="' + i + '"><span>' + F(i + 1) + '</span><div class="step-body"><p>' + esc(stepLine(i, w, len)) + '</p><div class="chips">' + stepChips(w) + '</div>' + stepWarn(w) + '</div></li>'; }).join('');
    return '<section role="tabpanel" id="panel-route" aria-labelledby="h1" class="content-page route-page"><p class="eyebrow">نتيجة شفافة خطوة بخطوة</p><h1 id="h1" tabindex="-1">طريقك</h1><div class="route-grid"><div class="route-main">' +
      compareCards(r, cm, fm) +
      '<section class="card candidates"><h2>' + L('لماذا هذا الطريق؟', 'Why this route?') + '</h2><p>' + L('قارنّا طريقين: الأسرع، والأنسب لك. وهذه تكلفة كل منهما بمعايير احتياجك نفسه:', 'We compared two routes: the fastest, and the one that fits you. Their cost under your own weights:') + '</p><ul class="cand-list">' +
        '<li><span>' + L('الأسرع', 'Fastest') + '</span><strong>' + costCell(r.fast.edges) + '</strong><small>' + F(Math.round(r.fast.length)) + L(' م', ' m') + '</small></li>' +
        '<li class="on"><span>' + L('المختار لك', 'Chosen for you') + '</span><strong>' + costCell(r.chosen.edges) + '</strong><small>' + F(Math.round(r.chosen.length)) + L(' م', ' m') + '</small></li></ul>' +
        (rs.length ? '<ul class="why-list">' + rs.map(x => '<li>' + esc(cap(x)) + '</li>').join('') + '</ul>' : '<p>' + L('لم نجد فرقًا في العوامل الموزونة بين الطريقين في البيانات المتاحة.', 'We found no difference in the weighted factors between the two routes in the available data.') + '</p>') +
        '<p class="note">' + L('درجة التكلفة بالدقائق المكافئة: طول المقطع ÷ ١٫٣ م/ث، ثم نضرب الناتج في معاملات الاحتياج. وكلما قل الرقم كان أفضل، والسلالم غير قابلة للمرور على الكرسي المتحرك ومع الطفل.', 'The cost score is in equivalent minutes: segment length ÷ 1.3 m/s, multiplied by the factors for your need. Lower is better; stairs are impassable for a wheelchair or with a child.') + '</p></section>' +
        '<section class="card explain"><h2>' + L('ما وجدناه على هذا الطريق', 'What we found on this route') + '</h2><p>' + explain + '</p></section>' +
      '<section class="card gaps"><h2>' + L('ما لا تعرفه البيانات', 'What the data does not know') + '</h2><p>' + L('يمر هذا الطريق بـ ' + CNT(gp.n, 'seg') + '. والمقاطع التي تنقصها كل معلومة:', 'This route has ' + CNT(gp.n, 'seg') + '. Segments missing each fact:') + '</p><ul>' +
        [[gp.noLit, L('بلا وسم إنارة', 'no lighting tag')], [gp.noSurface, L('بلا وسم سطح', 'no surface tag')], [gp.noIncline, L('بلا وسم ميل', 'no slope tag')], [gp.noTactile, L('بلا وسم رصيف تحسس', 'no tactile-paving tag')], [gp.noWheel, L('بلا وسم كراسي متحركة', 'no wheelchair tag')]]
          .map(([k, t]) => '<li><strong>' + NZ(k) + '</strong><span>' + t + '</span></li>').join('') + '</ul>' +
        '<p class="note">' + L('لا نعدّ أي مقطع مجهول آمنًا: الفراغ هنا احتمال خطر، لا شهادة سلامة.', 'We never count an unknown segment as safe: a gap here is a possible hazard, not a clean bill of health.') + '</p></section>' +
        '<section class="card warnings"><h2>تنبيهات قبل أن تبدأ</h2>' + (steps + dark + rough + unknown === 0 ? '<p>لم نجد تحذيرات في البيانات المتاحة لهذا الطريق.</p>' : '<ul>' + warnItems + '</ul>') + '<strong>«Waywise» لا يغني عن الحذر. تحقق دائمًا من الواقع أمامك.</strong></section>' +
      '<section class="steps"><div class="section-title"><div><p class="eyebrow">من <bdi lang="' + nameLang() + '">' + esc(placeLabel(S.start)) + '</bdi> إلى <bdi lang="' + nameLang() + '">' + esc(placeLabel(S.end)) + '</bdi></p><h2>الخطوات</h2></div><div><button aria-pressed="' + (S.speaking || S.voiceWait) + '"' + (S.voiceWait ? ' aria-busy="true"' : '') + ' data-act="speak">' + icon('sound') + (S.speaking ? 'أوقف الاستماع' : S.voiceWait ? L('جارٍ تجهيز الصوت…', 'Starting the voice…') : 'استمع إلى الخطوات') + '</button><button data-act="share">شارك الطريق</button></div></div>' + (S.speaking ? '<p class="listen-state" role="status" data-listen-state>' + esc(listenStateText()) + '</p>' : '') + (S.voiceCode ? '<p class="alert" role="status">' + esc(MSG[S.voiceCode]()) + '</p>' + (S.voiceCode === 'noVoice' && NAR().hasVoice(otherLang()) ? '<p><button data-act="speak-lang">' + icon('sound') + L('استمع بالإنجليزية', 'Listen in Arabic') + '</button></p>' : '') + voiceHelp(S.voiceCode) : '') + '<ol>' + stepLis + '</ol></section></div>' +
      '<aside class="route-summary card"><span class="route-badge">' + L('المختار لك', 'Chosen for you') + '</span>' + icon('route') + '<h2>' + PP(S.persona, 'name') + '</h2><p>' + PP(S.persona, 'line') + '</p><dl><div><dt>المسافة</dt><dd>' + F(Math.round(r.chosen.length)) + L(' م', ' m') + '</dd></div><div><dt>المقاطع</dt><dd>' + F(unique.length) + '</dd></div><div><dt>معلومات ناقصة لهذا الاحتياج</dt><dd>' + NZ(unknown) + '</dd></div></aside></div></section>';
  }

  function contributeView() {
    if (!S.contribStreet && S.result) { const w = S.result.chosen.edges.map(e => e.way).find(x => x.name); if (w) S.contribStreet = w.name; }
    const qs = [['lit', 'هل الشارع مضاء ليلًا؟'], ['sidewalk', 'هل الرصيف مناسب للمشي أو للكرسي المتحرك؟'], ['steps', 'هل توجد سلالم؟'], ['obstacles', 'هل توجد عوائق، مثل أعمدة أو حفر أو سيارات متوقفة؟'], ['crowded', 'هل الشارع مزدحم؟']];
    const list = !S.contributions.length ? '<p class="empty-line">لا توجد مساهمات بعد.</p>' : '<div class="contrib-list">' + S.contributions.map((c, i) => '<article class="card"><div><bdi lang="' + nameLang() + '">' + esc(NM(c.street)) + '</bdi><small>' + CNT(Object.keys(c.answers).length, 'ans') + (S.contribSaved ? L(' على هذا الجهاز', ' saved on this device') : L(' في هذه الجلسة فقط', ' this session only')) + (c.recording ? L(' · مع تسجيل صوتي', ' · with a voice note') : '') + '</small>' + (S.copied === c.id ? '<span class="copied" role="status">' + L('تم النسخ ✓', 'Copied ✓') + '</span>' : '') + '</div>' + (c.recording ? '<div class="rec-saved">' + (recUrl(c.recording) ? '<audio controls preload="metadata" src="' + recUrl(c.recording) + '"></audio><a class="text-button" download="waywise-note-' + esc(c.recording) + '.webm" href="' + recUrl(c.recording) + '">' + icon('download') + L('نزّل التسجيل', 'Download the recording') + '</a>' : '<span class="rec-missing">' + L('التسجيل لم يعد على هذا الجهاز.', 'The recording is no longer on this device.') + '</span>') + '<button type="button" class="text-button" data-act="del-contrib-rec" data-idx="' + i + '">' + L('احذف التسجيل', 'Delete the recording') + '</button></div>' : '') + '<button type="button" class="copy-btn" data-act="copy-contrib" data-idx="' + i + '">' + icon('copy') + L('انسخ المساهمة', 'Copy this contribution') + '</button></article>').join('') + '</div>';
    return '<section role="tabpanel" id="panel-contribute" aria-labelledby="h1" class="content-page narrow"><p class="eyebrow">كل معلومة تجعل الطريق أوضح</p><h1 id="h1" tabindex="-1">ساهم بمعلومة عن شارع</h1><p class="lead">المساهمة هي ما يجعل الخريطة أدق للجميع. في هذا العرض التجريبي تُحفظ على جهازك فقط.</p>' +
      '<form class="contribute card" id="cform"><label>اختر الشارع<select id="cstreet">' + opts(S.contribStreet, 'ابحث عن شارع', true) + '</select></label>' +
      qs.map(([id, q]) => '<fieldset class="question"><legend>' + q + '</legend><div>' + [['yes', 'نعم'], ['no', 'لا'], ['unsure', 'غير متأكد']].map(([v, l]) => '<label><input type="radio" name="' + id + '" value="' + v + '"' + (S.answers[id] === v ? ' checked' : '') + '><span>' + l + '</span></label>').join('') + '</div></fieldset>').join('') +
      '<div class="voice-box"><div><strong>تسجيل صوتي (اختياري)</strong><p id="rec-desc">سجّل ملاحظة مدتها ٥ ثوانٍ كحد أقصى، ويمكنك تشغيلها وتنزيلها.</p></div><button type="button" aria-describedby="rec-desc" aria-pressed="' + S.recording + '" data-act="record">' + icon(S.recording ? 'stop' : 'sound') + (S.recording ? 'أوقف التسجيل' : (S.recReady ? L('أعد التسجيل', 'Record again') : 'ابدأ التسجيل')) + '</button>' + (S.recording ? '<span class="recording">جارٍ التسجيل…</span>' : '') + (S.recReady && S.recId ? '<div class="rec-play">' + (recUrl(S.recId) ? '<audio controls preload="metadata" src="' + recUrl(S.recId) + '"></audio>' : '') + '<p>' + L('تم التسجيل. مدة التسجيل ' + SECS(S.recorded) + '. ', 'Recorded. Length: ' + SECS(S.recorded) + '. ') + (S.recDurable === true ? L('التسجيل محفوظ على هذا الجهاز.', 'The recording is saved on this device.') : S.recDurable === false ? L('التخزين الدائم غير متاح الآن، فالتسجيل في هذه الجلسة فقط. نزّله إن أردت الاحتفاظ به.', 'Durable storage is not available right now, so this recording lasts only for this session. Download it if you want to keep it.') : L('جارٍ حفظ التسجيل على جهازك…', 'Saving the recording on your device…')) + '</p><a class="text-button" download="waywise-note-' + esc(S.recId) + '.webm" href="' + recUrl(S.recId) + '">' + icon('download') + L('نزّل التسجيل', 'Download the recording') + '</a><button type="button" class="text-button" data-act="del-rec">احذف التسجيل</button></div>' : '') + '</div>' +
      (S.contribDelta ? '<div class="contrib-delta"><h2>' + L('ما تغيّر في الطريق', 'What changed on the route') + '</h2><p>' + ((S.contribDelta.before.unknown !== S.contribDelta.after.unknown || S.contribDelta.lenBefore !== S.contribDelta.lenAfter)
        ? L('قبل: ' + CNT(S.contribDelta.before.unknown, 'unknown') + '. بعد: ' + CNT(S.contribDelta.after.unknown, 'unknown') + '. والمسافة ' + F(S.contribDelta.lenBefore) + ' م ثم ' + F(S.contribDelta.lenAfter) + ' م.', 'Before: ' + F(S.contribDelta.before.unknown) + ' unknown segments. After: ' + F(S.contribDelta.after.unknown) + ' unknown segments. Distance ' + F(S.contribDelta.lenBefore) + ' m, then ' + F(S.contribDelta.lenAfter) + ' m.')
        : L('هذه الإجابة لا تغيّر الطريق: إما أن الشارع ليس على الطريق، أو أن الإجابة تطابق ما في البيانات. جرّب سؤالًا آخر على شارع يمر به الطريق.', 'This answer does not change the route: either the street is not on it, or the answer matches the data. Try another question on a street the route passes.')) + '</p><button type="button" class="link-btn" data-tab="map">' + L('شاهد الطريق على الخريطة', 'See the route on the map') + '</button></div>' : '') +
      '<p class="contrib-progress" role="status">' + (Object.keys(S.answers).length === 0 ? L('لم تجب عن أي سؤال بعد', 'You have not answered any question yet') : L('أجبت عن ' + F(Object.keys(S.answers).length) + ' من ' + F(qs.length) + ' أسئلة', 'You answered ' + F(Object.keys(S.answers).length) + ' of ' + F(qs.length) + ' questions')) + '</p>' +
      (S.contribCode ? '<p class="' + (S.contribCode === 'saved' ? 'success-msg' : 'alert') + '" role="status">' + esc(MSG[S.contribCode]()) + '</p>' : '') + '<button class="primary submit" type="submit">' + icon('plus') + L('أضف المساهمة', 'Add the contribution') + '</button></form><h2>آخر مساهماتك</h2>' + list + '<p class="note">' + L('في النسخة الحقيقية تصل المساهمة إلى خادم، تُراجَع، ثم يستفيد منها كل من يحسب طريقًا في المنطقة. هنا كل شيء محلي على جهازك، والخادم هو ما يجعلها مشتركة.', 'In the real product the contribution reaches a server, is reviewed, and then helps everyone who routes through the area. Here everything is local to your device; the server is what would make it shared.') + '</p>' + (!STORAGE_OK ? '<p class="note" role="status">' + esc(MSG.storageOff()) + '</p>' : '') + (S.contribWarn ? '<p class="note" role="status">' + esc(MSG.contribUnread()) + '</p>' : '') + '</section>';
  }

  // a saved contribution as plain text, so it can leave the device by hand (there is no backend to send it to)
  function contribText(c) {
    const qs = [['lit', L('الإنارة ليلًا', 'Lit at night')], ['sidewalk', L('الرصيف', 'Sidewalk')], ['steps', L('السلالم', 'Stairs')], ['obstacles', L('العوائق', 'Obstacles')], ['crowded', L('الازدحام', 'Crowding')]];
    const ans = v => (v === 'yes' ? L('نعم', 'yes') : v === 'no' ? L('لا', 'no') : L('غير متأكد', 'not sure'));
    const ar = INDEX.find(x => x.id === c.area) || area;
    return [L('Waywise — ملاحظة عن شارع', 'Waywise — a note about a street'),
      L('الشارع: ', 'Street: ') + NM(c.street), L('المنطقة: ', 'Area: ') + areaName(ar)]
      .concat(qs.filter(([k]) => c.answers[k]).map(([k, l]) => l + ': ' + ans(c.answers[k])))
      .concat(c.recording ? [L('مع تسجيل صوتي مدته ' + SECS(c.recDur || 0) + ' محفوظ على هذا الجهاز.', 'With a voice note of ' + SECS(c.recDur || 0) + ', stored on this device.')] : [])
      .concat([L('بيانات الخريطة: © مساهمو OpenStreetMap، ODbL. هذه ملاحظة مستخدم لم تُراجَع.', 'Map data: © OpenStreetMap contributors, ODbL. This is an unreviewed user note.')]).join('\n');
  }
  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch (e) {}
    try {
      const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0';
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok;
    } catch (e) { return false; }
  }
  async function copyContrib(i) {
    const c = S.contributions[i]; if (!c) return;
    const t = contribText(c);
    if (await copyText(t)) { S.copied = c.id; S.live = L('تم نسخ المساهمة كنص.', 'Contribution copied as text.'); render(); }
    else { S.copied = null; prompt(L('تعذّر النسخ تلقائيًا. انسخ النص من الحقل التالي.', 'Could not copy automatically. Copy the text below.'), t); }
  }
  // The cost function, printed from the weights the router actually uses, so the page cannot drift from the code.
  function costSection() {
    const W = R.WEIGHTS, mul = v => '×' + F(v);
    const table = (title, rows) => '<table class="cost-table"><caption>' + title + '</caption><thead><tr><th>' + L('العامل', 'Factor') + '</th><th>' + L('المضاعف', 'Multiplier') + '</th></tr></thead><tbody>' +
      rows.map(([k, v]) => '<tr><td>' + k + '</td><td>' + v + '</td></tr>').join('') + '</tbody></table>';
    const wc = W.wheelchair, bl = W.blind, ni = W.night, ch = W.child, all = W.all;
    const slope = (o) => [L('الميل: معروف / صاعد أو هابط / غير معروف', 'Slope: known / up or down / unknown'), mul(o.incline.known) + ' / ' + mul(o.incline.updown) + ' / ' + mul(o.incline.unknown)];
    const surf = (o) => [L('السطح: أملس / غير أملس / غير معروف', 'Surface: smooth / not smooth / unknown'), mul(o.surface.smooth) + ' / ' + mul(o.surface.other) + ' / ' + mul(o.surface.unknown)];
    return '<section class="card cost"><p class="eyebrow">' + L('الخوارزمية', 'The algorithm') + '</p><h2>' + L('كيف يختار Waywise الطريق؟', 'How Waywise chooses a route') + '</h2>' +
      '<p>' + L('نبني رسمًا بيانيًا من مقاطع الشوارع، ثم نشغّل خوارزمية ديكسترا مرتين على النقطتين نفسهما: مرة بوزن الوقت وحده (الطريق الأسرع)، ومرة بمعاملات احتياجك (الطريق الأنسب). تكلفة المقطع = طوله ÷ ' + F(W.walkMps) + ' م/ث (سرعة المشي) مضروبًا في المضاعفات أدناه، والرقم الأقل أفضل.', 'We build a graph from the street segments, then run Dijkstra twice on the same two points: once weighted by time alone (the fastest route), once with the factors for your need (the route chosen for you). The cost of a segment is its length ÷ ' + F(W.walkMps) + ' m/s (walking speed) times the multipliers below, and lower is better.') + '</p>' +
      '<div class="cost-grid">' +
      table(L('مستخدم كرسي متحرك', 'Wheelchair user'), [
        [L('وسم مناسب للكراسي: نعم / لا / غير معروف', 'Wheelchair tag: yes / no / unknown'), mul(wc.w.yes) + ' / ' + mul(wc.w.no) + ' / ' + mul(wc.w.unknown)],
        slope(wc), surf(wc), [L('السلالم', 'Stairs'), L('غير قابل للمرور', 'impassable')]]) +
      table(L('مكفوف أو ضعيف البصر', 'Blind or low vision'), [
        [L('مقطع سلالم', 'A segment with stairs'), mul(bl.steps)],
        [L('سطح غير معروف', 'Unknown surface'), mul(bl.surfaceUnknown)],
        [L('رصيف تحسس: موجود / غير موجود أو غير معروف', 'Tactile paving: yes / no or unknown'), mul(bl.tactile.yes) + ' / ' + mul(bl.tactile.other)]]) +
      table(L('السير ليلًا', 'Walking at night'), [
        [L('الإنارة: مضاء / غير مضاء / غير معروف', 'Lighting: lit / unlit / unknown'), mul(ni.lit) + ' / ' + mul(ni.unlit) + ' / ' + mul(ni.unknown)]]) +
      table(L('مع طفل صغير', 'With a young child'), [
        slope(ch), surf(ch),
        [L('الإنارة: مضاء / غير مضاء / غير معروف', 'Lighting: lit / unlit / unknown'), mul(ch.lit.yes) + ' / ' + mul(ch.lit.no) + ' / ' + mul(ch.lit.unknown)],
        [L('السلالم', 'Stairs'), L('غير قابل للمرور', 'impassable')]]) +
      table(L('لكل احتياج', 'For every need'), [
        [L('عوائق معلَنة', 'Reported obstacles'), mul(all.obstacles)],
        [L('ازدحام معلَن', 'Reported crowding'), mul(all.crowded)]]) +
      '</div>' +
      '<p class="note">' + L('هذه الأرقام تُقرأ من دالة التكلفة نفسها في الكود، لا تُكتب هنا يدويًا. والوسم الناقص يكلّف دائمًا أكثر من الوسم الجيد، والسلالم غير قابلة للمرور على الكرسي المتحرك ومع الطفل.', 'These numbers are read from the cost function in the code itself, not typed here by hand. A missing tag always costs more than a good one, and stairs are impassable for a wheelchair or with a child.') + '</p></section>';
  }

  // ---- evidence: one measured claim, its baseline, and the bar it had to clear ----
  // Every number is read from data/evidence.js, which evidence/measure.js writes from the shipped data.
  const EV = () => (window.WW_EVIDENCE && window.WW_EVIDENCE.results ? window.WW_EVIDENCE : null);
  function evidenceSection() {
    const e = EV();
    if (!e) return '';
    const r = k => e.results.find(x => x.persona === k) || {};
    const w = r('wheelchair'), b = r('blind'), n = r('night');
    const row = k => { const x = r(k); return '<tr><th scope="row">' + PP(k, 'name') + '</th><td>' + F(x.routable) + '<span class="ev-of"> / ' + F(e.pairs) + '</span></td><td>' + PC(x.stairsAvoidedPct) + '</td><td>' + PC(x.unlitAvoidedPct) + '</td><td>' + F(x.medianAddedMin) + '</td><td>' + F(x.p90AddedMin) + '</td></tr>'; };
    return '<section class="card evidence" id="evidence"><p class="eyebrow">' + L('القياس', 'Evidence') + '</p><h2>' + L('الطريق الذي يناسبك لا يكلّفك وقتًا: هذا ما قِسناه', 'The route that fits costs almost no extra time: what we measured') + '</h2>' +
      '<p class="ev-claim">' + L(
        'على ' + F(e.pairs) + ' رحلة عشوائية داخل ' + e.areaName.ar + '، الطريق الذي نختاره لمستخدم كرسي متحرك أطول من الطريق الأسرع بـ' + F(w.medianAddedMin) + ' دقيقة في الوسيط، وفي ٩٠٪ من الحالات بأقل من ' + F(w.p90AddedMin) + ' دقيقة، ولا يحتوي أي طريق من الـ' + F(w.routable) + ' التي أعدناها على سلالم. ولمن يسير ليلًا نتجنب الشوارع غير المضاءة في ' + PC(n.unlitAvoidedPct) + ' من الحالات. والطريق المختار كان طريقًا مختلفًا فعلًا عن الأسرع في ' + PC(w.differsPct) + ' من الحالات، لا الطريق نفسه باسم آخر.',
        'Over ' + F(e.pairs) + ' random trips inside ' + e.areaName.en + ', the route we choose for a wheelchair user is ' + F(w.medianAddedMin) + ' minutes longer than the fastest route at the median, and under ' + F(w.p90AddedMin) + ' minutes on 90% of trips, and none of the ' + F(w.routable) + ' routes we returned contains a stairway. For someone walking at night, the route avoids unlit streets on ' + PC(n.unlitAvoidedPct) + ' of trips. The route we pick was a genuinely different route from the fastest one on ' + PC(w.differsPct) + ' of trips, not the same route under another name.') + '</p>' +
      '<div class="ev-scroll"><table class="ev-table"><caption>' + L('النتيجة لكل احتياج، من نفس البيانات التي ينزّلها الموقع', 'The result for each need, from the same data the site downloads') + '</caption><thead><tr><th scope="col">' + L('الاحتياج', 'Need') + '</th><th scope="col">' + L('رحلات لها طريق', 'Trips with a route') + '</th><th scope="col">' + L('بلا سلالم', 'No stairs') + '</th><th scope="col">' + L('بلا شوارع غير مضاءة', 'No unlit streets') + '</th><th scope="col">' + L('زيادة الوقت (وسيط)', 'Added time (median)') + '</th><th scope="col">' + L('٩٠٪ من الحالات تحت', '90% under') + '</th></tr></thead><tbody>' +
      row('wheelchair') + row('blind') + row('night') + row('child') + '</tbody></table></div>' +
      '<p class="note">' + L('الأرقام بالدقائق. «بلا سلالم» يعني ألا يحتوي أي مقطع في الطريق المختار سلالم، و«بلا شوارع غير مضاءة» ألا يحتوي مقطعًا موسومًا بأنه غير مضاء. والزيادة هي زمن المشي الفعلي للطريق المختار ناقص زمن الأسرع، على سرعة ١٫٣ م/ث، لا درجة موزونة.', 'Figures are minutes. "No stairs" means no segment of the chosen route is a stairway, and "no unlit streets" that no segment is tagged unlit. Added time is the walking time of the chosen route minus that of the fastest route at 1.3 m/s, not a weighted score.') + '</p>' +
      '<div class="ev-method"><h3>' + L('كيف حُسبت', 'How it was computed') + '</h3><ul>' +
      '<li>' + L('٣٠٠ زوج بداية ونهاية مسحوبة عشوائيًا ببذرة ثابتة (' + String(e.seed) + ') من الأماكن التي يعرضها الموقع نفسه في قائمتي البداية والنهاية، دون تكرار.', '300 start and end pairs drawn at random with a fixed seed (' + String(e.seed) + ') from the places the site itself lists in its start and end menus, with no repeats.') + '</li>' +
      '<li>' + L('لكل زوج يشغّل السكربت نفس خوارزمية الموقع (Dijkstra بالتكلفة نفسها) على نفس ملف البيانات الذي ينزّله الموقع، فما يقيسه هو ما تراه.', 'For each pair the script runs the site\'s own search (Dijkstra with the same cost function) on the same data file the site downloads, so it measures what you see.') + '</li>' +
      '<li>' + L('يعيده أي شخص بأمر واحد: <bdi dir="ltr">node evidence/measure.js</bdi>، فيكتب evidence/results.json ويكتب ملف data/evidence.js الذي تقرأه هذه الصفحة، فلا يمكن أن تختلف الأرقام عن القياس.', 'Anyone can re-run it with one command: <bdi dir="ltr">node evidence/measure.js</bdi>. It writes evidence/results.json and the data/evidence.js file this page reads, so the numbers here cannot drift from the run.') + '</li>' +
      '<li>' + L('هذه الأرقام لبيانات OpenStreetMap وحدها. المساهمات المحفوظة على جهاز زائر تُطبَّق في الطريق الذي يراه هو، ولا تدخل في القياس.', 'These numbers are for the OpenStreetMap data alone. Contributions saved on a visitor\'s device apply to the route that visitor sees and are not part of the measurement.') + '</li></ul></div>' +
      '<div class="ev-pre"><h3>' + L('العتبة التي حكمنا بها على أنفسنا، قبل التشغيل', 'The bar we set ourselves, before running it') + '</h3>' +
      '<p>' + L('قبل أول تشغيل كتبنا الادعاء والعتبة: أن يكون طريق المكفوف خاليًا من السلالم في ٨٥٪ من الحالات على الأقل، وألا تتجاوز الزيادة الوسيطة ٣ دقائق. ولو نزلت النسبة تحت ٦٠٪ أو تجاوزت الزيادة ٨ دقائق لأسقطنا الادعاء من الموقع ولم ننشره.',
        'Before the first run we wrote down the claim and the bar: the blind walker\'s route free of stairs on at least 85% of pairs, and a median added time of at most 3 minutes. If fewer than 60% avoided stairs, or the median added time passed 8 minutes, we would drop the claim from the site rather than publish it.') + '</p>' +
      '<p class="ev-miss">' + L('النتيجة: ' + PC(b.stairsAvoidedPct) + ' — تحت العتبة. لم ننشر الادعاء. والسبب أن السلالم ليست مستحيلة على المكفوف في حسابنا، بل مكلفة ستة أضعاف، فالمسار يمر بها حين لا يوجد بديل قريب، وتقول تنبيهات الطريق ذلك صريحًا.',
        'Result: ' + PC(b.stairsAvoidedPct) + ', under the bar. The claim is not published. The reason is that stairs are not impassable for a blind walker in our cost function, only six times as expensive, so the route takes them when there is no close alternative, and the route warnings say so plainly.') + '</p></div></section>';
  }
  // ---- what it still gets wrong: the failures by number, by name, and by cause ----
  function wrongSection() {
    const e = EV(), w = e ? e.results.find(x => x.persona === 'wheelchair') : null, c = counts, conn = e ? e.connectivity : null;
    return '<section class="card wrong" id="wrong"><p class="eyebrow">' + L('الحدود', 'Limits') + '</p><h2>' + L('ما زال يخطئ فيه، بالأرقام والأسماء', 'What it still gets wrong, with the numbers and the names') + '</h2>' +
      (e ? '<ul class="wrong-list">' +
        '<li>' + L('<b>' + F(e.pairsWithNoRouteAtAll) + ' رحلة من ' + F(e.pairs) + ' لا طريق لها أصلًا</b>: طرفاها في جزأين منفصلين من الخريطة، فلا يصل بينهما شيء.', '<b>' + F(e.pairsWithNoRouteAtAll) + ' of the ' + F(e.pairs) + ' trips have no route at all</b>: their two ends sit in separate pieces of the map, with nothing joining them.') + '</li>' +
        '<li>' + L('<b>' + F(w.stairsBlocked - e.pairsWithNoRouteAtAll) + ' رحلة أخرى لها طريق للماشي العادي، لكن كل طرقها تمر بسلالم</b>، فنعيد لمستخدم الكرسي المتحرك «لا يوجد طريق» بدلًا من طريق به سلالم. أي ' + F(w.noRoute) + ' رحلة بلا طريق من ' + F(e.pairs) + '.', '<b>' + F(w.stairsBlocked - e.pairsWithNoRouteAtAll) + ' more have a route for an ordinary walker, but every way through carries stairs</b>, so a wheelchair user is told "no route" instead of being sent up them. That is ' + F(w.noRoute) + ' of ' + F(e.pairs) + ' trips with no route.') + '</li>' +
        '<li>' + L('<b>الخريطة ' + F(conn.components) + ' أجزاء منفصلة</b>: أكبرها ' + F(conn.largest) + ' عقدة من ' + F(conn.nodes) + ' (' + PC(conn.largestPct) + ')، وأصغرها عقدتان.', '<b>The map is ' + F(conn.components) + ' separate pieces</b>: the largest holds ' + F(conn.largest) + ' of ' + F(conn.nodes) + ' nodes (' + PC(conn.largestPct) + '), the smallest two.') + '</li>' +
        '<li>' + L('<b>أمثلة بأسمائها</b>: ' + e.places.examples.map(x => 'ممر بلا اسم من نوع «' + esc(x.type) + '»' + (x.near ? ' قرب <bdi lang="en">' + esc(x.near) + '</bdi>' : '') + ' (' + F(x.nodes) + ' عقدة)').join('، ') + '.', '<b>Named examples</b>, as the menu shows them: ' + e.places.examples.map(x => '<bdi>' + esc(x.place) + '</bdi> (' + F(x.nodes) + ' nodes)').join(', ') + '.') + '</li>' +
        '</ul>' : '') +
      '<p>' + L('<b>السبب</b>: ممرات OpenStreetMap تعبر الشارع دون عقدة مشتركة، وبعض السلالم والممرات لا تتصل بشيء. نضمّ أطراف الطرق المتقاربة داخل ٣ أمتار، ولا نزيد على ذلك، لأن وصلة زائدة تكذب على المستخدم وتضع له طريقًا غير موجود.', '<b>Why</b>: OpenStreetMap footways cross a street without sharing a node, and some stairways and paths connect to nothing. We join way ends that lie within 3 m of each other, and no more, because a false join lies to the user and invents a way through.') + '</p>' +
      '<p>' + L('<b>وما لا تعرفه البيانات لا نخترعه</b>: الوسم الناقص «غير معروف» لا «آمن». في هذه المنطقة ' + F(c.total - c.wheelchairTagged) + ' مقطعًا من ' + F(c.total) + ' بلا وسم كراسي متحركة، ورصيف التحسس موسوم بـ«نعم» في ' + F(c.tactile) + ' وبـ«لا» في ' + F(c.tactileNo) + '، والإنارة معروفة في ' + F(c.litKnown) + ' (' + F(c.lit) + ' مضاءة و' + F(c.litNo) + ' غير مضاءة). والباقي احتمال، لا شهادة سلامة.', '<b>And what the data does not know is not invented</b>: a missing tag is "unknown", never "safe". In this area ' + F(c.total - c.wheelchairTagged) + ' of ' + F(c.total) + ' segments carry no wheelchair tag, tactile paving is tagged yes on ' + F(c.tactile) + ' and no on ' + F(c.tactileNo) + ', and lighting is known on ' + F(c.litKnown) + ' (' + F(c.lit) + ' lit, ' + F(c.litNo) + ' unlit). The rest is a possibility, not a clean bill of health.') + '</p>' +
      '<p class="note">' + L('ونقص آخر نعرفه: لم نختبر الموقع بعد على قارئ شاشة حقيقي ولا على هاتف قديم بطيء. الاختبار التالي على NVDA وVoiceOver، ونتيجته ستُكتب هنا.', 'And one more gap we know about: the site has not yet been tested with a real screen reader, or on a slow old phone. The next test is NVDA and VoiceOver, and its result will be written here.') + '</p>' +
      '<p class="ev-links"><a href="https://github.com/Minahany/waywise/blob/main/evidence/measure.js" lang="en" dir="ltr">evidence/measure.js</a> · <a href="https://github.com/Minahany/waywise/blob/main/evidence/results.json" lang="en" dir="ltr">evidence/results.json</a></p>' +
      '</section>';
  }

  function aboutView() {
    const n = ways.length, c = counts;
    const stats = [[L('سلالم', 'Stairs'), c.steps], [L('مناسبة للكراسي (وسم نعم)', 'Wheelchair-friendly (tagged yes)'), c.wheelchair], [L('رصيف تحسس (وسم نعم)', 'Tactile paving (tagged yes)'), c.tactile], [L('معلومة الميل', 'Slope known'), c.incline], [L('مضاءة', 'Lit'), c.lit], [L('نوع السطح', 'Surface type'), c.surface], [L('لها اسم', 'Named'), c.named]];
    const card = (h, p, note) => '<section class="card"><h2>' + h + '</h2><p>' + p + '</p>' + (note ? '<p class="note">' + note + '</p>' : '') + '</section>';
    const statCards = stats.map(([l, v]) => '<article class="card"><strong>' + F(v) + '</strong><span>' + l + '</span><div class="bar"><i style="width:' + (v ? Math.max(1, v / n * 100) : 0) + '%"></i></div><small>' + F(Math.round(v / n * 1000) / 10) + '%</small></article>').join('');
    return '<section role="tabpanel" id="panel-about" aria-labelledby="h1" class="content-page about"><p class="eyebrow">' + L('ما تقوله البيانات وما لا تقوله.', 'What the data says, and what it does not.') + '</p><h1 id="h1" tabindex="-1">' + L('عن Waywise', 'About Waywise') + '</h1>' +
      '<ol class="how-strip">' + [
        [L('البيانات', 'The data'), L('بيانات OpenStreetMap لثلاث مناطق: الشوارع والسلالم والإنارة والسطح والميل. نعرض ما هو موجود، ونقول ما هو ناقص.', 'OpenStreetMap data for three areas: streets, stairs, lighting, surface and slope. We show what is there, and we say what is missing.')],
        [L('احتياجك', 'Your need'), L('تختار من سيمشي: مكفوف أو ضعيف البصر، أو مستخدم كرسي متحرك، أو من يسير ليلًا، أو من معه طفل صغير.', 'You choose who is walking: blind or low vision, a wheelchair user, someone walking at night, or a parent with a young child.')],
        [L('الاختيار', 'The choice'), L('نحسب طريقين: الأسرع، والأنسب لاحتياجك، ونقول لك بالضبط ما الذي كسبته.', 'We compute two routes, the fastest and the one that fits your need, and we tell you exactly what you gained.')],
        [L('ما لا نعرفه', 'What we do not know'), L('نكتب «غير معروف» ولا نخمّن، ولا نعدّ المقطع المجهول آمنًا.', 'We write "unknown", we do not guess, and we never count an unknown segment as safe.')]
      ].map(([h, p], i) => '<li><span>' + F(i + 1) + '</span><div><strong>' + h + '</strong><p>' + p + '</p></div></li>').join('') + '</ol>' +
      '<section class="card problem-list"><p class="eyebrow">' + L('المشكلة', 'The problem') + '</p><h2>' + L('الخرائط تحسب الوقت، ولا تسأل: هل الطريق يناسبني؟', 'Maps count minutes. They do not ask: is this route usable for me?') + '</h2>' +
      '<p class="pl-lead">' + L('معظم الخرائط تسأل: كم دقيقة؟ لكن المكفوف، ومستخدم الكرسي المتحرك، ومن يمشي ليلًا، ومن يدفع عربة طفل يسألون سؤالًا آخر: هل هذا الطريق يناسبني؟', 'Most maps ask: how many minutes? But a blind person, a wheelchair user, someone walking at night and a parent pushing a stroller are asking something else: is this route usable for me?') + '</p>' +
      '<p>' + L('وهذا ليس شأن فئة صغيرة. تقدّر منظمة الصحة العالمية أن ٢٫٢ مليار شخص على الأقل لديهم ضعف في النظر القريب أو البعيد، وأن ٨٠ مليونًا يحتاجون كرسيًا متحركًا، ولا يصل إليه سوى ٥–٣٥٪ منهم، حسب البلد. وفي الولايات المتحدة كان معدل وفاة مستخدمي الكراسي المتحركة مشاةً في حوادث السير أعلى بنسبة ٣٦٪ تقديريًا من المعدل العام بين ٢٠٠٦ و٢٠١٢.', 'This is not a small group. The World Health Organization estimates that at least 2.2 billion people have a near or distance vision impairment, and that 80 million need a wheelchair, of whom only 5–35% have access to one, depending on the country. In the United States, the estimated pedestrian death rate for wheelchair users was 36% higher than the overall rate between 2006 and 2012.') + '</p>' +
      '<p>' + L('والبيانات المفتوحة لا تجيب عن السؤال. من أصل ' + CNT(n, 'seg') + ' في منطقتنا التجريبية، ' + (c.wheelchair ? (c.wheelchair === 1 ? 'مقطع واحد فقط موسوم بأنه مناسب للكراسي المتحركة' : c.wheelchair === 2 ? 'مقطعان فقط موسومان بأنهما مناسبان للكراسي المتحركة' : F(c.wheelchair) + ' فقط موسومة بأنها مناسبة للكراسي المتحركة') : 'لا مقطع موسوم بأنه مناسب للكراسي المتحركة') + (c.wheelchairNo ? '، ' + (c.wheelchairNo === 1 ? 'وواحد موسوم بأنه غير مناسب' : 'و' + F(c.wheelchairNo) + ' موسومة بأنها غير مناسبة') : '') + '، والباقي بلا وسم. ' + (c.tactile ? 'رصيف التحسس موسوم في ' + CNT(c.tactile, 'seg') : 'لا مقطع موسوم بوجود رصيف تحسس') + (c.tactileNo ? '، و' + F(c.tactileNo) + ' موسومة بعدمه' : '') + '. والإنارة معروفة في ' + CNT(c.litKnown, 'seg') + ': ' + F(c.lit) + ' مضاءة و' + F(c.litNo) + ' غير مضاءة، والباقي غير معروف، وليس بالضرورة مظلمًا.', 'Open map data does not answer it. Of the ' + F(n) + ' segments in our demo area, ' + (c.wheelchair ? F(c.wheelchair) + ' are tagged as wheelchair-friendly' : 'none is tagged as wheelchair-friendly') + (c.wheelchairNo ? ', ' + F(c.wheelchairNo) + ' as not suitable' : '') + ', and the rest carry no tag. ' + (c.tactile ? F(c.tactile) + ' are tagged as having tactile paving' : 'None is tagged as having tactile paving') + (c.tactileNo ? ', ' + F(c.tactileNo) + ' as not having it' : '') + '. Lighting is known for ' + F(c.litKnown) + ' segments: ' + F(c.lit) + ' lit, ' + F(c.litNo) + ' unlit, the rest unknown, not necessarily dark.') + '</p>' +
      '<p class="problem-close">' + L('Waywise يختار الطريق حسب احتياجك، ويقول لك بوضوح ما لا يعرفه.', 'Waywise picks the route for your needs, and says plainly what it does not know.') + '</p>' +
      '<p class="sources">' + L('المصادر: ', 'Sources: ') + '<a href="https://www.who.int/news-room/fact-sheets/detail/blindness-and-visual-impairment" lang="en">WHO, vision impairment</a> · <a href="https://www.who.int/news-room/fact-sheets/detail/assistive-technology" lang="en">WHO, assistive technology</a> · <a href="https://bmjopen.bmj.com/content/5/11/e008396" lang="en">BMJ Open 2015;5:e008396</a></p></section>' +
      '<div class="problem"><div><strong>' + F(n) + '</strong><span>' + L('مقطعًا في المنطقة', 'segments in the area') + '</span></div><p><b>' + L('المشكلة في رقم واحد', 'The problem in one number') + '</b>' +
      L('في هذه المنطقة، ' + (c.wheelchair ? 'الوسم المناسب للكراسي المتحركة على ' + CNT(c.wheelchair, 'seg') + ' من ' + CNT(n, 'seg') + ' فقط' : 'لا مقطع من ' + F(n) + ' عليه وسم مناسب للكراسي المتحركة') + '. معظم الخرائط تسألك: كم دقيقة؟ ولا تسألك: هل الطريق مناسب لي؟',
        (c.wheelchair ? 'Only ' + F(c.wheelchair) + ' of the ' + F(n) + ' segments in this area are tagged as wheelchair-friendly' : 'None of the ' + F(n) + ' segments in this area is tagged as wheelchair-friendly') + '. Most maps ask: how many minutes? They do not ask: is this route right for me?') + '</p></div>' +
      evidenceSection() + wrongSection() + costSection() + '<p class="about-credit">' + L('بُني هذا المشروع بمساعدة مساعدين من الذكاء الاصطناعي، بإشراف مينا هاني ومراجعته.', 'Built by Mina Hany with the help of AI assistants, under his direction and review.') + '</p>' + '<div class="about-grid">' +
      card(L('مصدر البيانات والترخيص', 'Data source and licence'), L('بيانات الشوارع والمباني والمساحات الخضراء من OpenStreetMap، حقوق النشر © مساهمو OpenStreetMap، ومرخّصة بترخيص ODbL. المباني والمساحات الخضراء لرسم الخريطة فقط.', 'Street, building and green-space data comes from OpenStreetMap, copyright © OpenStreetMap contributors, under the ODbL licence. Buildings and green space are used for drawing the map only.'),
        L('هذه البيانات مجموعة فرعية من استخراج يضم ' + F(c.rawTotal) + ' طريقًا؛ حُذفت طرق الخدمة غير المسماة.', 'This data is a subset of an extract of ' + F(c.rawTotal) + ' ways; unnamed service roads were removed.')) +
      card(L('ما الذي ليس موجودًا، ولماذا؟', 'What is missing, and why?'), L('ليست عندنا بيانات عن حركة السيارات أو الجريمة أو الطقس أو الأعمال المؤقتة أو الحالة الفعلية للرصيف اليوم. السبب أن OpenStreetMap لا تغطيها بشكل كافٍ في هذه المنطقة. ونرى أن الاعتراف بالنقص أفضل من تخمين قد يعرّض أحدًا للخطر.',
        'We have no data on traffic, crime, weather, temporary works or the real state of the pavement today. OpenStreetMap does not cover them well enough in this area. We think admitting a gap is better than a guess that could put someone at risk.')) +
      '</div><section><p class="eyebrow">' + L('منطقة تجريبية: ' + areaName(), 'A demo area: ' + areaName()) + '</p><h2>' + L('ماذا تغطي البيانات؟', 'What does the data cover?') + '</h2><p>' +
      L('منطقة تجريبية حوالي ' + areaExt() + ' مترًا: ' + areaName() + '، ' + area.place.ar + ' (بيانات OpenStreetMap). المجموعة الفرعية المعروضة فيها ' + F(n) + ' مقطع شارع:', 'A demo area of ' + areaExt() + ' m of mapped streets: ' + areaName() + ', ' + area.place.en + ' (OpenStreetMap data). The subset shown has ' + F(n) + ' street segments:') +
      '</p><div class="stats">' + statCards + '</div><p class="note">' + L('النسب محسوبة من بيانات العرض المحلية. وأي وسم ناقص نكتب بجانبه «غير معروف»، ولا نخمّن.', 'Percentages are computed from the local demo data. Wherever a tag is missing we write "unknown" and do not guess.') + '</p></section>' +
      '<div class="about-grid thirds">' +
      card(L('المساهمات', 'Contributions'), L('في هذا العرض تُحفظ المساهمات على جهازك فقط. لتصبح المساهمات حقيقية ومشتركة بين الناس نحتاج خادمًا ومراجعة.', 'In this demo, contributions are saved on your device only. To make them real and shared between people we would need a server and moderation.')) +
      card(L('بيان الإتاحة', 'Accessibility statement'), L('صُمّم Waywise ليعمل بلوحة المفاتيح، ويدعم الوضع الليلي والتباين العالي. لم نختبره بعد على قارئات شاشة حقيقية، وسنذكر نتائج الاختبار هنا حين تكتمل.', 'Waywise is designed to work with a keyboard, and supports night mode and high contrast. We have not yet tested it with real screen readers, and we will report the results here when they are done.')) +
      card(L('تنبيه', 'Notice'), L('Waywise نموذج تجريبي لثلاث مناطق، وليس بديلًا عن الحذر أو عن مساعدة الآخرين. هذا عرض للفكرة، والمنتج الحقيقي أوسع من ذلك.', 'Waywise is a prototype for three demo areas. It is not a substitute for caution or for other people\'s help. This is a demo of the idea, and the real product is bigger.')) +
      '</div>' +
      '<section class="card dev-card"><h2>' + L('المطوّر', 'Developer') + '</h2><div class="team-card"><span class="avatar" aria-hidden="true">' + L('م', 'M') + '</span><div><strong>' + L('مينا هاني', 'Mina Hany') + '</strong><small>' + L('البناء والتطوير', 'Built by') + '</small></div></div><p>' + L('بنى Waywise: خريطة مرسومة من بيانات OpenStreetMap وخوارزمية تختار الطريق حسب احتياج كل شخص.', 'Built Waywise: a map drawn from OpenStreetMap data and a routing method that picks the route for each person\'s needs.') + '</p></section></section>';
  }

  function footerView() {
    const links = tabs.map(t => '<li><button type="button" data-tab="' + t.id + '">' + (isEn() ? EN[t.label] : t.label) + '</button></li>').join('');
    return '<footer class="site-footer"><div class="foot-grid">' +
      '<div class="foot-brand"><img src="' + logo() + '" alt="Waywise"><p>' + L('طريق يناسب احتياجك، لا الأسرع فقط', 'The route that fits, not just the fastest') + '</p></div>' +
      '<nav class="foot-links" aria-label="' + L('روابط سريعة', 'Quick links') + '"><h2>' + L('روابط سريعة', 'Quick links') + '</h2><ul>' + links + '</ul></nav>' +
      '<div class="foot-privacy"><h2>' + L('الخصوصية', 'Privacy') + '</h2><p>' + L('لا حسابات ولا تحليلات ولا كوكيز. مساهماتك تبقى على جهازك، وبيانات الخريطة من OpenStreetMap. شيء واحد يخرج من الجهاز: حين تسأل مساعد الطريق، يذهب سؤالك وبيانات هذا الطريق إلى خدمة نموذج لغوي تصوغ الرد، ومنها الاحتياج الذي اخترته والشارعان. لا يُرسل حساب ولا اسم ولا موقع جهاز ولا سجل، ولا يُخزَّن الرد. زر الميكروفون يستخدم التعرّف على الكلام في المتصفح، وفي Chrome يُرسل الصوت إلى Google. و«استمع» يستخدم صوتًا مثبتًا على جهازك.', 'No accounts, no analytics, no cookies. Your contributions stay on your device, and the map data is from OpenStreetMap. One thing does leave the device: when you ask the route guide, that question and the facts of the route on screen go to a language model that words the reply, including the need you picked and the two streets. No account, name, device location or history is sent, and the reply is not stored. The microphone button uses the browser\'s speech recognition, which in Chrome sends the audio to Google. "Listen" uses a voice installed on the device.') + '</p></div>' +
      '<div class="foot-team"><h2>' + L('مَن بنى Waywise', 'Built by') + '</h2><div class="team-card"><span class="avatar" aria-hidden="true">' + L('م', 'M') + '</span><div><strong>' + L('مينا هاني', 'Mina Hany') + '</strong><small>' + L('المطوّر', 'Developer') + '</small></div></div></div>' +
      '</div><p class="foot-note">' + L('Waywise نموذج تجريبي لثلاث مناطق، وليس بديلًا عن الحذر أو عن مساعدة الآخرين.', 'Waywise is a prototype for three demo areas. It is not a substitute for caution or for other people\'s help.') + '</p><div class="foot-base"><span dir="ltr">Waywise © 2026</span><span dir="ltr">© OpenStreetMap contributors · ODbL</span></div></footer>';
  }

  function drawerView() {
    if (!S.drawer) return '';
    return '<div class="scrim" data-act="close-drawer"></div><div class="drawer" id="drawer" role="dialog" aria-modal="true" aria-label="القائمة"><div class="drawer-head"><img src="' + logo() + '" alt="Waywise"><button class="icon-button" aria-label="أغلق القائمة" data-act="close-drawer">' + icon('close') + '</button></div>' + navTabs(false) + '<hr><button data-act="theme" aria-pressed="' + (S.theme === 'night') + '">' + icon(S.theme === 'day' ? 'moon' : 'sun') + (S.theme === 'day' ? 'الوضع الليلي' : 'الوضع النهاري') + '</button><button data-tab="route">' + icon('sound') + 'استمع</button><button data-act="contrast" aria-pressed="' + S.contrast + '"><span class="contrast-dot"></span>تباين عالٍ</button></div>';
  }

  let liveEl = null, lastLive = null;
  function announce() {
    if (!liveEl) { liveEl = document.createElement('div'); liveEl.className = 'live-region'; liveEl.setAttribute('aria-live', 'polite'); liveEl.setAttribute('role', 'status'); document.body.appendChild(liveEl); }
    if (S.live !== lastLive) { lastLive = S.live; liveEl.textContent = ''; setTimeout(() => { liveEl.textContent = S.live; }, 60); }
  }
  function focusKey(ae) {
    if (!ae || ae === document.body || !root.contains(ae)) return null;
    const sel = ae.id ? '#' + ae.id : ae.dataset && ae.dataset.act ? '[data-act="' + ae.dataset.act + '"]' : ae.dataset && ae.dataset.tab ? '[data-tab="' + ae.dataset.tab + '"]' : null;
    if (!sel) return null;
    return { sel, idx: [...root.querySelectorAll(sel)].indexOf(ae) };
  }
  // theme and contrast are carried by the document element; only the two controls that show them are touched,
  // so switching the mode does not rebuild the page or its map
  function applyMode() {
    document.documentElement.dataset.theme = S.contrast ? 'contrast' : S.theme;
    if (store.get('ww-theme') !== S.theme) store.set('ww-theme', S.theme);
    if (store.get('ww-contrast') !== String(S.contrast)) store.set('ww-contrast', String(S.contrast));
    root.querySelectorAll('[data-act="theme"]').forEach(b => {
      b.setAttribute('aria-pressed', String(S.theme === 'night'));
      b.setAttribute('aria-label', S.theme === 'day' ? L('التبديل إلى الوضع الليلي', 'Switch to night mode') : L('التبديل إلى الوضع النهاري', 'Switch to day mode'));
      b.innerHTML = icon(S.theme === 'day' ? 'moon' : 'sun');
    });
    root.querySelectorAll('[data-act="contrast"]').forEach(b => b.setAttribute('aria-pressed', String(S.contrast)));
    root.querySelectorAll('.logo-link img, .drawer-head img, .foot-brand img').forEach(im => im.setAttribute('src', logo()));
  }
  function render(focusId, keepScroll) {
    const ae = document.activeElement, fk = focusKey(ae), fid = focusId || (ae && ae.id) || '', fname = ae && ae.name === 'persona' ? ae.value : '';
    document.documentElement.dataset.theme = S.contrast ? 'contrast' : S.theme;
    // a preference is written only when it really changed: a render must not touch storage
    const setPref = (k, v) => { if (store.get(k) !== v) store.set(k, v); };
    setPref('ww-theme', S.theme); setPref('ww-contrast', String(S.contrast));
    document.documentElement.lang = S.lang; document.documentElement.dir = isEn() ? 'ltr' : 'rtl';
    { const lab = tabs.find(t => t.id === S.tab).label; document.title = isEn() ? 'Waywise — ' + EN[lab] + ' · a walking map for accessibility needs' : 'Waywise — ' + lab + ' · خريطة مشي تناسب احتياجك'; }
    const page = { map: mapView, route: routeView, contribute: contributeView, about: aboutView }[S.tab]();
    root.innerHTML = '<div class="app-shell">' + (S.switching ? '<div class="switch-badge" role="status">' + L('جارٍ تبديل اللغة…', 'Switching language…') + '</div>' : '') + '<a class="skip-link" href="#main">تخطَّ إلى المحتوى الرئيسي</a><header class="topbar"><a class="logo-link" href="#main" aria-label="Waywise — الصفحة الرئيسية" data-tab="map"><img src="' + logo() + '" alt="Waywise"></a><div class="desktop-nav">' + navTabs(false) + '</div><div class="desktop-actions"><button class="icon-button" aria-label="' + (S.theme === 'day' ? L('التبديل إلى الوضع الليلي', 'Switch to night mode') : L('التبديل إلى الوضع النهاري', 'Switch to day mode')) + '" aria-pressed="' + (S.theme === 'night') + '" data-act="theme">' + icon(S.theme === 'day' ? 'moon' : 'sun') + '</button>' + (S.speaking ? '<button class="listen-mini on" data-act="speak" aria-pressed="true">' + icon('stop') + ' ' + L('إيقاف الاستماع', 'Stop listening') + '</button>' : '<button class="listen-mini" data-act="speak-route">' + icon('sound') + ' ' + L('الاستماع', 'Listen') + '</button>') + '<button class="contrast-button" aria-pressed="' + S.contrast + '" data-act="contrast"><span></span>تباين عالٍ</button></div><button class="lang-button" id="langbtn" data-act="lang" lang="' + L('en', 'ar') + '"><span class="lg-opt' + (isEn() ? '' : ' on') + '" aria-hidden="true">العربية</span><span class="lg-opt' + (isEn() ? ' on' : '') + '" aria-hidden="true">English</span><span class="sr-only">' + L('تغيير اللغة إلى الإنجليزية', 'Switch to Arabic') + '</span></button><button class="menu-button" aria-label="' + L('فتح القائمة', 'Open the menu') + '" aria-expanded="' + S.drawer + '" data-act="open-drawer" id="menubtn">' + icon('menu') + '</button></header>' +
      drawerView() + '<main id="main" tabindex="-1">' + page + '</main>' + guideAssistant() + '<nav aria-label="' + L('التنقل السفلي', 'Bottom navigation') + '">' + navTabs(true) + '</nav>' + footerView() + '</div>';
    // phones and tablets: the question comes before the answer, so the area picker joins the top of the planner card
    if (window.matchMedia('(max-width:1023px)').matches) {
      const pl = root.querySelector('.planner'), pk = root.querySelector('.area-picker');
      if (pl && pk && pk.parentElement !== pl) pl.insertBefore(pk, pl.firstElementChild);
    }
    translateDom(root);
    { const chat = root.querySelector('.guide-chat'); if (chat) chat.scrollTop = chat.scrollHeight; }
    refit();
    announce();
    if (fname) { const el = root.querySelector('input[name=persona][value=' + fname + ']'); if (el) el.focus(); }
    else if (fid) { const el = document.getElementById(fid); if (el && fid !== 'h1') el.focus({ preventScroll: true }); }
    else if (fk && fk.sel !== '#h1' && fk.sel !== '#main') { const el = root.querySelectorAll(fk.sel)[Math.max(0, fk.idx)]; if (el && !el.disabled) el.focus({ preventScroll: true }); }
  }

  function setTab(t, focus) {
    if (S.recording && t !== 'contribute') stopRecorder(); // leaving the form never leaves the microphone open
    const go = () => { S.tab = t; S.drawer = false; render(); if (focus !== false) { const h = document.getElementById('h1'); if (h) h.focus(); } };
    if (t === S.tab) go(); else animate('tab', go);
  }
  // any change to a routing input makes the previous route unavailable: a route is never relabelled, shared or
  // spoken for a trip the visitor has already changed
  function dropResult() {
    if (S.speaking) stopSpeech();
    if (!S.result) return false;
    S.result = null; S.recalc = true; routeRev++; return true;
  }
  function calculate(s, e, p, keepTab) {
    s = s === undefined ? S.start : s; e = e === undefined ? S.end : e; p = p || S.persona;
    S.errCode = ''; S.recalc = false;
    // a press with a point missing says what is missing, in the page and in the live region (the button is aria-disabled, not disabled)
    const tell = c => { S.errCode = c; S.liveTick = !S.liveTick; S.live = MSG[c]() + (S.liveTick ? '\u200b' : ''); return render(); };
    if (!s) return tell('noStart');
    if (!e) return tell('noEnd');
    if (s === e) { S.errCode = 'samePoint'; return render(); }
    const token = ++calcToken;
    S.calculating = true; render();
    // computed here and now: the artificial 650 ms delay let a later input change be committed under an older request
    const res = computeResult(s, e, p);
    if (token !== calcToken) return; // a newer request owns the screen
    if (res && res.same) { S.calculating = false; S.result = null; S.errCode = 'samePoint'; return render(); }
    const chosen = res && res.chosen, fast = res && res.fast;
    S.calculating = false;
    if (!chosen || !fast) { S.persona = p; S.result = null; S.errCode = 'noRoute'; return render(); }
    S.result = { chosen: res.chosen, fast: res.fast, snap: res.snap }; routeRev++;
    const cm = Math.max(1, Math.ceil(chosen.length / 78)), fm = Math.max(1, Math.ceil(fast.length / 78)), diff = cm - fm;
    S.live = isEn() ? 'Route found for "' + PP(p, 'name') + '": ' + MIN(cm) + '. ' + (diff ? 'Longer by ' + MIN(diff) + '.' : 'Both routes take the same time.') : 'تم حساب الطريق لاحتياج «' + PP(p, 'name') + '»: ' + MIN(cm) + '. ' + (diff ? BY(diff, 'min', 'longer') + '.' : 'الطريقان متساويان في الوقت.');
    if (keepTab) render(); else setTab('route');
  }
  // ---- Listen: the route read aloud ----
  // The speech engine lives in js/narration.js (it owns the Safari gesture rule, the Chrome resume timer and the
  // voice choice). This file decides what to read, in which language, and what the page says about it.
  const NAR = () => window.WW_NARRATE || { supported: false, speak: () => 0, stop: () => {}, voices: () => [], hasVoice: () => false };
  const otherLang = () => (isEn() ? 'ar' : 'en');
  const PC = x => F(x) + (isEn() ? '%' : '٪'); // a percentage in the digits of the current language
  // the spoken route is the text of the step list plus one line saying what it is, so the audio and the page
  // can never describe two different trips
  function narrationLines() {
    const n = stepGroups().length;
    return [L('طريقك من ' + placeLabel(S.start) + ' إلى ' + placeLabel(S.end) + '، لاحتياج «' + PP(S.persona, 'name') + '». ' + (n === 1 ? 'خطوة واحدة.' : F(n) + ' خطوات.'),
      'Your route from ' + placeLabel(S.start) + ' to ' + placeLabel(S.end) + ', for ' + PP(S.persona, 'name') + '. ' + (n === 1 ? 'One step.' : F(n) + ' steps.'))].concat(stepTexts());
  }
  // what the page says while it reads, and which step it is on
  function listenStateText() {
    if (S.speakingGuide) return L('جارٍ قراءة رد المساعد. اضغط «إيقاف الاستماع» للتوقف.', 'Reading the guide answer. Press "Stop listening" to stop.');
    return S.speechTotal
      ? L('جارٍ قراءة الخطوة ' + F(S.speechIndex) + ' من ' + F(S.speechTotal) + '. اضغط «إيقاف الاستماع» للتوقف.', 'Reading step ' + F(S.speechIndex) + ' of ' + F(S.speechTotal) + '. Press "Stop listening" to stop.')
      : L('جارٍ قراءة الخطوات بصوت عالٍ. اضغط «إيقاف الاستماع» للتوقف.', 'Reading the steps aloud. Press "Stop listening" to stop.');
  }
  // the step being read is marked in the list without rebuilding the page, so the reading is not interrupted
  function listenState() {
    const el = root.querySelector('[data-listen-state]');
    if (el) el.textContent = listenStateText();
    if (S.speakingGuide) return; // an answer is being read: no step of the route is the one being read
    root.querySelectorAll('[data-step]').forEach(x => x.classList.toggle('reading', +x.dataset.step === S.speechIndex - 1));
  }
  // what to do when the device cannot speak: said on the page itself, in plain words, for each system
  function voiceHelp(code) {
    if (code !== 'noEngine' && code !== 'voiceNoStart' && code !== 'noVoice') return '';
    return '<div class="voice-help"><p><strong>' + L('كيف تضيف صوتًا؟', 'How to add a voice?') + '</strong></p><ul>' +
      '<li>' + L('<b>لينكس:</b> ثبّت Speech Dispatcher مع صوت، مثل eSpeak NG. على أوبونتو وديبيان نفّذ الأمر التالي، ثم أغلق المتصفح وافتحه من جديد. وقد يعرض كروم شريطًا يقول إن مكتبة Speech Dispatcher مفقودة، وهذا هو السبب. <bdi dir="ltr">sudo apt install speech-dispatcher espeak-ng</bdi>', '<b>Linux:</b> install Speech Dispatcher and a voice such as eSpeak NG. On Ubuntu and Debian run the command below, then close the browser and open it again. Chrome may show a bar saying the Speech Dispatcher library is missing, and that is the cause. <bdi dir="ltr">sudo apt install speech-dispatcher espeak-ng</bdi>') + '</li>' +
      '<li>' + L('<b>ويندوز:</b> افتح الإعدادات ثم «الوقت واللغة» ثم «الكلام»، وأضف صوتًا للغة التي تريدها. وإن كنت تستخدم قارئ شاشة فاستعمله مباشرة.', '<b>Windows:</b> open Settings, then Time &amp; language, then Speech, and add a voice for the language you want. If you use a screen reader, you can use it directly.') + '</li>' +
      '<li>' + L('<b>ماك وآيفون:</b> افتح الإعدادات ثم «تسهيلات الاستخدام» ثم «المحتوى المنطوق»، واختر صوت النظام ونزّل صوتًا للغة التي تريدها.', '<b>Mac and iPhone:</b> open Settings, then Accessibility, then Spoken Content, choose the system voice and download a voice for the language you want.') + '</li>' +
      '<li>' + L('<b>أندرويد:</b> افتح الإعدادات ثم «تحويل النص إلى كلام»، وتأكد من وجود محرك وصوت للغة التي تريدها.', '<b>Android:</b> open Settings, then Text-to-speech output, and make sure an engine and a voice for the language you want are installed.') + '</li>' +
      '<li>' + L('<b>بدون صوت:</b> اقرأ الخطوات في القائمة، أو انسخ الطريق من زر «شارك الطريق» وافتحه في تطبيق يقرأ النص. وجرّب متصفحًا آخر، فبعض المتصفحات تحمل أصواتها الخاصة.', '<b>Without a voice:</b> read the steps in the list, or copy the route with "Share route" and open it in an app that reads text. You can also try another browser, since some bring their own voices.') + '</li>' +
      '</ul></div>';
  }
  let voiceWatch = false;
  function voiceFail(code) {
    S.voiceCode = code; S.speaking = false; S.voiceWait = false; S.speechIndex = 0; S.speechTotal = 0;
    S.live = code === 'noTTS' ? L('هذا المتصفح لا يدعم القراءة بصوت عالٍ. الخطوات مكتوبة، وفي الصفحة شرح لما يمكنك فعله.', 'This browser cannot read aloud. The steps are written out, and the page explains what you can do.')
      : L('لا يعمل «استمع» على هذا الجهاز لأنه لا يوجد صوت يقرأ الخطوات. اقرأ الخطوات نصًا، وفي الصفحة شرح لإضافة صوت.', '"Listen" is not working on this device because there is no voice to read the steps. Read the steps as text; the page explains how to add a voice.');
    // a voice that turns up later clears the message and says so
    if (!voiceWatch && 'speechSynthesis' in window && window.speechSynthesis && speechSynthesis.addEventListener) {
      voiceWatch = true;
      speechSynthesis.addEventListener('voiceschanged', () => {
        if ((S.voiceCode === 'noEngine' || S.voiceCode === 'voiceNoStart' || S.voiceCode === 'noVoice') && speechSynthesis.getVoices().length) {
          S.voiceCode = ''; S.live = L('ظهر صوت على جهازك. اضغط «استمع» مرة أخرى.', 'A voice is now available on your device. Press "Listen" again.'); render();
        }
      });
    }
    return render();
  }
  function stopSpeech() {
    NAR().stop();
    S.speaking = false; S.speakingGuide = false; S.voiceWait = false; S.speechIndex = 0; S.speechTotal = 0;
  }
  // Listen: the route is read in the interface language, one step at a time, starting inside the tap itself
  function speak() {
    const nar = NAR();
    if (!S.result) { S.live = L('احسب طريقًا أولًا، ثم استمع إليه.', 'Find a route first, then listen to it.'); return render(); }
    if (!nar.supported) return voiceFail('noTTS');
    if (S.speaking) { ++speechToken; stopSpeech(); return render(); }
    // a device with voices but none in this language would read the text in the wrong voice: say so instead,
    // and the page offers the other language
    if (nar.voices().length && !nar.hasVoice(S.lang)) { S.voiceCode = 'noVoice'; S.live = MSG.noVoice(); return render(); }
    const token = ++speechToken, rev = routeRev, lang = S.lang, lines = narrationLines();
    S.voiceCode = ''; S.voiceWait = false; S.speaking = true; S.speakingGuide = false; S.speechIndex = 0; S.speechTotal = lines.length; S.live = '';
    render();
    // the call below queues the first utterance in this same task, which is what Safari and iOS require
    const mine = nar.speak(lines, lang, st => {
      if (token !== speechToken || rev !== routeRev || S.lang !== lang) return; // a stale narrator says nothing
      if (st.type === 'step') {
        // the first step is the moment the voice list is known: if this language has no voice, stop and say so
        if (st.index === 0 && nar.voices().length && !nar.hasVoice(lang)) { ++speechToken; stopSpeech(); S.voiceCode = 'noVoice'; S.live = MSG.noVoice(); return render(); }
        S.speechIndex = st.index + 1; S.speechTotal = st.total; listenState();
      } else if (st.type === 'end') { S.speaking = false; S.speechIndex = 0; S.speechTotal = 0; render(); }
      else if (st.type === 'error') { ++speechToken; S.speaking = false; voiceFail(st.code || 'noEngine'); }
    });
    if (!mine) { S.speaking = false; return voiceFail('noEngine'); }
  }

  async function share() {
    const sn = S.result && S.result.snap; // only the committed route is shared, never half-edited fields
    if (!sn) { S.live = L('احسب الطريق أولًا ثم شاركه.', 'Find the route first, then share it.'); return render(); }
    if (location.protocol === 'file:') {
      // a path on this machine is not a link anyone else can open: offer the route as text instead
      const t = stepTexts().join('\n');
      try { await navigator.clipboard.writeText(t); S.live = L('هذه الصفحة تعمل من ملف على جهازك، فرابطها لا يصلح للمشاركة. نسخنا نص الخطوات بدلًا منه.', 'This page runs from a file on your device, so its link cannot be shared. The route steps were copied as text instead.'); } catch (e) { prompt(L('الرابط المحلي لا يصلح للمشاركة. انسخ نص الخطوات من الحقل التالي.', 'A local link cannot be shared. Copy the route text below.'), t); }
      return render();
    }
    const url = location.href.split('#')[0] + '#' + new URLSearchParams({ area: sn.area, start: sn.start, end: sn.end, persona: sn.persona }).toString();
    try { await navigator.clipboard.writeText(url); S.live = L('تم نسخ رابط الطريق.', 'Route link copied.'); render(); } catch (e) { prompt(L('تعذّر النسخ تلقائيًا. انسخ الرابط من الحقل التالي.', 'Could not copy automatically. Copy the link below.'), url); }
  }
  function stopRecTracks() { if (recStream) { try { recStream.getTracks().forEach(t => t.stop()); } catch (e) {} recStream = null; } }
  function stopRecorder() { if (recorder && recorder.state === 'recording') { try { recorder.stop(); } catch (e) { stopRecTracks(); S.recording = false; } } }
  async function record() {
    if (S.recording && recorder) { recorder.stop(); return; }
    S.contribCode = '';
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e) { S.contribCode = 'mic'; return render(); }
    let r;
    try { r = new MediaRecorder(stream); } catch (e) { try { stream.getTracks().forEach(t => t.stop()); } catch (e2) {} S.contribCode = 'mic'; return render(); }
    recorder = r; recStream = stream;
    const chunks = [], begun = Date.now();
    r.ondataavailable = ev => { if (ev.data && ev.data.size) chunks.push(ev.data); };
    r.onerror = () => { stopRecTracks(); S.recording = false; recorder = null; S.contribCode = 'mic'; render(); };
    r.onstop = () => {
      const secs = Math.min(5, Math.max(1, Math.round((Date.now() - begun) / 1000)));
      stopRecTracks();
      S.recording = false; recorder = null;
      const blob = chunks.length ? new Blob(chunks, { type: r.mimeType || 'audio/webm' }) : null;
      if (!blob || !blob.size) { S.recError = true; S.contribCode = 'recEmpty'; return render(); }
      if (S.recId) { revokeRec(S.recId); recBlobs.delete(S.recId); RECDB.del(S.recId).catch(() => {}); }
      const id = 'rec-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
      recBlobs.set(id, blob); revokeRec(id); recUrl(id);
      S.recId = id; S.recorded = secs; S.recReady = true; S.recDurable = null; // null until storage answers
      render();
      RECDB.put(id, blob).then(() => { if (S.recId === id) { S.recDurable = true; render(); } },
        () => { if (S.recId === id) { S.recDurable = false; render(); } }); // storage refused: session-only, still playable and downloadable
    };
    try { r.start(); } catch (e) { stopRecTracks(); recorder = null; S.recording = false; S.contribCode = 'mic'; return render(); }
    S.recording = true; S.recReady = false; S.contribCode = '';
    render();
    setTimeout(() => { if (r.state === 'recording') { try { r.stop(); } catch (e) { stopRecTracks(); S.recording = false; } } }, 5000);
  }
  // deleting a recording removes its bytes, not just its label: the blob is dropped from storage and the URL revoked
  function delRec(id, contribIdx) {
    if (!id) return;
    revokeRec(id); recBlobs.delete(id);
    RECDB.del(id).catch(() => {});
    if (S.recId === id) { S.recId = ''; S.recReady = false; S.recorded = 0; S.recDurable = null; }
    if (contribIdx !== undefined && contribIdx >= 0 && S.contributions[contribIdx]) {
      const c = S.contributions[contribIdx];
      delete c.recording; delete c.recDur; delete c.recDurable;
      saveContribs();
    }
    render();
  }

  // The demo pairs in each data file are the ones that differ per persona. Until the visitor picks a start and an
  // end by hand, changing the persona loads that persona's first pair, so the route on screen is not the same
  // 42 m for everyone. A pair the visitor chose is never overwritten.
  function personaPair(silent) {
    if (S.pairTouched) return;
    const q = area.demo.pairs && area.demo.pairs[S.persona] && area.demo.pairs[S.persona][0];
    if (!q || !G.placeByValue.has(q[0]) || !G.placeByValue.has(q[1])) return;
    if (q[0] === S.start && q[1] === S.end) return;
    S.start = q[0]; S.end = q[1]; S.result = null; routeRev++; S.selected = null;
    if (!silent) S.live = L('تم تحميل نقطة بداية ونهاية لهذا الاحتياج: من ' + placeLabel(S.start) + ' إلى ' + placeLabel(S.end) + '.', 'Loaded your start and end: from ' + placeLabel(S.start) + ' to ' + placeLabel(S.end) + '.');
  }
  // the endpoint of the tapped way that is nearest the tap, so tapping another section of the same street
  // selects that section instead of the first way that carries the name
  function tappedEnd(w, ev) {
    if (!ev || !ev.clientX) return 0;
    const svg = document.getElementById('mapsvg');
    if (!svg || !svg.getScreenCTM) return 0;
    try {
      const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
      const q = pt.matrixTransform(svg.getScreenCTM().inverse());
      const x = (q.x - S.pan.x) / S.zoom, y = (q.y - S.pan.y) / S.zoom; // undo the map pan and zoom
      const a = project(w.points[0]), b = project(w.points[w.points.length - 1]);
      return Math.hypot(a[0] - x, a[1] - y) <= Math.hypot(b[0] - x, b[1] - y) ? 0 : 1;
    } catch (e) { return 0; }
  }
  function mapClick(id, ev) { const w = ways.find(x => x.id === id); S.selected = w; const pv = w ? 'w:' + w.id + ':' + tappedEnd(w, ev) : ''; S.selPv = pv; if (pv && S.result) { /* a route is on screen: the tap only opens the street, it never changes the trip */ if (S.errCode === 'noStart' || S.errCode === 'noEnd') S.errCode = ''; S.live = L('فتحنا هذا الشارع، والطريق كما هو. استخدم زرّي الشارع لتغيير نقطة البداية أو النهاية.', 'This street is open and your route is unchanged. Use the two buttons on the street to change the start or the end point.'); render(); return; } if (pv) { if (S.errCode === 'noStart' || S.errCode === 'noEnd') S.errCode = ''; S.pairTouched = true; if (S.pickNext === 'start') { S.start = pv; S.pickNext = 'end'; } else { S.end = pv; S.pickNext = 'start'; } dropResult(); } render(); }
  // the map panel's current size, so a redraw before layout does not use a made-up one
  const mapSize = () => { const w = document.getElementById('mapwrap'); return w && w.clientWidth ? [w.clientWidth, w.clientHeight] : [725, 612]; };
  function refit() {
    const wrap = document.getElementById('mapwrap'); if (!wrap || !wrap.clientWidth) return;
    const v = fitBox(wrap.clientWidth, wrap.clientHeight), svg = document.getElementById('mapsvg'), g = document.getElementById('mapg');
    S.vb = v; svg.setAttribute('viewBox', v.x.toFixed(1) + ' ' + v.y.toFixed(1) + ' ' + v.w.toFixed(1) + ' ' + v.h.toFixed(1));
    g.style.transformOrigin = (v.x + v.w / 2).toFixed(1) + 'px ' + (v.y + v.h / 2).toFixed(1) + 'px';
  }
  window.addEventListener('resize', refit);
  const panLimit = () => ({ x: Math.max(.5 * S.vb.w, S.vb.w * (S.zoom - .5)), y: Math.max(.5 * S.vb.h, S.vb.h * (S.zoom - .5)) });
  // true when the map has no room left to pan in the direction of the drag, so the page can take the gesture instead
  const atPanLimit = dy => { const l = panLimit().y; return dy < 0 ? S.pan.y <= -l + 1 : S.pan.y >= l - 1; };
  function applyMap() {
    // the map can be dragged in every direction; the limit keeps half of it inside its box so it cannot be flung away
    const l = panLimit();
    S.pan.x = Math.min(l.x, Math.max(-l.x, S.pan.x));
    S.pan.y = Math.min(l.y, Math.max(-l.y, S.pan.y));
    const g = document.getElementById('mapg'); if (g) g.setAttribute('transform', 'translate(' + S.pan.x + ' ' + S.pan.y + ') scale(' + S.zoom + ')');
  }

  // ---- drag to pan the map once it is zoomed in ----
  // The map claims a touch gesture only when it can actually pan and the gesture is not the page's own
  // vertical scroll, so a finger resting on the map can still scroll the page.
  let drag = null, suppressClick = false;
  const mapWrap = () => document.getElementById('mapwrap');
  const insidePanel = t => !!(t.closest && t.closest('.legend-panel,.legend-btn,button,a'));
  const panBy = (dx, dy) => {
    const w = mapWrap(); if (!w) return;
    const r = w.getBoundingClientRect(); if (!r.width || !r.height) return;
    S.pan.x += dx * (S.vb.w / r.width); S.pan.y += dy * (S.vb.h / r.height);
    applyMap();
  };
  // zoom keeps the middle of the map in place, so both pan directions stay usable after a zoom step
  const zoomBy = d => { const z0 = S.zoom; S.zoom = Math.min(3, Math.max(1, S.zoom + d)); S.pan.x += S.vb.w / 2 * (z0 - S.zoom); S.pan.y += S.vb.h / 2 * (z0 - S.zoom); applyMap(); };
  document.addEventListener('touchstart', ev => {
    const w = mapWrap(); if (!w || !w.contains(ev.target) || insidePanel(ev.target)) { drag = null; return; }
    drag = ev.touches.length === 1 ? { id: 't', x: ev.touches[0].clientX, y: ev.touches[0].clientY, on: false } : null;
  }, { passive: true });
  document.addEventListener('touchmove', ev => {
    if (!drag || drag.id !== 't' || ev.touches.length !== 1) return;
    const dx = ev.touches[0].clientX - drag.x, dy = ev.touches[0].clientY - drag.y;
    if (!drag.on) {
      if (S.zoom <= 1) return; // at fit zoom the page keeps the gesture
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (atPanLimit(dy)) { drag = null; return; } // the map has nothing left to pan: the page scrolls instead
      drag.on = true; // a drag on a zoomed map pans, vertical included, whichever axis dominates
    }
    if (ev.cancelable) ev.preventDefault();
    drag.x = ev.touches[0].clientX; drag.y = ev.touches[0].clientY;
    suppressClick = true;
    panBy(dx, dy);
  }, { passive: false });
  document.addEventListener('touchend', () => { drag = null; setTimeout(() => { suppressClick = false; }, 400); }, { passive: true });
  document.addEventListener('pointerdown', ev => {
    if (ev.pointerType !== 'mouse' || ev.button !== 0) return;
    const w = mapWrap(); if (!w || !w.contains(ev.target) || insidePanel(ev.target)) return;
    drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, on: false, mouse: true };
  });
  document.addEventListener('pointermove', ev => {
    if (!drag || !drag.mouse || drag.id !== ev.pointerId) return;
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (S.zoom <= 1) return;
    if (!drag.on && Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
    drag.on = true; drag.x = ev.clientX; drag.y = ev.clientY;
    suppressClick = true;
    const w = mapWrap(); if (w) w.classList.add('dragging');
    panBy(dx, dy);
  });
  const endMouse = () => { if (drag && drag.mouse) { drag = null; const w = mapWrap(); if (w) w.classList.remove('dragging'); setTimeout(() => { suppressClick = false; }, 400); } };
  document.addEventListener('pointerup', endMouse);
  document.addEventListener('pointercancel', endMouse);

  document.addEventListener('click', ev => {
    if (suppressClick) { suppressClick = false; return; } // the press was a drag on the map, not a tap
    const t = ev.target.closest('[data-tab],[data-act],[data-way]'); if (!t) return;
    if (t.dataset.way) return mapClick(+t.dataset.way, ev);
    if (t.dataset.tab) { ev.preventDefault(); return setTab(t.dataset.tab); }
    const a = t.dataset.act;
    if (a === 'area') switchArea(t.dataset.area);
    else if (a === 'swap') { const x = S.start; S.start = S.end; S.end = x; dropResult(); render(); }
    else if (a === 'calc') calculate();
    // a mode change is instant: a view transition here only bought a stall before the colour changed
    else if (a === 'theme') { S.theme = S.theme === 'day' ? 'night' : 'day'; applyMode(); }
    else if (a === 'lang') {
      // the switch rebuilds the page and the map, about 1.3s on a slow phone under throttle, so the badge has to be
      // on screen before the work starts rather than after it finishes
      if (S.switching) return;
      S.switching = true; render();
      setTimeout(() => {
        if (S.speaking) stopSpeech();
        S.voiceCode = ''; S.guide.log = []; S.guide.code = '';
        S.lang = isEn() ? 'ar' : 'en'; store.set('ww-lang', S.lang); S.live = ''; S.switching = false; render('langbtn');
      }, 80);
    }
    else if (a === 'contrast') { S.contrast = !S.contrast; applyMode(); }
    else if (a === 'open-drawer') { S.drawer = true; render(); const d = document.getElementById('drawer'); const f = d && d.querySelector('button,[href],input'); if (f) f.focus(); }
    else if (a === 'close-drawer') { S.drawer = false; render(); const m = document.getElementById('menubtn'); if (m) m.focus(); }
    else if (a === 'zin') zoomBy(.25);
    else if (a === 'zout') zoomBy(-.25);
    else if (a === 'zreset') { S.zoom = 1; S.pan = { x: 0, y: 0 }; applyMap(); }
    else if (a === 'close-sheet') { S.selected = null; S.selPv = ''; render(); }
    else if (a === 'sheet-start' || a === 'sheet-end') { if (S.selPv) { S.pairTouched = true; if (a === 'sheet-start') { S.start = S.selPv; S.pickNext = 'end'; } else { S.end = S.selPv; S.pickNext = 'start'; } dropResult(); S.selected = null; S.selPv = ''; } render(); }
    else if (a === 'add-tag') { S.contribStreet = S.selected.name; setTab('contribute'); }
    else if (a === 'speak') speak();
    else if (a === 'guide-open') { S.guide.open = true; render('gq'); const q = document.getElementById('gq'); if (q) q.focus(); else { const c = document.querySelector('.guide-close'); if (c) c.focus(); } }
    else if (a === 'retry-boot') { location.reload(); }
    else if (a === 'guide-close') { S.guide.open = false; S.guide.code = ''; render('guidefab'); }
    else if (a === 'guide-ask') askGuide(t.dataset.q);
    else if (a === 'guide-mode') { S.guide.mode = t.dataset.mode === 'model' ? 'model' : 'local'; store.set('ww-guide-mode', S.guide.mode); S.live = S.guide.mode === 'local' ? L('الإجابة على جهازك، ولا يخرج شيء من الصفحة.', 'Answered on this device; nothing leaves the page.') : L('الإجابة بصياغة نموذج لغوي.', 'Answers are worded by a language model.'); render(); }
    else if (a === 'guide-more') askGuide(L('اشرح لي أكثر عن هذا الطريق', 'Explain more about this route'), 'more');
    else if (a === 'guide-speak') guideSpeak(+t.dataset.idx);
    else if (a === 'guide-mic') guideMic();
    // the header button speaks first and then moves to the route tab: speaking has to start in the tap itself,
    // and the tab change is animated, so it cannot be the thing that opens the gesture
    else if (a === 'speak-route') { if (!S.result) { setTab('route'); S.live = L('لم تحسب طريقًا بعد. اختر البداية والنهاية ثم اضغط «احسب الطريق».', 'No route yet. Choose a start and an end, then press "Find the route".'); return render(); } speak(); setTab('route'); }
    // no voice for this language, but a voice for the other one: switching and speaking happens in the tap
    else if (a === 'speak-lang') { S.lang = isEn() ? 'ar' : 'en'; store.set('ww-lang', S.lang); S.voiceCode = ''; S.live = ''; render(); speak(); }
    else if (a === 'share') share();
    else if (a === 'copy-contrib') copyContrib(+t.dataset.idx);
    else if (a === 'legend') { S.legend = !S.legend; render(); }
    else if (a === 'preset') preset(t.dataset.area, t.dataset.persona);
    else if (a === 'record') record();
    else if (a === 'del-rec') delRec(S.recId);
    else if (a === 'del-contrib-rec') delRec(S.contributions[+t.dataset.idx] && S.contributions[+t.dataset.idx].recording, +t.dataset.idx);
  });
  document.addEventListener('change', ev => {
    const t = ev.target;
    if (t.id === 'start') { S.start = t.value; S.pairTouched = true; if (S.errCode === 'noStart' || S.errCode === 'noEnd') S.errCode = ''; dropResult(); render('start'); }
    else if (t.id === 'end') { S.end = t.value; S.pairTouched = true; if (S.errCode === 'noStart' || S.errCode === 'noEnd') S.errCode = ''; dropResult(); render('end'); }
    else if (t.name === 'persona') { S.persona = t.value; const had = !!S.result, pair = S.start + '|' + S.end; if (had) dropResult(); if (S.start + '|' + S.end !== pair || had) autoRoute(); if (had && !S.result) S.recalc = true; render(); }
    else if (t.id === 'cstreet') { S.contribStreet = t.value; render('cstreet'); }
    else if (t.id === 'presetSel' && t.value) { const [pa, pp] = t.value.split('|'); preset(pa, pp); }
    else if (t.closest && t.closest('#cform') && t.type === 'radio') { S.answers[t.name] = t.value; render(); const el = root.querySelector('input[name=' + t.name + '][value=' + t.value + ']'); if (el) el.focus(); }
  });
  document.addEventListener('submit', ev => {
    if (ev.target.id === 'gform') { ev.preventDefault(); const el = document.getElementById('gq'); const q = el ? el.value : ''; if (el) el.value = ''; askGuide(q); return; }
    if (ev.target.id !== 'cform') return; ev.preventDefault();
    if (!S.contribStreet) { S.contribCode = 'noStreet'; return render(); }
    if (!Object.keys(S.answers).length) { S.contribCode = 'noAnswers'; return render(); }
    const prev = S.result;
    S.contributions = [{ id: Date.now(), area: area.id, street: S.contribStreet, answers: S.answers, recorded: S.recorded || undefined, recording: S.recId || undefined, recDur: S.recId ? S.recorded : undefined, recDurable: S.recId ? S.recDurable : undefined }].concat(S.contributions);
    const persisted = saveContribs();
    // the contribution really is used: the router runs again with it, and the change is shown next to the route
    const afterRaw = computeResult(S.start, S.end, S.persona);
    const after = afterRaw && !afterRaw.same ? afterRaw : null;
    if (prev && after) {
      S.contribDelta = { before: gaps(prev.chosen.edges), after: gaps(after.chosen.edges), lenBefore: Math.round(prev.chosen.length), lenAfter: Math.round(after.chosen.length) };
      S.result = after; routeRev++;
    } else if (prev) { S.result = null; S.recalc = true; } routeRev++; // the report made the old route impossible: never keep it
    S.answers = {}; S.recorded = 0; S.recId = ''; S.recReady = false; S.recDurable = null;
    S.contribCode = persisted ? 'saved' : 'savedSession';
    render();
  });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && S.legend) { S.legend = false; render(); const b = root.querySelector('[data-act="legend"]'); if (b) b.focus(); return; }
    const tb = ev.target.closest && ev.target.closest('[role=tab]');
    if (tb) { const at = +tb.dataset.idx; let n = at; const fwd = isEn() ? 'ArrowRight' : 'ArrowLeft', back = isEn() ? 'ArrowLeft' : 'ArrowRight'; if (ev.key === 'Home') n = 0; else if (ev.key === 'End') n = 3; else if (ev.key === fwd) n = (at + 1) % 4; else if (ev.key === back) n = (at + 3) % 4; else return; ev.preventDefault(); return setTab(tabs[n].id); }
    if (S.guide.open) {
      if (ev.key === 'Escape') { S.guide.open = false; S.guide.code = ''; render('guidefab'); const f = document.getElementById('guidefab'); if (f) f.focus(); return; }
      if (ev.key === 'Tab') {
        const els = document.querySelectorAll('#guidesheet button,#guidesheet [href],#guidesheet input');
        if (!els.length) return;
        const a = els[0], z = els[els.length - 1];
        if (ev.shiftKey && document.activeElement === a) { ev.preventDefault(); z.focus(); }
        else if (!ev.shiftKey && document.activeElement === z) { ev.preventDefault(); a.focus(); }
        return;
      }
    }
    if (S.drawer) {
      if (ev.key === 'Escape') { S.drawer = false; render(); const m = document.getElementById('menubtn'); if (m) m.focus(); return; }
      if (ev.key === 'Tab') { const els = document.querySelectorAll('#drawer button,#drawer [href],#drawer input'); if (!els.length) return; const a = els[0], z = els[els.length - 1]; if (ev.shiftKey && document.activeElement === a) { ev.preventDefault(); z.focus(); } else if (!ev.shiftKey && document.activeElement === z) { ev.preventDefault(); a.focus(); } }
    }
    if (ev.target.id === 'mapwrap') {
      const d = 20 / S.zoom; let h = true;
      if (ev.key === '+' || ev.key === '=') zoomBy(.25); else if (ev.key === '-') zoomBy(-.25);
      else if (ev.key === 'ArrowLeft') S.pan.x -= d; else if (ev.key === 'ArrowRight') S.pan.x += d; else if (ev.key === 'ArrowUp') S.pan.y -= d; else if (ev.key === 'ArrowDown') S.pan.y += d; else h = false;
      if (h) { ev.preventDefault(); applyMap(); }
    }
  });

  function switchArea(id, persona) {
    if (area && id === area.id) return;
    const go = () => {
      if (S.speaking) { speechSynthesis.cancel(); S.speaking = false; }
      loadArea(id); store.set('ww-area', area.id); S.area = area.id;
      S.start = area.demo.start; S.end = area.demo.end; S.result = null; routeRev++; S.selected = null; S.selPv = ''; S.errCode = ''; S.voiceCode = ''; S.legend = false; S.recalc = false; S.contribDelta = null; S.pickNext = 'start';
      if (persona) { S.persona = persona; S.pairTouched = false; }
      S.zoom = 1; S.pan = { x: 0, y: 0 }; S.contribStreet = ''; S.answers = {}; S.pairTouched = false; personaPair(true); autoRoute(); S.live = L('تم تحميل منطقة ' + areaName() + '.', 'Loaded ' + areaName() + '.');
      if (presetOpensRoute) { presetOpensRoute = false; if (S.result) S.tab = 'route'; }
      S.vb = fitBox(...mapSize()); render(S.tab === 'route' ? undefined : 'area-' + area.id);
    };
    if (AREAS.some(a => a.id === id)) return go();
    S.live = L('جارٍ تحميل بيانات المنطقة.', 'Loading the area data.'); announce();
    ensureArea(id).then(go, () => { S.live = L('تعذّر تحميل بيانات هذه المنطقة.', 'Could not load this area\'s data.'); announce(); });
  }
  // One validated link path for the first load and for every later fragment change:
  // #area=..&start=..&end=..&persona=..  Values are checked against the allowed areas, personas and the places of the
  // loaded area, and only validated values reach the page state or the router.
  let linkToken = 0;
  function applyLink(h, boot) {
    const token = ++linkToken, q = new URLSearchParams(String(h || '').replace(/^#/, ''));
    let bad = false;
    const wantArea = q.get('area'), stored = store.get('ww-area');
    let aid;
    if (wantArea && INDEX.some(a => a.id === wantArea)) aid = wantArea;
    else { if (wantArea) bad = true; aid = boot ? (INDEX.some(a => a.id === stored) ? stored : (INDEX[0] && INDEX[0].id)) : (area ? area.id : INDEX[0].id); }
    return ensureArea(aid).then(() => {
      if (token !== linkToken) return; // a newer fragment owns the page
      if (S.speaking) { try { speechSynthesis.cancel(); } catch (e) {} S.speaking = false; }
      if (!area || area.id !== aid) {
        loadArea(aid); store.set('ww-area', area.id); S.area = area.id;
        S.zoom = 1; S.pan = { x: 0, y: 0 }; S.contribStreet = ''; S.answers = {}; S.contribDelta = null; S.selected = null; S.selPv = ''; S.vb = fitBox(...mapSize());
      }
      S.result = null; routeRev++; S.recalc = false; S.errCode = ''; S.voiceCode = ''; S.calculating = false; ++calcToken;
      const hp = q.get('persona');
      if (hp) { if (personas[hp]) S.persona = hp; else bad = true; }
      const ok = v => { if (!v) return ''; if (G.placeByValue.has(v)) return v; bad = true; return ''; };
      const hs = ok(q.get('start')), he = ok(q.get('end'));
      let complete = false;
      if (hs && he) { S.start = hs; S.end = he; S.pairTouched = true; complete = true; }
      else if (hs || he) { S.start = hs; S.end = he; S.pairTouched = true; S.errCode = bad ? 'badLinkPartial' : (hs ? 'noEnd' : 'noStart'); }
      else { S.start = area.demo.start; S.end = area.demo.end; S.pairTouched = false; personaPair(true); }
      if (complete) calculate(S.start, S.end, S.persona, bad); else { autoRoute(); render(); }
      if (bad && complete) { S.errCode = 'badLink'; S.live = MSG.badLink(); S.tab = 'map'; render(); }
      else if (bad && !S.errCode) { S.errCode = 'badLink'; S.live = MSG.badLink(); render(); }
    });
  }
  function start() {
    hydrateRecs();
    window.addEventListener('pagehide', () => { stopRecorder(); stopRecTracks(); });
    try { window.matchMedia('(max-width:1023px)').addEventListener('change', () => render()); } catch (e) {} // the planner leads on phones; the page is laid out again when the breakpoint is crossed
    window.addEventListener('hashchange', () => { applyLink(location.hash, false).catch(() => { S.live = L('تعذّر تحميل بيانات هذه المنطقة.', 'Could not load this area\'s data.'); announce(); }); });
  }
  applyLink(location.hash, true).then(start, () => {
    // render() is what normally sets the direction of the page, and this path runs before it ever could. Without
    // this line an English message is laid out right to left and every full stop lands at the wrong end.
    document.documentElement.lang = S.lang; document.documentElement.dir = isEn() ? 'ltr' : 'rtl';
    root.innerHTML = '<div class="app-shell"><main class="content-page" dir="' + (isEn() ? 'ltr' : 'rtl') + '"><h1>' + L('تعذّر تحميل البيانات', 'Could not load the data') + '</h1>' +
      '<p>' + L('حاولنا ثلاث مرات ولم تصل بيانات المنطقة. قد تكون الشبكة ضعيفة الآن.', 'We tried three times and the area data did not arrive. The connection may be weak right now.') + '</p>' +
      '<p><button class="primary" data-act="retry-boot">' + L('حاول مرة أخرى', 'Try again') + '</button></p>' +
      '<p class="note">' + L('إن تكرر الأمر: تأكد أن مجلد data بجانب ملف index.html.', 'If it keeps happening: check that the data folder sits next to index.html.') + '</p></main></div>';
  });
})();
