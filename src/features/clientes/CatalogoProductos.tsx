import { useCallback, useId, useRef, useState, type RefObject } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Boton } from '../../components/Boton'
import { CampoEleccion } from '../../components/CampoEleccion'
import { CampoTexto } from '../../components/CampoTexto'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono } from '../../components/Icono'
import { Seccion } from '../../components/Seccion'
import { CATEGORIAS_CATALOGO, type CategoriaCatalogo } from '../../lib/dominio/solicitudes'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { AvisosGuardado, ErrorCarga } from '../admin/Avisos'
import { CampoCasilla, CampoOpciones } from '../admin/Campos'
import { InsigniaActivo } from '../admin/InsigniaActivo'
import { RenglonAcciones } from '../admin/RenglonAcciones'
import { textoONulo } from '../admin/datosCatalogos'
import { useCarga } from '../admin/useCarga'
import { nuevoId } from '../centros/captura/logica'
import type { TipoCliente } from '../../lib/supabase/tipos'
import { TIPOS_CLIENTE } from './datosClientes'
import { guardarProducto, listarProductos, permisosSolicitudes, type Producto } from './datosSolicitudes'
import { MarcoFormulario } from './MarcoFormulario'

const CATEGORIAS = Object.entries(CATEGORIAS_CATALOGO) as [CategoriaCatalogo, string][]
const TIPOS = Object.entries(TIPOS_CLIENTE) as [TipoCliente, string][]

/**
 * Mando → Clientes → Catálogo (RF-ADM-03): lo que un cliente puede pedir, a quién se le muestra y a quién se
 * recomienda si Murlota no lo vende. Sin precios. Un producto se apaga, nunca se borra.
 */
export function CatalogoProductos({ cliente }: { cliente: SupabaseClient }) {
  const { membresias } = useSesion()
  const puedeEditar = permisosSolicitudes(membresias).editarCatalogo
  const cargar = useCallback(() => listarProductos(cliente), [cliente])
  const { datos, error, recargar, fijar } = useCarga(cargar)
  /** El que se edita, o uno nuevo. Uno a la vez: nada escrito se pierde. */
  const [modo, setModo] = useState<'nuevo' | Producto | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const disparador = useRef<HTMLElement | null>(null)

  if (!datos) return error ? <ErrorCarga mensaje={error} alReintentar={recargar} /> : <Cargando texto="Cargando el catálogo…" />

  const abrir = (nuevo: typeof modo, boton: HTMLElement) => {
    disparador.current = boton
    setExito(null)
    setModo(nuevo)
  }
  const formulario = (producto?: Producto) => (
    <FormularioProducto
      cliente={cliente}
      producto={producto}
      alGuardar={(p) => {
        fijar((d) => d && [...d.filter((x) => x.id !== p.id), p].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX')))
        setModo(null)
        setExito(`Guardamos ${p.nombre}.`)
      }}
      alCancelar={() => setModo(null)}
      disparador={disparador}
    />
  )

  return (
    <div className="flex flex-col gap-6">
      {puedeEditar ? (
        <div hidden={modo === 'nuevo'}>
          <Boton variante={modo ? 'secundario' : 'primario'} disabled={modo !== null} onClick={(e) => abrir('nuevo', e.currentTarget)}>
            <Icono nombre="sumar" className="size-5" />
            Agregar producto
          </Boton>
        </div>
      ) : (
        <p className="text-base text-tinta-2">El catálogo lo cambian Comercial y el Administrador de la app.</p>
      )}
      <AvisosGuardado error={null} exito={exito} />
      {modo === 'nuevo' ? formulario() : null}
      {datos.length === 0 && modo === null ? <EstadoVacio vacia nota="Aún no hay productos" detalle="Aquí va lo que los clientes pueden pedir en el portal." /> : null}
      {CATEGORIAS.map(([categoria, titulo]) => {
        const suyos = datos.filter((p) => p.categoria === categoria)
        return suyos.length > 0 ? (
          <Seccion key={categoria} titulo={titulo}>
            <ul role="list">
              {suyos.map((p) => {
                const editando = modo !== null && modo !== 'nuevo' && modo.id === p.id
                return (
                  <RenglonAcciones
                    key={p.id}
                    titulo={p.nombre}
                    estado={<InsigniaActivo activo={p.activo} textoActivo="Se puede pedir" textoInactivo="Apagado" />}
                    detalle={
                      <>
                        {`Se pide en ${p.unidad}. Lo ven: ${p.visible_para.map((t) => TIPOS_CLIENTE[t]).join(', ') || 'nadie'}.`}
                        {p.vende_murlota ? null : <span className="block">{`Murlota no lo vende. Recomendamos: ${p.proveedor_recomendado ?? 'a nadie todavía'}.`}</span>}
                      </>
                    }
                    sinAcciones={editando}
                    acciones={
                      puedeEditar ? (
                        <Boton variante="enlace" disabled={modo !== null} aria-label={`Editar ${p.nombre}`} onClick={(e) => abrir(p, e.currentTarget)}>
                          Editar
                        </Boton>
                      ) : null
                    }
                  >
                    {editando ? formulario(p) : null}
                  </RenglonAcciones>
                )
              })}
            </ul>
          </Seccion>
        ) : null
      })}
    </div>
  )
}

interface PropsFormulario {
  cliente: SupabaseClient
  /** El que se edita; sin él es uno nuevo. */
  producto?: Producto
  alGuardar: (guardado: Producto) => void
  alCancelar: () => void
  disparador: RefObject<HTMLElement | null>
}

type Campo = 'nombre' | 'categoria' | 'unidad' | 'visible'
/** En el orden de la pantalla: el foco va al primero con error. */
const CAMPOS: readonly Campo[] = ['nombre', 'categoria', 'unidad', 'visible']

function FormularioProducto({ cliente, producto, alGuardar, alCancelar, disparador }: PropsFormulario) {
  const id = useId()
  const [nuevo] = useState(nuevoId)
  const [nombre, setNombre] = useState(producto?.nombre ?? '')
  const [categoria, setCategoria] = useState<CategoriaCatalogo | ''>(producto?.categoria ?? '')
  const [unidad, setUnidad] = useState(producto?.unidad ?? '')
  const [visible, setVisible] = useState<TipoCliente[]>(producto?.visible_para ?? [])
  const [vende, setVende] = useState(producto?.vende_murlota ?? true)
  const [proveedor, setProveedor] = useState(producto?.proveedor_recomendado ?? '')
  const [activo, setActivo] = useState(producto?.activo ?? false)
  const [errores, setErrores] = useState<Partial<Record<Campo, string>>>({})
  const deCampo = (campo: Campo) => (errores[campo] ? [errores[campo]] : [])

  function preparar() {
    const mal: typeof errores = {}
    if (nombre.trim() === '') mal.nombre = 'Escribe el nombre del producto.'
    if (categoria === '') mal.categoria = 'Elige la categoría.'
    if (unidad.trim() === '') mal.unidad = 'Escribe en qué se pide.'
    if (activo && visible.length === 0) mal.visible = 'Elige quién lo ve, o apágalo.'
    setErrores(mal)
    const primero = CAMPOS.find((c) => mal[c])
    if (primero || categoria === '') {
      document.getElementById(`${id}-${primero}`)?.focus()
      return null
    }
    const datos = {
      nombre: nombre.trim(),
      categoria,
      unidad: unidad.trim(),
      visible_para: visible,
      vende_murlota: vende,
      proveedor_recomendado: vende ? null : textoONulo(proveedor),
      activo,
    }
    return async () => alGuardar(await guardarProducto(cliente, producto?.id ?? nuevo, datos, !producto))
  }

  return (
    <MarcoFormulario
      titulo={producto ? `Editar ${producto.nombre}` : 'Nuevo producto'}
      textoGuardar={producto ? 'Guardar cambios' : 'Guardar producto'}
      preparar={preparar}
      alCancelar={alCancelar}
      disparador={disparador}
    >
      <CampoTexto id={`${id}-nombre`} etiqueta="Nombre" obligatorio tamano="normal" valor={nombre} onCambio={setNombre} errores={deCampo('nombre')} maxLength={200} />
      <div className="grid gap-4 md:grid-cols-2">
        <CampoOpciones
          id={`${id}-categoria`}
          etiqueta="Categoría"
          obligatorio
          value={categoria}
          onChange={(e) => setCategoria(e.target.value as CategoriaCatalogo | '')}
          errores={deCampo('categoria')}
        >
          <option value="">Elige una</option>
          {CATEGORIAS.map(([valor, texto]) => (
            <option key={valor} value={valor}>
              {texto}
            </option>
          ))}
        </CampoOpciones>
        <CampoTexto
          id={`${id}-unidad`}
          etiqueta="Se pide en"
          obligatorio
          tamano="normal"
          valor={unidad}
          onCambio={setUnidad}
          errores={deCampo('unidad')}
          maxLength={200}
          ayuda="En plural, como se lee después de la cantidad: «piezas», «costales de 40 kg»."
        />
      </div>
      <CampoEleccion
        id={`${id}-vende`}
        etiqueta="¿Quién lo vende?"
        obligatorio
        modo="una"
        opciones={[
          { valor: 'murlota', etiqueta: 'Murlota' },
          { valor: 'otro', etiqueta: 'Otro proveedor', detalle: 'El cliente lo ve como recomendación y no se cotiza.' },
        ]}
        valor={vende ? 'murlota' : 'otro'}
        onCambio={(v) => setVende(v === 'murlota')}
      />
      {vende ? null : (
        <CampoTexto
          id={`${id}-proveedor`}
          etiqueta="Proveedor recomendado"
          tamano="normal"
          valor={proveedor}
          onCambio={setProveedor}
          maxLength={200}
          ayuda="El cliente lo lee tal cual."
        />
      )}
      <CampoEleccion
        id={`${id}-visible`}
        etiqueta="¿Qué clientes lo ven?"
        obligatorio={activo}
        modo="varias"
        opciones={TIPOS.map(([valor, etiqueta]) => ({ valor, etiqueta }))}
        valor={visible}
        onCambio={(v) => setVisible(v as TipoCliente[])}
        errores={deCampo('visible')}
      />
      <CampoCasilla etiqueta="Los clientes ya lo pueden pedir" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
    </MarcoFormulario>
  )
}
