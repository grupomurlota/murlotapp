import { useCallback, useId, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Tarjeta } from '../../components/Tarjeta'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { AvisoError, AvisoExito, ErrorCarga } from './Avisos'
import { CampoTexto, CampoTextoLargo } from './Campos'
import { crearLinea, editarLinea, listarLineas } from './datosCatalogos'
import { mensajeErrorCatalogo } from './errores'
import { COLORES_HUEVO_SUGERIDOS, type DatosLinea, type LineaGenetica } from './tipos'
import { useCarga } from './useCarga'
import { validarLinea, type ErroresLinea } from './validaciones'

interface PropsFormulario {
  linea?: LineaGenetica
  error: string | null
  guardando: boolean
  alGuardar: (datos: DatosLinea) => void
  alCancelar: () => void
}

function FormularioLinea({ linea, error, guardando, alGuardar, alCancelar }: PropsFormulario) {
  const idColores = useId()
  const [nombre, setNombre] = useState(linea?.nombre ?? '')
  const [colorHuevo, setColorHuevo] = useState(linea?.color_huevo ?? '')
  const [origen, setOrigen] = useState(linea?.origen ?? '')
  const [notas, setNotas] = useState(linea?.notas ?? '')
  const [errores, setErrores] = useState<ErroresLinea>({})
  const [tocado, setTocado] = useState(false)
  useSinGuardar(tocado)

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    const resultado = validarLinea({ nombre, colorHuevo, origen, notas })
    setErrores(resultado.errores)
    if (resultado.datos) alGuardar(resultado.datos)
  }

  const titulo = linea ? `Editar ${linea.nombre}` : 'Nueva línea genética'
  return (
    <form onSubmit={enviar} onChange={() => setTocado(true)} noValidate aria-label={titulo} className="flex flex-col gap-4 rounded-xl border-2 border-boton bg-costal p-4">
      <h3 className="font-titulo text-xl font-semibold">{titulo}</h3>
      <datalist id={idColores}>
        {COLORES_HUEVO_SUGERIDOS.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <div className="grid gap-4 md:grid-cols-3">
        <CampoTexto etiqueta="Nombre" obligatorio value={nombre} onChange={(e) => setNombre(e.target.value)} error={errores.nombre} maxLength={60} />
        <CampoTexto etiqueta="Color de huevo" list={idColores} value={colorHuevo} onChange={(e) => setColorHuevo(e.target.value)} maxLength={40} />
        <CampoTexto etiqueta="Origen" value={origen} onChange={(e) => setOrigen(e.target.value)} maxLength={80} />
      </div>
      <CampoTextoLargo etiqueta="Notas" value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={500} />
      <AvisoError mensaje={error} />
      <div className="flex flex-wrap gap-2">
        <Boton type="submit" disabled={guardando}>
          {guardando ? 'Guardando…' : linea ? 'Guardar cambios' : 'Guardar línea'}
        </Boton>
        <Boton variante="secundario" onClick={alCancelar} disabled={guardando}>
          Cancelar
        </Boton>
      </div>
    </form>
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

  function abrir(nuevo: Modo) {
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

  return (
    <Tarjeta titulo="Líneas genéticas">
      <div className="flex flex-col gap-3">
        {modo?.tipo === 'nueva' ? (
          <FormularioLinea error={error} guardando={guardando} alGuardar={(d) => void guardar(d)} alCancelar={() => abrir(null)} />
        ) : lineas && lineas.length > 0 ? (
          <Boton className="self-start" onClick={() => abrir({ tipo: 'nueva' })}>
            Agregar línea genética
          </Boton>
        ) : null}
        <AvisoExito mensaje={exito} />
        {!lineas || lineas.length === 0 ? (
          modo?.tipo === 'nueva' ? null : (
            <EstadoVacio
              nota="Todavía no hay líneas genéticas"
              detalle="Agrega las estirpes que usa la red, como Domi, Tetra o Coral."
              accion={<Boton onClick={() => abrir({ tipo: 'nueva' })}>Agregar línea genética</Boton>}
            />
          )
        ) : (
          <ul className="grid gap-2 md:grid-cols-2" aria-label="Líneas genéticas">
            {lineas.map((l) =>
              modo?.tipo === 'editar' && modo.linea.id === l.id ? (
                <li key={l.id} className="md:col-span-2">
                  <FormularioLinea linea={l} error={error} guardando={guardando} alGuardar={(d) => void guardar(d)} alCancelar={() => abrir(null)} />
                </li>
              ) : (
                <li key={l.id} className="flex flex-col gap-2 rounded-xl bg-costal p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{l.nombre}</p>
                      <p className="text-base text-tinta-2">
                        {[l.color_huevo ? `Huevo ${l.color_huevo.toLowerCase()}` : null, l.origen].filter(Boolean).join(' · ') || 'Sin datos adicionales'}
                      </p>
                    </div>
                    <Boton variante="secundario" onClick={() => abrir({ tipo: 'editar', linea: l })} aria-label={`Editar ${l.nombre}`}>
                      Editar
                    </Boton>
                  </div>
                  {l.notas ? <p className="text-base text-tinta-2">{l.notas}</p> : null}
                </li>
              ),
            )}
          </ul>
        )}
      </div>
    </Tarjeta>
  )
}
