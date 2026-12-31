// A stand-in for Google Sheets, close enough to catch what would go wrong in
// the real one: rows past the bottom refuse, a leading apostrophe is a text
// mark that doesn't show, an unmarked = runs as a formula, deleted rows close up.
const assert = require('assert');

function pretendSpreadsheet(id) {
  const tabs = [];
  const text = v => { const t = String(v == null ? '' : v); assert(!/^[=+]/.test(t), 'a formula got in: ' + t); return t.startsWith("'") ? t.slice(1) : t; };
  function Range(sh, r, c, nr, nc) {
    assert(r >= 1 && c >= 1 && nr >= 1 && nc >= 1, `${sh.name}: empty range ${r},${c},${nr},${nc}`);
    assert(r + nr - 1 <= sh.max, `${sh.name}: row ${r + nr - 1} is past the bottom (${sh.max})`);
    const g = {
      getDisplayValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String(((sh.rows[r - 1 + i] || [])[c - 1 + j]) ?? ''))),
      setValues(v) {
        assert(v.length === nr && v.every(row => row.length === nc), `${sh.name}: setValues shape`);
        v.forEach((row, i) => row.forEach((x, j) => { const at = sh.rows[r - 1 + i] = sh.rows[r - 1 + i] || []; at[c - 1 + j] = text(x); }));
        sh.writes += 1; return g;
      },
      setValue(x) { return g.setValues([[x]]); },
      clearContent() { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) if (sh.rows[r - 1 + i]) sh.rows[r - 1 + i][c - 1 + j] = ''; return g; },
      setDataValidation(rule) { sh.lists[c] = rule; return g; },
    };
    ['setFontWeight', 'setBackground', 'setFontColor', 'setWrap', 'setNumberFormat', 'setVerticalAlignment', 'setHorizontalAlignment', 'setFontSize'].forEach(k => { g[k] = () => g; });
    return g;
  }
  function Sheet(name) {
    const sh = { name, rows: [], max: 1000, writes: 0, lists: {}, hidden: [], locks: [] };
    const filled = row => (row || []).some(x => x !== '' && x != null);
    Object.assign(sh, {
      getName: () => sh.name, setName(n) { sh.name = n; return sh; },
      getLastRow: () => { let n = sh.rows.length; while (n && !filled(sh.rows[n - 1])) n--; return n; },
      getLastColumn: () => sh.rows.reduce((n, r) => { let w = (r || []).length; while (w && (r[w - 1] === '' || r[w - 1] == null)) w--; return Math.max(n, w); }, 0),
      getMaxRows: () => sh.max, insertRowsAfter(at, n) { sh.max += n; return sh; },
      getRange: (r, c, nr = 1, nc = 1) => Range(sh, r, c, nr, nc),
      setFrozenRows: () => sh, setColumnWidth: () => sh, setConditionalFormatRules(l) { sh.colors = l; }, hideColumns(c) { sh.hidden.push(c); },
      getProtections: () => sh.locks,
      protect() { const p = { who: ['info', 'someone'], setDescription: () => p, getEditors: () => p.who, removeEditors(x) { p.who = p.who.filter(w => w === 'info' || !x.includes(w)); }, canDomainEdit: () => false, setDomainEdit() {} }; sh.locks.push(p); return p; },
      // what a person does
      del(r) { sh.rows.splice(r - 1, 1); },
    });
    return sh;
  }
  const ss = {
    getSheetByName: n => tabs.find(t => t.name === n) || null,
    insertSheet(n, at) { assert(!ss.getSheetByName(n), 'two tabs called ' + n); const sh = Sheet(n); if (at === 0) tabs.unshift(sh); else tabs.push(sh); return sh; },
    getSheets: () => tabs, drop(n) { tabs.splice(tabs.findIndex(t => t.name === n), 1); },
  };
  const app = {
    openById: x => { assert.strictEqual(x, id, 'opens the Sheet by its id'); return ss; },
    ProtectionType: { SHEET: 'SHEET' },
    newConditionalFormatRule() { const q = {}; ['whenTextContains', 'whenTextStartsWith', 'setFontColor', 'setRanges', 'build'].forEach(k => { q[k] = () => q; }); return q; },
    newDataValidation() { const v = { requireValueInList(l) { v.list = l; return v; }, requireValueInRange(l) { v.range = l; return v; }, setAllowInvalid(b) { v.loose = b; return v; }, build: () => v }; return v; },
  };
  return { ss, app };
}
module.exports = { pretendSpreadsheet };
