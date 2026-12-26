-- =============================================================================
-- MurlotApp · 0040_portal_solicitudes.sql
-- Solicitudes de clientes, catálogo de productos y cotizaciones (RF-POR-06, RF-POR-07, RF-POR-08, RF-ADM-03).
--   - productos_catalogo: lo que un cliente puede pedir, según su tipo. No lleva precio.
--   - solicitudes y lineas_solicitud: lo que pidió, sin montos. Se escriben solo con funciones.
--   - finanzas.cotizaciones: los montos. Los leen Dirección y Administración, y se escriben solo con
--     funciones. portal_cotizacion() es la única función que los contesta, al administrador de esa organización.
--   - Estados: recibida → cotizada → confirmada → programada → entregada, o cancelada.
--
-- Decisiones (SUPUESTO):
--   - Cotiza Administración. Comercial y Compras ven el estado, sin montos.
--   - Cada renglón guarda nombre, unidad, si lo vende Murlota y el proveedor recomendado como estaban al
--     pedirlo: cambiar el catálogo después no cambia una solicitud.
--   - El proveedor de un producto que sí vende Murlota es solo para el equipo.
--   - Una solicitud se entrega después de programarse. Reprogramar es programarla otra vez con otra fecha.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------

create table public.productos_catalogo (
  id                     uuid primary key default gen_random_uuid(),
  nombre                 text not null check (length(btrim(nombre, E' \t\r\n')) between 1 and 200),
  categoria              text not null
                           check (categoria in ('aves', 'insumo', 'aminoacido', 'empaque', 'equipo', 'capacitacion', 'huevo')),
  unidad                 text not null check (length(btrim(unidad, E' \t\r\n')) between 1 and 200),
  -- Tipos de cliente que lo ven. Vacío = ninguno.
  visible_para           text[] not null default '{}'
                           check (visible_para <@ array['productor', 'empresa', 'gobierno', 'fundacion', 'socio_ciidenna']),
  vende_murlota          boolean not null default true,
  proveedor_recomendado  text check (length(proveedor_recomendado) <= 200),
  activo                 boolean not null default false,
  creado_en              timestamptz not null default now(),
  creado_por             uuid default auth.uid(),
  actualizado_en         timestamptz not null default now(),
  actualizado_por        uuid
);

comment on table public.productos_catalogo is
  'Lo que un cliente puede solicitar (RF-ADM-03), sin precio. Nace apagado; el cliente ve los activos de su tipo con portal_catalogo().';

create table public.solicitudes (
  id                uuid primary key,
  -- Sale del id, no de un consecutivo. Si choca, la app crea otro id y reintenta (23505).
  folio             text not null generated always as ('S-' || upper(left(id::text, 8))) stored unique,
  organizacion_id   uuid not null references public.organizaciones (id) on delete restrict,
  granja_id         uuid,
  estado            text not null default 'recibida'
                      check (estado in ('recibida', 'cotizada', 'confirmada', 'programada', 'entregada', 'cancelada')),
  fecha_deseada     date check (isfinite(fecha_deseada)),
  fecha_programada  date check (isfinite(fecha_programada)),
  lugar_entrega     text check (length(lugar_entrega) <= 200),
  notas_cliente     text check (length(notas_cliente) <= 2000),
  creado_en         timestamptz not null default now(),
  creado_por        uuid default auth.uid(),
  actualizado_en    timestamptz not null default now(),
  actualizado_por   uuid,
  -- La granja es de la misma organización.
  constraint solicitudes_granja foreign key (granja_id, organizacion_id)
    references public.granjas_cliente (id, organizacion_id) on delete restrict
);

comment on table public.solicitudes is
  'Solicitudes de clientes (RF-POR-06, RF-POR-07), sin montos. Se escriben solo con funciones.';

create index solicitudes_organizacion_idx on public.solicitudes (organizacion_id);
create index solicitudes_granja_idx on public.solicitudes (granja_id);

create table public.lineas_solicitud (
  solicitud_id           uuid not null references public.solicitudes (id) on delete restrict,
  producto_id            uuid not null references public.productos_catalogo (id) on delete restrict,
  -- Copias del catálogo al momento de pedir.
  nombre                 text not null,
  -- El máximo también deja fuera NaN.
  cantidad               numeric(10, 2) not null check (cantidad > 0 and cantidad <= 1000000),
  unidad                 text not null,
  vende_murlota          boolean not null,
  proveedor_recomendado  text,
  primary key (solicitud_id, producto_id)
);

comment on table public.lineas_solicitud is
  'Productos de cada solicitud. Los que no vende Murlota llevan el proveedor recomendado y no se cotizan (RF-POR-08).';

create index lineas_solicitud_producto_idx on public.lineas_solicitud (producto_id);

-- ¿Los conceptos tienen la forma que lee el cliente? De 1 a 50, cada uno con descripcion, cantidad, unidad e
-- importe, y nada más: una clave de sobra se rechaza.
create function finanzas.conceptos_validos(conceptos jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  c jsonb;
begin
  if jsonb_typeof(conceptos) is distinct from 'array' or jsonb_array_length(conceptos) not between 1 and 50 then
    return false;
  end if;
  for c in select value from jsonb_array_elements(conceptos) loop
    if jsonb_typeof(c) <> 'object'
       or not c ?& array['descripcion', 'cantidad', 'unidad', 'importe']
       or c - array['descripcion', 'cantidad', 'unidad', 'importe'] <> '{}'::jsonb
       or jsonb_typeof(c -> 'descripcion') <> 'string' or length(btrim(c ->> 'descripcion', E' \t\r\n')) not between 1 and 200
       or jsonb_typeof(c -> 'unidad') <> 'string' or length(c ->> 'unidad') > 200
       or jsonb_typeof(c -> 'cantidad') <> 'number'
       or jsonb_typeof(c -> 'importe') <> 'number' then
      return false;
    end if;
    -- Aparte: aquí ya se sabe que son números.
    if (c ->> 'cantidad')::numeric <= 0 or (c ->> 'importe')::numeric < 0 then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

create table finanzas.cotizaciones (
  id               uuid primary key,
  solicitud_id     uuid not null references public.solicitudes (id) on delete restrict,
  numero           text not null generated always as ('C-' || upper(left(id::text, 8))) stored unique,
  -- Los lee el cliente.
  conceptos        jsonb not null check (finanzas.conceptos_validos(conceptos)),
  total            numeric(12, 2) not null check (total > 0 and total <= 9999999999.99),
  vigente_hasta    date not null check (isfinite(vigente_hasta)),
  -- Solo para el equipo. No sale en el portal.
  nota_interna     text check (length(nota_interna) <= 2000),
  enviada_en       timestamptz not null default now(),
  retirada_en      timestamptz,
  aceptada_por     uuid references public.personas (id) on delete restrict,
  aceptada_en      timestamptz,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  constraint cotizaciones_aceptada check ((aceptada_por is null) = (aceptada_en is null)),
  -- Una aceptada ya no se retira.
  constraint cotizaciones_retirada check (retirada_en is null or aceptada_en is null)
);

comment on table finanzas.cotizaciones is
  'Montos de cada cotización. Los leen Dirección y Administración; el cliente recibe la suya por portal_cotizacion().';

create unique index cotizaciones_una_vigente on finanzas.cotizaciones (solicitud_id) where retirada_en is null;

create trigger productos_catalogo_columnas_comunes before insert or update on public.productos_catalogo
  for each row execute function public.fijar_columnas_comunes();
create trigger solicitudes_columnas_comunes before insert or update on public.solicitudes
  for each row execute function public.fijar_columnas_comunes();
create trigger cotizaciones_columnas_comunes before insert or update on finanzas.cotizaciones
  for each row execute function public.fijar_columnas_comunes();

create trigger productos_catalogo_auditar after insert or update or delete on public.productos_catalogo
  for each row execute function public.auditar();
create trigger solicitudes_auditar after insert or update or delete on public.solicitudes
  for each row execute function public.auditar();
create trigger lineas_solicitud_auditar after insert or update or delete on public.lineas_solicitud
  for each row execute function public.auditar();
create trigger cotizaciones_auditar after insert or update or delete on finanzas.cotizaciones
  for each row execute function public.auditar();

-- -----------------------------------------------------------------------------
-- 2. Permisos por fila. Un cliente no tiene ninguno: usa las funciones portal_*.
-- -----------------------------------------------------------------------------

alter table public.productos_catalogo enable row level security;
alter table public.solicitudes enable row level security;
alter table public.lineas_solicitud enable row level security;
alter table finanzas.cotizaciones enable row level security;

create policy productos_catalogo_ver on public.productos_catalogo
  for select to authenticated using ((select public.veo_toda_la_red()));
create policy productos_catalogo_crear on public.productos_catalogo
  for insert to authenticated
  with check ((select public.tengo_rol_de_red(array['comercial', 'admin_app']::public.rol_app[])));
create policy productos_catalogo_editar on public.productos_catalogo
  for update to authenticated
  using ((select public.tengo_rol_de_red(array['comercial', 'admin_app']::public.rol_app[])))
  with check ((select public.tengo_rol_de_red(array['comercial', 'admin_app']::public.rol_app[])));

create policy solicitudes_ver on public.solicitudes
  for select to authenticated
  using (
    (select public.tengo_rol_de_red(array['direccion', 'compras', 'comercial', 'administracion', 'admin_app']::public.rol_app[]))
    or exists (
      select 1
        from public.granjas_cliente g
       where g.id = granja_id
         and public.tengo_rol_en_centro(g.centro_id, array['responsable_centro', 'logistica']::public.rol_app[])
    )
  );

-- Las ve quien ve la solicitud: la consulta pasa por la política de solicitudes.
create policy lineas_solicitud_ver on public.lineas_solicitud
  for select to authenticated
  using (exists (select 1 from public.solicitudes s where s.id = solicitud_id));

create policy cotizaciones_ver on finanzas.cotizaciones
  for select to authenticated
  using ((select public.tengo_rol_de_red(array['direccion', 'administracion']::public.rol_app[])));

-- -----------------------------------------------------------------------------
-- 3. El cliente: catálogo y solicitudes
-- -----------------------------------------------------------------------------

-- [{id, nombre, categoria, unidad, vende_murlota, proveedor_recomendado}]
-- Solo los activos y visibles para su tipo. El proveedor va nulo si el producto lo vende Murlota.
create function public.portal_catalogo(p_org uuid)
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
      'id', pr.id,
      'nombre', pr.nombre,
      'categoria', pr.categoria,
      'unidad', pr.unidad,
      'vende_murlota', pr.vende_murlota,
      'proveedor_recomendado', case when not pr.vende_murlota then pr.proveedor_recomendado end
    ) order by pr.categoria, pr.nombre, pr.id)
      from public.productos_catalogo pr
      join public.organizaciones o on o.id = p_org and o.tipo = any (pr.visible_para)
     where pr.activo
  ), '[]'::jsonb);
end;
$$;

-- Recibe {id, organizacion_id, granja_id, fecha_deseada, lugar_entrega, notas, lineas: [{producto_id, cantidad}]}
-- y contesta {id, folio}. Reenviar la misma no la duplica ni la cambia.
create function public.portal_crear_solicitud(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id constant uuid := (p ->> 'id')::uuid;
  v_org constant uuid := (p ->> 'organizacion_id')::uuid;
  v_granja constant uuid := (p ->> 'granja_id')::uuid;
  v_lineas constant jsonb := p -> 'lineas';
  v_folio text;
  v_agregadas integer;
begin
  perform public.exigir_cliente(v_org);
  if v_granja is not null
     and not exists (select 1 from public.granjas_cliente g where g.id = v_granja and g.organizacion_id = v_org) then
    raise exception 'No puede abrir esta parte del portal.' using errcode = '42501';
  end if;

  insert into public.solicitudes (id, organizacion_id, granja_id, fecha_deseada, lugar_entrega, notas_cliente)
  values (
    v_id, v_org, v_granja, (p ->> 'fecha_deseada')::date,
    nullif(btrim(p ->> 'lugar_entrega', E' \t\r\n'), ''), nullif(btrim(p ->> 'notas', E' \t\r\n'), '')
  )
  on conflict (id) do nothing
  returning folio into v_folio;

  if not found then
    -- Ya existía: solo contesta si es de la misma organización y de la misma persona.
    select s.folio into v_folio
      from public.solicitudes s
     where s.id = v_id and s.organizacion_id = v_org and s.creado_por = auth.uid();
    if not found then
      raise exception 'No puede abrir esta parte del portal.' using errcode = '42501';
    end if;
    return jsonb_build_object('id', v_id, 'folio', v_folio);
  end if;

  if jsonb_typeof(v_lineas) is distinct from 'array' or jsonb_array_length(v_lineas) not between 1 and 30 then
    raise exception 'Elija de 1 a 30 productos.' using errcode = '22023';
  end if;
  if (select count(distinct l.producto_id) from jsonb_to_recordset(v_lineas) as l (producto_id uuid)) <> jsonb_array_length(v_lineas) then
    raise exception 'Un producto está repetido en la solicitud.' using errcode = '22023';
  end if;

  -- Nombre y unidad salen del catálogo, no de lo que mandó el celular.
  insert into public.lineas_solicitud (solicitud_id, producto_id, nombre, cantidad, unidad, vende_murlota, proveedor_recomendado)
  select v_id, pr.id, pr.nombre, l.cantidad, pr.unidad, pr.vende_murlota, case when not pr.vende_murlota then pr.proveedor_recomendado end
    from jsonb_to_recordset(v_lineas) as l (producto_id uuid, cantidad numeric)
    join public.productos_catalogo pr on pr.id = l.producto_id and pr.activo
    join public.organizaciones o on o.id = v_org and o.tipo = any (pr.visible_para);
  get diagnostics v_agregadas = row_count;
  -- El mismo aviso si no existe, está apagado o no es para su tipo.
  if v_agregadas <> jsonb_array_length(v_lineas) then
    raise exception 'Un producto ya no está disponible. Actualice la lista y elija otra vez.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.lineas_solicitud l where l.solicitud_id = v_id and l.vende_murlota) then
    raise exception 'Elija al menos un producto que venda Murlota.' using errcode = '22023';
  end if;
  return jsonb_build_object('id', v_id, 'folio', v_folio);
end;
$$;

-- [{id, folio, estado, fecha_deseada, fecha_programada, creada_en, productos: [nombre]}], la más nueva primero.
create function public.portal_solicitudes(p_org uuid)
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
      'id', s.id,
      'folio', s.folio,
      'estado', s.estado,
      'fecha_deseada', s.fecha_deseada,
      'fecha_programada', s.fecha_programada,
      'creada_en', s.creado_en,
      'productos', (select jsonb_agg(l.nombre order by l.nombre, l.producto_id) from public.lineas_solicitud l where l.solicitud_id = s.id)
    ) order by s.creado_en desc, s.id)
      from public.solicitudes s
     where s.organizacion_id = p_org
  ), '[]'::jsonb);
end;
$$;

-- Lo de portal_solicitudes() más lugar_entrega, notas, se_puede_cancelar y
-- lineas: [{nombre, cantidad, unidad, vende_murlota, proveedor_recomendado}]. Sin montos.
create function public.portal_solicitud(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_cliente((select s.organizacion_id from public.solicitudes s where s.id = p_id));
  return (
    select jsonb_build_object(
      'id', s.id,
      'folio', s.folio,
      'estado', s.estado,
      'fecha_deseada', s.fecha_deseada,
      'fecha_programada', s.fecha_programada,
      'creada_en', s.creado_en,
      'productos', jsonb_agg(l.nombre order by l.nombre, l.producto_id),
      'lugar_entrega', s.lugar_entrega,
      'notas', s.notas_cliente,
      'se_puede_cancelar', s.estado in ('recibida', 'cotizada'),
      'lineas', jsonb_agg(jsonb_build_object(
        'nombre', l.nombre,
        'cantidad', l.cantidad,
        'unidad', l.unidad,
        'vende_murlota', l.vende_murlota,
        'proveedor_recomendado', l.proveedor_recomendado
      ) order by l.nombre, l.producto_id)
    )
      from public.solicitudes s
      join public.lineas_solicitud l on l.solicitud_id = s.id
     where s.id = p_id
     group by s.id
  );
end;
$$;

-- Solo recibida o cotizada. Repetirla no cambia nada.
create function public.portal_cancelar_solicitud(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estado text;
begin
  perform public.exigir_cliente((select s.organizacion_id from public.solicitudes s where s.id = p_id));
  -- Toda función que cambia el estado aparta primero la solicitud: así aceptar, retirar y cancelar van una por una.
  select s.estado into v_estado from public.solicitudes s where s.id = p_id for update;
  if v_estado = 'cancelada' then
    return;
  end if;
  if v_estado not in ('recibida', 'cotizada') then
    raise exception 'Esta solicitud ya está confirmada. Para cambiarla, comuníquese con nosotros.' using errcode = '22023';
  end if;
  update public.solicitudes set estado = 'cancelada' where id = p_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. El cliente: su cotización. Solo cliente_admin.
-- -----------------------------------------------------------------------------

-- {id, numero, conceptos, total, vigente_hasta, aceptada_en}, o nulo si no hay una sin retirar.
-- Es la única función que contesta montos. No trae la nota interna.
create function public.portal_cotizacion(p_solicitud uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org constant uuid := (select s.organizacion_id from public.solicitudes s where s.id = p_solicitud);
begin
  perform public.exigir_cliente(v_org);
  if public.membresia_cliente(v_org) is distinct from 'cliente_admin' then
    raise exception 'La cotización la ve el administrador de su organización.' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'id', c.id,
      'numero', c.numero,
      'conceptos', c.conceptos,
      'total', c.total,
      'vigente_hasta', c.vigente_hasta,
      'aceptada_en', c.aceptada_en
    )
      from finanzas.cotizaciones c
     where c.solicitud_id = p_solicitud and c.retirada_en is null
  );
end;
$$;

-- Se acepta la que se vio, por su id. Aceptarla dos veces no cambia nada.
create function public.portal_aceptar_cotizacion(p_cotizacion uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_solicitud uuid;
  v_org uuid;
  v_estado text;
  v_cotizacion record;
begin
  select s.id, s.organizacion_id into v_solicitud, v_org
    from finanzas.cotizaciones c
    join public.solicitudes s on s.id = c.solicitud_id
   where c.id = p_cotizacion;
  perform public.exigir_cliente(v_org);
  if public.membresia_cliente(v_org) is distinct from 'cliente_admin' then
    raise exception 'La cotización la acepta el administrador de su organización.' using errcode = '42501';
  end if;

  select s.estado into v_estado from public.solicitudes s where s.id = v_solicitud for update;
  select c.aceptada_en, c.retirada_en, c.vigente_hasta into v_cotizacion from finanzas.cotizaciones c where c.id = p_cotizacion;
  if v_cotizacion.aceptada_en is not null then
    return;
  end if;
  if v_cotizacion.retirada_en is not null then
    raise exception 'Esta cotización cambió. Vuelva a abrir la solicitud.' using errcode = '22023';
  end if;
  if v_cotizacion.vigente_hasta < public.hoy_mx() then
    raise exception 'Esta cotización ya venció. Comuníquese con nosotros para actualizarla.' using errcode = '22023';
  end if;
  if v_estado <> 'cotizada' then
    raise exception 'Esta solicitud ya no se puede confirmar.' using errcode = '22023';
  end if;
  update finanzas.cotizaciones set aceptada_por = auth.uid(), aceptada_en = now() where id = p_cotizacion;
  update public.solicitudes set estado = 'confirmada' where id = v_solicitud;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. El equipo
-- -----------------------------------------------------------------------------

-- Recibe {id, solicitud_id, conceptos: [{descripcion, cantidad, unidad, importe}], total, vigente_hasta, nota_interna}
-- y contesta {id, numero}. Corregir es retirar y enviar otra. Reenviar la misma no la duplica ni la cambia.
create function public.enviar_cotizacion(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id constant uuid := (p ->> 'id')::uuid;
  v_solicitud constant uuid := (p ->> 'solicitud_id')::uuid;
  v_vigente constant date := (p ->> 'vigente_hasta')::date;
  v_estado text;
  v_numero text;
begin
  if not public.tengo_rol_de_red(array['administracion']::public.rol_app[]) then
    raise exception 'Solo Administración cotiza.' using errcode = '42501';
  end if;
  select s.estado into v_estado from public.solicitudes s where s.id = v_solicitud for update;
  if not found then
    raise exception 'No encontramos esa solicitud.' using errcode = '42501';
  end if;
  if exists (select 1 from finanzas.cotizaciones c where c.id = v_id) then
    select c.numero into v_numero
      from finanzas.cotizaciones c
     where c.id = v_id and c.solicitud_id = v_solicitud and c.creado_por = auth.uid();
    if not found then
      raise exception 'Esa cotización ya existe.' using errcode = '42501';
    end if;
    return jsonb_build_object('id', v_id, 'numero', v_numero);
  end if;
  -- Con una cotización sin retirar, la solicitud ya no está recibida.
  if v_estado <> 'recibida' then
    raise exception 'Solo se cotiza una solicitud recibida. Si ya tiene cotización, primero retírala.' using errcode = '22023';
  end if;
  if v_vigente < public.hoy_mx() then
    raise exception 'La vigencia ya pasó.' using errcode = '22023';
  end if;
  insert into finanzas.cotizaciones (id, solicitud_id, conceptos, total, vigente_hasta, nota_interna)
  values (
    v_id, v_solicitud, p -> 'conceptos', (p ->> 'total')::numeric, v_vigente,
    nullif(btrim(p ->> 'nota_interna', E' \t\r\n'), '')
  )
  returning numero into v_numero;
  update public.solicitudes set estado = 'cotizada' where id = v_solicitud;
  return jsonb_build_object('id', v_id, 'numero', v_numero);
end;
$$;

-- Regresa la solicitud a recibida. Una aceptada ya no se retira; repetirla no cambia nada.
create function public.retirar_cotizacion(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_solicitud uuid;
  v_cotizacion record;
begin
  if not public.tengo_rol_de_red(array['administracion']::public.rol_app[]) then
    raise exception 'Solo Administración retira una cotización.' using errcode = '42501';
  end if;
  select c.solicitud_id into v_solicitud from finanzas.cotizaciones c where c.id = p_id;
  if not found then
    raise exception 'No encontramos esa cotización.' using errcode = '42501';
  end if;
  perform 1 from public.solicitudes s where s.id = v_solicitud for update;
  select c.aceptada_en, c.retirada_en into v_cotizacion from finanzas.cotizaciones c where c.id = p_id;
  if v_cotizacion.retirada_en is not null then
    return;
  end if;
  if v_cotizacion.aceptada_en is not null then
    raise exception 'El cliente ya aceptó esta cotización: no se puede retirar.' using errcode = '22023';
  end if;
  update finanzas.cotizaciones set retirada_en = now() where id = p_id;
  -- Una cancelada se queda cancelada.
  update public.solicitudes set estado = 'recibida' where id = v_solicitud and estado = 'cotizada';
end;
$$;

-- p_estado: programada (con p_fecha), entregada o cancelada. Comercial y Compras de red; logística, las de
-- granjas de su centro. Solo se programa lo que el cliente ya aceptó.
create function public.avanzar_solicitud(p_id uuid, p_estado text, p_fecha date default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estado text;
begin
  if not public.tengo_rol_de_red(array['comercial', 'compras']::public.rol_app[])
     and not exists (
       select 1
         from public.solicitudes s
         join public.granjas_cliente g on g.id = s.granja_id
        where s.id = p_id and public.tengo_rol_en_centro(g.centro_id, array['logistica']::public.rol_app[])
     ) then
    raise exception 'No puedes cambiar esta solicitud.' using errcode = '42501';
  end if;
  select s.estado into v_estado from public.solicitudes s where s.id = p_id for update;
  if not found then
    raise exception 'No puedes cambiar esta solicitud.' using errcode = '42501';
  end if;
  -- Repetir el último paso no cambia nada.
  if v_estado = p_estado and p_estado in ('entregada', 'cancelada') then
    return;
  end if;
  if p_estado = 'programada' and p_fecha is null then
    raise exception 'Elige la fecha de entrega.' using errcode = '22023';
  end if;
  if not coalesce(
    case p_estado
      when 'programada' then v_estado in ('confirmada', 'programada')
      when 'entregada' then v_estado = 'programada'
      when 'cancelada' then v_estado <> 'entregada'
    end, false
  ) then
    raise exception 'Una solicitud % no puede pasar a ese estado.', v_estado using errcode = '22023';
  end if;
  update public.solicitudes
     set estado = p_estado,
         fecha_programada = case when p_estado = 'programada' then p_fecha else fecha_programada end
   where id = p_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on table public.productos_catalogo, public.solicitudes, public.lineas_solicitud from public, anon, authenticated;
grant select, insert, update on table public.productos_catalogo to authenticated;
grant select on table public.solicitudes, public.lineas_solicitud to authenticated;
grant select on table public.productos_catalogo, public.solicitudes, public.lineas_solicitud to service_role;

-- Los montos solo los leen personas: ninguna función del servidor los usa.
revoke all on table finanzas.cotizaciones from public, anon, authenticated, service_role;
grant select on table finanzas.cotizaciones to authenticated;

revoke all on function
  finanzas.conceptos_validos(jsonb),
  public.portal_catalogo(uuid), public.portal_crear_solicitud(jsonb), public.portal_solicitudes(uuid),
  public.portal_solicitud(uuid), public.portal_cancelar_solicitud(uuid),
  public.portal_cotizacion(uuid), public.portal_aceptar_cotizacion(uuid),
  public.enviar_cotizacion(jsonb), public.retirar_cotizacion(uuid), public.avanzar_solicitud(uuid, text, date)
from public, anon, authenticated;

grant execute on function
  public.portal_catalogo(uuid), public.portal_crear_solicitud(jsonb), public.portal_solicitudes(uuid),
  public.portal_solicitud(uuid), public.portal_cancelar_solicitud(uuid),
  public.portal_cotizacion(uuid), public.portal_aceptar_cotizacion(uuid),
  public.enviar_cotizacion(jsonb), public.retirar_cotizacion(uuid), public.avanzar_solicitud(uuid, text, date)
to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Avisos al equipo (RF-AVI-01): mis_avisos() de 0035 con dos temas más
--    - Casos de clientes sin contestar (0039) y solicitudes por atender. Un renglón por tema, con cuántos son.
--    - Cada persona recibe solo lo que puede atender. Ningún aviso lleva montos ni lo que escribió el cliente.
--    Lo demás queda igual que en 0035.
-- -----------------------------------------------------------------------------

create or replace function public.mis_avisos(p_centro uuid default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_yo uuid := auth.uid();
  v_desde timestamptz := (public.hoy_mx() - 14)::timestamp at time zone 'America/Mexico_City';
  v_corte date := public.corte_informe(public.hoy_mx());
  v_visto timestamptz;
  v_parte jsonb;
  v_todos jsonb := '[]';
  v_faltaron text[] := '{}';
begin
  if not (case when p_centro is null then public.es_personal_interno() else public.puedo_ver_centro(p_centro) end) then
    raise exception 'No puedes ver los avisos de este centro.' using errcode = '42501';
  end if;

  select v.visto_hasta into v_visto
    from public.avisos_vistos v
   where v.persona_id = v_yo and v.centro_id is not distinct from p_centro;

  -- Alertas abiertas, a los roles que dice cada una. Un renglón por parvada (o lote) e indicador.
  begin
    select jsonb_agg(to_jsonb(x)) into v_parte
      from (
        select case g.severidad when 'critica' then 'alerta_critica' else 'alerta' end as tipo,
               'alerta:' || g.grupo as id, g.severidad = 'critica' as critico,
               case g.severidad when 'critica' then 'Alerta crítica: ' else 'Alerta: ' end
                 || case g.indicador when 'mortalidad_diaria' then 'mortalidad alta' when 'postura_minima' then 'postura baja'
                                     when 'caida_postura' then 'caída de postura' when 'nacimiento_minimo' then 'nacimiento bajo'
                                     when 'dias_alimento_minimo' then 'queda poco alimento' else 'revisa el indicador' end as titulo,
               g.lugar || ': '
                 || case g.indicador
                      when 'caida_postura' then 'bajó ' || g.cifra || case g.cifra when '1' then ' punto' else ' puntos' end
                      when 'dias_alimento_minimo' then g.cifra || case g.cifra when '1' then ' día' else ' días' end || ', el mínimo es ' || g.limite
                      when 'mortalidad_diaria' then g.cifra || ' %, el límite es ' || g.limite || ' %'
                      else g.cifra || ' %, el mínimo es ' || g.limite || ' %' end
                 || '. Del ' || public.fecha_corta(g.fecha)
                 || case when g.dias = 2 then ' y 1 día más' when g.dias > 2 then ' y ' || g.dias - 1 || ' días más' else '' end as detalle,
               g.centro_id, g.en as fecha,
               case when p_centro is null then '/mando/alertas?centro=' || g.codigo || '&alerta=' || g.grupo
                    when g.parvada_id is not null then '/centros/parvadas/' || g.parvada_id
                    when g.indicador = 'nacimiento_minimo' then '/centros/incubacion'
                    else '/centros/inventario' end as ruta
          from (
            select distinct on (a.grupo) a.*, count(*) over (partition by a.grupo) as dias, max(a.sabido_en) over (partition by a.grupo) as en
              from (
                select v.indicador, v.severidad, v.centro_id, v.parvada_id, v.lugar, v.fecha, ce.codigo,
                       trim_scale(round(v.valor, 2))::text as cifra, trim_scale(v.umbral)::text as limite,
                       -- El mismo id que idGrupo() en la app: con él, Alertas abre el renglón.
                       left(v.clave, -11) || ':' || v.severidad as grupo,
                       -- El alimento que queda no sale de una captura: avisa una vez al día mientras siga.
                       coalesce(
                         case when v.parvada_id is not null then (
                           select max(c.actualizado_en) from public.capturas c
                            where c.centro_id = v.centro_id and c.fecha = v.fecha
                              and public.parvada_de_captura(c.parvada_id, c.datos) = v.parvada_id
                              and public.codigo_de_plantilla(c.plantilla_id) in ('R-01', 'R-02'))
                              when v.indicador = 'nacimiento_minimo' then (
                           select c.actualizado_en from public.capturas c where c.id = public.uuid_o_nulo(split_part(v.clave, ':', 2))) end,
                         v.fecha::timestamp at time zone 'America/Mexico_City') as sabido_en
                  from public.v_alertas v
                  join public.centros ce on ce.id = v.centro_id
                 where v.estado = 'abierta' and (p_centro is null or v.centro_id = p_centro)
                   and public.tengo_rol_en_centro(v.centro_id, v.roles_aviso)
              ) a
             order by a.grupo, a.fecha desc
          ) g
      ) x;
    v_todos := v_todos || coalesce(v_parte, '[]');
  exception when others then
    raise warning 'Avisos: no se pudieron leer las alertas: %', sqlerrm;
    v_faltaron := v_faltaron || 'alertas'::text;
  end;

  -- Pendientes: uno urgente, uno que le toca a mi rol o lo que otra persona hizo en uno que yo anoté.
  -- Un renglón por pendiente, con lo último que pasó.
  begin
    select jsonb_agg(to_jsonb(x)) into v_parte
      from (
        select u.tipo, 'pendiente:' || u.id as id, false as critico,
               case u.tipo
                 when 'pendiente_urgente' then 'Pendiente urgente'
                 when 'pendiente_me_toca' then 'Te toca un pendiente'
                 else case u.cambio_estado when 'resuelta' then 'Se resolvió un pendiente que anotaste'
                                           when 'cancelada' then 'Se canceló un pendiente que anotaste'
                                           when 'en_atencion' then 'Ya se atiende un pendiente que anotaste'
                                           when 'abierta' then 'Se volvió a abrir un pendiente que anotaste'
                                           else case when u.solo_nota then 'Hay una nota en un pendiente que anotaste'
                                                     else 'Cambió un pendiente que anotaste' end end end as titulo,
               case when length(u.texto) > 120 then left(u.texto, 119) || '…' else u.texto end
                 || case when u.tipo = 'pendiente_cambio' and u.nota is not null
                         then case when u.texto ~ '[.?!…]\s*$' then ' ' else '. ' end || 'Nota: ' || case when length(u.nota) > 120 then left(u.nota, 119) || '…' else u.nota end else '' end as detalle,
               u.centro_id, u.en as fecha,
               case when p_centro is null then '/mando/pendientes?centro=' || u.codigo || '&toca=todos'
                    else '/centros/pendientes-centro/' || u.id end as ruta
          from (
            select distinct on (i.id) i.id, i.centro_id, i.texto, ce.codigo, m.tipo, m.en,
                   ot.estado as cambio_estado, ot.nota, num_nonnulls(ot.estado, ot.prioridad, ot.le_toca_a) = 0 as solo_nota
              from public.incidencias i
              join public.centros ce on ce.id = i.centro_id
              -- Quién lo dejó urgente y quién dijo a quién le toca, con el mismo orden que
              -- aplicar_cambio_de_incidencia() (0034). Si nadie lo cambió, quien lo anotó.
              left join lateral (
                select c.creado_en, c.creado_por from public.incidencias_cambios c
                 where c.incidencia_id = i.id and c.prioridad is not null order by c.hecho_en desc, c.id desc limit 1) pr on true
              left join lateral (
                select c.creado_en, c.creado_por from public.incidencias_cambios c
                 where c.incidencia_id = i.id and c.le_toca_a is not null order by c.hecho_en desc, c.id desc limit 1) lt on true
              left join lateral (
                select c.creado_en, c.estado, c.prioridad, c.le_toca_a, c.nota from public.incidencias_cambios c
                 where i.creado_por = v_yo and c.incidencia_id = i.id and c.creado_por is distinct from v_yo
                 order by c.creado_en desc, c.id desc limit 1) ot on true
             cross join lateral (values
               ('pendiente_urgente', 1,
                i.prioridad = 'urgente' and i.estado in ('abierta', 'en_atencion')
                  and public.tengo_rol_en_centro(i.centro_id, array['direccion', 'mvz', 'compras', 'responsable_centro', 'logistica', 'campo']::public.rol_app[]),
                coalesce(pr.creado_en, i.creado_en), case when pr.creado_en is null then i.creado_por else pr.creado_por end),
               ('pendiente_me_toca', 2,
                i.estado in ('abierta', 'en_atencion')
                  and public.tengo_rol_en_centro(i.centro_id, array[case i.le_toca_a when 'centro' then 'responsable_centro' else i.le_toca_a end]::public.rol_app[]),
                coalesce(lt.creado_en, i.creado_en), case when lt.creado_en is null then i.creado_por else lt.creado_por end),
               ('pendiente_cambio', 3, ot.creado_en is not null, ot.creado_en, null::uuid)
             ) as m (tipo, lugar, aplica, en, autor)
             where (p_centro is null or i.centro_id = p_centro)
               -- La pantalla de Mando es de estos roles.
               and (p_centro is not null or public.tengo_rol_de_red(array['direccion', 'mvz', 'compras']::public.rol_app[]))
               and m.aplica and m.en >= v_desde and m.autor is distinct from v_yo
             order by i.id, m.en desc, m.lugar
          ) u
      ) x;
    v_todos := v_todos || coalesce(v_parte, '[]');
  exception when others then
    raise warning 'Avisos: no se pudieron leer los pendientes: %', sqlerrm;
    v_faltaron := v_faltaron || 'pendientes'::text;
  end;

  -- Informe semanal. Las firmas se leen de la captura (R-21), que tiene sus permisos por fila; la copia de
  -- reportes_semanales no la lee nadie con sesión.
  begin
    select jsonb_agg(to_jsonb(x)) into v_parte
      from (
        with firma as (
          select c.centro_id, c.fecha as corte, min(c.creado_en) as en, (array_agg(c.creado_por order by c.creado_en))[1] as quien
            from public.capturas c
           where c.fecha between v_corte - 14 and v_corte and c.fecha = public.corte_informe(c.fecha)
             and (p_centro is null or c.centro_id = p_centro)
             and public.codigo_de_plantilla(c.plantilla_id) = 'R-21' and (c.datos -> 'firma') = 'true'::jsonb
           group by c.centro_id, c.fecha
        ),
        falta as (
          select ce.id as centro_id, ce.codigo, k.corte, (k.corte + 3)::timestamp at time zone 'America/Mexico_City' as martes
            from public.centros ce
            join public.arranque_centros() ar on ar.centro_id = ce.id
           cross join lateral (values (v_corte), (v_corte - 7), (v_corte - 14)) as k (corte)
           where ce.activo and (p_centro is null or ce.id = p_centro)
             and ar.arranque < k.corte
             and exists (select 1 from public.plantillas_rutina p where p.codigo = 'R-21' and p.vigente and ce.codigo = any (p.centros))
             and not exists (select 1 from firma f where f.centro_id = ce.id and f.corte = k.corte)
        )
        -- El responsable, desde el sábado y mientras sea el informe que toca.
        select 'informe_por_firmar' as tipo, 'informe_por_firmar:' || f.centro_id || ':' || f.corte as id, false as critico,
               'El informe del ' || public.fecha_corta(f.corte) || ' está listo para firmar' as titulo,
               'Revisa las cifras de sábado a viernes y fírmalo.' as detalle, f.centro_id,
               f.corte::timestamp at time zone 'America/Mexico_City' as fecha, '/centros/informe/' || f.corte as ruta
          from falta f
         where p_centro is not null and f.corte = v_corte
           and public.tengo_rol_en_centro(f.centro_id, array['responsable_centro']::public.rol_app[])
        union all
        select 'informe_sin_firmar', 'informe_sin_firmar:' || f.centro_id || ':' || f.corte, false,
               'Falta firmar el informe del ' || public.fecha_corta(f.corte),
               'Ya pasó el lunes y nadie del centro lo ha firmado.', f.centro_id, f.martes,
               '/mando/reportes?centro=' || f.codigo || '&corte=' || f.corte
          from falta f
         where p_centro is null and f.martes between v_desde and now()
           and public.tengo_rol_en_centro(f.centro_id, array['direccion']::public.rol_app[])
        union all
        select 'informe_firmado', 'informe_firmado:' || f.centro_id || ':' || f.corte, false,
               'Informe del ' || public.fecha_corta(f.corte) || ' firmado',
               coalesce('Lo firmó ' || pe.nombre || '.', 'Ya se puede leer.'), f.centro_id, f.en,
               '/mando/reportes?centro=' || ce.codigo || '&corte=' || f.corte
          from firma f
          join public.centros ce on ce.id = f.centro_id
          left join public.personas pe on pe.id = f.quien
         where p_centro is null and f.en >= v_desde and f.quien is distinct from v_yo
           and public.tengo_rol_en_centro(f.centro_id, array['direccion', 'mvz']::public.rol_app[])
      ) x;
    v_todos := v_todos || coalesce(v_parte, '[]');
  exception when others then
    raise warning 'Avisos: no se pudieron leer los informes: %', sqlerrm;
    v_faltaron := v_faltaron || 'informes'::text;
  end;

  -- Datos distintos: solo en Centros, que es donde se revisan. Cuenta todos los que faltan.
  begin
    select jsonb_agg(to_jsonb(x)) into v_parte
      from (
        select 'datos_distintos' as tipo, 'datos_distintos:' || k.centro_id as id, false as critico,
               case when count(*) = 1 then '1 dato distinto por revisar' else count(*) || ' datos distintos por revisar' end as titulo,
               'Dos celulares anotaron algo diferente en la misma captura.' as detalle,
               k.centro_id, max(k.creado_en) as fecha, '/centros/choques' as ruta
          from public.conflictos_sincronizacion k
         where k.centro_id = p_centro and k.revisado_en is null
           and public.tengo_rol_en_centro(k.centro_id, array['responsable_centro', 'mvz']::public.rol_app[])
         group by k.centro_id
        having max(k.creado_en) >= v_desde
      ) x;
    v_todos := v_todos || coalesce(v_parte, '[]');
  exception when others then
    raise warning 'Avisos: no se pudieron leer los datos distintos: %', sqlerrm;
    v_faltaron := v_faltaron || 'datos_distintos'::text;
  end;

  -- Nombres por ligar: solo Compras, en Mando. Es nuevo cuando aparece un nombre, no cada vez que se repite.
  begin
    select jsonb_agg(to_jsonb(x)) into v_parte
      from (
        select 'nombres_por_ligar' as tipo, 'nombres_por_ligar' as id, false as critico,
               case when count(*) = 1 then '1 nombre de producto por ligar' else count(*) || ' nombres de productos por ligar' end as titulo,
               'El más reciente: «' || left((array_agg(n.producto order by n.primera desc, n.clave))[1], 80) || '». Mientras no se ligue, no suma en la bodega.' as detalle,
               null::uuid as centro_id, max(n.primera) as fecha, '/mando/administracion/productos' as ruta
          from (
            select l.producto_clave as clave, l.producto, min(c.creado_en) as primera
              from public.v_nombres_por_ligar l
              join public.v_movimientos_inventario m on m.insumo_id is null and public.clave_insumo(m.producto) = l.producto_clave
              join public.capturas c on c.id = m.id
             group by l.producto_clave, l.producto
          ) n
         where p_centro is null and public.tengo_rol_de_red(array['compras']::public.rol_app[])
        having max(n.primera) >= v_desde
      ) x;
    v_todos := v_todos || coalesce(v_parte, '[]');
  exception when others then
    raise warning 'Avisos: no se pudieron leer los nombres por ligar: %', sqlerrm;
    v_faltaron := v_faltaron || 'nombres_por_ligar'::text;
  end;

  -- Casos de clientes sin contestar: el último mensaje es del cliente. A quien los puede atender: en Mando,
  -- los roles de red; en Centros, logística, los de granjas de ese centro. Es nuevo con cada mensaje.
  begin
    select jsonb_agg(to_jsonb(x)) into v_parte
      from (
        select 'casos_clientes' as tipo, 'casos_clientes' as id, false as critico,
               case when count(*) = 1 then '1 caso de cliente sin contestar' else count(*) || ' casos de clientes sin contestar' end as titulo,
               case when count(*) = 1 then case when bool_or(c.urgente) then 'Es urgente.' else 'Espera respuesta del equipo.' end
                    else case count(*) filter (where c.urgente) when 0 then 'Esperan respuesta del equipo.' when 1 then '1 es urgente.'
                                                                else count(*) filter (where c.urgente) || ' son urgentes.' end end as detalle,
               p_centro as centro_id, max(c.en) as fecha,
               case when p_centro is null then '/mando/clientes?parte=incidencias' else '/centros/clientes' end as ruta
          from (
            select i.urgencia = 'urgente' as urgente, u.creado_en as en
              from public.incidencias_cliente i
              left join public.granjas_cliente g on g.id = i.granja_id
             cross join lateral (
               select m.del_cliente, m.creado_en from public.mensajes_incidencia m
                where m.incidencia_id = i.id order by m.creado_en desc, m.id desc limit 1) u
             where i.estado not in ('resuelta', 'cerrada') and u.del_cliente
               and case when p_centro is null then public.tengo_rol_de_red(array['comercial', 'mvz', 'administracion']::public.rol_app[])
                        else g.centro_id = p_centro and public.tengo_rol_en_centro(p_centro, array['logistica']::public.rol_app[]) end
               and public.puedo_atender_incidencia(i.id)
          ) c
        having max(c.en) >= v_desde
      ) x;
    v_todos := v_todos || coalesce(v_parte, '[]');
  exception when others then
    raise warning 'Avisos: no se pudieron leer los casos de clientes: %', sqlerrm;
    v_faltaron := v_faltaron || 'casos_clientes'::text;
  end;

  -- Solicitudes de clientes: por cotizar, a Administración; por programar, a Comercial y Compras y, en
  -- Centros, a logística las de granjas de ese centro. Sin montos: esos solo viven en finanzas.
  begin
    select jsonb_agg(to_jsonb(x)) into v_parte
      from (
        select 'solicitudes_clientes' as tipo, 'solicitudes_clientes' as id, false as critico,
               case when count(*) = 1 then '1 solicitud por atender' else count(*) || ' solicitudes por atender' end as titulo,
               concat_ws(' ', 'Por cotizar: ' || nullif(count(*) filter (where c.estado = 'recibida'), 0) || '.',
                              'Por programar: ' || nullif(count(*) filter (where c.estado = 'confirmada'), 0) || '.') as detalle,
               p_centro as centro_id, max(c.en) as fecha,
               case when p_centro is null then '/mando/clientes?parte=solicitudes' else '/centros/clientes' end as ruta
          from (
            -- Recibida, cuando el cliente la hizo; confirmada, cuando la aceptó.
            select s.estado, case s.estado when 'recibida' then s.creado_en else s.actualizado_en end as en
              from public.solicitudes s
              left join public.granjas_cliente g on g.id = s.granja_id
             where case s.estado
                     when 'recibida' then p_centro is null and public.tengo_rol_de_red(array['administracion']::public.rol_app[])
                     when 'confirmada' then
                       case when p_centro is null then public.tengo_rol_de_red(array['comercial', 'compras']::public.rol_app[])
                            else g.centro_id = p_centro and public.tengo_rol_en_centro(p_centro, array['logistica']::public.rol_app[]) end
                     else false end
          ) c
        having max(c.en) >= v_desde
      ) x;
    v_todos := v_todos || coalesce(v_parte, '[]');
  exception when others then
    raise warning 'Avisos: no se pudieron leer las solicitudes de clientes: %', sqlerrm;
    v_faltaron := v_faltaron || 'solicitudes_clientes'::text;
  end;

  -- Más de 3 del mismo tema y centro van en un renglón. Lo nuevo y lo ya visto no se juntan: si no, uno
  -- nuevo volvería a mostrar como nuevos los anteriores.
  return jsonb_build_object(
    'calculado_en', now(),
    'visto_hasta', v_visto,
    'faltaron', to_jsonb(v_faltaron),
    'avisos', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', r.id, 'tipo', r.tipo, 'critico', r.critico, 'titulo', r.titulo, 'detalle', r.detalle,
               'centro_id', r.centro_id, 'centro', ce.nombre, 'fecha', r.fecha, 'ruta', r.ruta
             ) order by r.nuevo desc, r.critico desc, r.fecha desc, r.id), '[]'::jsonb)
        from (
          select distinct on (case when t.cuantos > 3 then t.tipo || ':' || t.centro_id || ':' || t.nuevo else t.id end)
                 case when t.cuantos > 3 then t.tipo || ':' || t.centro_id || case when t.nuevo then '' else ':vistos' end else t.id end as id,
                 t.tipo, t.critico, t.centro_id, t.fecha, t.nuevo,
                 case when t.cuantos > 3 then t.cuantos || case t.tipo
                        when 'alerta_critica' then ' alertas críticas'
                        when 'alerta' then ' alertas'
                        when 'pendiente_urgente' then ' pendientes urgentes'
                        when 'pendiente_me_toca' then ' pendientes que te tocan'
                        when 'pendiente_cambio' then ' cambios en pendientes que anotaste'
                        else ' avisos' end
                      else t.titulo end as titulo,
                 case when t.cuantos > 3 then 'Lo más reciente: ' || t.detalle else t.detalle end as detalle,
                 case when t.cuantos <= 3 or t.rutas = 1 then t.ruta
                      when p_centro is null then split_part(t.ruta, '&', 1) || case when t.tipo like 'pendiente%' then '&toca=todos' else '' end
                      when t.tipo like 'pendiente%' then '/centros/pendientes-centro'
                      else '/centros/parvadas' end as ruta
            from (
              select f.*, count(*) over tema as cuantos,
                     case when min(f.ruta) over tema = max(f.ruta) over tema then 1 else 2 end as rutas
                from (
                  select a.*, v_visto is null or a.fecha > v_visto as nuevo
                    from jsonb_to_recordset(v_todos) as a
                         (tipo text, id text, critico boolean, titulo text, detalle text, centro_id uuid, fecha timestamptz, ruta text)
                ) f
              window tema as (partition by f.tipo, f.centro_id, f.nuevo)
            ) t
           order by case when t.cuantos > 3 then t.tipo || ':' || t.centro_id || ':' || t.nuevo else t.id end, t.fecha desc, t.id
        ) r
        left join public.centros ce on ce.id = r.centro_id
    )
  );
end;
$$;

revoke all on function public.mis_avisos(uuid) from public, anon, authenticated;
grant execute on function public.mis_avisos(uuid) to authenticated;
