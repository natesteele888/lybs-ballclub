// Team Schedule phone alerts (schedule.html, js/schedule-alerts.js).
// Its own small service worker, registered with the scope
// ./schedule-alerts/ so it never takes over the Coaches app's sw.js: it
// only shows the alerts the league's script sends through Firebase Cloud
// Messaging, and opens the Team Schedule when one is tapped.
//
// It reads each push itself rather than through Firebase's own worker
// code, which hands an alert to an open page instead of showing it. Here
// every alert shows as a banner, whether the page is open or not (Nathan,
// Dec 22: "It should be a banner on android and iOS"). An iPhone also
// stops sending alerts to a web app that gets one and shows nothing.
// renotify makes a second alert with the same tag buzz again instead of
// quietly replacing the first one.

const HOME = new URL('schedule.html', self.location.href).href;
// Only open pages on this site, whatever the message says.
const safeLink = l => { try { const u = new URL(l || HOME, self.location.href); return u.origin === self.location.origin ? u.href : HOME; } catch (e) { return HOME; } };

// What Firebase Cloud Messaging delivers: {data: {title, body, tag, link}, from, ...}.
function payload(event) {
  let p = null;
  try { p = event.data ? event.data.json() : null; } catch (e) { p = null; }
  if (!p && event.data) { try { p = { data: { body: event.data.text() } }; } catch (e) {} }
  const d = (p && (p.data || (p.notification && { title: p.notification.title, body: p.notification.body }))) || {};
  return d;
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  const d = payload(event);
  event.waitUntil(self.registration.showNotification(String(d.title || 'LYBS Practice Schedule').slice(0, 80), {
    body: String(d.body || 'Something changed on the schedule.').slice(0, 240),
    icon: './assets/images/icon-192.png',
    badge: './assets/images/badge-96.png',
    tag: String(d.tag || 'lybs-schedule').slice(0, 60),
    renotify: true,
    data: { link: safeLink(d.link) },
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const link = safeLink(e.notification.data && e.notification.data.link);
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if (c.url.indexOf('schedule.html') !== -1 && 'focus' in c) return c.focus();
    return self.clients.openWindow(link);
  }));
});
