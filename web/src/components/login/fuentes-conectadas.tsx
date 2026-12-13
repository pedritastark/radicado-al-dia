// Diagrama del panel del login: el abogado al centro, conectado a las seis fuentes.

const FUENTES = [
  { nombre: "Correo inscrito", trae: "Enlaces de expedientes y citaciones", lado: "izq", y: 46 },
  { nombre: "Expediente SGDE", trae: "Expediente electrónico compartido", lado: "izq", y: 160 },
  { nombre: "SAMAI", trae: "Contencioso administrativo", lado: "izq", y: 274 },
  { nombre: "CPNU", trae: "Actuaciones por radicado", lado: "der", y: 46 },
  { nombre: "Publicaciones Procesales", trae: "Estados, autos y traslados", lado: "der", y: 160 },
  { nombre: "API Consejo de Estado", trae: "Procesos, solicitudes y audiencias", lado: "der", y: 274 },
] as const;

// Lienzo de 520 x 320; el centro está en (260, 160).
const W = 520;
const H = 320;
const CX = 260;
const CY = 160;
const R = 58; // radio del nodo central
const X_IZQ = 168; // donde terminan las líneas del lado izquierdo
const X_DER = 352;

export function FuentesConectadas() {
  return (
    <div className="relative mx-auto w-full max-w-[640px]" style={{ aspectRatio: `${W} / ${H}` }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" aria-hidden>
        {FUENTES.map((f) => {
          const x2 = f.lado === "izq" ? X_IZQ : X_DER;
          const ang = Math.atan2(f.y - CY, x2 - CX);
          const x1 = CX + Math.cos(ang) * R;
          const y1 = CY + Math.sin(ang) * R;
          return (
            <g key={f.nombre}>
              <line x1={x1} y1={y1} x2={x2} y2={f.y} stroke="white" strokeOpacity="0.35" strokeWidth="1" />
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={f.y}
                stroke="white"
                strokeOpacity="0.9"
                strokeWidth="1.25"
                strokeDasharray="2 10"
                className="animate-[flujo_1.6s_linear_infinite]"
              />
              <circle cx={x2} cy={f.y} r="3" fill="white" />
            </g>
          );
        })}
        <circle cx={CX} cy={CY} r={R} fill="white" fillOpacity="0.08" stroke="white" strokeOpacity="0.45" />
        <circle cx={CX} cy={CY} r={R + 10} fill="none" stroke="white" strokeOpacity="0.12" />
      </svg>

      {/* Nodo central */}
      <div
        className="absolute flex flex-col items-center justify-center text-center"
        style={{ left: `${((CX - R) / W) * 100}%`, top: `${((CY - R) / H) * 100}%`, width: `${((2 * R) / W) * 100}%`, height: `${((2 * R) / H) * 100}%` }}
      >
        <span className="text-[15px] leading-tight font-semibold">Abogado</span>
        <span className="text-xs leading-tight text-white/65">o firma</span>
      </div>

      {/* Fuentes */}
      {FUENTES.map((f) => (
        <div
          key={f.nombre}
          className={`absolute -translate-y-1/2 ${f.lado === "izq" ? "text-right" : "text-left"}`}
          style={
            f.lado === "izq"
              ? { right: `${((W - X_IZQ + 12) / W) * 100}%`, top: `${(f.y / H) * 100}%`, width: "31%" }
              : { left: `${((X_DER + 12) / W) * 100}%`, top: `${(f.y / H) * 100}%`, width: "31%" }
          }
        >
          <p className="text-sm leading-tight font-semibold">{f.nombre}</p>
          <p className="mt-1 text-xs leading-snug text-white/65">{f.trae}</p>
        </div>
      ))}
    </div>
  );
}
