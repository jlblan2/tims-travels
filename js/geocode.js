// Address <-> coordinates, using free services that need no key.
// Main: OpenStreetMap Nominatim (at most one request a second, by its rules; never used for
// type-ahead). Backup: Photon (komoot), also OpenStreetMap data.
// The browser sends the page address as Referer, which identifies the app to the services.
// Nothing personal is ever sent: only the search text or the point.
(function (root) {
  'use strict';

  const NOMINATIM = 'https://nominatim.openstreetmap.org';
  const PHOTON = 'https://photon.komoot.io';
  const GAP_MS = 1100;          // Nominatim: one request a second at most
  const TIMEOUT_MS = 12000;

  let nextSlot = 0;             // earliest time the next Nominatim request may go
  const memo = new Map();       // answers already fetched this session

  function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

  async function getJSON(url) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const resp = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      return await resp.json();
    } finally { clearTimeout(timer); }
  }

  // Nominatim requests wait their turn so two are never less than a second apart.
  async function nominatim(path) {
    const now = Date.now();
    const at = Math.max(now, nextSlot);
    nextSlot = at + GAP_MS;
    if (at > now) await wait(at - now);
    return getJSON(NOMINATIM + path);
  }

  // ---------------------------------------------------------------- tidy addresses
  function town(a) {
    return a.city || a.town || a.village || a.hamlet || a.municipality || a.suburb || a.county || '';
  }

  // Nominatim "address" object -> lines of a postal-style address.
  function linesFromNominatim(a, name) {
    if (!a) return [];
    const street = [a.house_number, a.road || a.pedestrian || a.footway || a.path].filter(Boolean).join(' ');
    const first = [];
    if (name && name !== a.road && name !== a.house_number && !/^\d+$/.test(name)) first.push(name);
    if (street) first.push(street);
    const st = a['ISO3166-2-lvl4'] && a.country_code === 'us' ? a['ISO3166-2-lvl4'].slice(3) : (a.state || a.region || '');
    const cityLine = [town(a), [st, a.postcode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    return [...first, cityLine, a.country].filter(Boolean);
  }

  function linesFromPhoton(p) {
    const street = [p.housenumber, p.street].filter(Boolean).join(' ');
    const first = [];
    if (p.name && p.name !== p.street) first.push(p.name);
    if (street) first.push(street);
    const cityLine = [p.city || p.town || p.village || p.district || p.county,
      [p.state, p.postcode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    return [...first, cityLine, p.country].filter(Boolean);
  }

  // ---------------------------------------------------------------- address -> places
  // Returns [{lat, lon, lines: [..], label, source}], best first; [] when nothing matched.
  async function search(text) {
    const q = String(text).trim();
    const key = 's:' + q.toLowerCase();
    if (memo.has(key)) return memo.get(key);
    let out = null;
    try {
      const rows = await nominatim(`/search?format=jsonv2&addressdetails=1&limit=6&q=${encodeURIComponent(q)}`);
      out = rows.map((r) => {
        const lines = linesFromNominatim(r.address, r.name);
        return { lat: +r.lat, lon: +r.lon, lines: lines.length ? lines : [r.display_name], label: r.display_name, source: 'Nominatim' };
      });
    } catch (e) { out = null; }
    if (!out || !out.length) {
      try {
        const g = await getJSON(`${PHOTON}/api/?limit=6&q=${encodeURIComponent(q)}`);
        const alt = (g.features || []).map((f) => {
          const lines = linesFromPhoton(f.properties || {});
          return { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], lines, label: lines.join(', '), source: 'Photon' };
        });
        if (alt.length || !out) out = alt;
      } catch (e) {
        if (!out) throw new Error('The address services could not be reached. Check the connection and try again.');
      }
    }
    memo.set(key, out);
    return out;
  }

  // ---------------------------------------------------------------- point -> address
  // Returns {lines: [..], source} or null when there is no address there (open water, etc.).
  async function reverse(lat, lon) {
    const key = `r:${lat.toFixed(5)},${lon.toFixed(5)}`;
    if (memo.has(key)) return memo.get(key);
    let out;
    let failed = false;
    try {
      const r = await nominatim(`/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}`);
      if (r && r.address) {
        const lines = linesFromNominatim(r.address, r.name);
        out = { lines: lines.length ? lines : [r.display_name], source: 'Nominatim' };
      } else out = null;
    } catch (e) { failed = true; }
    if (failed) {
      try {
        const g = await getJSON(`${PHOTON}/reverse?lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}`);
        const f = (g.features || [])[0];
        out = f ? { lines: linesFromPhoton(f.properties || {}), source: 'Photon' } : null;
      } catch (e) {
        throw new Error('The address service could not be reached. Check the connection and try again.');
      }
    }
    memo.set(key, out);
    return out;
  }

  root.Geocode = { search, reverse, linesFromNominatim, linesFromPhoton };
})(self);
