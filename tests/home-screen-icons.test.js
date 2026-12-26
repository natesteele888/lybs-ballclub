// Run: node tests/home-screen-icons.test.js
// Every icon a page or its manifest names is a file in this repo, by a path
// that works at lybs-ballclub.web.app and on github.io alike.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let n = 0;
const there = (from, src) => { assert.ok(!/^(\/|https?:)/.test(src), `${from}: ${src} only works on one site`); assert.ok(fs.existsSync(path.join(root, src)), `${from}: ${src} is missing`); n++; };
const size = f => { const b = fs.readFileSync(path.join(root, f)); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; };
for (const page of ['index.html', 'schedule.html', 'access.html']) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  for (const [tag] of html.matchAll(/<link rel="(?:icon|apple-touch-icon|manifest)"[^>]*>/g)) there(page, tag.match(/href="([^"?]+)/)[1]);
}
for (const m of ['manifest.json', 'schedule.webmanifest']) {
  const icons = JSON.parse(fs.readFileSync(path.join(root, m), 'utf8')).icons;
  for (const i of icons) { there(m, i.src); assert.strictEqual(size(i.src), i.sizes, `${m}: ${i.src}`); }
  assert.ok(['192x192', '512x512'].every(s => icons.some(i => i.sizes === s && !/maskable/.test(i.purpose || ''))), `${m}: installing needs a 192 and a 512`);
}
console.log(`home screen icons: ${n} checks passed`);
