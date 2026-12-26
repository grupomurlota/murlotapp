/**
 * Datos INVENTADOS del editor de rutinas (RF-ADM-02): una rutina que ya se cambió en la app, con respuestas a su pregunta
 * nueva, y un borrador sin publicar. La versión y el borrador los arma la misma función que usa la pantalla.
 */
import type { BaseDemo } from './datos'

const PUBLICADA = 'de000000-0000-4000-8000-000000005001'
const EDICION = 'de000000-0000-4000-8000-000000005002'
const BORRADOR = 'de000000-0000-4000-8000-000000005003'

/** Lo editable de la versión vigente de una rutina, con esas preguntas de más, como lo manda la pantalla. */
const contenido = (extra: string) => `jsonb_build_object('nombre', p.nombre, 'momento', p.frecuencia ->> 'momento', 'dias', coalesce(p.frecuencia -> 'dias', '[0, 1, 2, 3, 4, 5, 6]'), 'centros', to_jsonb(p.centros),
  'campos', (select jsonb_agg(c - 'visibleSi' - 'min' - 'max' - 'unidad' - 'tipo' - 'paso') from jsonb_array_elements(p.campos) c) || '${extra}'::jsonb)`

const PREGUNTA_LIMPIEZA = JSON.stringify([{ id: 'extra_1', etiqueta: '¿Se lavaron los bebederos?', ayuda: '', obligatorio: false, tipo: 'booleano', paso: 'Limpieza' }])
const PREGUNTA_CIERRE = JSON.stringify([{ id: 'extra_1', etiqueta: 'Focos fundidos', ayuda: 'Cuenta los de casetas y bodega.', obligatorio: false, tipo: 'decimal', unidad: 'piezas', paso: 'Revisión' }])

/** Va antes que las tareas: lo de los últimos días ya sale con la versión nueva. Correrlo otra vez no cambia nada. */
export async function cambiarRutinas(db: BaseDemo, desde: string): Promise<void> {
  const { rows } = await db.query('select 1 from public.ediciones_plantilla where id = $1', [EDICION])
  if (rows.length > 0) return
  const quien = `(select m.persona_id from public.membresias m where m.rol = 'admin_app' and m.centro_id is null order by m.persona_id limit 1)`
  await db.query(
    `with p as (select * from public.plantillas_rutina where codigo = 'R-10' and vigente),
          n as (select p.id as base, ${contenido(PREGUNTA_LIMPIEZA)} as contenido from p),
          e as (insert into public.ediciones_plantilla (id, codigo, base_id, contenido, plantilla, estado, motivo, plantilla_id, publicada_por, publicada_en, creado_por, actualizado_por)
                select '${EDICION}', 'R-10', n.base, n.contenido, public.armar_plantilla(n.base, n.contenido), 'publicada', 'Se olvidaba anotar los bebederos (inventado)', '${PUBLICADA}',
                       ${quien}, ($1::date - 1 + time '12:00') at time zone 'America/Mexico_City', ${quien}, ${quien} from n
                returning plantilla)
     insert into public.plantillas_rutina (id, codigo, version, vigente, nombre, modulo, centros, frecuencia, frecuencia_texto, por, quien_captura, roles_captura, campos, validaciones, foto, sop, indicador, fase, esperada_desde, vigente_desde, anterior_id)
     select '${PUBLICADA}', p.codigo, 101, false, p.nombre, p.modulo, p.centros, p.frecuencia, p.frecuencia_texto, p.por, p.quien_captura, p.roles_captura, e.plantilla -> 'campos', p.validaciones, p.foto, p.sop,
            p.indicador, p.fase, p.esperada_desde, $1::date, p.id
       from p, e`,
    [desde],
  )
  await db.exec(`
    update public.plantillas_rutina set vigente = false where codigo = 'R-10' and vigente;
    update public.plantillas_rutina set vigente = true where id = '${PUBLICADA}';
    insert into public.ediciones_plantilla (id, codigo, base_id, contenido, plantilla, estado, creado_por, actualizado_por)
    select '${BORRADOR}', 'R-19', p.id, x.contenido, public.armar_plantilla(p.id, x.contenido), 'borrador', ${quien}, ${quien}
      from public.plantillas_rutina p, lateral (select ${contenido(PREGUNTA_CIERRE)} as contenido) x where p.codigo = 'R-19' and p.vigente;`)
}

/** La versión que se usaba cada día, en las tareas y capturas, y una respuesta a la pregunta nueva en casi todas las suyas. */
export async function contestarPreguntasNuevas(db: BaseDemo): Promise<void> {
  await db.exec(`
    update public.tareas_rutina t set plantilla_id = n.anterior_id, plantilla_version = a.version
      from public.plantillas_rutina n join public.plantillas_rutina a on a.id = n.anterior_id where n.id = '${PUBLICADA}' and t.plantilla_id = n.id and t.fecha < n.vigente_desde;
    update public.capturas c set plantilla_id = n.anterior_id, plantilla_version = a.version
      from public.plantillas_rutina n join public.plantillas_rutina a on a.id = n.anterior_id where n.id = '${PUBLICADA}' and c.plantilla_id = n.id and c.fecha < n.vigente_desde;
    update public.capturas c set datos = c.datos || jsonb_build_object('extra_1', extract(day from c.fecha)::int % 3 <> 0)
     where c.plantilla_id = '${PUBLICADA}' and not c.datos ? 'extra_1' and extract(day from c.fecha)::int % 5 <> 0;`)
}
