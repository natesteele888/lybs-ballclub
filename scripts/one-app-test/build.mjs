// Builds the one-app test copy: node scripts/one-app-test/build.mjs OUT_DIR
// The app's own files, unchanged, beside an index.html that swaps the league's
// database for made-up data. Publish the folder as a private page.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '../..'), out = process.argv[2];
if (!out) { console.error('Give an output folder.'); process.exit(1); }
const read = f => fs.readFileSync(path.join(root, f), 'utf8'), put = (f, v) => { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.writeFileSync(path.join(out, f), v); };
fs.rmSync(out, { recursive: true, force: true });
const OUT = ['js/schedule-alerts.js', 'js/coaching.js', 'js/google-auth.js', 'js/cloud-auth.js'], season = fs.readFileSync(path.join(here, 'season.json'), 'utf8').trim();
const places = JSON.parse(read('data/league-info.json')).facilities.filter(x => x.home);
const V = crypto.createHash('sha1').update(season).digest('hex').slice(0, 8);
let html = read('schedule.html');
const css = [...html.matchAll(/href="(css\/[\w-]+\.css)/g)].map(m => m[1]).filter(f => f !== 'css/coaching.css').concat('css/one-app.css');
const js = [...html.matchAll(/src="(js\/[\w-]+\.js)/g)].map(m => m[1]).filter(f => !OUT.includes(f));
js.splice(js.indexOf('js/simple-schedule.js'), 0, 'js/field-parks-list.js', 'js/field-parks.js', 'js/announcer.js', 'js/game-day.js', 'js/song-form.js', 'js/family-songs.js', 'js/one-app.js');
for (const f of [...new Set(css.concat(js))]) put(f, read(f));
put('js/field-parks-list.js', read('js/field-parks-list.js').replace(/,\s*"v": "\w+"/g, '')); // plain addresses: a private page keeps its own versions
for (const f of ['lybs-icon.png', 'lybs-wordmark.png']) { fs.mkdirSync(path.join(out, 'assets/images'), { recursive: true }); fs.copyFileSync(path.join(root, 'assets/images', f), path.join(out, 'assets/images', f)); }
if (fs.existsSync(path.join(root, 'assets/fields'))) fs.cpSync(path.join(root, 'assets/fields'), path.join(out, 'assets/fields'), { recursive: true });
fs.mkdirSync(path.join(out, 'assets/fonts'), { recursive: true }); for (const f of ['dm-sans.woff2', 'bebas-neue.woff2']) fs.copyFileSync(path.join(root, 'assets/fonts', f), path.join(out, 'assets/fonts', f));
put('demo/season.js', `window.DEMO_V = '${V}'; window.DEMO_SEASON = ${season};\nwindow.DEMO_PLACES = ${JSON.stringify(places)};\n`);
for (const f of ['demo.js', 'tunes.js', 'demo.css']) put(`demo/${f}`, fs.readFileSync(path.join(here, f), 'utf8'));
html = `<!DOCTYPE html>
<html lang="en" data-look="select">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>LYBS Team, test copy</title>
<meta name="claude:search" content="A test copy of a youth baseball and softball league's coaches app, with made-up teams and kids. A coach sees their schedule and books field time on a month or week calendar, keeps score of a game with three big buttons, plays each batter's walk-up song, and looks at the roster, results and standings. Light and royal blue with gold games. A switch at the top shows it as a coach or a board member.">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=Oswald:wght@400;500;600;700&family=Inter:wght@400;500;600;700&display=swap">
${css.map(f => `<link rel="stylesheet" href="${f}">`).join('\n')}
<link rel="stylesheet" href="demo/demo.css">
</head>
<body>
<div id="app"><div class="ssLoading">Loading…</div></div>
<script>window.FIREBASE_API_KEY = ''; window.FIREBASE_AUTH_DOMAIN = ''; window.FIREBASE_DB_URL = 'MOCK'; // kept in this browser only</script>
<script src="demo/season.js"></script>
<script src="demo/demo.js"></script>
<script src="demo/tunes.js"></script>
${js.map(f => `<script src="${f}"></script>`).join('\n')}
</body>
</html>
`;
put('index.html', html);
if (/firebaseio\.com|cdnjs/.test(html)) throw new Error('points at something live');
const all = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? all(path.join(d, e.name)) : path.join(d, e.name)));
console.log('built', V, all(out).length, 'files');
