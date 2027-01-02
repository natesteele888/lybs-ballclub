// The announcer's words, the voice it picks, and trimming a coach's recording.
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const win = { setTimeout, clearTimeout }; win.window = win;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../js/announcer.js'), 'utf8'), { window: win, navigator: {}, localStorage: { getItem: () => null, setItem() {} }, setTimeout, clearTimeout, console });
const A = win.Announcer, { score, trim } = A._test;
assert.equal(A.words({ name: 'Milo Finch', number: 3 }), 'Now batting. Number 3. Milo Finch!');
assert.equal(A.words({ name: 'Milo F', number: '#12' }), 'Now batting. Number 12. Milo!'); // never "Milo Eff"
assert.equal(A.words({ name: 'Milo F.', number: '00' }), 'Now batting. Number double zero. Milo!');
assert.equal(A.words({ name: 'AJ', number: '' }), 'Now batting. AJ!');
assert.equal(A.words({ name: 'Milo F', number: '07', say: ' My-low ' }), 'Now batting. Number oh 7. My-low!');
assert.equal(A.words({}), 'Now batting.');
const v = (name, lang, localService) => ({ name, lang, voiceURI: name, localService });
assert(score(v('English United States', 'en_US', true)) > score(v('English UK', 'en-GB', true)));
assert(score(v('English United States', 'en-US', true)) > score(v('Google US English', 'en-US', false)), 'a field may have no signal');
assert(score(v('Bells', 'en-US', true)) < 0); assert(score(v('Deutsch', 'de-DE', true)) < 0);
const d = new Float32Array(3000); for (let i = 1000; i < 2000; i++) d[i] = .25 * Math.sin(i); const t = trim(d, 1000);
assert(t.from > .9 && t.from <= 1 && t.to >= 2 && t.to < 2.3 && t.gain > 3 && t.gain < 4.1, JSON.stringify(t));
assert.equal(trim(new Float32Array(3000), 1000), null);
assert.equal(A.can(), false);
console.log('announcer ok');
