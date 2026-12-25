import { useId, useRef, useState, type FormEvent, type RefObject } from 'react'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { Confirmar } from '../../components/Confirmar'
import { Tarjeta } from '../../components/Tarjeta'
import { useSinGuardar } from '../../lib/useSinGuardar'
import { AvisosGuardado } from './Avisos'
import { CampoCasilla, CampoOpciones } from './Campos'
import {
  CATEGORIAS,
  ETAPAS_ALIMENTO,
  ETIQUETAS_BASE,
  ETIQUETAS_CATEGORIA,
  ETIQUETAS_ETAPA,
  ETIQUETAS_HABITUAL,
  UNIDADES_BASE,
  habitualesDe,
  type CategoriaInsumo,
  type DatosInsumo,
  type EtapaAlimento,
  type InsumoCatalogo,
  type UnidadBaseInsumo,
  type UnidadHabitual,
} from './datosAlimento'
import { useConservarFoco, useFocoAlAbrir } from './useFocoFormulario'

interface Props {
  insumo?: InsumoCatalogo
  error: string | null
  guardando: boolean
  /** Tiene movimientos y cambió su unidad base: se pregunta antes de guardar. */
  porConfirmar: boolean
  alGuardar: (datos: DatosInsumo, confirmado?: boolean) => void
  alNoConfirmar: () => void
  alCancelar: () => void
  /** El botón que lo abrió: recibe el foco al cerrar. */
  disparador: RefObject<HTMLElement | null>
}

/** Alta y edición de un producto de la bodega. */
export function FormularioProducto({ insumo, error, guardando, porConfirmar, alGuardar, alNoConfirmar, alCancelar, disparador }: Props) {
  const id = useId()
  const formulario = useRef<HTMLFormElement>(null)
  const campoBase = useRef<HTMLElement | null>(null)
  const [nombre, setNombre] = useState(insumo?.nombre ?? '')
  const [categoria, setCategoria] = useState<CategoriaInsumo | ''>(insumo?.categoria ?? '')
  const [base, setBase] = useState<UnidadBaseInsumo | ''>(insumo?.unidad_base ?? '')
  const [habitual, setHabitual] = useState<UnidadHabitual | ''>(insumo?.unidad_habitual ?? '')
  const [etapa, setEtapa] = useState<EtapaAlimento | ''>(insumo?.etapa_alimento ?? '')
  const [activo, setActivo] = useState(insumo?.activo ?? true)
  const [revisado, setRevisado] = useState(false)
  const [tocado, setTocado] = useState(false)
  useSinGuardar(tocado)
  useFocoAlAbrir(formulario, disparador)
  const recordarFoco = useConservarFoco(formulario, guardando)

  const habituales = base && categoria ? habitualesDe(base, categoria) : []
  const limpio = nombre.trim()

  function datos(): DatosInsumo | null {
    if (limpio === '' || !categoria || !base) return null
    return {
      nombre: limpio,
      categoria,
      unidad_base: base,
      // Lo que ya no va con la categoría o la unidad elegidas no se guarda.
      unidad_habitual: habitual && habituales.includes(habitual) ? habitual : null,
      etapa_alimento: categoria === 'alimento' && etapa ? etapa : null,
      activo,
    }
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (porConfirmar) return
    setRevisado(true)
    const listos = datos()
    if (!listos) return document.getElementById(`${id}-${limpio === '' ? 'nombre' : !categoria ? 'categoria' : 'base'}`)?.focus()
    campoBase.current = document.getElementById(`${id}-base`)
    recordarFoco()
    alGuardar(listos)
  }

  const titulo = insumo ? `Editar ${insumo.nombre}` : 'Nuevo producto'
  return (
    <Tarjeta titulo={titulo} nivel={3} como="div">
      <form ref={formulario} onSubmit={enviar} onChange={() => setTocado(true)} noValidate aria-label={titulo} className="flex flex-col gap-4">
        <fieldset disabled={guardando || porConfirmar} className="flex min-w-0 flex-col gap-4">
          <CampoTexto
            id={`${id}-nombre`}
            etiqueta="Nombre"
            obligatorio
            tamano="normal"
            valor={nombre}
            onCambio={setNombre}
            errores={revisado && limpio === '' ? ['Escribe el nombre del producto.'] : []}
            ayuda={insumo ? 'Si lo cambias, el nombre anterior se sigue reconociendo.' : undefined}
            maxLength={80}
          />
          <div className="grid gap-4 md:grid-cols-2">
            <CampoOpciones
              id={`${id}-categoria`}
              etiqueta="Categoría"
              obligatorio
              value={categoria}
              onChange={(e) => setCategoria(e.target.value as CategoriaInsumo)}
              errores={revisado && !categoria ? ['Elige la categoría.'] : []}
            >
              {categoria ? null : <option value="">Elige una</option>}
              {CATEGORIAS.map((c) => (
                <option key={c} value={c}>
                  {ETIQUETAS_CATEGORIA[c]}
                </option>
              ))}
            </CampoOpciones>
            {categoria === 'alimento' ? (
              <CampoOpciones id={`${id}-etapa`} etiqueta="Etapa" value={etapa} onChange={(e) => setEtapa(e.target.value as EtapaAlimento | '')}>
                <option value="">Sin etapa</option>
                {ETAPAS_ALIMENTO.map((e) => (
                  <option key={e} value={e}>
                    {ETIQUETAS_ETAPA[e]}
                  </option>
                ))}
              </CampoOpciones>
            ) : null}
            <CampoOpciones
              id={`${id}-base`}
              etiqueta="Unidad base"
              obligatorio
              value={base}
              onChange={(e) => setBase(e.target.value as UnidadBaseInsumo)}
              errores={revisado && !base ? ['Elige la unidad base.'] : []}
              ayuda="En la que se suman sus existencias."
            >
              {base ? null : <option value="">Elige una</option>}
              {UNIDADES_BASE.map((u) => (
                <option key={u} value={u}>
                  {ETIQUETAS_BASE[u]}
                </option>
              ))}
            </CampoOpciones>
            {habituales.length > 0 ? (
              <CampoOpciones
                id={`${id}-habitual`}
                etiqueta="Unidad habitual"
                value={habitual && habituales.includes(habitual) ? habitual : ''}
                onChange={(e) => setHabitual(e.target.value as UnidadHabitual | '')}
                ayuda="La que aparece ya elegida al capturarlo."
              >
                <option value="">Ninguna</option>
                {habituales.map((u) => (
                  <option key={u} value={u}>
                    {ETIQUETAS_HABITUAL[u]}
                  </option>
                ))}
              </CampoOpciones>
            ) : null}
          </div>
          <div className="flex flex-col">
            <CampoCasilla etiqueta="Producto activo" checked={activo} onChange={(e) => setActivo(e.target.checked)} />
            {activo ? null : <p className="text-base text-tinta-2">Ya no aparecerá en la lista al capturar. Lo que ya se capturó se sigue reconociendo.</p>}
          </div>
        </fieldset>
        {porConfirmar && insumo && base ? (
          <Confirmar
            pregunta={`¿Contar ${insumo.nombre} en ${ETIQUETAS_BASE[base].toLowerCase()}?`}
            textoConfirmar="Sí, cambiar la unidad"
            ocupado={guardando}
            error={error}
            alConfirmar={() => {
              const listos = datos()
              if (listos) alGuardar(listos, true)
            }}
            alCancelar={alNoConfirmar}
            disparador={campoBase}
          >
            Ya tiene movimientos en {ETIQUETAS_BASE[insumo.unidad_base].toLowerCase()}. Sus existencias se van a calcular otra vez y lo que no se pueda convertir queda
            aparte. Después, vuelve a contarlo.
          </Confirmar>
        ) : (
          <>
            <AvisosGuardado error={error} />
            <div className="flex flex-col gap-2 sm:flex-row">
              <Boton type="submit" ocupado={guardando} textoOcupado="Guardando…">
                {insumo ? 'Guardar cambios' : 'Guardar producto'}
              </Boton>
              <Boton variante="secundario" onClick={alCancelar} disabled={guardando}>
                Cancelar
              </Boton>
            </div>
          </>
        )}
      </form>
    </Tarjeta>
  )
}
