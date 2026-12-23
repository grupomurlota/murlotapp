import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { ListaFilas } from '../../components/FilaLista'
import { Seccion } from '../../components/Seccion'
import { AvisosGuardado } from './Avisos'
import { cambiarModulo } from './datosCatalogos'
import { mensajeErrorCatalogo } from './errores'
import { InsigniaActivo } from './InsigniaActivo'
import { RenglonAcciones } from './RenglonAcciones'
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
    <Seccion titulo="Módulos" detalle="Activa los que operan en este centro. Al desactivar uno, su historia se conserva.">
      <AvisosGuardado error={error} exito={exito} />
      <ListaFilas aria-label="Módulos del centro" className="md:grid md:grid-cols-2 md:gap-x-10">
        {TIPOS_MODULO.map((tipo) => {
          const activo = modulos.find((m) => m.tipo === tipo)?.activo === true
          const etiqueta = ETIQUETAS_MODULO[tipo]
          return (
            <RenglonAcciones
              key={tipo}
              titulo={etiqueta}
              estado={<InsigniaActivo activo={activo} />}
              acciones={
                <Boton
                  variante="enlace"
                  ocupado={ocupado === tipo}
                  textoOcupado="Guardando…"
                  disabled={ocupado !== null}
                  onClick={() => void cambiar(tipo, !activo)}
                >
                  {activo ? 'Desactivar' : 'Activar'} <span className="sr-only">{etiqueta}</span>
                </Boton>
              }
            />
          )
        })}
      </ListaFilas>
    </Seccion>
  )
}
