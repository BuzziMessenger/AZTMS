import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';

interface PushNotificationPayload {
  title?: string;
  body?: string;
  tripId?: string;
  tripNumber?: number;
  url?: string;
}

interface SwWindowClient {
  url: string;
  focused?: boolean;
  focus: () => Promise<SwWindowClient>;
  postMessage: (message: unknown) => void;
}

interface SwScope {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
  skipWaiting: () => Promise<void>;
  registration: {
    showNotification: (
      title: string,
      options?: NotificationOptions & { vibrate?: number[]; renotify?: boolean; data?: unknown }
    ) => Promise<void>;
  };
  clients: {
    matchAll: (options?: { type?: string; includeUncontrolled?: boolean }) => Promise<SwWindowClient[]>;
    openWindow: (url: string) => Promise<SwWindowClient | null>;
  };
  location: { origin: string };
  addEventListener: (type: string, listener: (event: any) => void) => void;
}

declare global {
  interface Window {
    __WB_MANIFEST?: Array<{ url: string; revision: string | null }>;
  }
}

const sw = self as unknown as SwScope;

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST || []);
void sw.skipWaiting();
clientsClaim();

sw.addEventListener('push', (event: { data?: { json: () => PushNotificationPayload; text: () => string }; waitUntil: (p: Promise<unknown>) => void }) => {
  let payload: PushNotificationPayload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    try {
      const txt = event.data ? event.data.text() : '';
      if (txt) payload = { body: txt };
    } catch {
      payload = {};
    }
  }

  const title = payload.title || 'AZexpress · Nieuwe rit klaargemaakt';
  const body = payload.body || 'Er staat een nieuwe rit voor je klaar.';
  const tripId = payload.tripId || '';
  const url = payload.url || (tripId ? `/?trip=${encodeURIComponent(tripId)}` : '/');

  event.waitUntil(
    sw.registration.showNotification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: tripId ? `trip-${tripId}` : 'azexpress-trip',
      renotify: true,
      vibrate: [200, 100, 200],
      data: { tripId, url },
    })
  );
});

sw.addEventListener('notificationclick', (event: { notification: { close: () => void; data?: { tripId?: string; url?: string } }; waitUntil: (p: Promise<unknown>) => void }) => {
  event.notification.close();
  const tripId = event.notification.data?.tripId || '';
  const targetUrl = event.notification.data?.url || (tripId ? `/?trip=${encodeURIComponent(tripId)}` : '/');

  event.waitUntil(
    sw.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(sw.location.origin)) {
          await client.focus();
          client.postMessage({ type: 'OPEN_TRIP', tripId });
          return;
        }
      }
      await sw.clients.openWindow(targetUrl);
    })
  );
});
