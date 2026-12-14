// Network look-ups for Tim's Travels, all free and keyless:
//   Routing:  OSRM (FOSSGIS server routing.openstreetmap.de, then the OSRM project demo server)
//   Places:   Overpass API (OpenStreetMap data), with fallback servers
// Only positions are sent, never anything about the user.
(function (root) {
  'use strict';

  const ROUTERS = [
    'https://routing.openstreetmap.de/routed-car/route/v1/driving/',
    'https://router.project-osrm.org/route/v1/driving/',
  ];
  const OVERPASS = [
    'https://overpass-api.de/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];

  function withTimeout(ms, outer) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms);
    if (outer) {
      if (outer.aborted) ctl.abort();
      else outer.addEventListener('abort', () => ctl.abort(), { once: true });
    }
    return { signal: ctl.signal, done: () => clearTimeout(timer) };
  }

  // ---------------------------------------------------------------- driving route
  // Returns {pts: [{lat, lon}], meters, seconds}.
  // Driving route from `from` to `to`, through the stops in `via` (in that order).
  async function route(from, to, signal, via) {
    const path = [from, ...(via || []), to].map((p) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
    let lastErr = null;
    for (const base of ROUTERS) {
      const t = withTimeout(25000, signal);
      try {
        const resp = await fetch(`${base}${path}?overview=full&geometries=geojson&steps=false`, { signal: t.signal });
        const j = await resp.json().catch(() => null);
        if (j && j.code === 'NoRoute') throw Object.assign(new Error('No driving route was found between those places.'), { final: true });
        if (!resp.ok || !j || j.code !== 'Ok' || !j.routes || !j.routes.length) throw new Error(`routing HTTP ${resp.status}`);
        const r = j.routes[0];
        return { pts: r.geometry.coordinates.map(([lon, lat]) => ({ lat, lon })), meters: r.distance, seconds: r.duration };
      } catch (e) {
        if (signal && signal.aborted) throw e;
        if (e.final) throw e;
        lastErr = e;
      } finally { t.done(); }
    }
    throw new Error('The routing service could not be reached (' + (lastErr ? lastErr.message : '?') +
      '). Check the connection and try again.');
  }

  // ---------------------------------------------------------------- places (Overpass)
  // The server that answered last time is tried first (remembered between visits).
  let good = 0;
  try { good = Math.max(0, OVERPASS.indexOf(localStorage.getItem('tims.overpass'))); } catch (e) { /* first one */ }
  const sleep = (ms, signal) => new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    if (signal) signal.addEventListener('abort', () => { clearTimeout(t); reject(new Error('stopped')); }, { once: true });
  });

  // Runs one Overpass query; returns the elements. The public servers are often busy: each is
  // tried in turn, then again after a growing pause. note(text) reports retries to the user.
  async function overpass(ql, signal, note) {
    let lastMsg = '';
    const rounds = 3;
    for (let n = 0; n < OVERPASS.length * rounds; n++) {
      const i = (good + n) % OVERPASS.length;
      const round = Math.floor(n / OVERPASS.length);
      if (n && n % OVERPASS.length === 0) {
        if (note) note(`The places servers are busy; trying again (${round + 1} of ${rounds})…`);
        await sleep(5000 * round, signal);
      }
      const t = withTimeout(45000, signal);
      try {
        const resp = await fetch(OVERPASS[i], {
          method: 'POST', signal: t.signal,
          headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
          body: 'data=' + encodeURIComponent(ql),
        });
        if (!resp.ok) { lastMsg = resp.status === 429 || resp.status >= 502 ? 'busy' : `HTTP ${resp.status}`; continue; }
        const text = await resp.text();
        if (text[0] !== '{') { lastMsg = 'server error'; continue; }      // broken mirrors answer with an XML error page
        const j = JSON.parse(text);
        if (j.remark && /runtime error|timed out|out of memory/i.test(j.remark) && !(j.elements || []).length) {
          lastMsg = /timed out|memory/i.test(j.remark) ? 'search too big' : 'server error'; continue;
        }
        if (good !== i) { good = i; try { localStorage.setItem('tims.overpass', OVERPASS[i]); } catch (e) { /* fine */ } }
        return j.elements || [];
      } catch (e) {
        if (signal && signal.aborted) throw e;
        lastMsg = e.name === 'AbortError' ? 'no answer' : e.message;
      } finally { t.done(); }
    }
    throw new Error(`The places service is busy or unreachable (${lastMsg}). Try again in a few minutes` +
      (lastMsg === 'search too big' ? ', with a smaller distance or fewer topics.' : '.'));
  }

  const fmt = (v) => v.toFixed(5);

  // A box around the search area lets the servers skip the rest of the world quickly.
  function bboxOf(pts, meters) {
    let s = 90, n = -90, w = 180, e = -180;
    for (const p of pts) { s = Math.min(s, p.lat); n = Math.max(n, p.lat); w = Math.min(w, p.lon); e = Math.max(e, p.lon); }
    const dLat = meters / 111320 * 1.05;
    const dLon = dLat / Math.max(0.05, Math.cos(Math.max(Math.abs(s), Math.abs(n)) * Math.PI / 180));
    return [Math.max(-90, s - dLat), Math.max(-180, w - dLon), Math.min(90, n + dLat), Math.min(180, e + dLon)].map(fmt).join(',');
  }

  function query(statements, limit, bbox) {
    return `[out:json][timeout:40][bbox:${bbox}];\n(\n${statements.join('\n')}\n);\nout tags bb qt ${limit};`;
  }

  // Places of the chosen topics within `meters` of a point.
  // `list` (optional): topic objects to use instead of the saved ones (trying out a topic being edited).
  function near(ids, p, meters, signal, note, list) {
    const area = `(around:${Math.round(meters)},${fmt(p.lat)},${fmt(p.lon)})`;
    return overpass(query(Topics.statements(ids, area, list), 3000, bboxOf([p], meters)), signal, note);
  }

  // Places of the chosen topics within `meters` of a line (one piece of a route).
  function alongLine(ids, pts, meters, signal, note) {
    const area = `(around:${Math.round(meters)},${pts.map((p) => fmt(p.lat) + ',' + fmt(p.lon)).join(',')})`;
    return overpass(query(Topics.statements(ids, area), 3000, bboxOf(pts, meters)), signal, note);
  }

  root.Services = { route, near, alongLine, query, bboxOf };
})(self);
