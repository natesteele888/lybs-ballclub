// Emulator check for the fan rules (fanInvites, fanInvitesBy, fans, and the
// team feed's fan read in database.rules.json). Same setup as
// family-rules.emulator.mjs:
//   NODE_PATH=<node_modules> firebase emulators:exec --only database "node tests/fans.emulator.mjs"
// Proves what js/fan-view.js promises: only a family on the team can invite
// a fan, an invite works once and for one account, a fan never reads the
// team itself (roster, who's going, rides), sees the public games and the
// standings, and sees the feed only when the family allowed it. Made-up
// teams and accounts only.
import { createRequire } from 'module';
import { readFileSync } from 'fs';
const require = createRequire(process.env.NODE_PATH.split(':')[0] + '/');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { ref, get, set, update, remove } = require('firebase/database');

const env = await initializeTestEnvironment({
  projectId: 'demo-ballclub-fans',
  database: { rules: readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8'), host: '127.0.0.1', port: 9000 },
});
const A = 'majors-black', B = 'minors-blue';
await env.withSecurityRulesDisabled(async c => {
  const db = c.database();
  await set(ref(db, `access/${A}/coachA`), 'coach');
  await set(ref(db, `access/${A}/famU`), 'parent');
  await set(ref(db, `access/${B}/coachB`), 'coach');
  await set(ref(db, `boardMembers/boardU`), true);
  await set(ref(db, `teams/${A}/roster/p1`), { name: 'Sam Example' });
  await set(ref(db, `teams/${A}/rsvp/g-1/Pat Example`), { a: 'ride', n: 'Pat Example', at: 1 });
  await set(ref(db, `teams/${A}/rides/g-1/x`), { seats: 2 });
  await set(ref(db, `publicSchedule/${A}/games`), [{ id: 'g-1', opponent: 'Groton', date: '2027-05-01', ourScore: 9, oppScore: 4, recapUrl: 'https://web.gc.com/x' }]);
  await set(ref(db, `shared/macLeagueStandings`), { divisions: { d10: { name: '10U', rows: [] } } });
  await set(ref(db, `teamFeed/${A}/posts/p1`), { kind: 'shout', by: 'Coach A', at: 1, ok: 1, text: 'Go Blue' });
});
const google = (uid, email, verified = true) => env.authenticatedContext(uid, { email, email_verified: verified, firebase: { sign_in_provider: 'google.com' } }).database();
const fam = google('famU', 'pat@example.com'), coachA = google('coachA', 'coach@example.com'), coachB = google('coachB', 'b@example.com');
const board = google('boardU', 'board@example.com');
const gma = google('gmaU', 'gma@example.com'), uncle = google('uncleU', 'uncle@example.com'), stranger = google('strU', 'str@example.com');
const unverified = google('unvU', 'unv@example.com', false);
let n = 0; const ok = async (name, p) => { await p; n++; console.log('PASS ', name); };

const C1 = 'K7PQ3MAB', C2 = 'H4WX9NCD';
const inv = (code, o) => Object.assign({ team: A, pid: 'Sam', forName: 'Grandma Sue', by: 'famU', byName: 'Pat Example', feed: false, at: 1 }, o);
const join = (uid, name, code, i) => ({
  [`fans/${A}/${uid}`]: { code, pid: i.pid, forName: i.forName, by: i.by, feed: i.feed, name, at: 2 },
  [`fanInvites/${code}/used`]: { uid, name, at: 2 },
});

// making an invite
await ok('a family on the team makes a fan invite', assertSucceeds(update(ref(fam), { [`fanInvites/${C1}`]: inv(C1), [`fanInvitesBy/famU/${C1}`]: { team: A, pid: 'Sam', forName: 'Grandma Sue', at: 1 } })));
await ok('someone off the team cannot make one', assertFails(set(ref(stranger, `fanInvites/${C2}`), inv(C2, { by: 'strU' }))));
await ok('a family cannot make one in another family\'s name', assertFails(set(ref(fam, `fanInvites/${C2}`), inv(C2, { by: 'otherFam' }))));
await ok('a family cannot make one for a team it is not on', assertFails(set(ref(fam, `fanInvites/${C2}`), inv(C2, { team: B }))));
await ok('a family cannot overwrite an invite', assertFails(set(ref(fam, `fanInvites/${C1}`), inv(C1, { feed: true, forName: 'Other' }))));
await ok('a bad code shape is refused', assertFails(set(ref(fam, 'fanInvites/abc'), inv('abc'))));
await ok('nobody can list every invite', assertFails(get(ref(gma, 'fanInvites'))));
await ok('nobody reads another family\'s invite list', assertFails(get(ref(gma, 'fanInvitesBy/famU'))));
await ok('a family reads its own invite list', assertSucceeds(get(ref(fam, 'fanInvitesBy/famU'))));

// joining
await ok('the fan looks up the code', assertSucceeds(get(ref(gma, `fanInvites/${C1}`))));
await ok('an unverified account cannot join', assertFails(update(ref(unverified), join('unvU', 'Unv', C1, inv(C1)))));
await ok('a fan cannot give themselves the feed', assertFails(update(ref(gma), join('gmaU', 'Sue Example', C1, inv(C1, { feed: true })))));
await ok('a fan cannot join a different team with it', assertFails(update(ref(gma), { [`fans/${B}/gmaU`]: { code: C1, pid: 'Sam', forName: 'Grandma Sue', by: 'famU', feed: false, name: 'Sue', at: 2 }, [`fanInvites/${C1}/used`]: { uid: 'gmaU', name: 'Sue', at: 2 } })));
await ok('a fan cannot mark the invite used for someone else', assertFails(update(ref(gma), { [`fans/${A}/gmaU`]: join('gmaU', 'Sue', C1, inv(C1))[`fans/${A}/gmaU`], [`fanInvites/${C1}/used`]: { uid: 'uncleU', name: 'Sue', at: 2 } })));
await ok('a fan cannot join without marking it used', assertFails(set(ref(gma, `fans/${A}/gmaU`), join('gmaU', 'Sue', C1, inv(C1))[`fans/${A}/gmaU`])));
await ok('the fan joins with the code', assertSucceeds(update(ref(gma), join('gmaU', 'Sue Example', C1, inv(C1)))));
await ok('the code does not work a second time', assertFails(update(ref(uncle), join('uncleU', 'Uncle Example', C1, inv(C1)))));
await ok('nobody can rewrite who used it', assertFails(set(ref(uncle, `fanInvites/${C1}/used`), { uid: 'uncleU', name: 'U', at: 3 })));

// what a fan reads
await ok('a fan reads their own fan record', assertSucceeds(get(ref(gma, `fans/${A}/gmaU`))));
await ok('a fan cannot read the team', assertFails(get(ref(gma, `teams/${A}`))));
await ok('a fan cannot read the roster', assertFails(get(ref(gma, `teams/${A}/roster`))));
await ok('a fan cannot read who is going', assertFails(get(ref(gma, `teams/${A}/rsvp`))));
await ok('a fan cannot read the rides', assertFails(get(ref(gma, `teams/${A}/rides`))));
await ok('a fan cannot read the other fans', assertFails(get(ref(gma, `fans/${A}`))));
await ok('a fan cannot give themselves team access', assertFails(set(ref(gma, `access/${A}/gmaU`), 'parent')));
await ok('a fan reads the games and scores', assertSucceeds(get(ref(gma, `publicSchedule/${A}/games`))));
await ok('a fan reads the standings', assertSucceeds(get(ref(gma, 'shared/macLeagueStandings'))));
await ok('a fan without the feed cannot read it', assertFails(get(ref(gma, `teamFeed/${A}/posts`))));
await ok('a fan cannot turn the feed on themselves', assertFails(set(ref(gma, `fans/${A}/gmaU/feed`), true)));
await ok('another family cannot turn it on', assertFails(set(ref(stranger, `fans/${A}/gmaU/feed`), true)));
await ok('the family turns the feed on', assertSucceeds(update(ref(fam), { [`fans/${A}/gmaU/feed`]: true, [`fanInvites/${C1}/feed`]: true })));
await ok('now the fan reads the feed', assertSucceeds(get(ref(gma, `teamFeed/${A}/posts`))));
await ok('and its photos', assertSucceeds(get(ref(gma, `teamFeed/${A}/photos`))));
await ok('but cannot post to it', assertFails(set(ref(gma, `teamFeed/${A}/posts/p9`), { kind: 'shout', by: 'Sue', at: 3, ok: 3 })));
await ok('nor read the posts waiting for the OK', assertFails(get(ref(gma, `teamFeed/${A}/queue`))));
await ok('still not the team', assertFails(get(ref(gma, `teams/${A}/rsvp`))));

// who sees and removes fans
await ok('the family sees its fan', assertSucceeds(get(ref(fam, `fans/${A}/gmaU`))));
await ok('the coach sees every fan', assertSucceeds(get(ref(coachA, `fans/${A}`))));
await ok('another team\'s coach cannot', assertFails(get(ref(coachB, `fans/${A}`))));
await ok('a family cannot list every fan', assertFails(get(ref(fam, `fans/${A}`))));
await ok('another team\'s coach cannot remove a fan', assertFails(remove(ref(coachB, `fans/${A}/gmaU`))));
await ok('a stranger cannot remove a fan', assertFails(remove(ref(stranger, `fans/${A}/gmaU`))));
await ok('the family removes its fan', assertSucceeds(update(ref(fam), { [`fans/${A}/gmaU`]: null, [`fanInvites/${C1}`]: null, [`fanInvitesBy/famU/${C1}`]: null })));
await ok('then the feed is closed to them again', assertFails(get(ref(gma, `teamFeed/${A}/posts`))));

await ok('a second invite', assertSucceeds(set(ref(fam, `fanInvites/${C2}`), inv(C2, { forName: 'Uncle Jo', feed: true }))));
await ok('the uncle joins with the feed the family allowed', assertSucceeds(update(ref(uncle), join('uncleU', 'Jo Example', C2, inv(C2, { forName: 'Uncle Jo', feed: true })))));
await ok('the uncle reads the feed', assertSucceeds(get(ref(uncle, `teamFeed/${A}/posts`))));
await ok('the coach removes the uncle', assertSucceeds(update(ref(coachA), { [`fans/${A}/uncleU`]: null, [`fanInvites/${C2}`]: null })));
await ok('the board reads every fan too', assertSucceeds(get(ref(board, `fans/${A}`))));

console.log(`\n${n} checks passed`);
await env.cleanup();
process.exit(0);
