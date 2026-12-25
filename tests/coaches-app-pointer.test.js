// Run: node tests/coaches-app-pointer.test.js
// A T-ball or softball coach who signs in to LYBS Select (index.html), which
// only knows the registry's baseball teams, is pointed to LYBS Coaches, and
// nobody else is. Loads the real js/access-control.js with a made-up store.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '../js/access-control.js'), 'utf8');

async function signIn(db, user) {
  const el = { textContent: '', innerHTML: '' }, login = { classList: { contains: () => false, add() {}, remove() {} } };
  let entered = '';
  const at = p => p.split('/').reduce((o, k) => (o == null ? null : o[k]), db);
  const win = {
    TEAM_REGISTRY: { teams: { 'majors-blue': { name: 'Majors Blue' } } }, TeamConfig: { load: async () => ({}), peek: async () => ({}) },
    Identity: { setSession: () => ({}) }, onIdentityReady: id => { entered = id; },
    dbGet: async p => { const v = at(p); return v === undefined ? null : v; }, dbPut: async () => {}, dbUpdate: async () => {},
    accessPath: (t, u) => `access/${t}/${u}`, boardMemberPath: u => `boardMembers/${u}`, personPath: u => `people/${u}`,
    invitePath: (k, t) => `invites/${k}/${t}`, inviteByTeamPath: (t, k) => `invitesByTeam/${t}/${k}`, accessEmailKey: e => e.replace(/\./g, ','),
    googleAuth: { onReady() {}, getIdToken: async () => 't', currentUser: () => user },
    escapeHtml: s => String(s).replace(/</g, '&lt;'),
  };
  win.window = win;
  const ctx = Object.assign(win, { console, Promise, Date, setTimeout, clearTimeout, navigator: { onLine: true }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    document: { getElementById: id => (id === 'loginError' ? el : id === 'loginScreen' ? login : null) } });
  vm.runInContext(src, vm.createContext(ctx));
  await win.AccessControl.handleSignedInUser(user);
  return { says: el.innerHTML || el.textContent, entered };
}
(async () => {
  const fieldSched = { teams: { 'passios-tball-1': { 'tb-red': { name: 'T-Ball Red' } }, 'marshall-lower': { 'majors-blue': { name: 'Majors Blue' } } } };
  const user = { uid: 'u1', email: 'pat.sample@example.com', name: 'Pat Sample' };
  let r = await signIn({ fieldSched, access: { 'tb-red': { u1: 'coach' } } }, user);
  assert.ok(/T-Ball Red is in the LYBS Coaches app/.test(r.says) && /schedule\.html/.test(r.says) && !r.entered, r.says);
  r = await signIn({ fieldSched, access: {}, invites: { 'pat,sample@example,com': { 'tb-red': { role: 'coach' } } } }, user);
  assert.ok(/T-Ball Red/.test(r.says), 'an invite not opened yet counts too');
  r = await signIn({ fieldSched, access: {} }, user);
  assert.ok(/no team has invited you yet/.test(r.says), 'someone with no team still gets the old message');
  r = await signIn({ fieldSched, access: { 'majors-blue': { u1: 'coach' }, 'tb-red': { u1: 'coach' } } }, user);
  assert.strictEqual(r.entered, 'majors-blue', 'a coach with a team here goes straight in');
  console.log('coaches-app-pointer: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
