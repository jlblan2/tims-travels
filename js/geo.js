// Geometry on the earth for Tim's Travels: distances, route thinning, distance from a route.
// Points are {lat, lon}. Distances are metres.
(function (root) {
  'use strict';

  const R = 6371008.8;
  const rad = (d) => d * Math.PI / 180;
  const MI = 1609.344;

  function dist(a, b) {
    const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  // Flat x/y metres around a reference latitude: fine over the few km of one route segment.
  function xy(p, ref) {
    return { x: rad(p.lon - ref.lon) * R * Math.cos(rad(ref.lat)), y: rad(p.lat - ref.lat) * R };
  }

  // Distance from p to segment a-b and how far along a-b (0..1) the nearest point is.
  function toSegment(p, a, b) {
    const P = xy(p, a), B = xy(b, a);
    const len2 = B.x * B.x + B.y * B.y;
    let t = len2 ? (P.x * B.x + P.y * B.y) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const dx = P.x - t * B.x, dy = P.y - t * B.y;
    return { d: Math.sqrt(dx * dx + dy * dy), t };
  }

  // Douglas-Peucker: drop route points that are within tol metres of the line through the rest.
  function simplify(pts, tol) {
    if (pts.length < 3) return pts.slice();
    const keep = new Uint8Array(pts.length);
    keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [i, j] = stack.pop();
      let worst = -1, at = -1;
      for (let k = i + 1; k < j; k++) {
        const d = toSegment(pts[k], pts[i], pts[j]).d;
        if (d > worst) { worst = d; at = k; }
      }
      if (worst > tol) { keep[at] = 1; stack.push([i, at], [at, j]); }
    }
    return pts.filter((_, k) => keep[k]);
  }

  // A route ready for "how far off the route / how far along it" questions.
  function prepareRoute(pts) {
    const p = simplify(pts, 30);
    const cum = [0];
    for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + dist(p[i - 1], p[i]));
    // Coarse boxes of ~50 segments each, so far-away parts of a long route are skipped quickly.
    const boxes = [];
    for (let i = 0; i < p.length - 1; i += 50) {
      const j = Math.min(p.length - 1, i + 50);
      let s = 90, n = -90, w = 180, e = -180;
      for (let k = i; k <= j; k++) { s = Math.min(s, p[k].lat); n = Math.max(n, p[k].lat); w = Math.min(w, p[k].lon); e = Math.max(e, p[k].lon); }
      boxes.push({ i, j, s, n, w, e });
    }
    return { pts: p, cum, total: cum[cum.length - 1], boxes };
  }

  // Lower bound on the distance from p to a lat/lon box (metres; 0 inside).
  function boxGap(p, b) {
    const c = { lat: Math.max(b.s, Math.min(b.n, p.lat)), lon: Math.max(b.w, Math.min(b.e, p.lon)) };
    return dist(p, c);
  }

  // Nearest approach of point p to the route: {off: metres off the route, along: metres from the start}.
  function onRoute(route, p) {
    let best = { off: Infinity, along: 0 };
    const order = route.boxes.map((b) => ({ b, g: boxGap(p, b) })).sort((x, y) => x.g - y.g);
    for (const { b, g } of order) {
      if (g > best.off) break;
      for (let k = b.i; k < b.j; k++) {
        const s = toSegment(p, route.pts[k], route.pts[k + 1]);
        if (s.d < best.off) best = { off: s.d, along: route.cum[k] + s.t * (route.cum[k + 1] - route.cum[k]) };
      }
    }
    return best;
  }

  // For a place given as a box (a park), the nearest point of the box to the route.
  // Walks the route in ~1 km steps; close enough for "how far is the park from the road".
  function boxOnRoute(route, box) {
    let best = { off: Infinity, along: 0, at: null };
    const p = route.pts;
    for (let k = 0; k < p.length - 1; k++) {
      const len = route.cum[k + 1] - route.cum[k];
      const steps = Math.max(1, Math.ceil(len / 1000));
      for (let s = 0; s < steps; s++) {
        const f = s / steps;
        const q = { lat: p[k].lat + f * (p[k + 1].lat - p[k].lat), lon: p[k].lon + f * (p[k + 1].lon - p[k].lon) };
        const c = { lat: Math.max(box.s, Math.min(box.n, q.lat)), lon: Math.max(box.w, Math.min(box.e, q.lon)) };
        const d = dist(q, c);
        if (d < best.off) best = { off: d, along: route.cum[k] + f * len, at: c };
      }
    }
    return best;
  }

  // Split a thinned route into pieces of at most maxPts points and maxLen metres,
  // each piece starting where the last ended, for one Overpass query each.
  function chunks(pts, maxPts, maxLen) {
    const out = [];
    let cur = [pts[0]], len = 0;
    for (let i = 1; i < pts.length; i++) {
      const d = dist(pts[i - 1], pts[i]);
      if (cur.length >= maxPts || (len + d > maxLen && cur.length > 1)) {
        out.push(cur);
        cur = [pts[i - 1]];
        len = 0;
      }
      cur.push(pts[i]);
      len += d;
    }
    if (cur.length > 1 || !out.length) out.push(cur);
    return out;
  }

  // Long straight legs are split so a corridor never needs one huge segment: Overpass's
  // "around a line" measures along the straight chord, which is fine at these lengths.
  function densify(pts, maxSeg) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const n = Math.ceil(dist(a, b) / maxSeg);
      for (let k = 1; k < n; k++) out.push({ lat: a.lat + (b.lat - a.lat) * k / n, lon: a.lon + (b.lon - a.lon) * k / n });
      out.push(b);
    }
    return out;
  }

  // The point `along` metres from the start of a prepared route.
  function pointAt(route, along) {
    const c = route.cum, p = route.pts;
    const a = Math.max(0, Math.min(route.total, along));
    let lo = 0, hi = c.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= a) lo = m; else hi = m; }
    const len = c[hi] - c[lo], f = len ? (a - c[lo]) / len : 0;
    return { lat: p[lo].lat + f * (p[hi].lat - p[lo].lat), lon: p[lo].lon + f * (p[hi].lon - p[lo].lon) };
  }

  root.Geo = { MI, dist, toSegment, simplify, prepareRoute, onRoute, boxOnRoute, chunks, densify, boxGap, pointAt };
})(typeof self !== 'undefined' ? self : this);
