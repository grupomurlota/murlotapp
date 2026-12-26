-- =============================================================================
-- MurlotApp · 0042_portal_pedidos.sql
-- Pedidos recurrentes de huevo para empresas, sus entregas con evidencia y el origen del huevo (RF-POR-10).
--   - pedidos_huevo y lineas_pedido: qué se entrega, dónde y qué días. Sin montos.
--   - entregas_pedido: solo se guarda una entrega cuando alguien la entrega, la cambia de fecha o la cancela.
--     Las demás se calculan al leer, con fechas_de_pedido().
--   - origenes_entrega: de dónde viene el huevo de cada entrega.
--   - Las fotos van en el bucket «portal», «organización/pedido/uuid.jpg». El tope diario de cada organización
--     cuenta las que suben sus personas; las del equipo van aparte.
-- Se escribe solo con funciones. El cliente lee con portal_mis_pedidos().
--
-- Decisiones (SUPUESTO):
--   - Los pedidos los crean Comercial y Administrador de la app. Para cambiar uno, el cliente abre un caso.
--   - El cliente ve comunidad, municipio y estado de origen. El productor es solo para el equipo.
--   - El centro ve el nombre del lugar que recibe, no el de la organización.
--   - Los días que un pedido estuvo en pausa no dejan entregas atrasadas. Al cambiar sus días, la cuenta de
--     lo atrasado empieza de nuevo.
--   - Una entregada se corrige hasta 7 días después de registrarla. Ya no se cancela ni se cambia de fecha.
--   - Una entrega se cambia a un día de los próximos 14: es lo que muestra la lista del equipo.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------

create table public.pedidos_huevo (
  id               uuid primary key,
  -- Sale del id, no de un consecutivo. Si choca, la app crea otro id y reintenta (23505).
  folio            text not null generated always as ('P-' || upper(left(id::text, 8))) stored unique,
  organizacion_id  uuid not null references public.organizaciones (id) on delete restrict,
  -- El lugar que recibe.
  nombre           text not null check (length(btrim(nombre, E' \t\r\n')) between 1 and 200),
  -- El centro que entrega. Nulo = lo lleva Comercial.
  centro_id        uuid references public.centros (id) on delete restrict,
  frecuencia       text not null check (frecuencia in ('semanal', 'quincenal', 'mensual')),
  -- 1 lunes a 7 domingo. Vacío en mensual: se entrega el día del mes de «inicio».
  dias             smallint[] not null default '{}'
                     check (dias <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[] and cardinality(dias) <= 7),
  inicio           date not null check (isfinite(inicio)),
  fin              date check (isfinite(fin)),
  estado           text not null default 'activo' check (estado in ('activo', 'pausado', 'terminado')),
  lugar_entrega    text check (length(lugar_entrega) <= 200),
  -- Las lee el cliente.
  indicaciones     text check (length(indicaciones) <= 2000),
  -- Días sin entregas por hacer: pausas, y lo anterior a un cambio de días o a alargar el fin. Lo lleva
  -- guardar_pedido().
  sin_entregas     datemultirange not null default '{}',
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  constraint pedidos_huevo_fechas check (fin >= inicio),
  constraint pedidos_huevo_dias check ((frecuencia = 'mensual') = (cardinality(dias) = 0))
);

comment on table public.pedidos_huevo is
  'Pedidos recurrentes de empresas (RF-POR-10), sin montos. Se escriben solo con guardar_pedido().';

create index pedidos_huevo_organizacion_idx on public.pedidos_huevo (organizacion_id);
create index pedidos_huevo_centro_idx on public.pedidos_huevo (centro_id);

create table public.lineas_pedido (
  pedido_id    uuid not null references public.pedidos_huevo (id) on delete restrict,
  producto_id  uuid not null references public.productos_catalogo (id) on delete restrict,
  -- Copias del catálogo al guardar el pedido.
  nombre       text not null,
  unidad       text not null,
  -- El máximo también deja fuera NaN.
  cantidad     numeric(10, 2) not null check (cantidad > 0 and cantidad <= 1000000),
  primary key (pedido_id, producto_id)
);

comment on table public.lineas_pedido is 'Qué huevo y cuánto lleva cada entrega de un pedido.';

create index lineas_pedido_producto_idx on public.lineas_pedido (producto_id);

-- ¿Las líneas tienen la forma que lee el cliente? Hasta 10, cada una con nombre, cantidad y unidad, y nada
-- más: una clave de sobra se rechaza.
create function public.lineas_entrega_validas(lineas jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  l jsonb;
begin
  if jsonb_typeof(lineas) is distinct from 'array' or jsonb_array_length(lineas) > 10 then
    return false;
  end if;
  for l in select value from jsonb_array_elements(lineas) loop
    if jsonb_typeof(l) <> 'object'
       or not l ?& array['nombre', 'cantidad', 'unidad']
       or l - array['nombre', 'cantidad', 'unidad'] <> '{}'::jsonb
       or jsonb_typeof(l -> 'nombre') <> 'string' or length(btrim(l ->> 'nombre', E' \t\r\n')) not between 1 and 200
       or jsonb_typeof(l -> 'unidad') <> 'string' or length(btrim(l ->> 'unidad', E' \t\r\n')) not between 1 and 200
       or jsonb_typeof(l -> 'cantidad') <> 'number' then
      return false;
    end if;
    -- Aparte: aquí ya se sabe que es un número.
    if (l ->> 'cantidad')::numeric <= 0 or (l ->> 'cantidad')::numeric > 1000000 then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

create table public.entregas_pedido (
  id               uuid primary key,
  pedido_id        uuid not null references public.pedidos_huevo (id) on delete restrict,
  -- La del plan. No cambia.
  fecha            date not null check (isfinite(fecha)),
  -- El día que se entregó o se va a entregar.
  fecha_efectiva   date not null check (isfinite(fecha_efectiva)),
  estado           text not null check (estado in ('programada', 'entregada', 'cancelada')),
  -- Cuándo se registró como entregada.
  entregada_en     timestamptz,
  -- Lo que se entregó de verdad.
  lineas           jsonb not null default '[]' check (public.lineas_entrega_validas(lineas)),
  -- La lee el cliente cuando la entrega está entregada o cancelada.
  nota_cliente     text check (length(nota_cliente) <= 2000),
  -- Solo para el equipo. No sale en el portal.
  nota_interna     text check (length(nota_interna) <= 2000),
  -- Rutas en el bucket «portal».
  fotos            text[] not null default '{}' check (cardinality(fotos) <= 3),
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  constraint entregas_pedido_una_por_fecha unique (pedido_id, fecha),
  constraint entregas_pedido_entregada
    check ((estado = 'entregada') = (entregada_en is not null) and (estado = 'entregada') = (lineas <> '[]'))
);

comment on table public.entregas_pedido is
  'Entregas que alguien registró, cambió de fecha o canceló. Las demás se calculan al leer.';

create table public.origenes_entrega (
  id          uuid primary key default gen_random_uuid(),
  entrega_id  uuid not null references public.entregas_pedido (id) on delete restrict,
  -- La recepción de acopio (R-16) de donde salió, si se eligió una.
  captura_id  uuid references public.capturas (id) on delete restrict,
  -- Solo para el equipo. No sale en el portal.
  productor   text check (length(productor) <= 200),
  comunidad   text check (length(comunidad) <= 200),
  municipio   text check (length(municipio) <= 200),
  estado      text check (length(estado) <= 200),
  constraint origenes_entrega_con_algo check (num_nonnulls(productor, comunidad, municipio, estado) > 0)
);

comment on table public.origenes_entrega is
  'De dónde viene el huevo de cada entrega. El cliente ve comunidad, municipio y estado; el productor, solo el equipo.';

create index origenes_entrega_entrega_idx on public.origenes_entrega (entrega_id);
create index origenes_entrega_captura_idx on public.origenes_entrega (captura_id);

create trigger pedidos_huevo_columnas_comunes before insert or update on public.pedidos_huevo
  for each row execute function public.fijar_columnas_comunes();
create trigger entregas_pedido_columnas_comunes before insert or update on public.entregas_pedido
  for each row execute function public.fijar_columnas_comunes();

create trigger pedidos_huevo_auditar after insert or update or delete on public.pedidos_huevo
  for each row execute function public.auditar();
create trigger lineas_pedido_auditar after insert or update or delete on public.lineas_pedido
  for each row execute function public.auditar();
create trigger entregas_pedido_auditar after insert or update or delete on public.entregas_pedido
  for each row execute function public.auditar();
create trigger origenes_entrega_auditar after insert or update or delete on public.origenes_entrega
  for each row execute function public.auditar();

-- -----------------------------------------------------------------------------
-- 2. Quién ve y quién registra. Un cliente no tiene ningún permiso en las tablas.
-- -----------------------------------------------------------------------------

create function public.puedo_ver_pedido(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.pedidos_huevo p
     where p.id = p_id
       and ((select public.tengo_rol_de_red(array['direccion', 'compras', 'comercial', 'administracion', 'admin_app']::public.rol_app[]))
            or public.tengo_rol_en_centro(p.centro_id, array['responsable_centro', 'logistica']::public.rol_app[]))
  );
$$;

create function public.puedo_registrar_entrega(p_pedido uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.pedidos_huevo p
     where p.id = p_pedido
       and ((select public.tengo_rol_de_red(array['comercial', 'compras']::public.rol_app[]))
            or public.tengo_rol_en_centro(p.centro_id, array['logistica']::public.rol_app[]))
  );
$$;

alter table public.pedidos_huevo enable row level security;
alter table public.lineas_pedido enable row level security;
alter table public.entregas_pedido enable row level security;
alter table public.origenes_entrega enable row level security;

create policy pedidos_huevo_ver on public.pedidos_huevo
  for select to authenticated using (public.puedo_ver_pedido(id));
create policy lineas_pedido_ver on public.lineas_pedido
  for select to authenticated using (public.puedo_ver_pedido(pedido_id));
create policy entregas_pedido_ver on public.entregas_pedido
  for select to authenticated using (public.puedo_ver_pedido(pedido_id));
-- Los ve quien ve la entrega: la consulta pasa por la política de entregas_pedido.
create policy origenes_entrega_ver on public.origenes_entrega
  for select to authenticated
  using (exists (select 1 from public.entregas_pedido e where e.id = entrega_id));

-- -----------------------------------------------------------------------------
-- 3. Fotos: bucket «portal» (0039), «organización/pedido/uuid.jpg». Nadie cambia ni borra.
-- -----------------------------------------------------------------------------

create function public.puedo_subir_foto_de_entrega(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.pedidos_huevo p
     where array[p.organizacion_id, p.id] = public.carpeta_de_foto_portal(p_ruta)
       and public.puedo_registrar_entrega(p.id)
  );
$$;

create function public.puedo_ver_foto_de_entrega(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.pedidos_huevo p
     where array[p.organizacion_id, p.id] = public.carpeta_de_foto_portal(p_ruta)
       and public.puedo_ver_pedido(p.id)
  );
$$;

-- Al cliente, solo las fotos de una entrega ya entregada de su organización.
create function public.portal_puede_ver_foto_entrega(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.es_cliente_de((public.carpeta_de_foto_portal(p_ruta))[1])
     and exists (
       select 1
         from public.pedidos_huevo p
         join public.entregas_pedido e on e.pedido_id = p.id
        where array[p.organizacion_id, p.id] = public.carpeta_de_foto_portal(p_ruta)
          and e.estado = 'entregada'
          and p_ruta = any (e.fotos)
     );
$$;

-- Como en 0039: el tope de 60 fotos en 24 horas es de toda la organización. Cuenta las que subieron las personas
-- que son o fueron sus clientes; las del equipo no.
create or replace function public.portal_puede_subir_foto(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.es_cliente_de((public.carpeta_de_foto_portal(p_ruta))[1])
     and (
       select count(*)
         from storage.objects o
        where o.bucket_id = 'portal'
          and starts_with(o.name, split_part(p_ruta, '/', 1) || '/')
          and o.created_at > now() - interval '24 hours'
          and exists (
            select 1
              from public.membresias m
             where m.persona_id = o.owner
               and m.organizacion_id = (public.carpeta_de_foto_portal(p_ruta))[1]
               and m.rol in ('cliente_admin', 'cliente_usuario')
          )
     ) < 60;
$$;

-- El case fija el orden: las funciones solo corren con las fotos de este bucket.
create policy portal_entregas_subir on storage.objects
  for insert to authenticated
  with check (case when bucket_id = 'portal' then public.puedo_subir_foto_de_entrega(name) else false end);
create policy portal_entregas_ver on storage.objects
  for select to authenticated
  using (
    case when bucket_id = 'portal'
         then public.puedo_ver_foto_de_entrega(name) or public.portal_puede_ver_foto_entrega(name)
         else false end
  );

-- -----------------------------------------------------------------------------
-- 4. Fechas. Uso interno.
-- -----------------------------------------------------------------------------

-- Las fechas del plan de un pedido, de p_desde a p_hasta:
--   - semanal: los días marcados;
--   - quincenal: los días marcados, una semana sí y otra no, contadas desde el lunes de la semana de «inicio»;
--   - mensual: el día del mes de «inicio», o el último del mes si no existe.
create function public.fechas_de_pedido(p_pedido public.pedidos_huevo, p_desde date, p_hasta date)
returns setof date
language sql
stable
set search_path = ''
as $$
  select f
    from generate_series(0, least(p_hasta, p_pedido.fin) - greatest(p_desde, p_pedido.inicio)) n
   cross join lateral (select greatest(p_desde, p_pedido.inicio) + n as f) x
   where not f <@ p_pedido.sin_entregas
     and case p_pedido.frecuencia
           when 'mensual' then
             extract(day from f) = least(extract(day from p_pedido.inicio), extract(day from date_trunc('month', f::timestamp) + interval '1 month - 1 day'))
           else
             extract(isodow from f)::smallint = any (p_pedido.dias)
             and (p_pedido.frecuencia = 'semanal'
                  or (date_trunc('week', f::timestamp)::date - date_trunc('week', p_pedido.inicio::timestamp)::date) / 7 % 2 = 0)
         end;
$$;

-- Entregas guardadas y calculadas de un pedido, sin repetir, con fecha efectiva de p_desde a p_hasta. Las
-- calculadas no tienen id. Las que siguen por entregarse no salen en un día sin entregas, ni si tocaban después
-- del fin.
create function public.agenda_de_pedido(p_pedido public.pedidos_huevo, p_desde date, p_hasta date)
returns table (entrega_id uuid, fecha date, fecha_efectiva date, estado text)
language sql
stable
set search_path = ''
as $$
  select e.id, e.fecha, e.fecha_efectiva, e.estado
    from public.entregas_pedido e
   where e.pedido_id = p_pedido.id
     and e.fecha_efectiva between p_desde and p_hasta
     and (e.estado <> 'programada' or (not e.fecha_efectiva <@ p_pedido.sin_entregas and e.fecha <= coalesce(p_pedido.fin, 'infinity')))
  union all
  select null, f, f, 'programada'
    from public.fechas_de_pedido(p_pedido, p_desde, p_hasta) f
   where not exists (select 1 from public.entregas_pedido e where e.pedido_id = p_pedido.id and e.fecha = f);
$$;

create function public.lineas_de_pedido(p_pedido uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('nombre', l.nombre, 'cantidad', l.cantidad, 'unidad', l.unidad) order by l.nombre, l.producto_id), '[]'::jsonb)
    from public.lineas_pedido l
   where l.pedido_id = p_pedido;
$$;

-- -----------------------------------------------------------------------------
-- 5. El equipo
-- -----------------------------------------------------------------------------

-- p: {id, organizacion_id, nombre, centro_id, frecuencia, dias, inicio, fin, estado, lugar_entrega, indicaciones,
-- lineas: [{producto_id, cantidad}]}. Crea el pedido o lo deja como viene; contesta {id, folio}. Sin estado, uno
-- nuevo nace activo y otro se queda como está.
create function public.guardar_pedido(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id constant uuid := (p ->> 'id')::uuid;
  v_org constant uuid := (p ->> 'organizacion_id')::uuid;
  v_nombre constant text := btrim(p ->> 'nombre', E' \t\r\n');
  v_frecuencia constant text := p ->> 'frecuencia';
  v_inicio constant date := (p ->> 'inicio')::date;
  v_lugar constant text := nullif(btrim(p ->> 'lugar_entrega', E' \t\r\n'), '');
  v_indicaciones constant text := nullif(btrim(p ->> 'indicaciones', E' \t\r\n'), '');
  v_lineas constant jsonb := p -> 'lineas';
  v_antes public.pedidos_huevo%rowtype;
  v_dias smallint[] := '{}';
  v_estado text;
  v_sin datemultirange;
  v_guardadas integer;
begin
  if not public.tengo_rol_de_red(array['comercial', 'admin_app']::public.rol_app[]) then
    raise exception 'Solo Comercial guarda pedidos.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.avisos_privacidad) then
    raise exception 'Primero publica el aviso de privacidad.' using errcode = '22023';
  end if;
  if v_frecuencia <> 'mensual' then
    select coalesce(array_agg(distinct d::smallint order by d::smallint), '{}') into v_dias
      from jsonb_array_elements_text(coalesce(nullif(p -> 'dias', 'null'), '[]')) d;
  end if;

  v_estado := coalesce(p ->> 'estado', 'activo');
  insert into public.pedidos_huevo (id, organizacion_id, nombre, centro_id, frecuencia, dias, inicio, fin, estado, lugar_entrega, indicaciones, sin_entregas)
  values (
    v_id, v_org, v_nombre, (p ->> 'centro_id')::uuid, v_frecuencia, v_dias, v_inicio, (p ->> 'fin')::date, v_estado, v_lugar, v_indicaciones,
    case when v_estado = 'activo' then '{}' else datemultirange(daterange(public.hoy_mx() + 1, null)) end
  )
  on conflict (id) do nothing;

  if found then
    if not exists (
      select 1 from public.organizaciones o where o.id = v_org and o.tipo = 'empresa' and o.activa and o.archivado_en is null
    ) then
      raise exception 'Elige una empresa activa.' using errcode = '22023';
    end if;
  else
    -- Con el candado, dos cambios al mismo pedido van uno después del otro.
    select * into v_antes from public.pedidos_huevo x where x.id = v_id for update;
    if v_antes.organizacion_id is distinct from v_org then
      raise exception 'Un pedido no cambia de empresa.' using errcode = '22023';
    end if;
    v_estado := coalesce(p ->> 'estado', v_antes.estado);
    if v_antes.estado = 'terminado' and v_estado <> 'terminado' then
      raise exception 'Este pedido ya terminó. Crea uno nuevo.' using errcode = '22023';
    end if;
    v_sin := v_antes.sin_entregas;
    if (v_antes.frecuencia, v_antes.dias, v_antes.inicio) is distinct from (v_frecuencia, v_dias, v_inicio) then
      v_sin := v_sin + datemultirange(daterange(null, public.hoy_mx()));
    end if;
    if v_antes.fin < public.hoy_mx() and v_antes.fin < coalesce((p ->> 'fin')::date, 'infinity') then
      v_sin := v_sin + datemultirange(daterange(v_antes.fin + 1, public.hoy_mx()));
    end if;
    if v_estado = 'activo' and v_antes.estado <> 'activo' then
      v_sin := v_sin - datemultirange(daterange(public.hoy_mx(), null));
    elsif v_estado <> 'activo' and v_antes.estado = 'activo' then
      v_sin := v_sin + datemultirange(daterange(public.hoy_mx() + 1, null));
    end if;
    update public.pedidos_huevo
       set nombre = v_nombre, centro_id = (p ->> 'centro_id')::uuid, frecuencia = v_frecuencia, dias = v_dias, inicio = v_inicio,
           fin = (p ->> 'fin')::date, estado = v_estado, lugar_entrega = v_lugar, indicaciones = v_indicaciones, sin_entregas = v_sin
     where id = v_id;
  end if;

  if jsonb_typeof(v_lineas) is distinct from 'array' or jsonb_array_length(v_lineas) not between 1 and 10 then
    raise exception 'Elige de 1 a 10 productos.' using errcode = '22023';
  end if;
  if (select count(distinct l.producto_id) from jsonb_to_recordset(v_lineas) as l (producto_id uuid)) <> jsonb_array_length(v_lineas) then
    raise exception 'Un producto está repetido.' using errcode = '22023';
  end if;
  delete from public.lineas_pedido l
   where l.pedido_id = v_id
     and l.producto_id not in (select n.producto_id from jsonb_to_recordset(v_lineas) as n (producto_id uuid));
  -- Nombre y unidad salen del catálogo.
  insert into public.lineas_pedido (pedido_id, producto_id, nombre, unidad, cantidad)
  select v_id, pr.id, pr.nombre, pr.unidad, l.cantidad
    from jsonb_to_recordset(v_lineas) as l (producto_id uuid, cantidad numeric)
    join public.productos_catalogo pr on pr.id = l.producto_id and pr.categoria = 'huevo'
  on conflict (pedido_id, producto_id) do update
     set nombre = excluded.nombre, unidad = excluded.unidad, cantidad = excluded.cantidad;
  get diagnostics v_guardadas = row_count;
  if v_guardadas <> jsonb_array_length(v_lineas) then
    raise exception 'Elige productos de huevo del catálogo.' using errcode = '22023';
  end if;

  return (select jsonb_build_object('id', x.id, 'folio', x.folio) from public.pedidos_huevo x where x.id = v_id);
end;
$$;

-- [{entrega_id | null, pedido_id, carpeta, folio, nombre, lugar_entrega, indicaciones, centro_id, fecha,
--   fecha_efectiva, estado, entregada_en, lineas, nota_cliente, nota_interna, fotos,
--   origenes: [{captura_id, productor, comunidad, municipio, estado}]}]
-- Las de los pedidos que puede ver quien llama, guardadas y calculadas, por fecha efectiva. Sin p_centro, todas.
-- «lineas» es lo entregado; si todavía no se entrega o se canceló, lo que pide el pedido. «carpeta» es la de sus fotos.
create function public.entregas_del_equipo(p_centro uuid, p_desde date, p_hasta date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_de_centro constant public.rol_app[] := array['responsable_centro', 'logistica'];
begin
  if not (
    public.tengo_rol_de_red(array['direccion', 'compras', 'comercial', 'administracion', 'admin_app']::public.rol_app[])
    or case when p_centro is null then public.tengo_rol(v_de_centro) else public.tengo_rol_en_centro(p_centro, v_de_centro) end
  ) then
    raise exception 'No puedes ver estas entregas.' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta - p_desde not between 0 and 92 then
    raise exception 'Pide hasta 92 días.' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'entrega_id', a.entrega_id,
      'pedido_id', p.id,
      'carpeta', p.organizacion_id || '/' || p.id,
      'folio', p.folio,
      'nombre', p.nombre,
      'lugar_entrega', p.lugar_entrega,
      'indicaciones', p.indicaciones,
      'centro_id', p.centro_id,
      'fecha', a.fecha,
      'fecha_efectiva', a.fecha_efectiva,
      'estado', a.estado,
      'entregada_en', e.entregada_en,
      'lineas', case when a.estado = 'entregada' then e.lineas else public.lineas_de_pedido(p.id) end,
      'nota_cliente', e.nota_cliente,
      'nota_interna', e.nota_interna,
      'fotos', coalesce(e.fotos, '{}'),
      'origenes', coalesce((
        select jsonb_agg(jsonb_build_object(
          'captura_id', o.captura_id, 'productor', o.productor, 'comunidad', o.comunidad, 'municipio', o.municipio, 'estado', o.estado
        ) order by o.productor, o.comunidad, o.id)
          from public.origenes_entrega o
         where o.entrega_id = a.entrega_id
      ), '[]'::jsonb)
    ) order by a.fecha_efectiva, p.nombre, p.id, a.fecha)
      from public.pedidos_huevo p
     cross join lateral public.agenda_de_pedido(p, p_desde, p_hasta) a
      left join public.entregas_pedido e on e.id = a.entrega_id
     where (p_centro is null or p.centro_id = p_centro)
       and public.puedo_ver_pedido(p.id)
  ), '[]'::jsonb);
end;
$$;

-- p: {id, pedido_id, fecha, estado, fecha_efectiva, lineas, nota_cliente, nota_interna, fotos, origenes}. Deja la
-- entrega de esa fecha como viene y contesta {id}. Si ya estaba guardada con otro id, actualiza esa y contesta el
-- suyo: reenviar no duplica. Las líneas se guardan solo al entregar.
create function public.registrar_entrega(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := (p ->> 'id')::uuid;
  v_fecha constant date := (p ->> 'fecha')::date;
  v_efectiva constant date := coalesce((p ->> 'fecha_efectiva')::date, v_fecha);
  v_estado constant text := p ->> 'estado';
  v_origenes constant jsonb := coalesce(nullif(p -> 'origenes', 'null'), '[]');
  v_pedido public.pedidos_huevo%rowtype;
  v_antes public.entregas_pedido%rowtype;
  v_fotos text[];
begin
  if not public.puedo_registrar_entrega((p ->> 'pedido_id')::uuid) then
    raise exception 'No puedes registrar entregas de este pedido.' using errcode = '42501';
  end if;
  -- Con el candado, dos personas que registran la misma entrega van una después de la otra.
  select * into v_pedido from public.pedidos_huevo x where x.id = (p ->> 'pedido_id')::uuid for update;
  select * into v_antes from public.entregas_pedido e where e.pedido_id = v_pedido.id and e.fecha = v_fecha;

  if v_fecha is null
     or (v_antes.id is null and not exists (select 1 from public.fechas_de_pedido(v_pedido, v_fecha, v_fecha))) then
    raise exception 'Esa fecha no es de este pedido.' using errcode = '22023';
  end if;
  if v_antes.estado = 'entregada' and v_antes.entregada_en < now() - interval '7 days' then
    raise exception 'Esta entrega se registró hace más de 7 días: ya no se puede corregir.' using errcode = '22023';
  end if;
  if v_estado = 'entregada' and v_efectiva > public.hoy_mx() then
    raise exception 'Una entrega no se registra con fecha futura.' using errcode = '22023';
  end if;
  if v_antes.estado = 'entregada' and v_estado <> 'entregada' then
    raise exception 'Alguien más ya registró esta entrega. Vuelve a cargar la lista.' using errcode = '22023';
  end if;
  if v_estado = 'programada' and v_efectiva > public.hoy_mx() + 14 then
    raise exception 'Elige un día de los próximos 14.' using errcode = '22023';
  end if;
  if v_estado = 'entregada' and coalesce(p -> 'lineas', '[]') in ('[]', 'null') then
    raise exception 'Anota lo que se entregó.' using errcode = '22023';
  end if;
  if jsonb_array_length(v_origenes) > 20 then
    raise exception 'Anota hasta 20 orígenes.' using errcode = '22023';
  end if;

  select coalesce(array_agg(f), '{}') into v_fotos
    from jsonb_array_elements_text(coalesce(nullif(p -> 'fotos', 'null'), '[]')) f;
  -- Cada foto ya estaba en la entrega, o es de este pedido, ya se subió y la subió quien la manda.
  if exists (
    select 1
      from unnest(v_fotos) f
     where not coalesce(f = any (v_antes.fotos), false)
       and not exists (
         select 1
           from storage.objects o
          where o.bucket_id = 'portal'
            and o.name = f
            and o.owner = auth.uid()
            and public.carpeta_de_foto_portal(o.name) = array[v_pedido.organizacion_id, v_pedido.id]
       )
  ) then
    raise exception 'Una foto no se subió o no es de este pedido.' using errcode = '42501';
  end if;
  -- Cada recepción ya estaba en la entrega, o es de acopio y del centro que entrega.
  if exists (
    select 1
      from jsonb_to_recordset(v_origenes) as n (captura_id uuid)
     where n.captura_id is not null
       and not exists (select 1 from public.origenes_entrega o where o.entrega_id = v_antes.id and o.captura_id = n.captura_id)
       and not exists (
         select 1
           from public.capturas c
          where c.id = n.captura_id and c.centro_id = v_pedido.centro_id and public.codigo_de_plantilla(c.plantilla_id) = 'R-16'
       )
  ) then
    raise exception 'Una recepción no es del centro que entrega.' using errcode = '42501';
  end if;

  if v_antes.id is null then
    insert into public.entregas_pedido (id, pedido_id, fecha, fecha_efectiva, estado, entregada_en, lineas, nota_cliente, nota_interna, fotos)
    values (
      v_id, v_pedido.id, v_fecha, v_efectiva, v_estado, case when v_estado = 'entregada' then now() end,
      case when v_estado = 'entregada' then p -> 'lineas' else '[]' end,
      nullif(btrim(p ->> 'nota_cliente', E' \t\r\n'), ''), nullif(btrim(p ->> 'nota_interna', E' \t\r\n'), ''), v_fotos
    )
    on conflict (id) do nothing;
    if not found then
      -- Ese id ya es de otra entrega.
      raise exception 'No se pudo guardar la entrega.' using errcode = '42501';
    end if;
  else
    v_id := v_antes.id;
    update public.entregas_pedido
       set fecha_efectiva = v_efectiva,
           estado = v_estado,
           entregada_en = case when v_estado = 'entregada' then coalesce(entregada_en, now()) end,
           lineas = case when v_estado = 'entregada' then p -> 'lineas' else '[]' end,
           nota_cliente = nullif(btrim(p ->> 'nota_cliente', E' \t\r\n'), ''),
           nota_interna = nullif(btrim(p ->> 'nota_interna', E' \t\r\n'), ''),
           fotos = v_fotos
     where id = v_id;
    delete from public.origenes_entrega where entrega_id = v_id;
  end if;

  insert into public.origenes_entrega (entrega_id, captura_id, productor, comunidad, municipio, estado)
  select v_id, n.captura_id, nullif(btrim(n.productor, E' \t\r\n'), ''), nullif(btrim(n.comunidad, E' \t\r\n'), ''),
         nullif(btrim(n.municipio, E' \t\r\n'), ''), nullif(btrim(n.estado, E' \t\r\n'), '')
    from jsonb_to_recordset(v_origenes) as n (captura_id uuid, productor text, comunidad text, municipio text, estado text);
  return jsonb_build_object('id', v_id);
end;
$$;

-- [{captura_id, fecha, productor, piezas, comunidad, municipio, estado}]: las recepciones de acopio (R-16) de los
-- últimos 30 días del centro que entrega, la más reciente primero. El lugar es el último que ese centro usó con
-- ese productor, o nulo.
create function public.recepciones_para_origen(p_pedido uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.puedo_registrar_entrega(p_pedido) then
    raise exception 'No puedes registrar entregas de este pedido.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'captura_id', r.id, 'fecha', r.fecha, 'productor', r.productor, 'piezas', r.piezas,
      'comunidad', l.comunidad, 'municipio', l.municipio, 'estado', l.estado
    ) order by r.fecha desc, r.capturado_en desc, r.id)
      from (
        select c.id, c.centro_id, c.capturado_en, coalesce(public.fecha_o_nula(c.datos ->> 'fecha'), c.fecha) as fecha,
               left(btrim(c.datos ->> 'productor', E' \t\r\n'), 200) as productor, public.numero_captura(c.datos -> 'total_piezas') as piezas
          from public.capturas c
         where c.centro_id = (select p.centro_id from public.pedidos_huevo p where p.id = p_pedido)
           and public.codigo_de_plantilla(c.plantilla_id) = 'R-16'
      ) r
      left join lateral (
        select o.comunidad, o.municipio, o.estado
          from public.origenes_entrega o
          join public.entregas_pedido e on e.id = o.entrega_id
          join public.pedidos_huevo p on p.id = e.pedido_id and p.centro_id = r.centro_id
         where lower(o.productor) = lower(r.productor)
           and num_nonnulls(o.comunidad, o.municipio, o.estado) > 0
         order by e.actualizado_en desc, o.id
         limit 1
      ) l on true
     where r.fecha between public.hoy_mx() - 30 and public.hoy_mx()
  ), '[]'::jsonb);
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. El cliente
-- -----------------------------------------------------------------------------

-- {pedidos: [{id, folio, nombre, frecuencia, dias, inicio, fin, estado, lugar_entrega, indicaciones,
--             lineas: [{nombre, cantidad, unidad}]}],
--  proximas: [{pedido_id, nombre, fecha, cambio_de}],       -- hasta 5, de hoy en adelante, sin canceladas
--  entregas: [{id, pedido_id, nombre, fecha, estado, lineas, nota, fotos,
--              origen: [{comunidad, municipio, estado}]}]}  -- las 24 más recientes, entregadas o canceladas
-- «fecha» es la efectiva; «cambio_de», la del plan si es otra. Una cancelada no trae líneas, fotos ni origen.
-- No trae al productor ni la nota interna.
create function public.portal_mis_pedidos(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.exigir_cliente(p_org);
  return jsonb_build_object(
    'pedidos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'folio', p.folio,
        'nombre', p.nombre,
        'frecuencia', p.frecuencia,
        'dias', p.dias,
        'inicio', p.inicio,
        'fin', p.fin,
        'estado', p.estado,
        'lugar_entrega', p.lugar_entrega,
        'indicaciones', p.indicaciones,
        'lineas', public.lineas_de_pedido(p.id)
      ) order by p.estado, p.nombre, p.id)
        from public.pedidos_huevo p
       where p.organizacion_id = p_org
    ), '[]'::jsonb),
    'proximas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'pedido_id', x.id,
        'nombre', x.nombre,
        'fecha', x.fecha_efectiva,
        'cambio_de', nullif(x.fecha, x.fecha_efectiva)
      ) order by x.fecha_efectiva, x.nombre, x.id, x.fecha)
        from (
          select p.id, p.nombre, a.fecha, a.fecha_efectiva
            from public.pedidos_huevo p
           cross join lateral public.agenda_de_pedido(p, public.hoy_mx(), public.hoy_mx() + 365) a
           where p.organizacion_id = p_org and a.estado = 'programada'
           order by a.fecha_efectiva, p.nombre, p.id, a.fecha
           limit 5
        ) x
    ), '[]'::jsonb),
    'entregas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id,
        'pedido_id', x.pedido_id,
        'nombre', x.nombre,
        'fecha', x.fecha_efectiva,
        'estado', x.estado,
        'lineas', x.lineas,
        'nota', x.nota_cliente,
        'fotos', case when x.estado = 'entregada' then x.fotos else '{}' end,
        'origen', coalesce((
          select jsonb_agg(jsonb_build_object('comunidad', o.comunidad, 'municipio', o.municipio, 'estado', o.estado)
                           order by o.estado, o.municipio, o.comunidad)
            from (
              select distinct o.comunidad, o.municipio, o.estado
                from public.origenes_entrega o
               where o.entrega_id = x.id and x.estado = 'entregada' and num_nonnulls(o.comunidad, o.municipio, o.estado) > 0
            ) o
        ), '[]'::jsonb)
      ) order by x.fecha_efectiva desc, x.nombre, x.id)
        from (
          select e.*, p.nombre
            from public.entregas_pedido e
            join public.pedidos_huevo p on p.id = e.pedido_id
           where p.organizacion_id = p_org and e.estado in ('entregada', 'cancelada')
           order by e.fecha_efectiva desc, p.nombre, e.id
           limit 24
        ) x
    ), '[]'::jsonb)
  );
end;
$$;

comment on function public.portal_mis_pedidos(uuid) is
  'Los pedidos recurrentes de una empresa, sus próximas entregas y las últimas, con evidencia y lugar de origen.';

-- -----------------------------------------------------------------------------
-- 7. Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on table public.pedidos_huevo, public.lineas_pedido, public.entregas_pedido, public.origenes_entrega
  from public, anon, authenticated;
grant select on table public.pedidos_huevo, public.lineas_pedido, public.entregas_pedido, public.origenes_entrega
  to authenticated, service_role;

revoke all on function
  public.lineas_entrega_validas(jsonb), public.portal_puede_subir_foto(text),
  public.puedo_ver_pedido(uuid), public.puedo_registrar_entrega(uuid),
  public.puedo_subir_foto_de_entrega(text), public.puedo_ver_foto_de_entrega(text), public.portal_puede_ver_foto_entrega(text),
  public.fechas_de_pedido(public.pedidos_huevo, date, date), public.agenda_de_pedido(public.pedidos_huevo, date, date),
  public.lineas_de_pedido(uuid),
  public.guardar_pedido(jsonb), public.entregas_del_equipo(uuid, date, date), public.registrar_entrega(jsonb),
  public.recepciones_para_origen(uuid), public.portal_mis_pedidos(uuid)
from public, anon, authenticated;

-- lineas_entrega_validas(), fechas_de_pedido(), agenda_de_pedido() y lineas_de_pedido() solo las usan otras
-- funciones y la tabla.
grant execute on function
  public.portal_puede_subir_foto(text),
  public.puedo_ver_pedido(uuid), public.puedo_registrar_entrega(uuid),
  public.puedo_subir_foto_de_entrega(text), public.puedo_ver_foto_de_entrega(text), public.portal_puede_ver_foto_entrega(text),
  public.guardar_pedido(jsonb), public.entregas_del_equipo(uuid, date, date), public.registrar_entrega(jsonb),
  public.recepciones_para_origen(uuid), public.portal_mis_pedidos(uuid)
to authenticated;
