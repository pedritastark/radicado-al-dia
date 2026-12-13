import { clavePush, quitarPush, suscribirPush } from "./api";

export type EstadoAvisos = "cargando" | "no_soportado" | "bloqueado" | "inactivo" | "activo";

export const soportaAvisos = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function registro() {
  return (await navigator.serviceWorker.getRegistration("/")) ?? navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

export async function estadoAvisos(): Promise<EstadoAvisos> {
  if (!soportaAvisos()) return "no_soportado";
  if (Notification.permission === "denied") return "bloqueado";
  const r = await navigator.serviceWorker.getRegistration("/");
  const s = await r?.pushManager.getSubscription();
  return s && Notification.permission === "granted" ? "activo" : "inactivo";
}

/** La clave VAPID llega en base64 url; el navegador la pide en bytes. */
function bytes(base64: string) {
  const b = atob((base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

/** Pide permiso, suscribe este navegador y lo registra en el servidor. Devuelve el estado final. */
export async function activarAvisos(): Promise<EstadoAvisos> {
  if (!soportaAvisos()) return "no_soportado";
  const permiso = await Notification.requestPermission();
  if (permiso !== "granted") return permiso === "denied" ? "bloqueado" : "inactivo";
  const r = await registro();
  await navigator.serviceWorker.ready;
  const { clave } = await clavePush();
  const s = (await r.pushManager.getSubscription()) ?? (await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(clave) }));
  await suscribirPush(s.toJSON());
  return "activo";
}

export async function desactivarAvisos(): Promise<EstadoAvisos> {
  const r = await navigator.serviceWorker.getRegistration("/");
  const s = await r?.pushManager.getSubscription();
  if (s) {
    await quitarPush(s.endpoint).catch(() => {});
    await s.unsubscribe();
  }
  return "inactivo";
}
