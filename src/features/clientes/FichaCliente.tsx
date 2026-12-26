import { useCallback, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Link } from 'react-router'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { Icono } from '../../components/Icono'
import { Insignia } from '../../components/Insignia'
import { Seccion } from '../../components/Seccion'
import { clasesBoton } from '../../components/estilosBoton'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { nombreCentro } from '../../lib/nombreCentro'
import type { CentroResumen } from '../../lib/supabase/tipos'
import { AvisosGuardado, ErrorCarga } from '../admin/Avisos'
import { InsigniaActivo } from '../admin/InsigniaActivo'
import { RenglonAcciones } from '../admin/RenglonAcciones'
import { useCarga } from '../admin/useCarga'
import { CuentasCliente } from './CuentasCliente'
import { ESTADOS_GRANJA, MODALIDADES, PAQUETES, TIPOS_CLIENTE, TIPOS_SEGUIMIENTO, cargarGranjas, type Cliente, type Granja, type Seguimiento } from './datosClientes'
import { FormularioCliente } from './FormularioCliente'
import { FormularioGranja } from './FormularioGranja'
import { FormularioSeguimiento } from './FormularioSeguimiento'

interface Props {
  cliente: SupabaseClient
  organizacion: Cliente
  portalAbierto: boolean
  centros: CentroResumen[]
  /** Falsos también mientras no haya aviso de privacidad publicado. */
  puedeEditar: boolean
  puedeSeguimientos: boolean
  /** Lo que se dice al llegar del alta. */
  exitoInicial: string | null
  alCambiar: (organizacion: Cliente) => void
}

/** El formulario abierto. Uno a la vez: un solo botón amarillo y nada escrito se pierde. */
type Modo =
  | { tipo: 'cliente' }
  | { tipo: 'granja'; granja?: Granja }
  | { tipo: 'seguimiento'; granja: Granja; seguimiento?: Seguimiento }

const numero = new Intl.NumberFormat('es-MX')
/** El renglón guardado en lugar del anterior, o agregado si es nuevo. */
const con = <T extends { id: string }>(lista: T[], uno: T) => [...lista.filter((x) => x.id !== uno.id), uno]

/** Un cliente: sus datos, sus granjas con visitas y capacitaciones, y sus cuentas. */
export function FichaCliente({ cliente, organizacion, portalAbierto, centros, puedeEditar, puedeSeguimientos, exitoInicial, alCambiar }: Props) {
  const cargar = useCallback(() => cargarGranjas(cliente, organizacion.id), [cliente, organizacion.id])
  const { datos, cargando, error, recargar, fijar } = useCarga(cargar)
  const [modo, setModo] = useState<Modo | null>(null)
  const [exito, setExito] = useState(exitoInicial)
  const disparador = useRef<HTMLElement | null>(null)

  const abrir = (nuevo: Modo) => (evento: MouseEvent<HTMLButtonElement>) => {
    disparador.current = evento.currentTarget
    setExito(null)
    setModo(nuevo)
  }
  const cerrar = (mensaje: string | null = null) => {
    setModo(null)
    setExito(mensaje)
  }
  const comunes = { cliente, alCancelar: () => cerrar(), disparador }

  const formularioSeguimiento = (granja: Granja, seguimiento?: Seguimiento) => (
    <FormularioSeguimiento
      {...comunes}
      dePrograma={dePrograma}
      granja={granja}
      seguimiento={seguimiento}
      alGuardar={(s) => {
        fijar((d) => d && { ...d, seguimientos: con(d.seguimientos, s).sort((a, b) => b.fecha.localeCompare(a.fecha)) })
        cerrar(s.tipo === 'visita' ? 'Guardamos la visita.' : 'Guardamos la capacitación.')
      }}
    />
  )
  const formularioGranja = (granja?: Granja) => (
    <FormularioGranja
      {...comunes}
      organizacionId={organizacion.id}
      dePrograma={dePrograma}
      granja={granja}
      centros={centros}
      alGuardar={(g) => {
        fijar((d) => d && { ...d, granjas: con(d.granjas, g).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX')) })
        cerrar(`Guardamos la granja ${g.nombre}.`)
      }}
    />
  )

  // Las de un gobierno o una fundación son las de sus programas. A los demás la sección les sale solo si ya hay alguna.
  const dePrograma = organizacion.tipo === 'gobierno' || organizacion.tipo === 'fundacion'
  const conGranjas = organizacion.tipo === 'productor' || dePrograma || (datos?.granjas.length ?? 0) > 0

  return (
    <div className="flex flex-col gap-8">
      <div className="-mt-3 flex flex-col">
        <Link to={{ search: '' }} className={`${clasesBoton({ variante: 'enlace' })} self-start`}>
          <Icono nombre="atras" className="size-5" />
          Volver a los clientes
        </Link>
        <h2 className="text-2xl wrap-anywhere lg:text-3xl">{organizacion.nombre}</h2>
        <div className="mt-1">
          {organizacion.activa ? (
            <InsigniaActivo activo={portalAbierto} textoActivo="Portal abierto" textoInactivo="Portal cerrado" />
          ) : (
            <InsigniaActivo activo={false} />
          )}
        </div>
      </div>
      <AvisosGuardado error={null} exito={exito} />

      <Seccion titulo="Datos del cliente">
        {modo?.tipo === 'cliente' ? (
          <FormularioCliente
            {...comunes}
            organizacion={organizacion}
            alGuardar={(o) => {
              alCambiar(o)
              cerrar('Guardamos los datos del cliente.')
            }}
          />
        ) : (
          <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-3">
            <Dato nombre="Tipo">{TIPOS_CLIENTE[organizacion.tipo]}</Dato>
            <Dato nombre="Lugar">{[organizacion.municipio, organizacion.estado].filter(Boolean).join(', ') || 'Sin anotar'}</Dato>
            <Dato nombre="Contacto principal">{organizacion.contacto_principal ?? 'Sin anotar'}</Dato>
          </dl>
        )}
        {puedeEditar ? (
          <div hidden={modo?.tipo === 'cliente'}>
            <Boton variante="secundario" disabled={modo !== null} onClick={abrir({ tipo: 'cliente' })}>
              Editar datos
            </Boton>
          </div>
        ) : null}
      </Seccion>

      {error ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : cargando && !datos ? <Cargando texto="Cargando granjas…" /> : null}
      {datos && conGranjas ? (
        <Seccion titulo="Granjas">
          {datos.granjas.length === 0 && modo?.tipo !== 'granja' ? <p className="text-lg text-tinta-2">Todavía no tiene ninguna granja registrada.</p> : null}
          {datos.granjas.map((g) =>
            modo?.tipo === 'granja' && modo.granja?.id === g.id ? (
              <div key={g.id}>{formularioGranja(g)}</div>
            ) : (
              <article key={g.id} aria-label={g.nombre} className="flex flex-col gap-3 border-t-2 border-linea pt-3 pb-4 first-of-type:border-t-0">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <h3 className="text-xl wrap-anywhere">{g.nombre}</h3>
                  {g.estado_granja === 'en_riesgo' ? (
                    <Insignia estado="aviso" texto={ESTADOS_GRANJA.en_riesgo} />
                  ) : (
                    <InsigniaActivo activo={g.estado_granja === 'activa'} textoActivo={ESTADOS_GRANJA.activa} textoInactivo={ESTADOS_GRANJA.inactiva} />
                  )}
                </div>
                <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-3">
                  <Dato nombre="Paquete">{PAQUETES[g.paquete]}</Dato>
                  <Dato nombre="Aves entregadas">{avesEntregadas(g)}</Dato>
                  <Dato nombre="Nacieron">{g.fecha_nacimiento_aves ? fechaConAnio(g.fecha_nacimiento_aves) : 'Sin anotar'}</Dato>
                  <Dato nombre="La atiende">{centroDe(g, centros)}</Dato>
                  <Dato nombre="Lugar">{[g.municipio, g.estado].filter(Boolean).join(', ') || 'Sin anotar'}</Dato>
                </dl>
                {puedeEditar || puedeSeguimientos ? (
                  <div hidden={modo?.tipo === 'seguimiento' && modo.granja.id === g.id && !modo.seguimiento} className="flex flex-wrap gap-x-6">
                    {puedeSeguimientos ? (
                      <Boton variante="enlace" disabled={modo !== null} onClick={abrir({ tipo: 'seguimiento', granja: g })} aria-label={`Registrar visita o capacitación de ${g.nombre}`}>
                        Registrar visita o capacitación
                      </Boton>
                    ) : null}
                    {puedeEditar ? (
                      <Boton variante="enlace" disabled={modo !== null} onClick={abrir({ tipo: 'granja', granja: g })} aria-label={`Editar ${g.nombre}`}>
                        Editar
                      </Boton>
                    ) : null}
                  </div>
                ) : null}
                {modo?.tipo === 'seguimiento' && modo.granja.id === g.id && !modo.seguimiento ? formularioSeguimiento(g) : null}
                <Seguimientos
                  granja={g}
                  seguimientos={datos.seguimientos.filter((s) => s.granja_id === g.id)}
                  editando={modo?.tipo === 'seguimiento' ? modo.seguimiento?.id : undefined}
                  boton={(s) =>
                    puedeSeguimientos ? (
                      <Boton
                        variante="enlace"
                        disabled={modo !== null}
                        onClick={abrir({ tipo: 'seguimiento', granja: g, seguimiento: s })}
                        aria-label={`Editar ${TIPOS_SEGUIMIENTO[s.tipo].toLowerCase()} del ${fechaConAnio(s.fecha)}`}
                      >
                        Editar
                      </Boton>
                    ) : null
                  }
                  formulario={(s) => formularioSeguimiento(g, s)}
                />
              </article>
            ),
          )}
          {modo?.tipo === 'granja' && !modo.granja ? formularioGranja() : null}
          {puedeEditar ? (
            <div hidden={modo?.tipo === 'granja' && !modo.granja}>
              <Boton variante="secundario" disabled={modo !== null} onClick={abrir({ tipo: 'granja' })}>
                <Icono nombre="sumar" className="size-5" />
                Agregar granja
              </Boton>
            </div>
          ) : null}
        </Seccion>
      ) : null}

      {/* Se oculta con otro formulario abierto, para que haya un solo botón amarillo; lo escrito y las contraseñas se quedan. */}
      <div hidden={modo !== null}>
        <CuentasCliente organizacionId={organizacion.id} puedeAgregar={puedeEditar && organizacion.activa} />
      </div>
    </div>
  )
}

function avesEntregadas({ aves_entregadas: aves, fecha_entrega: fecha }: Granja): string {
  if (aves === null) return fecha ? `Sin anotar, el ${fechaConAnio(fecha)}` : 'Sin anotar'
  return fecha ? `${numero.format(aves)}, el ${fechaConAnio(fecha)}` : numero.format(aves)
}

function centroDe(granja: Granja, centros: CentroResumen[]): string {
  if (!granja.centro_id) return 'Ningún centro'
  const centro = centros.find((c) => c.id === granja.centro_id)
  return centro ? nombreCentro(centro.nombre) : 'Un centro que no puedes ver'
}

function Dato({ nombre, children }: { nombre: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-base text-tinta-2">{nombre}</dt>
      <dd className="text-lg font-bold leading-snug wrap-anywhere">{children}</dd>
    </div>
  )
}

interface PropsSeguimientos {
  granja: Granja
  seguimientos: Seguimiento[]
  /** El que tiene su formulario abierto. */
  editando: string | undefined
  boton: (seguimiento: Seguimiento) => ReactNode
  formulario: (seguimiento: Seguimiento) => ReactNode
}

function Seguimientos({ granja, seguimientos, editando, boton, formulario }: PropsSeguimientos) {
  if (seguimientos.length === 0) return <p className="text-base text-tinta-2">Sin visitas ni capacitaciones registradas.</p>
  return (
    <ul role="list" aria-label={`Visitas y capacitaciones de ${granja.nombre}`}>
      {seguimientos.map((s) => {
        const aves = [
          s.aves_vivas === null ? null : `${numero.format(s.aves_vivas)} aves vivas`,
          s.aves_en_postura === null ? null : `${numero.format(s.aves_en_postura)} en postura`,
        ].filter(Boolean)
        return (
          <RenglonAcciones
            key={s.id}
            titulo={[TIPOS_SEGUIMIENTO[s.tipo] + (s.modalidad ? ` ${MODALIDADES[s.modalidad].toLowerCase()}` : ''), s.tema].filter(Boolean).join(': ')}
            detalle={
              <>
                {[fechaConAnio(s.fecha), ...aves].join(', ')}
                {s.recomendaciones ? <span className="block whitespace-pre-line text-tinta">{s.recomendaciones}</span> : null}
              </>
            }
            acciones={boton(s)}
            sinAcciones={editando === s.id}
          >
            {editando === s.id ? formulario(s) : null}
          </RenglonAcciones>
        )
      })}
    </ul>
  )
}
