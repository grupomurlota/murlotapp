import { useId, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Aviso } from '../../../components/Aviso'
import { Boton, EnlaceBoton } from '../../../components/Boton'
import { CampoEleccion } from '../../../components/CampoEleccion'
import { CampoNumero } from '../../../components/CampoNumero'
import { CampoTexto } from '../../../components/CampoTexto'
import { EstadoVacio } from '../../../components/EstadoVacio'
import { ETIQUETAS_ETAPA } from '../../../lib/dominio/parvadas'
import { sincronizarCatalogo } from '../../../lib/offline/cache'
import { useEnLinea } from '../../../lib/offline/useEnLinea'
import { aNumero } from '../../../lib/routines/calcular'
import { tieneAlgunRol } from '../../../lib/supabase/roles'
import { useSesion } from '../../../lib/supabase/sesionContexto'
import { fechaHoyMexico, type CentroResumen, type Parvada } from '../../../lib/supabase/tipos'
import { usePantalla } from '../../../lib/usePantalla'
import { useSinGuardar } from '../../../lib/useSinGuardar'
import { ROLES_PARVADA } from '../permisosCentros'
import { useCatalogoActivo } from '../useCatalogoActivo'
import { numero } from './formato'
import { validarParvada, type ValoresParvada } from './validarParvada'
import type { CatalogoCentro } from '../../../lib/offline/cache'

const TIPOS_CON_AVES: string[] = ['reproductora', 'crecedora', 'ponedora', 'capacitacion']

/**
 * Alta y edición de parvadas (RF-CEN-08), para responsable del centro y MVZ.
 * SUPUESTO: requiere señal (no es una rutina de campo y el código debe ser único en el centro);
 * se avisa en pantalla. Al guardar se vuelve a descargar el catálogo para verla sin señal.
 */
export function PaginaFormularioParvada() {
  const { id } = useParams()
  const { catalogo, centro, aviso } = useCatalogoActivo()
  const { roles } = useSesion()
  if (aviso || !catalogo || !centro) return <>{aviso}</>
  if (!tieneAlgunRol(roles, ROLES_PARVADA)) {
    return <EstadoVacio nota="Aquí no puedes dar de alta parvadas" detalle="Las dan de alta y las editan el responsable del centro y el MVZ." />
  }
  const existente = id ? (catalogo.parvadas.find((p) => p.id === id) ?? null) : null
  if (id && !existente) return <EstadoVacio nota="No encontramos esta parvada en tu centro" />
  // El formulario se monta cuando ya está el catálogo: así arranca con los datos de la parvada.
  return <FormularioParvada key={existente?.id ?? 'nueva'} catalogo={catalogo} centro={centro} existente={existente} />
}

interface PropsFormulario {
  catalogo: CatalogoCentro
  centro: CentroResumen
  existente: Parvada | null
}

function FormularioParvada({ catalogo, centro, existente }: PropsFormulario) {
  const { cliente } = useSesion()
  const enLinea = useEnLinea()
  const navegar = useNavigate()
  const base = useId()
  // Al editar, la barra dice cuál es.
  usePantalla({ titulo: existente ? `Editar ${existente.codigo}` : undefined })
  const [valores, setValores] = useState<ValoresParvada>(() => ({
    codigo: existente?.codigo ?? '',
    linea_id: existente?.linea_id ?? '',
    area_id: existente?.area_id ?? '',
    fecha_nacimiento: existente?.fecha_nacimiento ?? '',
    hembras: existente ? String(existente.hembras_iniciales) : '',
    machos: existente ? String(existente.machos_iniciales) : '',
    etapa: existente?.etapa ?? 'iniciacion',
    destino: existente?.destino ?? 'propia',
    lote_origen: existente?.lote_origen ?? '',
  }))
  const [intentado, setIntentado] = useState(false)
  const [tocado, setTocado] = useState(false)
  useSinGuardar(tocado)
  const [guardando, setGuardando] = useState(false)
  const [errorServidor, setErrorServidor] = useState<string | null>(null)

  const hoy = fechaHoyMexico()
  const ocupados = catalogo.parvadas.filter((p) => p.id !== existente?.id).map((p) => p.codigo.trim().toUpperCase())
  // Las de una parvada separada las pone la base con las aves del movimiento.
  const separada = Boolean(existente?.origen_parvada_id)
  const errores = validarParvada(valores, hoy, ocupados, { conAves: !separada })
  const ver = (campo: string) => (intentado && errores[campo] ? [errores[campo]] : [])
  const poner = (campo: keyof ValoresParvada) => (valor: string | string[]) => {
    setTocado(true)
    setValores((v) => ({ ...v, [campo]: Array.isArray(valor) ? (valor[0] ?? '') : valor }))
  }
  // Solo áreas donde viven aves (no incubadoras, bodegas ni planta), si el centro tiene esos módulos.
  const modulosAves = new Set(catalogo.modulos.filter((m) => TIPOS_CON_AVES.includes(m.tipo)).map((m) => m.id))
  const activas = catalogo.areas.filter((a) => a.activa !== false)
  const conAves = activas.filter((a) => a.modulo_id && modulosAves.has(a.modulo_id))
  const areas = conAves.length > 0 ? conAves : activas

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    setIntentado(true)
    setErrorServidor(null)
    if (Object.keys(errores).length > 0) {
      // El foco va al primer error en el orden de la pantalla.
      const primero = ['codigo', 'area', 'fecha_nacimiento', 'hembras', 'machos', 'etapa'].find((c) => errores[c])
      document.getElementById(`${base}-${primero}`)?.focus()
      return
    }
    if (!cliente || !enLinea) {
      setErrorServidor('Necesitas señal para guardar la parvada.')
      return
    }
    setGuardando(true)
    const fila: Partial<Parvada> = {
      codigo: valores.codigo.trim().toUpperCase(),
      linea_id: valores.linea_id || null,
      area_id: valores.area_id || null,
      fecha_nacimiento: valores.fecha_nacimiento,
      ...(separada ? {} : { hembras_iniciales: aNumero(valores.hembras) ?? 0, machos_iniciales: aNumero(valores.machos) ?? 0 }),
      etapa: valores.etapa as Parvada['etapa'],
      destino: valores.destino,
      lote_origen: valores.lote_origen.trim() || null,
    }
    const { data, error } = existente
      ? await cliente.from('parvadas').update(fila).eq('id', existente.id).select('id')
      : await cliente.from('parvadas').insert({ ...fila, centro_id: centro.id }).select('id')
    if (error || !data || (data as unknown[]).length === 0) {
      setGuardando(false)
      setErrorServidor(
        error?.code === '23505'
          ? 'Ya hay una parvada con ese código en este centro.'
          : error?.code === '42501' || (data && (data as unknown[]).length === 0)
            ? 'No tienes permiso para guardar parvadas en este centro.'
            : 'No se pudo guardar. Revisa tu señal e inténtalo de nuevo.',
      )
      return
    }
    const nuevaId = (data as { id: string }[])[0]?.id ?? existente?.id
    await sincronizarCatalogo(centro.id, cliente).catch(() => undefined)
    navegar(`/centros/parvadas/${nuevaId}`, { replace: true })
  }

  return (
    <form noValidate onSubmit={(e) => void guardar(e)} className="flex flex-col gap-6">
      {!enLinea ? (
        <Aviso tipo="atencion" icono="sinSenal" anunciar tamano="captura" titulo={`Necesitas señal para ${existente ? 'guardar los cambios' : 'dar de alta una parvada'}.`}>
          Puedes ir llenando los datos. No cierres esta pantalla hasta guardarlos.
        </Aviso>
      ) : null}

      <CampoTexto id={`${base}-codigo`} etiqueta="Código" obligatorio autoCapitalize="characters" autoComplete="off" ayuda="Por ejemplo CRE-2027-03" valor={valores.codigo} onCambio={poner('codigo')} errores={ver('codigo')} />
      <CampoEleccion
        id={`${base}-linea`}
        etiqueta="Línea genética"
        modo="una"
        obligatorio={false}
        enLinea
        opciones={[...catalogo.lineas].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-MX')).map((l) => ({ valor: l.id, etiqueta: l.nombre }))}
        valor={valores.linea_id}
        onCambio={poner('linea_id')}
      />
      <CampoEleccion
        id={`${base}-area`}
        etiqueta="Área"
        modo="una"
        obligatorio
        opciones={areas.map((a) => ({ valor: a.id, etiqueta: a.nombre }))}
        valor={valores.area_id}
        onCambio={poner('area_id')}
        errores={ver('area')}
      />
      <CampoTexto
        id={`${base}-fecha_nacimiento`}
        etiqueta="Fecha de nacimiento"
        tipo="fecha"
        obligatorio
        valor={valores.fecha_nacimiento}
        onCambio={poner('fecha_nacimiento')}
        errores={ver('fecha_nacimiento')}
        max={hoy}
      />
      {separada && existente ? (
        <div className="flex flex-col gap-1 text-lg leading-snug">
          <p className="font-bold">Aves al inicio</p>
          <p>{`${numero(existente.hembras_iniciales)} hembras y ${numero(existente.machos_iniciales)} machos`}</p>
          <p className="text-base text-tinta-2">Vienen del movimiento que separó esta parvada. Aquí no se cambian.</p>
        </div>
      ) : (
        <>
          <CampoNumero id={`${base}-hembras`} etiqueta="Hembras iniciales" unidad="aves" min={0} valor={valores.hembras} onCambio={poner('hembras')} obligatorio errores={ver('hembras')} />
          <CampoNumero id={`${base}-machos`} etiqueta="Machos iniciales" unidad="aves" min={0} valor={valores.machos} onCambio={poner('machos')} obligatorio={false} errores={ver('machos')} />
        </>
      )}
      <CampoEleccion
        id={`${base}-etapa`}
        etiqueta="Etapa"
        modo="una"
        obligatorio
        opciones={Object.entries(ETIQUETAS_ETAPA).map(([valor, etiqueta]) => ({ valor, etiqueta }))}
        valor={valores.etapa}
        onCambio={poner('etapa')}
        errores={ver('etapa')}
      />
      <CampoEleccion
        id={`${base}-destino`}
        etiqueta="Destino"
        modo="una"
        obligatorio
        enLinea
        opciones={[
          { valor: 'propia', etiqueta: 'Propia' },
          { valor: 'cliente', etiqueta: 'Cliente' },
        ]}
        valor={valores.destino}
        onCambio={poner('destino')}
      />
      <CampoTexto id={`${base}-lote`} etiqueta="Lote de origen" valor={valores.lote_origen} onCambio={poner('lote_origen')} />

      {errorServidor ? <Aviso tipo="error" tamano="captura" titulo={errorServidor} /> : null}
      <div className="flex flex-col gap-3">
        <Boton type="submit" tamano="captura" ancho disabled={!enLinea} ocupado={guardando} textoOcupado="Guardando…">
          {existente ? 'Guardar cambios' : 'Dar de alta'}
        </Boton>
        {/* `replace`: la flecha de la pantalla a la que llega no regresa a este formulario. */}
        <EnlaceBoton to={existente ? `/centros/parvadas/${existente.id}` : '/centros/parvadas'} replace variante="secundario" tamano="captura" ancho>
          Cancelar
        </EnlaceBoton>
      </div>
    </form>
  )
}
