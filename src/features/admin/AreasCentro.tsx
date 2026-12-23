import { useEffect, useRef, useState, type MouseEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { Confirmar } from '../../components/Confirmar'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { Seccion } from '../../components/Seccion'
import { AvisosGuardado } from './Avisos'
import { archivarArea, crearArea, editarArea } from './datosCatalogos'
import { mensajeErrorCatalogo } from './errores'
import { FormularioArea } from './FormularioArea'
import { InsigniaActivo } from './InsigniaActivo'
import { RenglonAcciones } from './RenglonAcciones'
import { ETIQUETAS_AREA, ETIQUETAS_MODULO, type Area, type DatosArea, type ModuloCentro } from './tipos'

interface Props {
  cliente: SupabaseClient
  centroId: string
  areas: Area[]
  modulos: ModuloCentro[]
  alCambiar: (cambio: (actual: Area[]) => Area[]) => void
  /** Falso si la persona está usando otra parte de la pantalla: solo hay un botón amarillo a la vez. */
  principal?: boolean
}

type Modo = { tipo: 'nueva' } | { tipo: 'editar'; area: Area } | null

function reemplazar(lista: Area[], nueva: Area): Area[] {
  const otras = lista.filter((a) => a.id !== nueva.id)
  return [...otras, nueva].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX'))
}

/** Áreas del centro: alta, edición y archivo (nunca se borran). */
export function AreasCentro({ cliente, centroId, areas, modulos, alCambiar, principal = true }: Props) {
  const [modo, setModo] = useState<Modo>(null)
  const [porArchivar, setPorArchivar] = useState<Area | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [errorFormulario, setErrorFormulario] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)

  /** El botón que abrió el formulario o la confirmación: el foco regresa a él. */
  const disparador = useRef<HTMLElement | null>(null)
  const lista = useRef<HTMLUListElement>(null)
  const archivada = useRef(false)

  // Al archivar, el renglón desaparece con su botón: el foco pasa a la lista.
  useEffect(() => {
    if (!archivada.current) return
    archivada.current = false
    if (document.activeElement === document.body) lista.current?.focus()
  })

  const vigentes = areas.filter((a) => !a.archivado_en)
  const archivadas = areas.filter((a) => a.archivado_en)

  function abrir(nuevo: Modo, evento?: MouseEvent<HTMLButtonElement>) {
    if (evento) disparador.current = evento.currentTarget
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
      const nueva = await archivarArea(cliente, area.id)
      alCambiar((actual) => reemplazar(actual, nueva))
      archivada.current = true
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

  /** Con un formulario abierto no se abre otro: se perdería lo escrito. */
  const ocupada = guardando || modo !== null
  const formulario = {
    modulos,
    error: errorFormulario,
    guardando,
    alGuardar: (d: DatosArea) => void guardar(d),
    alCancelar: () => abrir(null),
    disparador,
    principal,
  }

  return (
    <Seccion
      titulo="Áreas"
      detalle="Casetas, corrales, incubadoras, bodegas y demás espacios. Un área se archiva, nunca se borra."
      accion={
        <div hidden={modo?.tipo === 'nueva'}>
          <Boton variante="secundario" disabled={ocupada} onClick={(e) => abrir({ tipo: 'nueva' }, e)}>
            <Icono nombre="sumar" className="size-5" />
            Agregar área
          </Boton>
        </div>
      }
    >
      {modo?.tipo === 'nueva' ? <FormularioArea key="nueva" {...formulario} /> : null}
      <AvisosGuardado error={error} exito={exito} />

      {vigentes.length === 0 ? (
        modo?.tipo === 'nueva' ? null : (
          <EstadoVacio vacia nota="Aún no hay áreas" detalle="Agrega sus casetas, corrales, incubadoras o bodegas." />
        )
      ) : (
        <ul ref={lista} tabIndex={-1} role="list" aria-label="Áreas del centro" className="focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta">
          {vigentes.map((area) => {
            const editando = modo?.tipo === 'editar' && modo.area.id === area.id
            const archivando = porArchivar?.id === area.id
            return (
              <RenglonAcciones
                key={area.id}
                titulo={area.nombre}
                detalle={[
                  ETIQUETAS_AREA[area.tipo_area] ?? area.tipo_area,
                  nombreModulo(area.modulo_id),
                  area.capacidad != null ? `Capacidad ${area.capacidad.toLocaleString('es-MX')}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                // Lo normal es que esté activa: solo se marca la excepción.
                estado={area.activa ? null : <InsigniaActivo activo={false} textoInactivo="Inactiva" />}
                sinAcciones={editando || archivando}
                acciones={
                  <>
                    <Boton variante="enlace" disabled={ocupada} onClick={(e) => abrir({ tipo: 'editar', area }, e)} aria-label={`Editar ${area.nombre}`}>
                      Editar
                    </Boton>
                    <Boton
                      variante="enlace"
                      disabled={ocupada}
                      onClick={(e) => {
                        abrir(null, e)
                        setPorArchivar(area)
                      }}
                      aria-label={`Archivar ${area.nombre}`}
                    >
                      Archivar
                    </Boton>
                  </>
                }
              >
                {editando ? (
                  <FormularioArea area={area} {...formulario} />
                ) : archivando ? (
                  <Confirmar
                    pregunta={`¿Archivar ${area.nombre}?`}
                    textoConfirmar="Sí, archivar"
                    ocupado={guardando}
                    textoOcupado="Archivando…"
                    alConfirmar={() => void archivar(area)}
                    alCancelar={() => setPorArchivar(null)}
                    disparador={disparador}
                  >
                    Ya no aparecerá en las rutinas ni para registrar parvadas. Sus registros anteriores se conservan.
                  </Confirmar>
                ) : null}
              </RenglonAcciones>
            )
          })}
        </ul>
      )}

      {archivadas.length > 0 ? (
        <details className="border-t-2 border-linea">
          <summary className="min-h-12 cursor-pointer content-center font-bold text-noche focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-tinta">
            Áreas archivadas ({archivadas.length})
          </summary>
          <ul role="list" className="flex flex-col gap-1 pb-2 text-base text-tinta-2">
            {archivadas.map((a) => (
              <li key={a.id}>
                {a.nombre} · {ETIQUETAS_AREA[a.tipo_area] ?? a.tipo_area}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </Seccion>
  )
}
