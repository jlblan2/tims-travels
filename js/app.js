// Tim's Travels: find places of the chosen topics (historic sites, breweries, parks, ...) around a
// place or along the driving route of a trip.
'use strict';

const VERSION = '1.2';
const $ = (id) => document.getElementById(id);
const MI = Geo.MI;

// ---------------------------------------------------------------- settings
const DEFAULT_TOPICS = Topics.BUILTIN.filter((t) => t.on).map((t) => t.id);
function load(key, dflt) {
  try { const v = localStorage.getItem('tims.' + key); return v === null ? dflt : JSON.parse(v); } catch (e) { return dflt; }
}
function save(key, v) { try { localStorage.setItem('tims.' + key, JSON.stringify(v)); } catch (e) { /* private mode */ } }

const prefs = {
  mode: load('mode', 'near'),
  topics: load('topics', DEFAULT_TOPICS),   // checked against the topics database once it is read (start)
  radiusM: load('radiusM', 10 * MI),
  corridorM: load('corridorM', 5 * MI),
  units: load('units', 'mi'),
  layer: load('layer', 'Street'),
};
function savePrefs() { for (const k of Object.keys(prefs)) save(k, prefs[k]); }

const unitM = () => (prefs.units === 'mi' ? MI : 1000);
function fmtDist(m) {
  const v = m / unitM();
  const u = prefs.units;
  if (v < 0.1) return `<0.1 ${u}`;
  if (v < 10) return `${v.toFixed(1)} ${u}`;
  return `${Math.round(v).toLocaleString()} ${u}`;
}
function fmtTime(s) {
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  return h ? `${h} h ${m} min` : `${m} min`;
}

// ---------------------------------------------------------------- map
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
const esri = (name, opts) => L.tileLayer(`${ESRI}${name}/MapServer/tile/{z}/{y}/{x}`, Object.assign({ maxZoom: 19 }, opts));
const layers = {
  Street: esri('World_Street_Map', { attribution: 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, USGS, NGA, EPA, USDA, NPS' }),
  Topo: esri('World_Topo_Map', { attribution: 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, USGS, NGA, EPA, USDA, NPS' }),
  Satellite: L.layerGroup([
    esri('World_Imagery', { attribution: 'Tiles &copy; Esri &mdash; Esri, Maxar, Earthstar Geographics' }),
    esri('Reference/World_Boundaries_and_Places', {}),
  ]),
};
const view = load('view', { lat: 39, lon: -96, z: 4 });
const map = L.map('map', { zoomControl: true, worldCopyJump: true, preferCanvas: true }).setView([view.lat, view.lon], view.z);
(layers[prefs.layer] || layers.Street).addTo(map);
L.control.layers(layers, null, { position: 'topright' }).addTo(map);
L.control.scale({ imperial: true, metric: true, position: 'bottomright' }).addTo(map);
map.on('baselayerchange', (e) => { prefs.layer = e.name; savePrefs(); });
map.on('moveend', () => { const c = map.getCenter(); save('view', { lat: +c.lat.toFixed(5), lon: +c.lng.toFixed(5), z: map.getZoom() }); });

const searchLayer = L.layerGroup().addTo(map);   // centre pin, circle, route line
const placeLayer = L.layerGroup().addTo(map);    // the places found
const wrapLon = (lon) => ((((lon + 180) % 360) + 360) % 360) - 180;

// ---------------------------------------------------------------- small helpers
let toastTimer = 0;
function toast(text, ms) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, ms || 2500);
}
function status(text, isErr) {
  $('status').textContent = text || '';
  $('status').classList.toggle('err', !!isErr);
}
function progress(frac) {
  $('progress').hidden = frac === null;
  if (frac !== null) $('progressBar').style.width = `${Math.round(frac * 100)}%`;
}
function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const kid of kids) if (kid !== null && kid !== undefined) e.append(kid);
  return e;
}
const llText = (p) => `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`;

// ---------------------------------------------------------------- where is "here"?
let lastFix = null;
function myLocation() {
  if (lastFix && Date.now() - lastFix.t < 60000) return Promise.resolve(lastFix.p);
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('This browser cannot give your location. Type a place instead.')); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lon: pos.coords.longitude, label: 'My location' };
        lastFix = { p, t: Date.now() };
        resolve(p);
      },
      (err) => reject(new Error(err.code === 1
        ? 'Location permission was refused. Allow it for this site, or type a place instead.'
        : 'Could not get your location. Type a place instead.')),
      { enableHighAccuracy: false, timeout: 20000, maximumAge: 60000 });
  });
}

// Text box -> {lat, lon, label}. Blank means "my location".
async function resolvePlace(text) {
  const t = (text || '').trim();
  if (!t || /^my location$/i.test(t)) return myLocation();
  if (Coords.looksLikeCoords(t)) {
    const p = Coords.parse(t);
    return { lat: p.lat, lon: p.lon, label: llText(p) };
  }
  const found = await Geocode.search(t);
  if (!found.length) throw new Error(`Could not find "${t}". Try adding the city and state.`);
  const f = found[0];
  // "Asheville" + "Asheville, NC 28801" -> just the second line; otherwise "name, town".
  const [a, b] = f.lines;
  const label = !a ? f.label : !b ? a : b.startsWith(a) ? b : `${a}, ${b}`;
  return { lat: f.lat, lon: f.lon, label };
}

// ---------------------------------------------------------------- the search
let ctl = null;          // AbortController of the search in progress
let busy = false;
let results = [];        // places found: {id, topic, name, tags, lat, lon, off, along}
let lastSearch = null;   // {mode, origin, route, ...} of the last finished/started search
const hidden = new Set(); // topic ids switched off with the chips

function setBusy(on) {
  busy = on;
  $('goBtn').textContent = on ? 'Stop' : 'Search';
  $('goBtn').classList.toggle('stop', on);
  if (!on) progress(null);
}

async function runSearch() {
  if (busy) { ctl.abort(); return; }
  await ready;
  if (!prefs.topics.length) { openSettings(); toast('Choose at least one topic first.', 3500); return; }
  ctl = new AbortController();
  const signal = ctl.signal;
  setBusy(true);
  results = [];
  searchLayer.clearLayers();
  placeLayer.clearLayers();
  renderList();
  openPanel(true);
  const ids = prefs.topics.slice();
  save('from', $('fromIn').value);
  save('to', $('toIn').value);
  try {
    if (prefs.mode === 'near') await searchNear(ids, signal);
    else await searchTrip(ids, signal);
  } catch (e) {
    if (signal.aborted) { status('Search stopped.' + (results.length ? ' Showing what was found so far.' : '')); }
    else { status(e.message, true); }
    if (!results.length) $('panelTitle').textContent = 'Nothing to show';
  } finally {
    setBusy(false);
    renderList();
  }
}

async function searchNear(ids, signal) {
  $('panelTitle').textContent = 'Finding the place…';
  status('');
  const p = await resolvePlace($('fromIn').value);
  if (signal.aborted) throw new Error('stopped');
  const radius = prefs.radiusM;
  lastSearch = { mode: 'near', origin: p, radius, ids };
  $('summary').textContent = `Around ${p.label}`;
  L.circle([p.lat, p.lon], { radius, color: '#f0a63a', weight: 2, fillOpacity: 0.05, interactive: false }).addTo(searchLayer);
  L.marker([p.lat, p.lon], { title: p.label }).addTo(searchLayer);
  map.fitBounds(L.latLng(p.lat, p.lon).toBounds(radius * 2.1), fitOpts());
  $('panelTitle').textContent = 'Searching…';
  status(`Looking within ${fmtDist(radius)} of ${p.label}…`);
  progress(0.3);
  const els = await Services.near(ids, p, radius, signal, (t) => status(t));
  addElements(els, ids, (it) => {
    it.off = it.box ? Geo.boxGap(p, it.box) : Geo.dist(p, it);
  });
  results.sort((a, b) => a.off - b.off);
  status(results.length ? '' : `Nothing of the chosen topics within ${fmtDist(radius)}. Try a bigger distance or more topics in ⚙ Settings.`);
  renderAll();
}

async function searchTrip(ids, signal) {
  $('panelTitle').textContent = 'Finding the places…';
  status('');
  if (!$('toIn').value.trim()) throw new Error('Type where the trip goes in the "To" box.');
  const from = await resolvePlace($('fromIn').value);
  const to = await resolvePlace($('toIn').value);
  if (signal.aborted) throw new Error('stopped');
  $('panelTitle').textContent = 'Planning the route…';
  const r = await Services.route(from, to, signal);
  const route = Geo.prepareRoute(r.pts);
  const corridor = prefs.corridorM;
  lastSearch = { mode: 'trip', origin: from, dest: to, route, corridor, meters: r.meters, seconds: r.seconds, ids };
  $('summary').textContent = `${fmtDist(r.meters)} · ${fmtTime(r.seconds)} · ${from.label} → ${to.label}`;
  const line = L.polyline(route.pts.map((p) => [p.lat, p.lon]), { color: '#2f8cff', weight: 5, opacity: 0.85, interactive: false }).addTo(searchLayer);
  L.marker([from.lat, from.lon], { title: 'From: ' + from.label }).addTo(searchLayer);
  L.marker([to.lat, to.lon], { title: 'To: ' + to.label }).addTo(searchLayer);
  map.fitBounds(line.getBounds(), fitOpts());

  // Ask for the places one piece of road at a time, so long trips fill in as they go.
  const thin = Geo.densify(Geo.simplify(route.pts, Math.max(100, Math.min(corridor * 0.2, 1500))), 40000);
  const pieces = Geo.chunks(thin, 60, 160000);
  for (let i = 0; i < pieces.length; i++) {
    if (signal.aborted) throw new Error('stopped');
    $('panelTitle').textContent = `Searching… (${results.length} so far)`;
    status(`Looking ${fmtDist(corridor)} either side of the route: part ${i + 1} of ${pieces.length}`);
    progress((i + 0.3) / pieces.length);
    const els = await Services.alongLine(ids, pieces[i], corridor, signal, (t) => status(`Part ${i + 1} of ${pieces.length}: ${t}`));
    addElements(els, ids, (it) => {
      const o = isBig(it) ? Geo.boxOnRoute(route, it.box) : Geo.onRoute(route, it);
      it.off = o.off;
      it.along = o.along;
    });
    results.sort((a, b) => a.along - b.along);
    renderAll();
  }
  status(results.length ? '' : `Nothing of the chosen topics within ${fmtDist(corridor)} of the route. Try a bigger distance or more topics in ⚙ Settings.`);
  renderAll();
}

// Overpass elements -> places (skips repeats from overlapping route pieces).
const seen = new Set();
function addElements(els, ids, measure) {
  if (!results.length) seen.clear();
  for (const e of els) {
    const id = e.type + e.id;
    if (seen.has(id) || !e.tags) continue;
    const topic = Topics.classify(e.tags, ids);
    if (!topic) continue;
    let lat, lon, box = null;
    if (e.type === 'node') { lat = e.lat; lon = e.lon; }
    else if (e.bounds) {
      box = { s: e.bounds.minlat, n: e.bounds.maxlat, w: e.bounds.minlon, e: e.bounds.maxlon };
      lat = (box.s + box.n) / 2; lon = (box.w + box.e) / 2;
    } else continue;
    seen.add(id);
    // A covered bridge's road carries the road's name; the bridge's own name is in bridge:name.
    const t = e.tags;
    const name = (topic.id === 'bridge' && t['bridge:name']) || t.name || t['name:en'] || t['bridge:name'] || `(${topic.name}, no name)`;
    const it = { id, topic, tags: t, name, lat, lon, box };
    measure(it);
    results.push(it);
  }
}

// ---------------------------------------------------------------- showing the places
const PAGE = 250;
let shown = PAGE;
let selected = null;
const markers = new Map();

function visible() { return results.filter((r) => !hidden.has(r.topic.id)); }

function renderAll() {
  shown = PAGE;
  renderMarkers();
  renderList();
}

function renderMarkers() {
  placeLayer.clearLayers();
  markers.clear();
  for (const it of visible()) {
    const m = L.circleMarker([it.lat, it.lon], {
      radius: 7, color: '#fff', weight: 1.5, fillColor: it.topic.color, fillOpacity: 0.95, bubblingMouseEvents: false,
    });
    m.bindTooltip(`${it.topic.icon} ${it.name}`, { direction: 'top', offset: [0, -6] });
    m.on('click', () => select(it, false));
    m.addTo(placeLayer);
    markers.set(it.id, m);
  }
}

// A park or other area more than 1.5 km across: distances are to its edge (its bounding box).
function isBig(it) {
  return !!it.box && Geo.dist({ lat: it.box.s, lon: it.box.w }, { lat: it.box.n, lon: it.box.e }) > 1500;
}

function distText(it) {
  if (lastSearch && lastSearch.mode === 'trip' && it.along !== undefined) {
    const at = `${prefs.units === 'mi' ? 'Mile' : 'Km'} ${Math.round(it.along / unitM()).toLocaleString()}`;
    if (it.off < 150) return `${at} · ${isBig(it) ? 'route passes it' : 'on route'}`;
    return `${at} · ${fmtDist(it.off)} off`;
  }
  if (it.off < 50) return isBig(it) ? 'nearby (large area)' : 'here';
  return fmtDist(it.off);
}

function placeLine(tags) {
  const town = tags['addr:city'] || tags['is_in:city'] || '';
  const st = tags['addr:state'] || '';
  return [town, st].filter(Boolean).join(', ');
}

function renderList() {
  const list = $('list');
  list.innerHTML = '';
  const chips = $('chips');
  chips.innerHTML = '';
  // One chip per topic found, with its count; tap to hide/show that topic.
  const counts = new Map();
  for (const r of results) counts.set(r.topic.id, (counts.get(r.topic.id) || 0) + 1);
  for (const t of Topics.TOPICS) {
    if (!counts.has(t.id)) continue;
    chips.append(el('button', {
      type: 'button', class: 'chip', 'aria-pressed': String(!hidden.has(t.id)), title: 'Show or hide ' + t.name,
      onclick: () => { if (hidden.has(t.id)) hidden.delete(t.id); else hidden.add(t.id); renderAll(); },
    }, el('i', { style: `background:${t.color}` }), `${t.icon} ${t.name} ${counts.get(t.id)}`));
  }
  const vis = visible();
  if (!busy || results.length) {
    if (lastSearch && results.length) {
      const where = lastSearch.mode === 'near'
        ? `within ${fmtDist(lastSearch.radius)}`
        : `along the ${fmtDist(lastSearch.meters)} route`;
      $('panelTitle').textContent = `${results.length.toLocaleString()} place${results.length === 1 ? '' : 's'} ${where}` +
        (busy ? '…' : '') + (vis.length < results.length ? ` (${vis.length} shown)` : '');
    }
  }
  for (const it of vis.slice(0, shown)) {
    const sub = [it.topic.name, placeLine(it.tags)].filter(Boolean).join(' · ');
    const was = visitedOn(it.id);
    const b = el('button', { type: 'button', class: 'item' + (selected === it ? ' sel' : ''), onclick: () => select(it, true) },
      el('span', { class: 'ic', text: it.topic.icon }),
      el('span', { class: 'tx' }, el('div', { class: 'nm', text: it.name }),
        el('div', { class: 'sub' }, sub, was ? el('span', { class: 'vis', text: ' · ✓ visited' }) : null)),
      el('span', { class: 'dist', text: distText(it) }));
    it.row = b;
    list.append(b);
  }
  if (vis.length > shown) {
    list.append(el('button', { type: 'button', class: 'small-btn more', text: `Show more (${vis.length - shown} left)`,
      onclick: () => { shown += PAGE; renderList(); } }));
  }
}

// Details of one place, in a popup on the map.
function popupFor(it) {
  const t = it.tags;
  const box = el('div', { class: 'pp' });
  box.append(el('h4', { text: it.name }), el('div', { class: 'tp', text: `${it.topic.icon} ${it.topic.name} · ${distText(it)}` }));
  const desc = t.description || t.inscription;
  if (desc) box.append(el('div', { class: 'desc', text: desc.length > 300 ? desc.slice(0, 300) + '…' : desc }));
  const street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
  const addr = [street, placeLine(t), t['addr:postcode']].filter(Boolean).join(', ');
  if (addr) box.append(el('div', { class: 'ln', text: '📫 ' + addr }));
  if (t.opening_hours) box.append(el('div', { class: 'ln', text: '🕘 ' + t.opening_hours }));
  const phone = t.phone || t['contact:phone'];
  if (phone) box.append(el('div', { class: 'ln' }, '📞 ', el('a', { href: 'tel:' + phone.replace(/[^\d+]/g, ''), text: phone })));
  if (t.operator && it.topic.area) box.append(el('div', { class: 'ln', text: 'Run by ' + t.operator }));
  const btns = el('div', { class: 'btns' });
  const ll = `${it.lat.toFixed(6)},${it.lon.toFixed(6)}`;
  btns.append(el('a', { href: `https://www.google.com/maps/dir/?api=1&destination=${ll}`, target: '_blank', rel: 'noopener', text: 'Directions' }));
  btns.append(el('a', { href: `https://maps.apple.com/?daddr=${ll}`, target: '_blank', rel: 'noopener', text: 'Apple Maps' }));
  const web = t.website || t['contact:website'] || t.url;
  if (web && /^https?:\/\//i.test(web)) btns.append(el('a', { href: web, target: '_blank', rel: 'noopener', text: 'Website' }));
  if (t.wikipedia && t.wikipedia.includes(':')) {
    const [lang, ...title] = t.wikipedia.split(':');
    btns.append(el('a', { href: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.join(':').replace(/ /g, '_'))}`,
      target: '_blank', rel: 'noopener', text: 'Wikipedia' }));
  }
  btns.append(el('button', { type: 'button', text: 'Trip to here', onclick: () => tripTo(it, it.name) }));
  const was = visitedOn(it.id);
  btns.append(el('button', { type: 'button', class: was ? 'visited' : '', text: was ? `✓ Visited ${shortDate(was)}` : '📒 I visited',
    title: 'Add this place to your places visited', onclick: () => { map.closePopup(); logVisit(it); } }));
  box.append(btns);
  return box;
}

function select(it, fromList) {
  if (selected && selected.row) selected.row.classList.remove('sel');
  selected = it;
  if (it.row) {
    it.row.classList.add('sel');
    if (!fromList) it.row.scrollIntoView({ block: 'nearest' });
  }
  if (fromList && window.innerWidth < 800) openPanel(false);   // phones: get the list out of the way
  const z = Math.max(map.getZoom(), it.box ? 11 : 14);
  map.setView([it.lat, it.lon], z, { animate: false });
  if (window.innerWidth >= 800 && !$('panel').classList.contains('collapsed')) map.panBy([-200, 0], { animate: false });
  L.popup({ maxWidth: 300, autoPanPaddingTopLeft: panelPad() }).setLatLng([it.lat, it.lon]).setContent(popupFor(it)).openOn(map);
}

function panelPad() {
  return window.innerWidth >= 800 && !$('panel').classList.contains('collapsed') ? [410, 20] : [20, 20];
}

// fitBounds options that keep the results panel from covering what is shown: it sits on the left
// on wide screens and fills up to 55 % of the map from the bottom on phones.
function fitOpts() {
  const open = !$('panel').classList.contains('collapsed');
  if (window.innerWidth >= 800) return { paddingTopLeft: open ? [410, 20] : [20, 20], paddingBottomRight: [20, 20], animate: false };
  const h = open ? Math.round($('map').offsetHeight * 0.55) : 50;
  return { paddingTopLeft: [15, 15], paddingBottomRight: [15, h + 10], animate: false };
}

// ---------------------------------------------------------------- panel, mode, form
function openPanel(open) {
  $('panel').classList.toggle('collapsed', !open);
  $('panelHead').setAttribute('aria-expanded', String(open));
}
$('panelHead').addEventListener('click', () => openPanel($('panel').classList.contains('collapsed')));

function renderMode() {
  const trip = prefs.mode === 'trip';
  $('modeSeg').querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === prefs.mode)));
  $('toRow').hidden = !trip;
  $('fromLbl').textContent = trip ? 'From' : 'Place';
  $('fromIn').placeholder = 'My location';
  $('fromIn').setAttribute('enterkeyhint', trip ? 'next' : 'search');
  $('summary').textContent = trip
    ? `Within ${fmtDist(prefs.corridorM)} of the route`
    : `Within ${fmtDist(prefs.radiusM)}`;
}
$('modeSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.dataset.v === prefs.mode) return;
  prefs.mode = b.dataset.v;
  savePrefs();
  renderMode();
});

$('searchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  document.activeElement && document.activeElement.blur();
  if (busy) { ctl.abort(); return; }
  runSearch();
});
// "Next" on the From box of a trip moves on to the To box instead of searching.
$('fromIn').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && prefs.mode === 'trip' && !$('toIn').value.trim()) { e.preventDefault(); $('toIn').focus(); }
});
$('gpsBtn').addEventListener('click', () => {
  $('fromIn').value = '';
  toast('Finding your location…');
  myLocation().then((p) => {
    toast('Using your location', 1500);
    if (prefs.mode === 'near') runSearch();
    else map.setView([p.lat, p.lon], Math.max(map.getZoom(), 10));
  }, (err) => toast(err.message, 5000));
});
$('swapBtn').addEventListener('click', () => {
  const a = $('fromIn').value, b = $('toIn').value;
  $('fromIn').value = b; $('toIn').value = a;
});

function tripTo(p, label) {
  prefs.mode = 'trip';
  savePrefs();
  renderMode();
  $('toIn').value = llText(p);
  map.closePopup();
  toast(`Trip to ${label}`, 2000);
  runSearch();
}

// Tap the map: search around that spot, or start/end a trip there.
map.on('click', (e) => {
  const p = { lat: e.latlng.lat, lon: wrapLon(e.latlng.lng) };
  const menu = el('div', { class: 'tapmenu' },
    el('div', { class: 'pos', text: llText(p) }),
    el('button', { type: 'button', text: '📍 Search around here', onclick: () => {
      prefs.mode = 'near'; savePrefs(); renderMode(); $('fromIn').value = llText(p); map.closePopup(); runSearch();
    } }),
    el('button', { type: 'button', text: '🚗 Trip from here', onclick: () => {
      prefs.mode = 'trip'; savePrefs(); renderMode(); $('fromIn').value = llText(p); map.closePopup();
      if ($('toIn').value.trim()) runSearch(); else { $('toIn').focus(); toast('Now enter where the trip goes', 2500); }
    } }),
    el('button', { type: 'button', text: '🏁 Trip to here', onclick: () => tripTo(p, 'this spot') }),
    el('button', { type: 'button', text: '📒 Log a visit here', onclick: () => { map.closePopup(); logVisit({ lat: p.lat, lon: p.lon }); } }));
  L.popup({ maxWidth: 240 }).setLatLng(e.latlng).setContent(menu).openOn(map);
});

// ---------------------------------------------------------------- settings sheet
let settingsAtOpen = '';
function searchKey() { return JSON.stringify([prefs.topics.slice().sort(), Math.round(prefs.radiusM), Math.round(prefs.corridorM), Topics.state.rev]); }

function renderTopics() {
  const box = $('topicList');
  box.innerHTML = '';
  const sorted = Topics.TOPICS.slice().sort((a, b) => a.name.localeCompare(b.name));
  for (const t of sorted) {
    const on = prefs.topics.includes(t.id);
    const cb = el('input', { type: 'checkbox' });
    cb.checked = on;
    cb.addEventListener('change', () => {
      prefs.topics = cb.checked ? prefs.topics.concat(t.id) : prefs.topics.filter((x) => x !== t.id);
      savePrefs();
      renderTopics();
    });
    box.append(el('label', { class: on ? 'on' : '' }, cb, el('span', { class: 'ic', text: t.icon }), el('span', { text: t.name })));
  }
}

function renderDistances() {
  const mi = prefs.units === 'mi';
  const r = $('radiusIn'), c = $('corridorIn');
  r.max = mi ? 100 : 160; r.step = 1; r.min = 1;
  c.max = mi ? 25 : 40; c.step = mi ? 0.5 : 1; c.min = mi ? 0.5 : 1;
  r.value = Math.round(prefs.radiusM / unitM());
  c.value = Math.round(prefs.corridorM / unitM() * 2) / 2;
  $('radiusOut').textContent = fmtDist(prefs.radiusM);
  $('corridorOut').textContent = fmtDist(prefs.corridorM);
  $('unitSeg').querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === prefs.units)));
}
$('radiusIn').addEventListener('input', () => { prefs.radiusM = +$('radiusIn').value * unitM(); $('radiusOut').textContent = fmtDist(prefs.radiusM); savePrefs(); });
$('corridorIn').addEventListener('input', () => { prefs.corridorM = +$('corridorIn').value * unitM(); $('corridorOut').textContent = fmtDist(prefs.corridorM); savePrefs(); });
$('unitSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  prefs.units = b.dataset.v;
  savePrefs();
  renderDistances();
});
$('allTopics').addEventListener('click', () => { prefs.topics = Topics.TOPICS.map((t) => t.id); savePrefs(); renderTopics(); });
$('noTopics').addEventListener('click', () => { prefs.topics = []; savePrefs(); renderTopics(); });

function openSettings() {
  settingsAtOpen = searchKey();
  renderTopics();
  renderDistances();
  $('settings').hidden = false;
}
function closeSettings() {
  $('settings').hidden = true;
  renderMode();
  renderList();
  // Topics or distance changed after a search: run it again with the new choices.
  if (lastSearch && !busy && searchKey() !== settingsAtOpen && prefs.topics.length) runSearch();
}
$('setBtn').addEventListener('click', openSettings);
$('setClose').addEventListener('click', closeSettings);
$('settings').addEventListener('click', (e) => { if (e.target === $('settings')) closeSettings(); });

// The other sheets (Edit topics, Places visited, ...). onClose[id] runs when one is closed; forms
// are not closed by a tap outside them, so typing is never lost by a stray tap.
const onClose = {};
function openSheet(id) { $(id).hidden = false; const b = $(id).querySelector('.sheetbox'); if (b) b.scrollTop = 0; }
function closeSheet(id) { if ($(id).hidden) return; $(id).hidden = true; if (onClose[id]) onClose[id](); }
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => closeSheet(b.dataset.close)));
for (const id of ['topicsSheet', 'visitsSheet', 'archiveSheet']) {
  $(id).addEventListener('click', (e) => { if (e.target === $(id)) closeSheet(id); });
}
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const open = [...document.querySelectorAll('.sheet')].filter((x) => !x.hidden).pop();   // the top one
  if (!open) return;
  if (open.id === 'settings') closeSettings(); else closeSheet(open.id);
});
$('disclaimerBtn').addEventListener('click', () => window.showDisclaimer());
$('version').textContent = `Version ${VERSION}`;

// ---------------------------------------------------------------- start
$('fromIn').value = load('from', '');
$('toIn').value = load('to', '');
renderMode();
function startTitle() {
  if (!prefs.topics.length) $('panelTitle').textContent = 'Choose topics in ⚙ Settings, then Search.';
  else $('panelTitle').textContent = 'Tap Search to find places' + (prefs.mode === 'trip' ? ' along your trip.' : ' near you.');
}
startTitle();

// Read the two databases (topics and visits); a search waits for this.
let ready = Promise.resolve();
window.addEventListener('DOMContentLoaded', () => {
  ready = (async () => {
    try {
      Topics.setAll(await DB.TopicDB.load());
    } catch (e) {
      console.warn(e);
      toast('Could not read your topics; using the built-in ones.', 4000);
    }
    const before = prefs.topics.length;
    prefs.topics = prefs.topics.filter((id) => Topics.BY_ID[id]);
    if (prefs.topics.length !== before) savePrefs();
    try { await loadVisits(); } catch (e) { console.warn(e); }
    startTitle();
  })();
});

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
