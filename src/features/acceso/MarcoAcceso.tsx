import type { ReactNode } from 'react'
import { AvisoDemo } from '../demo/AvisoDemo'
import { useModoDemo } from '../demo/contextoDemo'

interface Props {
  titulo: string
  /** Foto de la canasta con el sello encima. Solo en Entrar. */
  foto?: boolean
  children: ReactNode
}

/**
 * Marco común de las pantallas de acceso. Sin foto, una barra con el sello; con foto, arriba en el
 * celular y a la izquierda en pantallas anchas. La foto se encoge en pantallas bajas para que la
 * contraseña se vea sin desplazarse en un celular de 360 × 640.
 */
export function MarcoAcceso({ titulo, foto = false, children }: Props) {
  const modoDemo = useModoDemo()
  return (
    <div className="flex min-h-dvh flex-col bg-costal pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] text-tinta">
      <title>{`${titulo} · MurlotApp`}</title>
      {modoDemo ? <AvisoDemo /> : null}
      {foto ? null : (
        <header className="border-b-2 border-noche">
          <div className="mx-auto flex h-[3.375rem] max-w-md items-center gap-2.5 px-4">
            <img src="/marca/sello.png" alt="Grupo Murlota" width={36} height={36} className="size-9 shrink-0" />
            <p className="font-titulo text-[1.1875rem] font-extrabold text-noche">MurlotApp</p>
          </div>
        </header>
      )}
      <div className={foto ? 'flex flex-1 flex-col lg:grid lg:grid-cols-2' : 'flex flex-1 flex-col'}>
        {foto ? (
          <div className="relative h-[min(12.5rem,25svh)] shrink-0 lg:sticky lg:top-0 lg:h-dvh lg:self-start">
            <img
              src="/marca/canasta.jpg"
              alt=""
              width={720}
              height={576}
              className="absolute inset-0 size-full object-cover object-[50%_55%]"
            />
            <img
              src="/marca/sello.png"
              alt="Grupo Murlota"
              width={72}
              height={72}
              // En demostración, el aviso de arriba (50 px) empuja la foto: el sello sube lo mismo para verse completo.
              className={`absolute -bottom-7 left-4 size-18 rounded-full bg-white p-1 sm:left-[max(1rem,calc(50%-13rem))] lg:left-10 lg:size-24 ${modoDemo ? 'lg:bottom-23' : 'lg:bottom-10'}`}
            />
          </div>
        ) : null}
        <main
          id="contenido"
          className={`mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 pb-8 ${foto ? 'pt-10 lg:justify-center lg:py-10' : 'pt-6'}`}
        >
          <h1 className="text-[2rem] leading-[1.05]">{titulo}</h1>
          {children}
        </main>
      </div>
    </div>
  )
}
