// Places visited: the visits database's screens. Log a visit (from a place's details, a tap on
// the map, or by hand), list/search/edit/delete them, and archive them to a file for a Windows
// PC, Mac or Linux computer (CSV for spreadsheets, JSON as a backup that can be restored).
// Uses app.js's helpers ($, el, toast, prefs, map, myLocation, openSheet, closeSheet, renderList).
'use strict';

let visits = [];                 // newest first
const visitedByOsm = new Map();  // OpenStreetMap id ("node123") -> date of the latest visit

async function loadVisits() {
  visits = await DB.VisitDB.all();
  visitedByOsm.clear();
  for (const v of visits) {
    if (v.osm && (!visitedByOsm.has(v.osm) || visitedByOsm.get(v.osm) < v.date)) visitedByOsm.set(v.osm, v.date);
  }
}
function visitedOn(osmId) { return visitedByOsm.get(osmId) || null; }

// ---------------------------------------------------------------- dates
const pad2 = (n) => String(n).padStart(2, '0');
const localDate = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const localTime = (d) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
function shortDate(ymd) {
  const [y, m, d] = (ymd || '').split('-').map(Number);
  if (!y) return ymd || '';
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
}
function shortTime(hm) {
  const [h, m] = (hm || '').split(':').map(Number);
  if (isNaN(h)) return '';
  return new Date(Date.UTC(2000, 0, 1, h, m)).toLocaleTimeString(undefined, { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' });
}

// ---------------------------------------------------------------- the list
function renderVisits() {
  const q = $('vSearch').value.trim().toLowerCase();
  const shown = q ? visits.filter((v) => [v.name, v.topicName, v.comments, v.address].join(' ').toLowerCase().includes(q)) : visits;
  $('vCount').textContent = !visits.length
    ? 'No visits yet. Tap a place on the map or in the list, then “📒 I visited”, or use “+ Add a visit”.'
    : q ? `${shown.length} of ${visits.length} visits` : `${visits.length} visit${visits.length === 1 ? '' : 's'}`;
  const list = $('vList');
  list.innerHTML = '';
  for (const v of shown) {
    const when = [shortDate(v.date), shortTime(v.time), v.topicName].filter(Boolean).join(' · ');
    list.append(el('button', { type: 'button', class: 'item vitem', onclick: () => openVisitForm(v) },
      el('span', { class: 'ic', text: v.icon || '📍' }),
      el('span', { class: 'tx' }, el('div', { class: 'nm', text: v.name }), el('div', { class: 'sub', text: when }),
        v.comments ? el('div', { class: 'cm', text: v.comments }) : null)));
  }
}
$('visitsBtn').addEventListener('click', async () => {
  try { await loadVisits(); } catch (e) { toast('Could not read your visits: ' + e.message, 4000); }
  $('vSearch').value = '';
  renderVisits();
  openSheet('visitsSheet');
});
$('vSearch').addEventListener('input', renderVisits);
$('vAdd').addEventListener('click', () => logVisit(null));

// ---------------------------------------------------------------- the form
let form = null;   // the visit being edited (a copy)

// Start a new visit: from a place found (it), a spot on the map ({lat, lon}), or nothing.
function logVisit(it) {
  const now = new Date();
  const v = { name: '', topicId: '', topicName: '', icon: '📍', date: localDate(now), time: localTime(now), comments: '' };
  if (it) {
    v.lat = it.lat; v.lon = it.lon;
    if (it.topic) {
      v.name = it.name.startsWith('(') ? '' : it.name;
      v.topicId = it.topic.id; v.topicName = it.topic.name; v.icon = it.topic.icon;
      v.osm = it.id;
      const t = it.tags || {};
      const street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
      v.address = [street, t['addr:city'], t['addr:state']].filter(Boolean).join(', ');
    }
  }
  openVisitForm(v, true);
  if (it && !v.address) fillAddress(v);
}

function openVisitForm(v, isNew) {
  form = Object.assign({}, v);
  $('vfTitle').textContent = isNew ? 'Log a visit' : 'Visit';
  $('vfName').value = form.name || '';
  $('vfDate').value = form.date || '';
  $('vfTime').value = form.time || '';
  $('vfComments').value = form.comments || '';
  // Type of place: the current topics, the visit's own type if that topic is gone, and Other.
  const sel = $('vfType');
  sel.innerHTML = '';
  sel.append(el('option', { value: '', text: 'Other / not listed' }));
  for (const t of Topics.TOPICS) sel.append(el('option', { value: t.id, text: `${t.icon} ${t.name}` }));
  if (form.topicName && !Topics.BY_ID[form.topicId]) {
    sel.append(el('option', { value: 'keep', text: `${form.icon || ''} ${form.topicName}`.trim() }));
    sel.value = 'keep';
  } else sel.value = form.topicId || '';
  $('vfDelete').hidden = !!isNew;
  $('vfErr').textContent = '';
  showWhere();
  openSheet('visitForm');
  if (isNew && !form.name) setTimeout(() => $('vfName').focus(), 50);
}

function showWhere() {
  const has = typeof form.lat === 'number';
  $('vfWhere').textContent = has
    ? [form.address, `${form.lat.toFixed(5)}, ${form.lon.toFixed(5)}`].filter(Boolean).join(' · ')
    : 'No position saved for this visit.';
  $('vfMap').hidden = !has;
}

async function fillAddress(v) {
  try {
    const r = await Geocode.reverse(v.lat, v.lon);
    if (!r || form !== null && (form.lat !== v.lat || form.lon !== v.lon)) return;
    form.address = r.lines.join(', ');
    if (!$('vfName').value.trim() && r.lines[0]) $('vfName').value = r.lines[0];
    showWhere();
  } catch (e) { /* no address: fine */ }
}

$('vfHere').addEventListener('click', () => {
  $('vfWhere').textContent = 'Finding your location…';
  myLocation().then((p) => {
    form.lat = p.lat; form.lon = p.lon; form.address = '';
    showWhere();
    fillAddress({ lat: p.lat, lon: p.lon });
  }, (e) => { $('vfWhere').textContent = e.message; });
});

$('vfMap').addEventListener('click', () => {
  const v = form;
  closeSheet('visitForm');
  closeSheet('visitsSheet');
  openPanel(false);
  map.setView([v.lat, v.lon], Math.max(map.getZoom(), 15), { animate: false });
  L.popup({ maxWidth: 260 }).setLatLng([v.lat, v.lon])
    .setContent(el('div', { class: 'pp' }, el('h4', { text: v.name || 'Visit' }),
      el('div', { class: 'tp', text: [shortDate(v.date), v.topicName].filter(Boolean).join(' · ') })))
    .openOn(map);
});

$('vfSave').addEventListener('click', async () => {
  const name = $('vfName').value.trim();
  if (!name) { $('vfErr').textContent = 'Give the place a name.'; return; }
  if (!$('vfDate').value) { $('vfErr').textContent = 'Give the date of the visit.'; return; }
  const sel = $('vfType').value;
  if (sel !== 'keep') {
    const t = Topics.BY_ID[sel];
    form.topicId = t ? t.id : '';
    form.topicName = t ? t.name : '';
    form.icon = t ? t.icon : '📍';
  }
  Object.assign(form, { name, date: $('vfDate').value, time: $('vfTime').value, comments: $('vfComments').value.trim() });
  try {
    await DB.VisitDB.save(form);
    DB.persist();
    await loadVisits();
  } catch (e) { $('vfErr').textContent = 'Could not save: ' + e.message; return; }
  closeSheet('visitForm');
  if (!$('visitsSheet').hidden) renderVisits();
  renderList();
  toast(DB.state.persistent ? `Saved: ${name}` : `Saved for now, but this browser will not keep it (private mode?)`, 2500);
});

$('vfDelete').addEventListener('click', async () => {
  if (!form.id || !confirm(`Delete your visit to “${form.name}” on ${shortDate(form.date)}? This cannot be undone.`)) return;
  try { await DB.VisitDB.remove(form.id); await loadVisits(); } catch (e) { $('vfErr').textContent = 'Could not delete: ' + e.message; return; }
  closeSheet('visitForm');
  renderVisits();
  renderList();
  toast('Visit deleted', 2000);
});

// ---------------------------------------------------------------- archive
const ar = { range: 'all', fmt: 'csv' };
function setSeg(id, v) { $(id).querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === v))); }
function chosenVisits() {
  if (ar.range === 'all') return visits;
  const from = $('arFrom').value || '0000-00-00', to = $('arTo').value || '9999-99-99';
  return visits.filter((v) => v.date >= from && v.date <= to);
}
function renderArchive() {
  setSeg('arRange', ar.range);
  setSeg('arFmt', ar.fmt);
  $('arDates').hidden = ar.range !== 'dates';
  $('arFmtNote').textContent = ar.fmt === 'csv'
    ? 'Opens in Excel, Numbers, LibreOffice or Google Sheets: date, time, place, type, comments, address, position and a map link.'
    : 'Everything, including your topics, in a file Tim’s Travels can restore later (on this or another device).';
  const n = chosenVisits().length;
  $('arCount').textContent = `${n} visit${n === 1 ? '' : 's'} will be saved.`;
  $('arSave').disabled = !n;
}
$('vArchive').addEventListener('click', () => {
  $('arMsg').textContent = '';
  $('arRestMsg').textContent = '';
  $('arRemove').checked = false;
  if (!$('arFrom').value && visits.length) $('arFrom').value = visits[visits.length - 1].date;
  if (!$('arTo').value) $('arTo').value = localDate(new Date());
  renderArchive();
  openSheet('archiveSheet');
});
$('arRange').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { ar.range = b.dataset.v; renderArchive(); } });
$('arFmt').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { ar.fmt = b.dataset.v; renderArchive(); } });
$('arFrom').addEventListener('change', renderArchive);
$('arTo').addEventListener('change', renderArchive);
onClose.archiveSheet = () => { if (!$('visitsSheet').hidden) renderVisits(); };

// A cell for a CSV file. Text that a spreadsheet would run as a formula gets a leading '.
function csvCell(v, text) {
  let s = v === undefined || v === null ? '' : String(v);
  if (text && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function makeCsv(list) {
  const head = ['Date', 'Time', 'Place', 'Type of place', 'Comments', 'Address', 'Latitude', 'Longitude', 'Map link'];
  const lines = [head.join(',')];
  for (const v of list.slice().reverse()) {   // oldest first, like a diary
    const has = typeof v.lat === 'number';
    lines.push([
      csvCell(v.date), csvCell(v.time), csvCell(v.name, true), csvCell(v.topicName, true), csvCell(v.comments, true),
      csvCell(v.address, true), has ? v.lat.toFixed(6) : '', has ? v.lon.toFixed(6) : '',
      has ? `https://www.google.com/maps/search/?api=1&query=${v.lat.toFixed(6)},${v.lon.toFixed(6)}` : '',
    ].join(','));
  }
  return '\ufeff' + lines.join('\r\n') + '\r\n';   // the BOM makes Excel read it as UTF-8
}
function makeBackup(list) {
  return JSON.stringify({
    app: 'Tim\'s Travels', kind: 'backup', format: 1, appVersion: VERSION, exported: new Date().toISOString(),
    visits: list, topics: Topics.TOPICS, ticked: prefs.topics,
  }, null, 1);
}

// Save a file where the person can keep it. Returns true when it was saved (or handed over), false
// when they cancelled.
async function saveFile(text, filename, mime, ext) {
  const blob = new Blob([text], { type: mime });
  // Chrome and Edge on a computer: a Save dialog, so any folder can be chosen.
  if (window.showSaveFilePicker && !matchMedia('(pointer: coarse)').matches) {
    try {
      const h = await window.showSaveFilePicker({ suggestedName: filename, types: [{ description: ext === 'csv' ? 'Spreadsheet (CSV)' : 'Tim’s Travels backup', accept: { [mime]: ['.' + ext] } }] });
      const w = await h.createWritable();
      await w.write(blob);
      await w.close();
      return true;
    } catch (e) {
      if (e.name === 'AbortError') return false;
      // otherwise fall through to a download
    }
  }
  // Phones and tablets: the share sheet (Save to Files, Drive, Mail, AirDrop, Quick Share, ...).
  const file = typeof File === 'function' ? new File([blob], filename, { type: mime }) : null;
  if (file && matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return true;
    } catch (e) {
      if (e.name === 'AbortError') return false;
    }
  }
  // Everything else: an ordinary download (to the Downloads folder).
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}

$('arSave').addEventListener('click', async () => {
  const list = chosenVisits();
  if (!list.length) return;
  const stamp = localDate(new Date());
  const csv = ar.fmt === 'csv';
  const name = `tims-travels-visits-${stamp}.${csv ? 'csv' : 'json'}`;
  $('arMsg').textContent = '';
  let ok;
  try {
    ok = await saveFile(csv ? makeCsv(list) : makeBackup(list), name, csv ? 'text/csv' : 'application/json', csv ? 'csv' : 'json');
  } catch (e) { $('arMsg').textContent = 'Could not save the file: ' + e.message; return; }
  if (!ok) { $('arMsg').textContent = 'Not saved.'; return; }
  $('arMsg').textContent = `Saved ${list.length} visit${list.length === 1 ? '' : 's'} as ${name}.`;
  if ($('arRemove').checked) {
    if (!confirm(`Remove these ${list.length} visits from this device now?\n\nOnly do this once you have checked that ${name} is safely saved: it will then be the only copy.`)) return;
    try {
      await DB.VisitDB.removeMany(list.map((v) => v.id));
      await loadVisits();
    } catch (e) { $('arMsg').textContent = 'Saved, but could not remove them: ' + e.message; return; }
    $('arMsg').textContent += ` Removed ${list.length} from this device.`;
    $('arRemove').checked = false;
    renderArchive();
    renderList();
  }
});

// ---------------------------------------------------------------- restore
const str = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '');
const num = (x) => (typeof x === 'number' && isFinite(x) ? x : undefined);
function cleanVisit(v) {
  if (!v || typeof v !== 'object' || typeof v.id !== 'string' || !str(v.name, 1)) return null;
  const out = {
    id: str(v.id, 40), name: str(v.name, 120), topicId: str(v.topicId, 40), topicName: str(v.topicName, 60),
    icon: str(v.icon, 8), date: /^\d{4}-\d\d-\d\d$/.test(v.date) ? v.date : '', time: /^\d\d:\d\d$/.test(v.time) ? v.time : '',
    comments: str(v.comments, 4000), address: str(v.address, 300), osm: str(v.osm, 40),
    created: num(v.created), updated: num(v.updated),
  };
  const lat = num(v.lat), lon = num(v.lon);
  if (lat !== undefined && lon !== undefined && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) { out.lat = lat; out.lon = lon; }
  return out.date ? out : null;
}
const OPS = new Set(['=', '~', '~i', '!~', 'has']);
function cleanTopic(t) {
  if (!t || typeof t !== 'object' || typeof t.id !== 'string' || !str(t.name, 1) || !Array.isArray(t.any) || !t.any.length) return null;
  const any = [];
  for (const tests of t.any) {
    if (!Array.isArray(tests) || !tests.length) return null;
    for (const x of tests) {
      if (!Array.isArray(x) || typeof x[0] !== 'string' || !OPS.has(x[1]) || (x[1] !== 'has' && typeof x[2] !== 'string')) return null;
    }
    any.push(tests.map((x) => (x[1] === 'has' ? [x[0], 'has'] : [x[0], x[1], x[2]])));
  }
  return {
    id: str(t.id, 40), name: str(t.name, 40), icon: str(t.icon, 8) || '📍',
    color: /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : '#e0a526',
    named: t.named !== false, area: !!t.area, builtin: !!t.builtin, on: !!t.on, any,
  };
}

$('arRestore').addEventListener('click', () => { $('arFile').value = ''; $('arFile').click(); });
$('arFile').addEventListener('change', async () => {
  const f = $('arFile').files[0];
  if (!f) return;
  $('arRestMsg').textContent = '';
  let data;
  try {
    data = JSON.parse(await f.text());
    if (!data || data.kind !== 'backup' || !Array.isArray(data.visits)) throw new Error('not a backup');
  } catch (e) {
    $('arRestMsg').textContent = `${f.name} is not a Tim’s Travels backup file. Restore needs a .json backup (a .csv spreadsheet cannot be restored).`;
    return;
  }
  const vs = data.visits.map(cleanVisit).filter(Boolean);
  let msg;
  try {
    const r = await DB.VisitDB.merge(vs);
    DB.persist();
    await loadVisits();
    msg = `Restored from ${f.name}: ${r.added} visit${r.added === 1 ? '' : 's'} added` +
      (r.updated ? `, ${r.updated} updated` : '') + ((vs.length - r.added - r.updated) ? `, ${vs.length - r.added - r.updated} already here` : '') + '.';
  } catch (e) { $('arRestMsg').textContent = 'Could not restore: ' + e.message; return; }
  const ts = Array.isArray(data.topics) ? data.topics.map(cleanTopic).filter(Boolean) : [];
  if (ts.length && confirm(`The backup also has ${ts.length} topics. Replace your topics with the backup’s?\n\nOK replaces them; Cancel keeps yours.`)) {
    try {
      await DB.TopicDB.replaceAll(ts);
      Topics.setAll(ts);
      // The backup's ticks when it has them, else keep the ticks that still exist (or tick them all).
      const ticked = Array.isArray(data.ticked) ? data.ticked.filter((id) => Topics.BY_ID[id]) : [];
      prefs.topics = ticked.length ? ticked : prefs.topics.filter((id) => Topics.BY_ID[id]);
      if (!prefs.topics.length) prefs.topics = ts.map((t) => t.id);
      savePrefs();
      msg += ` Topics replaced (${ts.length}).`;
    } catch (e) { msg += ' Could not replace the topics: ' + e.message; }
  }
  $('arRestMsg').textContent = msg;
  renderArchive();
  renderList();
});
