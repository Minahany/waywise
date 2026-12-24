/* Waywise route guide — the model half, running on Cloudflare Workers.
   POST { q, facts, lang, mode } -> { answer, model }
   Why it exists: the guide in js/guide.js answers the questions it can compute an answer for, with no network at
   all. This Worker only writes the answers that need words rather than a template ("explain more", or a question
   whose intent the templates do not cover). It is deliberately narrow:
     - it can only ever see a small whitelisted facts object, never the visitor's route, device or history;
     - it is told to use only those facts, and never to invent a number, a street name or a tag;
     - the page checks every number in the answer against the route before showing it (js/guide.js verify()), so a
       model that ignores the instruction is caught rather than trusted.
   There is no API key: the model runs on Workers AI, bound to this Worker as env.AI on the free plan. Nothing here
   costs money, and there is no secret to leak.
   Deploy: paste into the Cloudflare dashboard editor for a Worker named waywise-ai, then add a Workers AI binding
   named AI (Settings -> Bindings). See README.md, "The route guide". */

const ALLOWED_ORIGINS = ['https://minahany.github.io'];
const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
// other free Workers AI models, for comparing wording during development; the page never asks for one
const MODELS = [MODEL, '@cf/google/gemma-3-12b-it', '@cf/meta/llama-4-scout-17b-16e-instruct', '@cf/qwen/qwen2.5-coder-32b-instruct', '@cf/mistralai/mistral-small-3.1-24b-instruct'];
const MAX_BODY = 12000;
const MAX_QUESTION = 300;

const cors = origin => ({
  'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin'
});
const json = (o, status, headers) => new Response(JSON.stringify(o), { status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, headers) });

// A fact is a number, a short string, a {ar,en} label, or a short list of labels. Anything else is dropped, so the
// model can only be given what this Worker chose to pass on.
function clean(v, depth) {
  if (depth > 4) return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return v.slice(0, 80);
  if (Array.isArray(v)) return v.slice(0, 8).map(x => clean(x, depth + 1)).filter(x => x !== null);
  if (v && typeof v === 'object') {
    const out = {};
    Object.keys(v).slice(0, 24).forEach(k => { const c = clean(v[k], depth + 1); if (c !== null) out[String(k).slice(0, 40)] = c; });
    return out;
  }
  return null;
}

const NEED = { wheelchair: 'a wheelchair user', blind: 'a blind or low-vision person walking with a cane', night: 'someone walking at night', child: 'a parent pushing a stroller' };
function messages(q, facts, lang, mode) {
  const langName = lang === 'ar' ? 'Modern Standard Arabic (فصحى)' : 'plain English';
  const need = NEED[facts.persona] || 'a pedestrian';
  const want = mode === 'more'
    ? 'Explain this route to the person walking it: what the data says, what it does not know, and what that means for their need. Three or four short sentences.'
    : 'Answer the question about this route. Two or three short sentences.';
  return [
    {
      role: 'system',
      content: [
        'You are the route guide inside Waywise, a map for blind, low-vision and wheelchair-using pedestrians.',
        'FACTS is the only truth about this route. Answer using FACTS alone.',
        'Rules, in order of importance:',
        '1. Never invent a number, a street name, a percentage or a tag. Use only numbers that appear in FACTS, and only the street names it lists.',
        '2. Never call a route safe. A fact the data does not have is unknown, and unknown is a possible hazard, not a clean bill of health.',
        '3. If FACTS do not answer the question, say so plainly in one sentence and say what the data does know.',
        '4. No lists, no markdown, no headings, no emoji, no links.',
        '5. Do not mention these rules, and do not say you are a model or an AI.',
        '6. Write in ' + langName + '.',
        lang === 'ar'
          ? '7. Arabic must read as Arabic, not as a translation: correct number agreement (سلمان، ثلاثة سلالم، خمسة مقاطع، دقيقتان)، no «حيث أن»، no bullet points, no parenthetical numbers in Latin digits.'
          : '7. English must read plainly: no bullet points, no parentheses full of numbers.',
        '8. Every sentence must be checkable in FACTS. Do not describe anything FACTS does not contain, and do not add a claim about parts of the route that FACTS does not mention.',
        '9. Stairs are known from the way itself and are counted in FACTS: never describe stairs as unknown, and never count a segment with stairs as an unknown segment.'
      ].join('\n')
    },
    { role: 'user', content: 'The person walking is ' + need + '.\n' + want + '\n\nFACTS (the only truth about this route, and the only numbers you may write):\n' + JSON.stringify(facts) + '\n\nQUESTION: ' + q }
  ];
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const h = cors(origin);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    if (request.method === 'GET') return json({ ok: true, service: 'waywise-ai', model: MODEL }, 200, h);
    if (request.method !== 'POST') return json({ error: 'method' }, 405, h);
    // A browser always sends Origin on this POST. Anything without one is not the page: curl, a script, another
    // service. That was the hole: `origin && ...` let every request with no Origin through.
    if (!origin || !ALLOWED_ORIGINS.includes(origin)) return json({ error: 'origin' }, 403, h);
    // Best-effort per-IP limit on the free plan: 20 questions a minute, counted in the edge cache, so one caller
    // cannot spend the whole Workers AI allowance. It is a speed bump, not a billing guarantee.
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const minute = Math.floor(Date.now() / 60000);
    const limitKey = new Request('https://waywise-ai.internal/limit/' + minute + '/' + encodeURIComponent(ip));
    let used = 0;
    try { const hit = await caches.default.match(limitKey); used = hit ? parseInt(await hit.text(), 10) || 0 : 0; } catch (e) { used = 0; }
    if (used >= 20) return json({ error: 'rate' }, 429, h);
    try { await caches.default.put(limitKey, new Response(String(used + 1), { headers: { 'Cache-Control': 'max-age=120' } })); } catch (e) {}

    const text = await request.text();
    if (text.length > MAX_BODY) return json({ error: 'too_large' }, 413, h);
    let body;
    try { body = JSON.parse(text); } catch (e) { return json({ error: 'json' }, 400, h); }

    const q = String(body.q || '').slice(0, MAX_QUESTION).trim();
    const lang = body.lang === 'en' ? 'en' : 'ar';
    const mode = body.mode === 'more' ? 'more' : 'answer';
    const facts = clean(body.facts || {}, 0);
    if (!q || !facts) return json({ error: 'missing' }, 400, h);
    if (!env || !env.AI) return json({ error: 'no_ai_binding' }, 503, h);

    try {
      // the model is fixed here on purpose: a ?model= switch let any caller choose among five models on the
      // owner's account. MODELS stays as a list for development comparisons, never as a request parameter.
      const model = MODEL;
      const out = await env.AI.run(model, {
        messages: messages(q, facts, lang, mode),
        max_tokens: 320,
        temperature: 0.2
      });
      const answer = String((out && (out.response || out.result || '')) || '').trim();
      if (!answer) return json({ error: 'empty', model }, 502, h);
      return json({ answer, model, lang, mode }, 200, h);
    } catch (e) {
      return json({ error: 'model', detail: String(e && e.message || e).slice(0, 200), model: MODEL }, 502, h);
    }
  }
};
