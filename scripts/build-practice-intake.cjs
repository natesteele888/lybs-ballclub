#!/usr/bin/env node
// Builds apps-script/practice-intake/Shared.js: the Coaches app's own
// booking rules (js/field-schedule.js) and request reader
// (js/schedule-intake.js), with a small stand-in for the browser so they
// run inside Google Apps Script. Run after changing either file:
//   node scripts/build-practice-intake.cjs
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

const shim = `/* Made by scripts/build-practice-intake.cjs from js/field-schedule.js and
   js/schedule-intake.js. Don't edit this file; edit those and run the build.

   Stand-in for the browser: the database calls go to Firebase over its
   REST API as the account that runs this script (info@), and the page's
   pop-ups do nothing. */
var window = globalThis;
window.window = window;
(function () {
  function token() { return ScriptApp.getOAuthToken(); }
  function base() {
    var u = PropertiesService.getScriptProperties().getProperty('FIREBASE_DB_URL') || '';
    if (!/^https:\\/\\/[a-z0-9-]+(\\.[a-z0-9-]+)*\\.(firebaseio\\.com|firebasedatabase\\.app)\\/?$/.test(u)) throw new Error('Set the FIREBASE_DB_URL script property to the league database address.');
    return u.replace(/\\/$/, '');
  }
  function url(p) { return base() + '/' + String(p || '').replace(/^\\/+|\\/+$/g, '') + '.json?access_token=' + encodeURIComponent(token()); }
  function call(p, method, body) {
    var o = { method: method, muteHttpExceptions: true, contentType: 'application/json' };
    if (body !== undefined) o.payload = JSON.stringify(body);
    var r = UrlFetchApp.fetch(url(p), o), code = r.getResponseCode();
    if (code < 200 || code >= 300) throw new Error('Database ' + method + ' ' + p + ': ' + code + ' ' + r.getContentText().slice(0, 200));
    var t = r.getContentText();
    return t ? JSON.parse(t) : null;
  }
  window.dbGet = function (p) { return Promise.resolve().then(function () { return call(p, 'get'); }); };
  window.dbPut = function (p, v) { return Promise.resolve().then(function () { return call(p, 'put', v); }); };
  window.dbUpdate = function (u) { return Promise.resolve().then(function () { return call('', 'patch', u); }); };
  // This account can write over anything, so a new booking is saved only
  // while the block is still empty (js/field-schedule.js, saveNew).
  window.dbWritesAnywhere = true;
  window.dbCreate = function (p, v) { return Promise.resolve().then(function () {
    var r = UrlFetchApp.fetch(url(p), { method: 'put', muteHttpExceptions: true, contentType: 'application/json', headers: { 'if-match': 'null_etag' }, payload: JSON.stringify(v) }), code = r.getResponseCode();
    if (code === 412) return false;
    if (code < 200 || code >= 300) throw new Error('Database create ' + p + ': ' + code);
    return true;
  }); };
  window.escapeHtml = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  window.uid = function (p) { return (p || '') + Utilities.getUuid().replace(/-/g, '').slice(0, 14); };
  window.todayIso = function () { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'); };
  window.showToast = function () {};
  window.withBusyButton = function (b, fn) { return fn(); };
  window.confirmModal = function () { return Promise.resolve(false); };
  window.openInfoModal = function () {};
})();
`;

const out = [shim, read('js/field-schedule.js'), read('js/schedule-intake.js')].join('\n');
fs.writeFileSync(path.join(root, 'apps-script/practice-intake/Shared.js'), out);
console.log('Wrote apps-script/practice-intake/Shared.js (' + out.length + ' bytes)');
