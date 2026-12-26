import { useEffect, useEffectEvent, useState } from 'react'
import { Navigate } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import type { NombreIcono } from '../../components/Icono'
import { Seccion } from '../../components/Seccion'
import { avisoEnIdioma, esNuevo, type AvisoApp } from '../../lib/dominio/avisos'
import { diasEntreFechas } from '../../lib/dominio/fechas'
import { m, t } from '../../lib/idioma/idioma'
import { nombreCentro } from '../../lib/nombreCentro'
import { useAvisos } from '../../lib/offline/avisos'
import { useEnLinea } from '../../lib/offline/useEnLinea'
import type { Espacio } from '../../lib/supabase/roles'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { cuandoFue } from '../centros/formatoHora'
import { DatosDeLas } from '../mando/DatosDeLas'
import { haceDias } from '../mando/gruposAlertas'

const ICONOS: Record<string, NombreIcono> = {
  alerta: 'alertas',
  alerta_critica: 'alertas',
  informe_por_firmar: 'reportes',
  informe_firmado: 'reportes',
  informe_sin_firmar: 'reportes',
  datos_distintos: 'cambiar',
  nombres_por_ligar: 'inventario',
  entregas_clientes: 'abasto',
  // En el portal.
  caso: 'alertas',
  solicitud: 'lista',
  entrega: 'abasto',
  documento: 'reportes',
  seguimiento: 'inventario',
}

type EspacioAvisos = Espacio | 'portal'

/** Lo que cambia de un espacio a otro. En el portal, de usted. */
const DEL_EQUIPO = {
  dias: 14,
  abriendo: 'Abriendo tus avisos…',
  fallo: { nota: 'No pudimos leer tus avisos', detalle: 'Revisa tu conexión e inténtalo de nuevo.' },
  sinSenal: { nota: 'Necesitas señal una vez para ver tus avisos', detalle: 'Después los puedes ver sin señal.' },
}
const TEXTOS: Record<EspacioAvisos, typeof DEL_EQUIPO & { inicio: string }> = {
  centros: { ...DEL_EQUIPO, inicio: '/centros/hoy' },
  mando: { ...DEL_EQUIPO, inicio: '/mando/red' },
  portal: {
    inicio: '/portal',
    dias: 30,
    abriendo: m('Abriendo sus avisos…'),
    fallo: { nota: m('No pudimos leer sus avisos'), detalle: m('Revise su conexión e intente de nuevo.') },
    sinSenal: { nota: m('Necesita señal para ver sus avisos'), detalle: m('Aparecen solos cuando vuelva.') },
  },
}

/** Avisos (RF-AVI-01), en Centros, en Mando y en el portal: lo nuevo, lo anterior y a dónde ir. Al verla se marcan como vistos. */
export function PaginaAvisos({ espacio }: { espacio: EspacioAvisos }) {
  const { de, bandeja, cargando, disponible, error, actualizar, actualizando } = useAvisos()
  const enLinea = useEnLinea()
  const { inicio, abriendo, fallo, sinSenal } = TEXTOS[espacio]
  if (!disponible) return <Navigate to={inicio} replace />
  if (cargando) return <Cargando texto={t(abriendo)} />
  if (bandeja) return <Lista key={de} espacio={espacio} />
  return enLinea && error ? (
    <EstadoVacio
      nota={t(fallo.nota)}
      detalle={t(fallo.detalle)}
      accion={
        <Boton tamano={espacio === 'mando' ? 'normal' : 'captura'} onClick={actualizar} ocupado={actualizando} textoOcupado={t('Leyendo…')}>
          {t('Reintentar')}
        </Boton>
      }
    />
  ) : (
    <EstadoVacio nota={t(sinSenal.nota)} detalle={t(sinSenal.detalle)} />
  )
}

function Lista({ espacio }: { espacio: EspacioAvisos }) {
  const { dias } = TEXTOS[espacio]
  const { bandeja, visto, nuevos, descargadoEn, actualizando, error, actualizar, marcarVistos } = useAvisos()
  const enLinea = useEnLinea()
  // Lo que era nuevo al abrir se queda en «Nuevos» mientras la página siga abierta, aunque ya cuente como visto.
  const [vistoAlAbrir] = useState(visto)
  const alAbrir = useEffectEvent(() => {
    if (enLinea && !actualizando) actualizar()
  })
  useEffect(() => alAbrir(), [])
  const hayNuevos = nuevos.length > 0
  const calculado = bandeja?.calculado_en
  const marcar = useEffectEvent(marcarVistos)
  useEffect(() => {
    if (hayNuevos) marcar()
  }, [hayNuevos, calculado])
  if (!bandeja || !descargadoEn) return null

  const lista = bandeja.avisos.filter((a) => esNuevo(a, vistoAlAbrir))
  const anteriores = bandeja.avisos.filter((a) => !esNuevo(a, vistoAlAbrir))
  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <div className="flex flex-col gap-3 empty:hidden">
        {espacio === 'mando' ? (
          <DatosDeLas leido={descargadoEn} actualizando={actualizando} fallo={error} alActualizar={actualizar} />
        ) : !enLinea && espacio === 'portal' ? null /* Lo dice la franja de arriba. */ : !enLinea ? (
          <Aviso tipo="info" icono="sinSenal" titulo={`Esta lista es de ${cuandoFue(descargadoEn)}`} tamano="captura">
            Al volver la señal se actualiza sola.
          </Aviso>
        ) : error ? (
          <Aviso
            tipo="error"
            titulo={t('No se pudo actualizar')}
            tamano="captura"
            accion={
              <Boton variante="enlace" onClick={actualizar}>
                {t('Reintentar')}
              </Boton>
            }
          >
            {t('Esta lista es de {cuando}.', { cuando: cuandoFue(descargadoEn) })}
          </Aviso>
        ) : null}
        {bandeja.faltaron.length > 0 ? (
          <Aviso tipo="atencion" titulo={t('Puede faltar algún aviso')}>
            {t('Una parte de la lista no se pudo leer. Lo demás está completo.')}
          </Aviso>
        ) : null}
      </div>
      {bandeja.avisos.length === 0 ? (
        <EstadoVacio vacia nota={t('No hay avisos')} detalle={t('Aquí aparece lo que pasó en los últimos {dias} días.', { dias })} />
      ) : (
        <>
          <Seccion titulo={t('Nuevos')}>
            {lista.length > 0 ? <Renglones avisos={lista} espacio={espacio} /> : <p className="text-lg text-tinta-2">{t('No hay avisos nuevos.')}</p>}
          </Seccion>
          {anteriores.length > 0 ? (
            <Seccion titulo={t('Anteriores')} detalle={t('De los últimos {dias} días', { dias })}>
              <Renglones avisos={anteriores} espacio={espacio} />
            </Seccion>
          ) : null}
        </>
      )}
    </div>
  )
}

/** «Hoy», «Ayer», «Hace 3 días». */
function cuandoPaso(fecha: string, hoy: string): string {
  const dias = diasEntreFechas(fecha, hoy)
  return dias <= 0 ? t('Hoy') : dias === 1 ? t('Ayer') : t('Hace {n} días', { n: dias })
}

function Renglones({ avisos, espacio }: { avisos: AvisoApp[]; espacio: EspacioAvisos }) {
  const hoy = fechaHoyMexico()
  return (
    <ListaFilas>
      {avisos.map(avisoEnIdioma).map((a) => {
        const fecha = fechaHoyMexico(new Date(a.fecha))
        // En Centros todo es del mismo centro; en el portal, de la misma organización.
        const donde = espacio === 'mando' && a.centro ? `${nombreCentro(a.centro)}, ${haceDias(fecha, hoy)}` : cuandoPaso(fecha, hoy)
        return (
          <FilaLista
            key={a.id}
            a={a.ruta}
            icono={ICONOS[a.tipo] ?? 'lista'}
            titulo={a.titulo}
            detalle={a.detalle.replace(/ %/g, '\u00a0%')}
            masDetalle={donde}
            tono={a.critico ? 'error' : 'normal'}
          />
        )
      })}
    </ListaFilas>
  )
}
