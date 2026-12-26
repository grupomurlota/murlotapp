import { useId, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { Confirmar } from '../../components/Confirmar'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Seccion } from '../../components/Seccion'
import { plural } from '../../components/trenteraConteo'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { CampoOpciones } from '../admin/Campos'
import { InsigniaActivo } from '../admin/InsigniaActivo'
import { RenglonAcciones } from '../admin/RenglonAcciones'
import { nuevoId } from '../centros/captura/logica'
import { ListaCorta } from '../centros/operacion/ListaCorta'
import { mensajeErrorClientes, type Cliente } from './datosClientes'
import {
  MAXIMO_RENGLONES,
  agregarBeneficiarios,
  cambiarBaja,
  guardarBeneficiario,
  leerRenglones,
  problemaClave,
  problemaMunicipio,
  type Beneficiario,
  type Edicion,
  type GranjaLigable,
} from './datosProgramas'
import { MarcoFormulario } from './MarcoFormulario'

interface Props {
  cliente: SupabaseClient
  programaId: string
  edicion: Edicion
  beneficiarios: Beneficiario[]
  granjas: GranjaLigable[]
  organizaciones: Cliente[]
  puedeEditar: boolean
}

/** Con menos, se encuentran de un vistazo. */
const MINIMO_PARA_BUSCAR = 8
/** Cuántos errores de la lista pegada se dicen a la vez. */
const ERRORES_A_LA_VISTA = 5
const SOLO_CLAVES = 'Solo la clave del padrón y el municipio. No pongas nombres, teléfonos ni CURP.'

/**
 * Los beneficiarios de un programa, por su clave. Lo que se abre va arriba de la lista: así buscar o «Ver más» no lo
 * esconden.
 */
export function BeneficiariosPrograma({ cliente, programaId, edicion, beneficiarios, granjas, organizaciones, puedeEditar }: Props) {
  const [busca, setBusca] = useState('')
  const { abierto, abrir } = edicion
  const deGranja = new Map(granjas.map((g) => [g.id, g]))
  const elegido = beneficiarios.find((b) => abierto?.endsWith(`:${b.id}`))
  const vistos = beneficiarios.filter((b) => `${b.clave} ${b.municipio}`.toLowerCase().includes(busca.trim().toLowerCase()))
  const comunes = { cliente, programaId, edicion }

  return (
    <Seccion titulo={`Beneficiarios (${beneficiarios.filter((b) => !b.baja_en).length})`}>
      <p className="max-w-prose text-base text-tinta-2">Una granja cuenta como entregada cuando la ligas a su beneficiario y ya tiene fecha de entrega.</p>
      {abierto === 'beneficiario:nuevo' || (elegido && abierto === `beneficiario:${elegido.id}`) ? (
        <FormularioBeneficiario key={abierto} {...comunes} beneficiario={elegido} beneficiarios={beneficiarios} granjas={granjas} organizaciones={organizaciones} />
      ) : abierto === 'beneficiario:lista' ? (
        <FormularioLista {...comunes} />
      ) : elegido && abierto === `baja:${elegido.id}` ? (
        <CambiarBaja {...comunes} beneficiario={elegido} />
      ) : null}
      {puedeEditar ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Boton variante="secundario" disabled={abierto !== null} onClick={abrir('beneficiario:lista')}>
            Pegar una lista
          </Boton>
          <Boton variante="secundario" disabled={abierto !== null} onClick={abrir('beneficiario:nuevo')}>
            Agregar uno
          </Boton>
        </div>
      ) : null}
      {beneficiarios.length >= MINIMO_PARA_BUSCAR ? (
        <div className="md:max-w-md">
          <CampoTexto id="buscar-beneficiario" etiqueta="Buscar por clave o municipio" tipo="busqueda" obligatorio tamano="normal" valor={busca} onCambio={setBusca} autoComplete="off" />
        </div>
      ) : null}
      {beneficiarios.length === 0 ? (
        <p className="text-lg text-tinta-2">Todavía no hay beneficiarios.</p>
      ) : vistos.length === 0 ? (
        <EstadoVacio nota="Ningún beneficiario coincide con lo que buscas" />
      ) : (
        <ListaCorta
          nombre="beneficiarios"
          filas={vistos.map((b) => (
            <RenglonAcciones
              key={b.id}
              titulo={b.clave}
              detalle={[b.municipio, textoGranja(b.granja_id ? deGranja.get(b.granja_id) : null)].filter(Boolean).join('. ')}
              estado={b.baja_en ? <InsigniaActivo activo={false} textoInactivo="De baja" /> : null}
              acciones={
                puedeEditar ? (
                  <>
                    <Boton variante="enlace" disabled={abierto !== null} onClick={abrir(`beneficiario:${b.id}`)} aria-label={`Editar ${b.clave}`}>
                      Editar
                    </Boton>
                    <Boton variante="enlace" disabled={abierto !== null} onClick={abrir(`baja:${b.id}`)} aria-label={`${b.baja_en ? 'Quitar la baja de' : 'Dar de baja'} ${b.clave}`}>
                      {b.baja_en ? 'Quitar la baja' : 'Dar de baja'}
                    </Boton>
                  </>
                ) : null
              }
            />
          ))}
        />
      )}
    </Seccion>
  )
}

/** Sin definir: tiene granja, pero esta sesión no la puede leer. */
function textoGranja(granja: GranjaLigable | null | undefined): string {
  if (granja === null) return 'Sin granja ligada'
  if (!granja) return 'Con granja ligada'
  if (!granja.fecha_entrega) return `${granja.nombre}, sin fecha de entrega`
  return `${granja.nombre}, ${granja.fecha_entrega > fechaHoyMexico() ? 'se entrega' : 'entregada'} el ${fechaConAnio(granja.fecha_entrega)}`
}

type Comunes = Pick<Props, 'cliente' | 'programaId' | 'edicion'>

function FormularioBeneficiario({
  cliente,
  programaId,
  edicion,
  beneficiario,
  beneficiarios,
  granjas,
  organizaciones,
}: Comunes & Pick<Props, 'beneficiarios' | 'granjas' | 'organizaciones'> & { beneficiario?: Beneficiario }) {
  const id = useId()
  const [nuevo] = useState(nuevoId)
  const [clave, setClave] = useState(beneficiario?.clave ?? '')
  const [municipio, setMunicipio] = useState(beneficiario?.municipio ?? '')
  const [granja, setGranja] = useState(beneficiario?.granja_id ?? '')
  const [errores, setErrores] = useState<{ clave?: string | null; municipio?: string | null }>({})
  const usadas = new Set(beneficiarios.filter((b) => b.id !== beneficiario?.id).map((b) => b.granja_id))
  const duenos = new Map(organizaciones.map((o) => [o.id, o.nombre]))

  function preparar() {
    const datos = { clave: clave.trim(), municipio: municipio.trim(), granja_id: granja || null }
    const mal = { clave: problemaClave(datos.clave), municipio: problemaMunicipio(datos.municipio) }
    setErrores(mal)
    if (mal.clave || mal.municipio) {
      document.getElementById(`${id}-${mal.clave ? 'clave' : 'municipio'}`)?.focus()
      return null
    }
    return async () => {
      await guardarBeneficiario(cliente, programaId, beneficiario?.id ?? nuevo, datos, !beneficiario)
      edicion.listo(`Guardamos la clave ${datos.clave}.`)
    }
  }

  return (
    <MarcoFormulario
      titulo={beneficiario ? 'Editar beneficiario' : 'Nuevo beneficiario'}
      textoGuardar={beneficiario ? 'Guardar cambios' : 'Guardar beneficiario'}
      preparar={preparar}
      alCancelar={edicion.cerrar}
      disparador={edicion.disparador}
    >
      <p className="max-w-prose text-base">{SOLO_CLAVES}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <CampoTexto id={`${id}-clave`} etiqueta="Clave del padrón" obligatorio tamano="normal" valor={clave} onCambio={setClave} errores={errores.clave ? [errores.clave] : []} autoComplete="off" autoCapitalize="characters" />
        <CampoTexto id={`${id}-municipio`} etiqueta="Municipio" obligatorio tamano="normal" valor={municipio} onCambio={setMunicipio} errores={errores.municipio ? [errores.municipio] : []} autoComplete="off" />
        <CampoOpciones id={`${id}-granja`} etiqueta="Su granja" value={granja} onChange={(e) => setGranja(e.target.value)} ayuda="Se da de alta en Clientes. No salen las que ya tienen beneficiario en este programa.">
          <option value="">Sin granja</option>
          {granjas
            .filter((g) => !usadas.has(g.id))
            .map((g) => (
              <option key={g.id} value={g.id}>
                {[g.nombre, duenos.get(g.organizacion_id), g.municipio].filter(Boolean).join(', ')}
              </option>
            ))}
        </CampoOpciones>
      </div>
    </MarcoFormulario>
  )
}

function FormularioLista({ cliente, programaId, edicion }: Comunes) {
  const id = useId()
  const [texto, setTexto] = useState('')
  const [errores, setErrores] = useState<string[]>([])
  const cuantos = leerRenglones(texto).renglones.length

  function preparar() {
    const { renglones, errores: mal } = leerRenglones(texto)
    if (mal.length > ERRORES_A_LA_VISTA) mal.splice(ERRORES_A_LA_VISTA, mal.length, `Y ${plural(mal.length - ERRORES_A_LA_VISTA, 'renglón más', 'renglones más')} con error.`)
    if (mal.length === 0 && renglones.length === 0) mal.push('Pega al menos un renglón.')
    if (renglones.length > MAXIMO_RENGLONES) mal.push(`Pega hasta ${MAXIMO_RENGLONES} a la vez.`)
    setErrores(mal)
    if (mal.length > 0) {
      document.getElementById(`${id}-lista`)?.focus()
      return null
    }
    return async () => {
      const agregados = await agregarBeneficiarios(cliente, programaId, renglones)
      const estaban = renglones.length - agregados
      edicion.listo(
        [
          agregados > 0 ? `Agregamos ${plural(agregados, 'beneficiario', 'beneficiarios')}.` : 'No agregamos ninguno.',
          estaban > 0 ? `${plural(estaban, 'clave ya estaba', 'claves ya estaban')} en el programa.` : '',
        ]
          .join(' ')
          .trim(),
      )
    }
  }

  return (
    <MarcoFormulario
      titulo="Pegar una lista de beneficiarios"
      textoGuardar={cuantos > 0 ? `Agregar ${plural(cuantos, 'beneficiario', 'beneficiarios')}` : 'Agregar beneficiarios'}
      preparar={preparar}
      alCancelar={edicion.cerrar}
      disparador={edicion.disparador}
    >
      <p className="max-w-prose text-base">{SOLO_CLAVES}</p>
      <CampoTexto
        id={`${id}-lista`}
        etiqueta="Clave y municipio"
        tipo="multilinea"
        obligatorio
        tamano="normal"
        renglones={8}
        valor={texto}
        onCambio={setTexto}
        ayuda="Uno por renglón, con una coma en medio: A-001, Municipio. También puedes pegar dos columnas de una hoja de cálculo."
        errores={errores}
        autoComplete="off"
        spellCheck={false}
      />
    </MarcoFormulario>
  )
}

function CambiarBaja({ cliente, edicion, beneficiario: b }: Comunes & { beneficiario: Beneficiario }) {
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dar = !b.baja_en

  async function cambiar() {
    setOcupado(true)
    setError(null)
    try {
      await cambiarBaja(cliente, b.id, dar)
      edicion.listo(dar ? `Dimos de baja la clave ${b.clave}.` : `La clave ${b.clave} ya no está de baja.`)
    } catch (e) {
      setError(mensajeErrorClientes(e))
      setOcupado(false)
    }
  }

  return (
    <Confirmar
      pregunta={dar ? `¿Dar de baja la clave ${b.clave}?` : `¿Quitar la baja de la clave ${b.clave}?`}
      textoConfirmar={dar ? 'Sí, dar de baja' : 'Sí, quitar la baja'}
      peligro={dar}
      ocupado={ocupado}
      error={error}
      alConfirmar={() => void cambiar()}
      alCancelar={edicion.cerrar}
      disparador={edicion.disparador}
    >
      {dar ? 'Deja de contar en el avance del programa. No se borra.' : 'Vuelve a contar en el avance del programa.'}
    </Confirmar>
  )
}
