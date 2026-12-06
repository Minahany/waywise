/* Personas, edge costs and Dijkstra (binary heap) over the graph from graph.js. */
(function () {
  let G = null, graph = null, areaId = '';
  function use(g) { G = g; graph = g.graph; areaId = g.area.id; } // the graph of the selected area
  const SMOOTH = new Set(['asphalt', 'concrete', 'paved', 'concrete:plates', 'anti-slip', 'terrazzo']);
  const WALK_M_PER_S = 1.3;

  // Contributions saved on this device override the matching street's tags. Answers are applied oldest first so the
  // newest answer wins, a definite no clears an older yes, and "unsure" never manufactures knowledge.
  // The effective tags of a way are asked for on every status, every edge weight, every count and every chip.
  // They only change when the contribution list or the area changes, so the answer is cached per way and thrown
  // away when either does. This is the cache the spec asks for, keyed on the way object itself.
  let cacheCs = null, cacheArea = '';
  let tagCache = new WeakMap();
  function effectiveTags(way, contributions) {
    const cs = contributions || [];
    if (cs !== cacheCs || areaId !== cacheArea) { cacheCs = cs; cacheArea = areaId; tagCache = new WeakMap(); }
    const hit = tagCache.get(way);
    if (hit) return hit;
    const t = { ...way.tags };
    const mine = contributions.filter(c => c.street === way.name && (!c.area || c.area === areaId))
      .slice().sort((a, b) => ((a.at || a.id || 0) - (b.at || b.id || 0)));
    const set = (k, v) => { if (v === 'yes' || v === 'no') t[k] = v; };
    mine.forEach(c => {
      const a = c.answers || {};
      if (a.lit) set('l', a.lit);
      if (a.steps) set('steps', a.steps);
      if (a.sidewalk) set('w', a.sidewalk);
      if (a.obstacles) set('obstacles', a.obstacles);
      if (a.crowded) set('crowded', a.crowded);
    });
    tagCache.set(way, t);
    return t;
  }

  // One stairs predicate for the whole app: an OSM stairway stays a stairway even after a report says no stairs,
  // and a contributed "steps: yes" is a stairway too. Impassability, blind cost, statuses, counts and copy all use it.
  function hasSteps(way, t) { return way.type === 'X' || !!(t && t.steps === 'yes'); }

  // The facts a persona actually needs. A route is "unknown" for someone when a segment lacks one of these,
  // whatever else is tagged; the headline counts the same thing everywhere it is shown.
  const REQUIRED = { wheelchair: ['w', 'i', 's'], blind: ['s', 't'], night: ['l'], child: ['i', 's', 'l'] };
  function missingFields(t, persona) { return (REQUIRED[persona] || []).filter(k => !t[k]); }
  function isUnknown(t, persona) { return missingFields(t, persona).length > 0; }

  // Safety status of a way for a persona: safe / medium / danger / unknown. Missing data is never safe.
  function status(way, persona, cs) {
    const t = effectiveTags(way, cs);
    if (hasSteps(way, t)) return persona === 'night' ? 'medium' : 'danger';
    if (persona === 'night' && t.l === 'no') return 'danger';
    if (persona === 'wheelchair' && t.w === 'no') return 'danger';
    // a fact this persona needs that the data does not have is never safe, whichever persona is walking: the
    // old test only asked about surface (and for blind, only about a tactile "no"), so a smooth way with no
    // tactile data counted as safe for a blind walker
    if (persona === 'blind' && t.t === 'no') return 'medium';
    if (missingFields(t, persona).length) return 'unknown';
    // a known hazard is a warning even when the value is merely present
    if (t.i && !['0', 'yes', 'no'].includes(t.i)) return 'medium';
    if (t.s && !SMOOTH.has(t.s)) return 'medium';
    if (persona === 'child' && t.l === 'no') return 'medium';
    return 'safe';
  }

  // Every number the cost function uses lives here, so the About page can print the real weights and they cannot
  // drift away from the router. The cost of an edge is (length / walking speed) times the multipliers below.
  const WEIGHTS = {
    walkMps: WALK_M_PER_S,
    wheelchair: { w: { yes: .55, no: 8, unknown: 3 }, incline: { known: 1, updown: 2.5, unknown: 1.8 }, surface: { smooth: 1, other: 2, unknown: 1.8 } },
    blind: { steps: 6, surfaceUnknown: 2.4, tactile: { yes: .6, other: 1.2 } },
    night: { lit: .55, unlit: 5, unknown: 2.5 },
    child: { incline: { known: 1, updown: 2.3, unknown: 1.7 }, surface: { smooth: 1, other: 2, unknown: 1.6 }, lit: { yes: .85, no: 1.7, unknown: 1.25 } },
    all: { obstacles: 2, crowded: 1.5 }
  };

  // Cost in seconds. Steps are impassable for wheelchair and child; unknown tags cost extra, never less.
  function edgeWeight(e, persona, cs, fastest) {
    if (fastest) return e.length / WALK_M_PER_S;
    const t = effectiveTags(e.way, cs), isSteps = hasSteps(e.way, t);
    if ((persona === 'wheelchair' || persona === 'child') && isSteps) return Infinity;
    const W = WEIGHTS;
    let m = 1;
    if (persona === 'wheelchair') {
      m *= t.w === 'yes' ? W.wheelchair.w.yes : t.w === 'no' ? W.wheelchair.w.no : W.wheelchair.w.unknown;
      m *= !t.i ? W.wheelchair.incline.unknown : (t.i === 'up' || t.i === 'down') ? W.wheelchair.incline.updown : W.wheelchair.incline.known;
      m *= !t.s ? W.wheelchair.surface.unknown : SMOOTH.has(t.s) ? W.wheelchair.surface.smooth : W.wheelchair.surface.other;
    }
    if (persona === 'blind') { m *= e.way.type === 'X' ? W.blind.steps : 1; m *= !t.s ? W.blind.surfaceUnknown : 1; m *= t.t === 'yes' ? W.blind.tactile.yes : W.blind.tactile.other; }
    if (persona === 'night') { m *= t.l === 'yes' ? W.night.lit : t.l === 'no' ? W.night.unlit : W.night.unknown; }
    if (persona === 'child') {
      m *= !t.i ? W.child.incline.unknown : (t.i === 'up' || t.i === 'down') ? W.child.incline.updown : W.child.incline.known;
      m *= !t.s ? W.child.surface.unknown : SMOOTH.has(t.s) ? W.child.surface.smooth : W.child.surface.other;
      m *= t.l === 'yes' ? W.child.lit.yes : t.l === 'no' ? W.child.lit.no : W.child.lit.unknown;
    }
    if (t.obstacles === 'yes') m *= W.all.obstacles; if (t.crowded === 'yes') m *= W.all.crowded;
    return e.length / WALK_M_PER_S * m;
  }

  class Heap { // minimal binary min-heap of [priority, value]
    constructor() { this.a = []; }
    get size() { return this.a.length; }
    push(p, v) { const a = this.a; a.push([p, v]); let i = a.length - 1; while (i > 0) { const j = (i - 1) >> 1; if (a[j][0] <= a[i][0]) break; [a[i], a[j]] = [a[j], a[i]]; i = j; } }
    pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; i = m; } } return top; }
  }

  function dijkstra(start, end, persona, cs, fastest) {
    if (!graph.has(start) || !graph.has(end)) return null;
    const dist = new Map([[start, 0]]), prev = new Map(), heap = new Heap(), done = new Set();
    heap.push(0, start);
    while (heap.size) {
      const [d, u] = heap.pop(); if (done.has(u)) continue; done.add(u); if (u === end) break;
      for (const edge of graph.get(u) || []) {
        const alt = d + edgeWeight(edge, persona, cs, fastest);
        if (alt < (dist.has(edge.to) ? dist.get(edge.to) : Infinity)) { dist.set(edge.to, alt); prev.set(edge.to, { node: u, edge }); heap.push(alt, edge.to); }
      }
    }
    if (!dist.has(end)) return null;
    const edges = []; let u = end;
    while (u !== start) { const p = prev.get(u); if (!p) return null; edges.unshift(p.edge); u = p.node; }
    return { edges, length: edges.reduce((s, e) => s + e.length, 0), cost: dist.get(end) };
  }

  // A place value (street name, junction or unnamed way) resolves to a graph node; end picks the far end of a street.
  function streetNode(value, end) { return G.placeNode(value, end); }

  window.WW_ROUTE = { use, SMOOTH, WEIGHTS, REQUIRED, effectiveTags, hasSteps, missingFields, isUnknown, status, edgeWeight, dijkstra, streetNode };
})();
