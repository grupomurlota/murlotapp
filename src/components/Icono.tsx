import type { ReactNode } from 'react'

/**
 * Íconos SVG en línea (trazo de 2 px, 24 × 24). Siempre van junto a una palabra:
 * son decorativos para el lector de pantalla (`aria-hidden`).
 */
const TRAZOS = {
  inicio: (
    <>
      {/* Casa */}
      <path d="M3 11.5 12 4l9 7.5" />
      <path d="M5.5 9.5V20h13V9.5" />
      <path d="M10 20v-5.5h4V20" />
    </>
  ),
  cuenta: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
    </>
  ),
  hoy: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
      <path d="m9 15 2 2 4-4" />
    </>
  ),
  capturar: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M8 8h8M8 12h5M12 17h0" />
      <path d="M15 15v4M13 17h4" />
    </>
  ),
  parvadas: (
    <>
      {/* Huevo (sin raya abajo: parecía un foco) */}
      <path d="M12 3c4 0 6.5 6 6.5 10.500a6.5 6.5 0 0 1-13 0C5.5 9 8 3 12 3Z" />
    </>
  ),
  inventario: (
    <>
      <path d="M3 8 12 3l9 5v8l-9 5-9-5V8Z" />
      <path d="m3 8 9 5 9-5M12 13v8" />
    </>
  ),
  mas: (
    <>
      <circle cx="5" cy="12" r="1.5" />
      <circle cx="12" cy="12" r="1.5" />
      <circle cx="19" cy="12" r="1.5" />
    </>
  ),
  red: (
    <>
      <path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10Z" />
      <circle cx="12" cy="11" r="2.2" />
    </>
  ),
  indicadores: (
    <>
      <path d="M4 20V4M4 20h16" />
      <path d="M8 16v-4M12 16V8M16 16v-6" />
    </>
  ),
  campana: (
    <>
      <path d="M6 16V10a6 6 0 0 1 12 0v6l2 2H4l2-2Z" />
      <path d="M10 21h4M12 4V2.500" />
    </>
  ),
  alertas: (
    <>
      <path d="M12 3 2 20h20L12 3Z" />
      <path d="M12 10v4M12 17h0" />
    </>
  ),
  lista: (
    <>
      {/* Lista de cosas por hacer: dos hechas y una que falta */}
      <path d="m3 6 1.5 1.5L7.5 4.5M3 12.5 4.5 14l3-3M4.5 19h1M11 6h10M11 12.5h10M11 19h10" />
    </>
  ),
  abasto: (
    <>
      <path d="M2 6h11v10H2zM13 10h4l3 3v3h-7" />
      <circle cx="6" cy="18" r="2" />
      <circle cx="17" cy="18" r="2" />
    </>
  ),
  reportes: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M14 3v5h5M9 13h7M9 17h7" />
    </>
  ),
  administracion: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M17 8h5M17 12h5M19 16h3" />
    </>
  ),
  pendiente: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  enviado: (
    <>
      <path d="m3 11 18-8-8 18-2-8-8-2Z" />
    </>
  ),
  completo: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 3 3 5-6" />
    </>
  ),
  enLinea: (
    <>
      <path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0" />
      <path d="M12 19.5h0" />
    </>
  ),
  sinSenal: (
    <>
      <path d="M2 9a15 15 0 0 1 6-3.4M22 9a15 15 0 0 0-9.5-3.9M5 12.5a10 10 0 0 1 4-2.3M19 12.5a10 10 0 0 0-2.4-1.7M8.5 16a5 5 0 0 1 7 0" />
      <path d="M12 19.5h0M3 3l18 18" />
    </>
  ),
  ver: (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  ocultar: (
    <>
      <path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </>
  ),
  llave: (
    <>
      {/* Llave: contraseña */}
      <circle cx="8" cy="15" r="4" />
      <path d="m10.8 12.2 9.2-9.2M16 7l3 3M14 9l2 2" />
    </>
  ),
  salir: (
    <>
      <path d="M14 4h5v16h-5M10 16l-4-4 4-4M6 12h10" />
    </>
  ),
  menu: (
    <>
      <path d="M4 6h16M4 12h16M4 18h16" />
    </>
  ),
  cerrar: (
    <>
      <path d="M6 6l12 12M18 6 6 18" />
    </>
  ),
  cambiar: (
    <>
      <path d="M4 8h13l-3-3M20 16H7l3 3" />
    </>
  ),
  sumar: (
    <>
      <path d="M12 5v14M5 12h14" />
    </>
  ),
  restar: (
    <>
      <path d="M5 12h14" />
    </>
  ),
  siguiente: (
    <>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </>
  ),
  atras: (
    <>
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </>
  ),
  camara: (
    <>
      <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
      <circle cx="12" cy="13.5" r="3.5" />
    </>
  ),
  reintentar: (
    <>
      <path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5" />
    </>
  ),
  error: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v6M12 16.5h0" />
    </>
  ),
  informacion: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7.500h0" />
    </>
  ),
  palomita: (
    <>
      {/* Palomita sola: «En línea», «Enviada» */}
      <path d="m5 12.5 4.5 4.500L19 7.5" />
    </>
  ),
  flecha: (
    <>
      {/* Punta a la derecha: el renglón abre algo */}
      <path d="m9 5 7 7-7 7" />
    </>
  ),
  lapiz: (
    <>
      <path d="M4 20l1-4.500L16.5 4a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19 4 20Z" />
      <path d="m14.5 6 3.5 3.5" />
    </>
  ),
  jeringa: (
    <>
      <path d="m17 3 4 4M19 5l-3 3M12.5 5.500l6 6M14.5 7.5 6 16v2h2l8.5-8.500M6 18l-3 3" />
      <path d="m10 12 2 2" />
    </>
  ),
  incubadora: (
    <>
      {/* Caja con puerta y un huevo adentro */}
      <rect x="3" y="3" width="18" height="16" rx="1.5" />
      <path d="M6 19v2M18 19v2M7.5 6.500h0M11 6.500h6" />
      <path d="M12 9.500c1.5 0 2.5 2 2.5 3.700a2.5 2.5 0 0 1-5 0c0-1.7 1-3.7 2.5-3.700Z" />
    </>
  ),
  gallina: (
    <>
      <path d="M6.5 8.500C6.5 6 8 4.5 9.8 4.500S13 6 13 8c0 2 1.5 3 3.5 2.500S20 8 21 6.500c.8 6-1.5 11-8 11-4.5 0-6.5-3-6.5-6.500Z" />
      <path d="m6.5 8-3 1.5 3 1.500M9.8 8h0M8 4.5 8.5 3l1.3 1L11 3l.5 1.700M11 17.500V21M15 17.300V21M9.5 21h2M13.5 21h2" />
    </>
  ),
  efectivo: (
    <>
      <rect x="2" y="6" width="20" height="12" rx="1.5" />
      <circle cx="12" cy="12" r="2.8" />
      <path d="M5.5 12h0M18.5 12h0" />
    </>
  ),
} satisfies Record<string, ReactNode>

export type NombreIcono = keyof typeof TRAZOS

interface Props {
  nombre: NombreIcono
  className?: string
}

export function Icono({ nombre, className = 'size-6' }: Props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {TRAZOS[nombre]}
    </svg>
  )
}
