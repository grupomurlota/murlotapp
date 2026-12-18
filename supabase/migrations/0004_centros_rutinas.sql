-- =============================================================================
-- MurlotApp · 0004_centros_rutinas.sql
-- Bloque 1. Red de centros (módulos, áreas, líneas genéticas, plan semanal),
-- parvadas, plantillas de rutina versionadas y tareas del día.
--
-- Requisitos: RF-CEN-01, RF-CEN-02, RF-CEN-03 (y base de RF-CEN-08).
-- Contrato: docs/TECNICO-PILOTO.md §3 y §6; modelo: docs/04 §2, §3 y §5;
-- permisos: matriz de docs/02 §9.
--
-- Las plantillas (INSERT) las genera scripts/importar-catalogo.ts en 0005.
-- Las aves actuales (hembras/machos actuales) NO se guardan en parvadas: las
-- calcula el bloque 3 con movimientos y mortalidad.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Ajustes a 0001 y extensiones
-- -----------------------------------------------------------------------------

-- UUID v5 en SQL para comprobar el id de cada tarea (public.id_tarea). Supabase
-- ya trae uuid-ossp en el esquema extensions; si ya está, no hace nada.
create extension if not exists "uuid-ossp" with schema extensions;

-- puedo_ver_centro (0001) aceptaba cualquier membresía con ese centro_id, y
-- membresias_ambito no impide que una membresía de cliente o agente lleve
-- centro. Desde aquí, todas las lecturas por centro (módulos, áreas, plan
-- semanal, parvadas, tareas) dependen de esta función, así que solo cuenta el
-- personal interno.
-- SUPUESTO: lo que un cliente (productor, socio) o el agente ven de un centro
-- se define con el portal; mientras tanto no ven nada por tener centro_id.
create or replace function public.puedo_ver_centro(centro uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.membresias m
    join public.personas p on p.id = m.persona_id
    where m.persona_id = (select auth.uid())
      and p.activa
      and m.desde <= public.hoy_mx()
      and (m.hasta is null or m.hasta >= public.hoy_mx())
      and m.rol not in ('cliente_admin', 'cliente_usuario', 'agente')
      and (m.centro_id = centro or (m.centro_id is null and public.es_rol_de_red(m.rol)))
  );
$$;

-- -----------------------------------------------------------------------------
-- 1. Tipos
-- -----------------------------------------------------------------------------

create type public.tipo_modulo as enum (
  'planta_alimentos',
  'reproductora',
  'incubacion',
  'crecedora',
  'ponedora',
  'empaque',
  'capacitacion',
  'acopio'
);

create type public.etapa_parvada as enum (
  'iniciacion',
  'crecimiento',
  'desarrollo',
  'prepostura',
  'postura',
  'reproductora'
);

create type public.estado_tarea as enum (
  'pendiente',
  'borrador',
  'enviada',
  'revisada',
  'omitida'
);

-- -----------------------------------------------------------------------------
-- 2. Tablas de catálogo de la red
-- -----------------------------------------------------------------------------

create table public.modulos_centro (
  id              uuid primary key default gen_random_uuid(),
  centro_id       uuid not null references public.centros (id) on delete restrict,
  tipo            public.tipo_modulo not null,
  activo          boolean not null default true,
  creado_en       timestamptz not null default now(),
  creado_por      uuid default auth.uid(),
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid,
  constraint modulos_centro_unico unique (centro_id, tipo),
  -- Para que un área solo pueda apuntar a un módulo de su mismo centro.
  constraint modulos_centro_id_centro unique (id, centro_id)
);

comment on table public.modulos_centro is
  'Qué hace cada centro (RF-CEN-01). Un módulo no se borra: se desactiva (activo = false).';

create table public.areas (
  id              uuid primary key default gen_random_uuid(),
  centro_id       uuid not null references public.centros (id) on delete restrict,
  -- SUPUESTO: el módulo es opcional (una bodega general no es de ningún módulo).
  modulo_id       uuid,
  nombre          text not null check (length(trim(nombre)) > 0),
  tipo_area       text not null default 'otro'
                  check (tipo_area in ('caseta', 'corral', 'incubadora', 'nacedora', 'bodega', 'planta', 'otro')),
  capacidad       integer check (capacidad is null or capacidad >= 0),
  activa          boolean not null default true,
  creado_en       timestamptz not null default now(),
  creado_por      uuid default auth.uid(),
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid,
  archivado_en    timestamptz,
  -- El módulo debe ser del mismo centro que el área.
  constraint areas_modulo_mismo_centro foreign key (modulo_id, centro_id)
    references public.modulos_centro (id, centro_id) on delete restrict,
  -- Para que parvadas y tareas solo apunten a áreas de su mismo centro.
  constraint areas_id_centro unique (id, centro_id)
);

comment on table public.areas is
  'Casetas, corrales, incubadoras, bodegas (docs/04 §2). No se borran: se archivan (archivado_en).';

-- SUPUESTO: dos áreas vigentes del mismo centro no pueden llamarse igual.
create unique index areas_nombre_unico on public.areas (centro_id, lower(nombre)) where archivado_en is null;
create index areas_centro_idx on public.areas (centro_id);

create table public.lineas_geneticas (
  id              uuid primary key default gen_random_uuid(),
  nombre          text not null unique check (length(trim(nombre)) > 0),
  color_huevo     text,
  origen          text,
  notas           text,
  creado_en       timestamptz not null default now(),
  creado_por      uuid default auth.uid(),
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid
);

comment on table public.lineas_geneticas is 'Estirpes (Domi, Tetra, Coral, ...). docs/04 §2.';

create table public.plan_semanal (
  id              uuid primary key default gen_random_uuid(),
  centro_id       uuid not null references public.centros (id) on delete restrict,
  -- 0 = domingo … 6 = sábado (igual que Date.getDay() y extract(dow ...)).
  dia_semana      smallint not null check (dia_semana between 0 and 6),
  actividad       text not null check (length(trim(actividad)) > 0),
  creado_en       timestamptz not null default now(),
  creado_por      uuid default auth.uid(),
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid,
  constraint plan_semanal_unico unique (centro_id, dia_semana)
);

comment on table public.plan_semanal is
  'Actividad principal de cada día por centro (R-20). Genera tareas de la pantalla Hoy.';

-- -----------------------------------------------------------------------------
-- 3. Parvadas
-- -----------------------------------------------------------------------------

create table public.parvadas (
  id                 uuid primary key default gen_random_uuid(),
  centro_id          uuid not null references public.centros (id) on delete restrict,
  -- Área actual. SUPUESTO: puede quedar vacía (por ejemplo, ya salió a cliente).
  area_id            uuid,
  linea_id           uuid references public.lineas_geneticas (id) on delete restrict,
  -- Código legible (por ejemplo REP-DOMI-01), único dentro del centro.
  codigo             text not null check (length(trim(codigo)) > 0),
  lote_origen        text,
  fecha_nacimiento   date not null,
  hembras_iniciales  integer not null default 0 check (hembras_iniciales >= 0),
  machos_iniciales   integer not null default 0 check (machos_iniciales >= 0),
  etapa              public.etapa_parvada not null default 'iniciacion',
  destino            text not null default 'propia' check (destino in ('propia', 'cliente')),
  activa             boolean not null default true,
  creado_en          timestamptz not null default now(),
  creado_por         uuid default auth.uid(),
  actualizado_en     timestamptz not null default now(),
  actualizado_por    uuid,
  archivado_en       timestamptz,
  constraint parvadas_codigo_unico unique (centro_id, codigo),
  constraint parvadas_area_mismo_centro foreign key (area_id, centro_id)
    references public.areas (id, centro_id) on delete restrict,
  constraint parvadas_id_centro unique (id, centro_id)
);

comment on table public.parvadas is
  'Cada grupo de aves (RF-CEN-08). Las aves actuales se calculan con movimientos y mortalidad (bloque 3).';

create index parvadas_centro_idx on public.parvadas (centro_id);
create index parvadas_area_idx on public.parvadas (area_id);

-- -----------------------------------------------------------------------------
-- 4. Plantillas de rutina (RF-CEN-03)
--    Columnas EXACTAS que usa scripts/importar-catalogo.ts para generar 0005.
-- -----------------------------------------------------------------------------

create table public.plantillas_rutina (
  id                uuid primary key default gen_random_uuid(),
  codigo            text not null check (codigo ~ '^R-[0-9]{2,}$'),
  version           integer not null default 1 check (version >= 1),
  vigente           boolean not null default true,
  nombre            text not null check (length(trim(nombre)) > 0),
  modulo            text not null,
  -- Códigos de centro donde aplica ('VER', 'CDMX', ...).
  centros           text[] not null check (centros <@ array['CDMX', 'VER', 'VCZ', 'TET', 'COL']::text[]),
  -- {"tipo": "diaria"|"semanal"|"por_evento"|"calendario"|"trimestral", "dias": [0..6]?, "momento": texto?}
  frecuencia        jsonb not null check (
                      jsonb_typeof(frecuencia) = 'object'
                      and frecuencia ->> 'tipo' in ('diaria', 'semanal', 'por_evento', 'calendario', 'trimestral')
                    ),
  frecuencia_texto  text,
  -- Granularidad de la tarea: una por centro, por área o por parvada.
  por               text not null check (por in ('centro', 'area', 'parvada')),
  quien_captura     text,
  roles_captura     public.rol_app[] not null,
  campos            jsonb not null check (jsonb_typeof(campos) = 'array'),
  validaciones      jsonb not null default '[]'::jsonb check (jsonb_typeof(validaciones) = 'array'),
  foto              text not null check (foto in ('no', 'opcional', 'obligatoria')),
  sop               text,
  indicador         text,
  fase              smallint not null check (fase between 1 and 3),
  creado_en         timestamptz not null default now(),
  actualizado_en    timestamptz not null default now(),
  constraint plantillas_rutina_codigo_version unique (codigo, version),
  -- Para que cada tarea guarde la versión que de verdad corresponde a su plantilla.
  constraint plantillas_rutina_id_version unique (id, version)
);

comment on table public.plantillas_rutina is
  'Rutinas del Catálogo como plantillas versionadas (RF-CEN-03). Una versión nueva es una fila nueva; solo una vigente por código.';

create unique index plantillas_rutina_vigente_unica on public.plantillas_rutina (codigo) where vigente;

-- -----------------------------------------------------------------------------
-- 5. Tareas del día (RF-CEN-02)
-- -----------------------------------------------------------------------------

create table public.tareas_rutina (
  -- SIN default: el celular manda un UUID v5 determinista de
  -- (centro, plantilla, fecha, área|parvada). La app inserta con
  -- upsert ... on conflict (id) do nothing: reenviar nunca duplica.
  id                 uuid primary key,
  centro_id          uuid not null references public.centros (id) on delete restrict,
  plantilla_id       uuid not null,
  plantilla_version  integer not null,
  fecha              date not null default public.hoy_mx(),
  area_id            uuid,
  parvada_id         uuid,
  asignada_a         uuid references public.personas (id) on delete restrict,
  estado             public.estado_tarea not null default 'pendiente',
  motivo_omision     text,
  revisada_por       uuid references public.personas (id) on delete restrict,
  revisada_en        timestamptz,
  creado_en          timestamptz not null default now(),
  creado_por         uuid default auth.uid(),
  actualizado_en     timestamptz not null default now(),
  actualizado_por    uuid,
  constraint tareas_rutina_plantilla foreign key (plantilla_id, plantilla_version)
    references public.plantillas_rutina (id, version) on delete restrict,
  constraint tareas_rutina_area_mismo_centro foreign key (area_id, centro_id)
    references public.areas (id, centro_id) on delete restrict,
  constraint tareas_rutina_parvada_mismo_centro foreign key (parvada_id, centro_id)
    references public.parvadas (id, centro_id) on delete restrict,
  constraint tareas_rutina_motivo_omision check (
    estado <> 'omitida' or (motivo_omision is not null and length(trim(motivo_omision)) > 0)
  )
);

comment on table public.tareas_rutina is
  'La rutina que toca un día en un centro (RF-CEN-02). Revisar u omitir: solo responsable_centro y mvz.';

create index tareas_rutina_centro_fecha_idx on public.tareas_rutina (centro_id, fecha);
create index tareas_rutina_plantilla_idx on public.tareas_rutina (plantilla_id);

-- -----------------------------------------------------------------------------
-- 6. Disparadores
-- -----------------------------------------------------------------------------

-- plantillas_rutina no lleva creado_por/actualizado_por (columnas exactas del
-- importador): solo se fijan las marcas de tiempo. Quién cambió qué queda en
-- la auditoría.
create or replace function public.fijar_marcas_de_tiempo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.creado_en := now();
    new.actualizado_en := new.creado_en;
  else
    new.creado_en := old.creado_en;
    new.actualizado_en := now();
  end if;
  return new;
end;
$$;

-- Id determinista de una tarea: el mismo UUID v5 que calcula el celular
-- (idTarea en src/lib/routines/tareas.ts) sobre
-- «centro|código de plantilla|AAAA-MM-DD|área o parvada (o vacío)».
-- El espacio de nombres NUNCA cambia (NAMESPACE_TAREAS en la app).
-- security definer: uuid-ossp vive en el esquema extensions y 0001 quita el
-- EXECUTE por omisión de las funciones nuevas.
create or replace function public.id_tarea(centro uuid, codigo_plantilla text, fecha date, lugar uuid)
returns uuid
language sql
immutable
security definer
set search_path = ''
as $$
  select extensions.uuid_generate_v5(
    '0d2a680f-956d-5c6e-b690-e16a039765ae'::uuid,
    centro::text || '|' || codigo_plantilla || '|' || to_char(fecha, 'YYYY-MM-DD') || '|' || coalesce(lugar::text, '')
  );
$$;

-- ¿Alguno de mis roles en ese centro está en roles_captura de esa plantilla?
-- (Matriz de docs/02 §9: cada rutina la capturan solo los roles de su plantilla;
-- por ejemplo, logística no captura bitácoras de producción y campo no captura
-- la apertura y cierre del centro.)
create or replace function public.puedo_capturar_rutina(centro uuid, plantilla uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select public.tengo_rol_en_centro(centro, p.roles_captura)
       from public.plantillas_rutina p
      where p.id = plantilla),
    false
  );
$$;

-- Reglas de estado de las tareas (la política sola no puede comparar el antes
-- y el después):
--   - Solo responsable_centro (del centro) y mvz ponen o quitan los estados
--     revisada u omitida, y solo ellos tocan una tarea ya revisada u omitida.
--   - revisada_por y revisada_en los fija la base, no el cliente.
--   - Una tarea no cambia de centro, plantilla, fecha, área ni parvada: de eso
--     sale su UUID determinista.
--   - Al insertar, el id debe ser public.id_tarea(...) de su centro, código de
--     plantilla, fecha y área o parvada (según plantillas_rutina.por). Así nadie
--     aparta el id de otra tarea (por ejemplo, la de mañana) con datos falsos.
-- Sin sesión (SQL Editor o llave de servicio) no se aplica la regla de roles;
-- la del id sí.
create or replace function public.validar_tarea_rutina()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_estados_revision public.estado_tarea[] := array['revisada', 'omitida']::public.estado_tarea[];
  v_toca_revision boolean;
  v_codigo text;
  v_por text;
begin
  if tg_op = 'INSERT' then
    select p.codigo, p.por into v_codigo, v_por
      from public.plantillas_rutina p
     where p.id = new.plantilla_id;
    if v_codigo is null then
      raise exception 'La rutina de esta tarea no existe.' using errcode = '23503';
    end if;
    if new.id is distinct from public.id_tarea(
         new.centro_id,
         v_codigo,
         new.fecha,
         case v_por when 'parvada' then new.parvada_id when 'area' then new.area_id end
       ) then
      raise exception 'El id de la tarea no corresponde a su centro, rutina, fecha y lugar.'
        using errcode = '22023';
    end if;
  end if;

  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id
       or new.centro_id is distinct from old.centro_id
       or new.plantilla_id is distinct from old.plantilla_id
       or new.plantilla_version is distinct from old.plantilla_version
       or new.fecha is distinct from old.fecha
       or new.area_id is distinct from old.area_id
       or new.parvada_id is distinct from old.parvada_id then
      raise exception 'Una tarea no cambia de centro, rutina, fecha, área ni parvada.'
        using errcode = '42501';
    end if;
    v_toca_revision := old.estado = any (v_estados_revision) or new.estado = any (v_estados_revision);
  else
    v_toca_revision := new.estado = any (v_estados_revision);
  end if;

  if v_toca_revision and v_uid is not null
     and not public.tengo_rol_en_centro(new.centro_id, array['responsable_centro', 'mvz']::public.rol_app[]) then
    raise exception 'Solo el responsable del centro o el MVZ pueden revisar u omitir una rutina.'
      using errcode = '42501';
  end if;

  if new.estado = any (v_estados_revision) then
    if tg_op = 'INSERT' or new.estado is distinct from old.estado then
      new.revisada_por := coalesce(v_uid, new.revisada_por);
      new.revisada_en := now();
    else
      new.revisada_por := old.revisada_por;
      new.revisada_en := old.revisada_en;
    end if;
  else
    new.revisada_por := null;
    new.revisada_en := null;
  end if;

  if new.estado <> 'omitida' then
    new.motivo_omision := null;
  end if;

  return new;
end;
$$;

create trigger modulos_centro_columnas_comunes before insert or update on public.modulos_centro
  for each row execute function public.fijar_columnas_comunes();
create trigger areas_columnas_comunes before insert or update on public.areas
  for each row execute function public.fijar_columnas_comunes();
create trigger lineas_geneticas_columnas_comunes before insert or update on public.lineas_geneticas
  for each row execute function public.fijar_columnas_comunes();
create trigger plan_semanal_columnas_comunes before insert or update on public.plan_semanal
  for each row execute function public.fijar_columnas_comunes();
create trigger parvadas_columnas_comunes before insert or update on public.parvadas
  for each row execute function public.fijar_columnas_comunes();
create trigger plantillas_rutina_marcas_de_tiempo before insert or update on public.plantillas_rutina
  for each row execute function public.fijar_marcas_de_tiempo();
create trigger tareas_rutina_columnas_comunes before insert or update on public.tareas_rutina
  for each row execute function public.fijar_columnas_comunes();
-- Se llama después de columnas_comunes (orden alfabético de disparadores).
create trigger tareas_rutina_validar before insert or update on public.tareas_rutina
  for each row execute function public.validar_tarea_rutina();

create trigger modulos_centro_auditar after insert or update or delete on public.modulos_centro
  for each row execute function public.auditar();
create trigger areas_auditar after insert or update or delete on public.areas
  for each row execute function public.auditar();
create trigger lineas_geneticas_auditar after insert or update or delete on public.lineas_geneticas
  for each row execute function public.auditar();
create trigger plan_semanal_auditar after insert or update or delete on public.plan_semanal
  for each row execute function public.auditar();
create trigger parvadas_auditar after insert or update or delete on public.parvadas
  for each row execute function public.auditar();
create trigger plantillas_rutina_auditar after insert or update or delete on public.plantillas_rutina
  for each row execute function public.auditar();
create trigger tareas_rutina_auditar after insert or update or delete on public.tareas_rutina
  for each row execute function public.auditar();

-- -----------------------------------------------------------------------------
-- 7. Permisos por fila (RLS). Sin políticas para anon.
-- -----------------------------------------------------------------------------

alter table public.modulos_centro enable row level security;
alter table public.areas enable row level security;
alter table public.lineas_geneticas enable row level security;
alter table public.plan_semanal enable row level security;
alter table public.parvadas enable row level security;
alter table public.plantillas_rutina enable row level security;
alter table public.tareas_rutina enable row level security;

-- modulos_centro y areas: los ve quien puede ver el centro; editan admin_app
-- y direccion (del centro o de red). ------------------------------------------
create policy modulos_centro_ver on public.modulos_centro
  for select to authenticated
  using (public.puedo_ver_centro(centro_id) or public.es_admin_app());

create policy modulos_centro_crear on public.modulos_centro
  for insert to authenticated
  with check (public.es_admin_app() or public.tengo_rol_en_centro(centro_id, array['direccion']::public.rol_app[]));

create policy modulos_centro_editar on public.modulos_centro
  for update to authenticated
  using (public.es_admin_app() or public.tengo_rol_en_centro(centro_id, array['direccion']::public.rol_app[]))
  with check (public.es_admin_app() or public.tengo_rol_en_centro(centro_id, array['direccion']::public.rol_app[]));

create policy areas_ver on public.areas
  for select to authenticated
  using (public.puedo_ver_centro(centro_id) or public.es_admin_app());

create policy areas_crear on public.areas
  for insert to authenticated
  with check (public.es_admin_app() or public.tengo_rol_en_centro(centro_id, array['direccion']::public.rol_app[]));

create policy areas_editar on public.areas
  for update to authenticated
  using (public.es_admin_app() or public.tengo_rol_en_centro(centro_id, array['direccion']::public.rol_app[]))
  with check (public.es_admin_app() or public.tengo_rol_en_centro(centro_id, array['direccion']::public.rol_app[]));

-- lineas_geneticas: las ve todo el personal interno; editan admin_app y
-- direccion de red. -------------------------------------------------------------
create policy lineas_geneticas_ver on public.lineas_geneticas
  for select to authenticated
  using (public.es_personal_interno());

create policy lineas_geneticas_crear on public.lineas_geneticas
  for insert to authenticated
  with check (public.es_admin_app() or public.tengo_rol_de_red(array['direccion']::public.rol_app[]));

create policy lineas_geneticas_editar on public.lineas_geneticas
  for update to authenticated
  using (public.es_admin_app() or public.tengo_rol_de_red(array['direccion']::public.rol_app[]))
  with check (public.es_admin_app() or public.tengo_rol_de_red(array['direccion']::public.rol_app[]));

-- plan_semanal: como el catálogo, y además el responsable de su centro.
-- SUPUESTO: es configuración (no registro de operación), así que quien lo
-- edita también puede quitar un día (delete); la auditoría guarda el antes.
create policy plan_semanal_ver on public.plan_semanal
  for select to authenticated
  using (public.puedo_ver_centro(centro_id) or public.es_admin_app());

create policy plan_semanal_crear on public.plan_semanal
  for insert to authenticated
  with check (
    public.es_admin_app()
    or public.tengo_rol_en_centro(centro_id, array['direccion', 'responsable_centro']::public.rol_app[])
  );

create policy plan_semanal_editar on public.plan_semanal
  for update to authenticated
  using (
    public.es_admin_app()
    or public.tengo_rol_en_centro(centro_id, array['direccion', 'responsable_centro']::public.rol_app[])
  )
  with check (
    public.es_admin_app()
    or public.tengo_rol_en_centro(centro_id, array['direccion', 'responsable_centro']::public.rol_app[])
  );

create policy plan_semanal_borrar on public.plan_semanal
  for delete to authenticated
  using (
    public.es_admin_app()
    or public.tengo_rol_en_centro(centro_id, array['direccion', 'responsable_centro']::public.rol_app[])
  );

-- parvadas: las ven los roles que la matriz de docs/02 §9 deja ver en
-- «Parvadas y vacunación»: direccion, mvz, compras y comercial (de red),
-- responsable_centro y campo de su centro, y admin_app. Administración y
-- logística no («—»).
-- SUPUESTO: formación no aparece en la matriz; no ve parvadas.
-- Crean y editan responsable_centro de su centro y mvz.
-- SUPUESTO: la "C" de campo en la matriz (Parvadas y vacunación) es para
-- vacunaciones y bitácoras (bloque 3); campo no da de alta parvadas.
-- No se borran: se archivan (archivado_en) o se desactivan. -------------------
create policy parvadas_ver on public.parvadas
  for select to authenticated
  using (
    public.tengo_rol_en_centro(
      centro_id,
      array['direccion', 'mvz', 'responsable_centro', 'campo', 'compras', 'comercial']::public.rol_app[]
    )
    or public.es_admin_app()
  );

create policy parvadas_crear on public.parvadas
  for insert to authenticated
  with check (public.tengo_rol_en_centro(centro_id, array['responsable_centro', 'mvz']::public.rol_app[]));

create policy parvadas_editar on public.parvadas
  for update to authenticated
  using (public.tengo_rol_en_centro(centro_id, array['responsable_centro', 'mvz']::public.rol_app[]))
  with check (public.tengo_rol_en_centro(centro_id, array['responsable_centro', 'mvz']::public.rol_app[]));

-- plantillas_rutina: las ve todo el personal interno con membresía vigente;
-- solo admin_app las crea o edita. No se borran: se marca vigente = false. ---
create policy plantillas_rutina_ver on public.plantillas_rutina
  for select to authenticated
  using (public.es_personal_interno());

create policy plantillas_rutina_crear on public.plantillas_rutina
  for insert to authenticated
  with check (public.es_admin_app());

create policy plantillas_rutina_editar on public.plantillas_rutina
  for update to authenticated
  using (public.es_admin_app())
  with check (public.es_admin_app());

-- tareas_rutina (matriz de docs/02 §9, «Bitácoras de producción»):
--   - Ven: direccion, mvz y compras (de red), responsable_centro de su centro,
--     admin_app y, además, quien captura esa rutina (roles_captura) en ese
--     centro. Así logística ve sus rutinas de acopio y vehículos pero no las
--     bitácoras, y comercial y administración no ven bitácoras.
--   - Crean y pasan a pendiente, borrador o enviada: solo quien captura esa
--     rutina (public.puedo_capturar_rutina).
--   - Revisan u omiten (y tocan una tarea revisada u omitida): solo
--     responsable_centro y mvz; lo hace cumplir también
--     public.validar_tarea_rutina().
-- Inserción idempotente: la app usa upsert ... on conflict (id) do nothing. --
create policy tareas_rutina_ver on public.tareas_rutina
  for select to authenticated
  using (
    public.tengo_rol_en_centro(centro_id, array['direccion', 'mvz', 'compras', 'responsable_centro']::public.rol_app[])
    or public.puedo_capturar_rutina(centro_id, plantilla_id)
    or public.es_admin_app()
  );

create policy tareas_rutina_crear on public.tareas_rutina
  for insert to authenticated
  with check (
    (estado in ('pendiente', 'borrador', 'enviada') and public.puedo_capturar_rutina(centro_id, plantilla_id))
    or (
      estado in ('revisada', 'omitida')
      and public.tengo_rol_en_centro(centro_id, array['responsable_centro', 'mvz']::public.rol_app[])
    )
  );

create policy tareas_rutina_editar on public.tareas_rutina
  for update to authenticated
  using (
    public.puedo_capturar_rutina(centro_id, plantilla_id)
    or public.tengo_rol_en_centro(centro_id, array['responsable_centro', 'mvz']::public.rol_app[])
  )
  with check (
    (estado in ('pendiente', 'borrador', 'enviada') and public.puedo_capturar_rutina(centro_id, plantilla_id))
    or (
      estado in ('revisada', 'omitida')
      and public.tengo_rol_en_centro(centro_id, array['responsable_centro', 'mvz']::public.rol_app[])
    )
  );

-- -----------------------------------------------------------------------------
-- 8. Permisos de tabla (GRANT). Nadie borra salvo días del plan semanal.
-- -----------------------------------------------------------------------------

revoke all on table
  public.modulos_centro, public.areas, public.lineas_geneticas, public.plan_semanal,
  public.parvadas, public.plantillas_rutina, public.tareas_rutina
from public, anon, authenticated;

grant select, insert, update on public.modulos_centro to authenticated;
grant select, insert, update on public.areas to authenticated;
grant select, insert, update on public.lineas_geneticas to authenticated;
grant select, insert, update, delete on public.plan_semanal to authenticated;
grant select, insert, update on public.parvadas to authenticated;
grant select, insert, update on public.plantillas_rutina to authenticated;
grant select, insert, update on public.tareas_rutina to authenticated;

-- -----------------------------------------------------------------------------
-- 9. Permisos de funciones (las de disparador no se llaman directamente).
-- -----------------------------------------------------------------------------

revoke all on function public.fijar_marcas_de_tiempo() from public, anon, authenticated;
revoke all on function public.validar_tarea_rutina() from public, anon, authenticated;

revoke all on function public.id_tarea(uuid, text, date, uuid) from public, anon;
revoke all on function public.puedo_capturar_rutina(uuid, uuid) from public, anon;
grant execute on function public.id_tarea(uuid, text, date, uuid) to authenticated;
grant execute on function public.puedo_capturar_rutina(uuid, uuid) to authenticated;
