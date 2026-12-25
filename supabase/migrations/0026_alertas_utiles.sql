-- =============================================================================
-- MurlotApp · 0026_alertas_utiles.sql
-- Alertas que avisan cuando algo cambió (RF-MAN-04, RF-ADM-04): caída de postura
-- contra los días anteriores de la misma parvada, mínimo de aves muertas para
-- parvadas chicas y límites que se pueden apagar en un centro.
--
-- Decisiones (SUPUESTO, por definir con el MVZ):
-- - La caída se mide contra el promedio de los 7 días de calendario anteriores,
--   con al menos 3 días de bitácora. El promedio vuelve a empezar cuando las
--   hembras presentes suben de golpe (más de 5 % y al menos 10 aves): ya no es el
--   mismo grupo de aves. El salto cubre entradas, juntas y conteos.
-- - Una caída que sigue avisa cada día hasta que el promedio baja.
-- - Esta migración no calla nada de lo que hoy avisa: ningún límite existente se
--   apaga y el mínimo de aves queda en 0 en todos.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Indicador nuevo
-- -----------------------------------------------------------------------------

create or replace function public.direccion_indicador(indicador text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case indicador
    when 'mortalidad_diaria' then 'mayor'
    when 'postura_minima' then 'menor'
    when 'caida_postura' then 'mayor'
    when 'nacimiento_minimo' then 'menor'
    when 'dias_alimento_minimo' then 'menor'
    when 'falta_captura' then 'mayor_igual'
  end;
$$;

create or replace function public.roles_aviso_indicador(indicador text)
returns public.rol_app[]
language sql
immutable
set search_path = ''
as $$
  select case indicador
    when 'mortalidad_diaria' then array['mvz', 'direccion', 'responsable_centro']
    when 'postura_minima' then array['mvz', 'direccion', 'responsable_centro']
    when 'caida_postura' then array['mvz', 'direccion', 'responsable_centro']
    when 'nacimiento_minimo' then array['mvz', 'direccion', 'responsable_centro']
    when 'dias_alimento_minimo' then array['compras', 'direccion', 'responsable_centro']
    when 'falta_captura' then array['responsable_centro', 'direccion']
    else array[]::text[]
  end::public.rol_app[];
$$;

revoke all on function public.direccion_indicador(text), public.roles_aviso_indicador(text) from public, anon;
grant execute on function public.direccion_indicador(text), public.roles_aviso_indicador(text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Umbrales: apagar y mínimo de aves
-- -----------------------------------------------------------------------------

-- Las políticas y los permisos de la tabla (0008) cubren las columnas nuevas: los
-- cambian el MVZ de red y admin_app; los ve el personal interno.
alter table public.umbrales_alerta
  add column apagado boolean not null default false,
  add column minimo_aves integer not null default 0 check (minimo_aves >= 0);

comment on column public.umbrales_alerta.apagado is
  'Aquí no se avisa, y tampoco se usa el límite de la red. Con activo = false, en cambio, el renglón no cuenta y manda el siguiente.';
comment on column public.umbrales_alerta.minimo_aves is
  'Mortalidad: además del porcentaje, cuántas aves muertas en 3 días hacen falta para avisar. 0 = desde la primera.';

-- SUPUESTO: aviso a 10 puntos, por definir con el MVZ. La crítica nace apagada, con
-- un valor que no se alcanza, hasta que el MVZ la fije.
insert into public.umbrales_alerta (indicador, etapa, severidad, valor, apagado, notas) values
  ('caida_postura', null, 'aviso', 10, false,
   'Provisional, por definir con el MVZ. Puntos que baja la postura contra el promedio de los 7 días anteriores.'),
  ('caida_postura', null, 'critica', 100, true,
   'Apagada hasta que el MVZ la fije. Puntos que baja la postura contra el promedio de los 7 días anteriores.');

-- Solo el texto: los valores no cambian.
update public.umbrales_alerta
   set notas = replace(notas, 'sobre huevos ingresados',
                       'sobre huevos que pasaron a nacedora (en los lotes que no tienen ese dato, sobre huevos ingresados)')
 where indicador = 'nacimiento_minimo' and por_definir
   and notas like '%sobre huevos ingresados%';

-- -----------------------------------------------------------------------------
-- 3. Vistas
-- -----------------------------------------------------------------------------

-- Igual que en 0008; agrega hembras al final (para juntar la postura de varias
-- parvadas según sus gallinas y para ver cuándo entraron aves).
create or replace view public.v_indicadores_parvada_dia with (security_invoker = true) as
with b as (
  select c.centro_id, c.parvada_id, c.fecha, c.codigo,
         case when c.codigo = 'R-01'
              then coalesce(public.numero_captura(c.datos -> 'hembras_presentes'), 0) + coalesce(public.numero_captura(c.datos -> 'machos_presentes'), 0)
              else public.numero_captura(c.datos -> 'hembras_presentes') end as aves,
         case when c.codigo = 'R-01'
              then coalesce(public.numero_captura(c.datos -> 'mortalidad_hembras'), 0) + coalesce(public.numero_captura(c.datos -> 'mortalidad_machos'), 0)
              else public.numero_captura(c.datos -> 'mortalidad') end as mortalidad,
         public.numero_captura(c.datos -> 'porcentaje_postura') as porcentaje_postura,
         public.numero_captura(c.datos -> 'alimento_kg') as alimento_kg,
         public.numero_captura(c.datos -> 'hembras_presentes') as hembras
    from public.v_capturas_rutina c
   where c.codigo in ('R-01', 'R-02') and c.parvada_id is not null
),
g as (
  select centro_id, parvada_id, fecha, max(codigo) as codigo, max(aves) as aves,
         sum(mortalidad) as mortalidad, round(avg(porcentaje_postura), 1) as porcentaje_postura,
         sum(alimento_kg) as alimento_kg, max(hembras) as hembras
    from b
   group by centro_id, parvada_id, fecha
)
select g.centro_id, g.parvada_id, pv.codigo as parvada_codigo, pv.etapa, g.fecha, g.codigo,
       g.aves, g.mortalidad,
       case when g.aves > 0 then round(100 * g.mortalidad / g.aves, 2) end as porcentaje_mortalidad,
       g.porcentaje_postura, g.alimento_kg, g.hembras
  from g
  join public.parvadas pv on pv.id = g.parvada_id;

-- Cada día de una parvada contra sus días anteriores. Va aparte y acotada a 22 días
-- (los 14 de las alertas, los 7 del promedio y el de hoy) para no recorrer toda la
-- historia en cada consulta. Los renglones más viejos tienen su ventana incompleta:
-- las alertas solo usan los últimos 14 días. Las ventanas son de días de calendario.
create or replace view public.v_tendencia_parvada with (security_invoker = true) as
with dia as (
  select i.centro_id, i.parvada_id, i.fecha, i.mortalidad, i.hembras,
         case when i.codigo = 'R-01' then i.porcentaje_postura end as postura,
         lag(i.hembras) over (partition by i.centro_id, i.parvada_id order by i.fecha) as hembras_antes
    from public.v_indicadores_parvada_dia i
   where i.fecha >= public.hoy_mx() - 22
),
grupo as (
  select d.*,
         -- SUPUESTO: más de 5 % y al menos 10 aves más que en la bitácora anterior.
         count(*) filter (where d.hembras > d.hembras_antes * 1.05 and d.hembras - d.hembras_antes >= 10)
           over (partition by d.centro_id, d.parvada_id order by d.fecha) as tanda
    from dia d
),
ventana as (
  select g.centro_id, g.parvada_id, g.fecha, g.postura,
         sum(g.mortalidad) over (
           partition by g.centro_id, g.parvada_id order by g.fecha
           range between interval '2 days' preceding and current row) as mortalidad_3d,
         round(avg(g.postura) over previos, 1) as postura_promedio_7d,
         (count(g.postura) over previos)::integer as dias_base
    from grupo g
  window previos as (
    partition by g.centro_id, g.parvada_id, g.tanda order by g.fecha
    range between interval '7 days' preceding and interval '1 day' preceding)
)
select v.centro_id, v.parvada_id, v.fecha, v.mortalidad_3d, v.postura_promedio_7d, v.dias_base,
       -- Positiva cuando baja. SUPUESTO: con menos de 3 días de base no se calcula.
       case when v.dias_base >= 3 then round(v.postura_promedio_7d - v.postura, 1) end as caida_postura
  from ventana v;

comment on view public.v_tendencia_parvada is
  'Cada día de una parvada contra sus días anteriores: muertes de 3 días y caída de postura contra el promedio de 7. Últimos 22 días.';

-- Alertas de los últimos 14 días. Cambia contra 0008: lee cada vista una sola vez,
-- agrega la caída de postura con su referencia, exige el mínimo de aves en la
-- mortalidad y respeta los límites apagados. Las claves son las mismas.
-- Por severidad manda el renglón activo más específico (centro y etapa, centro,
-- etapa, red); si está apagado no hay alerta y no se baja al siguiente.
create or replace view public.v_alertas with (security_invoker = true) as
with indicador_dia as materialized (
  select i.centro_id, i.parvada_id, i.parvada_codigo, i.etapa, i.fecha, i.codigo,
         i.porcentaje_mortalidad, i.porcentaje_postura
    from public.v_indicadores_parvada_dia i
   where i.fecha >= public.hoy_mx() - 14
),
tendencia as materialized (
  select t.centro_id, t.parvada_id, t.fecha, t.mortalidad_3d, t.postura_promedio_7d, t.caida_postura
    from public.v_tendencia_parvada t
   where t.fecha >= public.hoy_mx() - 14
),
parvada_dia as (
  select i.*, t.mortalidad_3d, t.postura_promedio_7d, t.caida_postura
    from indicador_dia i
    left join tendencia t on t.centro_id = i.centro_id and t.parvada_id = i.parvada_id and t.fecha = i.fecha
),
medicion as (
  select m.indicador, p.centro_id, p.parvada_id, p.parvada_codigo as lugar, p.etapa, p.fecha,
         m.valor, m.referencia, m.muertas, null::uuid as origen_id
    from parvada_dia p
   cross join lateral (values
     ('mortalidad_diaria'::text, p.porcentaje_mortalidad, null::numeric, coalesce(p.mortalidad_3d, 0)),
     ('postura_minima', case when p.codigo = 'R-01' then p.porcentaje_postura end, null, null),
     ('caida_postura', p.caida_postura, p.postura_promedio_7d, null)
   ) as m (indicador, valor, referencia, muertas)
   where m.valor is not null
  union all
  select 'nacimiento_minimo', l.centro_id, null, 'Lote del ' || to_char(coalesce(l.fecha_ingreso, l.fecha), 'DD/MM'),
         null, coalesce(l.fecha_eclosion, l.fecha), l.porcentaje_nacimiento, null, null, l.id
    from public.v_lotes_incubacion l
   where l.estado = 'eclosionado' and l.porcentaje_nacimiento is not null
     and coalesce(l.fecha_eclosion, l.fecha) >= public.hoy_mx() - 14
  union all
  select 'dias_alimento_minimo', d.centro_id, null, 'Alimento del centro', null, public.hoy_mx(),
         round(d.existencia_kg / d.consumo_diario_kg, 1), null, null, null::uuid
    from public.v_dias_alimento d
   where d.consumo_diario_kg > 0
),
cruzada as (
  select m.*,
         case when critica.pasa then 'critica' when aviso.pasa then 'aviso' end as severidad,
         case when critica.pasa then critica.valor else aviso.valor end as umbral,
         -- Provisional mientras falte confirmar alguno de los dos límites que se usan aquí.
         coalesce(critica.por_definir and not critica.apagado, false)
           or coalesce(aviso.por_definir and not aviso.apagado, false) as por_definir
    from medicion m
    left join lateral (
      select u.valor, u.por_definir, u.apagado,
             not u.apagado
             and case public.direccion_indicador(m.indicador) when 'mayor' then m.valor > u.valor when 'menor' then m.valor < u.valor end
             and (m.muertas is null or m.muertas >= u.minimo_aves) as pasa
        from public.umbrales_alerta u
       where u.activo and u.indicador = m.indicador and u.severidad = 'critica'
         and (u.centro_id is null or u.centro_id = m.centro_id)
         and (u.etapa is null or u.etapa = m.etapa)
       order by (u.centro_id is not null) desc, (u.etapa is not null) desc
       limit 1
    ) critica on true
    left join lateral (
      select u.valor, u.por_definir, u.apagado,
             not u.apagado
             and case public.direccion_indicador(m.indicador) when 'mayor' then m.valor > u.valor when 'menor' then m.valor < u.valor end
             and (m.muertas is null or m.muertas >= u.minimo_aves) as pasa
        from public.umbrales_alerta u
       where u.activo and u.indicador = m.indicador and u.severidad = 'aviso'
         and (u.centro_id is null or u.centro_id = m.centro_id)
         and (u.etapa is null or u.etapa = m.etapa)
       order by (u.centro_id is not null) desc, (u.etapa is not null) desc
       limit 1
    ) aviso on true
)
select c.indicador || ':' || coalesce(c.parvada_id, c.origen_id, c.centro_id)::text || ':' || to_char(c.fecha, 'YYYY-MM-DD') as clave,
       c.indicador, c.centro_id, c.parvada_id, c.lugar, c.etapa, c.fecha, c.valor,
       c.umbral, c.severidad, c.por_definir,
       public.roles_aviso_indicador(c.indicador) as roles_aviso,
       coalesce(a.estado, 'abierta') as estado, a.accion, a.atendida_por, a.atendida_en,
       c.referencia
  from cruzada c
  left join public.alertas_atencion a
    on a.clave = c.indicador || ':' || coalesce(c.parvada_id, c.origen_id, c.centro_id)::text || ':' || to_char(c.fecha, 'YYYY-MM-DD')
 where c.severidad is not null;

revoke all on table public.v_indicadores_parvada_dia, public.v_tendencia_parvada, public.v_alertas from public, anon, authenticated;
grant select on table public.v_indicadores_parvada_dia, public.v_tendencia_parvada, public.v_alertas to authenticated, service_role;
