// The league's Apps Script (Shared, Code, Tabs, Alerts) running against a
// pretend Sheet and a pretend database, on a day that doesn't move.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { pretendSpreadsheet } = require('./pretend-sheet');
const dir = path.join(__dirname, '../../apps-script/practice-intake');

function sheetScript({ db, today, props }) {
  const { ss, app } = pretendSpreadsheet('sheet-123');
  const keys = p => p.split('/').filter(Boolean), copy = v => JSON.parse(JSON.stringify(v));
  const get = p => { const v = keys(p).reduce((o, k) => (o == null ? undefined : o[k]), db); return v === undefined ? null : v; };
  // Like the real database: null and empty lists aren't kept.
  const keep = v => { if (v === null || v === undefined) return undefined; if (typeof v !== 'object') return v; const o = {}; Object.keys(v).forEach(k => { const x = keep(v[k]); if (x !== undefined) o[k] = x; }); return Object.keys(o).length ? o : undefined; };
  const set = (p, v) => {
    const ks = keys(p), last = ks.pop(); let o = db;
    ks.forEach(k => { if (o[k] == null || typeof o[k] !== 'object') o[k] = {}; o = o[k]; });
    const x = keep(v); if (x !== undefined) { o[last] = copy(x); return; }
    delete o[last];
    if (ks.length && !Object.keys(o).length) set(ks.join('/'), null); // an empty branch is gone too
  };
  const calls = [], hooks = {};
  const UrlFetchApp = { fetch(url, o) {
    const p = decodeURIComponent(url.match(/^https:\/\/test-db\.firebaseio\.com\/(.*)\.json\?access_token=tok$/)[1]), body = o.payload && JSON.parse(o.payload);
    calls.push(`${o.method} ${p}`);
    if (hooks.before) hooks.before(o.method, p, body);
    if (hooks.down) return { getResponseCode: () => 503, getContentText: () => 'down' };
    if (o.method === 'put' && (o.headers || {})['if-match'] === 'null_etag' && get(p) !== null) return { getResponseCode: () => 412, getContentText: () => '' };
    if (o.method === 'put') set(p, body);
    if (o.method === 'patch') Object.keys(body).forEach(k => set(p ? `${p}/${k}` : k, body[k]));
    return { getResponseCode: () => 200, getContentText: () => JSON.stringify(o.method === 'get' ? get(p) : body) };
  } };
  const P = Object.assign({ SHEET_ID: 'sheet-123', FIREBASE_DB_URL: 'https://test-db.firebaseio.com' }, props);
  const quiet = { log() {}, error(e) { ctx.errors.push(e); }, warn(m) { ctx.warned.push(m); } };
  const ctx = vm.createContext({
    errors: [], warned: [], console: quiet, UrlFetchApp, SpreadsheetApp: app, GmailApp: { getUserLabelByName: () => ({}), search: () => [] },
    ScriptApp: { getOAuthToken: () => 'tok' },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => P[k] || null, setProperty: (k, v) => { P[k] = String(v); } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Session: { getScriptTimeZone: () => 'America/New_York' },
    Utilities: { getUuid: () => crypto.randomUUID(), formatDate: (d, tz, f) => (f === 'yyyy-MM-dd' ? today : 'Thu 4/1 5:00 PM'),
      DigestAlgorithm: { MD5: 'md5' }, Charset: { UTF_8: 'utf8' }, computeDigest: (a, t) => crypto.createHash(a).update(t).digest(), base64Encode: b => Buffer.from(b).toString('base64') },
  });
  ctx.globalThis = ctx;
  ['Shared.js', 'Code.js', 'Tabs.js', 'Alerts.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f }));
  // A tab by its headings: rows() -> [{Team, ..., Status}], and what a person does to it.
  function tab(name) {
    const sh = ss.getSheetByName(name), heads = () => sh.rows[0], at = h => { const i = heads().indexOf(h); if (i < 0) throw new Error(`${name} has no ${h}`); return i; };
    const rows = () => sh.rows.slice(1).map((r, i) => Object.assign({ r: i + 2 }, ...heads().map((h, j) => ({ [h]: String((r || [])[j] ?? '') }))));
    return {
      sh, rows, find: (h, v) => rows().find(r => r[h] === v),
      type(r, o) { sh.rows[r - 1] = sh.rows[r - 1] || []; Object.keys(o).forEach(h => { sh.rows[r - 1][at(h)] = o[h]; }); return r; },
      add(o) { const r = sh.getLastRow() + 1; return this.type(r, o); },
      copyRow(r) { const to = sh.getLastRow() + 1; sh.rows[to - 1] = sh.rows[r - 1].slice(); return to; },
    };
  }
  return { ctx, ss, tab, db, get, set, calls, hooks, props: P, run: () => ctx.run() };
}
module.exports = { sheetScript };
