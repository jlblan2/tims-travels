// Latitude/longitude: reading what the user typed, and writing it in their chosen format.
// Formats: 'dd'  decimal degrees            27.50417° N  80.30000° W
//          'ddm' degrees, decimal minutes    27° 30.250' N  80° 18.000' W
//          'dms' degrees, minutes, seconds   27° 30' 15.0" N  80° 18' 00.0" W
// Works in the page (window.Coords) and in Node (module.exports) for testing.
(function (root) {
  'use strict';

  const FORMATS = {
    dd: { name: 'Decimal degrees', short: 'DD' },
    ddm: { name: 'Degrees, decimal minutes', short: 'DDM' },
    dms: { name: 'Degrees, minutes, seconds', short: 'DMS' },
  };
  // Decimal places for each format at each precision setting.
  // Normal: DD 5 places ~1 m, DDM 3 places ~2 m, DMS 1 place ~3 m.
  const PLACES = {
    coarse: { dd: 4, ddm: 2, dms: 0 },
    normal: { dd: 5, ddm: 3, dms: 1 },
    fine: { dd: 6, ddm: 4, dms: 2 },
  };

  function pad(n, width) {
    const s = String(n);
    return s.length >= width ? s : '0'.repeat(width - s.length) + s;
  }

  // One value (latitude if isLat, else longitude) in the given format.
  // Rounds in whole units of the last digit shown, so 59.9999' never shows as 60.000'.
  function formatOne(value, isLat, fmt, precision) {
    const places = (PLACES[precision] || PLACES.normal)[fmt] ?? PLACES.normal.dd;
    const hemi = isLat ? (value < 0 ? 'S' : 'N') : (value < 0 ? 'W' : 'E');
    const a = Math.abs(value);
    const unit = Math.pow(10, places);
    if (fmt === 'ddm') {
      const total = Math.round(a * 60 * unit);           // in 1/unit minutes
      const deg = Math.floor(total / (60 * unit));
      const min = (total - deg * 60 * unit) / unit;
      const ms = min.toFixed(places);
      return `${deg}° ${pad(ms, places ? places + 3 : 2)}' ${hemi}`;
    }
    if (fmt === 'dms') {
      const total = Math.round(a * 3600 * unit);         // in 1/unit seconds
      const deg = Math.floor(total / (3600 * unit));
      let rest = total - deg * 3600 * unit;
      const min = Math.floor(rest / (60 * unit));
      rest -= min * 60 * unit;
      const sec = (rest / unit).toFixed(places);
      return `${deg}° ${pad(min, 2)}' ${pad(sec, places ? places + 3 : 2)}" ${hemi}`;
    }
    return `${a.toFixed(places)}° ${hemi}`;
  }

  function format(lat, lon, fmt, precision) {
    return {
      lat: formatOne(lat, true, fmt, precision),
      lon: formatOne(lon, false, fmt, precision),
    };
  }

  // Plain signed decimals for pasting into other programs: "27.504170, -80.300000".
  function plain(lat, lon) {
    return `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
  }

  // ---------------------------------------------------------------- reading
  // Turn the text into tokens: numbers (keeping a leading minus) and hemisphere letters N S E W.
  // Degree, minute and second marks, letters such as d/m/s, and commas are separators.
  function normalise(text) {
    return String(text)
      .toUpperCase()
      .replace(/NORTH/g, ' N ').replace(/SOUTH/g, ' S ').replace(/EAST/g, ' E ').replace(/WEST/g, ' W ')
      .replace(/[−–—]/g, '-')              // typographic minus and dashes
      .replace(/(\d),(\d)/g, (m, a, b) => `${a}, ${b}`)   // "27.5,80.3" -> two numbers
      .replace(/(\d)-(?=\d)/g, '$1 ')                       // "27-30-15" uses dashes as spaces
      .replace(/DEGREES|DEGREE|DEGS|DEG|MINUTES|MINUTE|MINS|MIN|SECONDS|SECOND|SECS|SEC/g, (w) => ` ${w[0]} `)
      // "30M 15S": the S after the seconds is a seconds mark, not South
      .replace(/(\d\s*M\s*\d+(?:\.\d*)?)\s*S/g, '$1 ');
  }

  // Does the text look like coordinates rather than a street address?
  // Only numbers, hemisphere letters, degree/minute/second marks and separators are allowed.
  function looksLikeCoords(text) {
    const t = normalise(text).trim();
    if (!t) return false;
    const leftover = t.replace(/\d+(?:\.\d*)?|\.\d+/g, ' ')
      .replace(/[NSEWDMS°º˚'"′″’”`,;:\/\s+\-]/g, '');
    if (leftover) return false;
    return (t.match(/\d+(?:\.\d*)?|\.\d+/g) || []).length >= 2;
  }

  function tokenise(text) {
    const t = normalise(text)
      .replace(/\b(?:DEG|DEGREES?|MIN|MINS|SEC|SECS)\b/g, ' ');
    const out = [];
    const re = /([-+]?)\s*(\d+(?:\.\d*)?|\.\d+)|([NSEW])|([,;\/])/g;
    let m;
    while ((m = re.exec(t))) {
      if (m[2] !== undefined) out.push({ type: 'num', value: parseFloat(m[2]), neg: m[1] === '-', text: m[2] });
      else if (m[3]) out.push({ type: 'hemi', value: m[3] });
      else out.push({ type: 'sep' });
    }
    return out;
  }

  // Degrees [minutes [seconds]] -> one decimal number; throws a plain-language message.
  function combine(nums, what) {
    if (nums.length < 1 || nums.length > 3) {
      throw new Error(`The ${what} needs 1 to 3 numbers (degrees, minutes, seconds); found ${nums.length}.`);
    }
    for (let i = 0; i < nums.length - 1; i++) {
      if (nums[i].text.includes('.')) {
        throw new Error(`In the ${what}, only the last number may have a decimal point.`);
      }
    }
    for (let i = 1; i < nums.length; i++) {
      if (nums[i].neg) throw new Error(`In the ${what}, only the degrees can be negative.`);
    }
    const [d, m = { value: 0 }, s = { value: 0 }] = nums;
    if (m.value >= 60) throw new Error(`Minutes must be less than 60 (in the ${what}).`);
    if (s.value >= 60) throw new Error(`Seconds must be less than 60 (in the ${what}).`);
    return d.value + m.value / 60 + s.value / 3600;
  }

  // Read "lat lon" in any of the three formats, with N/S/E/W before or after each value,
  // or with minus signs for south and west. Returns {lat, lon}; throws Error with a message.
  function parse(text) {
    const tokens = tokenise(text);
    const nums = tokens.filter((t) => t.type === 'num');
    const hemis = tokens.filter((t) => t.type === 'hemi');
    if (nums.length < 2) throw new Error('Enter a latitude and a longitude, e.g. 27.5 N, 80.3 W.');
    if (hemis.length > 2) throw new Error('Too many N/S/E/W letters.');

    // Split the tokens into two groups: [numbers, letter] for each coordinate.
    let groups;
    if (hemis.length === 2) {
      const first = tokens.findIndex((t) => t.type !== 'sep');
      groups = [];
      if (tokens[first].type === 'hemi') {
        // Letters in front: N 27 30 W 80 18
        let cur = null;
        for (const t of tokens) {
          if (t.type === 'hemi') { cur = { nums: [], hemi: t.value }; groups.push(cur); }
          else if (t.type === 'num') cur.nums.push(t);
        }
      } else {
        // Letters behind: 27 30 N 80 18 W
        let cur = { nums: [] };
        for (const t of tokens) {
          if (t.type === 'num') cur.nums.push(t);
          else if (t.type === 'hemi') { cur.hemi = t.value; groups.push(cur); cur = { nums: [] }; }
        }
        if (cur.nums.length) throw new Error('Numbers after the last N/S/E/W letter: put the letter after each value, or before each.');
      }
    } else {
      // No letters (or one): split at a comma if there is one, otherwise in half.
      const sepAt = tokens.findIndex((t) => t.type === 'sep');
      const before = sepAt >= 0 ? tokens.slice(0, sepAt).filter((t) => t.type === 'num') : null;
      if (before && before.length && before.length < nums.length) {
        groups = [{ nums: before }, { nums: nums.slice(before.length) }];
      } else {
        if (nums.length % 2) {
          throw new Error('Could not tell where the latitude ends. Put a comma between latitude and longitude.');
        }
        groups = [{ nums: nums.slice(0, nums.length / 2) }, { nums: nums.slice(nums.length / 2) }];
      }
      if (hemis.length === 1) {
        // One letter: it belongs to the first value if it comes before the second value starts.
        const hi = tokens.indexOf(hemis[0]);
        groups[hi < tokens.indexOf(groups[1].nums[0]) ? 0 : 1].hemi = hemis[0].value;
      }
    }
    if (groups.length !== 2) throw new Error('Enter one latitude and one longitude.');

    const vals = groups.map((g, i) => {
      const v = combine(g.nums, i === 0 ? 'first position value' : 'second position value');
      const neg = g.nums[0].neg || g.hemi === 'S' || g.hemi === 'W';
      return { v: neg ? -v : v, hemi: g.hemi || null };
    });

    // Latitude comes first unless the letters say otherwise (e.g. "80.3 W 27.5 N").
    let [a, b] = vals;
    const isLon = (h) => h === 'E' || h === 'W';
    const isLat = (h) => h === 'N' || h === 'S';
    if (isLon(a.hemi) || isLat(b.hemi)) {
      if ((a.hemi && isLon(a.hemi) && b.hemi && isLon(b.hemi)) || (a.hemi && isLat(a.hemi) && b.hemi && isLat(b.hemi))) {
        throw new Error('Give one latitude (N or S) and one longitude (E or W).');
      }
      [a, b] = [b, a];
    } else if (a.hemi && b.hemi && isLat(a.hemi) === isLat(b.hemi)) {
      throw new Error('Give one latitude (N or S) and one longitude (E or W).');
    }
    const lat = a.v;
    const lon = b.v;
    if (!(Math.abs(lat) <= 90)) throw new Error('Latitude must be between 90° S and 90° N.');
    if (!(Math.abs(lon) <= 180)) throw new Error('Longitude must be between 180° W and 180° E.');
    return { lat, lon };
  }

  // Example of the chosen format, for the search box hint.
  function example(fmt) {
    const f = format(27.50417, -80.3, fmt, 'normal');
    return `${f.lat}, ${f.lon}`;
  }

  const api = { FORMATS, PLACES, format, formatOne, plain, parse, looksLikeCoords, example };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Coords = api;
})(typeof self !== 'undefined' ? self : this);
