const appIcon = new URL('assets/icon-192.png', self.registration.scope).href;
self.addEventListener('push', function(event) {
    if (event.data) {
        try {
            const data = event.data.json();
            const title = data.title || 'PQD CRM';
            const options = {
                body: data.body || 'You have a new notification.',
                icon: data.icon || appIcon,
                badge: data.badge || appIcon,
                data: data.url || '/'
            };
            event.waitUntil(self.registration.showNotification(title, options));
            if ('setAppBadge' in navigator) {
                navigator.setAppBadge(1);
            }
        } catch(e) {
            event.waitUntil(self.registration.showNotification('PQD CRM', {
                icon: appIcon,
                body: event.data.text()
            }));
            if ('setAppBadge' in navigator) {
                navigator.setAppBadge(1);
            }
        }
    }
});

self.addEventListener('notificationclick', function(event) {
    event.notification.close();
    if ('clearAppBadge' in navigator) {
        navigator.clearAppBadge();
    }
    if (event.notification.data) {
        event.waitUntil(
            clients.openWindow(event.notification.data)
        );
    }
});
