// Run: node tests/saved-copy.test.js
// sw.js, the copy of the app saved on the phone: which page and which version
// of its files open on a slow or lost signal. A pretend browser and server.
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), src = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), SCOPE = 'https://app.example.test/';
const bare = u => new URL(u, SCOPE).href.split('?')[0];
function phone() {
  const stores = {}, on = {}, asked = [];
  const res = (body, url) => ({ ok: true, body, url, text: async () => body });
  const net = { how: () => '', body: u => `new ${bare(u).slice(SCOPE.length)}`, asked };
  class Request { constructor(u, o) { Object.assign(this, { method: 'GET', mode: 'cors' }, o); this.url = new URL(u, SCOPE).href; } }
  const fetch = async r => { const url = new URL(r.url || r, SCOPE).href; asked.push({ url, cache: r.cache }); const h = net.how(url); if (typeof h === 'number') await new Promise(d => setTimeout(d, h)); if (h === 'gone') throw new TypeError('x'); if (h === 'hang') await new Promise(() => {}); return res(net.body(url), url); };
  const cache = m => ({ add: async r => { m[new URL(r.url || r, SCOPE).href] = await fetch(r); }, addAll: async rs => { for (const r of rs) m[new URL(r.url || r, SCOPE).href] = await fetch(r); } });
  const caches = { open: async k => cache(stores[k] = stores[k] || {}), keys: async () => Object.keys(stores), delete: async k => delete stores[k],
    match: async (r, o) => { const u = new URL(r.url || r, SCOPE).href; for (const m of Object.values(stores)) { const k = Object.keys(m).find(x => (o && o.ignoreSearch ? bare(x) === bare(u) : x === u)); if (k) return m[k]; } } };
  const ctx = vm.createContext({ console, URL, Set, Promise, Request, fetch, caches, Response: { error: () => ({ ok: false, body: 'error' }) }, setTimeout: (f, ms) => setTimeout(f, ms / 25) });
  ctx.self = { addEventListener: (k, f) => { on[k] = f; }, registration: { scope: SCOPE }, skipWaiting() {}, clients: { claim() {} }, location: { origin: SCOPE.slice(0, -1) } };
  vm.runInContext(src, ctx);
  const run = async (k, e) => { let p; on[k](Object.assign({ waitUntil: x => { p = x; }, respondWith: x => { p = x; } }, e)); return p; };
  return { net, stores, install: () => run('install', {}),
    open: (u, id) => run('fetch', { request: new Request(u, { mode: 'navigate' }), clientId: '', resultingClientId: id || 'c1' }).then(r => r.body),
    file: (u, id) => run('fetch', { request: new Request(u), clientId: id || 'c1' }).then(r => r.body) };
}
const page = (v, b) => `BUILD_V = '${b}' <script src="js/util.js?v=${v}">`;
async function installed() {
  const p = phone();
  p.net.body = u => (/\.html$/.test(bare(u)) ? `${bare(u).slice(SCOPE.length)} ${page(1, 'b1')}` : `old ${bare(u).slice(SCOPE.length)}`);
  await p.install(); p.net.asked.length = 0;
  p.net.body = u => (/\.html$/.test(bare(u)) ? `new ${page(2, 'b2')}` : `new ${bare(u).slice(SCOPE.length)}`);
  return p;
}
(async () => {
  const list = [
    ['the Access page opens as itself on a slow or lost signal, not as LYBS Select', async () => {
      for (const how of ['gone', 'hang', 5000]) { const p = await installed(); p.net.how = () => how; assert.match(await p.open('access.html'), /^access\.html/); assert.match(await p.open('schedule.html?join=ABC234'), /^schedule\.html/); assert.match(await p.open('./'), /^index\.html/); }
    }],
    ['a page with no saved copy waits for the network, and never opens as another app', async () => {
      const p = await installed(); p.net.how = () => 150; assert.match(await p.open('division-check.html'), /^new/); p.net.how = () => 'gone'; assert.strictEqual(await p.open('division-check.html'), 'error');
    }],
    ['just updated, one script slow: the new page waits for the new script instead of running last week’s', async () => {
      const p = await installed(); p.net.how = u => (/util/.test(u) ? 200 : ''); assert.match(await p.open('schedule.html'), /^new/); assert.strictEqual(await p.file('js/util.js?v=2'), 'new js/util.js');
    }],
    ['same version, slow: the saved script comes right away', async () => {
      const p = await installed(); p.net.how = () => 'hang'; assert.strictEqual(await p.file('js/util.js?v=1', 'other'), 'old js/util.js');
    }],
    ['a page opened from the saved copy uses saved scripts too, even if the signal comes back', async () => {
      const p = await installed(); p.net.how = () => 'hang'; assert.match(await p.open('schedule.html', 'c9'), /^schedule\.html/); p.net.how = () => ''; assert.strictEqual(await p.file('js/util.js?v=1', 'c9'), 'old js/util.js'); assert.match(await p.file('https://db.example.test/a.json', 'c9'), /^new/);
    }],
    ['an update saves fresh files, not ones the browser kept from before', async () => {
      const p = phone(); await p.install(); assert.ok(p.net.asked.filter(a => a.url.startsWith(SCOPE)).every(a => a.cache === 'reload'));
    }],
    ['every script, stylesheet and page link of the three pages is saved', async () => {
      for (const f of ['index.html', 'schedule.html', 'access.html']) {
        const h = fs.readFileSync(path.join(ROOT, f), 'utf8');
        assert.ok(src.includes(`'./${f}'`), f);
        [...h.matchAll(/(?:src|href)="((?:js|css)\/[^"?]+)/g)].forEach(m => assert.ok(src.includes(`'./${m[1]}'`), `${f} needs ${m[1]} with no signal`));
      }
    }],
  ];
  let n = 0;
  for (const [what, fn] of list) { try { await fn(); n++; } catch (e) { console.error(`saved-copy: FAILED ${what}\n${e.stack}`); process.exitCode = 1; } }
  console.log(`saved-copy: ${n} passed`); process.exit();
})();
