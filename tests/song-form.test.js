// Run: node tests/song-form.test.js
// What the walk-up song form saves, and what a change to the roster saves.
const assert = require('assert'), fs = require('fs'), path = require('path');
global.window = { escapeHtml: s => s }; global.document = { addEventListener() {} };
for (const f of ['song-form', 'family-songs', 'one-app']) eval(fs.readFileSync(path.join(__dirname, `../js/${f}.js`), 'utf8'));
const { build, clock, link } = window.SongForm._test, { putKid } = window.OneApp._test;
const lib = { a: { title: 'Made Up Song', type: 'audio/mpeg' }, t1: { title: 'Dugout Stomp', tune: 1 } };
assert.strictEqual(build({ kind: 'library', lib: 'a' }, lib).at, 'who'); assert.strictEqual(build({ pid: 'r1', kind: 'library' }, lib).at, 'song');
let r = build({ pid: 'r1', kind: 'library', lib: 'a', start: 12.4 }, lib).r; delete r.at;
assert.deepStrictEqual(r, { pid: 'r1', kind: 'library', start: 12, title: 'Made Up Song', lib: 'a' });
r = build({ pid: 1, kind: 'library', lib: 't1' }, lib).r; assert.deepStrictEqual([r.pid, r.kind, r.tune, r.lib], ['1', 'demo', 1, undefined]);
assert.strictEqual(build({ pid: 'r1', kind: 'upload', file: { name: 'my  song.mp3' } }, lib).r.title, 'my song');
assert.ok(build({ pid: 'r1', kind: 'link', link: 'javascript:alert(1)' }, lib).miss, 'only web links');
assert.strictEqual(build({ pid: 'r1', kind: 'link', link: 'https://example.com/s', title: '' }, lib).r.title, 'Song from a link');
assert.strictEqual(clock(75), '1:15'); assert.strictEqual(link('nope'), '');
const two = [{ id: 'a', name: 'Milo F', number: '3', email: 'x' }, { id: 'b', name: 'Teddy M', number: '7' }];
assert.ok(putKid(two, { id: 'c', name: '' }).miss); assert.ok(putKid(two, { id: 'c', name: 'milo f ' }).miss, 'the same kid twice');
assert.strictEqual(putKid(two, { id: 'c', name: 'Gus W' }).list.length, 3);
assert.deepStrictEqual(putKid(two, { id: 'a', name: 'Milo F', number: '9' }).list[0], { id: 'a', name: 'Milo F', number: '9', email: 'x' }, 'what the form doesn’t show stays');
// Which kid a family means: never a wrong guess, even if the coach has to pick.
const { guess } = window.FamilySongs._test, kids = [{ id: 'a', name: 'Milo F', number: '3' }, { id: 'b', name: 'Teddy M', number: '7' }, { id: 'c', name: 'Milo R', number: '12' }], g = (player, note) => (guess({ player, note }, kids) || {}).id;
assert.strictEqual(g('milo', '#12'), 'c'); assert.strictEqual(g('Teddy', ''), 'b'); assert.strictEqual(g('Milo', ''), undefined, 'two Milos'); assert.strictEqual(g('Teddy', '#3'), undefined, 'the number is somebody else’s');
assert.strictEqual(g('Teddy', '#70'), 'b', 'a number nobody wears'); assert.strictEqual(g('Gus', ''), undefined);
console.log('song-form: ok');
