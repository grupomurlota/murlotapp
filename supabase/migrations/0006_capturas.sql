-- =============================================================================
-- MurlotApp · 0006_capturas.sql
-- Bloque 2. Captura sin señal: capturas de rutina, conflictos de sincronización,
-- RPC idempotente public.enviar_captura(jsonb) y bucket privado de evidencias.
--
-- Requisitos: RF-CEN-04 (envío sin duplicar), RF-CEN-05 (gana el último cambio
-- por campo y queda constancia), RF-CEN-06 (fotos en Storage).
-- Contrato: docs/TECNICO-PILOTO.md §3 y §5; modelo: docs/04 (capturas y
-- conflictos_sincronizacion); permisos: matriz de docs/02 §9.
--
-- La caja chica (R-17) NO se guarda aquí con montos: los montos viven solo en
-- finanzas (CLAUDE.md regla 1). El bloque 3 la manda a finanzas.movimientos_caja.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------

create table public.capturas (
  -- SIN default: lo crea el celular (UUID v4) para que reenviar no duplique.
  id                      uuid primary key,
  -- Tarea del día que cumple. Nulo para rutinas por evento, que no tienen tarea.
  tarea_id                uuid references public.tareas_rutina (id) on delete restrict,
  centro_id               uuid not null references public.centros (id) on delete restrict,
  plantilla_id            uuid not null,
  -- Versión de la plantilla con la que se capturó (TECNICO-PILOTO §6).
  plantilla_version       integer not null,
  area_id                 uuid,
  parvada_id              uuid,
  -- Día operativo (fecha de México, no la del servidor).
  fecha                   date not null default public.hoy_mx(),
  -- Valores por id de campo (incluidos los calculados).
  datos                   jsonb not null check (jsonb_typeof(datos) = 'object'),
  -- Marca ISO por campo, del celular: con ella se fusiona campo por campo (RF-CEN-05).
  campos_actualizados_en  jsonb not null default '{}'::jsonb check (jsonb_typeof(campos_actualizados_en) = 'object'),
  -- Rutas en Storage (bucket evidencias, «centro/AAAA-MM/uuid.jpg»).
  fotos                   text[] not null default '{}'::text[],
  -- Fecha y hora de cada foto (RF-CEN-06): [{ruta, campo_id, tomada_en, tomada_por}], una por ruta
  -- de «fotos». tomada_por lo pone el servidor (auth.uid() de quien envía), no el celular.
  fotos_meta              jsonb not null default '[]'::jsonb check (jsonb_typeof(fotos_meta) = 'array'),
  -- Hora del celular al capturar.
  capturado_en            timestamptz not null default now(),
  -- Hora del servidor al recibir por primera vez.
  recibido_en             timestamptz not null default now(),
  -- Identificador del celular que envió (el último que cambió algo).
  dispositivo             text,
  creado_en               timestamptz not null default now(),
  creado_por              uuid default auth.uid(),
  actualizado_en          timestamptz not null default now(),
  actualizado_por         uuid,
  constraint capturas_plantilla foreign key (plantilla_id, plantilla_version)
    references public.plantillas_rutina (id, version) on delete restrict,
  constraint capturas_area_mismo_centro foreign key (area_id, centro_id)
    references public.areas (id, centro_id) on delete restrict,
  constraint capturas_parvada_mismo_centro foreign key (parvada_id, centro_id)
    references public.parvadas (id, centro_id) on delete restrict,
  -- Para que cada conflicto apunte a una captura de su mismo centro.
  constraint capturas_id_centro unique (id, centro_id)
);

comment on table public.capturas is
  'Envío de una rutina (docs/04). Idempotente por id (lo crea el celular). Solo se escribe con public.enviar_captura() (authenticated no tiene INSERT ni UPDATE). Nadie la borra.';

create index capturas_centro_fecha_idx on public.capturas (centro_id, fecha);
create index capturas_tarea_idx on public.capturas (tarea_id);
create index capturas_plantilla_idx on public.capturas (plantilla_id);
-- Para la política de lectura de evidencias (¿esta foto está en una captura que veo?).
create index capturas_fotos_idx on public.capturas using gin (fotos);

create table public.conflictos_sincronizacion (
  id               uuid primary key default gen_random_uuid(),
  captura_id       uuid not null,
  -- SUPUESTO: se guarda el centro (copia del de la captura) para que los
  -- permisos por fila no tengan que leer la captura.
  centro_id        uuid not null references public.centros (id) on delete restrict,
  campo            text not null check (length(trim(campo)) > 0),
  -- valor_a: el que tenía la base; valor_b: el que llegó; valor_final: el que quedó.
  valor_a          jsonb,
  valor_b          jsonb,
  valor_final      jsonb,
  dispositivo_a    text,
  dispositivo_b    text,
  ocurrido_en      timestamptz not null default now(),
  revisado_por     uuid references public.personas (id) on delete restrict,
  revisado_en      timestamptz,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  constraint conflictos_captura_mismo_centro foreign key (captura_id, centro_id)
    references public.capturas (id, centro_id) on delete restrict
);

comment on table public.conflictos_sincronizacion is
  'Choques entre capturas sin señal (RF-CEN-05). Los registra public.enviar_captura(); los revisan responsable_centro y mvz.';

create index conflictos_captura_idx on public.conflictos_sincronizacion (captura_id);
create index conflictos_pendientes_idx on public.conflictos_sincronizacion (centro_id) where revisado_en is null;

-- -----------------------------------------------------------------------------
-- 2. Funciones auxiliares
-- -----------------------------------------------------------------------------

-- ¿Tengo algún rol que capture alguna rutina vigente en ese centro? (Para subir
-- fotos a la carpeta del centro.) Un centro que no existe (o nulo) → false: los
-- roles de red no deben poder subir a carpetas inventadas.
create or replace function public.puedo_capturar_en_centro(centro uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select centro is not null
     and exists (select 1 from public.centros c where c.id = centro)
     and exists (
       select 1
         from public.plantillas_rutina p
        where p.vigente
          and public.tengo_rol_en_centro(centro, p.roles_captura)
     );
$$;

-- Texto → uuid, o nulo si no es un uuid (no truena con rutas mal formadas).
create or replace function public.uuid_o_nulo(texto text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when texto ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then texto::uuid
  end;
$$;

-- ¿La captura trae montos? Un campo con unidad MXN, un campo numérico con destino
-- finanzas (R-17) o una llave que se llame monto/importe. Los montos solo viven
-- en finanzas (CLAUDE.md regla 1).
-- SUPUESTO: se rechaza cualquier llave «monto»/«importe» aunque la plantilla no
-- la defina; ninguna rutina de capturas lleva dinero.
create or replace function public.captura_trae_montos(plantilla uuid, datos jsonb)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from jsonb_object_keys(coalesce(datos, '{}'::jsonb)) as k (clave)
      left join public.plantillas_rutina p on p.id = plantilla
      left join lateral jsonb_array_elements(p.campos) as c (campo) on c.campo ->> 'id' = k.clave
     where k.clave ~* '(^|_)(monto|importe)(_|$)'
        or c.campo ->> 'unidad' = 'MXN'
        or (c.campo ->> 'destino' like 'finanzas.%' and c.campo ->> 'tipo' in ('decimal', 'entero'))
  );
$$;

-- Registra un conflicto de sincronización. Solo la llama public.enviar_captura
-- (security definer): authenticated NO tiene EXECUTE, así nadie inventa choques.
-- Evita registrar dos veces el mismo choque cuando un celular reenvía lo mismo
-- (respuesta perdida). Regresa true si lo registró.
create or replace function public.registrar_conflicto_sincronizacion(
  p_captura uuid,
  p_campo text,
  p_valor_a jsonb,
  p_valor_b jsonb,
  p_valor_final jsonb,
  p_dispositivo_a text,
  p_dispositivo_b text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_centro uuid;
  v_plantilla uuid;
begin
  select c.centro_id, c.plantilla_id into v_centro, v_plantilla
    from public.capturas c
   where c.id = p_captura;
  if v_centro is null or not public.puedo_capturar_rutina(v_centro, v_plantilla) then
    raise exception 'No puedes registrar conflictos de esta captura.' using errcode = '42501';
  end if;

  if exists (
    select 1
      from public.conflictos_sincronizacion x
     where x.captura_id = p_captura
       and x.campo = p_campo
       and (
         (x.valor_a is not distinct from p_valor_a and x.valor_b is not distinct from p_valor_b)
         or (x.valor_a is not distinct from p_valor_b and x.valor_b is not distinct from p_valor_a)
       )
  ) then
    return false;
  end if;

  insert into public.conflictos_sincronizacion
    (captura_id, centro_id, campo, valor_a, valor_b, valor_final, dispositivo_a, dispositivo_b, ocurrido_en)
  values
    (p_captura, v_centro, p_campo, p_valor_a, p_valor_b, p_valor_final, p_dispositivo_a, p_dispositivo_b, now());
  return true;
end;
$$;

-- Texto o número capturado → numeric, con las mismas reglas que aNumero() de
-- src/lib/routines/calcular.ts (la coma separa miles; «12,5» es coma decimal).
create or replace function public.numero_captura(valor jsonb)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  t text;
begin
  if valor is null or jsonb_typeof(valor) not in ('number', 'string') then
    return null;
  end if;
  t := trim(valor #>> '{}');
  if jsonb_typeof(valor) = 'number' then
    return t::numeric;
  end if;
  if t ~ '^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$' then
    return replace(t, ',', '')::numeric;
  elsif t ~ '^[+-]?\d+,(\d{1,2}|\d{4,})$' then
    return replace(t, ',', '.')::numeric;
  elsif t ~ '^[+-]?(\d+(\.\d*)?|\.\d+)$' then
    return t::numeric;
  end if;
  return null;
end;
$$;

-- Campos «calculado» de una plantilla con los valores dados (RF-CEN-05: tras
-- fusionar dos celulares, el total y los porcentajes salen de los datos que
-- quedaron). Mismas funciones y redondeos que FUNCIONES_CALCULO de
-- src/lib/routines/calcular.ts: suma, resta, multiplicar, dividir, porcentaje,
-- promedio y convertir_a_kg. Una fórmula que no se entiende da nulo.
-- Regresa {id: número o null} con todos los calculados.
create or replace function public.calcular_campos_captura(campos jsonb, datos jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_calculados jsonb;
  v_ids text[];
  v_base jsonb;
  v_res jsonb := '{}'::jsonb;
  v_campo jsonb;
  v_partes text[];
  v_funcion text;
  v_args text[];
  v_arg text;
  v_nums numeric[];
  v_n numeric;
  v_valor numeric;
  v_unidad text;
  v_vuelta integer;
begin
  select coalesce(jsonb_agg(c), '[]'::jsonb), coalesce(array_agg(c ->> 'id'), '{}'::text[])
    into v_calculados, v_ids
    from jsonb_array_elements(coalesce(campos, '[]'::jsonb)) as c
   where c ->> 'tipo' = 'calculado' and c ->> 'id' is not null;
  if jsonb_array_length(v_calculados) = 0 then
    return '{}'::jsonb;
  end if;
  -- Los calculados que trae la captura no cuentan: se vuelven a calcular.
  v_base := coalesce(datos, '{}'::jsonb) - v_ids;

  -- Un calculado puede usar otros: se repite hasta que todos tengan su valor final.
  for v_vuelta in 1 .. jsonb_array_length(v_calculados) + 1 loop
    for v_campo in select c from jsonb_array_elements(v_calculados) as c loop
      v_valor := null;
      v_partes := regexp_match(coalesce(v_campo ->> 'formula', ''), '^\s*([a-z][a-z0-9_]*)\s*\(([^()]*)\)\s*$');
      if v_partes is not null then
        v_funcion := v_partes[1];
        v_args := case when trim(v_partes[2]) = '' then '{}'::text[] else regexp_split_to_array(trim(v_partes[2]), '\s*,\s*') end;
        v_nums := '{}'::numeric[];
        v_unidad := null;
        foreach v_arg in array v_args loop
          if v_arg ~ '^-?\d+(\.\d+)?$' then
            v_nums := v_nums || v_arg::numeric;
          elsif v_arg ~ '^[a-z][a-z0-9_]*$' then
            v_nums := v_nums || public.numero_captura((v_base || v_res) -> v_arg);
            if array_length(v_nums, 1) = 2 and jsonb_typeof((v_base || v_res) -> v_arg) = 'string' then
              v_unidad := (v_base || v_res) ->> v_arg;
            end if;
          else
            v_nums := null;
            exit;
          end if;
        end loop;

        if v_nums is not null then
          case v_funcion
            when 'suma' then
              if exists (select 1 from unnest(v_nums) x where x is not null) then
                v_valor := round((select sum(coalesce(x, 0)) from unnest(v_nums) x), 6);
              end if;
            when 'resta' then
              if coalesce(array_length(v_nums, 1), 0) >= 1 and v_nums[1] is not null then
                v_valor := round(v_nums[1] - coalesce((select sum(coalesce(x, 0)) from unnest(v_nums[2:]) x), 0), 6);
              end if;
            when 'multiplicar' then
              if coalesce(array_length(v_nums, 1), 0) >= 1 and not exists (select 1 from unnest(v_nums) x where x is null) then
                v_valor := 1;
                foreach v_n in array v_nums loop
                  v_valor := v_valor * v_n;
                end loop;
                v_valor := round(v_valor, 6);
              end if;
            when 'dividir' then
              if v_nums[1] is not null and v_nums[2] is not null and v_nums[2] <> 0 then
                v_valor := round(v_nums[1] / v_nums[2], 2);
              end if;
            when 'porcentaje' then
              if v_nums[1] is not null and v_nums[2] is not null and v_nums[2] <> 0 then
                v_valor := round(v_nums[1] / v_nums[2] * 100, 1);
              end if;
            when 'promedio' then
              v_valor := round((select avg(x) from unnest(v_nums) x), 2);
            when 'convertir_a_kg' then
              -- Mismos factores que KG_POR_UNIDAD (calcular.ts).
              if v_nums[1] is not null then
                v_valor := round(v_nums[1] * case v_unidad
                  when 'kg' then 1 when 'bulto_20' then 20 when 'bulto_25' then 25
                  when 'costal_20' then 20 when 'costal_25' then 25 end, 3);
              end if;
            else
              v_valor := null;
          end case;
        end if;
      end if;
      v_res := v_res || jsonb_build_object(v_campo ->> 'id', to_jsonb(trim_scale(v_valor)));
    end loop;
  end loop;
  return v_res;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Disparadores
-- -----------------------------------------------------------------------------

-- Reglas de una captura que la política sola no puede revisar:
--   - Si apunta a una tarea: la tarea existe, es del mismo centro, de la misma
--     rutina (código) y del mismo día.
--   - La fecha no es futura más de un día (celular con la hora mal).
--   - No trae montos (la caja chica va a finanzas).
--   - Una captura no cambia de centro, rutina, versión, tarea, fecha, área ni
--     parvada; recibido_en lo fija la base.
-- security definer: lee la tarea aunque la sesión no la vea.
create or replace function public.validar_captura()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tarea record;
  v_codigo text;
begin
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id
       or new.centro_id is distinct from old.centro_id
       or new.plantilla_id is distinct from old.plantilla_id
       or new.plantilla_version is distinct from old.plantilla_version
       or new.tarea_id is distinct from old.tarea_id
       or new.fecha is distinct from old.fecha
       or new.area_id is distinct from old.area_id
       or new.parvada_id is distinct from old.parvada_id then
      raise exception 'Una captura no cambia de centro, rutina, tarea, fecha, área ni parvada.'
        using errcode = '42501';
    end if;
    -- La evidencia de una captura enviada no se quita (la foto puede ser obligatoria).
    if not (new.fotos @> old.fotos) then
      raise exception 'Las fotos de una captura enviada no se quitan.' using errcode = '42501';
    end if;
    new.recibido_en := old.recibido_en;
  else
    new.recibido_en := now();
    if new.fecha > public.hoy_mx() + 1 then
      raise exception 'La fecha de la captura no puede ser de días que no han llegado.' using errcode = '22023';
    end if;
    if new.tarea_id is not null then
      select t.centro_id, t.fecha, p.codigo
        into v_tarea
        from public.tareas_rutina t
        join public.plantillas_rutina p on p.id = t.plantilla_id
       where t.id = new.tarea_id;
      if not found then
        raise exception 'La tarea de esta captura no existe.' using errcode = '23503';
      end if;
      select p.codigo into v_codigo from public.plantillas_rutina p where p.id = new.plantilla_id;
      if v_tarea.centro_id is distinct from new.centro_id
         or v_tarea.fecha is distinct from new.fecha
         or v_tarea.codigo is distinct from v_codigo then
        raise exception 'La captura no corresponde al centro, rutina o fecha de su tarea.' using errcode = '22023';
      end if;
    end if;
  end if;

  if public.captura_trae_montos(new.plantilla_id, new.datos) then
    raise exception 'Los montos de caja chica no se guardan en capturas: van a finanzas.' using errcode = '22023';
  end if;

  return new;
end;
$$;

-- Conflictos: al marcar revisado, la base pone quién y cuándo; al desmarcar, los
-- borra. (Las demás columnas no se pueden editar: ver GRANT por columna.)
create or replace function public.validar_conflicto_sincronizacion()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.revisado_en is null then
    new.revisado_por := null;
  elsif old.revisado_en is null then
    new.revisado_por := coalesce(auth.uid(), new.revisado_por);
    new.revisado_en := now();
  else
    new.revisado_por := old.revisado_por;
    new.revisado_en := old.revisado_en;
  end if;
  return new;
end;
$$;

create trigger capturas_columnas_comunes before insert or update on public.capturas
  for each row execute function public.fijar_columnas_comunes();
-- Se llama después de columnas_comunes (orden alfabético de disparadores).
create trigger capturas_validar before insert or update on public.capturas
  for each row execute function public.validar_captura();
create trigger capturas_auditar after insert or update or delete on public.capturas
  for each row execute function public.auditar();

create trigger conflictos_sincronizacion_columnas_comunes before insert or update on public.conflictos_sincronizacion
  for each row execute function public.fijar_columnas_comunes();
create trigger conflictos_sincronizacion_validar before update on public.conflictos_sincronizacion
  for each row execute function public.validar_conflicto_sincronizacion();
create trigger conflictos_sincronizacion_auditar after insert or update or delete on public.conflictos_sincronizacion
  for each row execute function public.auditar();

-- -----------------------------------------------------------------------------
-- 4. Permisos por fila (RLS). Sin políticas para anon. Nadie borra.
-- -----------------------------------------------------------------------------

alter table public.capturas enable row level security;
alter table public.conflictos_sincronizacion enable row level security;

-- capturas: las ven quienes ven las tareas de ese centro y rutina (mismo
-- criterio que tareas_rutina_ver). Nadie escribe directo: sin políticas de
-- insert ni update y sin GRANT; solo public.enviar_captura() (security definer),
-- que revisa permiso, fecha, tarea, carpeta de las fotos y montos, y fusiona por
-- campo dejando constancia de los choques.
create policy capturas_ver on public.capturas
  for select to authenticated
  using (
    public.tengo_rol_en_centro(centro_id, array['direccion', 'mvz', 'compras', 'responsable_centro']::public.rol_app[])
    or public.puedo_capturar_rutina(centro_id, plantilla_id)
    or public.es_admin_app()
  );

-- conflictos_sincronizacion: los ven responsable_centro de su centro y mvz y
-- direccion de red; solo responsable_centro y mvz los marcan revisados. Nadie
-- los inserta directo: solo public.registrar_conflicto_sincronizacion().
create policy conflictos_sincronizacion_ver on public.conflictos_sincronizacion
  for select to authenticated
  using (
    public.tengo_rol_en_centro(centro_id, array['responsable_centro']::public.rol_app[])
    or public.tengo_rol_de_red(array['mvz', 'direccion']::public.rol_app[])
  );

create policy conflictos_sincronizacion_revisar on public.conflictos_sincronizacion
  for update to authenticated
  using (public.tengo_rol_en_centro(centro_id, array['responsable_centro', 'mvz']::public.rol_app[]))
  with check (public.tengo_rol_en_centro(centro_id, array['responsable_centro', 'mvz']::public.rol_app[]));

-- -----------------------------------------------------------------------------
-- 5. Permisos de tabla (GRANT)
-- -----------------------------------------------------------------------------

revoke all on table public.capturas, public.conflictos_sincronizacion from public, anon, authenticated;

-- Solo lectura: se escribe con public.enviar_captura().
grant select on public.capturas to authenticated;
grant select on public.conflictos_sincronizacion to authenticated;
-- Solo se marca (o desmarca) la revisión.
grant update (revisado_en, revisado_por) on public.conflictos_sincronizacion to authenticated;

-- -----------------------------------------------------------------------------
-- 6. RPC idempotente: public.enviar_captura(p jsonb) → jsonb
--
-- Entrada: {id, tarea_id?, centro_id, plantilla_id, plantilla_version, fecha?,
--           area_id?, parvada_id?, datos, campos_actualizados_en, fotos,
--           fotos_meta?, capturado_en, dispositivo}
-- Salida:  {id, resultado: 'creada' | 'sin_cambios' | 'fusionada', conflictos: n}
--
-- security definer con search_path vacío: es la ÚNICA forma de escribir en
-- capturas (authenticated no tiene INSERT ni UPDATE), así que aquí se revisa
-- todo lo que haría la RLS: sesión, permiso (puedo_capturar_rutina), versión de
-- la rutina, fecha, tarea, carpeta de las fotos y montos. auth.uid() sigue
-- siendo quien envía (auditoría, creado_por, tomada_por de las fotos).
--
-- - Marcas por campo y capturado_en del celular: una marca del futuro (celular
--   con la hora adelantada) se recorta a now() + 10 minutos; si no, ganaría para
--   siempre en la fusión y las correcciones de después se perderían.
-- - Si viene tarea_id: su id debe ser public.id_tarea(centro, código, fecha,
--   área|parvada). Si la tarea no existe, la crea ya 'enviada'; si existe y está
--   pendiente o en borrador, la pasa a 'enviada'.
--   SUPUESTO: una tarea revisada u omitida no se toca (omitida → enviada solo lo
--   puede hacer el responsable o el MVZ desde la tarea).
-- - Si la captura no existe, la crea ('creada').
-- - Si ya existe (reenvío o edición en otro celular), fusiona campo por campo:
--   gana la marca de campos_actualizados_en más reciente (RF-CEN-05; en empate
--   se queda lo que había). Si un campo tenía otro valor y llegó de otro
--   dispositivo, queda constancia en conflictos_sincronizacion. Los campos
--   «calculado» no se fusionan: se recalculan con los datos ya fusionados (así el
--   total y los porcentajes corresponden a los huevos y aves que quedaron). Las
--   fotos se suman (sin repetir). Si nada cambia: 'sin_cambios'.
--   SUPUESTO: una captura cuya tarea ya se revisó todavía se fusiona (para no
--   perder lo capturado sin señal); la tarea sigue revisada.
-- -----------------------------------------------------------------------------

create or replace function public.enviar_captura(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Margen para la hora del celular un poco adelantada.
  c_margen constant interval := interval '10 minutes';
  v_uid uuid := auth.uid();
  v_tope timestamptz;
  v_id uuid;
  v_tarea_id uuid;
  v_centro uuid;
  v_plantilla uuid;
  v_version integer;
  v_fecha date;
  v_area uuid;
  v_parvada uuid;
  v_datos jsonb;
  v_marcas jsonb;
  v_fotos text[];
  v_fotos_meta jsonb;
  v_capturado timestamptz;
  v_dispositivo text;
  v_codigo text;
  v_por text;
  v_lugar uuid;
  v_estado_tarea public.estado_tarea;
  v_tarea_centro uuid;
  v_insertado uuid;
  v_existente public.capturas%rowtype;
  v_campos_plantilla jsonb;
  v_calculados text[];
  v_recortadas text[];
  v_clave text;
  v_valor_a jsonb;
  v_valor_b jsonb;
  v_marca_a timestamptz;
  v_marca_b timestamptz;
  v_gana_b boolean;
  v_datos_final jsonb;
  v_marcas_final jsonb;
  v_fotos_final text[];
  v_meta_final jsonb;
  v_gano_algo boolean := false;
  v_conflictos integer := 0;
begin
  v_tope := now() + c_margen;
  if v_uid is null then
    raise exception 'Necesitas iniciar sesión para enviar capturas.' using errcode = '42501';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'La captura debe ser un objeto JSON.' using errcode = '22023';
  end if;
  if nullif(p ->> 'id', '') is null or nullif(p ->> 'centro_id', '') is null
     or nullif(p ->> 'plantilla_id', '') is null or nullif(p ->> 'plantilla_version', '') is null then
    raise exception 'A la captura le falta id, centro, rutina o versión.' using errcode = '22023';
  end if;

  v_id := (p ->> 'id')::uuid;
  v_tarea_id := nullif(p ->> 'tarea_id', '')::uuid;
  v_centro := (p ->> 'centro_id')::uuid;
  v_plantilla := (p ->> 'plantilla_id')::uuid;
  v_version := (p ->> 'plantilla_version')::integer;
  v_fecha := coalesce(nullif(p ->> 'fecha', '')::date, public.hoy_mx());
  v_area := nullif(p ->> 'area_id', '')::uuid;
  v_parvada := nullif(p ->> 'parvada_id', '')::uuid;
  v_datos := coalesce(p -> 'datos', '{}'::jsonb);
  v_marcas := coalesce(p -> 'campos_actualizados_en', '{}'::jsonb);
  v_capturado := least(coalesce(nullif(p ->> 'capturado_en', '')::timestamptz, now()), v_tope);
  v_dispositivo := nullif(trim(coalesce(p ->> 'dispositivo', '')), '');

  -- Permiso primero: quien no captura esta rutina en este centro no sabe nada más.
  if not public.puedo_capturar_rutina(v_centro, v_plantilla) then
    raise exception 'No puedes capturar esta rutina en este centro.' using errcode = '42501';
  end if;

  if jsonb_typeof(v_datos) <> 'object' or jsonb_typeof(v_marcas) <> 'object' then
    raise exception 'datos y campos_actualizados_en deben ser objetos JSON.' using errcode = '22023';
  end if;
  if p ? 'fotos' and jsonb_typeof(p -> 'fotos') not in ('array', 'null') then
    raise exception 'fotos debe ser una lista de rutas.' using errcode = '22023';
  end if;
  if p ? 'fotos_meta' and jsonb_typeof(p -> 'fotos_meta') not in ('array', 'null') then
    raise exception 'fotos_meta debe ser una lista.' using errcode = '22023';
  end if;
  select coalesce(array_agg(f.ruta order by f.orden), '{}'::text[])
    into v_fotos
    from (
      select x.ruta, min(x.orden) as orden
        from jsonb_array_elements_text(
               case when jsonb_typeof(p -> 'fotos') = 'array' then p -> 'fotos' else '[]'::jsonb end
             ) with ordinality as x (ruta, orden)
       group by x.ruta
    ) f;
  -- Cada foto vive en la carpeta de su centro (ver las políticas de Storage).
  if exists (select 1 from unnest(v_fotos) as r (ruta) where r.ruta not like v_centro::text || '/%') then
    raise exception 'Las fotos deben estar en la carpeta de su centro.' using errcode = '22023';
  end if;

  -- Fecha, hora y campo de cada foto (RF-CEN-06). Solo de las rutas de «fotos»;
  -- quién la tomó lo pone el servidor. Sin dato del celular, la hora de captura.
  select coalesce(jsonb_agg(jsonb_build_object(
           'ruta', r.ruta,
           'campo_id', m.meta ->> 'campo_id',
           'tomada_en', to_jsonb(least(coalesce(nullif(m.meta ->> 'tomada_en', '')::timestamptz, v_capturado), v_tope)),
           'tomada_por', v_uid
         ) order by r.orden), '[]'::jsonb)
    into v_fotos_meta
    from unnest(v_fotos) with ordinality as r (ruta, orden)
    left join lateral (
      select e.meta
        from jsonb_array_elements(
               case when jsonb_typeof(p -> 'fotos_meta') = 'array' then p -> 'fotos_meta' else '[]'::jsonb end
             ) as e (meta)
       where jsonb_typeof(e.meta) = 'object' and e.meta ->> 'ruta' = r.ruta
       limit 1
    ) m on true;

  -- Marcas: cada campo enviado lleva la suya (las que falten toman capturado_en)
  -- y ninguna pasa de now() + 10 min; una marca que no es fecha y hora truena
  -- aquí (22007/22008). Se recuerdan las recortadas: reenviar lo mismo desde un
  -- celular adelantado no debe «mover» marcas en cada intento (idempotencia).
  select coalesce(array_agg(k.clave), '{}'::text[])
    into v_recortadas
    from jsonb_object_keys(v_marcas) as k (clave)
   where (v_marcas ->> k.clave)::timestamptz > v_tope;
  select coalesce(jsonb_object_agg(
           k.clave,
           to_jsonb(least(coalesce((v_marcas ->> k.clave)::timestamptz, v_capturado), v_tope))
         ), '{}'::jsonb)
    into v_marcas
    from (
      select jsonb_object_keys(v_datos) as clave
      union
      select jsonb_object_keys(v_marcas)
    ) k;

  -- Rutina (versión existente).
  select pr.codigo, pr.por into v_codigo, v_por
    from public.plantillas_rutina pr
   where pr.id = v_plantilla and pr.version = v_version;
  if v_codigo is null then
    raise exception 'La rutina (o su versión) de esta captura no existe.' using errcode = '23503';
  end if;
  if v_fecha > public.hoy_mx() + 1 then
    raise exception 'La fecha de la captura no puede ser de días que no han llegado.' using errcode = '22023';
  end if;
  if public.captura_trae_montos(v_plantilla, v_datos) then
    raise exception 'Los montos de caja chica no se guardan en capturas: van a finanzas.' using errcode = '22023';
  end if;

  -- Tarea del día.
  if v_tarea_id is not null then
    v_lugar := case v_por when 'parvada' then v_parvada when 'area' then v_area end;
    if v_tarea_id is distinct from public.id_tarea(v_centro, v_codigo, v_fecha, v_lugar) then
      raise exception 'La tarea no corresponde al centro, rutina, fecha y lugar de la captura.' using errcode = '22023';
    end if;
    select t.estado, t.centro_id into v_estado_tarea, v_tarea_centro
      from public.tareas_rutina t
     where t.id = v_tarea_id;
    if not found then
      insert into public.tareas_rutina (id, centro_id, plantilla_id, plantilla_version, fecha, area_id, parvada_id, estado)
      values (
        v_tarea_id, v_centro, v_plantilla, v_version, v_fecha,
        case when v_por = 'area' then v_area end,
        case when v_por = 'parvada' then v_parvada end,
        'enviada'
      )
      on conflict (id) do nothing;
    elsif v_tarea_centro is distinct from v_centro then
      raise exception 'La tarea es de otro centro.' using errcode = '22023';
    elsif v_estado_tarea in ('pendiente', 'borrador') then
      update public.tareas_rutina set estado = 'enviada' where id = v_tarea_id;
    end if;
  end if;

  -- Primera vez: se crea.
  insert into public.capturas (
    id, tarea_id, centro_id, plantilla_id, plantilla_version, area_id, parvada_id, fecha,
    datos, campos_actualizados_en, fotos, fotos_meta, capturado_en, dispositivo
  )
  values (
    v_id, v_tarea_id, v_centro, v_plantilla, v_version, v_area, v_parvada, v_fecha,
    v_datos, v_marcas, v_fotos, v_fotos_meta, v_capturado, v_dispositivo
  )
  on conflict (id) do nothing
  returning id into v_insertado;

  if v_insertado is not null then
    return jsonb_build_object('id', v_id, 'resultado', 'creada', 'conflictos', 0);
  end if;

  -- Ya existía: reenvío o edición en otro celular. Debe ser del mismo centro,
  -- rutina, tarea, fecha y lugar (que esta persona sí puede capturar: se revisó
  -- arriba); si no, no se toca.
  select * into v_existente from public.capturas c where c.id = v_id for update;
  if not found then
    raise exception 'Esta captura ya existe y no puedes editarla.' using errcode = '42501';
  end if;
  if v_existente.centro_id is distinct from v_centro
     or v_existente.plantilla_id is distinct from v_plantilla
     or v_existente.tarea_id is distinct from v_tarea_id
     or v_existente.fecha is distinct from v_fecha
     or v_existente.area_id is distinct from v_area
     or v_existente.parvada_id is distinct from v_parvada then
    raise exception 'Ya hay una captura con este id para otro centro, rutina, tarea, fecha o lugar.' using errcode = '22023';
  end if;

  -- Campos calculados de la versión con la que se creó la captura.
  select pr.campos into v_campos_plantilla
    from public.plantillas_rutina pr
   where pr.id = v_existente.plantilla_id and pr.version = v_existente.plantilla_version;
  select coalesce(array_agg(c ->> 'id'), '{}'::text[]) into v_calculados
    from jsonb_array_elements(coalesce(v_campos_plantilla, '[]'::jsonb)) as c
   where c ->> 'tipo' = 'calculado';

  v_datos_final := v_existente.datos;
  v_marcas_final := v_existente.campos_actualizados_en;

  for v_clave in select jsonb_object_keys(v_marcas) order by 1 loop
    -- Los calculados no se fusionan: se recalculan al final.
    continue when v_clave = any (v_calculados);
    -- Un campo con marca pero sin valor se tomó como vaciado (null).
    v_valor_b := coalesce(v_datos -> v_clave, 'null'::jsonb);
    v_valor_a := coalesce(v_existente.datos -> v_clave, 'null'::jsonb);
    v_marca_b := (v_marcas ->> v_clave)::timestamptz;
    v_marca_a := (v_existente.campos_actualizados_en ->> v_clave)::timestamptz;

    if v_valor_a = v_valor_b then
      -- Mismo valor: solo se conserva la marca más reciente (una recortada no cuenta).
      if v_marca_a is null or (v_marca_b > v_marca_a and not (v_clave = any (v_recortadas))) then
        v_marcas_final := v_marcas_final || jsonb_build_object(v_clave, to_jsonb(v_marca_b));
      end if;
      continue;
    end if;

    v_gana_b := v_marca_a is null or v_marca_b > v_marca_a;
    if v_gana_b then
      v_datos_final := v_datos_final || jsonb_build_object(v_clave, v_valor_b);
      v_marcas_final := v_marcas_final || jsonb_build_object(v_clave, to_jsonb(v_marca_b));
      v_gano_algo := true;
    end if;

    -- Constancia: el campo ya tenía otro valor y llegó de otro celular.
    if v_existente.datos ? v_clave and v_existente.dispositivo is distinct from v_dispositivo then
      if public.registrar_conflicto_sincronizacion(
           v_id, v_clave, v_valor_a, v_valor_b,
           case when v_gana_b then v_valor_b else v_valor_a end,
           v_existente.dispositivo, v_dispositivo
         ) then
        v_conflictos := v_conflictos + 1;
      end if;
    end if;
  end loop;

  -- Calculados al día con lo fusionado (los vacíos no se guardan, como en el celular).
  if cardinality(v_calculados) > 0 then
    v_datos_final := (v_datos_final - v_calculados)
      || jsonb_strip_nulls(public.calcular_campos_captura(v_campos_plantilla, v_datos_final));
  end if;

  select coalesce(array_agg(t.ruta order by t.orden), '{}'::text[])
    into v_fotos_final
    from (
      select e.ruta, e.orden from unnest(v_existente.fotos) with ordinality as e (ruta, orden)
      union all
      select n.ruta, 1000000 + n.orden from unnest(v_fotos) with ordinality as n (ruta, orden)
       where not (n.ruta = any (v_existente.fotos))
    ) t;
  -- Los datos de cada foto nueva se suman; los de las que ya estaban no cambian.
  select v_existente.fotos_meta || coalesce(jsonb_agg(m.meta), '[]'::jsonb)
    into v_meta_final
    from jsonb_array_elements(v_fotos_meta) as m (meta)
   where not ((m.meta ->> 'ruta') = any (v_existente.fotos));

  if v_datos_final = v_existente.datos
     and v_marcas_final = v_existente.campos_actualizados_en
     and v_fotos_final = v_existente.fotos then
    return jsonb_build_object('id', v_id, 'resultado', 'sin_cambios', 'conflictos', v_conflictos);
  end if;

  update public.capturas
     set datos = v_datos_final,
         campos_actualizados_en = v_marcas_final,
         fotos = v_fotos_final,
         fotos_meta = v_meta_final,
         capturado_en = greatest(v_existente.capturado_en, v_capturado),
         dispositivo = case when v_gano_algo then coalesce(v_dispositivo, v_existente.dispositivo) else v_existente.dispositivo end
   where id = v_id;

  return jsonb_build_object('id', v_id, 'resultado', 'fusionada', 'conflictos', v_conflictos);
end;
$$;

comment on function public.enviar_captura(jsonb) is
  'Envío idempotente de una captura (RF-CEN-04, RF-CEN-05). Reenviar lo mismo no duplica: responde sin_cambios.';

-- -----------------------------------------------------------------------------
-- 7. Storage: bucket privado «evidencias»
--
-- Ruta: «centro_id/AAAA-MM/uuid.jpg» (TECNICO-PILOTO §5). La primera carpeta es
-- el centro.
--   - Subir (insert): quien puede capturar alguna rutina en ese centro.
--   - Leer: con el MISMO criterio que capturas_ver: la foto está en una captura
--     que la persona puede ver (public.puedo_ver_evidencia, que consulta
--     capturas con su RLS), o la subió ella (owner = auth.uid(), por ejemplo
--     mientras la captura todavía no llega). Así comercial, administración,
--     logística o formación no ven las fotos de las bitácoras.
--     SUPUESTO: los comprobantes de caja chica (R-17) van en la subcarpeta
--     «centro_id/finanzas/...» y solo los leen direccion y administracion
--     (CLAUDE.md regla 1). El bloque 3 decide si quien capturó también los ve.
--   - Nadie actualiza ni borra: la subida es idempotente (mismo nombre = misma
--     foto). La app sube SIN upsert y toma «ya existe» (409) como subida hecha.
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('evidencias', 'evidencias', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Centro de una ruta del bucket evidencias (primera carpeta), o nulo.
create or replace function public.centro_de_evidencia(nombre text)
returns uuid
language sql
stable
set search_path = ''
as $$
  select public.uuid_o_nulo((storage.foldername(nombre))[1]);
$$;

-- ¿La foto está en alguna captura que puedo ver? security invoker a propósito:
-- la consulta a capturas pasa por su RLS (capturas_ver), así la foto y la
-- captura siguen siempre la misma regla.
create or replace function public.puedo_ver_evidencia(nombre text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
      from public.capturas c
     where c.centro_id = public.centro_de_evidencia(nombre)
       and c.fotos @> array[nombre]
  );
$$;

create policy evidencias_subir on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'evidencias'
    and public.puedo_capturar_en_centro(public.centro_de_evidencia(name))
  );

create policy evidencias_ver on storage.objects
  for select to authenticated
  using (
    bucket_id = 'evidencias'
    and public.centro_de_evidencia(name) is not null
    and case
      when (storage.foldername(name))[2] = 'finanzas' then
        public.tengo_rol_en_centro(public.centro_de_evidencia(name), array['direccion', 'administracion']::public.rol_app[])
      else
        owner = auth.uid() or public.puedo_ver_evidencia(name)
    end
  );

-- -----------------------------------------------------------------------------
-- 8. Permisos de funciones
-- -----------------------------------------------------------------------------

revoke all on function public.validar_captura() from public, anon, authenticated;
revoke all on function public.validar_conflicto_sincronizacion() from public, anon, authenticated;

revoke all on function public.puedo_capturar_en_centro(uuid) from public, anon;
revoke all on function public.uuid_o_nulo(text) from public, anon;
revoke all on function public.captura_trae_montos(uuid, jsonb) from public, anon;
revoke all on function public.registrar_conflicto_sincronizacion(uuid, text, jsonb, jsonb, jsonb, text, text) from public, anon;
revoke all on function public.enviar_captura(jsonb) from public, anon;
revoke all on function public.centro_de_evidencia(text) from public, anon;
revoke all on function public.puedo_ver_evidencia(text) from public, anon;
revoke all on function public.numero_captura(jsonb) from public, anon;
revoke all on function public.calcular_campos_captura(jsonb, jsonb) from public, anon;
-- Solo la llama public.enviar_captura (security definer): nadie inventa choques.
revoke all on function public.registrar_conflicto_sincronizacion(uuid, text, jsonb, jsonb, jsonb, text, text) from authenticated;

grant execute on function public.puedo_capturar_en_centro(uuid) to authenticated;
grant execute on function public.uuid_o_nulo(text) to authenticated;
grant execute on function public.captura_trae_montos(uuid, jsonb) to authenticated;
grant execute on function public.enviar_captura(jsonb) to authenticated;
grant execute on function public.centro_de_evidencia(text) to authenticated;
grant execute on function public.puedo_ver_evidencia(text) to authenticated;
grant execute on function public.numero_captura(jsonb) to authenticated;
grant execute on function public.calcular_campos_captura(jsonb, jsonb) to authenticated;
