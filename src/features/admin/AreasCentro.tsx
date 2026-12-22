import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Tarjeta } from '../../components/Tarjeta'
import { AvisoError, AvisoExito, Confirmacion } from './Avisos'
import { archivarArea, crearArea, editarArea } from './datosCatalogos'
import { mensajeErrorCatalogo } from './errores'
import { FormularioArea } from './FormularioArea'
import { InsigniaActivo } from './InsigniaActivo'
import { ETIQUETAS_AREA, ETIQUETAS_MODULO, type Area, type DatosArea, type ModuloCentro } from './tipos'

interface Props {
  cliente: SupabaseClient
  centroId: string
  areas: Area[]
  modulos: ModuloCentro[]
  alCambiar: (cambio: (actual: Area[]) => Area[]) => void
}

type Modo = { tipo: 'nueva' } | { tipo: 'editar'; area: Area } | null

function reemplazar(lista: Area[], nueva: Area): Area[] {
  const otras = lista.filter((a) => a.id !== nueva.id)
  return [...otras, nueva].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX'))
}

/** Áreas del centro: alta, edición y archivo (nunca se borran). */
export function AreasCentro({ cliente, centroId, areas, modulos, alCambiar }: Props) {
  const [modo, setModo] = useState<Modo>(null)
  const [porArchivar, setPorArchivar] = useState<Area | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [errorFormulario, setErrorFormulario] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)

  const vigentes = areas.filter((a) => !a.archivado_en)
  const archivadas = areas.filter((a) => a.archivado_en)

  function abrir(nuevo: Modo) {
    setModo(nuevo)
    setPorArchivar(null)
    setErrorFormulario(null)
    setError(null)
    setExito(null)
  }

  async function guardar(datos: DatosArea) {
    if (!modo) return
    setGuardando(true)
    setErrorFormulario(null)
    try {
      const guardada = modo.tipo === 'nueva' ? await crearArea(cliente, centroId, datos) : await editarArea(cliente, modo.area.id, datos)
      alCambiar((actual) => reemplazar(actual, guardada))
      setExito(modo.tipo === 'nueva' ? `Agregamos el área ${guardada.nombre}.` : `Guardamos los cambios de ${guardada.nombre}.`)
      setModo(null)
    } catch (e) {
      setErrorFormulario(mensajeErrorCatalogo(e))
    } finally {
      setGuardando(false)
    }
  }

  async function archivar(area: Area) {
    setGuardando(true)
    setError(null)
    try {
      const archivada = await archivarArea(cliente, area.id)
      alCambiar((actual) => reemplazar(actual, archivada))
      setExito(`Archivamos el área ${area.nombre}.`)
      setPorArchivar(null)
    } catch (e) {
      setError(mensajeErrorCatalogo(e))
    } finally {
      setGuardando(false)
    }
  }

  const nombreModulo = (id: string | null) => {
    const modulo = modulos.find((m) => m.id === id)
    return modulo ? (ETIQUETAS_MODULO[modulo.tipo] ?? modulo.tipo) : 'Sin módulo'
  }

  return (
    <Tarjeta titulo="Áreas">
      <div className="flex flex-col gap-3">
        <p className="text-base text-tinta-2">Casetas, corrales, incubadoras, bodegas y demás espacios del centro. Un área se archiva, nunca se borra.</p>

        {modo?.tipo === 'nueva' ? (
          <FormularioArea modulos={modulos} error={errorFormulario} guardando={guardando} alGuardar={(d) => void guardar(d)} alCancelar={() => abrir(null)} />
        ) : vigentes.length > 0 ? (
          <Boton className="self-start" onClick={() => abrir({ tipo: 'nueva' })}>
            Agregar área
          </Boton>
        ) : null}

        <AvisoExito mensaje={exito} />
        <AvisoError mensaje={error} />

        {vigentes.length === 0 ? (
          modo?.tipo === 'nueva' ? null : (
            <EstadoVacio
              nota="Este centro todavía no tiene áreas"
              detalle="Agrega sus casetas, corrales, incubadoras o bodegas."
              accion={<Boton onClick={() => abrir({ tipo: 'nueva' })}>Agregar área</Boton>}
            />
          )
        ) : (
          <ul className="flex flex-col gap-2" aria-label="Áreas del centro">
            {vigentes.map((area) =>
              modo?.tipo === 'editar' && modo.area.id === area.id ? (
                <li key={area.id}>
                  <FormularioArea
                    area={area}
                    modulos={modulos}
                    error={errorFormulario}
                    guardando={guardando}
                    alGuardar={(d) => void guardar(d)}
                    alCancelar={() => abrir(null)}
                  />
                </li>
              ) : (
                <li key={area.id} className="flex flex-col gap-3 rounded-xl bg-costal p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold">{area.nombre}</p>
                      <p className="text-base text-tinta-2">
                        {ETIQUETAS_AREA[area.tipo_area] ?? area.tipo_area} · {nombreModulo(area.modulo_id)}
                        {area.capacidad != null ? ` · Capacidad ${area.capacidad.toLocaleString('es-MX')}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <InsigniaActivo activo={area.activa} textoActivo="Activa" textoInactivo="Inactiva" />
                      <Boton variante="secundario" onClick={() => abrir({ tipo: 'editar', area })} aria-label={`Editar ${area.nombre}`}>
                        Editar
                      </Boton>
                      <Boton
                        variante="secundario"
                        onClick={() => {
                          abrir(null)
                          setPorArchivar(area)
                        }}
                        aria-label={`Archivar ${area.nombre}`}
                      >
                        Archivar
                      </Boton>
                    </div>
                  </div>
                  {porArchivar?.id === area.id ? (
                    <Confirmacion
                      titulo={`¿Archivar ${area.nombre}?`}
                      textoConfirmar="Sí, archivar"
                      ocupado={guardando}
                      alConfirmar={() => void archivar(area)}
                      alCancelar={() => setPorArchivar(null)}
                    >
                      Ya no aparecerá en las rutinas ni para registrar parvadas. Sus registros anteriores se conservan.
                    </Confirmacion>
                  ) : null}
                </li>
              ),
            )}
          </ul>
        )}

        {archivadas.length > 0 ? (
          <details className="rounded-xl bg-costal p-3">
            <summary className="min-h-12 cursor-pointer content-center font-semibold">Áreas archivadas ({archivadas.length})</summary>
            <ul className="mt-2 flex flex-col gap-1 text-base text-tinta-2">
              {archivadas.map((a) => (
                <li key={a.id}>
                  {a.nombre} · {ETIQUETAS_AREA[a.tipo_area] ?? a.tipo_area}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </Tarjeta>
  )
}
