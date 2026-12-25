// Run: NODE_PATH=<node_modules with jsdom> node tests/sign-in-email-limit.test.js
// When the day's sign-in emails are used up the coach hears that, not
// "check the address", and what they typed stays in the box.
const assert = require('assert');
const { openPage, checks } = require('./helpers/schedule-page');
const at = async err => {
  const p = await openPage({ who: 'nobody' });
  p.w.googleAuth = { sendEmailLink: async () => { throw err; } };
  await p.tap('[data-go-account]');
  await p.type('#ssEmail', 'pat.pretend@example.com'); await p.tap('[data-email-link]');
  const out = [p.text('.ssErr'), p.q('#ssEmail').value]; p.close(); return out;
};
checks('sign-in-email-limit', [
  ['used up for today', async () => {
    const [msg, typed] = await at({ code: 'auth/quota-exceeded', message: 'Exceeded daily quota for email sign-in.' });
    assert.match(msg, /used up for today\. Use Continue with Google/); assert.strictEqual(typed, 'pat.pretend@example.com');
  }],
  ['any other trouble still says check the address', async () => {
    assert.match((await at({ code: 'auth/network-request-failed' }))[0], /Check the address and try again/);
  }],
]);
