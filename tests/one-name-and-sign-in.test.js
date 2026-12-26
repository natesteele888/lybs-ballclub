// Run: NODE_PATH=<node_modules with jsdom> node tests/one-name-and-sign-in.test.js
// The app has one name, LYBS Team, and the sign-in screen offers Google
// first, then the emailed link, with a line about which address to use.
const assert = require('assert'), fs = require('fs'), path = require('path');
const { openPage, checks } = require('./helpers/schedule-page');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
checks('one-name-and-sign-in', [
  ['Google first, then the email link, then which address', async () => {
    const p = await openPage({ who: 'nobody' });
    assert.strictEqual(p.text('h1'), 'LYBS Team');
    const all = p.qa('[data-go-google], [data-go-account]');
    assert.ok(all[0].hasAttribute('data-go-google') && all[0].classList.contains('ssBtnBig'), 'Google is the first, main button');
    assert.match(all[1].textContent, /Email me a sign-in link/);
    assert.match(p.text('.ssSignIn'), /Use the email address the league added for you\./);
    await p.tap('[data-go-account]'); assert.ok(p.q('#ssEmail') && p.q('[data-email-link]'), 'the email button opens the email step');
    p.close();
  }],
  ['Google button signs in with Google', async () => {
    const p = await openPage({ who: 'nobody' }); let asked = 0;
    p.w.googleAuth = Object.assign({}, p.w.googleAuth, { signIn: async () => { asked++; throw new Error('closed'); }, signInWithPopup: async () => { asked++; throw new Error('closed'); } });
    await p.tap('[data-go-google]'); assert.strictEqual(asked, 1); p.close();
  }],
  ['home screen name, alerts and pages all say LYBS Team', async () => {
    const m = JSON.parse(read('schedule.webmanifest'));
    assert.deepStrictEqual([m.name, m.short_name], ['LYBS Team', 'LYBS Team']);
    assert.match(read('schedule.html'), /<title>LYBS Team<\/title>/);
    for (const f of ['schedule.html', 'schedule-classic.html', 'schedule-sw.js', 'schedule.webmanifest', 'access.html', 'js/simple-schedule.js', 'js/coaching.js', 'data/drill-layer.json']) {
      assert.ok(!/(Practice|Team) Schedule/.test(read(f)), `${f} still has an old name`);
    }
    // LYBS Coaches until Dec 25, 2026. LYBS Select and the emails name it too.
    for (const f of ['schedule.html', 'schedule-classic.html', 'schedule-sw.js', 'schedule.webmanifest', 'access.html', 'index.html', 'apps-script/practice-intake/Code.js', 'apps-script/practice-intake/Alerts.js', 'apps-script/practice-intake/Shared.js', 'data/drill-layer.json'].concat(fs.readdirSync(path.join(__dirname, '../js')).map(f => 'js/' + f))) {
      assert.ok(!/LYBS Coaches|LYBS team app/.test(read(f)), `${f} still says LYBS Coaches`);
    }
    // LYBS Select keeps its own name.
    assert.strictEqual(JSON.parse(read('manifest.json')).short_name, 'LYBS Select');
  }],
  ['no one sees the old name Ballclub', async () => {
    for (const f of ['sw.js', 'js/song-requests.js', 'js/board-invite.js', 'js/team-config.js']) {
      const said = read(f).replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter(l => /[^-/\w.]Ballclub\b/.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l) && /['"`][^'"`]*Ballclub/.test(l));
      assert.deepStrictEqual(said, [], `${f} still says Ballclub`);
    }
  }],
]);
