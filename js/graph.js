/* Decode the OpenStreetMap extract and build the street graph. Everything the interface shows
   (coverage numbers, counts, routes) is computed from the selected area's data (window.WW_AREAS), so nothing can contradict it. */
(function () {
  const SNAP_M = 3; // join way endpoints that lie within 3 m of another way's vertex

  function decode([type, name, tags, flat], id) {
    let lat = flat[0], lon = flat[1];
    const points = [[lat / 1e5, lon / 1e5]];
    for (let i = 2; i < flat.length; i += 2) { lat += flat[i]; lon += flat[i + 1]; points.push([lat / 1e5, lon / 1e5]); }
    return { id, type, name, tags, points };
  }
  const key = p => p[0].toFixed(5) + ',' + p[1].toFixed(5);
  function distance(a, b) { // metres, flat-earth approximation is fine at 600 m
    const lat = (a[0] + b[0]) / 2 * Math.PI / 180;
    return Math.hypot((a[1] - b[1]) * 111320 * Math.cos(lat), (a[0] - b[0]) * 111320);
  }

  function build(area) {
  const ways = area.osm.map(decode);
  const names = [...new Set(ways.map(w => w.name).filter(Boolean))].sort();

  // 1. snap endpoints (grid lookup so it stays fast)
  // Canonical node merge (union-find). Each way endpoint is joined to its nearest vertex on a *different*
  // way within SNAP_M. The relation is made symmetric and transitive, and the representative is the smallest
  // key in the component, so the merge does not depend on input order. Endpoints of the same way are never
  // joined, so a short street cannot collapse to a point.
  const parent = new Map();
  const find = k => {
    let r = k; while (parent.has(r) && parent.get(r) !== r) r = parent.get(r);
    let c = k; while (parent.has(c) && parent.get(c) !== c) { const n = parent.get(c); parent.set(c, r); c = n; }
    return r;
  };
  // each component remembers which ways have an endpoint in it; two components are only joined when no way
  // would end up with both of its endpoints in the same node (that is what turns a short street into a point)
  const rootWays = new Map();
  const waysAt = k => { const r = find(k); let s = rootWays.get(r); if (!s) { s = new Set(); rootWays.set(r, s); } return s; };
  const union = (a, b) => {
    const ra = find(a), rb = find(b); if (ra === rb) return;
    const sa = rootWays.get(ra) || new Set(), sb = rootWays.get(rb) || new Set();
    for (const id of sa) if (sb.has(id)) return;
    const ka = ra < rb ? ra : rb, kb = ra < rb ? rb : ra, sk = ka === ra ? sa : sb, sl = ka === ra ? sb : sa;
    for (const id of sl) sk.add(id);
    parent.set(kb, ka); rootWays.set(ka, sk); rootWays.delete(kb);
  };
  const cell = 0.00004, grid = new Map();
  const cellOf = p => [Math.floor(p[0] / cell), Math.floor(p[1] / cell)];
  ways.forEach(w => w.points.forEach(p => { const k = cellOf(p).join(','); (grid.get(k) || grid.set(k, []).get(k)).push({ p, w }); }));
  // every vertex of a way is registered here, not only its two ends: two vertices of the same way can be pulled
  // together through other ways, and a segment must never be deleted because of snapping
  ways.forEach(w => w.points.forEach(p => waysAt(key(p)).add(w.id)));
  ways.forEach(w => [w.points[0], w.points[w.points.length - 1]].forEach(e => {
    const [ci, cj] = cellOf(e); let best = null, bd = SNAP_M + 1;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++)
      for (const q of grid.get((ci + di) + ',' + (cj + dj)) || []) {
        if (q.w === w) continue;
        if (key(q.p) === key(e)) continue;
        const d = distance(e, q.p); if (d <= SNAP_M && d < bd) { bd = d; best = q.p; }
      }
    if (best) union(key(e), key(best));
  }));
  const nodeKey = p => find(key(p));

  // 2. graph: node key -> edges
  const graph = new Map();
  const add = (k, e) => { (graph.get(k) || graph.set(k, []).get(k)).push(e); };
  ways.forEach(way => way.points.slice(0, -1).forEach((a, i) => {
    const b = way.points[i + 1], length = distance(a, b);
    const ka = nodeKey(a), kb = nodeKey(b);
    if (ka === kb) return; // a segment whose two ends merged has no length to walk: keep it out of the graph
    add(ka, { to: kb, way, a, b, length });
    add(kb, { to: ka, way, a: b, b: a, length });
  }));

  // 3. coverage counts, straight from the data
  const count = f => ways.filter(f).length;
  const counts = {
    total: ways.length,
    steps: count(w => w.type === 'X'),
    // a tag that says "no" is information, not a yes: these two counts only count ways that are actually usable
    wheelchair: count(w => w.tags.w === 'yes'),
    tactile: count(w => w.tags.t === 'yes'),
    incline: count(w => w.tags.i),
    lit: count(w => w.tags.l === 'yes'),
    litKnown: count(w => w.tags.l), // any lighting tag, lit or unlit: what the data actually knows
    surface: count(w => w.tags.s),
    named: count(w => w.name),
    rawTotal: area.rawTotal
  };
  // yes, no and missing are three different facts: a headline that counts only "yes" is a count of ways tagged
  // as usable, not of ways that carry the tag at all, and a "no" must never read as unmapped
  counts.wheelchairNo = count(w => w.tags.w === 'no');
  counts.wheelchairTagged = counts.wheelchair + counts.wheelchairNo;
  counts.tactileNo = count(w => w.tags.t === 'no');
  counts.tactileTagged = counts.tactile + counts.tactileNo;
  counts.litNo = count(w => w.tags.l === 'no');


  // 4. places the start/end lists can offer, all derived from the data (no invented names):
  //    named streets, junctions where two differently named streets meet, and unnamed ways described by their
  //    type and nearest named street.
  const wayLen = w => w.points.slice(1).reduce((t, p, i) => t + distance(w.points[i], p), 0);
  const named = ways.filter(w => w.name);
  function segDist(p, a, b) { // metres from point p to segment a-b
    const k = Math.cos(p[0] * Math.PI / 180) * 111320, kk = 111320;
    const ax = (a[1] - p[1]) * k, ay = (a[0] - p[0]) * kk, bx = (b[1] - p[1]) * k, by = (b[0] - p[0]) * kk;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy);
  }
  function nearestNamed(w) {
    const m = w.points[Math.floor(w.points.length / 2)]; let best = null, bd = 80;
    named.forEach(n => n.points.slice(1).forEach((q, i) => { const d = segDist(m, n.points[i], q); if (d < bd) { bd = d; best = n.name; } }));
    return best;
  }
  const places = [], placeByValue = new Map();
  const addPlace = pl => { places.push(pl); placeByValue.set(pl.value, pl); };
  names.forEach(n => { const w = ways.find(x => x.name === n); addPlace({ kind: 'street', value: n, a: nodeKey(w.points[0]), b: nodeKey(w.points[w.points.length - 1]) }); });
  const junctions = new Map();
  for (const [k, es] of graph) {
    const ns = [...new Set(es.map(e => e.way.name).filter(Boolean))].sort();
    for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) { const v = 'j:' + ns[i] + '|' + ns[j]; if (!junctions.has(v)) junctions.set(v, { kind: 'junction', value: v, n1: ns[i], n2: ns[j], a: k, b: k }); }
  }
  [...junctions.values()].sort((x, y) => x.value.localeCompare(y.value)).forEach(addPlace);
  const unnamedCount = {};
  ways.filter(w => !w.name).forEach(w => {
    const near = nearestNamed(w), key2 = w.type + '|' + near; unnamedCount[key2] = (unnamedCount[key2] || 0) + 1;
    addPlace({ kind: 'unnamed', value: 'u:' + w.id, type: w.type, near, nth: unnamedCount[key2], a: nodeKey(w.points[0]), b: nodeKey(w.points[w.points.length - 1]) });
  });
  // total per (type, nearest street), so labels only carry a number when there are several
  places.forEach(pl => { if (pl.kind === 'unnamed') pl.of = unnamedCount[pl.type + '|' + pl.near]; });
  ways.forEach(w => {
    [0, 1].forEach(i => {
      const pt = i ? w.points[w.points.length - 1] : w.points[0], k = nodeKey(pt);
      addPlace({ kind: 'way', value: 'w:' + w.id + ':' + i, id: w.id, end: i, name: w.name || '', type: w.type, near: w.name ? '' : nearestNamed(w), a: k, b: k });
    });
  });
  const placeNode = (value, end) => { const pl = placeByValue.get(value); return pl ? (end ? pl.b : pl.a) : ''; };

  // connected-component health check (used in the README, not shown in the interface)
  function components() {
    const seen = new Set(), sizes = [];
    for (const k of graph.keys()) {
      if (seen.has(k)) continue;
      let n = 0; const stack = [k]; seen.add(k);
      while (stack.length) { const u = stack.pop(); n++; for (const e of graph.get(u)) if (!seen.has(e.to)) { seen.add(e.to); stack.push(e.to); } }
      sizes.push(n);
    }
    return sizes.sort((a, b) => b - a);
  }

  return { area, places, placeByValue, placeNode, ways, names, graph, nodeKey, key, distance, counts, components, SNAP_M };
  }
  window.WW_GRAPH = { build, distance, SNAP_M };
})();
