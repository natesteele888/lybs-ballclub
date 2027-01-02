// Emulator check for the family side's rules (joinCodes, joinRequests,
// teamFeed, team alerts, RSVP, leagueAlerts, family push sign-ups in
// database.rules.json). Same setup as field-schedule-rules.emulator.mjs:
//   NODE_PATH=<node_modules> firebase emulators:exec --only database "node tests/family-rules.emulator.mjs"
// Proves the promises the family side makes: a team code alone gets nobody
// in, only that team's coach or the board lets a family in, nobody outside
// the team sees its feed, and a family's post stays hidden until the coach
// says yes. Made-up teams and accounts only.
import { createRequire } from 'module';
import { readFileSync } from 'fs';
const require = createRequire(process.env.NODE_PATH.split(':')[0] + '/');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { ref, get, set, update, remove } = require('firebase/database');

const env = await initializeTestEnvironment({
  projectId: 'demo-ballclub',
  database: { rules: readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8'), host: '127.0.0.1', port: 9000 },
});
const A = 'majors-black', B = 'minors-blue';
const CODE = 'K7PQ3M', CODE_B = 'H4WX9N';
await env.withSecurityRulesDisabled(async c => {
  const db = c.database();
  await set(ref(db, `access/${A}/coachA`), 'coach');
  await set(ref(db, `access/${A}/parentA`), 'parent');
  await set(ref(db, `access/${B}/coachB`), 'coach');
  await set(ref(db, `boardMembers/boardU`), true);
  await set(ref(db, `joinCodes/${CODE_B}`), B);
  await set(ref(db, `joinCodesByTeam/${B}`), CODE_B);
});
const google = (uid, email) => env.authenticatedContext(uid, { email, email_verified: true, firebase: { sign_in_provider: 'google.com' } }).database();
const as = uid => env.authenticatedContext(uid).database();
const coachA = as('coachA'), coachB = as('coachB'), parentA = as('parentA'), board = as('boardU');
const gateA = env.authenticatedContext('gateA', { email: `coach-${A}-gate@lybsballclub.internal` }).database();
const playerGateA = env.authenticatedContext('gatePA', { email: `player-${A}-gate@lybsballclub.internal` }).database();
const fam = google('famU', 'pat@example.com'), fam2 = google('fam2', 'lee@example.com');
const anon = env.unauthenticatedContext().database();
let n = 0; const ok = async (name, p) => { await p; n++; console.log('PASS ', name); };
const reqRec = (code, email) => ({ name: 'Pat Example', email, code, st: 'pending', at: 1, player: 'Sam' });

// team codes
await ok('coach A makes a team code', assertSucceeds(update(ref(coachA), { [`joinCodes/${CODE}`]: A, [`joinCodesByTeam/${A}`]: CODE })));
await ok('coach B cannot take over A\'s code', assertFails(set(ref(coachB, `joinCodes/${CODE}`), B)));
await ok('coach B cannot make a code that points at A', assertFails(set(ref(coachB, 'joinCodes/ZZZZZ2'), A)));
await ok('a bad code shape is refused', assertFails(set(ref(coachA, 'joinCodes/abc'), A)));
await ok('a signed-in family looks up one code', assertSucceeds(get(ref(fam, `joinCodes/${CODE}`))));
await ok('nobody can list every code', assertFails(get(ref(fam, 'joinCodes'))));
await ok('signed-out cannot look up a code', assertFails(get(ref(anon, `joinCodes/${CODE}`))));
await ok('a family cannot see which code a team has', assertFails(get(ref(fam, `joinCodesByTeam/${A}`))));

// asking to join
await ok('a family asks to join with the right code', assertSucceeds(set(ref(fam, `joinRequests/${A}/famU`), reqRec(CODE, 'pat@example.com'))));
await ok('a wrong code is refused', assertFails(set(ref(fam2, `joinRequests/${A}/fam2`), reqRec(CODE_B, 'lee@example.com'))));
await ok('another team\'s code does not open this team', assertFails(set(ref(fam2, `joinRequests/${A}/fam2`), reqRec('QQQQQ2', 'lee@example.com'))));
await ok('a family cannot ask in someone else\'s email', assertFails(set(ref(fam2, `joinRequests/${A}/fam2`), reqRec(CODE, 'pat@example.com'))));
await ok('a family cannot ask in someone else\'s name', assertFails(set(ref(fam2, `joinRequests/${A}/famU`), reqRec(CODE, 'lee@example.com'))));
await ok('a family cannot mark itself let in', assertFails(set(ref(fam, `joinRequests/${A}/famU/st`), 'approved')));
await ok('a family cannot grant itself access', assertFails(set(ref(fam, `access/${A}/famU`), 'parent')));
await ok('a waiting family reads its own request', assertSucceeds(get(ref(fam, `joinRequests/${A}/famU`))));
await ok('a waiting family cannot read the waiting list', assertFails(get(ref(fam, `joinRequests/${A}`))));
await ok('a waiting family cannot read the team', assertFails(get(ref(fam, `teams/${A}`))));
await ok('a waiting family cannot read the feed', assertFails(get(ref(fam, `teamFeed/${A}/posts`))));
await ok('the coach reads the waiting list', assertSucceeds(get(ref(coachA, `joinRequests/${A}`))));
await ok('another team\'s coach cannot', assertFails(get(ref(coachB, `joinRequests/${A}`))));
await ok('another team\'s coach cannot let them in', assertFails(update(ref(coachB), { [`access/${A}/famU`]: 'parent', [`joinRequests/${A}/famU`]: null })));
await ok('a parent cannot let them in', assertFails(set(ref(parentA, `access/${A}/famU`), 'parent')));
await ok('the coach cannot make them a coach this way', assertFails(set(ref(coachA, `access/${A}/famU`), 'coach')));
await ok('the coach lets them in', assertSucceeds(update(ref(coachA), { [`access/${A}/famU`]: 'parent', [`joinRequests/${A}/famU`]: null })));
await ok('now the family reads the team', assertSucceeds(get(ref(fam, `teams/${A}`))));
await ok('an approved family cannot ask again', assertFails(set(ref(fam, `joinRequests/${A}/famU`), reqRec(CODE, 'pat@example.com'))));
await ok('the coach cannot let in someone who never asked', assertFails(set(ref(coachA, `access/${A}/nobody`), 'parent')));

// Team Schedule page (Dec 9): a request says who they are to the team,
// and someone who asks as a coach waits for the access admin.
const asst = google('asstU', 'jo@example.com');
await ok('a request can say Player, Parent, Family or Coach', assertSucceeds(set(ref(asst, `joinRequests/${A}/asstU`), Object.assign(reqRec(CODE, 'jo@example.com'), { rel: 'coach' }))));
await ok('any other relationship is refused', assertFails(set(ref(asst, `joinRequests/${A}/asstU/rel`), 'owner')));
await ok('another team\'s coach cannot make them a coach', assertFails(update(ref(coachB), { [`access/${A}/asstU`]: 'coach', [`joinRequests/${A}/asstU`]: null })));
// Since Jan 2 2027 a coach can't: "only admin can add and remove and I am the admin".
await ok('the coach cannot let an assistant in as a coach', assertFails(update(ref(gateA), { [`access/${A}/asstU`]: 'coach', [`joinRequests/${A}/asstU`]: null })));
await env.withSecurityRulesDisabled(c => set(ref(c.database(), 'accessAdmins/admin@example,com'), true));
await ok('the access admin can', assertSucceeds(update(ref(google('adminU', 'admin@example.com')), { [`access/${A}/asstU`]: 'coach' })));
await env.withSecurityRulesDisabled(c => set(ref(c.database(), `joinRequests/${A}/asstU`), null));
await ok('the new coach reads the waiting list', assertSucceeds(get(ref(asst, `joinRequests/${A}`))));

await ok('a second family asks', assertSucceeds(set(ref(fam2, `joinRequests/${A}/fam2`), reqRec(CODE, 'lee@example.com'))));
await ok('the coach says not now, with a reason', assertSucceeds(set(ref(coachA, `joinRequests/${A}/fam2`), Object.assign(reqRec(CODE, 'lee@example.com'), { st: 'declined', why: 'Wrong team', by: 'Coach A' }))));
await ok('the coach cannot sneak in extra fields', assertFails(set(ref(coachA, `joinRequests/${A}/fam2/extra`), 'x')));
await ok('the family clears it and asks again', assertSucceeds(set(ref(fam2, `joinRequests/${A}/fam2`), reqRec(CODE, 'lee@example.com'))));
// Only the coach or an access admin lets people in (Nathan, Dec 17).
await env.withSecurityRulesDisabled(c => set(ref(c.database(), 'accessAdmins/admin@example,com'), true));
const admin = google('adminU', 'admin@example.com');
await ok('the board alone cannot let a family in', assertFails(update(ref(board), { [`access/${A}/fam2`]: 'parent', [`joinRequests/${A}/fam2`]: null })));
await ok('an access admin can', assertSucceeds(set(ref(admin, `access/${A}/fam2`), 'parent')));
await ok('and the coach clears the request', assertSucceeds(set(ref(coachA, `joinRequests/${A}/fam2`), null)));

// team feed
const pend = { uid: 'famU', by: 'Pat Example', kind: 'shout', text: 'Great game!', st: 'pending', at: 2 };
await ok('a family sends a post for the coach to see', assertSucceeds(update(ref(fam), { [`teamFeed/${A}/queue/p1`]: pend, [`teamFeed/${A}/mine/famU/p1`]: true })));
await ok('a family cannot post straight to the feed', assertFails(set(ref(fam, `teamFeed/${A}/posts/p9`), { kind: 'shout', by: 'Pat', at: 1, ok: 1 })));
await ok('a family cannot post in someone else\'s name', assertFails(set(ref(fam, `teamFeed/${A}/queue/p2`), Object.assign({}, pend, { uid: 'fam2' }))));
await ok('the shared player code cannot post (no name on it)', assertFails(set(ref(playerGateA, `teamFeed/${A}/queue/p3`), Object.assign({}, pend, { uid: 'gatePA' }))));
await ok('another family on the team cannot see a waiting post', assertFails(get(ref(parentA, `teamFeed/${A}/queue/p1`))));
await ok('the family sees its own waiting post', assertSucceeds(get(ref(fam, `teamFeed/${A}/queue/p1`))));
await ok('a family cannot approve its own post', assertFails(set(ref(fam, `teamFeed/${A}/queue/p1/st`), 'approved')));
await ok('the coach sees the waiting list', assertSucceeds(get(ref(coachA, `teamFeed/${A}/queue`))));
await ok('the coach posts it', assertSucceeds(update(ref(coachA), {
  [`teamFeed/${A}/posts/p1`]: { kind: 'shout', text: 'Great game!', by: 'Pat Example', uid: 'famU', at: 2, ok: 3, okBy: 'Coach A', photo: false },
  [`teamFeed/${A}/queue/p1`]: null, [`teamFeed/${A}/mine/famU/p1`]: null,
})));
await ok('the team reads the feed', assertSucceeds(get(ref(parentA, `teamFeed/${A}/posts`))));
await ok('the shared player code reads the feed', assertSucceeds(get(ref(playerGateA, `teamFeed/${A}/posts`))));
await ok('another team cannot read it', assertFails(get(ref(coachB, `teamFeed/${A}/posts`))));
await ok('signed-out cannot read it', assertFails(get(ref(anon, `teamFeed/${A}/posts`))));
await ok('a photo that is not an image is refused', assertFails(set(ref(coachA, `teamFeed/${A}/photos/p5`), { type: 'text/html', data: '<b>', w: 1, h: 1 })));
await ok('the gate coach takes a post down', assertSucceeds(update(ref(gateA), { [`teamFeed/${A}/posts/p1`]: null, [`teamFeed/${A}/photos/p1`]: null })));
await ok('a family takes back its waiting post', assertSucceeds(update(ref(fam), { [`teamFeed/${A}/queue/p7`]: pend, [`teamFeed/${A}/mine/famU/p7`]: true })
  .then(() => update(ref(fam), { [`teamFeed/${A}/queue/p7`]: null, [`teamFeed/${A}/mine/famU/p7`]: null }))));

// team alerts and RSVP
const alert = { kind: 'cancel', title: 'Practice cancelled', text: 'Field is wet.', at: 4, by: 'Coach A' };
await ok('the coach tells the team', assertSucceeds(set(ref(coachA, `teams/${A}/alerts/a1`), alert)));
await ok('a family cannot send a team alert', assertFails(set(ref(fam, `teams/${A}/alerts/a2`), alert)));
await ok('another coach cannot alert this team', assertFails(set(ref(coachB, `teams/${A}/alerts/a3`), alert)));
await ok('an unknown alert kind is refused', assertFails(set(ref(coachA, `teams/${A}/alerts/a4`), Object.assign({}, alert, { kind: 'pay' }))));
await ok('the board tells every team', assertSucceeds(set(ref(board, 'leagueAlerts/l1'), Object.assign({}, alert, { kind: 'weather' }))));
await ok('a coach cannot tell every team', assertFails(set(ref(coachA, 'leagueAlerts/l2'), alert)));
await ok('the board alerts one division', assertSucceeds(set(ref(board, 'leagueAlerts/l3'), Object.assign({}, alert, { to: 'div', toId: '10U Softball', toName: '10U Softball' }))));
await ok('a field alert needs which field', assertFails(set(ref(board, 'leagueAlerts/l4'), Object.assign({}, alert, { to: 'field' }))));
await ok('no other audience kinds', assertFails(set(ref(board, 'leagueAlerts/l5'), Object.assign({}, alert, { to: 'everyone', toId: 'x' }))));
await ok('a coach cannot alert a division', assertFails(set(ref(coachA, 'leagueAlerts/l6'), Object.assign({}, alert, { to: 'div', toId: '10U Softball' }))));
await ok('a family reads league alerts', assertSucceeds(get(ref(fam, 'leagueAlerts'))));
await ok('signed-out cannot', assertFails(get(ref(anon, 'leagueAlerts'))));
await ok('a family says going', assertSucceeds(set(ref(fam, `teams/${A}/rsvp/g-1/Pat Example`), { a: 'in', n: 'Pat Example', at: 5 })));
await ok('the shared player code says going', assertSucceeds(set(ref(playerGateA, `teams/${A}/rsvp/g-1/Lee Sample`), { a: 'out', n: 'Lee Sample', at: 5 })));
await ok('a family says going but needs a ride', assertSucceeds(set(ref(fam, `teams/${A}/rsvp/g-1/Pat Example`), { a: 'ride', n: 'Pat Example', at: 6 })));
await ok('an answer other than in/out/ride is refused', assertFails(set(ref(fam, `teams/${A}/rsvp/g-1/Pat Example`), { a: 'maybe', n: 'Pat Example', at: 5 })));
await ok('another team cannot answer for this team', assertFails(set(ref(coachB, `teams/${A}/rsvp/g-1/X`), { a: 'in', n: 'X', at: 5 })));

// ride offers
const ride = { n: 'Pat Example', by: 'Lee Sample', at: 7 };
await ok('another family on the team offers a ride', assertSucceeds(set(ref(playerGateA, `teams/${A}/rides/g-1/Pat Example`), ride)));
await ok('the family says yes to the ride', assertSucceeds(set(ref(fam, `teams/${A}/rides/g-1/Pat Example/ok`), true)));
await ok('a rider cannot drive themselves', assertFails(set(ref(fam, `teams/${A}/rides/g-2/Pat Example`), { n: 'Pat Example', by: 'Pat Example', at: 7 })));
await ok('ok is only true', assertFails(set(ref(fam, `teams/${A}/rides/g-1/Pat Example/ok`), 'yes')));
await ok('another team cannot see ride requests', assertFails(get(ref(coachB, `teams/${A}/rides`))));
await ok('another team cannot offer a ride', assertFails(set(ref(coachB, `teams/${A}/rides/g-3/Pat Example`), ride)));
await ok('a ride is taken back', assertSucceeds(set(ref(fam, `teams/${A}/rides/g-1/Pat Example`), null)));
const drv = (seats) => ({ n: 'Sam Driver', seats, at: 8 });
for (const n of [1, 2, 3, 4]) await ok(`a family offers ${n} seat(s)`, assertSucceeds(set(ref(playerGateA, `teams/${A}/drivers/g-1/Sam Driver`), drv(n))));
for (const n of [0, 5, 2.5, '2']) await ok(`seats of ${JSON.stringify(n)} refused`, assertFails(set(ref(playerGateA, `teams/${A}/drivers/g-1/Sam Driver`), drv(n))));
await ok('a driver record needs a name', assertFails(set(ref(playerGateA, `teams/${A}/drivers/g-1/Sam Driver`), { n: '', seats: 2, at: 8 })));
await ok('a driver record takes nothing extra', assertFails(set(ref(playerGateA, `teams/${A}/drivers/g-1/Sam Driver`), Object.assign(drv(2), { phone: 'x' }))));
await ok('another team cannot see drivers', assertFails(get(ref(coachB, `teams/${A}/drivers`))));
await ok('another team cannot add a driver', assertFails(set(ref(coachB, `teams/${A}/drivers/g-1/Sam Driver`), drv(2))));
await ok('a driver stops driving', assertSucceeds(set(ref(playerGateA, `teams/${A}/drivers/g-1/Sam Driver`), null)));

// field photos
const pic = 'data:image/jpeg;base64,/9j/';
await ok('the board sets a field photo', assertSucceeds(set(ref(board, 'fieldSched/photos/fitz-softball'), pic)));
await ok('a coach cannot', assertFails(set(ref(coachA, 'fieldSched/photos/fitz-softball'), pic)));
await ok('only a JPEG', assertFails(set(ref(board, 'fieldSched/photos/fitz-softball'), 'https://example.com/x.jpg')));
await ok('a family sees field photos', assertSucceeds(get(ref(fam, 'fieldSched/photos'))));
await ok('signed-out cannot', assertFails(get(ref(anon, 'fieldSched/photos'))));

// each family's own gear
const gear = { name: 'Glove', kid: 'Sam', note: 'Blue, 11 inch', at: 8, photo: true };
await ok('a family adds its own gear', assertSucceeds(update(ref(fam), { [`teamGear/${A}/famU/by`]: 'Pat Example', [`teamGear/${A}/famU/items/g1`]: gear })));
await ok('and its photo', assertSucceeds(set(ref(fam, `teamGearPhotos/${A}/famU/g1`), pic)));
await ok('a gear photo is a JPEG only', assertFails(set(ref(fam, `teamGearPhotos/${A}/famU/g2`), 'data:image/svg+xml,<svg/>')));
await ok('a family reads its own gear', assertSucceeds(get(ref(fam, `teamGear/${A}/famU`))));
await ok('another family on the team cannot read it', assertFails(get(ref(parentA, `teamGear/${A}/famU`))));
await ok('or the gear photos', assertFails(get(ref(parentA, `teamGearPhotos/${A}/famU/g1`))));
await ok('the shared player sign-in cannot read it', assertFails(get(ref(playerGateA, `teamGear/${A}`))));
await ok('another family cannot change it', assertFails(set(ref(parentA, `teamGear/${A}/famU/items/g1`), gear)));
await ok('the coach sees every player\'s gear', assertSucceeds(get(ref(coachA, `teamGear/${A}`))));
await ok('and the photos', assertSucceeds(get(ref(gateA, `teamGearPhotos/${A}/famU/g1`))));
await ok('the board sees it', assertSucceeds(get(ref(board, `teamGear/${A}`))));
await ok('another team\'s coach cannot', assertFails(get(ref(coachB, `teamGear/${A}`))));
await ok('the coach cannot change a family\'s gear', assertFails(set(ref(coachA, `teamGear/${A}/famU/items/g1`), gear)));
await ok('a family not on the team cannot add gear there', assertFails(set(ref(google('stranger', 'sam@example.com'), `teamGear/${A}/stranger/items/g1`), gear)));

// phone alert sign-ups
const sub = { sub: { endpoint: 'https://push.example.com/x', keys: {} }, at: 6 };
await ok('a family turns alerts on for its team', assertSucceeds(set(ref(fam, `pushSubs/${A}/family/k1`), sub)));
await ok('not for another team', assertFails(set(ref(fam, `pushSubs/${B}/family/k1`), sub)));
await ok('nobody reads the sign-ups', assertFails(get(ref(coachA, `pushSubs/${A}/family`))));

console.log(`\n${n} checks passed`);
await env.cleanup();
process.exit(0);
