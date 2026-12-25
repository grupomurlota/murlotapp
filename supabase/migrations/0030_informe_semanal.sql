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

-- Lo que dice el informe de un centro en un corte. Interna: no revisa permisos.
--   semana: hechos con fecha; con los mismos datos da siempre lo mismo.
--   Un dato que nadie capturó va nulo, nunca en cero.
--
-- SUPUESTO: postura = huevo total entre hembras presentes, sumando los días de la semana
-- que traen los dos datos; incubable = primera incubable entre huevo total.
-- SUPUESTO: cada parvada sale en el área donde está hoy.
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
  )
  select jsonb_build_object(
    'version', 1,
    'centro', jsonb_build_object('id', ce.id, 'codigo', ce.codigo, 'nombre', ce.nombre),
    'corte', p_corte, 'desde', s.desde, 'hasta', s.hasta,
    'semana_iso', extract(week from s.hasta)::integer,
    'calculado_en', now(),
    'semana', jsonb_build_object(
      'areas', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'area_id', a.id, 'nombre', a.nombre, 'modulo', a.modulo, 'tipo_area', a.tipo_area,
                 'parvadas', coalesce((select p.filas from parvada_json p where p.area_id is not distinct from a.id), '[]'::jsonb),
                 'huevo_area', ra.huevo, 'huevo_area_anterior', rp.huevo,
                 'dias_huevo_area', coalesce(ra.dias, 0), 'dias_huevo_area_anterior', coalesce(rp.dias, 0)
               ) order by a.id is null, a.nombre, a.id), '[]'::jsonb)
          from area a
          left join recoleccion ra on ra.area_id is not distinct from a.id and ra.actual
          left join recoleccion rp on rp.area_id is not distinct from a.id and not rp.actual
      )
    )
  )
    from public.centros ce
    cross join semana s
   where ce.id = p_centro;
$$;

comment on function public.contenido_informe(uuid, date) is
  'Informe semanal de un centro en un corte, como JSON. Interna: ve todo el centro sin revisar permisos; se lee con informe_semanal().';

-- -----------------------------------------------------------------------------
-- Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on function
  public.corte_informe(date), public.puedo_ver_informe(uuid), public.aves_de_parvada_al(uuid, date),
  public.contenido_informe(uuid, date)
  from public, anon, authenticated;
grant execute on function public.corte_informe(date), public.puedo_ver_informe(uuid) to authenticated, service_role;
