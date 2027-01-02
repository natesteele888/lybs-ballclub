// Emulator check for families who sign in for a walk-up song (js/family-songs.js;
// familySongs, teamFamilies kids, joinRequests "for", songFiles and the access
// rule in database.rules.json). Same setup as family-rules.emulator.mjs:
//   NODE_PATH=<node_modules> firebase emulators:exec --only database "node tests/family-songs-rules.emulator.mjs"
// Proves: a team code alone opens nothing; only that team's coach (or the access
// admin) ties a family to a kid; a family then sees and asks for that kid's songs
// and nothing else; and no coach can make a coach. Made-up names only.
import { createRequire } from 'module';
import { readFileSync } from 'fs';
const require = createRequire(process.env.NODE_PATH.split(':')[0] + '/');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { ref, get, set, update } = require('firebase/database');
const env = await initializeTestEnvironment({ projectId: 'demo-ballclub', database: { rules: readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8'), host: '127.0.0.1', port: 9000 } });
await env.clearDatabase();

const A = 'minors-blue', B = 'majors-blue', CODE = 'KNGHT7', F = 'fieldSched';
const seed = x => env.withSecurityRulesDisabled(c => update(ref(c.database()), x));
await seed({
  [`access/${A}/coachA`]: 'coach', [`access/${B}/coachB`]: 'coach', [`access/${A}/oldParent`]: 'parent', 'boardMembers/boardU': true, 'accessAdmins/admin@example,com': true,
  [`joinCodes/${CODE}`]: A, [`joinCodesByTeam/${A}`]: CODE,
  [`teams/${A}/roster`]: [{ id: 'k1', name: 'Milo Finch', number: '3', email: 'home@example.com' }, { id: 'k2', name: 'Ozzie Harrow', number: '5' }], [`teams/${A}/walkupSongs/k1`]: { title: 'Rally Cap' },
  [`familySongs/${A}/otherFam/r0`]: { pid: 'k1', kind: 'link', link: 'https://example.com/a', title: 'Night Game', start: 0, st: 'pending', at: 'x', by: 'Pat Lark' }, [`teamFamilies/${A}/otherFam`]: { name: 'Pat Lark', player: 'Milo', kids: { k1: { player: 'Milo', num: '3' } } },
  [`songFiles/${A}/f0`]: { type: 'audio/mpeg', size: 3, data: 'AAAA' }, 'walkupLibrary/t1': { title: 'Dugout Stomp', type: 'audio/mpeg' },
  [`${F}/slots/mcnally/2027-05-18/1730`]: { team: A, kind: 'game' }, [`${F}/requests/mcnally/q1`]: { from: A }, 'people/coachA': { name: 'Coach', email: 'coach@example.com' }, [`gameDay/${A}/names/k1/say`]: 'My-low',
});
const google = (uid, email) => env.authenticatedContext(uid, { email, email_verified: true, firebase: { sign_in_provider: 'google.com' } }).database();
const fam = google('famU', 'robin@example.com'), fam2 = google('fam2', 'lee@example.com'), admin = google('adminU', 'admin@example.com');
const coachA = google('coachA', 'coach@example.com'), coachB = google('coachB', 'b@example.com'), board = google('boardU', 'board@example.com'), anon = env.unauthenticatedContext().database();
const unverified = env.authenticatedContext('unvU', { email: 'un@example.com', email_verified: false, firebase: { sign_in_provider: 'password' } }).database();
let n = 0; const ok = async (name, p) => { try { await p; } catch (e) { console.log('FAIL ', name); throw e; } n++; console.log('PASS ', name); };
const yes = (name, p) => ok(name, assertSucceeds(p)), no = (name, p) => ok(name, assertFails(p));
const read = (db, p) => get(ref(db, p)), put = (db, p, v) => set(ref(db, p), v), up = (db, x) => update(ref(db), x);

// What no family may ever read.
const PRIVATE = [`teams/${A}`, `teams/${A}/roster`, `teams/${A}/roster/0/name`, `teams/${A}/walkupSongs`, `teams/${A}/songRequests`, `teamFamilies/${A}`, `teamFamilies/${A}/otherFam`, `familySongs/${A}`, `familySongs/${A}/otherFam`, `familySongs/${B}`,
  `joinRequests/${A}`, `joinRequests/${A}/otherFam`, `joinCodesByTeam/${A}`, 'joinCodes', `access/${A}`, 'people', 'people/coachA', `invitesByTeam/${A}`, `songFiles/${A}`, `songFiles/${A}/f0`, `gameDay/${A}`, `gameDay/${A}/names/k1`,
  `${F}/slots`, `${F}/slots/mcnally`, `${F}/requests`, `${F}/requests/mcnally`, `${F}/log`, `${F}/nights`, `homePractice/${A}`, `familyHome/${A}/otherFam`, `teamFeed/${A}/posts`];
const shut = async (who, db) => { for (const p of PRIVATE) await no(`${who} cannot read ${p}`, read(db, p)); };
const ask = (o, email) => Object.assign({ name: 'Robin Harrow', email: email || 'robin@example.com', code: CODE, st: 'pending', at: 1, rel: 'parent', for: 'songs', player: 'Ozzie', note: '#5' }, o);
const song = o => Object.assign({ pid: 'k2', kind: 'library', lib: 't1', title: 'Dugout Stomp', start: 12, st: 'pending', at: '2027-05-18T12:00:00Z', by: 'Robin Harrow' }, o);
const S = `familySongs/${A}/famU`, TF = `teamFamilies/${A}/famU`, kid = { [`${TF}/name`]: 'Robin Harrow', [`${TF}/player`]: 'Ozzie', [`${TF}/kids/k2`]: { player: 'Ozzie', num: '5' }, [`joinRequests/${A}/famU`]: null };

// 1. Signed in with the team code, and not let in
await yes('a family looks up the code they were given', read(fam, `joinCodes/${CODE}`));
await shut('a family with only the code', fam);
await no('they cannot ask for a song yet', put(fam, `${S}/r1`, song()));
await no('they cannot add a song file yet', put(fam, `songFiles/${A}/f1`, { type: 'audio/mpeg', size: 3, data: 'AAAA' }));
await no('the coach cannot let in somebody who never asked', up(coachA, Object.assign({}, kid, { [`joinRequests/${A}/famU`]: null })));
await no('an unverified email cannot ask', put(unverified, `joinRequests/${A}/unvU`, ask({}, 'un@example.com')));
await no('a wrong code cannot ask', put(fam, `joinRequests/${A}/famU`, ask({ code: 'ZZZZZ2' })));
await yes('they ask the coach', put(fam, `joinRequests/${A}/famU`, ask()));
await yes('they see their own ask', read(fam, `joinRequests/${A}/famU`));
await shut('a waiting family', fam);
await no('they cannot let themselves in', up(fam, kid));
await no('they cannot give themselves a kid', put(fam, `${TF}/kids/k2`, { player: 'Ozzie', num: '5' }));
await no('they cannot give themselves the team', put(fam, `access/${A}/famU`, 'parent'));

// 2. Who lets them in
await no('another team’s coach cannot', up(coachB, kid));
await no('another family cannot', up(fam2, kid));
await no('the board cannot: it’s the coach’s call', up(board, kid));
await no('their own coach cannot open the whole team to them by mistake', up(coachA, { [`access/${A}/famU`]: 'parent', [`joinRequests/${A}/famU`]: null }));
await no('nor tie them to a full name', put(coachA, `${TF}`, { name: 'Robin Harrow', player: 'Ozzie', kids: { k2: { player: 'Ozzie Harrow', num: '5' } } }));
await no('nor leave anything extra there', put(coachA, `${TF}`, { name: 'Robin Harrow', player: 'Ozzie', kids: { k2: { player: 'Ozzie', num: '5', email: 'x@example.com' } } }));
await yes('their own team’s coach lets them in', up(coachA, kid));

// 3. In: their own kid and nothing else
await yes('they see which kid is theirs', read(fam, TF));
await yes('they see their own songs', read(fam, S));
await yes('they hear the league’s songs', read(fam, 'walkupLibrary'));
await shut('a family that’s in', fam);
await yes('they ask for a song', put(fam, `${S}/r1`, song()));
await yes('and for one that says the name already, from a file', up(fam, { [`songFiles/${A}/f1`]: { type: 'audio/mpeg', size: 3, data: 'AAAA' } }).then(() => put(fam, `${S}/r2`, song({ kind: 'upload', lib: null, file: 'f1', says: true }))));
await no('they cannot read the file back', read(fam, `songFiles/${A}/f1`));
await no('nor write over a file', put(fam, `songFiles/${A}/f0`, { type: 'audio/mpeg', size: 3, data: 'BBBB' }));
await no('nor take one down', put(fam, `songFiles/${A}/f1`, null));
await no('nor add one to another team', put(fam, `songFiles/${B}/f9`, { type: 'audio/mpeg', size: 3, data: 'AAAA' }));
await no('not for another kid', put(fam, `${S}/r3`, song({ pid: 'k1' })));
await no('not on another team', put(fam, `familySongs/${B}/famU/r3`, song()));
await no('not in another family’s name', put(fam, `familySongs/${A}/otherFam/r3`, song({ pid: 'k1' })));
await no('not already OKed', put(fam, `${S}/r3`, song({ st: 'approved' })));
await no('not with the coach’s note filled in', put(fam, `${S}/r3`, song({ note: 'Yes!' })));
await no('not with anything extra', put(fam, `${S}/r3`, song({ phone: '1' })));
await no('not a link that isn’t a web page', put(fam, `${S}/r3`, song({ kind: 'link', link: 'javascript:alert(1)' })));
await no('they cannot OK their own', put(fam, `${S}/r1/st`, 'approved'));
await no('nor change it after', put(fam, `${S}/r1/title`, 'Something else'));
await no('nor set the kid’s song', put(fam, `teams/${A}/walkupSongs/k2`, { title: 'x' }));
await no('nor use LYBS Select’s way in', put(fam, `teams/${A}/songRequests/r9`, song()));
await no('nor change which kid is theirs', put(fam, `${TF}/kids/k1`, { player: 'Milo', num: '3' }));
await no('nor change the roster', put(fam, `teams/${A}/roster/0/name`, 'x'));

// 4. The coach answers
await yes('the coach sees the team’s asks', read(coachA, `familySongs/${A}`));
await yes('and who’s in', read(coachA, `teamFamilies/${A}`));
await no('another coach sees neither the asks', read(coachB, `familySongs/${A}`));
await no('nor who’s in', read(coachB, `teamFamilies/${A}`));
await no('the board doesn’t see the asks', read(board, `familySongs/${A}`));
await yes('the coach says yes', up(coachA, { [`${S}/r1/st`]: 'approved', [`${S}/r1/decidedAt`]: 'x', [`teams/${A}/walkupSongs/k2`]: { kind: 'library', lib: 't1', title: 'Dugout Stomp', start: 12 } }));
await yes('or no, with a word why', up(coachA, { [`${S}/r2/st`]: 'declined', [`${S}/r2/decidedAt`]: 'x', [`${S}/r2/note`]: 'Needs the clean version' }));
await no('a coach cannot move an ask to another kid', put(coachA, `${S}/r1/pid`, 'k1').then(() => read(coachA, `${S}/r1`)).then(s => { if (s.val().pid === 'k1') return; throw Object.assign(new Error('PERMISSION_DENIED'), { code: 'PERMISSION_DENIED' }); }));
await no('a coach cannot make up an ask from a family', put(coachA, `${S}/r8`, song()));
await no('another coach cannot answer', put(coachB, `${S}/r1/st`, 'declined'));

// 5. A second kid, and leaving
await yes('the family asks about a second kid', put(fam, `joinRequests/${A}/famU`, ask({ player: 'Milo', note: '#3' })));
await yes('the coach adds them', up(coachA, { [`${TF}/kids/k1`]: { player: 'Milo', num: '3' }, [`joinRequests/${A}/famU`]: null }));
await yes('now they can ask for that kid too', put(fam, `${S}/r4`, song({ pid: 'k1' })));
await no('another team’s coach cannot remove them', put(coachB, TF, null));
await no('another family cannot remove them', put(fam2, TF, null));
await yes('the coach takes one kid off', put(coachA, `${TF}/kids/k1`, null));
await no('and that kid is closed to them again', put(fam, `${S}/r5`, song({ pid: 'k1' })));
await yes('the coach removes the family', put(coachA, TF, null));
await no('their songs page is closed', read(fam, S));
await no('and so is asking', put(fam, `${S}/r6`, song()));
await no('the coach cannot put them back without a new ask', up(coachA, kid));
await shut('a family that was removed', fam);

// 6. Only the access admin makes coaches ("only admin can add and remove and I am the admin")
await yes('somebody asks to join as a coach', put(fam2, `joinRequests/${A}/fam2`, ask({ rel: 'coach', for: null, player: null, note: null }, 'lee@example.com')));
await no('a coach cannot make them a coach', up(coachA, { [`access/${A}/fam2`]: 'coach', [`joinRequests/${A}/fam2`]: null }));
await no('nor with an invite', up(coachA, { [`invites/lee@example,com/${A}`]: { role: 'coach', by: 'x' } }));
await no('the board cannot', up(board, { [`access/${A}/fam2`]: 'coach' }));
await yes('Let in from that ask gives one kid’s songs, nothing more', up(coachA, { [`teamFamilies/${A}/fam2`]: { name: 'Lee', player: 'Milo', kids: { k1: { player: 'Milo', num: '3' } } }, [`joinRequests/${A}/fam2`]: null }));
await shut('somebody who asked to be a coach', fam2);
await yes('they ask as a coach again', put(fam2, `joinRequests/${A}/fam2`, ask({ rel: 'coach', for: null, player: null, note: null }, 'lee@example.com')));
await yes('the access admin makes them a coach', put(admin, `access/${A}/fam2`, 'coach'));
await yes('the board still links a parent LYBS Select already let in', put(board, `teamFamilies/${A}/oldParent`, { player: 'Milo', name: 'Jamie' }));

// 7. Signed out
await shut('signed out', anon); await no('signed out cannot hear the league’s songs', read(anon, 'walkupLibrary')); await no('nor look up a code', read(anon, `joinCodes/${CODE}`));
console.log(`family-songs-rules: ${n} passed`);
await env.cleanup(); process.exit(0);
