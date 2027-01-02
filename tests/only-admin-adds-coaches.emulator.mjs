// Emulator check: only an access admin makes a coach (Nathan, Jan 2 2027:
// "Yes, only me"). Every other way in is refused, he still adds coaches both
// ways, and a team's coach still lets a parent in. Made-up accounts only.
//   NODE_PATH=<node_modules> firebase emulators:exec --only database "node tests/only-admin-adds-coaches.emulator.mjs"
import { createRequire } from 'module';
import { readFileSync } from 'fs';
const require = createRequire(process.env.NODE_PATH.split(':')[0] + '/');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { ref, get, set, update } = require('firebase/database');
const env = await initializeTestEnvironment({ projectId: 'demo-ballclub', database: { rules: readFileSync(process.env.RULES || new URL('../database.rules.json', import.meta.url), 'utf8'), host: '127.0.0.1', port: 9000 } });
const key = e => e.replace(/\./g, ',');
const g = (uid, email, v = true) => env.authenticatedContext(uid, { email, email_verified: v, firebase: { sign_in_provider: 'google.com' } }).database();
const gate = (w, t) => env.authenticatedContext(`${w}-${t}`, { email: `${w}-${t}-gate@lybsballclub.internal` }).database();
let n = 0; const ok = async (name, p) => { await p; n++; console.log('PASS ', name); };
for (const T of ['majors-black', 'sb12-navy']) { // a Select team, and one with no old team code
  await env.clearDatabase();
  await env.withSecurityRulesDisabled(async c => { const d = c.database();
    await update(ref(d), { [`access/${T}/coachU`]: 'coach', [`access/${T}/parentU`]: 'parent', 'access/other-team/coachO': 'coach', 'boardMembers/boardU': true, [`accessAdmins/${key('admin@example.com')}`]: true, 'joinCodes/K7PQ3M': T });
  });
  const admin = g('adminU', 'admin@example.com'), coach = g('coachU', 'coach@example.com'), parent = g('parentU', 'par@example.com'), other = g('coachO', 'o@example.com'), board = g('boardU', 'b@example.com'), jo = g('joU', 'jo@example.com'), pat = g('patU', 'pat@example.com');
  const ask = (db, uid, email, rel) => set(ref(db, `joinRequests/${T}/${uid}`), { name: 'Made Up', email, code: 'K7PQ3M', st: 'pending', at: 1, rel });
  const A = `access/${T}/joU`, J = `joinRequests/${T}/joU`, inv = (e, role) => ({ [`invites/${key(e)}/${T}`]: { role }, [`invitesByTeam/${T}/${key(e)}`]: { role, email: e } });
  await ok(`${T}: somebody asks to be a coach`, assertSucceeds(ask(jo, 'joU', 'jo@example.com', 'coach')));
  const who = { 'the team\'s coach': coach, 'a parent': parent, 'another team\'s coach': other, 'the board': board, 'the person asking': jo, 'the old coach code': gate('coach', T), 'the old player code': gate('player', T), 'an admin email nobody confirmed': g('fake', 'admin@example.com', false) };
  for (const [w, db] of Object.entries(who)) {
    await ok(`${T}: ${w} can't make them a coach`, assertFails(set(ref(db, A), 'coach')));
    await ok(`${T}: ${w} can't by clearing the request with it`, assertFails(update(ref(db), { [A]: 'coach', [J]: null })));
    await ok(`${T}: ${w} can't send a coach invite`, assertFails(update(ref(db), inv('jo@example.com', 'coach'))));
    await ok(`${T}: ${w} can't send just one half of it`, assertFails(set(ref(db, `invites/${key('jo@example.com')}/${T}`), { role: 'coach' })));
    await ok(`${T}: ${w} can't turn a parent into a coach`, assertFails(set(ref(db, `access/${T}/parentU`), 'coach')));
    await ok(`${T}: ${w} can't make an admin or a board member`, Promise.all([assertFails(set(ref(db, `accessAdmins/${key('jo@example.com')}`), true)), assertFails(set(ref(db, 'boardMembers/joU'), true))]));
  }
  await ok(`${T}: the coach can't change a parent invite into a coach one`, (async () => {
    await env.withSecurityRulesDisabled(c => update(ref(c.database()), inv('jo@example.com', 'parent')));
    await assertFails(set(ref(coach, `invites/${key('jo@example.com')}/${T}/role`), 'coach')); await assertFails(set(ref(jo, A), 'coach'));
    await env.withSecurityRulesDisabled(c => update(ref(c.database()), { [`invites/${key('jo@example.com')}`]: null, [`invitesByTeam/${T}/${key('jo@example.com')}`]: null }));
  })());
  await ok(`${T}: the admin says yes to the same request`, assertSucceeds(set(ref(admin, A), 'coach')));
  await ok(`${T}: and can take it away`, assertSucceeds(set(ref(admin, A), null)));
  await ok(`${T}: the admin adds a coach by email, and it opens for that email only`, (async () => {
    await assertSucceeds(update(ref(admin), inv('jo@example.com', 'coach')));
    await assertFails(set(ref(pat, `access/${T}/patU`), 'coach')); await assertSucceeds(set(ref(jo, A), 'coach'));
  })());
  await ok(`${T}: a parent asks`, assertSucceeds(ask(pat, 'patU', 'pat@example.com', 'parent')));
  await ok(`${T}: the coach can't let a parent in as a coach`, assertFails(set(ref(coach, `access/${T}/patU`), 'coach')));
  await ok(`${T}: the coach lets the parent in`, assertSucceeds(update(ref(coach), { [`access/${T}/patU`]: 'parent', [`joinRequests/${T}/patU`]: null })));
  await ok(`${T}: the coach takes the parent off`, assertSucceeds(set(ref(coach, `access/${T}/patU`), null)));
}
await env.cleanup(); console.log(`${n} checks passed`);
