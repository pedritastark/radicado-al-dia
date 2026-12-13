import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: "video", size: { width: 1440, height: 900 } } });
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


// Consulta pública por radicado (Personas), sin iniciar sesión
await pg.goto("http://localhost:3000/"); await w(1200);
await paso(0, "Cualquier persona consulta su proceso con el radicado, sin iniciar sesión");
await clic(pg.getByRole("tab", { name: "Personas" })); await w(600);
await clic(pg.locator("#radicado")); await pg.keyboard.type("76001-40-03-032-2022-00372-00", { delay: 28 }); await w(250);
await clic(pg.getByRole("button", { name: "Consultar" }));
await pg.getByText("Dónde consultarlo").waitFor(); await w(700);
await paso(0, "Despacho, clase, última actuación y dónde consultarlo en las fuentes oficiales");
await ir(pg.getByText("JUZGADO 032 CIVIL MUNICIPAL DE CALI")); await w(1300);
await ir(pg.getByRole("link", { name: "CPNU" })); await w(900);
await ir(pg.getByRole("link", { name: "Correo del despacho" })); await w(900);
await ir(pg.getByRole("button", { name: /Síguelo en LitiGO/ })); await w(700);
await clic(pg.getByRole("tab", { name: "Abogados" })); await w(700);

// Ingreso (el cronómetro de la revisión empieza aquí)
await pg.evaluate(() => sessionStorage.removeItem("__ini"));
await paso(0, "El abogado ingresa con el correo donde recibe los expedientes");
await clic(pg.locator("input[type=email]")); await pg.keyboard.type("abogada.demo@ejemplo.co", { delay: 32 }); await w(300);
await clic(pg.locator("button[type=submit]"));
await pg.waitForURL("**/bandeja"); await w(1500);

// Revisión automática
await clic(pg.getByRole("button", { name: /^Revisión/ })); await w(600);
await paso(0, "LitiGO ya revisó sus 22 procesos en CPNU, SAMAI y Publicaciones");
await ir(pg.getByText("Hoy se revisaron tus 22 procesos")); await w(1600);
await ir(pg.getByText("revisados hoy en fuente oficial")); await w(1300);

// Resumen y Urgente
await clic(pg.getByRole("button", { name: /^Resumen/ })); await w(700);
await paso(0, "Resumen: lo urgente primero, para empezar por ahí");
await ir(pg.getByText("No tienes acceso al expediente").first()); await w(1300);
await ir(pg.getByText("El acceso al expediente vence el 15 de")); await w(1300);
await ir(pg.getByText("Te notificaron:").first()); await w(1000);

// Proceso: detalle, enlace al expediente, renovar acceso, historial
await clic(pg.getByRole("button", { name: /^Procesos/ })); await w(700);
await paso(0, "Ve sus procesos y el enlace a cada expediente");
await clic(pg.getByText("11001-31-03-004-2026-00123-00")); await w(1300);
await ir(pg.getByText("Abrir expediente")); await w(1300);
await paso(0, "Pide de nuevo el acceso sin rehacer la solicitud");
await clic(pg.getByRole("button", { name: /Pedir renovación|Solicitar nuevo acceso/ })); await w(1700);
await clic(pg.getByRole("button", { name: "Ya la envié" })); await w(900);
await pg.mouse.wheel(0, -1500); await w(300);
await clic(pg.getByRole("button", { name: "Ver historial" })); await w(600);
await paso(0, "…y el historial completo del proceso");
await ir(pg.getByText("Marcó que pidió un nuevo acceso al expediente")); await w(1300);
await ir(pg.getByText(/Compartió el expediente digital/).first()); await w(1300);

// Novedad de SAMAI → fuente oficial
await clic(pg.getByRole("button", { name: /^Novedades/ })); await w(700);
await paso(0, "Novedades desde la última revisión, cada una con su fuente oficial");
await clic(pg.getByText("Radicación y reparto", { exact: true })); await w(1100);
await ir(pg.getByTitle("Ver en SAMAI")); await w(500);
const [pop] = await Promise.all([ctx.waitForEvent("page"), (async () => { await pg.mouse.down(); await w(90); await pg.mouse.up(); })()]);
marcas.popIni = Date.now() - t0; await pop.close();
await w(3200); marcas.popFin = Date.now() - t0;

// Crear tarea desde la novedad
await paso(0, "Después de revisarla, la convierte en una tarea");
await clic(pg.getByRole("button", { name: "Crear tarea" })); await w(900);
await clic(pg.getByPlaceholder("Ej.: Radicar memorial de pruebas")); await pg.keyboard.type("Esperar respuesta al memorial (solicitud 51872)", { delay: 26 }); await w(300);
await clic(pg.getByText("Esperar decisión del juez")); await w(400);
await clic(pg.locator("[role=dialog]").getByRole("button", { name: "Crear tarea" })); await w(1000);

// Memorial
await clic(pg.getByRole("button", { name: /^Memoriales/ })); await w(700);
await paso(0, "Sigue ese memorial por etapas: radicada → tramitada");
await clic(pg.getByText("Solicitud 51872")); await w(1200);
await ir(pg.getByText("etapa actual")); await w(1500);

// Agenda y botón +
await clic(pg.getByRole("button", { name: /^Agenda/ })); await w(700);
await paso(0, "Audiencias y tareas con fecha en una sola agenda");
await ir(pg.getByText(/tarea.* vencida/i).first()).catch(() => {}); await w(1100);
await ir(pg.getByText("Audiencia de medida cautel").first()); await w(1300);
await ir(pg.getByText("Aportar pruebas", { exact: false }).first()).catch(() => {}); await w(1100);
await paso(0, "Y todo se agrega desde un solo botón");
await clic(pg.getByRole("button", { name: "Agregar" })); await w(1900);
await pg.keyboard.press("Escape"); await w(400);

// Cierre
await pg.evaluate(() => {
  const s = Math.floor((Date.now() - Number(sessionStorage.__ini)) / 1000);
  sessionStorage.removeItem("__paso");
  const f = document.createElement("div"); f.id = "__fin";
  f.innerHTML = `<div style="font:800 64px/1 system-ui;letter-spacing:-.04em">Liti<span style="opacity:.6">GO</span></div>
    <div style="font:600 26px system-ui">22 procesos al día en ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} min</div>
    <div style="font:400 19px system-ui;color:#cbd5e1;max-width:780px;text-align:center">Qué cambió, a qué expedientes tienes acceso, qué memoriales siguen en trámite y qué requiere tu atención. En un solo lugar.</div>
    <div style="font:400 14px system-ui;color:#94a3b8">CPNU · SAMAI · Publicaciones Procesales · correo inscrito · solo metadatos, avisos informativos</div>`;
  document.body.appendChild(f);
});
await w(3800);
const v = pg.video(); await ctx.close(); await b.close();
console.log(JSON.stringify({ main: await v.path(), ...marcas }));
