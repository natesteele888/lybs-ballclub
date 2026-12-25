/* Local-only test bench for the Coaches app: serves the repo, swaps the live
   database and sign-in for Firebase emulators on this machine, and fakes the
   phone's push address. Nothing here can reach the live project.
   Needs: emulators on 9000/9099, /tmp/emu (playwright-core, @sparticuz/chromium), /tmp/sdk (firebase 11.2.0). */
const http = require('http'), fs = require('fs'), path = require('path');
const REPO = process.env.REPO || path.resolve(__dirname, '../../..');
const PORT = Number(process.env.PORT || 8088), NS = process.env.NS || 'demo-ballclub-default-rtdb';
const DB = 'http://127.0.0.1:9000', AUTH = 'http://127.0.0.1:9099';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.csv': 'text/csv' };
const INJECT = `<script>
(function(){
  // Point the SDK at the local sign-in emulator, and fake the push address.
  let fb; Object.defineProperty(window,'firebase',{configurable:true,get(){return fb},set(v){fb=v;const init=v.initializeApp.bind(v);let did=false;
    v.initializeApp=function(cfg,name){const a=init(Object.assign({projectId:'demo-ballclub'},cfg),name);if(!name&&!did){did=true;v.auth().useEmulator('${AUTH}',{disableWarnings:true});}return a;};}});
  window.__fakeGoogle=async function(email,name){firebase.apps.length||window.googleAuth.hasSession();const c=firebase.auth.GoogleAuthProvider.credential(JSON.stringify({sub:'g-'+email,email,email_verified:true,name:name}));const r=await firebase.auth().signInWithCredential(c);return r.user;};
  window.addEventListener('DOMContentLoaded',function(){
    if(window.googleAuth){window.googleAuth.signIn=async function(){const w=window.__nextGoogle;if(!w)throw new Error('no fake google user');const u=await window.__fakeGoogle(w.email,w.name);return {uid:u.uid,email:u.email,emailVerified:u.emailVerified,name:u.displayName||u.email};};}
    if(window.firebase){const M=function(){return {getToken:async()=>'fake-token-'+(localStorage.getItem('fakePhone')||'p1'),deleteToken:async()=>true}};M.isSupported=()=>true;try{Object.defineProperty(window.firebase,'messaging',{configurable:true,value:M});}catch(e){window.firebase.messaging=M;}}
    if(window.SCHEDULE_CONFIG&&window.SCHEDULE_CONFIG.push)window.SCHEDULE_CONFIG.push.projectId='demo-ballclub';
  });
})();
</script>`;
function serve() {
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname.startsWith('/db/')) { // the live database address, served by the emulator
      u.searchParams.set('ns', NS);
      const hdr = Object.assign({}, req.headers); delete hdr.host; delete hdr.origin; delete hdr.referer;
      const p = http.request(DB + u.pathname.slice(3) + '?' + u.searchParams.toString().replace(/\+/g, '%20'), { method: req.method, headers: hdr }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
      p.on('error', () => { try { res.writeHead(502); res.end(); } catch (e) {} });
      res.on('close', () => p.destroy());
      return req.pipe(p);
    }
    if (u.pathname.startsWith('/sdk/')) { const f = '/tmp/sdk/node_modules/firebase/' + path.basename(u.pathname); res.writeHead(200, { 'content-type': 'text/javascript' }); return fs.createReadStream(f).pipe(res); }
    let f = path.join(REPO, decodeURIComponent(u.pathname));
    if (!f.startsWith(REPO) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    let body = fs.readFileSync(f); const ext = path.extname(f);
    if (/\.html$/.test(f)) body = String(body).replace(/https:\/\/lybs-ballclub-default-rtdb\.firebaseio\.com/g, `http://localhost:${PORT}/db`).replace(/https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/firebase\/11\.2\.0\/(firebase-[a-z]+-compat)\.min\.js/g, '/sdk/$1.js').replace('<script defer>', INJECT + '<script defer>');
    if (/cloud-auth\.js$/.test(f)) body = String(body).replace(/https:\/\/(identitytoolkit|securetoken)\.googleapis\.com/g, AUTH + '/$1.googleapis.com');
    res.writeHead(200, { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(body);
  });
  return new Promise(r => srv.listen(PORT, '127.0.0.1', () => r(srv)));
}
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
// A made-up token the database emulator accepts.
const token = (uid, email, o = {}) => { const now = Math.floor(Date.now() / 1000); return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ iss: 'https://securetoken.google.com/demo-ballclub', aud: 'demo-ballclub', auth_time: now, user_id: uid, sub: uid, iat: now, exp: now + 3600, email, email_verified: o.verified !== false, provider_id: o.anon ? 'anonymous' : undefined, firebase: { sign_in_provider: o.provider || (o.anon ? 'anonymous' : 'google.com'), identities: {} } })}.`; };
async function db(method, p, body, tok, hdrs) {
  const h = Object.assign({ 'content-type': 'application/json' }, hdrs || {}); if (!tok) h.authorization = 'Bearer owner';
  const r = await fetch(`${DB}/${p}.json?ns=${NS}${tok && tok !== 'none' ? '&auth=' + tok : ''}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  let j = null; try { j = await r.json(); } catch (e) {} return { ok: r.ok, status: r.status, v: j };
}
async function loadRules(file) { const r = await fetch(`${DB}/.settings/rules.json?ns=${NS}`, { method: 'PUT', headers: { authorization: 'Bearer owner' }, body: fs.readFileSync(file || process.env.RULES || REPO + '/database.rules.json') }); if (!r.ok) throw new Error('rules: ' + await r.text()); }
async function browser() {
  const req = require('module').createRequire('/tmp/emu/chrome.cjs'), c = req('@sparticuz/chromium'), C = c.default || c, { chromium } = req('playwright-core');
  return chromium.launch({ executablePath: await C.executablePath(), args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'], headless: true });
}
// One person on one phone. Everything but this machine is blocked.
async function phone(br, o = {}) {
  const ctx = await br.newContext(Object.assign({ viewport: { width: 390, height: 844 }, serviceWorkers: o.sw ? 'allow' : 'block', permissions: ['notifications'] }, o.ctx || {}));
  await ctx.route(u => !/^(localhost|127\.0\.0\.1)$/.test(u.hostname), r => r.abort());
  await ctx.addInitScript(`try{localStorage.setItem('fakePhone',${JSON.stringify(o.name || 'p1')});${o.tour ? '' : "localStorage.setItem('lybsScheduleTourDoneCoach','1');localStorage.setItem('lybsScheduleTourDoneBoard','1');"}}catch(e){}`);
  const pg = await ctx.newPage(); pg.errs = []; pg.toasts = [];
  pg.on('pageerror', e => pg.errs.push(String(e))); pg.on('dialog', d => d.accept());
  await pg.exposeFunction('__toastLog', t => pg.toasts.push(t)).catch(() => {});
  await ctx.addInitScript(`window.addEventListener('DOMContentLoaded',()=>{const f=window.showToast;window.showToast=function(t){window.__toastLog(String(t));return f&&f.apply(this,arguments)}})`);
  return pg;
}
const URLP = `http://localhost:${PORT}/`;
const oob = async email => { const r = await (await fetch(`${AUTH}/emulator/v1/projects/demo-ballclub/oobCodes`)).json(); return (r.oobCodes || []).filter(x => x.email.toLowerCase() === email.toLowerCase()); };
const clearAuth = () => fetch(`${AUTH}/emulator/v1/projects/demo-ballclub/accounts`, { method: 'DELETE', headers: { authorization: 'Bearer owner' } });
const ekey = e => e.toLowerCase().replace(/\./g, ',');
async function until(fn, ms = 8000) { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 60)); } return v; }
const text = pg => pg.evaluate(() => document.body.innerText).catch(() => '');
const signInGoogle = async (pg, email, name, url) => { await pg.goto(url || URLP + 'schedule.html'); await pg.waitForSelector('[data-go-google]'); await pg.evaluate(w => { window.__nextGoogle = w; }, { email, name }); await pg.click('[data-go-google]'); };
module.exports = { REPO, PORT, URLP, serve, token, db, loadRules, browser, phone, oob, clearAuth, ekey, until, text, signInGoogle };
