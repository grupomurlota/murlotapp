import { useCallback, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { BotonPdf } from '../../components/BotonPdf'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { FilaLista } from '../../components/FilaLista'
import { Seccion } from '../../components/Seccion'
import { Selector } from '../../components/Selector'
import { fechaConAnio } from '../../lib/dominio/fechas'
import { m, t } from '../../lib/idioma/idioma'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico } from '../../lib/supabase/tipos'
import { ListaCorta } from '../centros/operacion/ListaCorta'
import { EncabezadoImpreso, Imprimir } from '../informe/Papel'
import { useTituloAlImprimir } from '../informe/useTituloAlImprimir'
import { AvancePrograma } from './AvancePrograma'
import { usePortal } from './contextoPortal'
import { ErrorPedido } from './ErrorPedido'
import { bajarPdf } from './guardados'
import { BUCKET_PROGRAMAS, TIPOS_DOCUMENTO_PROGRAMA, vigencia, type ProgramaPortal } from './programasPortal'
import { pedirPortal, usePedidoPortal } from './usePedidoPortal'

/** Inicio de gobiernos y fundaciones: cómo va cada programa, en conteos (RF-POR-11). Sin botón amarillo. */
export function MiPrograma() {
  const { organizacion } = usePortal()
  const pedir = useCallback((c: SupabaseClient) => pedirPortal<ProgramaPortal[] | null>(c, 'portal_mi_programa', { p_org: organizacion.id }), [organizacion.id])
  const pedido = usePedidoPortal(pedir)
  const [elegido, setElegido] = useState<string | null>(null)
  const { datos, cargando, error } = pedido
  const programas = datos ?? []
  const programa = programas.find((p) => p.id === elegido) ?? programas.find((p) => p.estado === 'activo') ?? programas[0]

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[1.75rem] print:hidden">{t('Mi programa')}</h1>
      <ErrorPedido que={t('los datos de su programa')} pedido={pedido} />
      {cargando && !datos ? <Cargando /> : null}
      {!cargando && !error && !programa ? <EstadoVacio vacia nota={t('Aún no hay programas')} detalle={t('Cuando registremos el suyo, lo verá aquí.')} /> : null}
      {programa && programas.length > 1 ? (
        <div className="print:hidden">
          <Selector etiqueta={t('Elija un programa')} etiquetaVisible opciones={programas.map((p) => ({ valor: p.id, etiqueta: p.nombre }))} valor={programa.id} onCambio={setElegido} />
        </div>
      ) : null}
      {programa ? <Programa key={programa.id} programa={programa} /> : null}
    </div>
  )
}

function Programa({ programa: p }: { programa: ProgramaPortal }) {
  const { cliente } = useSesion()
  const titulo = t('Avance de {nombre}', { nombre: p.nombre })
  useTituloAlImprimir(titulo)
  return (
    <>
      <EncabezadoImpreso titulo={titulo} />
      <div>
        <h2 className="text-2xl wrap-anywhere print:hidden">{p.nombre}</h2>
        <p className="text-lg leading-snug wrap-anywhere text-tinta-2">{vigencia(p)}</p>
        {p.estado === 'cerrado' ? <p className="text-lg leading-snug font-bold">{t('Este programa ya terminó.')}</p> : null}
      </div>
      <Imprimir usted />
      <AvancePrograma programa={p} />
      <Seccion titulo={t('Capacitaciones')}>
        {p.capacitaciones.length === 0 ? (
          <p className="text-lg leading-snug">{t('Todavía no hay capacitaciones registradas.')}</p>
        ) : (
          <ListaCorta
            enPapel
            nombre={t('capacitaciones')}
            filas={p.capacitaciones.map((c, i) => (
              <FilaLista
                key={i}
                titulo={c.tema}
                detalle={[fechaConAnio(c.fecha), c.municipio].filter(Boolean).join(', ')}
                masDetalle={c.asistentes === 1 ? t('1 asistente') : t('{n} asistentes', { n: c.asistentes })}
              />
            ))}
          />
        )}
      </Seccion>
      <Seccion titulo={t('Documentos')} className="print:hidden">
        {p.documentos.length === 0 ? (
          <p className="text-lg leading-snug">{t('Todavía no hay documentos publicados.')}</p>
        ) : (
          <ListaCorta
            nombre={t('documentos')}
            filas={p.documentos.map((d) => (
              <FilaLista
                key={d.id}
                titulo={d.titulo}
                nivel={3}
                detalle={t('{tipo}, versión {version} del {fecha}', {
                  tipo: t(TIPOS_DOCUMENTO_PROGRAMA[d.tipo] ?? m('Documento')),
                  version: d.version,
                  fecha: fechaConAnio(fechaHoyMexico(new Date(d.publicado_en))),
                })}
              >
                <BotonPdf key={d.archivo} titulo={d.titulo} usted tamano="captura" obtener={() => bajarPdf(cliente!, d.archivo, BUCKET_PROGRAMAS)} />
              </FilaLista>
            ))}
          />
        )}
      </Seccion>
    </>
  )
}
