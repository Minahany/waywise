/* Waywise evidence run: 300 random origin-destination pairs in one demo area, measured with the router the site
   itself uses (js/graph.js + js/routing.js) on the data the site itself ships (data/<area>.js).
   No dependencies: run `node evidence/measure.js` from the repository root. It writes
     evidence/results.json  the full numbers, and
     data/evidence.js       the same numbers in the file the site reads, so the page cannot drift from the run.
   Every number in the site's evidence section comes from this script.

   PRE-REGISTERED CLAIM, written before the first run (2026-12-20), so that the test could fail:
     For a blind walker, over the pairs that have a route in the Berkeley demo area,
       (a) the route chosen for them contains no stairs on at least 85% of pairs, and
       (b) the median walking time it adds over the fastest route is at most 3 minutes.
   DROP RULE, written before the run: if fewer than 60% of routable pairs avoid stairs, or the median added
   time is above 8 minutes, the claim is dropped from the site and only the raw numbers are published.

   Definitions, printed next to the numbers on the page as well:
     - a pair is "routable" when both the fastest route and the persona's route exist;
     - "avoids stairs" means no segment of the chosen route is a stairway (type X or steps=yes);
     - "avoids unlit" means no segment of the chosen route carries lighting=no;
     - "added minutes" is the walking time of the chosen route minus that of the fastest route, both at the
       site's 1.3 m/s, so it is time actually spent walking, not a weighted score;
     - "equivalent minutes" is the site's own cost (length / 1.3 m/s x the persona's multipliers). It is larger
       than added minutes because missing tags are charged, not ignored.
   Contributions saved on a visitor's device are not part of these numbers: they describe the shipped data. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const AREA = process.argv[2] || 'berkeley';
const PAIRS = 300;
const SEED = 20261220; // fixed, so anyone who re-runs gets the same 300 pairs
const PERSONAS = ['wheelchair', 'blind', 'night', 'child'];

// ---- load the site's own modules the way the browser does (they need a global `window`) ----
const ctx = { window: {}, console };
vm.createContext(ctx);
for (const f of ['data/areas.js', `data/${AREA}.js`, 'js/graph.js', 'js/routing.js']) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
}
const W = ctx.window;
const area = W.WW_AREAS.find(a => a.id === AREA);
if (!area) throw new Error('no such area: ' + AREA);
const G = W.WW_GRAPH.build(area);
const R = W.WW_ROUTE;
R.use(G);
const EMPTY = []; // no device contributions: these numbers describe the shipped data alone

// ---- the places the site itself offers in its start and end lists ----
const places = G.places.filter(p => p.kind === 'street' || p.kind === 'junction' || p.kind === 'unnamed');
const label = p => p.kind === 'junction' ? `${p.n1} at ${p.n2}`
  : p.kind === 'unnamed' ? `unnamed ${p.type} way ${p.value.slice(2)}${p.near ? ' near ' + p.near : ''}`
    : p.value;

// ---- deterministic sampling: mulberry32 with a fixed seed ----
let s = SEED >>> 0;
const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pairs = [], used = new Set();
while (pairs.length < PAIRS) {
  const a = places[Math.floor(rnd() * places.length)], b = places[Math.floor(rnd() * places.length)];
  if (a === b || used.has(a.value + ' -> ' + b.value)) continue;
  used.add(a.value + ' -> ' + b.value);
  pairs.push([a, b]);
}

const waysOf = edges => [...new Set(edges.map(e => e.way))];
const stairsOf = edges => waysOf(edges).filter(w => R.hasSteps(w, R.effectiveTags(w, EMPTY))).length;
const unlitOf = edges => waysOf(edges).filter(w => R.effectiveTags(w, EMPTY).l === 'no').length;
const minutes = metres => metres / 1.3 / 60;
const costMin = (edges, p) => edges.reduce((t, e) => t + R.edgeWeight(e, p, EMPTY, false), 0) / 60;
const median = xs => { const v = [...xs].sort((x, y) => x - y); if (!v.length) return null; const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
const p90 = xs => { const v = [...xs].sort((x, y) => x - y); return v.length ? v[Math.min(v.length - 1, Math.floor(v.length * 0.9))] : null; };
const pct = (n, d) => d ? Math.round(n / d * 1000) / 10 : null;
const r1 = x => x === null ? null : Math.round(x * 10) / 10;

const stats = {}, noRoute = { anyPersona: [], stairsBlocked: {} };
for (const p of PERSONAS) stats[p] = { persona: p, routable: 0, noRoute: 0, stairsBlocked: 0, differs: 0, stairsAvoided: 0, unlitAvoided: 0, added: [], equivalent: [] };

for (const [a, b] of pairs) {
  const fast = R.dijkstra(a.a, b.b, 'blind', EMPTY, true); // the fastest route does not depend on the persona
  if (!fast) {
    noRoute.anyPersona.push({ from: label(a), to: label(b) });
    for (const p of PERSONAS) { stats[p].noRoute++; stats[p].stairsBlocked++; } // both places are not in the same component
    continue;
  }
  for (const p of PERSONAS) {
    const st = stats[p];
    const chosen = R.dijkstra(a.a, b.b, p, EMPTY, false);
    if (!chosen) { st.noRoute++; st.stairsBlocked++; continue; } // the only ways through carry stairs
    st.routable++;
    if (chosen.length !== fast.length) st.differs++;
    if (!stairsOf(chosen.edges)) st.stairsAvoided++;
    if (!unlitOf(chosen.edges)) st.unlitAvoided++;
    st.added.push(minutes(chosen.length) - minutes(fast.length));
    st.equivalent.push(costMin(chosen.edges, p) - minutes(fast.length));
  }
}

// ---- connectivity: which places cannot reach the rest of the map, and why ----
const comps = G.components();
const compOf = new Map();
let ci = 0;
const seen = new Set();
for (const k of G.graph.keys()) {
  if (seen.has(k)) continue;
  const stack = [k]; seen.add(k);
  while (stack.length) { const u = stack.pop(); compOf.set(u, ci); for (const e of G.graph.get(u)) if (!seen.has(e.to)) { seen.add(e.to); stack.push(e.to); } }
  ci++;
}
const sizeOf = new Map();
for (const c of compOf.values()) sizeOf.set(c, (sizeOf.get(c) || 0) + 1);
let mainComp = -1, mainSize = -1;
for (const [c, n] of sizeOf) if (n > mainSize) { mainSize = n; mainComp = c; }
const outOfMain = places.filter(p => compOf.get(p.a) !== mainComp);

const results = PERSONAS.map(p => {
  const st = stats[p];
  return {
    persona: p, routable: st.routable, noRoute: st.noRoute, stairsBlocked: st.stairsBlocked,
    differsPct: pct(st.differs, st.routable),
    stairsAvoidedPct: pct(st.stairsAvoided, st.routable),
    unlitAvoidedPct: pct(st.unlitAvoided, st.routable),
    medianAddedMin: r1(median(st.added)), p90AddedMin: r1(p90(st.added)),
    medianEquivalentMin: r1(median(st.equivalent))
  };
});
const byPersona = Object.fromEntries(results.map(r => [r.persona, r]));
const blind = byPersona.blind;
const verdict = (blind.stairsAvoidedPct >= 85 && blind.medianAddedMin <= 3) ? 'holds'
  : (blind.stairsAvoidedPct < 60 || blind.medianAddedMin > 8) ? 'dropped' : 'missed';

const out = {
  generatedBy: 'evidence/measure.js', area: AREA, areaName: area.name, pairs: PAIRS, seed: SEED,
  data: { ways: G.ways.length, nodes: G.graph.size, edges: [...G.graph.values()].reduce((t, e) => t + e.length, 0) },
  connectivity: { components: comps.length, largest: mainSize, nodes: G.graph.size, largestPct: pct(mainSize, G.graph.size), sizes: comps.slice(0, 10) },
  places: { total: places.length, outsideLargest: outOfMain.length,
    examples: outOfMain.slice(0, 4).map(p => ({ place: label(p), type: p.type, near: p.near || '', nodes: sizeOf.get(compOf.get(p.a)) })) },
  pairsWithNoRouteAtAll: noRoute.anyPersona.length,
  results,
  preRegistered: {
    claim: 'blind walker: no stairs on at least 85% of routable pairs, median added time at most 3 minutes',
    dropRule: 'fewer than 60% avoid stairs, or median added time above 8 minutes',
    blindStairsAvoidedPct: blind.stairsAvoidedPct, blindMedianAddedMin: blind.medianAddedMin, verdict
  }
};

fs.writeFileSync(path.join(ROOT, 'evidence', 'results.json'), JSON.stringify(out, null, 2) + '\n');
// the file the page reads: generated, never hand-edited, so the page and the run cannot disagree
fs.writeFileSync(path.join(ROOT, 'data', 'evidence.js'),
  '/* Generated by evidence/measure.js from data/' + AREA + '.js. Do not edit by hand: re-run `node evidence/measure.js`.\n' +
  '   The evidence section of the About page reads this file, so every number it shows is a number the script measured. */\n' +
  '(window.WW_EVIDENCE = ' + JSON.stringify(out) + ');\n');

const row = r => `| ${r.persona} | ${r.routable} | ${r.noRoute} | ${r.stairsAvoidedPct}% | ${r.unlitAvoidedPct}% | ${r.medianAddedMin} | ${r.p90AddedMin} | ${r.medianEquivalentMin} |`;
const md = ['| persona | routable pairs | no route | avoids stairs | avoids unlit | median added min | p90 added min | median equivalent min |', '|---|---|---|---|---|---|---|---|']
  .concat(results.map(row)).join('\n');
fs.writeFileSync(path.join(ROOT, 'evidence', 'results.md'), md + '\n');
console.log(md);
console.log('\npre-registered:', JSON.stringify(out.preRegistered));
console.log('connectivity:', JSON.stringify(out.connectivity), 'places outside largest:', out.places.outsideLargest, 'pairs with no route at all:', out.pairsWithNoRouteAtAll);
