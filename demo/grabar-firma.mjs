// Video de LitiGO para una firma de abogados: el problema, los 7 pasos con cronómetro y la invitación al piloto.
// Preparar (una copia de la base, nunca la original):
//   cp backend/data/demo-jurado.db /tmp/demo.db && sqlite3 /tmp/demo.db < demo/preparar-grabacion.sql
//   backend: DEMO_JURADO=1 MODO_DATOS=vivo DB_PATH=/tmp/demo.db API_HOST=localhost PORT=3001 npm start
//   web: NEXT_PUBLIC_API_URL="" NEXT_PUBLIC_DEMO_JURADO=1 npm run build && npm start -- -p 3000   (en modo dev se congela)
// Grabar: CARPETA_VIDEO=video node demo/grabar-firma.mjs   (necesita playwright-core y Google Chrome)
import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: process.env.CARPETA_VIDEO || "video", size: { width: 1440, height: 900 } } });
await ctx.addInitScript(() => {
  const css = `nextjs-portal{display:none!important}
  #__cur{position:fixed;z-index:2147483647;width:22px;height:22px;margin:-4px 0 0 -4px;pointer-events:none;transition:transform .08s}
  #__cur.down{transform:scale(.8)}
  #__cap{position:fixed;z-index:2147483646;left:50%;bottom:26px;transform:translateX(-50%);display:flex;gap:14px;align-items:center;
    background:rgba(15,23,42,.92);color:#fff;font:600 17px/1.2 system-ui,-apple-system,sans-serif;padding:12px 20px;border-radius:999px;box-shadow:0 8px 30px rgba(0,0,0,.25);pointer-events:none}
  #__cap .n{background:#3b82f6;border-radius:999px;padding:3px 10px;font-size:14px}
  #__cap .t{font-variant-numeric:tabular-nums;color:#93c5fd;font-weight:500}
  #__fin{position:fixed;inset:0;z-index:2147483645;background:rgba(15,23,42,.94);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;font-family:system-ui,-apple-system,sans-serif}`;
  const poner = () => {
    if (document.getElementById("__cur") || !document.body) return;
    const s = document.createElement("style"); s.textContent = css; document.head.appendChild(s);
    const c = document.createElement("div"); c.id = "__cur";
    c.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 2l16 9-7 2-3 7z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    const p = JSON.parse(sessionStorage.__pos || "[720,450]"); c.style.left = p[0] + "px"; c.style.top = p[1] + "px";
    document.body.appendChild(c);
    addEventListener("mousemove", (e) => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; sessionStorage.__pos = JSON.stringify([e.clientX, e.clientY]); }, true);
    addEventListener("mousedown", () => c.classList.add("down"), true);
    addEventListener("mouseup", () => c.classList.remove("down"), true);
    const cap = document.createElement("div"); cap.id = "__cap"; cap.style.display = "none"; document.body.appendChild(cap);
    const pinta = () => {
      const d = sessionStorage.__paso; if (!d) { cap.style.display = "none"; return; }
      const [n, txt] = JSON.parse(d); const ini = Number(sessionStorage.__ini || Date.now());
      const s = Math.floor((Date.now() - ini) / 1000);
      cap.style.display = "flex";
      cap.innerHTML = `<span>${txt}</span><span class="t">⏱ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}</span>`;
    };
    setInterval(pinta, 250); pinta();
  };
  document.readyState === "loading" ? addEventListener("DOMContentLoaded", poner) : poner();
});
const pg = await ctx.newPage(); pg.setDefaultTimeout(15000);
const t0 = Date.now(); const marcas = {};
const paso = (n, txt) => pg.evaluate(([n, txt]) => { if (!sessionStorage.__ini) sessionStorage.__ini = String(Date.now()); sessionStorage.__paso = JSON.stringify([n, txt]); }, [n, txt]);
const ir = async (loc, pausa = 350) => {
  const l = loc.first(); await l.scrollIntoViewIfNeeded(); const r = await l.boundingBox();
  await pg.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 22 }); await pg.waitForTimeout(pausa);
};
const clic = async (loc, pausa = 350) => { await ir(loc, pausa); await pg.mouse.down(); await pg.waitForTimeout(90); await pg.mouse.up(); };
const w = (ms) => pg.waitForTimeout(ms);
const siEsta = async (loc) => { try { await loc.first().waitFor({ timeout: 2000 }); await ir(loc); } catch {} };


// Pantalla completa con texto (inicio y cierre).
const tarjeta = (html) => pg.evaluate((html) => {
  document.getElementById("__fin")?.remove();
  const f = document.createElement("div"); f.id = "__fin"; f.innerHTML = html; document.body.appendChild(f);
}, html);
const quitarTarjeta = () => pg.evaluate(() => document.getElementById("__fin")?.remove());
const LOGO = `<div style="font:800 64px/1 system-ui;letter-spacing:-.04em">Liti<span style="opacity:.6">GO</span></div>`;
const menu = (nombre) => clic(pg.getByRole("button", { name: new RegExp(`^${nombre}`) }));

// Inicio: el problema, en palabras del abogado.
await pg.goto("http://localhost:3000/"); await w(800);
await tarjeta(`${LOGO}
  <div style="font:600 30px system-ui;max-width:900px;text-align:center">Revisar 100 procesos toma unas 4 horas al día</div>
  <div style="font:400 20px/1.5 system-ui;color:#cbd5e1;max-width:860px;text-align:center">Actuaciones en la CPNU, lo contencioso en SAMAI, estados y autos en Publicaciones Procesales.
  Y los expedientes llegan al correo en enlaces con clave que vencen sin aviso.</div>
  <div style="font:500 18px system-ui;color:#93c5fd">Así se ve todo desde un solo lugar →</div>`);
await w(5500);
await quitarTarjeta(); await w(400);

// 1. Ingreso (el cronómetro empieza aquí)
await pg.evaluate(() => sessionStorage.removeItem("__ini"));
await paso(1, "Entra con el correo donde le llegan los expedientes");
await clic(pg.locator("input[type=email]")); await pg.keyboard.type("abogada.demo@ejemplo.co", { delay: 30 }); await w(250);
await clic(pg.locator("button[type=submit]"));
await pg.waitForURL("**/bandeja"); await w(1400);

// 7. Resumen
await paso(7, "Lo urgente primero: audiencias, accesos por vencer y memoriales en trámite");
await siEsta(pg.getByText("No tienes acceso al expediente").first()); await w(1200);
await siEsta(pg.getByText(/El acceso al expediente vence/).first()); await w(1200);
await siEsta(pg.getByText("Memoriales en trámite").first()); await w(1000);

// Revisión automática
await menu("Revisión"); await w(500);
await paso(3, "Cada mañana revisa solo sus procesos en CPNU, SAMAI y Publicaciones");
await siEsta(pg.getByText(/Hoy se revisaron tus \d+ procesos/).first()); await w(1500);

// 3. Novedades con documento oficial
await menu("Novedades"); await w(600);
await paso(3, "Qué cambió, con su fecha y su documento en la fuente oficial");
await clic(pg.getByText("Auto admite tutela").first()); await w(1000);
await siEsta(pg.getByText("Documento", { exact: true })); await w(1500);

// Correo leído con IA y audiencia propuesta
await paso(3, "La IA lee los correos del despacho y entiende qué piden");
await clic(pg.getByText("Requerimiento del despacho por correo").first()); await w(2200);
await menu("Agenda"); await w(600);
await paso(6, "Encontró la audiencia en el auto: se agrega a la agenda con un clic");
await siEsta(pg.getByText(/LitiGO leyó el auto y encontró/)); await w(1300);
await clic(pg.getByRole("button", { name: "Agregar a la agenda" })); await w(1500);
await paso(6, "Todas las audiencias y tareas en una sola agenda");
await siEsta(pg.getByText(/Audiencia/).first()); await w(1300);

// 2 y 4. Proceso: en qué va, acceso al expediente y renovación
await menu("Procesos"); await w(600);
await paso(2, "Cada proceso: en qué va, su última decisión y el acceso al expediente");
await clic(pg.getByText("11001-31-03-004-2026-99902-00").first()); await w(1200);
await siEsta(pg.getByText(/Última decisión/).first()); await w(1300);
// Registrar un enlace que llegó por otro lado
await paso(4, "¿Un enlace llegó a otro correo? Pégalo y queda asociado al proceso");
await clic(pg.getByRole("button", { name: "Registrar otro enlace" })); await w(2200);
await clic(pg.getByRole("button", { name: "Cancelar" })); await w(400);
await paso(4, "¿El acceso vence o ya venció? Pide uno nuevo al despacho con un clic");
await clic(pg.getByRole("button", { name: /Pedir renovación|Solicitar nuevo acceso/ })); await w(1800);
await clic(pg.getByRole("button", { name: "Ya la envié" })); await w(800);

// Historial de actuaciones
await pg.mouse.wheel(0, -1500); await w(300);
await clic(pg.getByRole("button", { name: "Ver historial" })); await w(600);
await paso(2, "Todas las actuaciones del proceso, en orden y con su fuente");
await pg.mouse.wheel(0, 500); await w(1600); await pg.mouse.wheel(0, -500); await w(400);
await clic(pg.getByRole("button", { name: "Volver al proceso" })); await w(600);

// Asistente con IA
await clic(pg.getByRole("button", { name: "Preguntar sobre este proceso" })); await w(700);
await paso(2, "Pregúntale al proceso: responde solo con lo registrado y cita cada fuente");
await clic(pg.getByRole("button", { name: "¿Qué pasó en el último mes?" }));
// Espera la respuesta: primero aparece "Revisando lo registrado…" y luego se reemplaza por los párrafos con citas.
const pensando = pg.getByText(/Revisando lo registrado/i).first();
await pensando.waitFor({ timeout: 10000 }).catch(() => {});
await pensando.waitFor({ state: "detached", timeout: 90000 }); await w(1200);
await pg.mouse.move(1500, 500, { steps: 10 }); await pg.mouse.wheel(0, 300); await w(3500);
await clic(pg.getByRole("button", { name: "Close" }).last()); await w(500);

// 5. Memoriales
await menu("Memoriales"); await w(600);
await paso(5, "Cada memorial por etapas: radicado → recibido → incorporado → tramitado");
await clic(pg.getByText("Solicitud 51872")); await w(1200);
await siEsta(pg.getByText("etapa actual")); await w(1500);

// Agregar procesos (uno a uno o desde Excel)
await paso(2, "Agrega procesos por radicado o carga todos desde un Excel");
await clic(pg.getByRole("button", { name: "Agregar" })); await w(1800);
await pg.keyboard.press("Escape"); await w(300);

// Cierre
const seg = await pg.evaluate(() => { const s = Math.floor((Date.now() - Number(sessionStorage.__ini)) / 1000); sessionStorage.removeItem("__paso"); return s; });
await tarjeta(`${LOGO}
  <div style="font:600 28px system-ui">Todo esto en ${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, "0")} min, desde un solo lugar</div>
  <div style="font:400 20px/1.5 system-ui;color:#cbd5e1;max-width:840px;text-align:center">Qué cambió, a qué expedientes tienes acceso, qué memoriales siguen en trámite y qué requiere tu atención. Con IA que lee correos y autos, y responde sobre cada proceso.</div>
  <div style="font:600 22px system-ui;color:#93c5fd;margin-top:6px">¿Lo probamos con tus procesos reales?</div>
  <div style="font:400 14px system-ui;color:#94a3b8;max-width:860px;text-align:center">Procesos reales consultados en vivo; los marcados "de ejemplo" son ficticios · solo metadatos y enlaces a la fuente oficial · los avisos no reemplazan la notificación judicial</div>`);
await w(6500);
const v = pg.video(); await ctx.close(); await b.close();
console.log(JSON.stringify({ video: await v.path(), segundos: seg }));
