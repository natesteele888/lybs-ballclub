// Team Schedule phone alerts (schedule.html, js/schedule-alerts.js).
// Its own small service worker, registered with the scope
// ./schedule-alerts/ so it never takes over the Coaches app's sw.js: it
// only shows the alerts the league's script sends through Firebase Cloud
// Messaging, and opens the Team Schedule when one is tapped.
// The Firebase web config comes in on the address (all public values).
importScripts(
  'https://cdnjs.cloudflare.com/ajax/libs/firebase/11.2.0/firebase-app-compat.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/firebase/11.2.0/firebase-messaging-compat.min.js'
);
const q = new URL(self.location.href).searchParams;
firebase.initializeApp({ apiKey: q.get('k'), projectId: q.get('p'), messagingSenderId: q.get('s'), appId: q.get('a') });
const messaging = firebase.messaging();

const HOME = new URL('schedule.html', self.location.href).href;
// Only open pages on this site, whatever the message says.
const safeLink = l => { try { const u = new URL(l || HOME, self.location.href); return u.origin === self.location.origin ? u.href : HOME; } catch (e) { return HOME; } };

messaging.onBackgroundMessage(p => {
  const d = (p && p.data) || {};
  return self.registration.showNotification(String(d.title || 'LYBS Team Schedule').slice(0, 80), {
    body: String(d.body || '').slice(0, 240),
    icon: './assets/images/icon-192.png',
    badge: './assets/images/badge-96.png',
    tag: String(d.tag || 'lybs-schedule').slice(0, 60),
    data: { link: safeLink(d.link) },
  });
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const link = safeLink(e.notification.data && e.notification.data.link);
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if (c.url.indexOf('schedule.html') !== -1 && 'focus' in c) return c.focus();
    return self.clients.openWindow(link);
  }));
});
