// Graba la página oficial del proceso en SAMAI (navegador visible, sin alterar nada).
import { chromium } from "playwright-core";
const b = await chromium.launch({ headless: false, executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: "video-samai", size: { width: 1440, height: 900 } } });
const pg = await ctx.newPage(); const t0 = Date.now();
await pg.goto("https://samai.consejodeestado.gov.co/Vistas/Casos/list_procesos.aspx?guid=258993333003202600390002589933", { waitUntil: "load" });
const listo = (Date.now() - t0) / 1000; await pg.waitForTimeout(3500);
const v = pg.video(); await ctx.close(); await b.close();
console.log(JSON.stringify({ samai: await v.path(), listo }));
