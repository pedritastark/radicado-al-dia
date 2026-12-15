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

// Inicio: el problema, en palabras del abogado.
await pg.goto("http://localhost:3000/"); await w(800);
await tarjeta(`${LOGO}
  <div style="font:600 30px system-ui;max-width:900px;text-align:center">Revisar 100 procesos toma unas 4 horas al día</div>
  <div style="font:400 20px/1.5 system-ui;color:#cbd5e1;max-width:860px;text-align:center">Actuaciones en la CPNU, lo contencioso en SAMAI, estados y autos en Publicaciones Procesales.
  Y los expedientes llegan al correo en enlaces con clave que vencen sin aviso.</div>
  <div style="font:500 18px system-ui;color:#93c5fd">Así se ve todo desde un solo lugar →</div>`);
await w(6000);
await quitarTarjeta(); await w(500);

// 1. Ingreso (el cronómetro empieza aquí)
await pg.evaluate(() => sessionStorage.removeItem("__ini"));
await paso(1, "Entra con el correo donde le llegan los expedientes");
await clic(pg.locator("input[type=email]")); await pg.keyboard.type("abogada.demo@ejemplo.co", { delay: 32 }); await w(300);
await clic(pg.locator("button[type=submit]"));
await pg.waitForURL("**/bandeja"); await w(1500);

// Revisión automática
await clic(pg.getByRole("button", { name: /^Revisión/ })); await w(600);
await paso(1, "LitiGO ya revisó sus 22 procesos en CPNU, SAMAI y Publicaciones");
await siEsta(pg.getByText(/Hoy se revisaron tus 22 procesos|tus 22 procesos/).first()); await w(1600);
await siEsta(pg.getByText("revisados hoy en fuente oficial")); await w(1300);

// 7. Resumen: lo urgente primero
await clic(pg.getByRole("button", { name: /^Resumen/ })); await w(700);
await paso(7, "Lo urgente primero: accesos vencidos, notificaciones y audiencias");
await siEsta(pg.getByText("No tienes acceso al expediente").first()); await w(1300);
await siEsta(pg.getByText(/El acceso al expediente vence/).first()); await w(1300);
await siEsta(pg.getByText("Te notificaron:").first()); await w(1000);

// 2 y 4. Procesos, expediente y nuevo acceso
await clic(pg.getByRole("button", { name: /^Procesos/ })); await w(700);
await paso(2, "Cada proceso con el enlace a su expediente y el estado del acceso");
await clic(pg.getByText("11001-31-03-004-2026-00123-00")); await w(1300);
await siEsta(pg.getByText("Abrir expediente")); await w(1300);
await paso(4, "¿El acceso vence o ya venció? Pide uno nuevo al despacho con un clic");
await clic(pg.getByRole("button", { name: /Pedir renovación|Solicitar nuevo acceso/ })); await w(1900);
await clic(pg.getByRole("button", { name: "Ya la envié" })); await w(900);

// 3. Novedades con su fuente oficial
await clic(pg.getByRole("button", { name: /^Novedades/ })); await w(700);
await paso(3, "Qué cambió desde la última revisión, cada novedad con su fuente oficial y fecha");
await clic(pg.getByText("Radicación y reparto", { exact: true })); await w(1200);
await ir(pg.getByTitle("Ver en SAMAI")); await w(1800);
await paso(3, "Después de revisarla, la convierte en una tarea");
await clic(pg.getByRole("button", { name: "Crear tarea" })); await w(900);
await clic(pg.getByPlaceholder("Ej.: Radicar memorial de pruebas")); await pg.keyboard.type("Esperar respuesta al memorial (solicitud 51872)", { delay: 26 }); await w(300);
await clic(pg.getByText("Esperar decisión del juez")); await w(400);
await clic(pg.locator("[role=dialog]").getByRole("button", { name: "Crear tarea" })); await w(1000);

// 5. Memorial por etapas
await clic(pg.getByRole("button", { name: /^Memoriales/ })); await w(700);
await paso(5, "Cada memorial por etapas: radicado → recibido → incorporado → tramitado");
await clic(pg.getByText("Solicitud 51872")); await w(1200);
await siEsta(pg.getByText("etapa actual")); await w(1600);

// 6. Agenda
await clic(pg.getByRole("button", { name: /^Agenda/ })); await w(700);
await paso(6, "Todas las audiencias y tareas en una sola agenda");
await siEsta(pg.getByText(/tarea.* vencida/i).first()); await w(1100);
await siEsta(pg.getByText(/Audiencia/).first()); await w(1500);

// Cierre: el tiempo medido y la invitación
const seg = await pg.evaluate(() => { const s = Math.floor((Date.now() - Number(sessionStorage.__ini)) / 1000); sessionStorage.removeItem("__paso"); return s; });
await tarjeta(`${LOGO}
  <div style="font:600 28px system-ui">22 procesos revisados en ${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, "0")} min</div>
  <div style="font:400 20px/1.5 system-ui;color:#cbd5e1;max-width:820px;text-align:center">Qué cambió, a qué expedientes tienes acceso, qué memoriales siguen en trámite y qué requiere tu atención.</div>
  <div style="font:600 22px system-ui;color:#93c5fd;margin-top:6px">¿Lo probamos con tus procesos reales?</div>
  <div style="font:400 14px system-ui;color:#94a3b8;max-width:820px;text-align:center">Solo metadatos y enlaces a la fuente oficial · no guarda el contenido de los expedientes · los avisos son informativos y no reemplazan la notificación judicial</div>`);
await w(6000);
const v = pg.video(); await ctx.close(); await b.close();
console.log(JSON.stringify({ video: await v.path(), segundosRevision: seg }));
