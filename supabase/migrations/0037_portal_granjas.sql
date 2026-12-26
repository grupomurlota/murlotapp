-- =============================================================================
-- MurlotApp · 0037_portal_granjas.sql
-- Granjas de clientes, sus visitas y capacitaciones, y «Mi granja» en el portal (RF-POR-09, RF-CEN-18).
--   - granjas_cliente: cada granja de una organización de cliente.
--   - seguimientos_granja: visitas y capacitaciones. El cliente lee sus recomendaciones.
--   - portal_mi_granja(): lo que un cliente ve de sus granjas.
--   - Comercial de red da de alta y edita organizaciones de clientes.
-- Dar de alta una granja o un seguimiento pide un aviso de privacidad publicado.
--
-- Decisiones (SUPUESTO):
--   - Las aves vivas y en postura de una visita, y el estado de la granja, son solo para el equipo.
--   - El cliente ve todas sus granjas, también una inactiva.
--   - Sin fecha de nacimiento de las aves no hay edad ni próximas vacunas.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------

create table public.granjas_cliente (
  id                     uuid primary key default gen_random_uuid(),
  organizacion_id        uuid not null references public.organizaciones (id) on delete restrict,
  nombre                 text not null check (length(btrim(nombre, E' \t\r\n')) between 1 and 200),
  paquete                text not null check (paquete in ('autoconsumo', 'microempresarial', 'miniempresarial', 'empresarial')),
  aves_entregadas        integer check (aves_entregadas > 0),
  fecha_entrega          date check (isfinite(fecha_entrega)),
  fecha_nacimiento_aves  date check (isfinite(fecha_nacimiento_aves)),
  -- El centro que la atiende.
  centro_id              uuid references public.centros (id) on delete restrict,
  municipio              text check (length(municipio) <= 200),
  estado                 text check (length(estado) <= 200),
  -- Cómo va la granja, para el equipo. No sale en el portal.
  estado_granja          text not null default 'activa' check (estado_granja in ('activa', 'en_riesgo', 'inactiva')),
  creado_en              timestamptz not null default now(),
  creado_por             uuid default auth.uid(),
  actualizado_en         timestamptz not null default now(),
  actualizado_por        uuid,
  constraint granjas_cliente_fechas check (fecha_nacimiento_aves <= fecha_entrega),
  -- Para que lo que se ligue a una granja sea de su misma organización.
  constraint granjas_cliente_id_organizacion unique (id, organizacion_id)
);

comment on table public.granjas_cliente is 'Granjas de cada organización de cliente (RF-POR-09). No cambian de organización.';

create index granjas_cliente_organizacion_idx on public.granjas_cliente (organizacion_id);
create index granjas_cliente_centro_idx on public.granjas_cliente (centro_id);

create table public.seguimientos_granja (
  id               uuid primary key default gen_random_uuid(),
  granja_id        uuid not null references public.granjas_cliente (id) on delete restrict,
  tipo             text not null check (tipo in ('visita', 'capacitacion')),
  fecha            date not null check (isfinite(fecha)),
  modalidad        text check (modalidad in ('remota', 'presencial')),
  tema             text check (length(tema) <= 200),
  aves_vivas       integer check (aves_vivas >= 0),
  aves_en_postura  integer check (aves_en_postura >= 0),
  -- La lee el cliente.
  recomendaciones  text check (length(recomendaciones) <= 2000),
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  -- Una visita dice su modalidad; una capacitación no la lleva.
  constraint seguimientos_granja_modalidad check ((tipo = 'visita') = (modalidad is not null)),
  constraint seguimientos_granja_postura check (aves_en_postura <= aves_vivas)
);

comment on table public.seguimientos_granja is
  'Visitas y capacitaciones de cada granja (RF-CEN-18). El cliente ve tipo, fecha, modalidad, tema y recomendaciones.';

create index seguimientos_granja_granja_idx on public.seguimientos_granja (granja_id, fecha);

create function public.granja_no_cambia_de_organizacion()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Una granja no cambia de organización.' using errcode = '22023';
end;
$$;

create trigger granjas_cliente_organizacion before update on public.granjas_cliente
  for each row when (new.organizacion_id is distinct from old.organizacion_id)
  execute function public.granja_no_cambia_de_organizacion();
create trigger granjas_cliente_columnas_comunes before insert or update on public.granjas_cliente
  for each row execute function public.fijar_columnas_comunes();
create trigger granjas_cliente_auditar after insert or update or delete on public.granjas_cliente
  for each row execute function public.auditar();
create trigger seguimientos_granja_columnas_comunes before insert or update on public.seguimientos_granja
  for each row execute function public.fijar_columnas_comunes();
create trigger seguimientos_granja_auditar after insert or update or delete on public.seguimientos_granja
  for each row execute function public.auditar();

-- -----------------------------------------------------------------------------
-- 2. Permisos por fila. Quienes escriben aquí son roles de red: ven los avisos y las organizaciones.
-- -----------------------------------------------------------------------------

alter table public.granjas_cliente enable row level security;
alter table public.seguimientos_granja enable row level security;

create policy granjas_cliente_ver on public.granjas_cliente
  for select to authenticated
  using (
    (select public.veo_toda_la_red())
    or public.tengo_rol_en_centro(centro_id, array['responsable_centro', 'logistica']::public.rol_app[])
  );
create policy granjas_cliente_crear on public.granjas_cliente
  for insert to authenticated
  with check (
    (select public.tengo_rol_de_red(array['comercial', 'admin_app']::public.rol_app[]))
    and exists (select 1 from public.avisos_privacidad)
    and exists (select 1 from public.organizaciones o where o.id = organizacion_id and o.tipo <> 'murlota')
  );
create policy granjas_cliente_editar on public.granjas_cliente
  for update to authenticated
  using ((select public.tengo_rol_de_red(array['comercial', 'admin_app']::public.rol_app[])))
  with check (
    (select public.tengo_rol_de_red(array['comercial', 'admin_app']::public.rol_app[]))
    and exists (select 1 from public.avisos_privacidad)
  );

-- Los ve quien ve la granja: la consulta pasa por la política de granjas_cliente.
create policy seguimientos_granja_ver on public.seguimientos_granja
  for select to authenticated
  using (exists (select 1 from public.granjas_cliente g where g.id = granja_id));
create policy seguimientos_granja_crear on public.seguimientos_granja
  for insert to authenticated
  with check (
    (select public.tengo_rol_de_red(array['comercial', 'mvz', 'admin_app']::public.rol_app[]))
    and exists (select 1 from public.avisos_privacidad)
  );
create policy seguimientos_granja_editar on public.seguimientos_granja
  for update to authenticated
  using ((select public.tengo_rol_de_red(array['comercial', 'mvz', 'admin_app']::public.rol_app[])))
  with check (
    (select public.tengo_rol_de_red(array['comercial', 'mvz', 'admin_app']::public.rol_app[]))
    and exists (select 1 from public.avisos_privacidad)
  );

-- Comercial de red: solo organizaciones de cliente, antes y después del cambio, y con aviso publicado.
drop policy organizaciones_crear on public.organizaciones;
create policy organizaciones_crear on public.organizaciones
  for insert to authenticated
  with check (
    public.es_admin_app()
    or (
      tipo <> 'murlota'
      and public.tengo_rol_de_red(array['comercial']::public.rol_app[])
      and exists (select 1 from public.avisos_privacidad)
    )
  );
drop policy organizaciones_editar on public.organizaciones;
create policy organizaciones_editar on public.organizaciones
  for update to authenticated
  using (
    public.es_admin_app()
    or (tipo <> 'murlota' and public.tengo_rol_de_red(array['comercial']::public.rol_app[]))
  )
  with check (
    public.es_admin_app()
    or (
      tipo <> 'murlota'
      and public.tengo_rol_de_red(array['comercial']::public.rol_app[])
      and exists (select 1 from public.avisos_privacidad)
    )
  );

-- -----------------------------------------------------------------------------
-- 3. Mi granja
-- -----------------------------------------------------------------------------

-- [{id, nombre, paquete, aves_entregadas, fecha_entrega, semanas_edad, centro, municipio, estado,
--   seguimientos: [{tipo, fecha, modalidad, tema, recomendaciones}], proximas_vacunas: [{nombre, fecha}] | null}]
-- semanas_edad son semanas cumplidas. proximas_vacunas va nulo si el MVZ no las ha aprobado para clientes o
-- si falta la fecha de nacimiento; si no, son hasta tres del plan general (sin línea genética), desde hoy.
create function public.portal_mi_granja(p_org uuid)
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

comment on function public.portal_mi_granja(uuid) is 'Las granjas de una organización, como las ve su cliente en el portal (RF-POR-09).';

-- -----------------------------------------------------------------------------
-- 4. Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on table public.granjas_cliente, public.seguimientos_granja from public, anon, authenticated;
grant select, insert, update on table public.granjas_cliente, public.seguimientos_granja to authenticated;
grant select on table public.granjas_cliente, public.seguimientos_granja to service_role;

revoke all on function public.granja_no_cambia_de_organizacion(), public.portal_mi_granja(uuid) from public, anon, authenticated;
grant execute on function public.portal_mi_granja(uuid) to authenticated;
