// Builds the scheduler demo for its own address (a Firebase Hosting preview channel).
//   node scripts/schedule-demo/build.mjs OUT_DIR KEY_FILE
// OUT_DIR gets index.html (the sign-in page), demo.bin (the demo, locked with a new key)
// and firebase.json. KEY_FILE gets the key, which goes in the database at
// schedDemo/{email with dots as commas}, never in the repo. README.md has the steps.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '../..');
const [out, keyFile] = process.argv.slice(2);
if (!out || !keyFile) { console.error('Give an output folder and a key file.'); process.exit(1); }
const read = f => fs.readFileSync(path.join(root, f), 'utf8'), mine = f => fs.readFileSync(path.join(here, f), 'utf8');
const safe = s => s.replace(/<\/script/g, '<\\/script').replace(/<!--/g, '<\\!--');
const font = css => css.replace(/url\("\.\.\/(assets\/fonts\/[\w-]+\.woff2)"\)/g, (m, f) => `url("data:font/woff2;base64,${fs.readFileSync(path.join(root, f)).toString('base64')}")`);
const season = mine('season.json').trim(), v = crypto.createHash('sha1').update(season + mine('demo.js') + mine('desk.js') + mine('demo.css')).digest('hex').slice(0, 8);

const places = JSON.parse(read('data/league-info.json')).facilities.filter(x => x.home); // the league's own fields, for the address and directions
const LEAVE_OUT = ['js/schedule-alerts.js', 'js/coaching.js', 'js/google-auth.js', 'js/rsvp.js']; // no phone alerts, coaching side, league sign-in or who's going
let html = read('schedule.html');
const sub = (re, fn) => { if (!html.match(re)) throw new Error('no match: ' + re); html = html.replace(re, fn); };
sub(/<script defer src="https:\/\/cdnjs[^"]*"><\/script>\n/g, '');
sub(/window\.FIREBASE_DB_URL = '[^']*';/, "window.FIREBASE_DB_URL = 'MOCK'; // the demo keeps its schedule in this browser only");
sub(/<title>[^<]*<\/title>/, '<title>LYBS scheduler demo</title>');
sub(/<link rel="icon"[\s\S]*?schedule\.webmanifest">\n/, '');
sub(/<link rel="preload"[^>]*as="font"[^>]*>\n/, '');
sub(/<link rel="stylesheet" href="(css\/[\w-]+\.css)\?v=\d+">\n/g, (m, f) => (f === 'css/coaching.css' ? '' : `<style>\n${font(read(f))}\n</style>\n`));
sub(/<script defer>\n  if \('serviceWorker'[\s\S]*?<\/script>\n/, '');
sub('</head>', () => `<style>\n${mine('demo.css')}\n</style>\n</head>`);
sub(/<script defer src="(js\/[a-z-]+\.js)\?v=\d+"><\/script>\n/g, (m, f) => {
  if (LEAVE_OUT.includes(f)) return '';
  const more = f === 'js/util.js' ? `\n</script>\n<script>\nwindow.DEMO_V = '${v}'; window.DEMO_SEASON = ${safe(season)}; window.DEMO_PLACES = ${safe(JSON.stringify(places))};\n${safe(mine('desk.js'))}
${safe(mine('demo.js'))}` : f === 'js/field-schedule.js' ? `\n</script>\n<script>\n${safe(read('js/schedule-intake.js'))}` : '';
  let src = read(f);
  const swap = (a, b) => { if (!src.includes(a)) throw new Error(`${f} changed: ${a.slice(0, 60)}`); src = src.replaceAll(a, b); };
  // A game that's put back on: refused when a practice was booked in its place meanwhile.
  // The app's own check misses this (Dec 30, told the booking crew); drop this once it's in js/field-schedule.js.
  if (f === 'js/field-schedule.js' && !/const back = !st/.test(src)) swap("const u = {}, x = now.slot, stamp = nowStamp(), word = st ? offWord(st).toLowerCase() : 'back on';", "const back = !st && !at.away && runsInto(now.state, at.key, runsTo(now.state.settings, Object.assign({}, now.slot, { date: at.key.split('/')[0], time: at.key.split('/')[1] })));\n    if (back) { window.showToast(intoWhy(now.state, back)); return false; }\n    const u = {}, x = now.slot, stamp = nowStamp(), word = st ? offWord(st).toLowerCase() : 'back on';");
  // The phone screens show only the times left, as the booking check has them.
  if (f === 'js/simple-schedule.js') {
    src = src.replace(/T\.blocksFor\(s, d\)(\.forEach\(b => \{[^\n]*?slotAt\((state|st)\.slots)/g, (m, rest, v) => `T.leftBlocks(${v}, d)${rest}`);
    swap(": T.blocksFor(s, d);\n    const extra", ": T.leftBlocks(st, d);\n    const extra");
  }
  if (f === 'js/simple-schedule.js') { // the demo's calendar opens the app's own sheets
    const at = '_who: () => who };'; if (!src.includes(at)) throw new Error('SimpleSchedule changed');
    const go = fn => `async (f, k) => { if (f !== view.fieldId && !(await goField(f))) return; ${fn}(k); }`;
    src = src.replace(at, `_who: () => who, _event: ${go('openEvent')}, _book: ${go('openBook')}, _ask: ${go('openAsk')} };`);
  }
  return `<script>/* ${f} */\n${safe(src)}${more}\n</script>\n`;
});
html = html.replace('<script defer>', '<script>');
if (/src="js\/|firebaseio\.com|cdnjs/.test(html.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''))) throw new Error('the demo still points at something live');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'site/assets/images'), { recursive: true });
for (const f of ['lybs-icon.png', 'lybs-primary.png', 'favicon-32.png']) fs.copyFileSync(path.join(root, 'assets/images', f), path.join(out, 'site/assets/images', f));
const key = crypto.randomBytes(32), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv);
const bin = Buffer.concat([iv, c.update(html, 'utf8'), c.final(), c.getAuthTag()]);
fs.writeFileSync(path.join(out, 'site/demo.bin'), bin);
const fonts = (font(read('css/lybs-look.css')).match(/@font-face\s*{[^}]*}/g) || []).join('\n');
fs.writeFileSync(path.join(out, 'site/index.html'), mine('gate.html').replace('/*FONTS*/', () => fonts).replace('/*V*/', crypto.createHash('sha1').update(bin).digest('hex').slice(0, 10)));
fs.writeFileSync(path.join(out, 'firebase.json'), JSON.stringify({ hosting: { public: 'site', headers: [{ source: '**', headers: [{ key: 'Cache-Control', value: 'no-cache' }, { key: 'X-Robots-Tag', value: 'noindex, nofollow' }] }] } }, null, 2));
fs.writeFileSync(keyFile, key.toString('base64'), { mode: 0o600 });
if (process.env.DEMO_PLAIN) fs.writeFileSync(process.env.DEMO_PLAIN, html); // for the page checks only
console.log('demo built, version', v, html.length, 'bytes');
