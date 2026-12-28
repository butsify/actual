'use strict';

self.addEventListener('push', event => {
  const payload = {
    title: 'Actual',
    body: 'Es gibt neue Transaktionen.',
    url: '/accounts',
    tag: 'actual-bank-sync',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        if (typeof parsed.title === 'string' && parsed.title.trim()) {
          payload.title = parsed.title;
        }
        if (typeof parsed.body === 'string' && parsed.body.trim()) {
          payload.body = parsed.body;
        }
        if (
          typeof parsed.url === 'string' &&
          parsed.url.startsWith('/') &&
          !parsed.url.startsWith('//')
        ) {
          payload.url = parsed.url;
        }
        if (typeof parsed.tag === 'string' && parsed.tag.trim()) {
          payload.tag = parsed.tag;
        }
      }
    } catch {
      // Keep default notification payload when event data is not valid JSON.
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/android-chrome-192x192.png',
      badge: '/favicon-32x32.png',
      tag: payload.tag,
      data: { url: payload.url },
    }),
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const requested = event.notification.data && event.notification.data.url;
  const targetUrl =
    typeof requested === 'string' &&
    requested.startsWith('/') &&
    !requested.startsWith('//')
      ? requested
      : '/accounts';

  event.waitUntil(
    (async () => {
      const clientsList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of clientsList) {
        if (new URL(client.url).origin === self.location.origin) {
          await client.navigate(targetUrl);
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })(),
  );
});
