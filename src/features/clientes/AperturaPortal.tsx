import { useEffect, useId, useRef, useState, type MouseEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { Confirmar } from '../../components/Confirmar'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Seccion } from '../../components/Seccion'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { esDobleToque } from '../../lib/dobleToque'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { AvisosGuardado } from '../admin/Avisos'
import { InsigniaActivo } from '../admin/InsigniaActivo'
import { RenglonAcciones } from '../admin/RenglonAcciones'
import { TIPOS_CLIENTE, abrirCliente, cambiarPortal, mensajeErrorClientes, publicarAviso, type DatosClientes } from './datosClientes'

interface Props {
  cliente: SupabaseClient
  datos: DatosClientes
  /** Vuelve a leer todo después de un cambio. */
  recargar: () => void
}

/** El mínimo que acepta la base (`avisos_privacidad`). */
const LETRAS_MINIMAS = 200

/** Lo que se está haciendo: publicar el aviso, abrir o cerrar el portal, o un cliente (su id). Una cosa a la vez. */
type Modo = 'aviso' | 'portal' | (string & {}) | null

/**
 * Apertura del portal, solo para Dirección: publicar el aviso de privacidad, y abrir o cerrar el portal
 * y a cada cliente. Un cliente entra si las dos llaves están abiertas y ya aceptó el último aviso.
 */
export function AperturaPortal({ cliente, datos, recargar }: Props) {
  const { aviso, portalAbierto, aperturas } = datos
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
            {portalAbierto ? 'Ningún cliente podrá entrar hasta que lo vuelvas a abrir.' : 'Entrarán las personas de los clientes que estén abiertos.'}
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
        {clientes.length === 0 ? (
          <EstadoVacio nota="Todavía no hay clientes que abrir" detalle="Los dan de alta Comercial y el Administrador de la app, cuando ya hay aviso publicado." />
        ) : (
          <ul role="list" aria-label="Portal de cada cliente">
            {clientes.map((c) => {
              const abierto = apertura(c.id)?.abierto ?? false
              return (
                <RenglonAcciones
                  key={c.id}
                  titulo={c.nombre}
                  detalle={[TIPOS_CLIENTE[c.tipo], c.municipio, c.activa ? null : 'inactivo'].filter(Boolean).join(', ')}
                  estado={<InsigniaActivo activo={abierto} textoActivo="Abierto" textoInactivo="Cerrado" />}
                  sinAcciones={modo === c.id}
                  acciones={
                    abierto || aviso ? (
                      <Boton variante="enlace" disabled={modo !== null} onClick={abrir(c.id)} aria-label={`${abierto ? 'Cerrar' : 'Abrir'} a ${c.nombre}`}>
                        {abierto ? 'Cerrar' : 'Abrir'}
                      </Boton>
                    ) : null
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
                          () => abrirCliente(cliente, c.id, !abierto, apertura(c.id)?.bloques_centro ?? []),
                          abierto ? `Cerramos el portal a ${c.nombre}.` : `Abrimos el portal a ${c.nombre}.`,
                        )
                      }
                    >
                      {abierto
                        ? 'Sus personas ya no podrán entrar. Sus datos se quedan.'
                        : portalAbierto
                          ? 'Sus personas podrán entrar en cuanto acepten el aviso.'
                          : 'Sus personas podrán entrar cuando también abras el portal.'}
                    </Confirmar>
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
        ayuda="Pega el texto completo que ya aprobó Murlota."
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
