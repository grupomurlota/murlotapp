/**
 * Informes semanales INVENTADOS del modo demostración (RF-CEN-15): cuándo firma cada centro y la copia
 * de lo firmado.
 *
 * Los disparadores van apagados al sembrar, así que la copia se guarda aquí con la misma función que
 * usa la base al firmar (`contenido_informe`). En la última semana completa: Veranda firmó y después
 * llegó una entrada de alimento (se ve un solo cambio), CDMX no ha firmado, Colmena firmó tarde y los
 * demás, a tiempo. Las semanas de antes también van firmadas, para que la tendencia diga algo.
 */
import { corteDelInforme } from '../dominio/informe'
import { crearAzar, semillaDeTexto } from './azar'
import type { CentroDemo, ContextoDemo } from './datos'
import { insertarFotos } from './datosCapturas'
import { idOperacion, insertarCapturas, leerPlantillas } from './datosOperacion'

/**
 * Cuántos de los últimos informes llevan copia: calcular cada una cuesta más que sembrar todo lo demás.
 * Las firmas de antes van sin ella, como las que se hicieron antes de que existiera.
 */
const INFORMES_CON_COPIA = 2

const DIA_MS = 86_400_000
const sumar = (fecha: string, dias: number) => new Date(Date.parse(`${fecha}T00:00:00Z`) + dias * DIA_MS).toISOString().slice(0, 10)
const semanasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / (7 * DIA_MS))

/** Momento en que el centro firmó el informe de ese corte (un sábado), o nulo si no lo ha firmado. */
export function firmaDeLaSemana(ctx: Pick<ContextoDemo, 'hoy'>, centro: Pick<CentroDemo, 'codigo' | 'inicio'>, corte: string): string | null {
  // El centro todavía no tenía nada que informar.
  if (sumar(corte, -1) < centro.inicio) return null
  const haceSemanas = semanasEntre(corte, corteDelInforme(ctx.hoy))
  const deSuArranque = semanasEntre(corteDelInforme(centro.inicio), corte)
  if (centro.codigo === 'CDMX' && haceSemanas === 0) return null
  if (centro.codigo === 'TET' && deSuArranque === 1) return null
  const tarde =
    (centro.codigo === 'COL' && haceSemanas === 0) || (centro.codigo === 'CDMX' && haceSemanas === 5) || (centro.codigo === 'TET' && deSuArranque === 2)
  const dia = tarde ? sumar(corte, 1) : corte
  if (dia > ctx.hoy) return null
  const minuto = crearAzar(semillaDeTexto(`demo:firma:${centro.codigo}:${corte}`)).entero(10, 55)
  return `${dia}T${tarde ? '10' : '08'}:${minuto}:00-06:00`
}

/** Guarda la copia de las firmas recientes que no la tienen y, en Veranda, lo que llegó después de firmar. */
export async function generarCopiasDeInformes(ctx: ContextoDemo): Promise<void> {
  const ultimo = corteDelInforme(ctx.hoy)
  const primero = sumar(ultimo, -7 * (INFORMES_CON_COPIA - 1))
  // Sin esto la base no sabe cuántas filas tiene y los tableros tardan varias veces más.
  await ctx.db.exec('analyze public.capturas, public.tareas_rutina, public.parvadas, public.areas, public.plantillas_rutina')
  const firmas = (
    await ctx.db.query(
      `select c.id::text as id, to_char(c.fecha, 'YYYY-MM-DD') as corte
         from public.capturas c join public.plantillas_rutina p on p.id = c.plantilla_id
        where p.codigo = 'R-21' and c.datos -> 'firma' = 'true'::jsonb and c.centro_id = any ($1::uuid[])
          and c.fecha between $2::date and $3::date
          and not exists (select 1 from public.reportes_semanales r where r.centro_id = c.centro_id and r.corte = c.fecha)
        order by c.fecha, c.id`,
      [ctx.centros.map((c) => c.id), ctx.desde && ctx.desde > primero ? ctx.desde : primero, ultimo],
    )
  ).rows as { id: string; corte: string }[]
  for (const { id, corte } of firmas) {
    // La copia lleva la hora de la firma, no la de la carga. De la semana de antes ya no se sabe cuánto
    // había en la bodega ese día: va vacío, no con lo de hoy.
    await ctx.db.query(
      `insert into public.reportes_semanales (id, centro_id, corte, captura_id, contenido, llegaron_despues, firmado_por, firmado_en, calculado_en,
                                              creado_en, creado_por, actualizado_en, actualizado_por)
       select $1::uuid, c.centro_id, c.fecha, c.id,
              k.contenido || jsonb_build_object('calculado_en', c.recibido_en)
                || case when $3 then '{}'::jsonb else jsonb_build_object('al_dia', k.contenido -> 'al_dia' || '{"existencias": [], "dias_alimento": null}') end,
              0, c.creado_por, c.capturado_en, c.recibido_en, c.recibido_en, c.creado_por, c.recibido_en, c.creado_por
         from public.capturas c cross join lateral (select public.contenido_informe(c.centro_id, c.fecha) as contenido offset 0) k
        where c.id = $2::uuid
       on conflict do nothing`,
      [idOperacion(`informe|${id}`), id, corte === ultimo],
    )
  }
  await agregarCambioDeVeranda(ctx, ultimo)
}

/**
 * Una entrada de alimento del jueves que se anotó cuando el informe ya estaba firmado: en la vista del
 * informe sale como un solo cambio.
 */
async function agregarCambioDeVeranda(ctx: ContextoDemo, corte: string): Promise<void> {
  const ver = ctx.centros.find((c) => c.codigo === 'VER')
  if (!ver) return
  const [firma] = (
    await ctx.db.query(`select r.firmado_por::text as quien from public.reportes_semanales r where r.centro_id = $1::uuid and r.corte = $2::date and r.contenido is not null`, [
      ver.id,
      corte,
    ])
  ).rows as { quien: string | null }[]
  if (!firma) return
  const capturadoEn = `${corte}T09:30:00-06:00`
  const clave = `r08|despues|${ver.id}|${corte}`
  const ruta = `${ver.id}/${corte.slice(0, 7)}/${idOperacion(`foto|${clave}`)}.jpg`
  await insertarCapturas({ ...ctx, desde: null }, await leerPlantillas(ctx), [
    {
      id: idOperacion(clave),
      centroId: ver.id,
      codigo: 'R-08',
      fecha: sumar(corte, -2),
      parvadaId: null,
      datos: { producto: 'Alimento crecimiento', tipo_movimiento: 'entrada', cantidad: 8, unidad: 'bulto_25', cantidad_kg: 200, origen_destino: 'Proveedor de alimento (inventado)', comprobante: ruta },
      capturadoEn,
      creadoPor: firma.quien,
      fotos: [ruta],
    },
  ])
  await insertarFotos(ctx, [{ ruta, dueno: firma.quien, ms: Date.parse(capturadoEn) }])
}
