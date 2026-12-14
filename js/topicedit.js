// Settings > Edit topics: the maintenance screens for the topics database: list (reorder, open),
// edit/new (name, icon, colour, what to look for, try it), delete, restore the built-ins.
// Uses app.js's helpers ($, el, toast, prefs, savePrefs, map, openSheet, closeSheet, renderTopics).
'use strict';

const ICONS = ['📍', '⭐', '🏛️', '🏰', '⚔️', '🗿', '⛪', '🕍', '🪦', '🏚️', '🚂', '⚓', '🛶', '⛵', '🗽', '🏞️', '🌲', '🌄', '⛰️', '🌋',
  '💧', '🌊', '🏖️', '🕳️', '♨️', '🌺', '🦅', '🐾', '🍺', '🍷', '🥃', '🍎', '🍦', '☕', '🍔', '🍕', '🥧', '🧁', '🛍️', '📚',
  '🎨', '🎭', '🎬', '🎵', '🎡', '🎢', '⛳', '🎳', '🏟️', '🏨', '⛺', '🚐', '⛽', '🔌', '🚻', '🅿️', 'ℹ️', '🔭', '📸', '🗼'];
const COLORS = ['#d9534f', '#e0a526', '#5fb85a', '#2bb3d9', '#3c78d8', '#8a6dd8', '#e05fb0', '#b5651d', '#4fa3a5', '#6b8e23'];

let editing = null;   // the topic being edited (a copy), or null
let isNew = false;

// ---------------------------------------------------------------- the list
function renderTopicAdmin() {
  const box = $('tsList');
  box.innerHTML = '';
  const list = Topics.TOPICS;
  list.forEach((t, i) => {
    const rows = Topics.toRows(t.any);
    const what = rows.map(Topics.rowText).join(' · ');
    box.append(el('div', { class: 'tsrow' },
      el('span', { class: 'sw', style: `background:${t.color}` }),
      el('span', { class: 'ic', text: t.icon }),
      el('button', { type: 'button', class: 'nm', title: 'Change or delete this topic', onclick: () => openTopicEditor(t) },
        t.name, el('small', { text: (t.builtin ? 'Built-in · ' : 'Yours · ') + what })),
      moveBtn('▲', 'Move up', i === 0, () => moveTopic(i, -1)),
      moveBtn('▼', 'Move down', i === list.length - 1, () => moveTopic(i, 1))));
  });
}
function moveBtn(text, label, disabled, fn) {
  const b = el('button', { type: 'button', class: 'mv', text, 'aria-label': label, title: label, onclick: fn });
  b.disabled = disabled;
  return b;
}
async function moveTopic(i, d) {
  const list = Topics.TOPICS.slice();
  [list[i], list[i + d]] = [list[i + d], list[i]];
  Topics.setAll(list);
  renderTopicAdmin();
  try { await DB.TopicDB.saveAll(list); } catch (e) { toast('Could not save: ' + e.message, 4000); }
}

$('editTopics').addEventListener('click', () => { renderTopicAdmin(); openSheet('topicsSheet'); });
onClose.topicsSheet = () => renderTopics();   // the Settings ticks
$('tsNew').addEventListener('click', () => openTopicEditor(null));
$('tsRestore').addEventListener('click', async () => {
  if (!confirm('Put all the built-in topics back as they came, undoing your changes to them? Topics you made yourself are kept.')) return;
  try {
    Topics.setAll(await DB.TopicDB.restoreBuiltins());
    renderTopicAdmin();
    toast('Built-in topics restored', 2000);
  } catch (e) { toast('Could not restore: ' + e.message, 4000); }
});

// ---------------------------------------------------------------- the editor
function openTopicEditor(t) {
  isNew = !t;
  editing = t ? Topics.clone(t) : {
    id: DB.TopicDB.newId(), name: '', icon: '📍', color: COLORS[Topics.TOPICS.length % COLORS.length],
    named: true, any: [], builtin: false,
  };
  $('teTitle').textContent = isNew ? 'New topic' : 'Edit topic';
  $('teName').value = editing.name;
  $('teIcon').value = editing.icon;
  $('teColor').value = /^#[0-9a-f]{6}$/i.test(editing.color) ? editing.color : '#e0a526';
  $('teNamed').checked = editing.named !== false;
  $('teDelete').hidden = isNew;
  $('teErr').textContent = '';
  $('teTryOut').textContent = '';
  $('teIconBox').open = false;
  const rows = Topics.toRows(editing.any);
  $('teRows').innerHTML = '';
  for (const r of rows) addRow(r);
  if (!rows.length) addRow({ key: '', value: '', name: '' });
  openSheet('topicEdit');
  if (isNew) setTimeout(() => $('teName').focus(), 50);
}

// The icon choices
for (const ic of ICONS) {
  $('teIcons').append(el('button', { type: 'button', text: ic, title: ic, onclick: () => { $('teIcon').value = ic; $('teIconBox').open = false; } }));
}

// One "what to look for" line. Catalog choices are "key=value"; "custom" shows two boxes for the
// tag; "name" means no tag, only the name test.
function catalogValue(key, value) {
  for (const [, items] of CATALOG) for (const [, k, v] of items) if (k === key && v === value) return `${k}=${v}`;
  return null;
}
function addRow(r) {
  const row = el('div', { class: 'terow' });
  if (r.raw) {
    row._raw = r.raw;
    row.append(el('div', { class: 'line' },
      el('span', { class: 'raw', text: 'Built-in rule: ' + Topics.rowText(r) }),
      el('button', { type: 'button', class: 'del', text: '🗑', 'aria-label': 'Remove this line', title: 'Remove this line', onclick: () => row.remove() })));
    $('teRows').append(row);
    return;
  }
  const sel = el('select', { 'aria-label': 'Kind of place' });
  sel.append(el('option', { value: '', text: 'Choose a kind of place…' }));
  for (const [group, items] of CATALOG) {
    const og = el('optgroup', { label: group });
    for (const [label, k, v] of items) og.append(el('option', { value: `${k}=${v}`, text: label }));
    sel.append(og);
  }
  const og = el('optgroup', { label: 'Other' });
  og.append(el('option', { value: 'custom', text: 'Another tag (type it in)' }));
  og.append(el('option', { value: 'name', text: 'Any place, by its name only' }));
  sel.append(og);
  const key = el('input', { type: 'text', placeholder: 'tag, e.g. shop', 'aria-label': 'OpenStreetMap tag', autocapitalize: 'off', spellcheck: 'false' });
  const val = el('input', { type: 'text', placeholder: 'value, e.g. books', 'aria-label': 'Value (* for any)', autocapitalize: 'off', spellcheck: 'false' });
  const name = el('input', { type: 'text', placeholder: 'and the name contains… (optional)', 'aria-label': 'Name contains' });
  const custom = el('div', { class: 'line' }, key, el('span', { text: '=' }), val);
  const del = el('button', { type: 'button', class: 'del', text: '🗑', 'aria-label': 'Remove this line', title: 'Remove this line', onclick: () => row.remove() });
  const show = () => {
    custom.hidden = sel.value !== 'custom';
    name.placeholder = sel.value === 'name' ? 'the name contains… (e.g. Civil War)' : 'and the name contains… (optional)';
    // A new topic with no name yet takes the name of the first kind of place chosen.
    if (isNew && !$('teName').value.trim() && sel.value.includes('=')) $('teName').value = sel.selectedOptions[0].textContent;
  };
  sel.addEventListener('change', show);
  if (r.key) {
    const cv = catalogValue(r.key, r.value);
    if (cv) sel.value = cv;
    else { sel.value = 'custom'; key.value = r.key; val.value = r.value; }
  } else if (r.name) sel.value = 'name';
  name.value = r.name || '';
  custom.hidden = sel.value !== 'custom';
  row._get = () => {
    const v = sel.value;
    if (v === 'custom') return { key: key.value, value: val.value, name: name.value };
    if (v === 'name') return { key: '', value: '', name: name.value || '' };
    if (!v) return { key: '', value: '', name: name.value };
    const i = v.indexOf('=');
    return { key: v.slice(0, i), value: v.slice(i + 1), name: name.value };
  };
  row.append(el('div', { class: 'line' }, sel, del), custom, name);
  $('teRows').append(row);
}
$('teAddRow').addEventListener('click', () => addRow({ key: '', value: '', name: '' }));

// The form -> a topic object (throws with a message for the user).
function readEditor() {
  const name = $('teName').value.trim();
  if (!name) throw new Error('Give the topic a name.');
  if (Topics.TOPICS.some((t) => t.id !== editing.id && t.name.toLowerCase() === name.toLowerCase())) throw new Error(`There is already a topic called "${name}".`);
  const rows = [...$('teRows').children].map((r) => (r._raw ? { raw: r._raw } : r._get()));
  const any = Topics.fromRows(rows.filter((r) => r.raw || r.key || r.name));
  return Object.assign(editing, {
    name, any,
    icon: $('teIcon').value.trim() || '📍',
    color: $('teColor').value,
    named: $('teNamed').checked,
  });
}

$('teSave').addEventListener('click', async () => {
  let t;
  try { t = readEditor(); } catch (e) { $('teErr').textContent = e.message; return; }
  const list = Topics.TOPICS.slice();
  const i = list.findIndex((x) => x.id === t.id);
  if (i >= 0) list[i] = t;
  else {
    // New topics go just above "Historic sites" (the catch-all), so they win over it.
    const h = list.findIndex((x) => x.id === 'historic');
    list.splice(h >= 0 ? h : list.length, 0, t);
  }
  try {
    await DB.TopicDB.saveAll(list);
  } catch (e) { $('teErr').textContent = 'Could not save: ' + e.message; return; }
  Topics.setAll(list);
  if (isNew && !prefs.topics.includes(t.id)) { prefs.topics.push(t.id); savePrefs(); }   // tick it
  closeSheet('topicEdit');
  renderTopicAdmin();
  toast(isNew ? `“${t.name}” added and ticked` : `“${t.name}” saved`, 2200);
});

$('teDelete').addEventListener('click', async () => {
  const t = editing;
  if (!confirm(`Delete the topic “${t.name}”?` + (t.builtin ? ' You can bring it back with “Restore built-in topics”.' : ''))) return;
  try { await DB.TopicDB.remove(t.id); } catch (e) { $('teErr').textContent = 'Could not delete: ' + e.message; return; }
  Topics.setAll(Topics.TOPICS.filter((x) => x.id !== t.id));
  prefs.topics = prefs.topics.filter((id) => id !== t.id);
  savePrefs();
  closeSheet('topicEdit');
  renderTopicAdmin();
  toast(`“${t.name}” deleted`, 2000);
});

// Try the topic being edited around the middle of the map, within the "around a place" distance.
let tryCtl = null;
$('teTry').addEventListener('click', async () => {
  let t;
  try { t = Topics.clone(readEditor()); } catch (e) { $('teErr').textContent = e.message; return; }
  $('teErr').textContent = '';
  if (tryCtl) tryCtl.abort();
  tryCtl = new AbortController();
  const c = map.getCenter();
  const p = { lat: c.lat, lon: wrapLon(c.lng) };
  const r = Math.min(prefs.radiusM, 25 * MI);
  $('teTryOut').textContent = `Looking within ${fmtDist(r)} of the middle of the map…`;
  try {
    const els = await Services.near([t.id], p, r, tryCtl.signal, (m) => { $('teTryOut').textContent = m; }, [t]);
    const names = [];
    let n = 0;
    for (const e of els) {
      if (!e.tags || Topics.classify(e.tags, [t.id], [t]) !== t) continue;
      n++;
      if (names.length < 5 && e.tags.name) names.push(e.tags.name);
    }
    $('teTryOut').textContent = n
      ? `Found ${n.toLocaleString()} within ${fmtDist(r)}${names.length ? ', e.g. ' + names.join(', ') : ''}.`
      : `Nothing found within ${fmtDist(r)} of the middle of the map. Check the tag, or move the map to where you expect some.`;
  } catch (e) {
    if (!tryCtl.signal.aborted) $('teTryOut').textContent = e.message;
  }
});
onClose.topicEdit = () => { if (tryCtl) tryCtl.abort(); };
