// Service worker de LitiGO: muestra los avisos urgentes que envía el servidor (Web Push),
// aunque la pestaña esté cerrada. No guarda nada ni lee datos del expediente.
self.addEventListener("push", (evento) => {
  let datos = {};
  try {
    datos = evento.data ? evento.data.json() : {};
  } catch {
    datos = { title: "LitiGO", body: evento.data ? evento.data.text() : "" };
  }
  evento.waitUntil(
    self.registration.showNotification(datos.title || "LitiGO", {
      body: datos.body || "",
      tag: datos.tag,
      renotify: Boolean(datos.tag),
      data: { url: datos.url || "/bandeja" },
      lang: "es-CO",
    })
  );
});

// Al tocar el aviso: si LitiGO ya está abierto se trae al frente; si no, se abre.
self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const url = new URL(evento.notification.data?.url || "/bandeja", self.location.origin).href;
  evento.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((ventanas) => {
      const abierta = ventanas.find((v) => v.url.startsWith(self.location.origin + "/bandeja"));
      if (abierta) return abierta.focus();
      return self.clients.openWindow(url);
    })
  );
});
