// Minimal service worker -- satisfies the "installable" PWA criteria and
// caches the app shell so it still opens on a weak sideline connection, same
// pattern as the ASL Bengals app's sw.js. Network-first: live data always
// needs a real connection, this only covers the fallback.
//
// IMPORTANT: bump CACHE_NAME every time index.html/BUILD_V or css/styles.css's
// ?v= gets bumped, or a phone that installed this weeks ago can keep falling
// back to a stale shell indefinitely.
//
// SHELL_FILES deliberately lists bare paths, no ?v= query string -- the
// fetch handler below matches with {ignoreSearch: true}, so a request for
// js/util.js?v=82 still hits the entry cached as js/util.js. That means
// this list never needs editing just because index.html's ?v= number
// changed -- only CACHE_NAME needs to keep moving (already a hard rule
// above), which blows away the old cache and installs fresh content under
// these same bare keys. Without every JS module listed here, a true dead
// zone at the field didn't just show stale data -- it broke outright: the
// shell loaded but every tab's own module was missing, since only
// index.html/styles.css/manifest.json were ever cached.
const CACHE_NAME = 'lybs-ballclub-shell-20270102b';
// Only ever delete our own caches. Every natesteele888.github.io app shares
// one origin and so one Cache Storage, so deleting "everything but ours"
// wiped other apps' offline copies (Power Program, Toolbox...) on each update.
const CACHE_PREFIX = 'lybs-ballclub-shell-';
const SHELL_FILES = [
  './index.html',
  './schedule.html',
  './access.html',
  './js/access-admin.js',
  './js/schedule-alerts.js',
  './css/lybs-look.css',
  './css/simple-schedule.css',
  './js/simple-schedule.js',
  './css/desk-calendar.css',
  './js/desk-calendar.js',
  './css/coaching.css',
  './js/coaching.js',
  './data/drill-layer.json',
  './css/styles.css',
  './css/situations.css',
  './manifest.json',
  './js/access-control.js',
  './js/board-invite.js',
  './js/announcements.js',
  './js/archive.js',
  './js/auth.js',
  './js/backend.js',
  './js/list-sync.js',
  './js/calendar-export.js',
  './js/calendar-family.js',
  './js/calendar-view.js',
  './js/cloud-auth.js',
  './js/club-logos.js',
  './js/coach-notes.js',
  './js/data-admin.js',
  './js/field-tablets.js',
  './js/depth-chart.js',
  './js/drill-ath.js',
  './js/drill-baserunning.js',
  './js/drill-pitching.js',
  './js/duty.js',
  './js/equipment.js',
  './js/family-join.js',
  './js/fan-view.js',
  './js/field-directions.js',
  './js/field-schedule.js',
  './js/field-photos.js',
  './js/game-card.js',
  './js/game-preview.js',
  './js/gamechanger.js',
  './js/google-auth.js',
  './js/homepage.js',
  './js/team-sponsor.js',
  './js/identity.js',
  './js/league-events.js',
  './js/league-info.js',
  './js/league-schedule.js',
  './js/league-teams.js',
  './js/lineup-builder.js',
  './js/nav-history.js',
  './js/pitch-smart.js',
  './js/play-diagram.js',
  './js/player-benchmarks.js',
  './js/practice-catalog.js',
  './js/practice-plan.js',
  './js/practices.js',
  './js/public-view.js',
  './js/roster.js',
  './js/rsvp.js',
  './js/event-sheet.js',
  './js/rules.js',
  './js/pitch-count-import.js',
  './js/mac-report.js',
  './js/schedule.js',
  './js/signals.js',
  './js/signup.js',
  './js/situations.js',
  './js/song-requests.js',
  './js/social-submit.js',
  './js/card-photos.js',
  './js/standings.js',
  './js/stats-import.js',
  './js/team-access.js',
  './js/team-alerts.js',
  './js/team-config.js',
  './js/team-details.js',
  './js/team-feed.js',
  './js/team-page.js',
  './js/team-registry.js',
  './js/tonight.js',
  './js/up-next.js',
  './js/family-gear.js',
  './js/util.js',
  './js/weather.js',
  // The app's own images and data files. Without these, the shell opened
  // with no signal but the Situations trainer, League info, Rules,
  // History and Fall Schedule all came up empty ("isn't available right
  // now"), since every one of them fetches a file from data/ on first
  // open. Fetched with ?v=BUILD_V, which ignoreSearch below still matches.
  './assets/fonts/dm-sans.woff2',
  './assets/fonts/bebas-neue.woff2',
  './assets/images/badge-96.png',
  './assets/images/icon-192.png',
  './assets/images/lybs-icon.png',
  './assets/images/lybs-wordmark.png',
  './data/league-info.json',
  './data/lybs-dates.json',
  './data/league-practice-plans.json',
  './data/mac-league-clubs.json',
  './data/mac-league-fall-2026-schedule.json',
  './data/pitch-smart-rules.json',
  './data/practice-catalog-seed.json',
  './data/responsibilities.csv',
  './data/rules-seed.json',
  './data/season-archive.json',
  './data/situations.csv',
  './data/skill-benchmarks-seed.json',
  './data/standings-seed.json',
  './data/team-details-seed.json',
];

// The Firebase scripts index.html loads from a CDN. Without a saved copy,
// Google sign-in breaks outright with no signal.
const CDN_FILES = [
  'https://cdnjs.cloudflare.com/ajax/libs/firebase/11.2.0/firebase-app-compat.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/firebase/11.2.0/firebase-auth-compat.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/firebase/11.2.0/firebase-messaging-compat.min.js',
];

self.addEventListener('install', (event) => {
  // No .catch() swallowing a failed addAll -- cache.addAll is all-or-nothing,
  // so if even one shell file fails to fetch (a flaky connection, exactly
  // the scenario this file exists to survive), letting the rejection
  // propagate keeps the browser on the previous, fully-working worker and
  // retries this install later. skipWaiting() only runs once every shell
  // file is actually cached, which also means activate's cleanup below
  // never runs against a half-populated cache.
  event.waitUntil(
    caches.open(CACHE_NAME)
      // cache: 'reload' goes to the server. Without it a file the browser saved
      // in the last hour, before this update, went in as part of the new one.
      .then((cache) => cache.addAll(SHELL_FILES.map((f) => new Request(f, { cache: 'reload' }))).then(() =>
        // Best effort: a CDN hiccup must never block the install. The next
        // visit with signal fills these in when the worker updates.
        Promise.all(CDN_FILES.map((u) => cache.add(u).catch(() => {})))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names
        .filter((n) => n.startsWith(CACHE_PREFIX) && n !== CACHE_NAME)
        .map((n) => caches.delete(n)))
    )
  );
  self.clients.claim();
});

function timeout(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Each page keeps its own saved copy. Any other page (division-check.html...)
// waits for the network rather than opening as a different app.
const PAGES = ['schedule.html', 'access.html'];
function pageKey(url) {
  const name = new URL(url).pathname.split('/').pop();
  if (!name || name === 'index.html' || !/\.html$/.test(name)) return './index.html';
  return PAGES.includes(name) ? './' + name : null;
}
// Pages that opened from the saved copy: their scripts come from it too, so
// one page is never half this version and half the next.
const savedPages = new Set();
// Is the saved copy of this file the version the page is asking for? Right
// after an update a phone can have the new page and last week's scripts.
async function rightVersion(request) {
  const u = new URL(request.url), v = u.searchParams.get('v');
  if (!v || !u.href.startsWith(self.registration.scope)) return true;
  const want = `${u.href.slice(self.registration.scope.length).split('?')[0]}?v=${v}`;
  for (const p of ['./index.html'].concat(PAGES.map((x) => './' + x))) {
    const page = await caches.match(p);
    const text = page ? await page.text() : '';
    if (text.includes(want) || text.includes(`BUILD_V = '${v}'`)) return true;
  }
  return false;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  // Navigating to the bare scope root (a bookmark, a home-screen icon
  // added without the manifest's exact start_url, a plain shared link)
  // never matches a cache entry keyed by the resolved './index.html' URL
  // SHELL_FILES caches it under -- pageKey sends those to that one entry.
  const opening = request.mode === 'navigate';
  const cacheKey = opening ? pageKey(request.url) : request;
  // ignoreSearch: a request for js/util.js?v=82 still matches the entry
  // cached as js/util.js -- see SHELL_FILES' header comment above.
  const saved = () => (cacheKey ? caches.match(cacheKey, { ignoreSearch: true, ignoreVary: true }) : Promise.resolve(undefined));
  event.respondWith((async () => {
    if (!opening && savedPages.has(event.clientId) && request.url.startsWith(self.registration.scope)) {
      const same = await saved();
      if (same) return same;
    }
    const networkPromise = fetch(request).catch(() => null);
    // On a weak sideline connection fetch() can sit pending a long time
    // before it ever rejects -- race it against a short timeout instead of
    // only falling back once the network definitively fails, so a slow
    // link gets the cached shell promptly instead of a long hang.
    const early = await Promise.race([networkPromise, timeout(2500)]);
    if (early) return early;
    const cached = await saved();
    // Nothing saved for this request -- wait out the slow network instead
    // of failing outright. A saved copy from another version waits a while too.
    if (!cached) return (await networkPromise) || Response.error();
    if (!opening && !(await rightVersion(request))) {
      const late = await Promise.race([networkPromise, timeout(15000)]);
      if (late) return late;
    }
    if (opening && event.resultingClientId) savedPages.add(event.resultingClientId);
    return cached;
  })());
});

// Phone alerts sent by functions/index.js: walk-up song requests
// (js/song-requests.js), and the family side's team alerts, schedule
// changes, families waiting to join and photos waiting for a yes
// (js/team-alerts.js, functions/family-alerts.js).
// Branded so Android doesn't show a plain white square: the badge is the
// Knight helmet as a white silhouette on clear (Android draws the status-bar
// badge from its shape alone), and the big icon is the full-color crest.
// The payload only ever says the team, the event and the time, or which
// player and song for walk-up requests.
// A tap opens one of this app's own tabs; the payload can only pick which
// one, from this list, never an address of its own.
const ALERT_TABS = ['#walkup-songs', '#upnext', '#feed', '#access', '#fields'];
function alertTab(d) { return ALERT_TABS.includes(d && d.url) ? d.url : '#walkup-songs'; }

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { body: event.data ? event.data.text() : '' }; }
  const title = String(d.title || 'LYBS Select').slice(0, 80);
  const urgent = d.urgent === true;
  event.waitUntil(self.registration.showNotification(title, {
    body: String(d.body || '').slice(0, 200),
    tag: String(d.tag || 'walkup-songs').slice(0, 60),
    icon: './assets/images/icon-192.png',
    badge: './assets/images/badge-96.png',
    renotify: urgent,
    vibrate: urgent ? [200, 100, 200] : [120],
    data: { url: alertTab(d) },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL('./' + alertTab(event.notification.data), self.registration.scope).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope) && 'focus' in w) { try { await w.navigate(url); } catch (e) {} return w.focus(); }
    }
    return self.clients.openWindow(url);
  })());
});
