import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { Tarjeta } from '../../components/Tarjeta'
import { AvisoError, AvisoExito } from './Avisos'
import { cambiarModulo } from './datosCatalogos'
import { mensajeErrorCatalogo } from './errores'
import { InsigniaActivo } from './InsigniaActivo'
import { ETIQUETAS_MODULO, TIPOS_MODULO, type ModuloCentro, type TipoModulo } from './tipos'

interface Props {
  cliente: SupabaseClient
  centroId: string
  modulos: ModuloCentro[]
  alCambiar: (cambio: (actual: ModuloCentro[]) => ModuloCentro[]) => void
}

/** Los ocho tipos de módulo con su estado; cada uno se activa o desactiva (nunca se borra). */
export function ModulosCentro({ cliente, centroId, modulos, alCambiar }: Props) {
  const [ocupado, setOcupado] = useState<TipoModulo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)

  async function cambiar(tipo: TipoModulo, activo: boolean) {
    const existente = modulos.find((m) => m.tipo === tipo)
    setOcupado(tipo)
    setError(null)
    setExito(null)
    try {
      const nuevo = await cambiarModulo(cliente, centroId, tipo, activo, existente)
      alCambiar((actual) => [...actual.filter((m) => m.id !== nuevo.id && m.tipo !== nuevo.tipo), nuevo])
      setExito(`${ETIQUETAS_MODULO[tipo]}: ${activo ? 'activado' : 'desactivado'}.`)
    } catch (e) {
      setError(mensajeErrorCatalogo(e))
    } finally {
      setOcupado(null)
    }
  }

  return (
    <Tarjeta titulo="Módulos">
      <p className="mb-3 text-base text-tinta-2">Activa los módulos que operan en este centro. Un módulo desactivado se conserva con su historia.</p>
      <ul className="grid gap-2 md:grid-cols-2" aria-label="Módulos del centro">
        {TIPOS_MODULO.map((tipo) => {
          const activo = modulos.find((m) => m.tipo === tipo)?.activo === true
          const etiqueta = ETIQUETAS_MODULO[tipo]
          return (
            <li key={tipo} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-costal p-3">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{etiqueta}</span>
                <InsigniaActivo activo={activo} />
              </span>
              <Boton
                variante="secundario"
                disabled={ocupado !== null}
                onClick={() => void cambiar(tipo, !activo)}
                aria-label={`${activo ? 'Desactivar' : 'Activar'} ${etiqueta}`}
              >
                {ocupado === tipo ? 'Guardando…' : activo ? 'Desactivar' : 'Activar'}
              </Boton>
            </li>
          )
        })}
      </ul>
      <div className="mt-3 flex flex-col gap-2">
        <AvisoError mensaje={error} />
        <AvisoExito mensaje={exito} />
      </div>
    </Tarjeta>
  )
}
