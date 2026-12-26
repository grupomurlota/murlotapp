import { useRef, useState, type FormEvent, type RefObject } from 'react'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { esNueva, siguienteExtra, TIPOS_NUEVOS, UNIDADES_NUEVAS, type Libertades, type PreguntaEditable } from '../../lib/routines/cambiosPlantilla'
import type { Campo, OpcionCampo } from '../../lib/routines/tipos'
import type { PlantillaRutinaFila } from '../../lib/supabase/tipos'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { CampoCasilla, CampoOpciones } from './Campos'
import { useFocoAlAbrir } from './useFocoFormulario'

/** Las únicas preguntas de siempre que ningún indicador, alerta, informe ni lista usa. */
const SIN_USO = ['R-04.hora_ingreso', 'R-19.hora', 'R-19.revision', 'R-26.hora', 'R-26.revision', 'R-24.insumo_tipo']

interface Props {
  codigo: string
  pregunta: PreguntaEditable
  definicion: Campo
  /** Como estaba antes de los cambios hechos en la app. */
  original?: Campo
  versiones: readonly PlantillaRutinaFila[]
  libertades: Libertades
  seMueve: boolean
  alCambiar: (p: PreguntaEditable) => void
  /** Nulo si ya no puede ir para allá. */
  alSubir: (() => void) | null
  alBajar: (() => void) | null
  alQuitar?: () => void
}

/** Una pregunta abierta: sus palabras y, donde se puede, si es obligatoria, sus opciones, su lugar y si se muestra. */
export function EditarPregunta({ codigo, pregunta: p, definicion, original, versiones, libertades: l, seMueve, alCambiar, alSubir, alBajar, alQuitar }: Props) {
  const nueva = esNueva(p.id)
  const obligatoriaLibre = nueva ? l.nuevas === 'si' : l.obligatoria.includes(p.id)
  return (
    <div className="flex flex-col gap-4 pt-1">
      {original ? (
        <div className="flex flex-col gap-1">
          {definicion.tipo === 'foto' || SIN_USO.includes(`${codigo}.${p.id}`) ? null : (
            <Aviso tipo="info" titulo="Esta respuesta se usa en los indicadores. Cambia las palabras, no lo que se pregunta." />
          )}
          <p className="text-base text-tinta-2">Texto original: {original.etiqueta}</p>
        </div>
      ) : null}
      {definicion.tipo === 'foto' ? (
        <p className="text-base">El texto de una foto no se cambia: de él sale la guía para tomarla.</p>
      ) : (
        <>
          <CampoTexto id={`pregunta-${p.id}`} etiqueta="Pregunta" tamano="normal" obligatorio maxLength={80} valor={p.etiqueta} onCambio={(etiqueta) => alCambiar({ ...p, etiqueta })} />
          <CampoTexto id={`ayuda-${p.id}`} etiqueta="Ayuda" tipo="multilinea" renglones={2} tamano="normal" maxLength={200} valor={p.ayuda} onCambio={(ayuda) => alCambiar({ ...p, ayuda })} />
        </>
      )}
      {obligatoriaLibre ? <CampoCasilla etiqueta="¿Es obligatoria?" checked={p.obligatorio} onChange={(e) => alCambiar({ ...p, obligatorio: e.target.checked })} /> : null}
      {nueva && l.nuevas === 'opcionales' ? <p className="text-base text-tinta-2">Aquí las preguntas nuevas son opcionales.</p> : null}
      {p.opciones && (nueva ? definicion.tipo === 'opcion' : l.opciones.includes(p.id)) ? (
        <Opciones pregunta={p} versiones={versiones} minimo={nueva ? 2 : 1} maximo={nueva ? 8 : 30} alCambiar={(opciones) => alCambiar({ ...p, opciones })} />
      ) : null}
      {seMueve || alQuitar ? (
        <div className="flex flex-wrap gap-x-3 gap-y-2">
          {seMueve ? (
            <>
              <Boton id={`subir-${p.id}`} variante="secundario" disabled={!alSubir} onClick={() => alSubir?.()}>
                Subir
              </Boton>
              <Boton id={`bajar-${p.id}`} variante="secundario" disabled={!alBajar} onClick={() => alBajar?.()}>
                Bajar
              </Boton>
            </>
          ) : null}
          {alQuitar ? (
            <Boton variante="secundario" onClick={alQuitar}>
              No mostrar
            </Boton>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function Opciones({ pregunta: p, versiones, minimo, maximo, alCambiar }: {
  pregunta: PreguntaEditable
  versiones: readonly PlantillaRutinaFila[]
  minimo: number
  maximo: number
  alCambiar: (opciones: OpcionCampo[]) => void
}) {
  const grupo = useRef<HTMLFieldSetElement>(null)
  const opciones = p.opciones ?? []
  // De la más nueva a la más vieja: una opción que vuelve lo hace con el último texto que tuvo.
  const usadas = [...versiones].reverse().flatMap((v) => (v.campos as unknown as Campo[]).find((c) => c.id === p.id)?.opciones ?? [])
  const quitadas = usadas.filter((o, i) => !opciones.some((x) => x.valor === o.valor) && usadas.findIndex((x) => x.valor === o.valor) === i)
  return (
    <fieldset ref={grupo} tabIndex={-1} className="flex min-w-0 flex-col gap-3 focus:outline-none">
      <legend className="mb-2 text-base font-bold">Opciones</legend>
      {opciones.map((o, i) => (
        <div key={o.valor} className="flex flex-wrap items-end gap-x-4 gap-y-1">
          <div className="min-w-0 flex-1 basis-44">
            <CampoTexto
              id={`opcion-${p.id}-${o.valor}`}
              etiqueta={`Opción ${i + 1}`}
              tamano="normal"
              obligatorio
              maxLength={60}
              valor={o.etiqueta}
              onCambio={(etiqueta) => alCambiar(opciones.map((x) => (x.valor === o.valor ? { ...x, etiqueta } : x)))}
            />
          </div>
          {/* De «Otro» depende poder contestar algo que no está en la lista. */}
          {opciones.length > minimo && o.valor !== 'otro' && o.valor !== 'otra' ? (
            <Boton
              variante="enlace"
              onClick={() => {
                alCambiar(opciones.filter((x) => x.valor !== o.valor))
                grupo.current?.focus()
              }}
            >
              No mostrar <span className="sr-only">{o.etiqueta}</span>
            </Boton>
          ) : null}
        </div>
      ))}
      {opciones.length < maximo ? (
        <div className="flex flex-wrap gap-x-5">
          <Boton
            variante="enlace"
            onClick={() => alCambiar([...opciones, { valor: siguienteExtra([...usadas, ...opciones].map((o) => o.valor)), etiqueta: 'Opción nueva' }])}
          >
            Agregar opción
          </Boton>
          {quitadas.map((o) => (
            <Boton key={o.valor} variante="enlace" onClick={() => alCambiar([...opciones, { ...o }])}>
              Mostrar «{o.etiqueta}»
            </Boton>
          ))}
        </div>
      ) : null}
    </fieldset>
  )
}

/** Una pregunta nueva (hasta 5 por rutina). No entra a ningún cálculo, y la pantalla lo dice. */
export function AgregarPregunta({ id, pasos, soloOpcionales, disparador, alAgregar, alCancelar }: {
  /** El `extra_N` que le toca. */
  id: string
  pasos: readonly string[]
  soloOpcionales: boolean
  disparador: RefObject<HTMLButtonElement | null>
  alAgregar: (p: PreguntaEditable) => void
  alCancelar: () => void
}) {
  const formulario = useRef<HTMLFormElement>(null)
  const [etiqueta, setEtiqueta] = useState('')
  const [tipo, setTipo] = useState<(typeof TIPOS_NUEVOS)[number]['valor']>('decimal')
  const [unidad, setUnidad] = useState('')
  const [renglones, setRenglones] = useState('')
  const [paso, setPaso] = useState(pasos.at(-1) ?? '')
  const [obligatorio, setObligatorio] = useState(false)
  const [errores, setErrores] = useState<{ etiqueta?: string; opciones?: string }>({})
  useFocoAlAbrir(formulario, disparador)
  useSinGuardar(etiqueta !== '' || renglones !== '')

  const agregar = (e: FormEvent) => {
    e.preventDefault()
    const opciones = renglones.split('\n').map((x) => x.trim()).filter(Boolean)
    const faltan = {
      etiqueta: etiqueta.trim().length < 3 ? 'Escribe la pregunta.' : undefined,
      opciones: tipo === 'opcion' && (opciones.length < 2 || opciones.length > 8) ? 'Escribe de 2 a 8 opciones, una en cada renglón.' : undefined,
    }
    setErrores(faltan)
    if (faltan.etiqueta || faltan.opciones) {
      document.getElementById(faltan.etiqueta ? 'nueva-pregunta' : 'nueva-opciones')?.focus()
      return
    }
    alAgregar({
      id, etiqueta: etiqueta.trim(), ayuda: '', obligatorio, tipo, paso,
      ...(tipo === 'decimal' && unidad ? { unidad } : {}),
      ...(tipo === 'opcion' ? { opciones: opciones.map((texto, i) => ({ valor: `extra_${i + 1}`, etiqueta: texto })) } : {}),
    })
  }

  return (
    <form ref={formulario} noValidate onSubmit={agregar} aria-label="Agregar pregunta" className="flex flex-col gap-4 border-2 border-noche p-4">
      <CampoTexto id="nueva-pregunta" etiqueta="¿Qué quieres preguntar?" tamano="normal" obligatorio maxLength={80} valor={etiqueta} onCambio={setEtiqueta} errores={errores.etiqueta ? [errores.etiqueta] : []} />
      <CampoOpciones id="nueva-tipo" etiqueta="¿Cómo se contesta?" obligatorio value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)}>
        {TIPOS_NUEVOS.map((t) => (
          <option key={t.valor} value={t.valor}>
            {t.etiqueta}
          </option>
        ))}
      </CampoOpciones>
      {tipo === 'decimal' ? (
        <CampoOpciones id="nueva-unidad" etiqueta="Unidad" value={unidad} onChange={(e) => setUnidad(e.target.value)}>
          <option value="">Sin unidad</option>
          {UNIDADES_NUEVAS.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </CampoOpciones>
      ) : null}
      {tipo === 'opcion' ? (
        <CampoTexto id="nueva-opciones" etiqueta="Opciones" ayuda="Una en cada renglón." tipo="multilinea" renglones={4} tamano="normal" obligatorio valor={renglones} onCambio={setRenglones} errores={errores.opciones ? [errores.opciones] : []} />
      ) : null}
      <CampoOpciones id="nueva-paso" etiqueta="¿En qué paso va?" obligatorio value={paso} onChange={(e) => setPaso(e.target.value)}>
        {pasos.map((x) => (
          <option key={x} value={x}>
            {x}
          </option>
        ))}
      </CampoOpciones>
      {soloOpcionales ? (
        <p className="text-base">Aquí las preguntas nuevas son opcionales.</p>
      ) : (
        <CampoCasilla etiqueta="¿Es obligatoria?" checked={obligatorio} onChange={(e) => setObligatorio(e.target.checked)} />
      )}
      <p className="text-base">
        Lo que contesten se ve aquí, en Respuestas. No entra a los indicadores ni a las alertas. No pidas nombres, teléfonos ni dinero.
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <Boton type="submit" variante="secundario">
          Agregar
        </Boton>
        <Boton variante="enlace" onClick={alCancelar}>
          Cancelar
        </Boton>
      </div>
    </form>
  )
}
