// The kinds of places Tim's Travels can look for, and how each is found in OpenStreetMap.
//
// Each topic lists one or more "ways to match"; a place belongs to the topic when every tag test
// in any one of them passes. The same tests build the Overpass query (server side) and sort the
// answers into topics (here), so the two can never disagree.
//
// A tag test is [key, op, value]:  '=' exact, '~' regex, '~i' regex ignoring case,
// '!~' regex must NOT match (also passes when the tag is missing), 'has' tag present.
// named: true -> only places with a name (skips thousands of unlabelled plaques, benches, etc.)
//
// Order matters: a place that fits two chosen topics goes to the one listed first here
// (a lighthouse that is also tagged historic shows as a lighthouse).
(function (root) {
  'use strict';

  const TOPICS = [
    { id: 'natpark', name: 'National parks & NPS sites', icon: '🏞️', color: '#2e9d4f', on: true, named: true, area: true,
      any: [
        [['boundary', '=', 'national_park']],
        [['boundary', '=', 'protected_area'], ['protect_class', '=', '2']],
        [['boundary', '=', 'protected_area'], ['operator', '~i', 'national park service']],
      ] },
    { id: 'statepark', name: 'State parks', icon: '🌲', color: '#5fb85a', on: true, named: true, area: true,
      any: [
        [['leisure', '~', '^(park|nature_reserve)$'], ['name', '~i', 'state (park|forest|recreation area|historic site)']],
        [['boundary', '=', 'protected_area'], ['name', '~i', 'state (park|forest|recreation area|historic site)']],
      ] },
    { id: 'monument', name: 'Monuments & memorials', icon: '🗽', color: '#8a6dd8', on: true, named: true,
      any: [
        [['historic', '~', '^(monument|memorial)$'],
          ['memorial', '!~', '^(plaque|blue_plaque|board|stolperstein|bench|ghost_bike|stone|cross|grave)$']],
      ] },
    { id: 'marker', name: 'Historical markers', icon: '🪧', color: '#b08a52', on: false, named: true,
      any: [
        [['historic', '=', 'memorial'], ['memorial', '~', '^(plaque|board|blue_plaque)$']],
        [['historic', '=', 'marker']],
      ] },
    { id: 'lighthouse', name: 'Lighthouses', icon: '🗼', color: '#e85a4f', on: false, named: false,
      any: [[['man_made', '=', 'lighthouse']]] },
    { id: 'bridge', name: 'Covered bridges', icon: '🌉', color: '#a0522d', on: false, named: false,
      any: [
        // Plain "covered=yes" also tags skywalks and roofed boardwalks, so those need a
        // covered-bridge name or a historic tag as well.
        [['bridge', '=', 'covered']],
        [['bridge', 'has'], ['covered', '=', 'yes'], ['name', '~i', 'covered bridge']],
        [['bridge', 'has'], ['covered', '=', 'yes'], ['bridge:name', '~i', 'covered bridge']],
        [['bridge', 'has'], ['covered', '=', 'yes'], ['historic', 'has']],
        [['man_made', '=', 'bridge'], ['covered', '=', 'yes']],
      ] },
    { id: 'museum', name: 'Museums', icon: '🖼️', color: '#3c78d8', on: true, named: true,
      any: [[['tourism', '=', 'museum']]] },
    { id: 'brewery', name: 'Breweries', icon: '🍺', color: '#e0a526', on: true, named: true,
      any: [
        [['craft', '=', 'brewery']],
        [['industrial', '=', 'brewery']],
        [['microbrewery', '=', 'yes']],
      ] },
    { id: 'winery', name: 'Wineries', icon: '🍷', color: '#9c2a5a', on: false, named: true,
      any: [[['craft', '=', 'winery']], [['tourism', '=', 'wine_cellar']]] },
    { id: 'distillery', name: 'Distilleries', icon: '🥃', color: '#b5651d', on: false, named: true,
      any: [[['craft', '=', 'distillery']], [['industrial', '=', 'distillery']]] },
    { id: 'waterfall', name: 'Waterfalls', icon: '💧', color: '#2bb3d9', on: false, named: true,
      any: [[['waterway', '=', 'waterfall']], [['natural', '=', 'waterfall']]] },
    { id: 'viewpoint', name: 'Scenic viewpoints', icon: '🔭', color: '#4fa3a5', on: false, named: true,
      any: [[['tourism', '=', 'viewpoint']]] },
    { id: 'zoo', name: 'Zoos & aquariums', icon: '🦒', color: '#d9822b', on: false, named: true,
      any: [[['tourism', '~', '^(zoo|aquarium)$']]] },
    { id: 'beach', name: 'Beaches', icon: '🏖️', color: '#e6c34a', on: false, named: true,
      any: [[['natural', '=', 'beach']], [['leisure', '=', 'beach_resort']]] },
    { id: 'camp', name: 'Campgrounds & RV parks', icon: '⛺', color: '#6b8e23', on: false, named: true,
      any: [[['tourism', '~', '^(camp_site|caravan_site)$']]] },
    { id: 'golf', name: 'Golf courses', icon: '⛳', color: '#7cbf3f', on: false, named: true,
      any: [[['leisure', '=', 'golf_course']]] },
    { id: 'visitor', name: 'Visitor centers', icon: 'ℹ️', color: '#5b8def', on: false, named: true,
      any: [[['tourism', '=', 'information'], ['information', '~', '^(office|visitor_centre)$']]] },
    { id: 'rest', name: 'Rest areas', icon: '🅿️', color: '#8899aa', on: false, named: false,
      any: [[['highway', '~', '^(rest_area|services)$']]] },
    { id: 'attraction', name: 'Attractions & theme parks', icon: '🎡', color: '#e05fb0', on: false, named: true,
      any: [[['tourism', '~', '^(attraction|theme_park)$']]] },
    { id: 'historic', name: 'Historic sites', icon: '🏛️', color: '#c9883e', on: true, named: true,
      any: [
        [['historic', 'has'],
          ['historic', '!~', '^(monument|memorial|marker|wayside_cross|wayside_shrine|boundary_stone|milestone|tomb|grave|grave_yard|no|yes|stone|technical_monument|optical_telegraph|district)$']],
        [['historic', '=', 'yes'], ['tourism', 'has']],
      ] },
  ];

  const BY_ID = Object.fromEntries(TOPICS.map((t) => [t.id, t]));

  function q(s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'; }

  // One tag test as Overpass QL.
  function testQL([k, op, v]) {
    if (op === 'has') return `[${q(k)}]`;
    if (op === '=') return `[${q(k)}=${q(v)}]`;
    if (op === '~') return `[${q(k)}~${q(v)}]`;
    if (op === '~i') return `[${q(k)}~${q(v)},i]`;
    if (op === '!~') return `[${q(k)}!~${q(v)}]`;
    throw new Error('bad op ' + op);
  }

  // Overpass statements for the chosen topics, each limited by `area` (e.g. "(around:5000,lat,lon)").
  function statements(ids, area) {
    const out = [];
    for (const t of TOPICS) {
      if (!ids.includes(t.id)) continue;
      for (const tests of t.any) {
        const all = t.named ? tests.concat([['name', 'has']]) : tests;
        out.push(`nwr${all.map(testQL).join('')}${area};`);
      }
    }
    return out;
  }

  const reCache = new Map();
  function re(src, flags) {
    const key = flags + '/' + src;
    if (!reCache.has(key)) reCache.set(key, new RegExp(src, flags));
    return reCache.get(key);
  }

  function testJS(tags, [k, op, v]) {
    const val = tags[k];
    if (op === 'has') return val !== undefined;
    if (op === '!~') return val === undefined || !re(v, '').test(val);
    if (val === undefined) return false;
    if (op === '=') return val === v;
    if (op === '~') return re(v, '').test(val);
    if (op === '~i') return re(v, 'i').test(val);
    return false;
  }

  // Which of the chosen topics does a place belong to? (first match in TOPICS order, or null)
  function classify(tags, ids) {
    for (const t of TOPICS) {
      if (!ids.includes(t.id)) continue;
      if (t.named && !tags.name) continue;
      if (t.any.some((tests) => tests.every((x) => testJS(tags, x)))) return t;
    }
    return null;
  }

  root.Topics = { TOPICS, BY_ID, statements, classify };
})(typeof self !== 'undefined' ? self : this);
