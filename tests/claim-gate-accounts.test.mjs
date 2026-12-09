// Run: node tests/claim-gate-accounts.test.mjs
// Checks what scripts/claim-gate-accounts.mjs would do, with made-up teams.
import assert from 'node:assert';
import { plan } from '../scripts/claim-gate-accounts.mjs';

const coded = new Map([['majors-blue|coach', 'h1'], ['majors-blue|player', 'h2']]);
const existing = new Map([
  ['coach-majors-blue-gate@lybsballclub.internal', { uid: 'u1' }],      // made by the app
  ['coach-sb10-blue-gate@lybsballclub.internal', { uid: 'u2' }],        // no code: someone made it
  ['coach-made-up-gate@lybsballclub.internal', { uid: 'u3' }],          // not a team at all
  ['someone@example.com', { uid: 'u4' }],                               // not a gate account
]);
const steps = plan(['majors-blue', 'sb10-blue', 'sb10-blue', 'bad id/../x'], coded, existing);
const by = e => steps.find(s => s.email === e) || {};
assert.strictEqual(by('coach-majors-blue-gate@lybsballclub.internal').act, 'ok', 'app-made account left alone');
assert.strictEqual(by('player-majors-blue-gate@lybsballclub.internal').act, 'create', 'free name taken');
assert.strictEqual(by('player-majors-blue-gate@lybsballclub.internal').hash, 'h2', 'with its code offered');
assert.strictEqual(by('coach-sb10-blue-gate@lybsballclub.internal').act, 'lock', 'codeless account locked');
assert.strictEqual(by('player-sb10-blue-gate@lybsballclub.internal').act, 'create', 'codeless free name taken');
assert.strictEqual(by('player-sb10-blue-gate@lybsballclub.internal').hash, '', 'with a random password');
assert.strictEqual(by('coach-made-up-gate@lybsballclub.internal').act, 'lock', 'unknown gate account locked');
assert(!steps.some(s => s.email === 'someone@example.com'), 'people are never touched');
assert(!steps.some(s => /bad id/.test(s.email)), 'odd ids skipped');
assert.strictEqual(steps.filter(s => s.teamId === 'sb10-blue').length, 2, 'a repeated id counts once');
console.log('claim-gate-accounts: all checks passed');
