// Tim's Travels' two on-device databases (IndexedDB, kept by the browser on this device):
//
//   tims-topics  the kinds of places to look for ("topics"), seeded from the built-in list in
//                topics.js and changed in Settings > Edit topics. Store "topics" (key id, field
//                order = priority) and store "meta" (which built-ins the user deleted).
//   tims-visits  the places visited: name, date, time, type of place, comments, position.
//                Store "visits" (key id), archived to a file in the Visits screen.
//
// If IndexedDB cannot be opened (some private-browsing modes), both fall back to memory for this
// session and DB.persistent is false, so the app can say so.
(function (root) {
  'use strict';

  function req(r) {
    return new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
  }
  function open(name, version, upgrade) {
    return new Promise((resolve, reject) => {
      if (!root.indexedDB) { reject(new Error('no IndexedDB')); return; }
      const r = indexedDB.open(name, version);
      r.onupgradeneeded = () => upgrade(r.result, r.transaction);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error('database blocked by another open copy of the app'));
    });
  }
  // A tiny store wrapper: all(), get(id), put(obj), del(id), clear(); falls back to a Map.
  function store(dbp, name) {
    const mem = new Map();
    const tx = async (mode, fn) => {
      const db = await dbp;
      if (!db) return fn(null);
      const t = db.transaction(name, mode);
      const done = new Promise((resolve, reject) => { t.oncomplete = resolve; t.onerror = () => reject(t.error); t.onabort = () => reject(t.error); });
      const out = await fn(t.objectStore(name));
      await done;
      return out;
    };
    return {
      all: () => tx('readonly', (s) => (s ? req(s.getAll()) : [...mem.values()])),
      get: (id) => tx('readonly', (s) => (s ? req(s.get(id)) : mem.get(id))),
      put: (o) => tx('readwrite', (s) => (s ? req(s.put(o)) : mem.set(o.id, o))),
      putAll: (list) => tx('readwrite', (s) => { for (const o of list) { if (s) s.put(o); else mem.set(o.id, o); } }),
      del: (id) => tx('readwrite', (s) => (s ? req(s.delete(id)) : mem.delete(id))),
      delAll: (ids) => tx('readwrite', (s) => { for (const id of ids) { if (s) s.delete(id); else mem.delete(id); } }),
      clear: () => tx('readwrite', (s) => (s ? req(s.clear()) : mem.clear())),
    };
  }

  const state = { persistent: true };
  const fallback = (e) => { console.warn('Tim\'s Travels: database not available, using memory only', e); state.persistent = false; return null; };

  const topicsDb = open('tims-topics', 1, (db) => {
    db.createObjectStore('topics', { keyPath: 'id' });
    db.createObjectStore('meta', { keyPath: 'id' });
  }).catch(fallback);
  const visitsDb = open('tims-visits', 1, (db) => {
    const s = db.createObjectStore('visits', { keyPath: 'id' });
    s.createIndex('date', 'date');
  }).catch(fallback);

  const topicStore = store(topicsDb, 'topics');
  const metaStore = store(topicsDb, 'meta');
  const visitStore = store(visitsDb, 'visits');

  const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  // ------------------------------------------------------------------ topics
  const TopicDB = {
    // The topics in priority order. First use: the built-ins. Later app versions with new built-ins
    // add them too, unless the user deleted that one on purpose.
    async load() {
      const [list, meta] = await Promise.all([topicStore.all(), metaStore.get('deleted')]);
      const deleted = new Set((meta && meta.ids) || []);
      const have = new Set(list.map((t) => t.id));
      const added = [];
      Topics.BUILTIN.forEach((b, i) => {
        if (!have.has(b.id) && !deleted.has(b.id)) added.push(Object.assign(Topics.clone(b), { order: i * 10 }));
      });
      if (added.length) { await topicStore.putAll(added); list.push(...added); }
      list.sort((a, b) => a.order - b.order);
      return list;
    },
    // Save the whole list in its current order.
    async saveAll(list) {
      list.forEach((t, i) => { t.order = i * 10; });
      await topicStore.putAll(list);
    },
    async save(t) { await topicStore.put(t); },
    async remove(id) {
      await topicStore.del(id);
      if (Topics.BUILTIN.some((b) => b.id === id)) {
        const meta = (await metaStore.get('deleted')) || { id: 'deleted', ids: [] };
        if (!meta.ids.includes(id)) meta.ids.push(id);
        await metaStore.put(meta);
      }
    },
    // Put every built-in topic back as shipped (keeps the user's own topics, just above Historic sites).
    async restoreBuiltins() {
      const list = await topicStore.all();
      const own = list.filter((t) => !t.builtin).sort((a, b) => a.order - b.order);
      const out = Topics.BUILTIN.map((b) => Topics.clone(b));
      const h = out.findIndex((t) => t.id === 'historic');   // own topics go above the catch-all
      out.splice(h >= 0 ? h : out.length, 0, ...own);
      await topicStore.clear();
      await metaStore.put({ id: 'deleted', ids: [] });
      await TopicDB.saveAll(out);
      return out;
    },
    // Replace every topic (restoring a backup).
    async replaceAll(list) {
      await topicStore.clear();
      const ids = new Set(list.map((t) => t.id));
      await metaStore.put({ id: 'deleted', ids: Topics.BUILTIN.map((b) => b.id).filter((id) => !ids.has(id)) });
      await TopicDB.saveAll(list);
    },
    newId: () => newId('c'),
  };

  // ------------------------------------------------------------------ visits
  // A visit: {id, name, topicId, topicName, icon, date "YYYY-MM-DD", time "HH:MM", comments,
  //           lat, lon, address, osm ("node123", the place in OpenStreetMap), created, updated}
  const VisitDB = {
    async all() {
      const list = await visitStore.all();
      return list.sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time) || (b.created || 0) - (a.created || 0));
    },
    async save(v) {
      const now = Date.now();
      if (!v.id) { v.id = newId('v'); v.created = now; }
      v.updated = now;
      await visitStore.put(v);
      return v;
    },
    remove: (id) => visitStore.del(id),
    removeMany: (ids) => visitStore.delAll(ids),
    // Merge visits from a backup: new ones are added, ones already here are kept unless the
    // backup's copy was changed later. Returns {added, updated}.
    async merge(list) {
      const have = new Map((await visitStore.all()).map((v) => [v.id, v]));
      const out = [];
      let added = 0, updated = 0;
      for (const v of list) {
        if (!v || typeof v !== 'object' || !v.id || !v.name) continue;
        const old = have.get(v.id);
        if (!old) { added++; out.push(v); } else if ((v.updated || 0) > (old.updated || 0)) { updated++; out.push(v); }
      }
      await visitStore.putAll(out);
      return { added, updated };
    },
  };

  // Ask the browser not to clear our data when the device is short of space.
  let asked = false;
  async function persist() {
    if (asked) return;
    asked = true;
    try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) { /* fine */ }
  }

  root.DB = { TopicDB, VisitDB, persist, state };
})(self);
