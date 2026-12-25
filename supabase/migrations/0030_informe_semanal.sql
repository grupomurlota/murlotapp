-- =============================================================================
-- MurlotApp · 0030_informe_semanal.sql
-- Informe semanal de cada centro (RF-CEN-15, R-21): se arma solo con lo que el centro
-- capturó, el responsable lo firma y la base guarda una copia de lo firmado.
--
-- Reglas:
--   - La semana va de sábado a viernes y se entrega el sábado siguiente, el «corte».
--   - Las cifras se calculan solo aquí. La app las muestra; no las vuelve a contar.
--   - contenido_informe() lee sin revisar permisos (security definer, sin GRANT): cada
--     lectura filtra por centro. Quién puede leer lo decide informe_semanal().
--   - Sin montos, y sin nombres de clientes, productores, proveedores ni choferes.
--   - La firma nunca se pierde: si el cálculo falla, se guarda sin copia.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. La semana y quién la lee
-- -----------------------------------------------------------------------------

-- El sábado más reciente, contando ese mismo día. La misma cuenta está en
-- corteDelInforme() de src/lib/dominio/informe.ts: si cambia una, cambia la otra.
create function public.corte_informe(fecha date)
returns date
language sql
immutable
set search_path = ''
as $$
  select fecha - ((extract(dow from fecha)::integer + 1) % 7);
$$;

comment on function public.corte_informe(date) is
  'Sábado en que se entrega el informe: el más reciente, contando ese día. Abarca del sábado anterior al viernes.';

-- Renglón «Reporte semanal» de docs/02 §9.
-- SUPUESTO: admin_app también lo lee, igual que las capturas.
create function public.puedo_ver_informe(centro uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.es_admin_app()
      or public.tengo_rol_en_centro(
           centro, array['direccion', 'mvz', 'compras', 'responsable_centro', 'campo']::public.rol_app[]);
$$;

-- -----------------------------------------------------------------------------
-- 2. Las cifras
-- -----------------------------------------------------------------------------

-- Aves de una parvada al cerrar un día: el último saldo del libro hasta entonces, o las
-- iniciales si no hay ninguno. Ninguna fila si llegó después de ese día. Interna.
create function public.aves_de_parvada_al(parvada uuid, hasta date)
returns table (hembras integer, machos integer)
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(coalesce(u.saldo_hembras, pv.hembras_iniciales), 0),
         greatest(coalesce(u.saldo_machos, pv.machos_iniciales), 0)
    from public.parvadas pv
    left join lateral (
      select l.saldo_hembras, l.saldo_machos
        from public.libro_aves(pv.id) l
       where l.fecha <= aves_de_parvada_al.hasta
       order by l.fecha desc, l.orden desc, l.captura_id desc
       limit 1
    ) u on true
   where pv.id = aves_de_parvada_al.parvada
     and (pv.fecha_alta is null or pv.fecha_alta <= aves_de_parvada_al.hasta);
$$;

-- Cómo se lee el valor de un campo de opción en su plantilla; si no está, el valor. Interna.
create function public.etiqueta_de_opcion(plantilla uuid, version integer, campo text, valor text)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce((
    select o ->> 'etiqueta'
      from public.plantillas_rutina p
      cross join lateral jsonb_array_elements(p.campos) c
      cross join lateral jsonb_array_elements(c -> 'opciones') o
     where p.id = etiqueta_de_opcion.plantilla and p.version = etiqueta_de_opcion.version
       and c ->> 'id' = etiqueta_de_opcion.campo and o ->> 'valor' = etiqueta_de_opcion.valor
     limit 1
  ), etiqueta_de_opcion.valor);
$$;

-- Lo que dice el informe de un centro en un corte. Interna: no revisa permisos.
--   apartados: los que ese centro tiene, por sus módulos o por lo que capturó en las dos
--     semanas. Los demás no se mencionan.
--   semana: hechos con fecha; con los mismos datos da siempre lo mismo. Lo que pasó
--     después del viernes no se adelanta, aunque ya esté capturado.
--   semana.logistica: solo totales. Nulo lo que el centro no tiene.
--   al_dia: cómo está todo al momento de calcular. No se compara con otro informe.
--   Un dato que nadie capturó va nulo, nunca en cero.
--
-- SUPUESTO: postura = huevo total entre hembras presentes, sumando los días de la semana
-- que traen los dos datos; incubable = primera incubable entre huevo total.
-- SUPUESTO: cada parvada sale en el área donde está hoy.
-- SUPUESTO: una entrega tuvo incidencia si se escribió algo distinto de «no» o «ninguna».
-- SUPUESTO: una vacuna declarada (R-27) no se repite si la misma se registró (R-05) a 21
-- días o menos, el mismo margen del calendario.
create function public.contenido_informe(p_centro uuid, p_corte date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with semana as (
    select p_corte - 7 as desde, p_corte - 1 as hasta, p_corte - 14 as antes_desde
  ),
  captura as materialized (
    -- Lo del centro en las dos semanas, sin lo anulado. «actual»: es de la semana del informe.
    select r.id, r.codigo, r.fecha, r.datos, r.parvada_id, r.plantilla_id, r.plantilla_version,
           r.fecha >= s.desde as actual,
           nullif(trim(r.datos ->> 'observaciones'), '') as nota,
           -- Un área que no es de este centro cuenta como «Sin área».
           (select a.id from public.areas a
             where a.id = coalesce(r.area_id, public.uuid_o_nulo(r.datos ->> 'area')) and a.centro_id = p_centro) as area_id
      from public.v_capturas_rutina r
      cross join semana s
     where r.centro_id = p_centro
       and r.fecha between s.antes_desde and s.hasta
       and (r.datos -> 'anulado') is distinct from 'true'::jsonb
  ),
  parvada as materialized (
    -- Las que estuvieron en el centro algún día de las dos semanas, y las que tienen capturas en ellas.
    select pv.id, pv.codigo, pv.etapa, pv.area_id
      from public.parvadas pv
      cross join semana s
     where pv.centro_id = p_centro
       and ((pv.archivado_en is null
             and (pv.activa or pv.cerrada_en is not null)
             and pv.fecha_nacimiento <= s.hasta
             and (pv.fecha_alta is null or pv.fecha_alta <= s.hasta)
             and (pv.cerrada_en is null or pv.cerrada_en >= s.antes_desde))
            or exists (select 1 from captura c where c.parvada_id = pv.id))
  ),
  bitacora as (
    select c.parvada_id, c.actual,
           count(distinct c.fecha)::integer as dias,
           sum(n.huevo) as huevo,
           round(100 * sum(n.huevo) filter (where n.presentes > 0)
                 / nullif(sum(n.presentes) filter (where n.presentes > 0 and n.huevo is not null), 0), 1) as postura,
           round(100 * sum(n.incubable) filter (where n.huevo is not null)
                 / nullif(sum(n.huevo) filter (where n.incubable is not null), 0), 1) as incubable
      from captura c
      cross join lateral (
        select case when c.codigo = 'R-01' then public.numero_captura(c.datos -> 'total_huevo') end as huevo,
               case when c.codigo = 'R-01' then public.numero_captura(c.datos -> 'hembras_presentes') end as presentes,
               case when c.codigo = 'R-01' then public.numero_captura(c.datos -> 'huevo_primera_incubable') end as incubable
      ) n
     where c.codigo in ('R-01', 'R-02') and c.parvada_id is not null
     group by c.parvada_id, c.actual
  ),
  libro as (
    -- Separar o juntar no es salida: las aves siguen en el centro.
    select pv.id as parvada_id, l.fecha >= s.desde as actual,
           sum(-l.hembras - l.machos) filter (where l.codigo in ('R-01', 'R-02')) as mortalidad,
           sum(-l.hembras - l.machos) filter (where l.tipo in ('salida_cliente', 'salida_centro', 'descarte')) as salidas
      from parvada pv
      cross join semana s
      cross join lateral public.libro_aves(pv.id) l
     where l.fecha between s.antes_desde and s.hasta
     group by pv.id, l.fecha >= s.desde
  ),
  parvada_json as (
    select pv.area_id,
           jsonb_agg(jsonb_build_object(
             'parvada_id', pv.id, 'codigo', pv.codigo, 'etapa', pv.etapa,
             'hembras', v.hembras, 'machos', v.machos,
             'mortalidad', la.mortalidad, 'mortalidad_anterior', lp.mortalidad,
             'salidas', coalesce(la.salidas, 0),
             'huevo', ba.huevo, 'huevo_anterior', bp.huevo,
             'postura', ba.postura, 'postura_anterior', bp.postura,
             'incubable', ba.incubable, 'incubable_anterior', bp.incubable,
             'dias_bitacora', coalesce(ba.dias, 0), 'dias_bitacora_anterior', coalesce(bp.dias, 0)
           ) order by pv.codigo, pv.id) as filas
      from parvada pv
      cross join semana s
      left join lateral public.aves_de_parvada_al(pv.id, s.hasta) v on true
      left join bitacora ba on ba.parvada_id = pv.id and ba.actual
      left join bitacora bp on bp.parvada_id = pv.id and not bp.actual
      left join libro la on la.parvada_id = pv.id and la.actual
      left join libro lp on lp.parvada_id = pv.id and not lp.actual
     group by pv.area_id
  ),
  recoleccion as (
    -- R-03: por área y sin aves presentes, así que no hay postura.
    select c.area_id, c.actual, count(distinct c.fecha)::integer as dias,
           sum(public.numero_captura(c.datos -> 'total_huevo')) as huevo
      from captura c
     where c.codigo = 'R-03'
     group by c.area_id, c.actual
  ),
  con_algo as (
    select area_id from parvada
    union
    select area_id from captura where codigo in ('R-03', 'R-10')
  ),
  area as (
    select a.id, a.nombre, m.tipo::text as modulo, a.tipo_area
      from public.areas a
      left join public.modulos_centro m on m.id = a.modulo_id and m.centro_id = a.centro_id
     where a.centro_id = p_centro
       and ((a.activa and a.archivado_en is null) or exists (select 1 from con_algo x where x.area_id = a.id))
    union all
    select null, 'Sin área', null, null
     where exists (select 1 from con_algo x where x.area_id is null)
  ),
  labor as (
    select c.area_id,
           jsonb_agg(jsonb_build_object(
             'captura_id', c.id, 'fecha', c.fecha,
             'tipo', case when c.datos ->> 'tipo' = 'otro' and trim(c.datos ->> 'tipo_otro') <> '' then trim(c.datos ->> 'tipo_otro')
                          else public.etiqueta_de_opcion(c.plantilla_id, c.plantilla_version, 'tipo', c.datos ->> 'tipo') end,
             'producto', nullif(trim(c.datos ->> 'producto'), '')
           ) order by c.fecha, c.id) as filas
      from captura c
     where c.codigo = 'R-10' and c.actual
     group by c.area_id
  ),
  observacion as (
    select o.area_id,
           jsonb_agg(jsonb_build_object('fecha', o.fecha, 'codigo', o.codigo, 'texto', o.texto) order by o.fecha, o.codigo, o.id, o.texto) as filas
      from (
        select pv.area_id, c.fecha, c.codigo, c.id, c.nota as texto
          from captura c join parvada pv on pv.id = c.parvada_id
         where c.codigo in ('R-01', 'R-02') and c.actual and c.nota is not null
        union all
        select pv.area_id, c.fecha, c.codigo, c.id,
               'Comportamiento: ' || public.etiqueta_de_opcion(c.plantilla_id, c.plantilla_version, 'comportamiento', c.datos ->> 'comportamiento')
          from captura c join parvada pv on pv.id = c.parvada_id
         where c.codigo = 'R-02' and c.actual and c.datos ->> 'comportamiento' <> 'normal'
        union all
        select c.area_id, c.fecha, c.codigo, c.id, c.nota
          from captura c
         where c.codigo = 'R-10' and c.actual and c.nota is not null
      ) o
     group by o.area_id
  ),
  foto as (
    select distinct on (c.area_id) c.area_id, jsonb_build_object('ruta', f.meta ->> 'ruta', 'fecha', c.fecha) as foto
      from captura c
      join public.capturas k on k.id = c.id
      cross join lateral jsonb_array_elements(k.fotos_meta) with ordinality as f (meta, orden)
     where c.codigo = 'R-10' and c.actual and f.meta ->> 'campo_id' = 'foto_despues'
     order by c.area_id, c.fecha desc, c.id desc, f.orden desc
  ),
  lote as (
    -- Como estaba el viernes: un lote que se cargó en la semana y nació después sigue «cargado».
    select l.id, public.etiqueta_de_opcion(l.plantilla_id, l.plantilla_version, 'linea', l.linea) as linea,
           l.huevos_ingresados, l.fecha_ingreso,
           case when l.fecha_nacedora <= s.hasta then l.fecha_nacedora end as fecha_nacedora,
           case when l.fecha_eclosion <= s.hasta then l.fecha_eclosion end as fecha_eclosion,
           case when n.nacio then l.nacidos_vivos end as nacidos_vivos,
           case when n.nacio then l.porcentaje_nacimiento end as porcentaje_nacimiento,
           case when n.nacio then l.base_nacimiento end as base_nacimiento,
           case when n.nacio then 'eclosionado'
                when l.estado <> 'cargado' and (l.fecha_nacedora is null or l.fecha_nacedora <= s.hasta) then 'en_nacedora'
                else 'cargado' end as estado,
           (l.fecha_ingreso between s.desde and s.hasta or l.fecha_nacedora between s.desde and s.hasta
             or l.fecha_eclosion between s.desde and s.hasta) is true as actual
      from public.v_lotes_incubacion l
      cross join semana s
      cross join lateral (
        select l.estado = 'eclosionado' and (l.fecha_eclosion is null or l.fecha_eclosion <= s.hasta) as nacio
      ) n
     where l.centro_id = p_centro
       and (l.datos -> 'anulado') is distinct from 'true'::jsonb
       and (l.fecha_ingreso between s.antes_desde and s.hasta or l.fecha_nacedora between s.antes_desde and s.hasta
            or l.fecha_eclosion between s.antes_desde and s.hasta)
  ),
  inventario as (
    select m.*, m.fecha >= s.desde as actual, coalesce(m.insumo_id::text, public.clave_insumo(m.producto)) as grupo
      from public.v_movimientos_inventario m
      cross join semana s
     where m.centro_id = p_centro and m.fecha between s.antes_desde and s.hasta
  ),
  bodega as (
    -- Lo preparado en el centro cuenta como entrada.
    select (array_agg(i.producto order by i.capturado_en desc, i.id))[1] as producto, i.unidad_base as unidad,
           sum(i.cantidad_base) filter (where i.tipo in ('entrada', 'produccion')) as entradas,
           sum(i.cantidad_base) filter (where i.tipo = 'salida') as salidas,
           sum(i.cantidad_base) filter (where i.tipo = 'consumo') as consumos,
           (array_agg(i.cantidad_base order by i.capturado_en desc, i.id desc) filter (where i.tipo = 'conteo' and i.cantidad_base is not null))[1] as conteo,
           (array_agg(i.fecha order by i.capturado_en desc, i.id desc) filter (where i.tipo = 'conteo' and i.cantidad_base is not null))[1] as conteo_fecha
      from inventario i
     where i.actual
     group by i.grupo, i.unidad_base
  ),
  existencia as (
    select e.producto, e.unidad_base as unidad, e.existencia
      from public.v_existencias e
     where e.centro_id = p_centro
  ),
  decision as (
    -- La que vale de cada dosis es la más reciente, como en el calendario.
    select distinct on (r.parvada_id, r.datos ->> 'vacuna', r.datos ->> 'semana_plan')
           r.parvada_id, r.plantilla_id, r.plantilla_version, r.datos ->> 'vacuna' as vacuna, r.datos ->> 'decision' as decision,
           case when public.fecha_o_nula(r.datos ->> 'fecha_aplicacion')
                     between pv.fecha_nacimiento and greatest(r.fecha, (r.capturado_en at time zone 'America/Mexico_City')::date)
                then public.fecha_o_nula(r.datos ->> 'fecha_aplicacion') end as fecha
      from public.v_capturas_rutina r
      join public.parvadas pv on pv.id = r.parvada_id and pv.centro_id = r.centro_id
     where r.centro_id = p_centro and r.codigo = 'R-27'
       and (r.datos -> 'anulado') is distinct from 'true'::jsonb
     order by r.parvada_id, r.datos ->> 'vacuna', r.datos ->> 'semana_plan', r.capturado_en desc, r.id desc
  ),
  vacuna as (
    select c.parvada_id, c.datos ->> 'vacuna' as vacuna, c.plantilla_id, c.plantilla_version, c.fecha,
           public.numero_captura(c.datos -> 'aves_vacunadas') as aves, false as declarada
      from captura c
     where c.codigo = 'R-05' and c.actual and c.parvada_id is not null
    union all
    select d.parvada_id, d.vacuna, d.plantilla_id, d.plantilla_version, d.fecha, null, true
      from decision d
      cross join semana s
     where d.decision = 'ya_aplicada' and d.fecha between s.desde and s.hasta
       and not exists (
         select 1 from public.v_capturas_rutina r
          where r.centro_id = p_centro and r.codigo = 'R-05' and r.parvada_id = d.parvada_id
            and r.datos ->> 'vacuna' = d.vacuna and abs(r.fecha - d.fecha) <= 21
            and (r.datos -> 'anulado') is distinct from 'true'::jsonb)
  ),
  vacuna_dia as (
    select v.parvada_id, v.vacuna, v.fecha, v.declarada, sum(v.aves) as aves,
           min(public.etiqueta_de_opcion(v.plantilla_id, v.plantilla_version, 'vacuna', v.vacuna)) as nombre
      from vacuna v
     group by v.parvada_id, v.vacuna, v.fecha, v.declarada
  ),
  por_vacunar as (
    -- El estado va contra el corte, no contra hoy. Lo aplicado después cuenta como pendiente.
    select distinct on (k.parvada_id, k.vacuna, k.semana_edad)
           k.parvada_id, k.parvada_codigo, k.vacuna, k.nombre, k.semana_edad, k.fecha_programada, k.fecha_efectiva, k.aplazada_motivo,
           case when k.fecha_efectiva < p_corte - 28 then 'sin_registro'
                when k.fecha_efectiva < p_corte then 'vencida'
                else 'proxima' end as estado
      from public.v_calendario_vacunas k
      join public.parvadas pv on pv.id = k.parvada_id
     where k.centro_id = p_centro
       and k.fecha_efectiva <= p_corte + 7
       and (k.fecha_aplicada is null or k.fecha_aplicada > p_corte)
       and (pv.fecha_alta is null or pv.fecha_alta <= p_corte)
     order by k.parvada_id, k.vacuna, k.semana_edad, k.nombre
  ),
  movimiento as (
    select m.id, m.parvada_id, pv.codigo, m.fecha, m.tipo, m.hembras, m.machos, m.aves,
           de.nombre as de_area, a.nombre as a_area,
           -- Al separar, la parvada nueva lleva el id de su captura.
           d.id as destino_id, d.codigo as destino_codigo
      from public.v_movimientos_parvada m
      cross join semana s
      left join public.parvadas pv on pv.id = m.parvada_id and pv.centro_id = p_centro
      left join public.areas de on de.id = m.de_area_id and de.centro_id = p_centro
      left join public.areas a on a.id = m.a_area_id and a.centro_id = p_centro
      left join public.parvadas d on d.id = case when m.tipo = 'separar' then m.id else m.parvada_destino_id end and d.centro_id = p_centro
     where m.centro_id = p_centro and not m.anulado and m.fecha between s.desde and s.hasta
  ),
  acopio as (
    select r.fecha >= s.desde as actual, r.total_piezas, r.merma, c.datos
      from public.v_recepciones_acopio r
      join public.v_capturas_rutina c on c.id = r.id
      cross join semana s
     where r.centro_id = p_centro and r.fecha between s.antes_desde and s.hasta
       and (c.datos -> 'anulado') is distinct from 'true'::jsonb
  ),
  entrega as (
    select e.fecha >= s.desde as actual,
           coalesce(lower(trim(both ' .' from e.incidencias)), '')
             not in ('', '-', 'no', 'na', 'n/a', 'nada', 'ninguna', 'ninguno', 'sin incidencia', 'sin incidencias') as con_incidencia
      from public.v_entregas e
      cross join semana s
     where e.centro_id = p_centro and e.fecha between s.antes_desde and s.hasta
  ),
  salida_vehiculo as (
    select v.fecha >= s.desde as actual, v.km_recorridos
      from public.v_salidas_vehiculo v
      cross join semana s
     where v.centro_id = p_centro and v.fecha between s.antes_desde and s.hasta
  ),
  tiene as (
    -- Entregas y vehículos no son un módulo: los tiene el centro donde aplica su rutina.
    select mo.tipos && array['reproductora', 'crecedora', 'ponedora']
             or exists (select 1 from parvada) or exists (select 1 from recoleccion) or exists (select 1 from vacuna_dia) as aves,
           'incubacion' = any (mo.tipos) or exists (select 1 from lote) as incubacion,
           'planta_alimentos' = any (mo.tipos) or exists (select 1 from inventario) or exists (select 1 from existencia) as bodega,
           'acopio' = any (mo.tipos) or exists (select 1 from acopio) as acopio,
           'R-15' = any (ru.codigos) or exists (select 1 from entrega) as entregas,
           'R-14' = any (ru.codigos) or exists (select 1 from salida_vehiculo) as vehiculos
      from (select coalesce(array_agg(m.tipo::text), '{}') as tipos
              from public.modulos_centro m where m.centro_id = p_centro and m.activo) mo
     cross join (select coalesce(array_agg(p.codigo), '{}') as codigos
                   from public.plantillas_rutina p join public.centros c on c.codigo = any (p.centros)
                  where p.vigente and c.id = p_centro) ru
  )
  select jsonb_build_object(
    'version', 1,
    'centro', jsonb_build_object('id', ce.id, 'codigo', ce.codigo, 'nombre', ce.nombre),
    'corte', p_corte, 'desde', s.desde, 'hasta', s.hasta,
    'semana_iso', extract(week from s.hasta)::integer,
    'calculado_en', now(),
    'apartados', to_jsonb(array_remove(array[
      case when t.aves then 'aves' end, case when t.incubacion then 'incubacion' end, case when t.bodega then 'bodega' end,
      case when t.aves then 'vacunas' end, case when t.aves then 'movimientos' end], null)),
    'semana', jsonb_build_object(
      'areas', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'area_id', a.id, 'nombre', a.nombre, 'modulo', a.modulo, 'tipo_area', a.tipo_area,
                 'parvadas', coalesce((select p.filas from parvada_json p where p.area_id is not distinct from a.id), '[]'::jsonb),
                 'huevo_area', ra.huevo, 'huevo_area_anterior', rp.huevo,
                 'dias_huevo_area', coalesce(ra.dias, 0), 'dias_huevo_area_anterior', coalesce(rp.dias, 0),
                 'labores', coalesce((select l.filas from labor l where l.area_id is not distinct from a.id), '[]'::jsonb),
                 'observaciones', coalesce((select o.filas from observacion o where o.area_id is not distinct from a.id), '[]'::jsonb),
                 'foto', (select f.foto from foto f where f.area_id is not distinct from a.id)
               ) order by a.id is null, a.nombre, a.id), '[]'::jsonb)
          from area a
          left join recoleccion ra on ra.area_id is not distinct from a.id and ra.actual
          left join recoleccion rp on rp.area_id is not distinct from a.id and not rp.actual
      ),
      -- Apertura (R-26) y cierre (R-19) del centro.
      'observaciones_centro', (
        select coalesce(jsonb_agg(jsonb_build_object('fecha', c.fecha, 'codigo', c.codigo, 'texto', c.nota)
                 order by c.fecha, c.codigo desc, c.id), '[]'::jsonb)
          from captura c
         where c.codigo in ('R-19', 'R-26') and c.actual and c.nota is not null
      ),
      'incubacion', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'captura_id', l.id, 'linea', l.linea, 'huevos_ingresados', l.huevos_ingresados,
                 'fecha_ingreso', l.fecha_ingreso, 'fecha_nacedora', l.fecha_nacedora, 'fecha_eclosion', l.fecha_eclosion,
                 'nacidos_vivos', l.nacidos_vivos, 'porcentaje_nacimiento', l.porcentaje_nacimiento,
                 'base_nacimiento', l.base_nacimiento, 'estado', l.estado
               ) order by l.fecha_ingreso, l.id), '[]'::jsonb)
          from lote l
         where l.actual
      ),
      'bodega', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'producto', b.producto, 'unidad', b.unidad, 'entradas', trim_scale(b.entradas), 'salidas', trim_scale(b.salidas),
                 'consumos', trim_scale(b.consumos), 'conteo', trim_scale(b.conteo), 'conteo_fecha', b.conteo_fecha
               ) order by b.producto, b.unidad), '[]'::jsonb)
          from bodega b
      ),
      'vacunas', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'parvada_id', v.parvada_id, 'parvada_codigo', pv.codigo, 'vacuna', v.vacuna, 'nombre', v.nombre,
                 'fecha', v.fecha, 'aves_vacunadas', v.aves, 'declarada', v.declarada
               ) order by v.fecha, pv.codigo, v.vacuna, v.declarada), '[]'::jsonb)
          from vacuna_dia v
          join public.parvadas pv on pv.id = v.parvada_id and pv.centro_id = p_centro
      ),
      'movimientos', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'captura_id', m.id, 'parvada_id', m.parvada_id, 'parvada_codigo', m.codigo, 'fecha', m.fecha, 'tipo', m.tipo,
                 'hembras', m.hembras, 'machos', m.machos, 'aves', m.aves, 'de_area', m.de_area, 'a_area', m.a_area,
                 'parvada_destino_id', m.destino_id, 'parvada_destino_codigo', m.destino_codigo
               ) order by m.fecha, m.id), '[]'::jsonb)
          from movimiento m
      ),
      'logistica', jsonb_build_object(
        'acopio', case when t.acopio then (
          select jsonb_build_object(
                   'recepciones', count(*) filter (where a.actual),
                   'piezas', sum(a.total_piezas) filter (where a.actual),
                   'piezas_anterior', sum(a.total_piezas) filter (where not a.actual),
                   'por_clase', (
                     select coalesce(jsonb_agg(jsonb_build_object('clase', k.clase, 'piezas', k.piezas) order by k.lugar), '[]'::jsonb)
                       from (select z.clase, z.lugar, sum(public.numero_captura(x.datos -> ('huevo_' || z.clase))) as piezas
                               from acopio x
                               cross join (values ('primera', 1), ('jumbo', 2), ('segunda', 3)) as z (clase, lugar)
                              where x.actual
                              group by z.clase, z.lugar) k
                      where k.piezas is not null),
                   'merma_piezas', sum(a.merma) filter (where a.actual),
                   'merma_porcentaje', round(100.0 * sum(a.merma) filter (where a.actual)
                                             / nullif(sum(a.total_piezas) filter (where a.actual and a.merma is not null), 0), 1))
            from acopio a) end,
        'entregas', case when t.entregas then (
          select jsonb_build_object(
                   'hechas', count(*) filter (where e.actual),
                   'hechas_anterior', count(*) filter (where not e.actual),
                   'con_incidencia', count(*) filter (where e.actual and e.con_incidencia))
            from entrega e) end,
        'vehiculos', case when t.vehiculos then (
          select jsonb_build_object(
                   'salidas', count(*) filter (where v.actual),
                   'km', trim_scale(sum(v.km_recorridos) filter (where v.actual)))
            from salida_vehiculo v) end
      )
    ),
    'al_dia', jsonb_build_object(
      'existencias', (
        select coalesce(jsonb_agg(jsonb_build_object('producto', e.producto, 'unidad', e.unidad, 'existencia', trim_scale(e.existencia))
                 order by e.producto, e.unidad), '[]'::jsonb)
          from existencia e
      ),
      'dias_alimento', (
        select jsonb_build_object('existencia_kg', trim_scale(d.existencia_kg), 'consumo_diario_kg', trim_scale(d.consumo_diario_kg))
          from public.v_dias_alimento d
         where d.centro_id = p_centro
      ),
      'vacunas_pendientes', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'parvada_id', k.parvada_id, 'parvada_codigo', k.parvada_codigo, 'vacuna', k.vacuna, 'nombre', k.nombre,
                 'fecha_programada', k.fecha_programada, 'fecha_efectiva', k.fecha_efectiva,
                 'aplazada_motivo', k.aplazada_motivo, 'estado', k.estado
               ) order by k.fecha_efectiva, k.parvada_codigo, k.vacuna, k.semana_edad), '[]'::jsonb)
          from por_vacunar k
      )
    )
  )
    from public.centros ce
    cross join semana s
    cross join tiene t
   where ce.id = p_centro;
$$;

comment on function public.contenido_informe(uuid, date) is
  'Informe semanal de un centro en un corte, como JSON. Interna: ve todo el centro sin revisar permisos; se lee con informe_semanal().';

-- -----------------------------------------------------------------------------
-- Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on function
  public.corte_informe(date), public.puedo_ver_informe(uuid), public.aves_de_parvada_al(uuid, date),
  public.etiqueta_de_opcion(uuid, integer, text, text), public.contenido_informe(uuid, date)
  from public, anon, authenticated;
grant execute on function public.corte_informe(date), public.puedo_ver_informe(uuid) to authenticated, service_role;
