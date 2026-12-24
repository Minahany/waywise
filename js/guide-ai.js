/* The route guide, model half: asks the Worker for words when the question is one the templates do not cover.
   The rule this file exists to enforce: an answer written by a model is only allowed onto the page if every number
   in it is a number of this route and every quoted name is a street on it (js/guide.js owns that check). If the
   model is slow, down, out of quota, or writes something that does not check out, the caller falls back to the
   answer built from the facts, and the page says which one it is showing.
   Nothing secret lives here: the Worker holds the model, and there is no API key in this file or in the repo. */
(function () {
  // The deployed Worker. It answers POST {q, facts, lang, mode} with {answer}. A wrong or dead endpoint is not an
  // error the visitor sees: ask() resolves with source 'none' and the guide answers from the facts instead.
  const ENDPOINT = 'https://waywise-ai.minahany.workers.dev/';
  const TIMEOUT_MS = 12000;

  // only the facts a sentence could need; the full route object stays on the device
  function payload(f) {
    const pick = s => ({ distance_m: s.distance_m, minutes: s.minutes, segments: s.segments, stairs: s.stairs, unlit: s.unlit, unknown: s.unknown, lit: s.lit, litKnown: s.litKnown, surfaceKnown: s.surfaceKnown, rough: s.rough, slopeKnown: s.slopeKnown, tactile: s.tactile, missing: s.missing });
    return {
      persona: f.persona, from: f.from, to: f.to, area: f.area,
      chosen: pick(f.chosen), fastest: pick(f.fastest), sameAsFastest: f.sameAsFastest,
      stairsStreets: (f.chosen.stairsStreets || []).slice(0, 4),
      unlitStreets: (f.chosen.unlitStreets || []).slice(0, 4)
    };
  }

  // ask the model. Resolves, never rejects: a failure is a result the caller can show honestly.
  async function ask(question, facts, lang, mode) {
    const G = window.WW_GUIDE;
    if (!ENDPOINT || !G) return { source: 'none', why: 'off' };
    let res;
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => { if (ctl) ctl.abort(); }, TIMEOUT_MS);
    try {
      res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: String(question || '').slice(0, 300), facts: payload(facts), lang, mode: mode || 'answer' }),
        signal: ctl ? ctl.signal : undefined
      });
    } catch (e) {
      clearTimeout(timer);
      return { source: 'none', why: e && e.name === 'AbortError' ? 'timeout' : 'network' };
    }
    clearTimeout(timer);
    if (!res.ok) return { source: 'none', why: 'http:' + res.status };
    let data;
    try { data = await res.json(); } catch (e) { return { source: 'none', why: 'json' }; }
    const text = String((data && data.answer) || '').trim();
    if (!text) return { source: 'none', why: 'empty' };
    const v = G.verify(text, facts);
    if (!v.ok) return { source: 'rejected', why: v.why, text };
    if (!G.rightLanguage(text, lang)) return { source: 'rejected', why: 'language', text };
    // the second guard: a missing tag must never come back as a condition, and a route with gaps must never come
    // back as safe or suitable (see claims() in js/guide.js, and evidence/guide-unknown.test.js)
    const cl = G.claims ? G.claims(text, facts) : { ok: true };
    if (!cl.ok) return { source: 'rejected', why: 'claim:' + cl.bad.map(b => b.why + ':' + b.field).join(','), text };
    return { source: 'model', text, model: data.model || '' };
  }

  window.WW_GUIDE_AI = { ask, endpoint: ENDPOINT };
})();
