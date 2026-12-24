// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PLANTILLAS_FASE_1 } from './plantillasFase1'
import {
  fechaHoyMexico,
  generarTareasDelDia,
  idTarea,
  NAMESPACE_DNS,
  NAMESPACE_TAREAS,
  parvadaEspera,
  sha1,
  uuidV5,
  type AreaParaTareas,
  type ModuloParaTareas,
  type ParvadaParaTareas,
  type PlanSemanalParaTareas,
} from './tareas'

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
const utf8 = (s: string) => new TextEncoder().encode(s)

describe('sha1', () => {
  it('coincide con los vectores de FIPS 180', () => {
    expect(hex(sha1(utf8('')))).toBe('da39a3ee5e6b4b0d3255bfef95601890afd80709')
    expect(hex(sha1(utf8('abc')))).toBe('a9993e364706816aba3e25717850c26c9cd0d89d')
    expect(hex(sha1(utf8('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')))).toBe(
      '84983e441c3bd26ebaae4aa1f95129e5e54670f1',
    )
  })

  it('funciona con mensajes de varios bloques (un millón de «a»)', () => {
    expect(hex(sha1(new Uint8Array(1_000_000).fill(0x61)))).toBe('34aa973cd4c4daa4f61eeb2bdbad27316534016f')
  })
})

describe('uuidV5', () => {
  it('coincide con el ejemplo del RFC 9562 (A.4) y con uuid.uuid5 de Python', () => {
    expect(uuidV5('www.example.com', NAMESPACE_DNS)).toBe('2ed6657d-e927-568b-95e1-2665a8aea6a2')
    expect(uuidV5('python.org', NAMESPACE_DNS)).toBe('886313e1-3b8a-5372-9b90-0c9aee199e5d')
    expect(uuidV5('https://www.example.com/', '6ba7b811-9dad-11d1-80b4-00c04fd430c8')).toBe(
      '3d3ed9d2-aa3d-5fa6-90e8-ed662e90f559',
    )
  })

  it('codifica el nombre en UTF-8 (acentos y eñes)', () => {
    expect(uuidV5('ñandú.ejemplo.test', NAMESPACE_DNS)).toBe('a88af83b-e498-5732-8fea-fe8f69a5ef00')
  })

  it('marca versión 5 y variante RFC', () => {
    const id = uuidV5('cualquier cosa', NAMESPACE_DNS)
    expect(id[14]).toBe('5')
    expect(['8', '9', 'a', 'b']).toContain(id[19])
  })

  it('rechaza un espacio de nombres que no es UUID', () => {
    expect(() => uuidV5('x', 'no-es-uuid')).toThrow(/UUID/)
  })

  it('NAMESPACE_TAREAS se deriva de un nombre documentado y nunca cambia', () => {
    expect(uuidV5('tareas-rutina.murlotapp.grupomurlota.com', NAMESPACE_DNS)).toBe(NAMESPACE_TAREAS)
    expect(NAMESPACE_TAREAS).toBe('0d2a680f-956d-5c6e-b690-e16a039765ae')
  })

  it('idTarea usa centro|código|fecha|área-o-parvada (igual que Python)', () => {
    expect(idTarea('abc', 'R-01', '2026-12-19')).toBe('6768b0e3-bed4-563f-a301-236ed5f26703')
  })
})

/* ------------------------------------------------------------------------------------------
 * Datos inventados (como supabase/seed/demo.sql)
 * ---------------------------------------------------------------------------------------- */

const VER = { id: '00000000-0000-4000-8000-00000000c001', codigo: 'VER' }
const CDMX = { id: '00000000-0000-4000-8000-00000000c002', codigo: 'CDMX' }

const modulo = (id: string, centro: string, tipo: string, activo = true): ModuloParaTareas => ({ id, centro_id: centro, tipo, activo })
const MODULOS: ModuloParaTareas[] = [
  modulo('m-ver-pa', VER.id, 'planta_alimentos'),
  modulo('m-ver-rep', VER.id, 'reproductora'),
  modulo('m-ver-cre', VER.id, 'crecedora'),
  modulo('m-ver-inc', VER.id, 'incubacion'),
  modulo('m-cdmx-pa', CDMX.id, 'planta_alimentos'),
  modulo('m-cdmx-cre', CDMX.id, 'crecedora'),
  modulo('m-cdmx-pon', CDMX.id, 'ponedora'),
  modulo('m-cdmx-acp', CDMX.id, 'acopio'),
]

const area = (id: string, centro: string, moduloId: string | null, activa = true): AreaParaTareas => ({
  id,
  centro_id: centro,
  modulo_id: moduloId,
  activa,
})
const AREAS: AreaParaTareas[] = [
  area('a-repro1', VER.id, 'm-ver-rep'),
  area('a-repro2', VER.id, 'm-ver-rep'),
  area('a-repro3', VER.id, 'm-ver-rep'),
  area('a-crec1', VER.id, 'm-ver-cre'),
  area('a-bodega-ver', VER.id, null),
  area('a-corral2', CDMX.id, 'm-cdmx-cre'),
  area('a-ponedora-a', CDMX.id, 'm-cdmx-pon'),
  area('a-ponedora-b', CDMX.id, 'm-cdmx-pon', false),
]

const parvada = (id: string, centro: string, areaId: string | null, etapa: string, activa = true): ParvadaParaTareas => ({
  id,
  centro_id: centro,
  area_id: areaId,
  etapa,
  activa,
})
const PARVADAS: ParvadaParaTareas[] = [
  parvada('p-rep-domi', VER.id, 'a-repro1', 'reproductora'),
  parvada('p-rep-tetra', VER.id, 'a-repro2', 'reproductora'),
  parvada('p-rep-coral', VER.id, 'a-repro3', 'reproductora'),
  parvada('p-cre-42', VER.id, 'a-crec1', 'crecimiento'),
  parvada('p-vieja', VER.id, 'a-crec1', 'crecimiento', false),
  parvada('p-cre-38', CDMX.id, 'a-corral2', 'crecimiento'),
  parvada('p-pos-14', CDMX.id, 'a-ponedora-a', 'postura'),
]

const PLAN: PlanSemanalParaTareas[] = [
  { centro_id: VER.id, dia_semana: 1, actividad: 'Limpieza de equipo y nidos' },
  { centro_id: VER.id, dia_semana: 6, actividad: 'Informes' },
  { centro_id: CDMX.id, dia_semana: 6, actividad: 'Informes de CDMX' },
]

const SABADO = '2026-12-19'
const LUNES = '2026-12-21'
const VIERNES = '2026-12-25'

function tareas(centro: { id: string; codigo: string }, fecha: string, extra: { modulos?: ModuloParaTareas[] } = {}) {
  return generarTareasDelDia({
    centro,
    fecha,
    plantillas: PLANTILLAS_FASE_1,
    planSemanal: PLAN,
    areas: AREAS,
    parvadas: PARVADAS,
    modulos: extra.modulos ?? MODULOS,
  })
}

const codigos = (ts: ReturnType<typeof tareas>) => ts.map((t) => t.plantilla.codigo)

describe('generarTareasDelDia', () => {
  it('el sábado incluye el reporte semanal (R-21) y el lunes no', () => {
    expect(codigos(tareas(VER, SABADO))).toContain('R-21')
    expect(codigos(tareas(VER, LUNES))).not.toContain('R-21')
  })

  it('limpieza (R-10) solo lunes y viernes; el plan semanal (R-20) nunca genera tarea', () => {
    expect(codigos(tareas(VER, LUNES))).toContain('R-10')
    expect(codigos(tareas(VER, VIERNES))).toContain('R-10')
    expect(codigos(tareas(VER, SABADO))).not.toContain('R-10')
    for (const f of [SABADO, LUNES, VIERNES]) expect(codigos(tareas(VER, f))).not.toContain('R-20')
  })

  it('Veranda el sábado: R-01 por cada reproductora activa, R-02 por la crecedora, cierre, reporte y apertura', () => {
    const ts = tareas(VER, SABADO)
    expect(codigos(ts)).toEqual(['R-01', 'R-01', 'R-01', 'R-02', 'R-19', 'R-21', 'R-26'])
    expect(ts.filter((t) => t.plantilla.codigo === 'R-01').map((t) => t.parvadaId)).toEqual(['p-rep-domi', 'p-rep-tetra', 'p-rep-coral'])
    expect(ts.find((t) => t.plantilla.codigo === 'R-02')?.parvadaId).toBe('p-cre-42')
  })

  it('filtra por centro: R-01 aplica a Veranda y no a CDMX; R-03 a CDMX y no a Veranda', () => {
    expect(codigos(tareas(VER, SABADO))).toContain('R-01')
    expect(codigos(tareas(CDMX, SABADO))).not.toContain('R-01')
    expect(codigos(tareas(CDMX, SABADO))).toContain('R-03')
    expect(codigos(tareas(VER, SABADO))).not.toContain('R-03')
  })

  it('CDMX el sábado: R-02 solo por la parvada de crecedora y R-03 solo por el área de ponedora activa', () => {
    const ts = tareas(CDMX, SABADO)
    expect(codigos(ts)).toEqual(['R-02', 'R-03', 'R-19', 'R-21', 'R-26'])
    expect(ts[0].parvadaId).toBe('p-cre-38')
    expect(ts[1].areaId).toBe('a-ponedora-a')
  })

  it('por evento y calendario no generan tareas', () => {
    const todas = [SABADO, LUNES, VIERNES].flatMap((f) => [...tareas(VER, f), ...tareas(CDMX, f)])
    for (const c of ['R-04', 'R-05', 'R-07', 'R-08', 'R-14', 'R-15', 'R-16', 'R-17', 'R-24', 'R-27']) {
      expect(todas.map((t) => t.plantilla.codigo)).not.toContain(c)
    }
  })

  it('si el módulo está inactivo en el centro, su rutina no aparece', () => {
    const sinReproductora = MODULOS.map((m) => (m.id === 'm-ver-rep' ? { ...m, activo: false } : m))
    expect(codigos(tareas(VER, SABADO, { modulos: sinReproductora }))).not.toContain('R-01')
  })

  it('ignora plantillas no vigentes', () => {
    const plantillas = PLANTILLAS_FASE_1.map((p) => (p.codigo === 'R-19' ? { ...p, vigente: false } : p))
    const ts = generarTareasDelDia({ centro: VER, fecha: SABADO, plantillas, planSemanal: PLAN, areas: AREAS, parvadas: PARVADAS, modulos: MODULOS })
    expect(ts.map((t) => t.plantilla.codigo)).not.toContain('R-19')
  })

  it('una rutina con `esperada_desde` no se espera antes de ese día', () => {
    const conDesde = (esperada_desde?: string | null) => (fecha: string) => {
      const plantillas = PLANTILLAS_FASE_1.filter((p) => p.codigo === 'R-19').map((p) => (esperada_desde === undefined ? p : { ...p, esperada_desde }))
      return generarTareasDelDia({ centro: VER, fecha, plantillas, planSemanal: PLAN, areas: AREAS, parvadas: PARVADAS, modulos: MODULOS }).length
    }
    const dias = ['2026-12-18', SABADO, '2026-12-20']
    expect(dias.map(conDesde(SABADO))).toEqual([0, 1, 1])
    // Vacía o ausente (la base todavía no la tiene) = siempre.
    expect(dias.map(conDesde(null))).toEqual([1, 1, 1])
    expect(dias.map(conDesde())).toEqual([1, 1, 1])
  })

  it('los ids son deterministas y distintos por fecha, centro y parvada', () => {
    const a = tareas(VER, SABADO)
    const b = tareas(VER, SABADO)
    expect(a.map((t) => t.id)).toEqual(b.map((t) => t.id))
    expect(new Set(a.map((t) => t.id)).size).toBe(a.length)
    const otroDia = tareas(VER, LUNES).map((t) => t.id)
    for (const id of a.map((t) => t.id)) expect(otroDia).not.toContain(id)
    const r19 = a.find((t) => t.plantilla.codigo === 'R-19')
    expect(r19?.id).toBe(idTarea(VER.id, 'R-19', SABADO))
    expect(a[0].id).toBe(idTarea(VER.id, 'R-01', SABADO, 'p-rep-domi'))
    expect(tareas(CDMX, SABADO).find((t) => t.plantilla.codigo === 'R-19')?.id).not.toBe(r19?.id)
  })

  it('agrega la actividad del día del plan semanal y la hora sugerida', () => {
    const ts = tareas(VER, SABADO)
    expect(ts.every((t) => t.actividadDelDia === 'Informes')).toBe(true)
    expect(ts.find((t) => t.plantilla.codigo === 'R-19')?.horaSugerida).toBe('16:15')
    expect(ts.find((t) => t.plantilla.codigo === 'R-26')?.horaSugerida).toBe('06:45')
    expect(ts.find((t) => t.plantilla.codigo === 'R-01')?.horaSugerida).toBeUndefined()
    // Viernes sin actividad en el plan de Veranda
    expect(tareas(VER, VIERNES).every((t) => t.actividadDelDia === undefined)).toBe(true)
  })

  it('no mezcla áreas, parvadas ni plan de otro centro', () => {
    const ts = tareas(VER, SABADO)
    expect(ts.some((t) => t.parvadaId === 'p-cre-38' || t.areaId === 'a-ponedora-a')).toBe(false)
    expect(ts.some((t) => t.actividadDelDia === 'Informes de CDMX')).toBe(false)
  })

  it('una parvada sin área toma el módulo por su etapa', () => {
    const ts = generarTareasDelDia({
      centro: VER,
      fecha: SABADO,
      plantillas: PLANTILLAS_FASE_1,
      planSemanal: [],
      areas: AREAS,
      parvadas: [parvada('p-sin-area', VER.id, null, 'reproductora')],
      modulos: MODULOS,
    })
    expect(ts.filter((t) => t.parvadaId === 'p-sin-area').map((t) => t.plantilla.codigo)).toEqual(['R-01'])
  })

  it('rechaza una fecha mal escrita', () => {
    expect(() => tareas(VER, '19/12/2026')).toThrow(/AAAA-MM-DD/)
  })
})

describe('parvadaEspera', () => {
  const base = parvada('p-fechas', VER.id, 'a-crec1', 'crecimiento')
  const cerrada = { ...base, activa: false, fecha_alta: '2026-05-10', cerrada_en: '2026-05-20' }
  const esperadas = (p: ParvadaParaTareas, dias: string[]) => dias.filter((d) => parvadaEspera(p, d))

  it('cuenta desde su alta, no desde su nacimiento, y hasta un día antes de su cierre', () => {
    const conNacimiento = { ...cerrada, fecha_nacimiento: '2026-03-01' }
    expect(esperadas(conNacimiento, ['2026-05-09', '2026-05-10', '2026-05-19', '2026-05-20', '2026-05-21'])).toEqual(['2026-05-10', '2026-05-19'])
    expect(parvadaEspera({ ...conNacimiento, archivado_en: '2026-05-25T18:00:00Z' }, '2026-05-15')).toBe(false)
  })

  it('una separada cuenta además desde el día de México en que se registró', () => {
    // 03:00 UTC del 14 todavía es 13 en la Ciudad de México.
    const separada = { ...base, fecha_alta: '2026-05-10', creado_en: '2026-05-14T03:00:00Z' }
    const dias = ['2026-05-10', '2026-05-12', '2026-05-13', '2026-05-14']
    expect(esperadas({ ...separada, origen_parvada_id: 'p-cre-42' }, dias)).toEqual(['2026-05-13', '2026-05-14'])
    expect(esperadas({ ...separada, origen_parvada_id: null }, dias)).toEqual(dias)
  })

  it('sin las columnas nuevas todo queda como hoy: activa siempre, inactiva nunca', () => {
    for (const vacias of [{}, { fecha_alta: null, cerrada_en: null, origen_parvada_id: null, creado_en: '2026-05-14T03:00:00Z' }]) {
      expect(parvadaEspera({ ...base, ...vacias }, '2026-01-01')).toBe(true)
      expect(parvadaEspera({ ...base, ...vacias, activa: false }, '2026-01-01')).toBe(false)
    }
  })

  it('las tareas del día respetan esas fechas y conservan su id', () => {
    const del = (p: ParvadaParaTareas, fecha: string) =>
      generarTareasDelDia({ centro: VER, fecha, plantillas: PLANTILLAS_FASE_1, planSemanal: [], areas: AREAS, parvadas: [p], modulos: MODULOS })
        .filter((t) => t.parvadaId)
        .map((t) => t.id)
    expect(del(cerrada, '2026-05-19')).toEqual([idTarea(VER.id, 'R-02', '2026-05-19', 'p-fechas')])
    expect(del(cerrada, '2026-05-19')).toEqual(del(base, '2026-05-19'))
    expect(del(cerrada, '2026-05-09')).toEqual([])
    expect(del(cerrada, '2026-05-20')).toEqual([])
  })
})

describe('fechaHoyMexico', () => {
  it('usa la fecha de la Ciudad de México aunque en UTC ya sea otro día', () => {
    expect(fechaHoyMexico(new Date('2026-12-20T03:00:00Z'))).toBe('2026-12-19')
  })
})
