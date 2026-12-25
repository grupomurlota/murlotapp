// @vitest-environment node
/**
 * Tableros de la red (RF-MAN-03) con el historial inventado: la cifra del tablero es la misma del
 * informe de ese centro, y un centro que todavía no usa la app no sale con ceros.
 */
import { abrirBaseDemo, type BaseDemo } from '../src/lib/demo/baseLocal'
import { PERSONAS_DEMO } from '../src/lib/demo/personas'
import type { IndicadoresRed, SemanaCentro } from '../src/lib/mando/tablero'

const HOY = '2026-12-18'
/** Última semana completa (sábado 5 a viernes 11) y la que va en curso. */
const COMPLETA = '2026-12-12'
const EN_CURSO = '2026-12-19'

type Json = any

let base: BaseDemo
let red: IndicadoresRed

async function indicadores(corte: string, semanas: number): Promise<IndicadoresRed> {
  const direccion = PERSONAS_DEMO.find((p) => p.roles.some((r) => r.rol === 'direccion'))!
  return base.transaccion({ rol: 'authenticated', claims: { sub: direccion.id, role: 'authenticated' } }, async (tx) =>
    (await tx.query<{ i: IndicadoresRed }>('select public.indicadores_red($1::date, $2) as i', [corte, semanas])).rows[0]!.i)
}

const contenido = async (centro: string, corte: string): Promise<Json> =>
  (await base.db.query<{ c: Json }>('select public.contenido_informe($1, $2::date) as c', [centro, corte])).rows[0]!.c

/** Suma sin convertir en cero lo que nadie capturó. */
const suma = (valores: (number | null)[]) => {
  const hay = valores.filter((v): v is number => v !== null)
  return hay.length ? hay.reduce((s, v) => s + v, 0) : null
}

beforeAll(async () => {
  base = await abrirBaseDemo({ enMemoria: true, hoy: HOY })
  await base.db.exec(`create or replace function public.hoy_mx() returns date language sql stable set search_path = '' as $$ select date '${HOY}' $$`)
  red = await indicadores(EN_CURSO, 13)
}, 120_000)

afterAll(async () => {
  await base?.cerrar()
})

describe('la cifra del tablero es la del informe', () => {
  it('en cada centro de la demostración y en cada semana', async () => {
    let comparadas = 0
    for (const centro of red.centros) {
      if (!centro.arrancado) continue
      for (const s of centro.semanas) {
        const { semana, al_dia } = await contenido(centro.id, s.corte)
        const parvadas: Json[] = semana.areas.flatMap((a: Json) => a.parvadas)
        const de = (llave: string) => suma(parvadas.map((p) => p[llave]))
        const donde = `${centro.codigo} ${s.corte}`
        expect(s.produccion, donde).toMatchObject({
          hembras: de('hembras'), machos: de('machos'), mortalidad: de('mortalidad'), huevo_reproductoras: de('huevo'),
          huevo_ponedoras: suma(semana.areas.map((a: Json) => a.huevo_area)), dias_bitacora: de('dias_bitacora'),
        })
        // El informe da la postura por parvada, ya redondeada: aquí se pondera con sus gallinas.
        const conPostura = parvadas.filter((p) => p.postura > 0)
        if (conPostura.length > 0) {
          const gallinas = conPostura.reduce((t, p) => t + p.huevo / p.postura, 0)
          expect(s.produccion!.postura_num! / s.produccion!.postura_den!, donde).toBeCloseTo(de('huevo')! / gallinas / 100, 2)
        } else expect(s.produccion!.postura_den, donde).toBeNull()
        const { acopio, entregas, vehiculos } = semana.logistica
        expect(s.logistica.acopio && { recepciones: s.logistica.acopio.recepciones, piezas: s.logistica.acopio.piezas, merma: s.logistica.acopio.merma_num }, donde)
          .toEqual(acopio && { recepciones: acopio.recepciones, piezas: acopio.piezas, merma: acopio.merma_piezas })
        expect(s.logistica.entregas, donde).toEqual(entregas && { hechas: entregas.hechas, con_incidencia: entregas.con_incidencia })
        expect(s.logistica.vehiculos, donde).toEqual(vehiculos)
        const nacidos = semana.incubacion.filter((l: Json) => l.estado === 'eclosionado' && (l.fecha_eclosion ?? l.fecha_nacedora ?? l.fecha_ingreso) >= semanaDe(s).desde)
        expect(s.incubacion && { lotes: s.incubacion.lotes, nacidos: s.incubacion.nacidos }, donde)
          .toEqual(s.incubacion && { lotes: nacidos.length, nacidos: suma(nacidos.map((l: Json) => l.nacidos_vivos)) })
        expect(centro.al_dia.dias_alimento, donde).toEqual(al_dia.dias_alimento)
        comparadas += 1
      }
    }
    // Doce semanas y pico en Veranda y CDMX, casi nueve en Veracruz y Tetela y casi cuatro en Colmena.
    expect(comparadas).toBeGreaterThanOrEqual(40)
    expect(red.centros.filter((c) => c.arrancado).map((c) => c.codigo).sort()).toEqual(['CDMX', 'COL', 'TET', 'VCZ', 'VER'])
  }, 60_000)

  it('la mortalidad acumulada de hoy es la de Parvadas cuando ninguna se separó', async () => {
    const cdmx = red.centros.find((c) => c.codigo === 'CDMX')!
    const [fila] = (await base.db.query<{ muertas: number; alojadas: number }>(
      `select sum(a.mortalidad_hembras_acumulada + a.mortalidad_machos_acumulada)::integer as muertas, sum(a.aves_alojadas)::integer as alojadas
         from public.v_aves_parvada a join public.parvadas p on p.id = a.parvada_id
        where p.centro_id = $1 and p.activa and p.etapa not in ('postura', 'reproductora')`, [cdmx.id])).rows
    expect(cdmx.semanas.at(-1)!.crecimiento).toMatchObject({ mortalidad_acumulada_num: fila!.muertas, mortalidad_acumulada_den: fila!.alojadas })
  })
})

const semanaDe = (s: SemanaCentro) => red.semanas.find((x) => x.corte === s.corte)!

describe('la semana y quién ya empezó', () => {
  it('la semana en curso va marcada con sus días; la anterior está completa', () => {
    expect(red.semanas.at(-1)).toEqual({ corte: EN_CURSO, desde: '2026-12-12', hasta: '2026-12-18', semana_iso: 51, en_curso: true, dias: 7 })
    expect(red.semanas.at(-2)).toMatchObject({ corte: COMPLETA, en_curso: false, dias: 7 })
    expect(red.semanas.map((s) => s.corte)).toEqual([...red.semanas.map((s) => s.corte)].sort())
  })

  it('las semanas de antes de empezar no salen', () => {
    for (const c of red.centros.filter((x) => x.arrancado)) expect(c.semanas[0]!.corte > c.arranque!).toBe(true)
  })

  it('26 semanas no tardan', async () => {
    const antes = performance.now()
    await indicadores(EN_CURSO, 26)
    const ms = performance.now() - antes
    expect(ms).toBeLessThan(5_000)
  })

  // Al final: deja a Colmena sin rutinas.
  it('un centro que todavía no usa la app se nombra, sin semanas ni ceros', async () => {
    await base.db.exec(`begin; set local session_replication_role = replica;
      delete from public.tareas_rutina where centro_id = (select id from public.centros where codigo = 'COL');
      update public.centros set fecha_arranque = null where codigo = 'COL'; commit;`)
    const sinColmena = await indicadores(EN_CURSO, 6)
    expect(sinColmena.centros).toHaveLength(5)
    expect(sinColmena.centros.find((c) => c.codigo === 'COL')).toMatchObject({ arrancado: false, arranque: null, semanas: [], al_dia: { dias_alimento: null, cumplen_12_semanas: null } })
  })
})
