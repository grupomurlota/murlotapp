// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  compararConMigraciones,
  generarSql,
  generarTs,
  leerMigracionesDePlantillas,
  rutaDeSalida,
  sqlPlantilla,
  sqlTexto,
} from '../../../scripts/importar-catalogo.ts'
import {
  aplicaAlPiloto,
  centrosDesdeTexto,
  combinarCatalogo,
  etiquetaModulo,
  filaAPlantilla,
  fotoDesdeTexto,
  leerCatalogo,
  moduloDesdeTexto,
  modulosDePlantilla,
  parsearCsv,
  plantillaAFila,
  type DefinicionCampos,
} from './catalogo'
import { PLANTILLAS_FASE_1 } from './plantillasFase1'

const RAIZ = fileURLToPath(new URL('../../../', import.meta.url))

function leerFuentes() {
  const filas = leerCatalogo(readFileSync(join(RAIZ, 'routines/catalogo.csv'), 'utf8'))
  const dir = join(RAIZ, 'routines/campos')
  const defs = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as DefinicionCampos)
  return { filas, defs }
}

describe('parsearCsv', () => {
  it('respeta comillas, comas dentro de comillas, comillas dobles y saltos de línea', () => {
    const csv = 'a,b,c\r\n1,"dos, tres","con ""comillas"""\n"multi\nlínea",,fin\n'
    expect(parsearCsv(csv)).toEqual([
      ['a', 'b', 'c'],
      ['1', 'dos, tres', 'con "comillas"'],
      ['multi\nlínea', '', 'fin'],
    ])
  })

  it('quita el BOM y falla con una comilla sin cerrar', () => {
    expect(parsearCsv('﻿x,y\n1,2')).toEqual([
      ['x', 'y'],
      ['1', '2'],
    ])
    expect(() => parsearCsv('a,"b\n')).toThrow(/comilla/)
  })

  it('lee las 27 rutinas del catálogo con sus columnas', () => {
    const { filas } = leerFuentes()
    expect(filas).toHaveLength(27)
    expect(filas[0].ID).toBe('R-01')
    expect(filas[0].Centros).toBe('Veranda, Veracruz, Tetela')
    expect(filas[0]['Campos (unidad)']).toMatch(/^Caseta o parvada; /)
  })
})

describe('mapeos del catálogo', () => {
  it('centros: nombres a códigos, «Todos» a los cinco y sin confundir Veranda con Veracruz', () => {
    expect(centrosDesdeTexto('Veranda, Veracruz, Tetela')).toEqual(['VER', 'VCZ', 'TET'])
    expect(centrosDesdeTexto('Todos')).toEqual(['CDMX', 'VER', 'VCZ', 'TET', 'COL'])
    expect(centrosDesdeTexto('CDMX (y centros con vehículo)')).toEqual(['CDMX'])
    expect(centrosDesdeTexto('Centros con vacunas en termo')).toEqual([])
  })

  it('módulos: texto a códigos y de regreso a texto', () => {
    expect(moduloDesdeTexto('Crecedora, reproductora')).toBe('crecedora,reproductora')
    expect(moduloDesdeTexto('Planta de alimentos, bodega')).toBe('planta_alimentos,bodega')
    expect(moduloDesdeTexto('Todas las áreas')).toBe('centro')
    expect(moduloDesdeTexto('Incubación')).toBe('incubacion')
    expect(etiquetaModulo('crecedora,reproductora')).toBe('Crecedora y reproductora')
    expect(modulosDePlantilla({ modulo: 'crecedora,reproductora' })).toEqual(['crecedora', 'reproductora'])
    expect(modulosDePlantilla({ modulo: 'planta_alimentos,bodega' })).toEqual([])
  })

  it('foto según la columna Foto', () => {
    expect(fotoDesdeTexto('Obligatoria (frasco con lote)')).toBe('obligatoria')
    expect(fotoDesdeTexto('Opcional (obligatoria si hay mortalidad alta)')).toBe('opcional')
    expect(fotoDesdeTexto('No')).toBe('no')
  })

  it('fase 1 del piloto: deja fuera fase 2 y 3 y lo que no aplica a Veranda ni CDMX', () => {
    const { filas } = leerFuentes()
    expect(filas.filter(aplicaAlPiloto).map((f) => f.ID)).toEqual([
      'R-01', 'R-02', 'R-03', 'R-04', 'R-05', 'R-07', 'R-08', 'R-10',
      'R-14', 'R-15', 'R-16', 'R-17', 'R-19', 'R-20', 'R-21', 'R-24', 'R-26', 'R-27',
    ])
  })
})

describe('combinación e importador', () => {
  it('src/lib/routines/plantillasFase1.ts está al día con el CSV y los JSON (corre npm run rutinas:importar)', () => {
    const { filas, defs } = leerFuentes()
    const r = combinarCatalogo(filas, defs)
    expect(r.errores).toEqual([])
    expect(r.plantillas).toEqual(PLANTILLAS_FASE_1)
    expect(readFileSync(join(RAIZ, 'src/lib/routines/plantillasFase1.ts'), 'utf8')).toBe(generarTs(r.plantillas))
  })

  it('cada plantilla vigente ya está en una migración, idéntica (si cambió, sube su versión)', () => {
    // No se compara 0005 con los JSON actuales: 0005 queda congelada cuando se aplica. Lo que se
    // exige es que cada (codigo, version) actual esté en alguna migración con el mismo contenido.
    const migraciones = leerMigracionesDePlantillas()
    expect(migraciones.map((m) => m.nombre)).toContain('0005_plantillas_fase1.sql')
    expect(compararConMigraciones(PLANTILLAS_FASE_1, migraciones)).toEqual({ nuevas: [], errores: [] })
  })

  it('subir la versión de una plantilla pide una migración nueva solo con esa versión', () => {
    const migraciones = leerMigracionesDePlantillas()
    const version = PLANTILLAS_FASE_1[0].version + 1
    const r01Nueva = { ...PLANTILLAS_FASE_1[0], version, nombre: 'Bitácora diaria de reproductoras (nueva)' }
    const r = compararConMigraciones([r01Nueva, ...PLANTILLAS_FASE_1.slice(1)], migraciones)
    expect(r.errores).toEqual([])
    expect(r.nuevas).toEqual([r01Nueva])
    // La migración nueva desactiva la versión anterior y no reescribe ninguna otra plantilla.
    const sql = generarSql(r.nuevas, '0006_plantillas_v2.sql')
    expect(sql).toContain(`update public.plantillas_rutina set vigente = false where codigo = 'R-01' and version <> ${version} and vigente;`)
    expect(sql).not.toContain("'R-02'")
  })

  it('cambiar una plantilla sin subir su versión es error (no se sobrescribe sin aviso)', () => {
    const migraciones = leerMigracionesDePlantillas()
    const { version } = PLANTILLAS_FASE_1[0]
    const donde = migraciones.find((m) => m.sql.includes(`-- R-01 · ${PLANTILLAS_FASE_1[0].nombre} (versión ${version})`))?.nombre
    expect(donde).toBeTruthy()
    const r01Cambiada = { ...PLANTILLAS_FASE_1[0], sop: 'SOP-OTRO' }
    const r = compararConMigraciones([r01Cambiada], migraciones)
    expect(r.nuevas).toEqual([])
    expect(r.errores).toEqual([
      `R-01 versión ${version} ya está en ${donde} con otro contenido. Sube "version" en routines/campos/R-01.json para cambiarla.`,
    ])
  })

  it('el importador exige --salida y no escribe sobre una migración que ya existe', () => {
    expect(() => rutaDeSalida([], RAIZ)).toThrow(/--salida/)
    expect(() => rutaDeSalida(['--salida', 'supabase/migrations/0005_plantillas_fase1.sql'], RAIZ)).toThrow(/ya existe/)
    expect(rutaDeSalida(['--salida', 'supabase/migrations/0099_plantillas_prueba.sql'], RAIZ)).toBe(
      join(RAIZ, 'supabase/migrations/0099_plantillas_prueba.sql'),
    )
  })

  it('avisa si falta el JSON de una rutina del piloto', () => {
    const { filas, defs } = leerFuentes()
    const r = combinarCatalogo(filas, defs.filter((d) => d.codigo !== 'R-21'))
    expect(r.errores).toEqual(['Falta routines/campos/R-21.json (rutina de fase 1 del piloto).'])
  })

  it('toma los metadatos del CSV', () => {
    const r01 = PLANTILLAS_FASE_1[0]
    expect(r01.nombre).toBe('Bitácora diaria de reproductoras')
    expect(r01.modulo).toBe('reproductora')
    expect(r01.centros).toEqual(['VER', 'VCZ', 'TET'])
    expect(r01.frecuenciaTexto).toBe('Diaria · Cierre del día')
    expect(r01.sop).toBe('SOP-PRO-01, SOP-PRO-07')
    expect(r01.quienCaptura).toBe('Personal de campo')
    expect(r01.fase).toBe(1)
  })

  it('escapa comillas simples en SQL', () => {
    expect(sqlTexto("Recolección d'huevo")).toBe("'Recolección d''huevo'")
    expect(sqlTexto(null)).toBe('null')
    const conComilla = { ...PLANTILLAS_FASE_1[0], nombre: "Bitácora 'especial'" }
    const sql = sqlPlantilla(conComilla)
    expect(sql).toContain("'Bitácora ''especial'''")
    // Una versión que ya existe solo recupera su vigencia: su contenido nunca se reescribe.
    expect(sql).toContain('on conflict (codigo, version) do update set vigente = excluded.vigente;')
    expect(sql).toContain("array['campo', 'responsable_centro']::public.rol_app[]")
  })

  it('fila de la base ↔ plantilla conserva todo (también el destino de caja chica)', () => {
    for (const p of PLANTILLAS_FASE_1) expect(filaAPlantilla(plantillaAFila(p))).toEqual(p)
  })
})
