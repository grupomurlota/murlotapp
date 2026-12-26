-- =============================================================================
-- MurlotApp · 0039_portal_incidencias.sql
-- Casos de clientes: folio, conversación, fotos, notas del equipo y tiempo objetivo (RF-POR-04, RF-POR-05,
-- RF-MAN-05). No son los pendientes de los centros (public.incidencias).
--   - El cliente abre, contesta y cierra sus casos con funciones portal_*.
--   - El equipo lee las tablas con permisos por fila y contesta con atender_incidencia() y
--     responder_incidencia(). Las notas y los tiempos objetivo se escriben directo.
--   - Bucket privado «portal»: las fotos de cada caso, en la carpeta de su organización.
--
-- Quién atiende cada categoría: sanitaria y producción, el MVZ; administrativa, Administración; entrega,
-- logística del centro que atiende la granja. Comercial atiende todas.
-- Solo ven: Dirección y Administrador de la app, todas; el responsable, las de granjas de su centro.
--
-- Decisiones (SUPUESTO):
--   - Equipo, calidad y seguridad las atiende Comercial.
--   - Cada organización sube hasta 60 fotos en 24 horas.
--   - Si el cliente contesta un caso resuelto o que lo esperaba, vuelve a «en atención».
--   - Solo el cliente cierra su caso, cuando ya está resuelto. La calificación es opcional.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------

create table public.incidencias_cliente (
  -- SIN default: lo crea el celular (UUID v4) para que reenviar no duplique.
  id                    uuid primary key,
  -- Si dos casos coinciden, el segundo responde 23505 y la app reintenta con otro id.
  folio                 text not null generated always as ('I-' || upper(left(id::text, 8))) stored unique,
  organizacion_id       uuid not null references public.organizaciones (id) on delete restrict,
  granja_id             uuid,
  categoria             text not null
                          check (categoria in ('sanitaria', 'produccion', 'equipo', 'entrega', 'calidad', 'administrativa', 'seguridad')),
  urgencia              text not null default 'normal' check (urgencia in ('normal', 'urgente')),
  estado                text not null default 'abierta'
                          check (estado in ('abierta', 'en_atencion', 'esperando_cliente', 'resuelta', 'cerrada')),
  asignada_a            uuid references public.personas (id) on delete restrict,
  primera_respuesta_en  timestamptz,
  resuelta_en           timestamptz,
  cerrada_en            timestamptz,
  calificacion          integer check (calificacion between 1 and 5),
  creado_en             timestamptz not null default now(),
  creado_por            uuid default auth.uid(),
  actualizado_en        timestamptz not null default now(),
  actualizado_por       uuid,
  constraint incidencias_cliente_granja_misma_organizacion foreign key (granja_id, organizacion_id)
    references public.granjas_cliente (id, organizacion_id) on delete restrict
);

comment on table public.incidencias_cliente is
  'Casos de clientes (RF-POR-04). Se escriben solo con funciones. Lo que se dijo está en mensajes_incidencia.';

create index incidencias_cliente_organizacion_idx on public.incidencias_cliente (organizacion_id);
create index incidencias_cliente_granja_idx on public.incidencias_cliente (granja_id);

create table public.mensajes_incidencia (
  id               uuid primary key,
  incidencia_id    uuid not null references public.incidencias_cliente (id) on delete restrict,
  del_cliente      boolean not null,
  texto            text not null check (length(texto) <= 2000),
  -- Rutas en el bucket «portal».
  fotos            text[] not null default '{}' check (cardinality(fotos) <= 3),
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  constraint mensajes_incidencia_con_algo check (btrim(texto, E' \t\r\n') <> '' or cardinality(fotos) > 0)
);

comment on table public.mensajes_incidencia is
  'Conversación de cada caso: la leen el cliente y el equipo. No se edita ni se borra.';

create index mensajes_incidencia_incidencia_idx on public.mensajes_incidencia (incidencia_id, creado_en);

create table public.notas_incidencia (
  id               uuid primary key default gen_random_uuid(),
  incidencia_id    uuid not null references public.incidencias_cliente (id) on delete restrict,
  texto            text not null check (length(texto) <= 2000 and btrim(texto, E' \t\r\n') <> ''),
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid
);

comment on table public.notas_incidencia is 'Notas del equipo sobre un caso. El cliente no las recibe. No se editan ni se borran.';

create index notas_incidencia_incidencia_idx on public.notas_incidencia (incidencia_id, creado_en);

create table public.objetivos_respuesta (
  categoria        text primary key
                     check (categoria in ('sanitaria', 'produccion', 'equipo', 'entrega', 'calidad', 'administrativa', 'seguridad')),
  -- Nulo o sin renglón: todavía sin definir.
  horas            integer check (horas > 0),
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid
);

comment on table public.objetivos_respuesta is
  'Horas para la primera respuesta de cada categoría (RF-POR-05). Nace vacía: la llena Dirección.';

create trigger incidencias_cliente_columnas_comunes before insert or update on public.incidencias_cliente
  for each row execute function public.fijar_columnas_comunes();
create trigger incidencias_cliente_auditar after insert or update or delete on public.incidencias_cliente
  for each row execute function public.auditar();
create trigger mensajes_incidencia_columnas_comunes before insert or update on public.mensajes_incidencia
  for each row execute function public.fijar_columnas_comunes();
create trigger mensajes_incidencia_auditar after insert or update or delete on public.mensajes_incidencia
  for each row execute function public.auditar();
create trigger notas_incidencia_columnas_comunes before insert or update on public.notas_incidencia
  for each row execute function public.fijar_columnas_comunes();
create trigger notas_incidencia_auditar after insert or update or delete on public.notas_incidencia
  for each row execute function public.auditar();
create trigger objetivos_respuesta_columnas_comunes before insert or update on public.objetivos_respuesta
  for each row execute function public.fijar_columnas_comunes();
create trigger objetivos_respuesta_auditar after insert or update or delete on public.objetivos_respuesta
  for each row execute function public.auditar();

-- -----------------------------------------------------------------------------
-- 2. Quién ve y quién atiende
-- -----------------------------------------------------------------------------

-- ¿Esa persona atiende ese caso? Es la única regla de quién atiende: la usan los permisos y la asignación.
-- Uso interno: contesta sobre cualquier persona.
create function public.atiende_incidencia(p_persona uuid, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.estado_de_cuenta(p_persona) = 'activa' and exists (
    select 1
      from public.incidencias_cliente i
      left join public.granjas_cliente g on g.id = i.granja_id
      join public.membresias m on m.persona_id = p_persona
     where i.id = p_id
       and m.desde <= public.hoy_mx()
       and (m.hasta is null or m.hasta >= public.hoy_mx())
       and case m.rol
             when 'comercial' then m.centro_id is null
             when 'mvz' then m.centro_id is null and i.categoria in ('sanitaria', 'produccion')
             when 'administracion' then m.centro_id is null and i.categoria = 'administrativa'
             when 'logistica' then m.centro_id = g.centro_id and i.categoria = 'entrega'
             else false
           end
  );
$$;

create function public.puedo_atender_incidencia(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.atiende_incidencia((select auth.uid()), p_id);
$$;

create function public.puedo_ver_incidencia(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.tengo_rol_de_red(array['direccion', 'admin_app']::public.rol_app[])
      or public.atiende_incidencia((select auth.uid()), p_id)
      or exists (
        select 1
          from public.incidencias_cliente i
          join public.granjas_cliente g on g.id = i.granja_id
         where i.id = p_id
           and public.tengo_rol_en_centro(g.centro_id, array['responsable_centro']::public.rol_app[])
      );
$$;

alter table public.incidencias_cliente enable row level security;
alter table public.mensajes_incidencia enable row level security;
alter table public.notas_incidencia enable row level security;
alter table public.objetivos_respuesta enable row level security;

create policy incidencias_cliente_ver on public.incidencias_cliente
  for select to authenticated using (public.puedo_ver_incidencia(id));
create policy mensajes_incidencia_ver on public.mensajes_incidencia
  for select to authenticated using (public.puedo_ver_incidencia(incidencia_id));

-- Las notas las leen quienes ven el caso, menos el responsable del centro.
create policy notas_incidencia_ver on public.notas_incidencia
  for select to authenticated
  using (
    (select public.tengo_rol_de_red(array['direccion', 'admin_app']::public.rol_app[]))
    or public.puedo_atender_incidencia(incidencia_id)
  );
create policy notas_incidencia_crear on public.notas_incidencia
  for insert to authenticated with check (public.puedo_atender_incidencia(incidencia_id));

create policy objetivos_respuesta_ver on public.objetivos_respuesta
  for select to authenticated
  using ((select public.tengo_rol_de_red(array['direccion', 'comercial', 'mvz', 'administracion', 'admin_app']::public.rol_app[])));
create policy objetivos_respuesta_crear on public.objetivos_respuesta
  for insert to authenticated with check ((select public.tengo_rol_de_red(array['direccion']::public.rol_app[])));
create policy objetivos_respuesta_editar on public.objetivos_respuesta
  for update to authenticated
  using ((select public.tengo_rol_de_red(array['direccion']::public.rol_app[])))
  with check ((select public.tengo_rol_de_red(array['direccion']::public.rol_app[])));

-- -----------------------------------------------------------------------------
-- 3. Fotos: bucket privado «portal», «organización/incidencia/uuid.jpg»
--    Nadie cambia ni borra. La app sube SIN upsert y toma «ya existe» (409) como subida hecha.
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portal', 'portal', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

-- {organización, incidencia} de una ruta, o nulo si no tiene la forma exacta.
create function public.carpeta_de_foto_portal(p_ruta text)
returns uuid[]
language sql
immutable
set search_path = ''
as $$
  select case when p_ruta ~ '^([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/){2}[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$'
              then array[split_part(p_ruta, '/', 1)::uuid, split_part(p_ruta, '/', 2)::uuid] end;
$$;

-- Las fotos suben antes de crear el caso: no se pide que ya exista. El tope cuenta toda la carpeta de la
-- organización.
create function public.portal_puede_subir_foto(p_ruta text)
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
     ) < 60;
$$;

-- El equipo: solo a un caso que ya existe y que puede atender, en la carpeta de su organización.
create function public.puedo_subir_foto_de_incidencia(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.incidencias_cliente i
     where array[i.organizacion_id, i.id] = public.carpeta_de_foto_portal(p_ruta)
       and public.puedo_atender_incidencia(i.id)
  );
$$;

-- Al cliente, solo las fotos que ya van en un mensaje de su caso.
create function public.portal_puede_ver_foto(p_ruta text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.es_cliente_de((public.carpeta_de_foto_portal(p_ruta))[1])
     and exists (
       select 1
         from public.mensajes_incidencia m
        where m.incidencia_id = (public.carpeta_de_foto_portal(p_ruta))[2]
          and p_ruta = any (m.fotos)
     );
$$;

-- El case fija el orden: las funciones solo corren con las fotos de este bucket. Quien subió una foto la ve
-- también antes de enviarla.
create policy portal_subir on storage.objects
  for insert to authenticated
  with check (
    case when bucket_id = 'portal'
         then public.portal_puede_subir_foto(name) or public.puedo_subir_foto_de_incidencia(name)
         else false end
  );
create policy portal_ver on storage.objects
  for select to authenticated
  using (
    case when bucket_id = 'portal'
         then public.portal_puede_ver_foto(name)
              or (owner = (select auth.uid()) and public.es_cliente_de((public.carpeta_de_foto_portal(name))[1]))
              or public.puedo_ver_incidencia((public.carpeta_de_foto_portal(name))[2])
         else false end
  );

-- -----------------------------------------------------------------------------
-- 4. Mensajes
-- -----------------------------------------------------------------------------

-- Guarda un mensaje de quien llama. true si es nuevo; false si ya lo había enviado, y entonces no cambia
-- nada. Quien la llama ya revisó el permiso sobre el caso. Uso interno.
create function public.guardar_mensaje_incidencia(p_id uuid, p_incidencia uuid, p_del_cliente boolean, p_texto text, p_fotos jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caso public.incidencias_cliente%rowtype;
  v_fotos text[];
begin
  -- Con el candado, dos cambios al mismo caso van uno después del otro.
  select * into v_caso from public.incidencias_cliente i where i.id = p_incidencia for no key update;

  select coalesce(array_agg(f), '{}') into v_fotos
    from jsonb_array_elements_text(coalesce(nullif(p_fotos, 'null'), '[]')) f;

  insert into public.mensajes_incidencia (id, incidencia_id, del_cliente, texto, fotos)
  values (p_id, p_incidencia, p_del_cliente, coalesce(p_texto, ''), v_fotos)
  on conflict (id) do nothing;
  if not found then
    if not exists (
      select 1
        from public.mensajes_incidencia m
       where m.id = p_id and m.incidencia_id = p_incidencia and m.del_cliente = p_del_cliente and m.creado_por = auth.uid()
    ) then
      raise exception 'No se pudo guardar el mensaje.' using errcode = '42501';
    end if;
    return false;
  end if;

  if v_caso.estado = 'cerrada' then
    raise exception 'Este caso ya está cerrado.' using errcode = '22023';
  end if;
  -- Cada foto es de este caso, ya se subió y la subió quien escribe.
  if exists (
    select 1
      from unnest(v_fotos) f
     where not exists (
       select 1
         from storage.objects o
        where o.bucket_id = 'portal'
          and o.name = f
          and o.owner = auth.uid()
          and public.carpeta_de_foto_portal(o.name) = array[v_caso.organizacion_id, v_caso.id]
     )
  ) then
    raise exception 'Una foto no se subió o no es de este caso.' using errcode = '42501';
  end if;
  return true;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. El cliente
-- -----------------------------------------------------------------------------

-- p: {id, organizacion_id, granja_id | null, categoria, urgencia, mensaje_id, texto, fotos}. Regresa
-- {id, folio}. Reenviar lo mismo contesta igual y no cambia nada.
create function public.portal_abrir_incidencia(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := (p ->> 'id')::uuid;
  v_org uuid := (p ->> 'organizacion_id')::uuid;
  v_granja uuid := (p ->> 'granja_id')::uuid;
  v_folio text;
begin
  perform public.exigir_cliente(v_org);
  if v_granja is not null
     and not exists (select 1 from public.granjas_cliente g where g.id = v_granja and g.organizacion_id = v_org) then
    raise exception 'Esa granja no es de su organización.' using errcode = '42501';
  end if;

  insert into public.incidencias_cliente (id, organizacion_id, granja_id, categoria, urgencia)
  values (v_id, v_org, v_granja, p ->> 'categoria', coalesce(p ->> 'urgencia', 'normal'))
  on conflict (id) do nothing;
  if found then
    perform public.guardar_mensaje_incidencia((p ->> 'mensaje_id')::uuid, v_id, true, p ->> 'texto', p -> 'fotos');
  end if;

  select i.folio into v_folio
    from public.incidencias_cliente i
   where i.id = v_id and i.organizacion_id = v_org and i.creado_por = auth.uid();
  if not found then
    raise exception 'No se pudo abrir el caso.' using errcode = '42501';
  end if;
  return jsonb_build_object('id', v_id, 'folio', v_folio);
end;
$$;

-- [{id, folio, categoria, urgencia, estado, granja, abierta_en, ultimo_en, ultimo_del_equipo}], primero el
-- que tiene el mensaje más reciente. granja es el nombre, o nulo.
create function public.portal_incidencias(p_org uuid)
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
      'id', i.id,
      'folio', i.folio,
      'categoria', i.categoria,
      'urgencia', i.urgencia,
      'estado', i.estado,
      'granja', g.nombre,
      'abierta_en', i.creado_en,
      'ultimo_en', u.creado_en,
      'ultimo_del_equipo', not u.del_cliente
    ) order by u.creado_en desc, i.id)
      from public.incidencias_cliente i
      left join public.granjas_cliente g on g.id = i.granja_id
     cross join lateral (
       select m.creado_en, m.del_cliente
         from public.mensajes_incidencia m
        where m.incidencia_id = i.id
        order by m.creado_en desc, m.id desc
        limit 1
     ) u
     where i.organizacion_id = p_org
  ), '[]'::jsonb);
end;
$$;

-- Lo mismo que en la lista, más organizacion_id (la carpeta de sus fotos), calificacion y mensajes:
-- [{id, del_cliente, texto, fotos, enviado_en}], del más viejo al más nuevo.
create function public.portal_incidencia(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid := (select i.organizacion_id from public.incidencias_cliente i where i.id = p_id);
begin
  perform public.exigir_cliente(v_org);
  return (
    select x.caso || jsonb_build_object(
      'organizacion_id', v_org,
      'calificacion', i.calificacion,
      'mensajes', (
        select jsonb_agg(jsonb_build_object(
          'id', m.id, 'del_cliente', m.del_cliente, 'texto', m.texto, 'fotos', m.fotos, 'enviado_en', m.creado_en
        ) order by m.creado_en, m.id)
          from public.mensajes_incidencia m
         where m.incidencia_id = i.id
      ))
      from public.incidencias_cliente i
      join jsonb_array_elements(public.portal_incidencias(v_org)) x (caso) on x.caso ->> 'id' = i.id::text
     where i.id = p_id
  );
end;
$$;

-- p: {id, incidencia_id, texto, fotos}. Reenviar lo mismo no cambia nada.
create function public.portal_responder_incidencia(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caso uuid := (p ->> 'incidencia_id')::uuid;
begin
  perform public.exigir_cliente((select i.organizacion_id from public.incidencias_cliente i where i.id = v_caso));
  if public.guardar_mensaje_incidencia((p ->> 'id')::uuid, v_caso, true, p ->> 'texto', p -> 'fotos') then
    update public.incidencias_cliente
       set estado = 'en_atencion', resuelta_en = null
     where id = v_caso and estado in ('esperando_cliente', 'resuelta');
  end if;
end;
$$;

-- Solo un caso resuelto. Repetirla con la misma calificación no cambia nada.
create function public.portal_cerrar_incidencia(p_id uuid, p_calificacion integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caso public.incidencias_cliente%rowtype;
begin
  perform public.exigir_cliente((select i.organizacion_id from public.incidencias_cliente i where i.id = p_id));
  if p_calificacion not between 1 and 5 then
    raise exception 'Elija una calificación del 1 al 5.' using errcode = '22023';
  end if;
  select * into v_caso from public.incidencias_cliente i where i.id = p_id for no key update;
  if v_caso.estado = 'cerrada' and v_caso.calificacion is not distinct from p_calificacion then
    return;
  end if;
  if v_caso.estado <> 'resuelta' then
    raise exception 'Solo puede cerrar un caso que ya está resuelto.' using errcode = '22023';
  end if;
  update public.incidencias_cliente
     set estado = 'cerrada', cerrada_en = now(), calificacion = p_calificacion
   where id = p_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. El equipo
-- -----------------------------------------------------------------------------

-- p: {incidencia_id, estado, asignada_a}. Lo que no viene se queda igual; asignada_a nula la deja sin
-- asignar. No cierra casos ni los regresa a «abierta».
create function public.atender_incidencia(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := (p ->> 'incidencia_id')::uuid;
  v_asignada uuid := (p ->> 'asignada_a')::uuid;
  v_caso public.incidencias_cliente%rowtype;
  v_estado text;
begin
  if not public.puedo_atender_incidencia(v_id) then
    raise exception 'No puedes atender este caso.' using errcode = '42501';
  end if;
  select * into v_caso from public.incidencias_cliente i where i.id = v_id for no key update;
  if v_caso.estado = 'cerrada' then
    raise exception 'Este caso ya está cerrado.' using errcode = '22023';
  end if;
  v_estado := coalesce(p ->> 'estado', v_caso.estado);
  if v_estado <> v_caso.estado and v_estado not in ('en_atencion', 'esperando_cliente', 'resuelta') then
    raise exception 'Elige en atención, esperando al cliente o resuelta.' using errcode = '22023';
  end if;
  if v_asignada is not null and not public.atiende_incidencia(v_asignada, v_id) then
    raise exception 'Esa persona no atiende este tipo de caso.' using errcode = '22023';
  end if;
  update public.incidencias_cliente
     set estado = v_estado,
         asignada_a = case when p ? 'asignada_a' then v_asignada else asignada_a end,
         resuelta_en = case when v_estado = 'resuelta' then coalesce(resuelta_en, now()) end
   where id = v_id;
end;
$$;

-- p: {id, incidencia_id, texto, fotos}. Lo lee el cliente. Guarda también la hora de la primera respuesta.
create function public.responder_incidencia(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caso uuid := (p ->> 'incidencia_id')::uuid;
begin
  if not public.puedo_atender_incidencia(v_caso) then
    raise exception 'No puedes atender este caso.' using errcode = '42501';
  end if;
  if public.guardar_mensaje_incidencia((p ->> 'id')::uuid, v_caso, false, p ->> 'texto', p -> 'fotos') then
    update public.incidencias_cliente
       set primera_respuesta_en = now()
     where id = v_caso and primera_respuesta_en is null;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on table public.incidencias_cliente, public.mensajes_incidencia, public.notas_incidencia, public.objetivos_respuesta
  from public, anon, authenticated;
grant select on table public.incidencias_cliente, public.mensajes_incidencia, public.notas_incidencia, public.objetivos_respuesta
  to authenticated, service_role;
grant insert on table public.notas_incidencia to authenticated;
grant insert, update on table public.objetivos_respuesta to authenticated;

revoke all on function
  public.atiende_incidencia(uuid, uuid), public.puedo_atender_incidencia(uuid), public.puedo_ver_incidencia(uuid),
  public.carpeta_de_foto_portal(text), public.portal_puede_subir_foto(text), public.portal_puede_ver_foto(text),
  public.puedo_subir_foto_de_incidencia(text),
  public.guardar_mensaje_incidencia(uuid, uuid, boolean, text, jsonb),
  public.portal_abrir_incidencia(jsonb), public.portal_incidencias(uuid), public.portal_incidencia(uuid),
  public.portal_responder_incidencia(jsonb), public.portal_cerrar_incidencia(uuid, integer),
  public.atender_incidencia(jsonb), public.responder_incidencia(jsonb)
from public, anon, authenticated;

-- atiende_incidencia() y guardar_mensaje_incidencia() solo las llaman otras funciones.
grant execute on function
  public.puedo_atender_incidencia(uuid), public.puedo_ver_incidencia(uuid),
  public.carpeta_de_foto_portal(text), public.portal_puede_subir_foto(text), public.portal_puede_ver_foto(text),
  public.puedo_subir_foto_de_incidencia(text),
  public.portal_abrir_incidencia(jsonb), public.portal_incidencias(uuid), public.portal_incidencia(uuid),
  public.portal_responder_incidencia(jsonb), public.portal_cerrar_incidencia(uuid, integer),
  public.atender_incidencia(jsonb), public.responder_incidencia(jsonb)
to authenticated;
