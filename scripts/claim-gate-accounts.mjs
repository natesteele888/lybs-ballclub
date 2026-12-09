#!/usr/bin/env node
/* Close the gap where anyone could make a team's code account.
 *
 * Why: a team code signs in to a shared "gate" account named
 * coach-{teamId}-gate@lybsballclub.internal (or player-...), and the
 * database rules trust that name. js/cloud-auth.js makes the account the
 * first time someone types the right code. Until then the name is free,
 * so someone who knows a team id (any signed-in person can read them)
 * could make that account themselves, with their own password, and get
 * that team's coach rights. The field scheduler's teams have no codes at
 * all, so their names are all free.
 *
 * This script takes every such name first:
 *   - every team in js/team-registry.js, the database's teams/ and
 *     fieldSched/teams/, for both coach- and player- accounts
 *   - a team with a published code: type the code (hidden, checked
 *     against the published hash) and the account gets the same password
 *     the app would give it, so the code keeps working. Leave it blank and
 *     the account gets a long random password; run this again with the
 *     code, or rotate-gate-passwords.mjs, to open it for the code.
 *   - a team with no code: a long random password nobody knows
 * and it checks the gate accounts that already exist: one for a team or
 * role that has no published code was not made by the app, so its
 * password is replaced with a random one and its sessions ended.
 *
 * Run it again whenever a team is added. Run (on your own computer, never
 * in GitHub Actions):
 *   npm --prefix functions install
 *   export GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json   # never commit this file
 *   node scripts/claim-gate-accounts.mjs            # dry run: says what it would do
 *   node scripts/claim-gate-accounts.mjs --apply    # does it
 * Against the emulators: FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
 * FIREBASE_DATABASE_EMULATOR_HOST=127.0.0.1:9000 node scripts/claim-gate-accounts.mjs --apply
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createHash, randomBytes, pbkdf2Sync } from 'node:crypto';
import vm from 'node:vm';
import readline from 'node:readline';

// Must match js/cloud-auth.js and scripts/rotate-gate-passwords.mjs exactly.
const GATE_PW_SALT_PREFIX = 'lybs-ballclub-gate-v2';
const GATE_PW_ITERATIONS = 100000;
const gatePassword = (code, teamId, role) => pbkdf2Sync(code, `${GATE_PW_SALT_PREFIX}|${teamId}|${role}`, GATE_PW_ITERATIONS, 32, 'sha256').toString('hex');
const ROLES = ['coach', 'player'];
const SUFFIX = '-gate@lybsballclub.internal';
const gateEmail = (teamId, role) => `${role}-${teamId}${SUFFIX}`;
const sha256 = s => createHash('sha256').update(s).digest('hex');
const randomPassword = () => randomBytes(32).toString('hex');

// What to do, worked out from the team ids, the published codes and the
// gate accounts that exist. Pure, so tests/claim-gate-accounts.test.mjs
// can check it.
//   teamIds  every team id the app knows
//   coded    Map 'teamId|role' -> published hash
//   existing Map email -> {uid}
export function plan(teamIds, coded, existing) {
  const out = [];
  const known = new Set();
  [...new Set(teamIds)].filter(t => /^[A-Za-z0-9_-]{1,60}$/.test(t)).sort().forEach(teamId => {
    ROLES.forEach(role => {
      const email = gateEmail(teamId, role);
      known.add(email);
      const hash = coded.get(`${teamId}|${role}`) || '';
      const user = existing.get(email);
      if (!user) out.push({ act: 'create', teamId, role, email, hash });
      else if (!hash) out.push({ act: 'lock', teamId, role, email, uid: user.uid, why: 'this team and role have no code, so the app never made it' });
      else out.push({ act: 'ok', teamId, role, email, uid: user.uid });
    });
  });
  for (const [email, user] of existing) {
    if (!known.has(email) && email.endsWith(SUFFIX)) out.push({ act: 'lock', email, uid: user.uid, why: 'not a team the app knows' });
  }
  return out;
}

function loadRegistry() {
  const src = readFileSync(new URL('../js/team-registry.js', import.meta.url), 'utf8');
  const ctx = { window: {} };
  vm.runInNewContext(src, ctx);
  const coded = new Map();
  Object.entries(ctx.window.TEAM_REGISTRY.codeHashes || {}).forEach(([hash, { teamId, role }]) => coded.set(`${teamId}|${role}`, hash));
  return coded;
}

async function main() {
  const APPLY = process.argv.includes('--apply');
  const require = createRequire(new URL('../functions/package.json', import.meta.url));
  const admin = require('firebase-admin');
  const PROJECT_ID = process.env.GCLOUD_PROJECT || 'lybs-ballclub';
  admin.initializeApp({ projectId: PROJECT_ID, databaseURL: process.env.FIREBASE_DB_URL || `https://${PROJECT_ID}-default-rtdb.firebaseio.com` });
  const auth = admin.auth(), db = admin.database();
  console.log(`${APPLY ? 'APPLY' : 'DRY RUN (add --apply to make changes)'} -- project ${PROJECT_ID}`);

  const coded = loadRegistry();
  const teamIds = [...coded.keys()].map(k => k.split('|')[0]);
  const shallow = async path => Object.keys((await db.ref(path).once('value')).val() || {});
  teamIds.push(...await shallow('teams'));
  for (const f of await shallow('fieldSched/teams')) teamIds.push(...await shallow(`fieldSched/teams/${f}`));

  const existing = new Map();
  let page;
  do {
    page = await auth.listUsers(1000, page && page.pageToken);
    page.users.forEach(u => { if (u.email && u.email.endsWith(SUFFIX)) existing.set(u.email, { uid: u.uid }); });
  } while (page.pageToken);

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
  let muted = false;
  rl._writeToOutput = s => { if (!muted) process.stdout.write(s); };
  const lines = rl[Symbol.asyncIterator]();
  const askHidden = async prompt => { process.stdout.write(prompt); muted = true; const { value, done } = await lines.next(); muted = false; process.stdout.write('\n'); return done ? '' : value.trim(); };

  const summary = [];
  for (const step of plan(teamIds, coded, existing)) {
    if (step.act === 'ok') { summary.push(`${step.email}: already made by the app, left alone`); continue; }
    if (step.act === 'lock') {
      if (APPLY) { await auth.updateUser(step.uid, { password: randomPassword() }); await auth.revokeRefreshTokens(step.uid); }
      summary.push(`${step.email}: ${APPLY ? 'LOCKED' : 'would lock'} (${step.why})`);
      continue;
    }
    let password = randomPassword(), how = 'random password, nobody can sign in with it';
    if (step.hash) {
      for (;;) {
        const code = await askHidden(`${step.teamId} ${step.role} code (blank for a random password): `);
        if (!code) break;
        if (sha256(code) === step.hash) { password = gatePassword(code, step.teamId, step.role); how = 'its code works'; break; }
        console.log('  That does not match the published hash for this team and role. Try again.');
      }
    }
    if (APPLY) await auth.createUser({ email: step.email, password, emailVerified: false });
    summary.push(`${step.email}: ${APPLY ? 'made' : 'would make'} (${how})`);
  }
  rl.close();
  console.log('\n' + summary.join('\n'));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then(() => process.exit(0), e => { console.error(e.message || e); process.exit(1); });
}
