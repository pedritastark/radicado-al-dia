# LitiGO para el jurado (túnel desde un equipo del equipo)

La app corre en un equipo del equipo, en Colombia, y se publica con una URL HTTPS de Cloudflare.
Así las consultas a la CPNU, SAMAI y Publicaciones salen desde Colombia, como en todas las pruebas.

## Qué ve el jurado

- La URL abre el ingreso con dos pestañas: **Abogados** (entra con **su propio correo**) y **Personas** (consulta pública por radicado, sin iniciar sesión). Su cuenta nace con una copia de los 22 procesos de demo: novedades, accesos, memoriales, audiencias y tareas.
- Solo ve su cuenta. Lo que cambia un juez no lo ve otro.
- Puede **agregar hasta 5 radicados reales** (botón **+** → Proceso). Cada uno se consulta en vivo en las fuentes oficiales.
- **"Revisar ahora"** funciona una vez cada 10 minutos por cuenta.
- No hay revisiones automáticas, ni al ingresar ni por horario, para no gastar créditos de Croma.
- Funciona en el celular, incluidos los avisos del navegador, porque la URL es HTTPS.

## Requisitos (una sola vez)

1. **Node.js 20 o superior.**
2. **cloudflared.**
   - En Mac: `brew install cloudflared`.
   - En Windows o Linux: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
3. **El repo al día:** `git pull origin main`.
4. **`backend/.env`:** se copia de `backend/.env.example` y se llena `CROMA_API_KEY`.
   - La llave se pasa por un canal privado, **nunca por git ni por el chat del grupo**.
   - Sin la llave, la app funciona, pero los procesos de lo contencioso (SAMAI) no se consultan.
   - Las claves de los avisos (VAPID) las genera el script si faltan.

## Arrancar

En Mac o Linux, desde la raíz del repo:

```bash
./scripts/jurado.sh
```

En Windows, en **Git Bash** o **WSL**.

El script hace todo lo siguiente:
- instala dependencias;
- compila el front en modo producción;
- arranca el backend en modo jurado y el front;
- abre el túnel y muestra la URL:

```
════════════════════════════════════════════════════════════
  LitiGO para el jurado:  https://algo-al-azar.trycloudflare.com
════════════════════════════════════════════════════════════
```

Esa URL es la que se comparte con el jurado. **Ctrl+C** cierra todo.

## Durante la evaluación

- **El equipo debe quedar encendido, con red y sin dormir.** En Mac el script evita que se duerma; en Windows hay que desactivar la suspensión.
- **La URL cambia cada vez que se reinicia el túnel.** Si se reinicia, hay que mandar la nueva. Para una URL fija hace falta una cuenta de Cloudflare con dominio (un túnel con nombre). Otra opción es publicarla en Render con una dirección fija: `docs/DESPLIEGUE.md`.
- **Registros:** `.jurado-logs/` (`backend.log`, `web.log`, `tunel.log`).
- **Para volver a la demo original:** detener el script, borrar `backend/data/jurado.db` y volver a arrancar.
- **Puertos:** el backend solo escucha en este equipo (`localhost:3001`). Lo único público es el front, por el túnel, y el front le pasa `/api` al backend.

## Radicados para probar "agregar"

Cualquier proceso público, sin reserva, de 23 dígitos. Por ejemplo, uno del propio juez o uno de la CPNU.
La revisión del proceso nuevo toma entre 30 segundos y 3 minutos.

## Seguridad y costos

- El ingreso no verifica el correo, por eso cada correo es una cuenta aparte con datos de demo. No se debe cargar información privada.
- La base del jurado (`backend/data/jurado.db`) no se sube a git. `backend/data/demo-jurado.db` es la plantilla limpia: solo la cuenta semilla, sin sesiones ni bitácora.
- **Créditos de Croma:**
  - SAMAI cuesta unos 10 créditos por consulta.
  - El tope de 5 procesos por cuenta y la pausa de 10 minutos limitan el gasto.
  - Las variables `DEMO_MAX_PROCESOS` y `DEMO_MINUTOS_REVISION` de `backend/.env` cambian esos límites.
