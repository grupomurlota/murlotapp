-- =============================================================================
-- MurlotApp · 0008_mando.sql
-- Bloque 4. Mando básico: umbrales de alerta (RF-ADM-04), alertas por umbral
-- (RF-MAN-04) y su atención, y capturas hechas por centro y día (base del
-- cumplimiento, RF-MAN-02).
--
-- Decisiones (SUPUESTO, ver docs/AVANCE.md):
-- - Las alertas son una VISTA (v_alertas) sobre las capturas y los umbrales:
--   no hace falta un proceso programado que las genere, cambian en cuanto
--   cambia un umbral y no se duplican. Lo que sí se guarda es su atención
--   (alertas_atencion), con una clave estable por indicador, lugar y fecha.
-- - Las rutinas esperadas de cada día no viven en la base (las tareas se crean
--   al capturar): el cumplimiento y la alerta de «falta de captura» los calcula
--   el Mando con el mismo motor que la pantalla Hoy (src/lib/routines/tareas.ts).
-- - Todos los umbrales de este archivo son PROVISIONALES, «por definir con el
--   MVZ» (P-035): se editan en Mando → Administración → Umbrales.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Indicadores
-- -----------------------------------------------------------------------------

-- Indicadores con alerta. «mayor»: alerta si el valor pasa el umbral;
-- «menor»: alerta si queda por debajo.
create or replace function public.direccion_indicador(indicador text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case indicador
    when 'mortalidad_diaria' then 'mayor'
    when 'postura_minima' then 'menor'
    when 'nacimiento_minimo' then 'menor'
    when 'dias_alimento_minimo' then 'menor'
    when 'falta_captura' then 'mayor_igual'
  end;
$$;

-- A quién le toca cada alerta (RF-MAN-04: «aviso al rol que corresponde»).
-- SUPUESTO: en el piloto el aviso es la bandeja de Mando y Hoy; WhatsApp y
-- correo llegan después del piloto.
create or replace function public.roles_aviso_indicador(indicador text)
returns public.rol_app[]
language sql
immutable
set search_path = ''
as $$
  select case indicador
    when 'mortalidad_diaria' then array['mvz', 'direccion', 'responsable_centro']
    when 'postura_minima' then array['mvz', 'direccion', 'responsable_centro']
    when 'nacimiento_minimo' then array['mvz', 'direccion', 'responsable_centro']
    when 'dias_alimento_minimo' then array['compras', 'direccion', 'responsable_centro']
    when 'falta_captura' then array['responsable_centro', 'direccion']
    else array[]::text[]
  end::public.rol_app[];
$$;

-- -----------------------------------------------------------------------------
-- 2. Umbrales de alerta (RF-ADM-04)
-- -----------------------------------------------------------------------------

create table public.umbrales_alerta (
  id               uuid primary key default gen_random_uuid(),
  indicador        text not null check (public.direccion_indicador(indicador) is not null),
  -- Nulo = todas las etapas. Solo aplica a indicadores por parvada.
  etapa            public.etapa_parvada,
  -- Nulo = toda la red.
  centro_id        uuid references public.centros (id) on delete restrict,
  severidad        text not null check (severidad in ('aviso', 'critica')),
  valor            numeric not null check (valor >= 0),
  -- true mientras el MVZ no lo confirme (se muestra «por definir con el MVZ»).
  por_definir      boolean not null default true,
  activo           boolean not null default true,
  notas            text,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid
);

comment on table public.umbrales_alerta is
  'Límites de alerta por indicador, etapa y centro (RF-ADM-04). Provisionales hasta que el MVZ los fije (P-035).';

-- Un solo umbral por indicador, etapa, centro y severidad (nulos iguales: PostgreSQL 15+).
create unique index umbrales_alerta_unico on public.umbrales_alerta
  (indicador, etapa, centro_id, severidad) nulls not distinct;

create trigger umbrales_alerta_columnas_comunes before insert or update on public.umbrales_alerta
  for each row execute function public.fijar_columnas_comunes();
create trigger umbrales_alerta_auditar after insert or update or delete on public.umbrales_alerta
  for each row execute function public.auditar();

alter table public.umbrales_alerta enable row level security;

-- Los ve el personal interno; los editan el MVZ (de red) y admin_app. Nunca se
-- borran: se desactivan.
create policy umbrales_alerta_ver on public.umbrales_alerta
  for select to authenticated using (public.es_personal_interno());
create policy umbrales_alerta_crear on public.umbrales_alerta
  for insert to authenticated
  with check (public.tengo_rol_de_red(array['mvz']::public.rol_app[]) or public.es_admin_app());
create policy umbrales_alerta_editar on public.umbrales_alerta
  for update to authenticated
  using (public.tengo_rol_de_red(array['mvz']::public.rol_app[]) or public.es_admin_app())
  with check (public.tengo_rol_de_red(array['mvz']::public.rol_app[]) or public.es_admin_app());

revoke all on table public.umbrales_alerta from public, anon, authenticated;
grant select, insert, update on public.umbrales_alerta to authenticated;
grant all on public.umbrales_alerta to service_role;

-- Valores provisionales (SUPUESTO, por definir con el MVZ).
insert into public.umbrales_alerta (indicador, etapa, severidad, valor, notas) values
  ('mortalidad_diaria', null, 'aviso', 0.3, 'Provisional, por definir con el MVZ. % de aves muertas en el día.'),
  ('mortalidad_diaria', null, 'critica', 1, 'Provisional, por definir con el MVZ. % de aves muertas en el día.'),
  ('postura_minima', 'reproductora', 'aviso', 60, 'Provisional, por definir con el MVZ. % de postura del día.'),
  ('postura_minima', 'reproductora', 'critica', 45, 'Provisional, por definir con el MVZ. % de postura del día.'),
  ('nacimiento_minimo', null, 'aviso', 75, 'Provisional, por definir con el MVZ. % de nacidos vivos sobre huevos ingresados.'),
  ('nacimiento_minimo', null, 'critica', 65, 'Provisional, por definir con el MVZ. % de nacidos vivos sobre huevos ingresados.'),
  ('dias_alimento_minimo', null, 'aviso', 7, 'Provisional, por definir con el MVZ y Compras. Días de alimento que quedan.'),
  ('dias_alimento_minimo', null, 'critica', 3, 'Provisional, por definir con el MVZ y Compras. Días de alimento que quedan.'),
  ('falta_captura', null, 'aviso', 1, 'Provisional. Rutinas de ayer sin capturar.'),
  ('falta_captura', null, 'critica', 3, 'Provisional. Rutinas de ayer sin capturar.');

-- -----------------------------------------------------------------------------
-- 3. Atención de alertas
-- -----------------------------------------------------------------------------

create table public.alertas_atencion (
  -- Clave estable: «indicador:lugar:AAAA-MM-DD» (lugar = parvada, lote o centro).
  clave            text primary key check (clave ~ '^[a-z_]+:[0-9a-f-]{36}:\d{4}-\d{2}-\d{2}$'),
  centro_id        uuid not null references public.centros (id) on delete restrict,
  indicador        text not null check (public.direccion_indicador(indicador) is not null),
  estado           text not null check (estado in ('atendida', 'cerrada')),
  accion           text not null check (length(trim(accion)) > 0),
  atendida_por     uuid references public.personas (id) on delete restrict default auth.uid(),
  atendida_en      timestamptz not null default now(),
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid
);

comment on table public.alertas_atencion is
  'Quién atendió una alerta, qué hizo y si se cerró (RF-MAN-04). La alerta misma es la vista v_alertas.';

create index alertas_atencion_centro_idx on public.alertas_atencion (centro_id);

create trigger alertas_atencion_columnas_comunes before insert or update on public.alertas_atencion
  for each row execute function public.fijar_columnas_comunes();
create trigger alertas_atencion_auditar after insert or update or delete on public.alertas_atencion
  for each row execute function public.auditar();

alter table public.alertas_atencion enable row level security;

create policy alertas_atencion_ver on public.alertas_atencion
  for select to authenticated
  using (public.es_personal_interno() and public.puedo_ver_centro(centro_id));
-- Atienden: responsable del centro, MVZ y dirección (de red o del centro).
create policy alertas_atencion_crear on public.alertas_atencion
  for insert to authenticated
  with check (
    public.tengo_rol_en_centro(centro_id, array['responsable_centro', 'mvz', 'direccion']::public.rol_app[])
    and atendida_por = (select auth.uid())
  );
create policy alertas_atencion_editar on public.alertas_atencion
  for update to authenticated
  using (public.tengo_rol_en_centro(centro_id, array['responsable_centro', 'mvz', 'direccion']::public.rol_app[]))
  with check (public.tengo_rol_en_centro(centro_id, array['responsable_centro', 'mvz', 'direccion']::public.rol_app[]));

revoke all on table public.alertas_atencion from public, anon, authenticated;
grant select, insert, update on public.alertas_atencion to authenticated;
grant all on public.alertas_atencion to service_role;

-- -----------------------------------------------------------------------------
-- 4. Vistas
-- -----------------------------------------------------------------------------

-- Indicadores del día por parvada (R-01, R-02). Si hubiera dos bitácoras de la
-- misma parvada y día, se suman las muertes y se toman las aves mayores.
create view public.v_indicadores_parvada_dia with (security_invoker = true) as
with b as (
  select c.centro_id, c.parvada_id, c.fecha, c.codigo,
         case when c.codigo = 'R-01'
              then coalesce(public.numero_captura(c.datos -> 'hembras_presentes'), 0) + coalesce(public.numero_captura(c.datos -> 'machos_presentes'), 0)
              else public.numero_captura(c.datos -> 'hembras_presentes') end as aves,
         case when c.codigo = 'R-01'
              then coalesce(public.numero_captura(c.datos -> 'mortalidad_hembras'), 0) + coalesce(public.numero_captura(c.datos -> 'mortalidad_machos'), 0)
              else public.numero_captura(c.datos -> 'mortalidad') end as mortalidad,
         public.numero_captura(c.datos -> 'porcentaje_postura') as porcentaje_postura,
         public.numero_captura(c.datos -> 'alimento_kg') as alimento_kg
    from public.v_capturas_rutina c
   where c.codigo in ('R-01', 'R-02') and c.parvada_id is not null
),
g as (
  select centro_id, parvada_id, fecha, max(codigo) as codigo, max(aves) as aves,
         sum(mortalidad) as mortalidad, round(avg(porcentaje_postura), 1) as porcentaje_postura,
         sum(alimento_kg) as alimento_kg
    from b
   group by centro_id, parvada_id, fecha
)
select g.centro_id, g.parvada_id, pv.codigo as parvada_codigo, pv.etapa, g.fecha, g.codigo,
       g.aves, g.mortalidad,
       case when g.aves > 0 then round(100 * g.mortalidad / g.aves, 2) end as porcentaje_mortalidad,
       g.porcentaje_postura, g.alimento_kg
  from g
  join public.parvadas pv on pv.id = g.parvada_id;

-- Capturas hechas por centro y día (lo que ya está en el servidor). El Mando
-- las compara con las rutinas esperadas para el cumplimiento.
create view public.v_cumplimiento_rutinas with (security_invoker = true) as
select centro_id, fecha,
       count(*) filter (where estado in ('enviada', 'revisada'))::integer as hechas,
       count(*) filter (where estado = 'omitida')::integer as omitidas,
       count(*) filter (where estado = 'borrador')::integer as en_borrador
  from public.tareas_rutina
 group by centro_id, fecha;

-- Alertas detectadas en los últimos 14 días (RF-MAN-04), con el umbral que
-- aplica (el más específico: centro y etapa, luego centro, luego etapa, luego
-- red), su severidad y su atención. La falta de captura la agrega el Mando.
create view public.v_alertas with (security_invoker = true) as
with medicion as (
  select 'mortalidad_diaria'::text as indicador, i.centro_id, i.parvada_id, i.parvada_codigo as lugar,
         i.etapa, i.fecha, i.porcentaje_mortalidad as valor, null::uuid as origen_id
    from public.v_indicadores_parvada_dia i
   where i.fecha >= public.hoy_mx() - 14 and i.porcentaje_mortalidad is not null
  union all
  select 'postura_minima', i.centro_id, i.parvada_id, i.parvada_codigo, i.etapa, i.fecha, i.porcentaje_postura, null::uuid
    from public.v_indicadores_parvada_dia i
   where i.fecha >= public.hoy_mx() - 14 and i.codigo = 'R-01' and i.porcentaje_postura is not null
  union all
  select 'nacimiento_minimo', l.centro_id, null, 'Lote del ' || to_char(coalesce(l.fecha_ingreso, l.fecha), 'DD/MM'),
         null, coalesce(l.fecha_eclosion, l.fecha), l.porcentaje_nacimiento, l.id
    from public.v_lotes_incubacion l
   where l.estado = 'eclosionado' and l.porcentaje_nacimiento is not null
     and coalesce(l.fecha_eclosion, l.fecha) >= public.hoy_mx() - 14
  union all
  select 'dias_alimento_minimo', d.centro_id, null, 'Alimento del centro', null, public.hoy_mx(),
         round(d.existencia_kg / d.consumo_diario_kg, 1), null::uuid
    from public.v_dias_alimento d
   where d.consumo_diario_kg > 0
),
evaluada as (
  select m.*,
         (select u.valor from public.umbrales_alerta u
           where u.activo and u.indicador = m.indicador and u.severidad = 'critica'
             and (u.centro_id is null or u.centro_id = m.centro_id)
             and (u.etapa is null or u.etapa = m.etapa)
           order by (u.centro_id is not null) desc, (u.etapa is not null) desc limit 1) as umbral_critica,
         (select u.valor from public.umbrales_alerta u
           where u.activo and u.indicador = m.indicador and u.severidad = 'aviso'
             and (u.centro_id is null or u.centro_id = m.centro_id)
             and (u.etapa is null or u.etapa = m.etapa)
           order by (u.centro_id is not null) desc, (u.etapa is not null) desc limit 1) as umbral_aviso,
         (select bool_or(u.por_definir) from public.umbrales_alerta u
           where u.activo and u.indicador = m.indicador
             and (u.centro_id is null or u.centro_id = m.centro_id)
             and (u.etapa is null or u.etapa = m.etapa)) as por_definir
    from medicion m
),
cruzada as (
  select e.*,
         case
           when public.direccion_indicador(e.indicador) = 'mayor' and e.umbral_critica is not null and e.valor > e.umbral_critica then 'critica'
           when public.direccion_indicador(e.indicador) = 'menor' and e.umbral_critica is not null and e.valor < e.umbral_critica then 'critica'
           when public.direccion_indicador(e.indicador) = 'mayor' and e.umbral_aviso is not null and e.valor > e.umbral_aviso then 'aviso'
           when public.direccion_indicador(e.indicador) = 'menor' and e.umbral_aviso is not null and e.valor < e.umbral_aviso then 'aviso'
         end as severidad
    from evaluada e
)
select c.indicador || ':' || coalesce(c.parvada_id, c.origen_id, c.centro_id)::text || ':' || to_char(c.fecha, 'YYYY-MM-DD') as clave,
       c.indicador, c.centro_id, c.parvada_id, c.lugar, c.etapa, c.fecha, c.valor,
       case c.severidad when 'critica' then c.umbral_critica else c.umbral_aviso end as umbral,
       c.severidad, coalesce(c.por_definir, true) as por_definir,
       public.roles_aviso_indicador(c.indicador) as roles_aviso,
       coalesce(a.estado, 'abierta') as estado, a.accion, a.atendida_por, a.atendida_en
  from cruzada c
  left join public.alertas_atencion a
    on a.clave = c.indicador || ':' || coalesce(c.parvada_id, c.origen_id, c.centro_id)::text || ':' || to_char(c.fecha, 'YYYY-MM-DD')
 where c.severidad is not null;

revoke all on public.v_indicadores_parvada_dia, public.v_cumplimiento_rutinas, public.v_alertas from public, anon;
grant select on public.v_indicadores_parvada_dia, public.v_cumplimiento_rutinas, public.v_alertas to authenticated;
grant select on public.v_indicadores_parvada_dia, public.v_cumplimiento_rutinas, public.v_alertas to service_role;

revoke all on function public.direccion_indicador(text) from public, anon;
revoke all on function public.roles_aviso_indicador(text) from public, anon;
grant execute on function public.direccion_indicador(text) to authenticated, service_role;
grant execute on function public.roles_aviso_indicador(text) to authenticated, service_role;
