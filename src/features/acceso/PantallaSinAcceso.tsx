import { useState } from 'react'
import { Navigate } from 'react-router'
import { Boton, EnlaceBoton } from '../../components/Boton'
import { Icono } from '../../components/Icono'
import { rutaInicio } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { AvisoPantalla } from './AvisoPantalla'
import { MarcoAcceso } from './MarcoAcceso'
import { TEXTOS_SIN_ACCESO } from './textosTrato'
import { useTrato } from './useTrato'

/**
 * La cuenta existe pero está desactivada, en pausa o no tiene un rol vigente. En cuanto puede entrar,
 * sale sola a su inicio (Mando, Centros o portal).
 */
export function PantallaSinAcceso() {
  const { roles, estadoAcceso, destinoAcceso, revisarAcceso } = useSesion()
  const textos = TEXTOS_SIN_ACCESO[useTrato() ?? 'neutro']
  const [revision, setRevision] = useState<'en_curso' | 'sin_cambios' | null>(null)

  if (destinoAcceso === null && rutaInicio(roles) !== '/sin-acceso') return <Navigate to="/" replace />

  async function revisar() {
    setRevision('en_curso')
    await revisarAcceso()
    // Si algo cambió, esta pantalla ya cambió o se fue.
    setRevision('sin_cambios')
  }

  const acciones = (
    <>
      <div>
        <Boton ancho tamano="captura" onClick={() => void revisar()} ocupado={revision === 'en_curso'} textoOcupado="Revisando…">
          Revisar otra vez
        </Boton>
        {/* La región está siempre: así se anuncia lo que aparece después. */}
        <div role="status">
          {revision === 'sin_cambios' ? (
            <p className="flex items-start gap-2 pt-3 text-base leading-snug text-tinta">
              <Icono nombre="informacion" className="size-5 shrink-0 text-noche" />
              <span>{textos.sinCambios}</span>
            </p>
          ) : null}
        </div>
      </div>
      <EnlaceBoton to="/salir" variante="secundario" tamano="captura" ancho>
        Salir
      </EnlaceBoton>
    </>
  )

  // Sin estado (o con «activa»), a esta pantalla solo se llega porque la persona está desactivada.
  const estado = estadoAcceso?.estado ?? 'desactivada'
  if (destinoAcceso === '/sin-acceso' && (estado === 'desactivada' || estado === 'activa')) {
    return (
      <MarcoAcceso titulo={textos.desactivada}>
        <AvisoPantalla
          mensaje={textos.sinUso}
          detalle={textos.desactivadaDetalle}
          acciones={acciones}
        />
      </MarcoAcceso>
    )
  }
  if (destinoAcceso === '/sin-acceso') {
    return (
      <MarcoAcceso titulo={textos.pausa}>
        <AvisoPantalla
          icono="pendiente"
          tono="neutro"
          mensaje={textos.sinUso}
          detalle={textos.pausaDetalle}
          acciones={acciones}
        />
      </MarcoAcceso>
    )
  }
  return (
    <MarcoAcceso titulo={textos.sinRol}>
      <AvisoPantalla
        icono="pendiente"
        tono="neutro"
        mensaje={textos.sinRolMensaje}
        detalle={textos.sinRolDetalle}
        acciones={acciones}
      />
    </MarcoAcceso>
  )
}
