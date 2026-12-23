import { useCallback, useId, useRef, useState, type FormEvent, type MouseEvent, type RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { CampoTexto } from '../../components/CampoTexto'
import { Icono } from '../../components/Icono'
import { Tarjeta } from '../../components/Tarjeta'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { AvisosGuardado, ErrorCarga } from './Avisos'
import { crearLinea, editarLinea, listarLineas } from './datosCatalogos'
import { mensajeErrorCatalogo } from './errores'
import { RenglonAcciones } from './RenglonAcciones'
import { COLORES_HUEVO_SUGERIDOS, type DatosLinea, type LineaGenetica } from './tipos'
import { useCarga } from './useCarga'
import { useConservarFoco, useFocoAlAbrir } from './useFocoFormulario'
import { validarLinea, type ErroresLinea } from './validaciones'

interface PropsFormulario {
  linea?: LineaGenetica
  error: string | null
  guardando: boolean
  alGuardar: (datos: DatosLinea) => void
  alCancelar: () => void
  /** El botón que lo abrió: recibe el foco al cerrar. */
  disparador: RefObject<HTMLElement | null>
}

function FormularioLinea({ linea, error, guardando, alGuardar, alCancelar, disparador }: PropsFormulario) {
  const id = useId()
  const idColores = `${id}-colores`
  const formulario = useRef<HTMLFormElement>(null)
  const [nombre, setNombre] = useState(linea?.nombre ?? '')
  const [colorHuevo, setColorHuevo] = useState(linea?.color_huevo ?? '')
  const [origen, setOrigen] = useState(linea?.origen ?? '')
  const [notas, setNotas] = useState(linea?.notas ?? '')
  const [errores, setErrores] = useState<ErroresLinea>({})
  const [tocado, setTocado] = useState(false)
  useSinGuardar(tocado)
  useFocoAlAbrir(formulario, disparador)
  const recordarFoco = useConservarFoco(formulario, guardando)

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    const resultado = validarLinea({ nombre, colorHuevo, origen, notas })
    setErrores(resultado.errores)
    if (!resultado.datos) return document.getElementById(`${id}-nombre`)?.focus()
    recordarFoco()
    alGuardar(resultado.datos)
  }

  const titulo = linea ? `Editar ${linea.nombre}` : 'Nueva línea genética'
  return (
    <Tarjeta titulo={titulo} nivel={3} como="div">
      <form ref={formulario} onSubmit={enviar} onChange={() => setTocado(true)} noValidate aria-label={titulo} className="flex flex-col gap-4">
        <datalist id={idColores}>
          {COLORES_HUEVO_SUGERIDOS.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        {/* Al guardar se cierra: mientras tanto no se puede escribir, para que nada se pierda. */}
        <fieldset disabled={guardando} className="flex min-w-0 flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-3">
            <CampoTexto
              id={`${id}-nombre`}
              etiqueta="Nombre"
              obligatorio
              tamano="normal"
              valor={nombre}
              onCambio={setNombre}
              errores={errores.nombre ? [errores.nombre] : []}
              maxLength={60}
            />
            <CampoTexto id={`${id}-color`} etiqueta="Color de huevo" tamano="normal" list={idColores} valor={colorHuevo} onCambio={setColorHuevo} maxLength={40} />
            <CampoTexto id={`${id}-origen`} etiqueta="Origen" tamano="normal" valor={origen} onCambio={setOrigen} maxLength={80} />
          </div>
          <CampoTexto id={`${id}-notas`} etiqueta="Notas" tipo="multilinea" tamano="normal" valor={notas} onCambio={setNotas} maxLength={500} />
        </fieldset>
        <AvisosGuardado error={error} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Boton type="submit" ocupado={guardando} textoOcupado="Guardando…">
            {linea ? 'Guardar cambios' : 'Guardar línea'}
          </Boton>
          <Boton variante="secundario" onClick={alCancelar} disabled={guardando}>
            Cancelar
          </Boton>
        </div>
      </form>
    </Tarjeta>
  )
}

type Modo = { tipo: 'nueva' } | { tipo: 'editar'; linea: LineaGenetica } | null

/**
 * Catálogo de líneas genéticas (estirpes): alta y edición.
 * SUPUESTO: las líneas no se borran ni se archivan desde aquí (la tabla no tiene `archivado_en`
 * y las parvadas apuntan a ellas).
 */
export function LineasGeneticas({ cliente }: { cliente: SupabaseClient }) {
  const cargar = useCallback(() => listarLineas(cliente), [cliente])
  const { datos: lineas, cargando, error: errorCarga, recargar, fijar } = useCarga(cargar)
  const [modo, setModo] = useState<Modo>(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)

  const disparador = useRef<HTMLElement | null>(null)

  function abrir(nuevo: Modo, evento?: MouseEvent<HTMLButtonElement>) {
    if (evento) disparador.current = evento.currentTarget
    setModo(nuevo)
    setError(null)
    setExito(null)
  }

  async function guardar(datos: DatosLinea) {
    if (!modo) return
    setGuardando(true)
    setError(null)
    try {
      const guardada = modo.tipo === 'nueva' ? await crearLinea(cliente, datos) : await editarLinea(cliente, modo.linea.id, datos)
      fijar((actual) =>
        [...(actual ?? []).filter((l) => l.id !== guardada.id), guardada].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX')),
      )
      setExito(modo.tipo === 'nueva' ? `Agregamos la línea ${guardada.nombre}.` : `Guardamos los cambios de ${guardada.nombre}.`)
      setModo(null)
    } catch (e) {
      setError(mensajeErrorCatalogo(e))
    } finally {
      setGuardando(false)
    }
  }

  if (cargando && !lineas) return <Cargando texto="Cargando líneas genéticas…" />
  if (errorCarga) return <ErrorCarga mensaje={errorCarga} alReintentar={recargar} />

  /** Con un formulario abierto no se abre otro: se perdería lo escrito. */
  const ocupada = guardando || modo !== null
  const formulario = { error, guardando, alGuardar: (d: DatosLinea) => void guardar(d), alCancelar: () => abrir(null), disparador }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 className="text-2xl">Líneas genéticas</h2>
          <p className="text-base text-tinta-2">Las estirpes que usa la red. Aparecen al registrar una parvada.</p>
        </div>
        <div hidden={modo?.tipo === 'nueva'}>
          <Boton variante={modo ? 'secundario' : 'primario'} disabled={ocupada} onClick={(e) => abrir({ tipo: 'nueva' }, e)}>
            <Icono nombre="sumar" className="size-5" />
            Agregar línea genética
          </Boton>
        </div>
      </div>
      {modo?.tipo === 'nueva' ? <FormularioLinea key="nueva" {...formulario} /> : null}
      <AvisosGuardado error={null} exito={exito} />
      {!lineas || lineas.length === 0 ? (
        modo?.tipo === 'nueva' ? null : (
          <EstadoVacio vacia nota="Aún no hay líneas genéticas" detalle="Agrega las estirpes que usa la red, como Domi, Tetra o Coral." />
        )
      ) : (
        <ul role="list" aria-label="Líneas genéticas" className="border-t-4 border-noche [&>:first-child]:border-t-0">
          {lineas.map((l) => {
            const editando = modo?.tipo === 'editar' && modo.linea.id === l.id
            const datos = [l.color_huevo ? `Huevo ${l.color_huevo.toLowerCase()}` : null, l.origen].filter(Boolean).join(' · ')
            return (
              <RenglonAcciones
                key={l.id}
                titulo={l.nombre}
                detalle={
                  <>
                    {datos || (l.notas ? null : 'Sin color de huevo ni origen')}
                    {l.notas ? <span className="block">{l.notas}</span> : null}
                  </>
                }
                sinAcciones={editando}
                acciones={
                  <Boton variante="enlace" disabled={ocupada} onClick={(e) => abrir({ tipo: 'editar', linea: l }, e)} aria-label={`Editar ${l.nombre}`}>
                    Editar
                  </Boton>
                }
              >
                {editando ? <FormularioLinea linea={l} {...formulario} /> : null}
              </RenglonAcciones>
            )
          })}
        </ul>
      )}
    </div>
  )
}
