// A small stand-in for the database's own rule checker, enough for the rules
// in database.rules.json: does this write pass? Not a replacement for the
// Firebase emulator (tests/*.emulator.mjs).
//   const R = checker(rules);  R.write(tree, updates, auth) -> '' or why not
//   R.read(tree, path, auth) -> true or false
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '../..');
const clone = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
const load = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'database.rules.json'), 'utf8').replace(/^\s*\/\/.*$/gm, '')).rules;
// The rules with what docs/one-home-for-games.md asks for added in.
function withGames(rules) {
  const doc = fs.readFileSync(path.join(ROOT, 'docs/one-home-for-games.md'), 'utf8'), r = clone(rules);
  const part = name => JSON.parse(doc.match(new RegExp('```json ' + name + '\\n([\\s\\S]*?)```'))[1]);
  Object.assign(r.fieldSched, part('fieldSched')); Object.assign(r.fieldSched.slots.$fieldId.$date.$time, part('slots'));
  return r;
}
class Snap {
  constructor(tree, keys) { this.tree = tree; this.keys = keys; }
  get raw() { return this.keys.reduce((x, k) => (x === null || typeof x !== 'object' || x[k] === undefined ? null : x[k]), this.tree); }
  child(p) { return new Snap(this.tree, this.keys.concat(String(p).split('/').filter(Boolean))); }
  parent() { return new Snap(this.tree, this.keys.slice(0, -1)); }
  val() { return this.raw; }
  exists() { const v = this.raw; return v !== null && (typeof v !== 'object' || Object.keys(v).length > 0); }
  isString() { return typeof this.raw === 'string'; } isNumber() { return typeof this.raw === 'number'; } isBoolean() { return typeof this.raw === 'boolean'; }
  hasChildren(ks) { const v = this.raw; return !!v && typeof v === 'object' && (ks || []).every(k => v[k] !== undefined && v[k] !== null); }
}
String.prototype.matches = String.prototype.matches || function (re) { return re.test(this); }; // the rules' own word for it
String.prototype.contains = String.prototype.contains || String.prototype.includes; String.prototype.beginsWith = String.prototype.beginsWith || String.prototype.startsWith;
function checker(rules) {
  const fns = new Map();
  const say = (rule, env) => {
    if (typeof rule === 'boolean') return rule;
    const vars = Object.keys(env), id = rule + vars.join();
    if (!fns.has(id)) fns.set(id, new Function(...vars, `return (${rule});`));
    try { return fns.get(id)(...vars.map(v => env[v])) === true; } catch (e) { return false; } // an error in a rule is a no
  };
  const step = (node, k, vars) => { if (!node) return [null, vars]; if (node[k] !== undefined && k[0] !== '.' && k[0] !== '$') return [node[k], vars]; const w = Object.keys(node).find(x => x[0] === '$'); return w ? [node[w], Object.assign({}, vars, { [w]: k })] : [null, vars]; };
  function read(tree, p, auth) {
    let node = rules, vars = {}; const keys = [], root = new Snap(tree, []);
    for (const k of [null].concat(p.split('/'))) { if (k !== null) { [node, vars] = step(node, k, vars); keys.push(k); } if (node && node['.read'] !== undefined && say(node['.read'], Object.assign({ auth, root, data: new Snap(tree, keys), now: Date.now() }, vars))) return true; if (!node) return false; }
    return false;
  }
  function write(tree, updates, auth) {
    const after = clone(tree) || {};
    Object.keys(updates).forEach(p => { const ks = p.split('/'), last = ks.pop(), x = ks.reduce((y, k) => (y[k] = y[k] && typeof y[k] === 'object' ? y[k] : {}), after); if (updates[p] === null || updates[p] === undefined) delete x[last]; else x[last] = clone(updates[p]); });
    const env = (keys, vars) => Object.assign({ auth, root: new Snap(tree, []), data: new Snap(tree, keys), newData: new Snap(after, keys), now: Date.now() }, vars);
    for (const p of Object.keys(updates)) {
      let node = rules, vars = {}, may = false; const keys = [];
      for (const k of [null].concat(p.split('/'))) {
        if (k !== null) { [node, vars] = step(node, k, vars); keys.push(k); }
        if (!node) break;
        const e = env(keys.slice(), vars);
        if (node['.write'] !== undefined && say(node['.write'], e)) may = true;
        if (e.newData.exists() && node['.validate'] !== undefined && !say(node['.validate'], e)) return `not valid: ${keys.join('/')}`;
      }
      if (!may) return `not allowed: ${p}`;
      const down = (nd, v, ks, vs) => {
        if (v === null || typeof v !== 'object' || !nd) return '';
        for (const k of Object.keys(v)) { const [n2, v2] = step(nd, k, vs), at = ks.concat(k); if (n2 && n2['.validate'] !== undefined && !say(n2['.validate'], env(at, v2))) return `not valid: ${at.join('/')}`; const w = down(n2, v[k], at, v2); if (w) return w; }
        return '';
      };
      const bad = down(node, clone(updates[p]), p.split('/'), vars); if (bad) return bad;
    }
    return '';
  }
  return { read, write };
}
const gateCoach = team => ({ uid: 'gate-' + team, provider: 'password', token: { email: `coach-${team}-gate@lybsballclub.internal` } });
const gatePlayer = team => ({ uid: 'fam-' + team, provider: 'password', token: { email: `player-${team}-gate@lybsballclub.internal` } });
const boardUser = { uid: 'board-1', provider: 'google.com', token: { email: 'board@example.com', email_verified: true } }; // needs boardMembers/board-1: true in the tree
module.exports = { load, withGames, checker, gateCoach, gatePlayer, boardUser };
