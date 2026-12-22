import type { ReactNode } from 'react'
import { AvisoDemo } from '../demo/AvisoDemo'
import { useModoDemo } from '../demo/contextoDemo'

/** Marco común de las pantallas de acceso: título de la app y una tarjeta centrada. */
export function MarcoAcceso({ titulo, children }: { titulo: string; children: ReactNode }) {
  const modoDemo = useModoDemo()
  return (
    <div className="flex min-h-dvh flex-col bg-costal">
      {modoDemo ? <AvisoDemo /> : null}
      <header className="bg-murlota px-4 py-6 text-white">
        <p className="mx-auto max-w-md font-titulo text-3xl font-extrabold">MurlotApp</p>
      </header>
      <main id="contenido" className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-8">
        <h1 className="font-titulo text-3xl font-extrabold text-tinta">{titulo}</h1>
        {children}
      </main>
    </div>
  )
}
