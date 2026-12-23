/** Un celular que encuadra un frasco. Decorativo: el texto del paso dice lo mismo. */
export function DibujoFoto() {
  return (
    <svg
      viewBox="0 0 96 96"
      fill="none"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="h-[96px] w-auto shrink-0 self-center stroke-noche"
    >
      {/* El celular, con el botón de la cámara */}
      <rect x="18" y="1" width="60" height="94" rx="7" />
      <circle cx="48" cy="83" r="6" />
      {/* El encuadre */}
      <path d="M26 20v-8h8M62 12h8v8M70 62v8h-8M34 70h-8v-8" />
      {/* El frasco, con tapa y etiqueta */}
      <path d="M41 19h14v7H41zM43 26v5c-5 1.500-7 4-7 8v24h24V39c0-4-2-6.500-7-8v-5M36 44h24M36 55h24" />
    </svg>
  )
}

/** Compartir en iPhone: un cuadro con una flecha hacia arriba. Decorativo. */
export function DibujoCompartir() {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="size-12 shrink-0 stroke-noche"
    >
      <path d="M17 18h-6v26h26V18h-6" />
      <path d="M24 31V4M16 12l8-8 8 8" />
    </svg>
  )
}

/** Agregar a Inicio en iPhone: un cuadro con un signo de más. Decorativo. */
export function DibujoAgregarInicio() {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="size-12 shrink-0 stroke-noche"
    >
      <rect x="7" y="7" width="34" height="34" rx="7" />
      <path d="M24 16v16M16 24h16" />
    </svg>
  )
}
