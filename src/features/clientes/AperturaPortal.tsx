import { useCallback, useEffect, useId, useRef, useState, type MouseEvent, type RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { Confirmar } from '../../components/Confirmar'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Seccion } from '../../components/Seccion'
import { enLista } from '../../components/trenteraConteo'
import { diezCifras, telefonoLegible } from '../../lib/dominio/telefono'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { esDobleToque } from '../../lib/dobleToque'
import { fechaHoyMexico, type BloqueCentro } from '../../lib/supabase/tipos'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { AvisosGuardado } from '../admin/Avisos'
import { CampoCasilla } from '../admin/Campos'
import { InsigniaActivo } from '../admin/InsigniaActivo'
import { RenglonAcciones } from '../admin/RenglonAcciones'
import { useCarga } from '../admin/useCarga'
import type { ContactoPortal } from '../portal/tiposPortal'
import {
  BLOQUES_CENTRO,
  TIPOS_CLIENTE,
  abrirCliente,
  cambiarPortal,
  cargarPreparacion,
  fijarContacto,
  guardarBloques,
  mensajeErrorClientes,
  publicarAviso,
  puedeEntrar,
  queLeFalta,
  type Cliente,
  type DatosClientes,
} from './datosClientes'
import { MarcoFormulario } from './MarcoFormulario'

interface Props {
  cliente: SupabaseClient
  datos: DatosClientes
  /** Vuelve a leer todo después de un cambio. */
  recargar: () => void
}

/** El mínimo que acepta la base (`avisos_privacidad`). */
const LETRAS_MINIMAS = 200

const BLOQUES = Object.keys(BLOQUES_CENTRO) as BloqueCentro[]

/**
 * Lo que se está haciendo: publicar el aviso, cambiar el teléfono, abrir o cerrar el portal o un cliente (su id), o elegir qué ve un
 * socio de su centro (`bloques:` y su id). Una cosa a la vez.
 */
type Modo = 'aviso' | 'contacto' | 'portal' | (string & {}) | null

/**
 * Lo de Dirección en Apertura del portal: publicar el aviso de privacidad, abrir o cerrar el portal
 * y a cada cliente, elegir qué ve cada socio de su centro y a dónde llaman todos. De cada cliente dice qué le falta, sin impedir abrirle. Un cliente entra si las dos llaves están abiertas y ya aceptó el último aviso.
 */
export function AperturaPortal({ cliente, datos, recargar: recargarClientes }: Props) {
  const { aviso, portalAbierto, aperturas, contacto } = datos
  // Se pide al abrir esta parte: lo que falta se arregla en otras.
  const preparacion = useCarga(useCallback(() => cargarPreparacion(cliente), [cliente]))
  const recargar = () => {
    recargarClientes()
    preparacion.recargar()
  }
  const [modo, setModo] = useState<Modo>(null)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const disparador = useRef<HTMLElement | null>(null)

  const abrir = (nuevo: Modo) => (evento: MouseEvent<HTMLButtonElement>) => {
    disparador.current = evento.currentTarget
    setError(null)
    setExito(null)
    setModo(nuevo)
  }
  const cancelar = () => {
    setError(null)
    setModo(null)
  }

  async function hacer(cambio: () => Promise<void>, listo: string) {
    setOcupado(true)
    setError(null)
    try {
      await cambio()
      setModo(null)
      setExito(listo)
      recargar()
    } catch (e) {
      setError(mensajeErrorClientes(e))
    } finally {
      setOcupado(false)
    }
  }

  const apertura = (id: string) => aperturas.find((a) => a.organizacion_id === id)
  // Uno inactivo no puede entrar: solo se lista si quedó abierto, para poder cerrarlo.
  const clientes = datos.clientes.filter((c) => c.activa || apertura(c.id)?.abierto)
  // Si la última lectura falló, lo anterior ya no se da por cierto.
  const preparados = preparacion.error ? null : preparacion.datos
  const entrarian = preparados?.filter((p) => apertura(p.organizacion_id)?.abierto && puedeEntrar(p)).length
  const escribiendo = modo === 'aviso' || !aviso
  const confirmacion = { ocupado, error, alCancelar: cancelar, disparador }

  return (
    <div className="flex flex-col gap-8">
      <AvisosGuardado error={null} exito={exito} />

      <Seccion
        titulo="Aviso de privacidad"
        detalle={aviso ? `Versión ${aviso.version}, publicada el ${fechaConAnio(fechaHoyMexico(new Date(aviso.publicado_en)))}` : 'Todavía no hay ninguno publicado. Sin él no se puede abrir el portal ni dar de alta clientes.'}
      >
        {aviso ? <TextoAviso titulo="Leer el aviso publicado" texto={aviso.texto} /> : null}
        {escribiendo ? (
          <PublicarAviso
            yaHay={aviso !== null}
            ocupado={ocupado}
            error={error}
            alPublicar={(texto) => void hacer(() => publicarAviso(cliente, texto), 'Publicamos el aviso de privacidad.')}
            alCancelar={aviso ? cancelar : undefined}
          />
        ) : null}
        {aviso ? (
          <div hidden={escribiendo}>
            <Boton variante="secundario" disabled={modo !== null} onClick={abrir('aviso')}>
              Publicar otra versión
            </Boton>
          </div>
        ) : null}
      </Seccion>

      {contacto === undefined ? null : (
        <Seccion titulo="Teléfono de atención" detalle={contacto ? undefined : 'Todavía no hay ninguno. Los clientes no verán a dónde llamar.'}>
          {modo === 'contacto' ? (
            <FormularioContacto
              cliente={cliente}
              contacto={contacto}
              alGuardar={(hay) => {
                setModo(null)
                setExito(hay ? 'Teléfono guardado.' : 'Quitamos el teléfono.')
                recargar()
              }}
              alCancelar={cancelar}
              disparador={disparador}
            />
          ) : contacto ? (
            <p className="text-lg leading-snug wrap-anywhere">
              <span className="font-bold">{telefonoLegible(contacto.telefono)}</span>
              {contacto.horario ? <span className="block text-base text-tinta-2">{contacto.horario}</span> : null}
            </p>
          ) : null}
          <div hidden={modo === 'contacto'}>
            <Boton variante="secundario" disabled={modo !== null} onClick={abrir('contacto')}>
              {contacto ? 'Cambiar' : 'Poner teléfono'}
              {contacto ? <span className="sr-only"> el teléfono de atención</span> : null}
            </Boton>
          </div>
        </Seccion>
      )}

      <Seccion titulo="Portal" accion={<InsigniaActivo activo={portalAbierto} textoActivo="Abierto" textoInactivo="Cerrado" />}>
        <p className="max-w-prose text-base text-tinta-2">
          {portalAbierto
            ? 'Entran las personas de los clientes abiertos que ya aceptaron el aviso.'
            : aviso
              ? 'Mientras esté cerrado no entra ningún cliente, aunque el suyo esté abierto.'
              : 'Primero publica el aviso de privacidad. Después lo puedes abrir aquí.'}
        </p>
        {modo === 'portal' ? (
          <Confirmar
            {...confirmacion}
            pregunta={portalAbierto ? '¿Cerrar el portal?' : '¿Abrir el portal?'}
            textoConfirmar={portalAbierto ? 'Sí, cerrar' : 'Sí, abrir'}
            textoOcupado={portalAbierto ? 'Cerrando…' : 'Abriendo…'}
            peligro={portalAbierto}
            alConfirmar={() => void hacer(() => cambiarPortal(cliente, !portalAbierto), portalAbierto ? 'Cerramos el portal.' : 'Abrimos el portal.')}
          >
            {portalAbierto
              ? 'Ningún cliente podrá entrar hasta que lo vuelvas a abrir.'
              : entrarian === undefined
                ? 'Entrarán las personas de los clientes que estén abiertos.'
                : entrarian === 0
                  ? 'Todavía no va a poder entrar ningún cliente.'
                  : entrarian === 1
                    ? 'Va a poder entrar 1 cliente.'
                    : `Van a poder entrar ${entrarian} clientes.`}
          </Confirmar>
        ) : null}
        {portalAbierto || aviso ? (
          <div hidden={modo === 'portal'}>
            <Boton variante={portalAbierto ? 'peligro' : modo === null ? 'primario' : 'secundario'} disabled={modo !== null} onClick={abrir('portal')}>
              {portalAbierto ? 'Cerrar el portal' : 'Abrir el portal'}
            </Boton>
          </div>
        ) : null}
      </Seccion>

      <Seccion titulo="Clientes" detalle="Cada uno se abre aparte.">
        {preparacion.error && clientes.length > 0 ? (
          <Aviso
            tipo="atencion"
            anunciar
            titulo="No se pudo leer qué le falta a cada cliente"
            accion={
              <Boton variante="enlace" onClick={preparacion.recargar}>
                Reintentar
              </Boton>
            }
          />
        ) : null}
        {clientes.length === 0 ? (
          <EstadoVacio nota="Todavía no hay clientes que abrir" detalle="Los dan de alta Comercial y el Administrador de la app, cuando ya hay aviso publicado." />
        ) : (
          <ul role="list" aria-label="Portal de cada cliente">
            {clientes.map((c) => {
              const abierto = apertura(c.id)?.abierto ?? false
              const encendidos = BLOQUES.filter((b) => apertura(c.id)?.bloques_centro.includes(b))
              const esSocio = c.tipo === 'socio_ciidenna'
              const suya = preparados?.find((p) => p.organizacion_id === c.id)
              const leFalta = suya && queLeFalta(c.tipo, suya)
              const textoFalta = leFalta?.length ? `Le falta: ${enLista(leFalta)}.` : null
              return (
                <RenglonAcciones
                  key={c.id}
                  titulo={c.nombre}
                  detalle={
                    <>
                      {[TIPOS_CLIENTE[c.tipo], c.municipio, c.activa ? null : 'inactivo'].filter(Boolean).join(', ')}
                      {esSocio ? (
                        <span className="block">
                          {encendidos.length > 0 ? `De su centro ve ${enLista(encendidos.map((b) => BLOQUES_CENTRO[b].nombre))}` : 'Todavía no ve datos de su centro'}
                        </span>
                      ) : null}
                      {leFalta ? <span className="block text-tinta">{textoFalta ?? (abierto ? 'No le falta nada' : 'Listo para abrir')}</span> : null}
                    </>
                  }
                  estado={<InsigniaActivo activo={abierto} textoActivo="Abierto" textoInactivo="Cerrado" />}
                  sinAcciones={modo === c.id || modo === `bloques:${c.id}`}
                  acciones={
                    <>
                      {esSocio && c.activa && aviso ? (
                        <Boton variante="enlace" disabled={modo !== null} onClick={abrir(`bloques:${c.id}`)} aria-label={`Qué ve ${c.nombre} de su centro`}>
                          Qué ve
                        </Boton>
                      ) : null}
                      {abierto || aviso ? (
                        <Boton variante="enlace" disabled={modo !== null} onClick={abrir(c.id)} aria-label={`${abierto ? 'Cerrar' : 'Abrir'} a ${c.nombre}`}>
                          {abierto ? 'Cerrar' : 'Abrir'}
                        </Boton>
                      ) : null}
                    </>
                  }
                >
                  {modo === c.id ? (
                    <Confirmar
                      {...confirmacion}
                      pregunta={`¿${abierto ? 'Cerrar' : 'Abrir'} el portal a ${c.nombre}?`}
                      textoConfirmar={abierto ? 'Sí, cerrar' : 'Sí, abrir'}
                      textoOcupado={abierto ? 'Cerrando…' : 'Abriendo…'}
                      peligro={abierto}
                      alConfirmar={() =>
                        void hacer(
                          () => abrirCliente(cliente, c.id, !abierto),
                          abierto ? `Cerramos el portal a ${c.nombre}.` : `Abrimos el portal a ${c.nombre}.`,
                        )
                      }
                    >
                      {abierto
                        ? 'Sus personas ya no podrán entrar. Sus datos se quedan.'
                        : suya && !puedeEntrar(suya)
                          ? 'Todavía no va a poder entrar nadie de este cliente.'
                          : portalAbierto
                            ? 'Sus personas podrán entrar en cuanto acepten el aviso.'
                            : 'Sus personas podrán entrar cuando también abras el portal.'}
                      {!abierto && (textoFalta || preparacion.error) ? <span className="block font-bold">{textoFalta ?? 'No se pudo leer qué le falta.'}</span> : null}
                    </Confirmar>
                  ) : modo === `bloques:${c.id}` ? (
                    <BloquesSocio
                      cliente={cliente}
                      socio={c}
                      encendidos={encendidos}
                      alGuardar={() => {
                        setModo(null)
                        setExito(`Guardamos lo que ${c.nombre} ve de su centro.`)
                        recargar()
                      }}
                      alCancelar={cancelar}
                      disparador={disparador}
                    />
                  ) : null}
                </RenglonAcciones>
              )
            })}
          </ul>
        )}
      </Seccion>
    </div>
  )
}

interface PropsContacto {
  cliente: SupabaseClient
  contacto: ContactoPortal | null
  alGuardar: (hay: boolean) => void
  alCancelar: () => void
  disparador: RefObject<HTMLElement | null>
}

/** A dónde llaman los clientes. Sin teléfono, el portal no manda llamar a ninguno. */
function FormularioContacto({ cliente, contacto, alGuardar, alCancelar, disparador }: PropsContacto) {
  const id = useId()
  const [telefono, setTelefono] = useState(contacto ? telefonoLegible(contacto.telefono) : '')
  const [horario, setHorario] = useState(contacto?.horario ?? '')
  const [revisar, setRevisar] = useState(false)
  // Vacío lo quita, si ya había uno.
  const limpio = contacto && telefono.trim() === '' ? '' : diezCifras(telefono)
  return (
    <MarcoFormulario
      titulo={contacto ? 'Cambiar el teléfono' : 'Poner el teléfono'}
      textoGuardar="Guardar teléfono"
      preparar={() => {
        setRevisar(true)
        if (limpio === null) {
          document.getElementById(`${id}-telefono`)?.focus()
          return null
        }
        return async () => {
          await fijarContacto(cliente, limpio, horario)
          alGuardar(limpio !== '')
        }
      }}
      alCancelar={alCancelar}
      disparador={disparador}
    >
      <CampoTexto
        id={`${id}-telefono`}
        etiqueta="Teléfono"
        obligatorio={!contacto}
        inputMode="tel"
        tamano="normal"
        valor={telefono}
        onCambio={setTelefono}
        ayuda={`10 números, con o sin +52. Lo ven todos los clientes.${contacto ? ' Déjalo vacío para quitarlo.' : ''}`}
        errores={revisar && limpio === null ? ['Escribe el teléfono con 10 números.'] : []}
      />
      <CampoTexto id={`${id}-horario`} etiqueta="Horario" tamano="normal" maxLength={80} valor={horario} onCambio={setHorario} ayuda="Por ejemplo: lunes a viernes, de 9 a 5." />
    </MarcoFormulario>
  )
}

interface PropsBloques {
  cliente: SupabaseClient
  socio: Cliente
  encendidos: BloqueCentro[]
  alGuardar: () => void
  alCancelar: () => void
  disparador: RefObject<HTMLElement | null>
}

/** Qué ve un socio de su centro: todo empieza apagado y se guarda junto. */
function BloquesSocio({ cliente, socio, encendidos, alGuardar, alCancelar, disparador }: PropsBloques) {
  const [elegidos, setElegidos] = useState(encendidos)
  return (
    <MarcoFormulario
      titulo={`Qué ve ${socio.nombre} de su centro`}
      textoGuardar="Guardar lo que ve"
      preparar={() => async () => {
        await guardarBloques(cliente, socio.id, BLOQUES.filter((b) => elegidos.includes(b)))
        alGuardar()
      }}
      alCancelar={alCancelar}
      disparador={disparador}
    >
      <p className="max-w-prose text-base">Solo ve las semanas con el informe firmado. Su centro se le asigna en Administración, Centros.</p>
      <div className="flex flex-col">
        {BLOQUES.map((b) => (
          <CampoCasilla
            key={b}
            etiqueta={BLOQUES_CENTRO[b].incluye}
            checked={elegidos.includes(b)}
            onChange={(e) => setElegidos(e.target.checked ? [...elegidos, b] : elegidos.filter((x) => x !== b))}
          />
        ))}
      </div>
    </MarcoFormulario>
  )
}

function TextoAviso({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <details>
      <summary className="min-h-12 cursor-pointer content-center text-base font-bold text-enlace underline underline-offset-4">{titulo}</summary>
      <p className="max-w-prose py-2 text-base whitespace-pre-line wrap-anywhere">{texto}</p>
    </details>
  )
}

interface PropsPublicar {
  yaHay: boolean
  ocupado: boolean
  error: string | null
  alPublicar: (texto: string) => void
  alCancelar?: () => void
}

/** Pegar el texto, leerlo como lo verá el cliente y publicarlo. Si algo falla, lo pegado se queda. */
function PublicarAviso({ yaHay, ocupado, error, alPublicar, alCancelar }: PropsPublicar) {
  const id = useId()
  const [texto, setTexto] = useState('')
  const [corto, setCorto] = useState(false)
  const [revisando, setRevisando] = useState(false)
  const lectura = useRef<HTMLDivElement>(null)
  const desde = useRef(0)
  const limpio = texto.trim()
  useSinGuardar(limpio !== '')

  useEffect(() => {
    if (!revisando) return
    desde.current = performance.now()
    lectura.current?.focus()
  }, [revisando])

  if (revisando) {
    return (
      <div className="flex flex-col gap-4">
        <div ref={lectura} role="group" tabIndex={-1} aria-label="Así lo leerá el cliente" className="border-2 border-linea bg-white p-4 focus:outline-3 focus:outline-offset-2 focus:outline-tinta">
          <p className="mb-2 text-base font-bold text-tinta-2">Así lo leerá el cliente</p>
          <p className="max-w-prose text-lg whitespace-pre-line wrap-anywhere">{limpio}</p>
        </div>
        <p className="max-w-prose text-base">
          Ya publicado no se puede cambiar: para corregirlo se publica otra versión.
          {yaHay ? ' Las personas de los clientes tendrán que aceptarlo otra vez para entrar.' : ''}
        </p>
        <AvisosGuardado error={error} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Boton
            ocupado={ocupado}
            textoOcupado="Publicando…"
            onClick={() => {
              // El segundo toque de «Revisar el texto» no publica.
              if (!esDobleToque(desde.current)) alPublicar(limpio)
            }}
          >
            Publicar este aviso
          </Boton>
          <Boton variante="secundario" disabled={ocupado} onClick={() => setRevisando(false)}>
            Corregir el texto
          </Boton>
        </div>
      </div>
    )
  }

  return (
    <form
      noValidate
      aria-label="Publicar el aviso de privacidad"
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        const falta = limpio.length < LETRAS_MINIMAS
        setCorto(falta)
        if (falta) document.getElementById(id)?.focus()
        else setRevisando(true)
      }}
    >
      <CampoTexto
        id={id}
        etiqueta="Texto del aviso"
        tipo="multilinea"
        obligatorio
        tamano="normal"
        renglones={10}
        valor={texto}
        onCambio={setTexto}
        ayuda="Pega el texto completo que ya aprobó Murlota. Debe decir quién cuida los datos y cómo pedir verlos, corregirlos o borrarlos."
        errores={corto && limpio.length < LETRAS_MINIMAS ? [`Pega el texto completo: debe tener al menos ${LETRAS_MINIMAS} letras.`] : []}
      />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Boton type="submit">Revisar el texto</Boton>
        {alCancelar ? (
          <Boton variante="secundario" onClick={alCancelar}>
            Cancelar
          </Boton>
        ) : null}
      </div>
    </form>
  )
}
