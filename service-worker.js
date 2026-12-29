self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || self.registration.scope);
  if (target.origin !== self.location.origin || !target.href.startsWith(self.registration.scope)) return;

  event.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(clients => {
    const aperta = clients.find(client => client.url.startsWith(self.registration.scope));
    return aperta ? aperta.focus() : self.clients.openWindow(target.href);
  }));
});
