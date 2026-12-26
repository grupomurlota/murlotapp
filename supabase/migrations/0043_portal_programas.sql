-- =============================================================================
-- MurlotApp · 0043_portal_programas.sql
-- Programas de gobiernos y fundaciones, y «Mi programa» en el portal (RF-POR-11, RF-POR-01, RF-MAN-07).
--   - programas, beneficiarios, capacitaciones_programa y documentos_programa.
--   - Bucket privado «programas»: los PDF, uno por versión, en <programa>/<documento>/<versión>.pdf.
--   - avance_programas() y seguimiento_de_la_red(): el avance, para los roles de red.
--   - portal_mi_programa(): lo que el cliente ve de sus programas, siempre en conteos.
--   - portal_mi_granja() (0037): a un gobierno o una fundación le contesta una lista vacía.
-- Leen los roles de red. Escriben Comercial y Administrador de la app; el MVZ, además, capacitaciones, y
-- Dirección, además, documentos. Todo pide un aviso de privacidad publicado.
--
-- Decisiones (SUPUESTO):
--   - De un beneficiario se guarda su clave del padrón, su municipio y su granja. Nada más.
--   - En el portal, los municipios con menos de 3 beneficiarios van juntos, y las granjas con aves a los 6 y
--     12 meses solo salen con 5 medidas o más. Sus aves, solo si las suman 5 granjas o más. El equipo ve todo.
--   - Un beneficiario dado de baja no cuenta en nada.
--   - Las visitas y capacitaciones con fecha posterior a hoy no cuentan.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------

create table public.programas (
  id                   uuid primary key default gen_random_uuid(),
  organizacion_id      uuid not null references public.organizaciones (id) on delete restrict,
  nombre               text not null check (length(btrim(nombre, E' \t\r\n')) between 1 and 200),
  -- Número o referencia del convenio.
  convenio             text check (length(convenio) <= 200),
  inicio               date not null check (isfinite(inicio)),
  fin                  date check (isfinite(fin)),
  estado               text not null default 'activo' check (estado in ('activo', 'cerrado')),
  meta_granjas         integer check (meta_granjas > 0),
  meta_aves            integer check (meta_aves > 0),
  meta_capacitaciones  integer check (meta_capacitaciones > 0),
  creado_en            timestamptz not null default now(),
  creado_por           uuid default auth.uid(),
  actualizado_en       timestamptz not null default now(),
  actualizado_por      uuid,
  constraint programas_fechas check (fin >= inicio)
);

comment on table public.programas is
  'Programas de un gobierno o una fundación, con sus metas (RF-POR-11). No cambian de organización.';

create index programas_organizacion_idx on public.programas (organizacion_id);

create table public.beneficiarios (
  id               uuid primary key default gen_random_uuid(),
  programa_id      uuid not null references public.programas (id) on delete restrict,
  -- La del padrón del programa. Sin espacios ni arroba: no es un nombre ni un correo.
  clave            text not null check (clave ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$'),
  municipio        text not null check (length(btrim(municipio, E' \t\r\n')) between 1 and 200),
  -- Puede ser de cualquier organización de cliente.
  granja_id        uuid references public.granjas_cliente (id) on delete restrict,
  baja_en          timestamptz,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  constraint beneficiarios_granja unique (programa_id, granja_id)
);

comment on table public.beneficiarios is
  'Beneficiarios de cada programa: clave del padrón, municipio y granja, sin datos personales. El cliente solo recibe conteos.';

create unique index beneficiarios_clave on public.beneficiarios (programa_id, lower(clave));
create index beneficiarios_granja_idx on public.beneficiarios (granja_id);

create table public.capacitaciones_programa (
  id               uuid primary key default gen_random_uuid(),
  programa_id      uuid not null references public.programas (id) on delete restrict,
  fecha            date not null check (isfinite(fecha) and fecha <= public.hoy_mx()),
  tema             text not null check (length(btrim(tema, E' \t\r\n')) between 1 and 200),
  municipio        text check (length(municipio) <= 200),
  asistentes       integer not null check (asistentes > 0),
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid
);

comment on table public.capacitaciones_programa is 'Capacitaciones de un programa y cuántas personas asistieron. Las lee el cliente.';

create index capacitaciones_programa_programa_idx on public.capacitaciones_programa (programa_id, fecha);

create table public.documentos_programa (
  id               uuid primary key default gen_random_uuid(),
  programa_id      uuid not null references public.programas (id) on delete restrict,
  titulo           text not null check (length(btrim(titulo, E' \t\r\n')) between 1 and 200),
  tipo             text not null check (tipo in ('convenio', 'informe', 'constancia', 'otro')),
  version          integer not null default 1 check (version between 1 and 999999),
  archivo          text not null,
  -- Sin fecha es un borrador.
  publicado_en     timestamptz,
  retirado_en      timestamptz,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  -- El archivo es siempre el de su programa, su documento y su versión vigente.
  constraint documentos_programa_archivo
    check (archivo = programa_id::text || '/' || id::text || '/' || version::text || '.pdf')
);

comment on table public.documentos_programa is
  'Documentos de un programa. Publicado: con publicado_en y sin retirado_en. El cliente los recibe por portal_mi_programa().';

create index documentos_programa_programa_idx on public.documentos_programa (programa_id);

create function public.programa_no_cambia_de_organizacion()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Un programa no cambia de organización.' using errcode = '22023';
end;
$$;

create trigger programas_organizacion before update on public.programas
  for each row when (new.organizacion_id is distinct from old.organizacion_id)
  execute function public.programa_no_cambia_de_organizacion();
create trigger programas_columnas_comunes before insert or update on public.programas
  for each row execute function public.fijar_columnas_comunes();
create trigger programas_auditar after insert or update or delete on public.programas
  for each row execute function public.auditar();
create trigger beneficiarios_columnas_comunes before insert or update on public.beneficiarios
  for each row execute function public.fijar_columnas_comunes();
create trigger beneficiarios_auditar after insert or update or delete on public.beneficiarios
  for each row execute function public.auditar();
create trigger capacitaciones_programa_columnas_comunes before insert or update on public.capacitaciones_programa
  for each row execute function public.fijar_columnas_comunes();
create trigger capacitaciones_programa_auditar after insert or update or delete on public.capacitaciones_programa
  for each row execute function public.auditar();
create trigger documentos_programa_columnas_comunes before insert or update on public.documentos_programa
  for each row execute function public.fijar_columnas_comunes();
-- Las mismas reglas de fecha y versión que la Biblioteca (0038).
create trigger documentos_programa_fechas before insert or update on public.documentos_programa
  for each row execute function public.fechar_documento_biblioteca();
create trigger documentos_programa_auditar after insert or update or delete on public.documentos_programa
  for each row execute function public.auditar();

-- -----------------------------------------------------------------------------
-- 2. Permisos por fila. Quienes escriben aquí son roles de red: ven los avisos y las organizaciones.
-- -----------------------------------------------------------------------------

alter table public.programas enable row level security;
alter table public.beneficiarios enable row level security;
alter table public.capacitaciones_programa enable row level security;
alter table public.documentos_programa enable row level security;

create policy programas_ver on public.programas
  for select to authenticated using ((select public.veo_toda_la_red()));
create policy programas_crear on public.programas
  for insert to authenticated
  with check (
    (select public.tengo_rol_de_red(array['comercial', 'admin_app']::public.rol_app[]))
    and exists (select 1 from public.avisos_privacidad)
    and exists (select 1 from public.organizaciones o where o.id = organizacion_id and o.tipo in ('gobierno', 'fundacion'))
  );
create policy programas_editar on public.programas
  for update to authenticated
  using ((select public.tengo_rol_de_red(array['comercial', 'admin_app']::public.rol_app[])))
  with check (
    (select public.tengo_rol_de_red(array['comercial', 'admin_app']::public.rol_app[]))
    and exists (select 1 from public.avisos_privacidad)
  );

create policy beneficiarios_ver on public.beneficiarios
  for select to authenticated using ((select public.veo_toda_la_red()));
create policy beneficiarios_crear on public.beneficiarios
  for insert to authenticated
  with check (
    (select public.tengo_rol_de_red(array['comercial', 'admin_app']::public.rol_app[]))
    and exists (select 1 from public.avisos_privacidad)
  );
create policy beneficiarios_editar on public.beneficiarios
  for update to authenticated
  using ((select public.tengo_rol_de_red(array['comercial', 'admin_app']::public.rol_app[])))
  with check (
    (select public.tengo_rol_de_red(array['comercial', 'admin_app']::public.rol_app[]))
    and exists (select 1 from public.avisos_privacidad)
  );

create policy capacitaciones_programa_ver on public.capacitaciones_programa
  for select to authenticated using ((select public.veo_toda_la_red()));
create policy capacitaciones_programa_crear on public.capacitaciones_programa
  for insert to authenticated
  with check (
    (select public.tengo_rol_de_red(array['comercial', 'mvz', 'admin_app']::public.rol_app[]))
    and exists (select 1 from public.avisos_privacidad)
  );
create policy capacitaciones_programa_editar on public.capacitaciones_programa
  for update to authenticated
  using ((select public.tengo_rol_de_red(array['comercial', 'mvz', 'admin_app']::public.rol_app[])))
  with check (
    (select public.tengo_rol_de_red(array['comercial', 'mvz', 'admin_app']::public.rol_app[]))
    and exists (select 1 from public.avisos_privacidad)
  );

create policy documentos_programa_ver on public.documentos_programa
  for select to authenticated using ((select public.veo_toda_la_red()));
create policy documentos_programa_crear on public.documentos_programa
  for insert to authenticated
  with check (
    (select public.tengo_rol_de_red(array['direccion', 'comercial', 'admin_app']::public.rol_app[]))
    and exists (select 1 from public.avisos_privacidad)
  );
create policy documentos_programa_editar on public.documentos_programa
  for update to authenticated
  using ((select public.tengo_rol_de_red(array['direccion', 'comercial', 'admin_app']::public.rol_app[])))
  with check (
    (select public.tengo_rol_de_red(array['direccion', 'comercial', 'admin_app']::public.rol_app[]))
    and exists (select 1 from public.avisos_privacidad)
  );

-- -----------------------------------------------------------------------------
-- 3. Cifras. No revisan quién pregunta: uso interno.
-- -----------------------------------------------------------------------------

-- {cumplen, medidas, activas, granjas_con_aves, aves_vivas, aves_entregadas}: cuántas granjas siguen con aves a
-- los p_meses de su entrega, de las que ya los cumplieron. Para cada una:
--   1. la visita con aves contadas más cercana a esa fecha, de 1 mes antes a 2 después: activa si había aves;
--   2. si no hay, una visita posterior con aves: activa, pero sin contar sus aves;
--   3. si no hay y la granja está inactiva: medida y no activa;
--   4. si no, no está medida.
-- Las aves suman solo granjas del caso 1 que dicen cuántas se entregaron: son granjas_con_aves.
create function public.medicion_de_granjas(p_granjas uuid[], p_meses integer)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with cumplida as (
    select g.id, g.aves_entregadas, g.estado_granja, f.objetivo
      from public.granjas_cliente g
      cross join lateral (select (g.fecha_entrega + make_interval(months => p_meses))::date as objetivo) f
     where g.id = any (p_granjas) and f.objetivo <= public.hoy_mx()
  ), medida as (
    select c.aves_entregadas, v.aves_vivas,
           case
             when v.aves_vivas is not null then v.aves_vivas > 0
             when exists (
               select 1
                 from public.seguimientos_granja s
                where s.granja_id = c.id and s.tipo = 'visita' and s.aves_vivas > 0
                  and s.fecha > c.objetivo and s.fecha <= public.hoy_mx()
             ) then true
             when c.estado_granja = 'inactiva' then false
           end as activa
      from cumplida c
      left join lateral (
        select s.aves_vivas
          from public.seguimientos_granja s
         where s.granja_id = c.id and s.tipo = 'visita' and s.aves_vivas is not null
           and s.fecha between c.objetivo - interval '1 month' and c.objetivo + interval '2 months'
           and s.fecha <= public.hoy_mx()
         -- A la misma distancia, la más reciente.
         order by abs(s.fecha - c.objetivo), s.fecha desc, s.creado_en desc, s.id
         limit 1
      ) v on true
  )
  select jsonb_build_object(
    'cumplen', count(*),
    'medidas', count(activa),
    'activas', count(*) filter (where activa),
    'granjas_con_aves', count(*) filter (where aves_vivas is not null and aves_entregadas is not null),
    'aves_vivas', coalesce(sum(aves_vivas) filter (where aves_entregadas is not null), 0),
    'aves_entregadas', coalesce(sum(aves_entregadas) filter (where aves_vivas is not null), 0)
  )
    from medida;
$$;

-- El avance de un programa, sin juntar ni ocultar. Entregada: la granja de un beneficiario sin baja, con
-- fecha de entrega de hoy o antes. Las visitas cuentan desde el inicio del programa.
create function public.cifras_de_programa(p_programa uuid)
returns table (avance jsonb, municipios jsonb, meses_6 jsonb, meses_12 jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  with vigente as (
    select btrim(b.municipio, E' \t\r\n') as municipio, b.granja_id, g.aves_entregadas,
           coalesce(g.fecha_entrega <= public.hoy_mx(), false) as entregada
      from public.beneficiarios b
      left join public.granjas_cliente g on g.id = b.granja_id
     where b.programa_id = p_programa and b.baja_en is null
  ), visita as (
    select s.granja_id
      from public.programas p
      join public.seguimientos_granja s on s.tipo = 'visita' and s.fecha between p.inicio and public.hoy_mx()
     where p.id = p_programa and s.granja_id in (select v.granja_id from vigente v)
  ), capacitacion as (
    select c.asistentes from public.capacitaciones_programa c where c.programa_id = p_programa
  ), granjas as (
    select coalesce(array_agg(v.granja_id) filter (where v.granja_id is not null), '{}') as ids from vigente v
  )
  select
    jsonb_build_object(
      'beneficiarios', (select count(*) from vigente),
      'granjas_entregadas', (select count(*) from vigente where entregada),
      'aves_entregadas', (select coalesce(sum(aves_entregadas), 0) from vigente where entregada),
      'granjas_visitadas', (select count(distinct granja_id) from visita),
      'visitas', (select count(*) from visita),
      'capacitaciones', (select count(*) from capacitacion),
      'asistentes', (select coalesce(sum(asistentes), 0) from capacitacion)
    ),
    -- El mismo municipio escrito con otras mayúsculas es uno solo.
    coalesce((
      select jsonb_agg(jsonb_build_object('municipio', m.municipio, 'beneficiarios', m.beneficiarios, 'granjas_entregadas', m.entregadas) order by m.municipio)
        from (
          select min(municipio) as municipio, count(*) as beneficiarios, count(*) filter (where entregada) as entregadas
            from vigente group by lower(municipio)
        ) m
    ), '[]'::jsonb),
    public.medicion_de_granjas(g.ids, 6),
    public.medicion_de_granjas(g.ids, 12)
    from granjas g;
$$;

-- -----------------------------------------------------------------------------
-- 4. El equipo
-- -----------------------------------------------------------------------------

-- [{id, organizacion_id, nombre, convenio, inicio, fin, estado, metas: {granjas, aves, capacitaciones},
--   avance: {beneficiarios, granjas_entregadas, aves_entregadas, granjas_visitadas, visitas, capacitaciones, asistentes},
--   municipios: [{municipio, beneficiarios, granjas_entregadas}],
--   meses_6: {cumplen, medidas, activas, aves_vivas, aves_entregadas}, meses_12: igual}], primero los activos.
-- Sin programa, todos.
create function public.avance_programas(p_programa uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.veo_toda_la_red() then
    raise exception 'No tienes permiso para ver los programas.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id,
      'organizacion_id', p.organizacion_id,
      'nombre', p.nombre,
      'convenio', p.convenio,
      'inicio', p.inicio,
      'fin', p.fin,
      'estado', p.estado,
      'metas', jsonb_build_object('granjas', p.meta_granjas, 'aves', p.meta_aves, 'capacitaciones', p.meta_capacitaciones),
      'avance', c.avance,
      'municipios', c.municipios,
      'meses_6', c.meses_6 - 'granjas_con_aves',
      'meses_12', c.meses_12 - 'granjas_con_aves'
    ) order by p.estado, p.inicio desc, p.nombre, p.id)
      from public.programas p
      cross join lateral public.cifras_de_programa(p.id) c
     where p_programa is null or p.id = p_programa
  ), '[]'::jsonb);
end;
$$;

comment on function public.avance_programas(uuid) is 'El avance de los programas contra sus metas, para los roles de red (RF-POR-11).';

-- {granjas_entregadas, granjas_visitadas, visitas, capacitaciones, meses_6, meses_12}, de todas las granjas de
-- clientes. Las capacitaciones son las de granja, no las de un programa.
create function public.seguimiento_de_la_red()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_hoy constant date := public.hoy_mx();
  v_granjas uuid[];
begin
  if not public.veo_toda_la_red() then
    raise exception 'No tienes permiso para ver el seguimiento de la red.' using errcode = '42501';
  end if;
  select coalesce(array_agg(g.id), '{}') into v_granjas from public.granjas_cliente g where g.fecha_entrega <= v_hoy;
  return (
    select jsonb_build_object(
      'granjas_entregadas', cardinality(v_granjas),
      'granjas_visitadas', count(distinct s.granja_id) filter (where s.tipo = 'visita'),
      'visitas', count(*) filter (where s.tipo = 'visita'),
      'capacitaciones', count(*) filter (where s.tipo = 'capacitacion'),
      'meses_6', public.medicion_de_granjas(v_granjas, 6) - 'granjas_con_aves',
      'meses_12', public.medicion_de_granjas(v_granjas, 12) - 'granjas_con_aves'
    )
      from public.seguimientos_granja s
     where s.fecha <= v_hoy
  );
end;
$$;

comment on function public.seguimiento_de_la_red() is
  'Visitas, capacitaciones y granjas que siguen con aves a los 6 y 12 meses, de todos los clientes (RF-MAN-07).';

-- -----------------------------------------------------------------------------
-- 5. El cliente
-- -----------------------------------------------------------------------------

-- [{id, nombre, convenio, inicio, fin, estado, metas, avance, meses_6, meses_12: como en avance_programas(),
--   municipios: [{municipio | null, beneficiarios, granjas_entregadas}],
--   capacitaciones: [{fecha, tema, municipio, asistentes}],
--   documentos: [{id, titulo, tipo, version, publicado_en, archivo}]}], primero los activos.
-- Los municipios con menos de 3 beneficiarios van juntos al final, en {municipio: null}. meses_6 y meses_12
-- van nulos con menos de 5 granjas medidas, y con las aves en 0 si las suman menos de 5. Capacitaciones, las 24
-- más recientes. Documentos, los publicados.
create function public.portal_mi_programa(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_cliente(p_org);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id,
      'nombre', p.nombre,
      'convenio', p.convenio,
      'inicio', p.inicio,
      'fin', p.fin,
      'estado', p.estado,
      'metas', jsonb_build_object('granjas', p.meta_granjas, 'aves', p.meta_aves, 'capacitaciones', p.meta_capacitaciones),
      -- Lo que se agregue a estas cifras en cifras_de_programa() llega al cliente.
      'avance', c.avance,
      'municipios', coalesce((
        select jsonb_agg(jsonb_build_object('municipio', j.nombre, 'beneficiarios', j.beneficiarios, 'granjas_entregadas', j.entregadas) order by j.nombre nulls last)
          from (
            select n.nombre, sum(m.beneficiarios) as beneficiarios, sum(m.granjas_entregadas) as entregadas
              from jsonb_to_recordset(c.municipios) as m (municipio text, beneficiarios integer, granjas_entregadas integer)
              cross join lateral (select case when m.beneficiarios >= 3 then m.municipio end as nombre) n
             group by n.nombre
          ) j
      ), '[]'::jsonb),
      'meses_6', case when (c.meses_6 ->> 'medidas')::integer >= 5 then
        case when (c.meses_6 ->> 'granjas_con_aves')::integer >= 5 then c.meses_6 else c.meses_6 || '{"aves_vivas": 0, "aves_entregadas": 0}' end - 'granjas_con_aves'
      end,
      'meses_12', case when (c.meses_12 ->> 'medidas')::integer >= 5 then
        case when (c.meses_12 ->> 'granjas_con_aves')::integer >= 5 then c.meses_12 else c.meses_12 || '{"aves_vivas": 0, "aves_entregadas": 0}' end - 'granjas_con_aves'
      end,
      'capacitaciones', coalesce((
        select jsonb_agg(jsonb_build_object('fecha', k.fecha, 'tema', k.tema, 'municipio', k.municipio, 'asistentes', k.asistentes) order by k.fecha desc, k.creado_en desc, k.id)
          from (
            select x.*
              from public.capacitaciones_programa x
             where x.programa_id = p.id
             order by x.fecha desc, x.creado_en desc, x.id
             limit 24
          ) k
      ), '[]'::jsonb),
      'documentos', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', d.id, 'titulo', d.titulo, 'tipo', d.tipo, 'version', d.version, 'publicado_en', d.publicado_en, 'archivo', d.archivo
        ) order by d.publicado_en desc, d.titulo, d.id)
          from public.documentos_programa d
         where d.programa_id = p.id and d.publicado_en is not null and d.retirado_en is null
      ), '[]'::jsonb)
    ) order by p.estado, p.inicio desc, p.nombre, p.id)
      from public.programas p
      cross join lateral public.cifras_de_programa(p.id) c
     where p.organizacion_id = p_org
  ), '[]'::jsonb);
end;
$$;

comment on function public.portal_mi_programa(uuid) is
  'Los programas de una organización, como los ve su cliente: conteos, capacitaciones y documentos publicados (RF-POR-11).';

-- Como en 0037, y con una lista vacía para un gobierno o una fundación: sus granjas las ven en conteos, en
-- portal_mi_programa().
create or replace function public.portal_mi_granja(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_hoy constant date := public.hoy_mx();
begin
  perform public.exigir_cliente(p_org);
  if exists (select 1 from public.organizaciones o where o.id = p_org and o.tipo in ('gobierno', 'fundacion')) then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', g.id,
      'nombre', g.nombre,
      'paquete', g.paquete,
      'aves_entregadas', g.aves_entregadas,
      'fecha_entrega', g.fecha_entrega,
      'semanas_edad', case when g.fecha_nacimiento_aves <= v_hoy then (v_hoy - g.fecha_nacimiento_aves) / 7 end,
      'centro', c.nombre,
      'municipio', g.municipio,
      'estado', g.estado,
      'seguimientos', coalesce((
        select jsonb_agg(jsonb_build_object(
          'tipo', s.tipo, 'fecha', s.fecha, 'modalidad', s.modalidad, 'tema', s.tema, 'recomendaciones', s.recomendaciones
        ) order by s.fecha desc, s.creado_en desc, s.id)
          from public.seguimientos_granja s
         where s.granja_id = g.id
      ), '[]'::jsonb),
      'proximas_vacunas', case
        when g.fecha_nacimiento_aves is not null and exists (select 1 from public.portal_config where vacunas_aprobadas) then coalesce((
          select jsonb_agg(jsonb_build_object('nombre', v.nombre, 'fecha', v.fecha) order by v.fecha, v.nombre)
            from (
              select pl.nombre, g.fecha_nacimiento_aves + pl.semana_edad * 7 as fecha
                from public.planes_vacunacion pl
               where pl.activo and pl.linea_id is null and g.fecha_nacimiento_aves + pl.semana_edad * 7 >= v_hoy
               order by fecha, pl.nombre
               limit 3
            ) v
        ), '[]'::jsonb)
      end
    ) order by g.nombre, g.id)
      from public.granjas_cliente g
      left join public.centros c on c.id = g.centro_id
     where g.organizacion_id = p_org
  ), '[]'::jsonb);
end;
$$;

-- ¿La ruta es la de la versión vigente de un documento publicado de un programa de mis organizaciones?
create function public.portal_puede_leer_documento_programa(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.documentos_programa d
      join public.programas p on p.id = d.programa_id
     where d.archivo = p_ruta
       and d.publicado_en is not null
       and d.retirado_en is null
       and public.es_cliente_de(p.organizacion_id)
  );
$$;

-- -----------------------------------------------------------------------------
-- 6. Archivos. Nadie los cambia ni los borra: cada versión es un archivo nuevo.
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('programas', 'programas', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

-- El archivo sube antes de guardar su documento o su versión: solo se pide la forma de la ruta.
create policy programas_subir on storage.objects
  for insert to authenticated
  with check (
    case
      when bucket_id = 'programas' then
        name ~ '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/){2}[1-9][0-9]{0,5}\.pdf$'
        and (select public.tengo_rol_de_red(array['direccion', 'comercial', 'admin_app']::public.rol_app[]))
        and exists (select 1 from public.avisos_privacidad)
      else false
    end
  );

create policy programas_ver on storage.objects
  for select to authenticated
  using (
    case
      when bucket_id = 'programas' then
        (select public.veo_toda_la_red()) or public.portal_puede_leer_documento_programa(name)
      else false
    end
  );

-- -----------------------------------------------------------------------------
-- 7. Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on table public.programas, public.beneficiarios, public.capacitaciones_programa, public.documentos_programa
  from public, anon, authenticated;
grant select, insert, update on table public.programas, public.beneficiarios, public.capacitaciones_programa, public.documentos_programa
  to authenticated;
grant select on table public.programas, public.beneficiarios, public.capacitaciones_programa, public.documentos_programa
  to service_role;

revoke all on function
  public.programa_no_cambia_de_organizacion(), public.medicion_de_granjas(uuid[], integer),
  public.cifras_de_programa(uuid), public.avance_programas(uuid), public.seguimiento_de_la_red(),
  public.portal_mi_programa(uuid), public.portal_mi_granja(uuid), public.portal_puede_leer_documento_programa(text)
from public, anon, authenticated;

-- medicion_de_granjas() y cifras_de_programa() solo las llaman otras funciones.
grant execute on function
  public.avance_programas(uuid), public.seguimiento_de_la_red(),
  public.portal_mi_programa(uuid), public.portal_mi_granja(uuid), public.portal_puede_leer_documento_programa(text)
to authenticated;
