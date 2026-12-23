/** Aro que gira mientras algo trabaja. Decorativo: siempre va junto a un texto («Guardando…»). */
export function Giro({ className = 'size-5' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 animate-spin rounded-full border-3 border-current border-t-transparent motion-reduce:animate-none ${className}`}
    />
  )
}
