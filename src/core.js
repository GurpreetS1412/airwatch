(function (root) {
  'use strict';

  // ---------------------------------------------------------------- AQI categories (Indian National AQI)
  const CATS = [
    { name: 'Good', lo: 0, hi: 50, bg: '#12803f', fg: '#ffffff', pt: 'safe',
      meaning: 'Minimal impact on health.' },
    { name: 'Satisfactory', lo: 51, hi: 100, bg: '#8cc63f', fg: '#14212b', pt: 'safe',
      meaning: 'May cause minor breathing discomfort to sensitive people.' },
    { name: 'Moderate', lo: 101, hi: 200, bg: '#f2c200', fg: '#14212b', pt: 'care',
      meaning: 'May cause breathing discomfort to people with lung disease such as asthma, and to children and older adults.' },
    { name: 'Poor', lo: 201, hi: 300, bg: '#f08a00', fg: '#14212b', pt: 'care',
      meaning: 'May cause breathing discomfort to most people on prolonged exposure.' },
    { name: 'Very Poor', lo: 301, hi: 400, bg: '#d1321f', fg: '#ffffff', pt: 'avoid',
      meaning: 'May cause respiratory illness on prolonged exposure.' },
    { name: 'Severe', lo: 401, hi: 500, bg: '#8e1b1b', fg: '#ffffff', pt: 'avoid',
      meaning: 'Affects healthy people and seriously affects people with existing diseases.' }
  ];

  const I_BOUNDS = [0, 50, 100, 200, 300, 400, 500];
  // Breakpoints (CPCB). PM and gases in ug/m3, CO in mg/m3.
  const BP = {
    pm25: [0, 30, 60, 90, 120, 250, 380],
    pm10: [0, 50, 100, 250, 350, 430, 510],
    no2: [0, 40, 80, 180, 280, 400, 500],
    o3: [0, 50, 100, 168, 208, 748, 1000],
    co: [0, 1, 2, 10, 17, 34, 50],
    so2: [0, 40, 80, 380, 800, 1600, 2000]
  };
  const KEYS = ['pm25', 'pm10', 'no2', 'so2', 'co', 'o3'];

  function catIndex(a) {
    if (a <= 50) return 0;
    if (a <= 100) return 1;
    if (a <= 200) return 2;
    if (a <= 300) return 3;
    if (a <= 400) return 4;
    return 5;
  }

  function subIndex(name, c) {
    const bp = BP[name];
    if (!(c > 0)) return 0;
    for (let k = 0; k < 6; k++) {
      if (c <= bp[k + 1]) {
        return I_BOUNDS[k] + (I_BOUNDS[k + 1] - I_BOUNDS[k]) * (c - bp[k]) / (bp[k + 1] - bp[k]);
      }
    }
    return 500;
  }

  // ---------------------------------------------------------------- series helpers
  function fillGaps(a) {
    const n = a.length;
    const out = a.map(function (v) { return (v === null || v === undefined || !isFinite(v)) ? null : +v; });
    const first = out.findIndex(function (v) { return v !== null; });
    if (first < 0) return null;
    for (let i = 0; i < first; i++) out[i] = out[first];
    let prev = first;
    for (let i = first + 1; i < n; i++) {
      if (out[i] === null) {
        let j = i + 1;
        while (j < n && out[j] === null) j++;
        if (j >= n) { for (let k = i; k < n; k++) out[k] = out[prev]; break; }
        for (let k = i; k < j; k++) out[k] = out[prev] + (out[j] - out[prev]) * (k - prev) / (j - prev);
        i = j; prev = j;
      } else prev = i;
    }
    return out;
  }

  function rollMean(a, w) {
    const n = a.length, out = new Array(n).fill(NaN);
    let s = 0;
    for (let i = 0; i < n; i++) {
      s += a[i];
      if (i >= w) s -= a[i - w];
      if (i >= w - 1) out[i] = s / w;
    }
    return out;
  }

  // raw: {pm25,pm10,no2,so2,co,o3} hourly arrays in ug/m3 (CO also ug/m3). Returns hourly AQI series.
  function computeAQI(raw) {
    const r = {};
    for (const k of KEYS) {
      r[k] = fillGaps(raw[k]);
      if (!r[k]) return null;
    }
    const n = r.pm25.length;
    const m = {
      pm25: rollMean(r.pm25, 24), pm10: rollMean(r.pm10, 24), no2: rollMean(r.no2, 24),
      so2: rollMean(r.so2, 24), co: rollMean(r.co.map(function (x) { return x / 1000; }), 8),
      o3: rollMean(r.o3, 8)
    };
    const aqi = new Array(n).fill(NaN);
    const main = new Array(n).fill(null);
    const sub = {};
    for (const k of KEYS) sub[k] = new Array(n).fill(NaN);
    for (let i = 23; i < n; i++) {
      let best = -1, bk = null;
      for (const k of KEYS) {
        const s = subIndex(k, m[k][i]);
        sub[k][i] = s;
        if (s > best) { best = s; bk = k; }
      }
      aqi[i] = Math.min(500, best);
      main[i] = bk;
    }
    return { n: n, aqi: aqi, sub: sub, main: main, raw: r };
  }

  // ---------------------------------------------------------------- machine learning: ridge regression
  function features(a, t, h, hour0) {
    const hh = (hour0 + h) % 24;
    let s = 0;
    for (let k = 0; k < 24; k++) s += a[t - k];
    return [a[t], a[t - 1], a[t - 3], a[t - 6], a[t - 12], a[t - 24], s / 24,
      Math.sin(2 * Math.PI * hh / 24), Math.cos(2 * Math.PI * hh / 24)];
  }

  function solve(A, b) {
    const n = b.length;
    const M = A.map(function (row, i) { return row.concat([b[i]]); });
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      const tmp = M[c]; M[c] = M[p]; M[p] = tmp;
      const d = M[c][c] || 1e-12;
      for (let j = c; j <= n; j++) M[c][j] /= d;
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = M[r][c];
        if (f === 0) continue;
        for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j];
      }
    }
    return M.map(function (row) { return row[n]; });
  }

  function ridgeFit(X, y, lambda) {
    const n = X.length, p = X[0].length;
    const mu = new Array(p).fill(0), sd = new Array(p).fill(0);
    for (let j = 0; j < p; j++) {
      for (let i = 0; i < n; i++) mu[j] += X[i][j];
      mu[j] /= n;
      for (let i = 0; i < n; i++) sd[j] += (X[i][j] - mu[j]) * (X[i][j] - mu[j]);
      sd[j] = Math.sqrt(sd[j] / n) || 1;
    }
    let ym = 0;
    for (let i = 0; i < n; i++) ym += y[i];
    ym /= n;
    const A = [];
    for (let j = 0; j < p; j++) A.push(new Array(p).fill(0));
    const b = new Array(p).fill(0);
    for (let i = 0; i < n; i++) {
      const z = X[i].map(function (v, j) { return (v - mu[j]) / sd[j]; });
      for (let j = 0; j < p; j++) {
        b[j] += z[j] * (y[i] - ym);
        for (let k = 0; k < p; k++) A[j][k] += z[j] * z[k];
      }
    }
    for (let j = 0; j < p; j++) A[j][j] += lambda;
    return { mu: mu, sd: sd, w: solve(A, b), ym: ym };
  }

  function ridgePredict(m, x) {
    let s = m.ym;
    for (let j = 0; j < x.length; j++) s += m.w[j] * (x[j] - m.mu[j]) / m.sd[j];
    return s;
  }

  const MIN_T = 47; // needs 24 hourly AQI values plus a 24 hour lag
  const LAMBDA = 5;

  function samples(a, hours, h, tFrom, tTo) {
    const X = [], y = [];
    for (let t = tFrom; t <= tTo; t++) {
      X.push(features(a, t, h, hours[t]));
      y.push(a[t + h]);
    }
    return { X: X, y: y };
  }

  function trainAll(a, hours) {
    const L = a.length - 1, models = {};
    for (let h = 1; h <= 24; h++) {
      const s = samples(a, hours, h, MIN_T, L - h);
      models[h] = ridgeFit(s.X, s.y, LAMBDA);
      models[h].count = s.y.length;
    }
    return models;
  }

  function forecast(models, a, hours) {
    const L = a.length - 1, out = [];
    for (let h = 1; h <= 24; h++) {
      const v = ridgePredict(models[h], features(a, L, h, hours[L]));
      out.push(Math.max(0, Math.min(500, v)));
    }
    return out;
  }

  // Hold-out test: train on the first 80% of the hours, test on the last 20% (never seen in training).
  function evaluate(a, hours, h) {
    const L = a.length - 1;
    const total = L - h - MIN_T + 1;
    if (total < 120) return null;
    const split = MIN_T + Math.floor(0.8 * total);
    const tr = samples(a, hours, h, MIN_T, split - h);
    const model = ridgeFit(tr.X, tr.y, LAMBDA);
    let n = 0, eM = 0, eN = 0, cM = 0, cN = 0;
    for (let t = split + 1; t <= L - h; t++) {
      const actual = a[t + h];
      const pm = Math.max(0, Math.min(500, ridgePredict(model, features(a, t, h, hours[t]))));
      const pn = a[t];
      eM += Math.abs(pm - actual);
      eN += Math.abs(pn - actual);
      if (catIndex(pm) === catIndex(actual)) cM++;
      if (catIndex(pn) === catIndex(actual)) cN++;
      n++;
    }
    return { h: h, trainN: tr.y.length, testN: n, maeModel: eM / n, maeNaive: eN / n, catModel: cM / n, catNaive: cN / n };
  }

  // ---------------------------------------------------------------- Open-Meteo response
  function parseOpenMeteo(j, nowMs) {
    const H = j && j.hourly;
    if (!H || !H.time || !H.pm2_5) throw new Error('Unexpected response from the data service');
    const off = (j.utc_offset_seconds || 0) * 1000;
    const nowLocal = new Date((nowMs === undefined ? Date.now() : nowMs) + off).toISOString().slice(0, 13);
    let last = -1;
    for (let i = 0; i < H.time.length; i++) {
      if (H.time[i].slice(0, 13) <= nowLocal) last = i; else break;
    }
    while (last > 0 && (H.pm2_5[last] === null || H.pm2_5[last] === undefined)) last--;
    if (last < 24 * 7) throw new Error('Not enough hourly data returned');
    const cut = function (arr) { return (arr || []).slice(0, last + 1); };
    const raw = {
      pm25: cut(H.pm2_5), pm10: cut(H.pm10), no2: cut(H.nitrogen_dioxide),
      so2: cut(H.sulphur_dioxide), co: cut(H.carbon_monoxide), o3: cut(H.ozone)
    };
    const times = H.time.slice(0, last + 1);
    return { times: times, raw: raw, hours: times.map(function (s) { return +s.slice(11, 13); }) };
  }

  // ---------------------------------------------------------------- demo data (clearly simulated)
  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pad2(x) { return (x < 10 ? '0' : '') + x; }

  function demoSeries(seedText, now) {
    const seed = hashStr(seedText), rnd = mulberry32(seed);
    const gauss = function () {
      let u = 0, v = 0;
      while (u === 0) u = rnd();
      while (v === 0) v = rnd();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    };
    const days = 61, N = days * 24;
    const base = 60 + (seed % 70);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours());
    const levels = [];
    let z = 0;
    for (let d = 0; d < days + 1; d++) { z = 0.8 * z + 0.6 * gauss(); levels.push(base * Math.exp(0.5 * z)); }
    const times = [], hours = [];
    const raw = { pm25: [], pm10: [], no2: [], so2: [], co: [], o3: [] };
    let smooth = 0;
    for (let i = 0; i < N; i++) {
      const t = new Date(end.getTime() - (N - 1 - i) * 3600000);
      const h = t.getHours();
      times.push(t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(t.getDate()) + 'T' + pad2(h) + ':00');
      hours.push(h);
      const lv = levels[Math.floor(i / 24)] * (1 - (i % 24) / 24) + levels[Math.floor(i / 24) + 1] * ((i % 24) / 24);
      const diurnal = 1 + 0.3 * Math.cos(2 * Math.PI * (h - 9) / 24) + 0.12 * Math.cos(2 * Math.PI * (h - 21) / 12);
      smooth = 0.6 * smooth + 0.4 * gauss();
      const pm25 = Math.max(2, lv * diurnal * Math.exp(0.08 * smooth));
      raw.pm25.push(pm25);
      raw.pm10.push(pm25 * (1.6 + 0.2 * rnd()));
      raw.no2.push(Math.max(2, 18 + 0.28 * pm25 * (1 + 0.25 * Math.cos(2 * Math.PI * (h - 8) / 24)) + 3 * gauss()));
      raw.so2.push(Math.max(1, 7 + 0.04 * pm25 + 1.5 * gauss()));
      raw.co.push(Math.max(80, 350 + 5 * pm25 + 40 * gauss()));
      raw.o3.push(Math.max(2, 30 + 55 * Math.max(0, Math.sin(Math.PI * (h - 6) / 14)) * (1.1 - Math.min(0.7, pm25 / 400)) + 4 * gauss()));
    }
    return { times: times, raw: raw, hours: hours };
  }

  // ---------------------------------------------------------------- time labels
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function parts(s) { return { y: +s.slice(0, 4), m: +s.slice(5, 7), d: +s.slice(8, 10), h: +s.slice(11, 13) }; }
  function addHours(s, hrs) {
    const p = parts(s);
    return new Date(Date.UTC(p.y, p.m - 1, p.d, p.h + hrs)).toISOString().slice(0, 16);
  }
  function hourLabel(h) { return (h % 12 === 0 ? 12 : h % 12) + (h < 12 ? ' AM' : ' PM'); }
  function dayLabel(s) { const p = parts(s); return DAYS[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()] + ' ' + p.d; }
  function fullLabel(s) { const p = parts(s); return dayLabel(s) + ' ' + MONTHS[p.m - 1] + ', ' + hourLabel(p.h); }

  root.AirCore = {
    CATS: CATS, I_BOUNDS: I_BOUNDS, KEYS: KEYS, catIndex: catIndex, subIndex: subIndex, fillGaps: fillGaps,
    rollMean: rollMean, computeAQI: computeAQI, trainAll: trainAll, forecast: forecast, evaluate: evaluate,
    parseOpenMeteo: parseOpenMeteo, demoSeries: demoSeries, addHours: addHours, hourLabel: hourLabel,
    dayLabel: dayLabel, fullLabel: fullLabel, parts: parts
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.AirCore;
})(typeof window !== 'undefined' ? window : globalThis);
