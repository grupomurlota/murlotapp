-- =============================================================================
-- MurlotApp · 0027_alimento_catalogo.sql
-- Catálogo de productos de la bodega (RF-CEN-10):
--   - Un producto se reconoce por su nombre o por otro nombre que le pusieron en un
--     centro, sin importar mayúsculas, acentos ni espacios. Lo capturado no se toca.
--     Un nombre es de un solo producto.
--   - Bultos y costales de 40 y 50 kg, y la etapa que come cada alimento.
--   - Qué día cuenta su bodega cada centro.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Nombres
-- -----------------------------------------------------------------------------

-- El texto sin lo que no distingue a un producto: espacios de más, mayúsculas y
-- acentos. La ñ sí es otra letra. immutable (la usa una columna generada): por eso
-- «translate» y no la extensión unaccent. Las mayúsculas acentuadas van en la lista
-- para no depender del idioma de la base.
-- La misma regla está en claveInsumo (src/lib/dominio/insumos.ts): si cambia una, cambia la otra.
create function public.clave_insumo(texto text)
returns text
language sql
immutable
set search_path = ''
as $$
  select trim(regexp_replace(
    lower(translate(normalize(texto, nfc),
      'áàäâãåéèëêíìïîóòöôõúùüûÁÀÄÂÃÅÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑ',
      'aaaaaaeeeeiiiiooooouuuuaaaaaaeeeeiiiiooooouuuuñ')),
    '[ \t\n\r\f\v\u00a0]+', ' ', 'g'));
$$;

alter table public.insumos
  add column etapa_alimento text,
  add column unidad_habitual text,
  add constraint insumos_etapa_alimento check (
    etapa_alimento is null
    or (categoria = 'alimento'
        and etapa_alimento in ('iniciador', 'crecimiento', 'desarrollo', 'prepostura', 'postura', 'reproductora', 'macho'))),
  add constraint insumos_unidad_habitual check (
    unidad_habitual in ('kg', 'bulto_20', 'bulto_25', 'bulto_40', 'bulto_50', 'litros', 'frascos', 'piezas'));

comment on column public.insumos.etapa_alimento is
  'Qué alimento de las bitácoras (R-01, R-02) sale de este producto. Solo en la categoría alimento.';
comment on column public.insumos.unidad_habitual is 'Unidad en que casi siempre se mueve: la app la propone al elegir el producto.';

update public.insumos i
   set etapa_alimento = e.etapa
  from (values ('alimento iniciador', 'iniciador'), ('alimento crecimiento', 'crecimiento'), ('alimento desarrollo', 'desarrollo'),
               ('alimento postura', 'postura'), ('alimento reproductora', 'reproductora')) as e (clave, etapa)
 where public.clave_insumo(i.nombre) = e.clave and i.categoria = 'alimento' and i.etapa_alimento is null;

create table public.insumos_nombres (
  id               uuid primary key default gen_random_uuid(),
  nombre           text not null check (length(public.clave_insumo(nombre)) > 0),
  -- Una sola fila por nombre: para ligarlo a otro producto se cambia esa fila.
  clave            text not null generated always as (public.clave_insumo(nombre)) stored unique,
  insumo_id        uuid not null references public.insumos (id) on delete restrict,
  -- Falso = desligado.
  activo           boolean not null default true,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid
);

comment on table public.insumos_nombres is
  'Otros nombres con que se captura un producto (RF-CEN-10). Ligar uno junta su historial en las existencias sin cambiar las capturas.';

create index insumos_nombres_insumo_idx on public.insumos_nombres (insumo_id);

create trigger insumos_nombres_columnas_comunes before insert or update on public.insumos_nombres
  for each row execute function public.fijar_columnas_comunes();
create trigger insumos_nombres_auditar after insert or update or delete on public.insumos_nombres
  for each row execute function public.auditar();

-- A qué producto corresponde cada clave: primero por su nombre y luego por otro
-- nombre activo. Si dos productos dan la misma clave, gana el activo y luego el más
-- antiguo. Un producto inactivo sigue reconociendo su historial.
-- Es la única definición de esta regla en la base (buscarInsumo en el celular).
create function public.claves_insumo()
returns table (clave text, insumo_id uuid)
language sql
stable
set search_path = ''
as $$
  select distinct on (k.clave) k.clave, k.insumo_id
    from (
      select public.clave_insumo(i.nombre) as clave, i.id as insumo_id, 1 as lugar, i.activo, i.creado_en
        from public.insumos i
      union all
      select n.clave, i.id, 2, i.activo, i.creado_en
        from public.insumos_nombres n
        join public.insumos i on i.id = n.insumo_id
       where n.activo
    ) k
   order by k.clave, k.lugar, k.activo desc, k.creado_en, k.insumo_id;
$$;

create function public.insumo_de_nombre(texto text)
returns uuid
language sql
stable
set search_path = ''
as $$
  select k.insumo_id from public.claves_insumo() k where k.clave = public.clave_insumo(insumo_de_nombre.texto);
$$;

-- Un nombre es de un solo producto: ni un producto nuevo o con otro nombre toma el de
-- otro, ni se liga a uno el nombre propio de otro. Si no, el historial se pasaría de un
-- producto a otro sin aviso. Van como disparadores y no como índice único porque el
-- catálogo puede traer repetidos de antes: esos se quedan como están y solo se rechaza
-- un conflicto nuevo.

-- Dos altas a la vez no se ven entre sí. Por eso cada instrucción que toca un nombre
-- aparta el catálogo hasta que termina su transacción: la segunda espera y, al revisar,
-- ya ve lo que guardó la primera (en read committed, el nivel normal de Supabase). Se aparta antes de tomar ningún renglón, para que dos
-- cambios no se queden esperando uno al otro.
create function public.apartar_nombres_insumos()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('murlotapp.nombres_insumos', 0));
  return null;
end;
$$;

-- El detalle «nombre_de_insumo» le dice a la app que el mensaje es para la persona
-- (mensajeErrorCatalogo en src/features/admin/errores.ts).
create function public.revisar_nombre_insumo()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_clave text := public.clave_insumo(new.nombre);
  v_otro record;
begin
  if tg_op = 'UPDATE' then
    if v_clave = public.clave_insumo(old.nombre) then
      return new;
    end if;
  end if;

  select trim(i.nombre) as nombre, i.activo into v_otro
    from public.insumos i
   where i.id <> new.id and public.clave_insumo(i.nombre) = v_clave
   order by i.activo desc, i.creado_en, i.id
   limit 1;
  if found then
    raise exception '%', format(case when v_otro.activo then 'Ya existe el producto «%s». Usa otro nombre.'
                                     else 'Ya existe el producto «%s», pero está inactivo. Actívalo o usa otro nombre.' end, v_otro.nombre)
      using errcode = '23505', detail = 'nombre_de_insumo';
  end if;

  -- Uno de sus propios nombres anteriores sí se vale.
  select trim(i.nombre) as nombre into v_otro
    from public.insumos_nombres n
    join public.insumos i on i.id = n.insumo_id
   where n.clave = v_clave and n.activo and n.insumo_id <> new.id;
  if found then
    raise exception '«%» ya es otro nombre de «%». Desliga ese nombre o usa uno distinto.', trim(new.nombre), v_otro.nombre
      using errcode = '23505', detail = 'nombre_de_insumo';
  end if;
  return new;
end;
$$;

create function public.revisar_nombre_ligado()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_otro text;
begin
  select trim(i.nombre) into v_otro
    from public.insumos i
   where new.activo and i.id <> new.insumo_id and public.clave_insumo(i.nombre) = public.clave_insumo(new.nombre)
   order by i.activo desc, i.creado_en, i.id
   limit 1;
  if found then
    raise exception '«%» es el nombre del producto «%»: no se puede ligar a otro.', trim(new.nombre), v_otro
      using errcode = '23505', detail = 'nombre_de_insumo';
  end if;
  return new;
end;
$$;

create trigger insumos_apartar_nombres before insert or update of nombre on public.insumos
  for each statement execute function public.apartar_nombres_insumos();
create trigger insumos_revisar_nombre before insert or update of nombre on public.insumos
  for each row execute function public.revisar_nombre_insumo();
create trigger insumos_nombres_apartar_nombres before insert or update on public.insumos_nombres
  for each statement execute function public.apartar_nombres_insumos();
create trigger insumos_nombres_revisar_nombre before insert or update on public.insumos_nombres
  for each row execute function public.revisar_nombre_ligado();

-- Al cambiar el nombre de un producto, el anterior queda como otro nombre: lo ya
-- capturado se sigue reconociendo. Si ese nombre estaba desligado de antes, ahora es de
-- este producto, que es a quien reconocía hasta hoy. Si otro producto se llama igual
-- (repetidos de antes), el nombre se queda con ese otro.
create function public.guardar_nombre_anterior_insumo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.clave_insumo(old.nombre) is distinct from public.clave_insumo(new.nombre)
     and not exists (select 1 from public.insumos i
                      where i.id <> new.id and public.clave_insumo(i.nombre) = public.clave_insumo(old.nombre)) then
    insert into public.insumos_nombres (nombre, insumo_id)
    values (old.nombre, new.id)
    on conflict (clave) do update set nombre = excluded.nombre, insumo_id = excluded.insumo_id, activo = true;
  end if;
  return null;
end;
$$;

create trigger insumos_guardar_nombre_anterior after update of nombre on public.insumos
  for each row execute function public.guardar_nombre_anterior_insumo();

-- -----------------------------------------------------------------------------
-- 2. Unidades (la misma cuenta que KG_POR_UNIDAD y enUnidadBase en el celular)
-- -----------------------------------------------------------------------------

-- Nulo si la unidad no es de peso.
create function public.kg_por_unidad(unidad text)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case unidad
    when 'kg' then 1
    when 'bulto_20' then 20 when 'bulto_25' then 25 when 'bulto_40' then 40 when 'bulto_50' then 50
    when 'costal_20' then 20 when 'costal_25' then 25 when 'costal_40' then 40 when 'costal_50' then 50
  end::numeric;
$$;

-- En qué unidad se lleva la existencia de lo capturado en «unidad», de un producto con
-- esa unidad base y categoría (nulas si no se reconoce). Nulo: unidad desconocida.
-- SUPUESTO: 1 litro = 1 kilo, solo en ingredientes (aceite); nunca en gas ni nitrógeno.
create function public.base_de_unidad(unidad text, base text, categoria text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when public.kg_por_unidad(unidad) is not null then case when categoria = 'ingrediente' and base = 'litros' then 'litros' else 'kg' end
    when unidad = 'litros' then case when categoria = 'ingrediente' and base = 'kg' then 'kg' else 'litros' end
    when unidad = 'piezas' then case when categoria = 'vacuna' then 'frascos' else 'piezas' end
    when unidad = 'frascos' then 'frascos'
  end;
$$;

-- La cantidad en esa unidad. Nulo: unidad desconocida.
create function public.a_unidad_base(cantidad numeric, unidad text, base text, categoria text)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when public.base_de_unidad(unidad, base, categoria) is not null
              then round(cantidad * coalesce(public.kg_por_unidad(unidad), 1), 3) end;
$$;

-- Igual que en 0006; los kilos de cada unidad salen de kg_por_unidad.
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
              if v_nums[1] is not null then
                v_valor := round(v_nums[1] * public.kg_por_unidad(v_unidad), 3);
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
-- 3. Día de conteo de la bodega
-- -----------------------------------------------------------------------------

-- SUPUESTO: lunes mientras el centro no diga otro. Lo cambia quien edita los centros.
alter table public.centros
  add column dia_conteo smallint not null default 1 check (dia_conteo between 0 and 6);
comment on column public.centros.dia_conteo is 'Día de la semana en que se cuenta la bodega: 0 domingo a 6 sábado.';

-- -----------------------------------------------------------------------------
-- 4. Permisos (explícitos: nada se da solo). Mismas reglas que insumos.
-- -----------------------------------------------------------------------------

alter table public.insumos_nombres enable row level security;

create policy insumos_nombres_ver on public.insumos_nombres
  for select to authenticated using (public.es_personal_interno());
create policy insumos_nombres_crear on public.insumos_nombres
  for insert to authenticated
  with check (public.tengo_rol_de_red(array['compras']::public.rol_app[]) or public.es_admin_app());
create policy insumos_nombres_editar on public.insumos_nombres
  for update to authenticated
  using (public.tengo_rol_de_red(array['compras']::public.rol_app[]) or public.es_admin_app())
  with check (public.tengo_rol_de_red(array['compras']::public.rol_app[]) or public.es_admin_app());

revoke all on table public.insumos_nombres from public, anon, authenticated;
grant select, insert, update on public.insumos_nombres to authenticated;
grant all on public.insumos_nombres to service_role;

revoke all on function
  public.clave_insumo(text), public.claves_insumo(), public.insumo_de_nombre(text), public.guardar_nombre_anterior_insumo(),
  public.apartar_nombres_insumos(), public.revisar_nombre_insumo(), public.revisar_nombre_ligado(),
  public.kg_por_unidad(text), public.base_de_unidad(text, text, text), public.a_unidad_base(numeric, text, text, text),
  public.calcular_campos_captura(jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function
  public.clave_insumo(text), public.claves_insumo(), public.insumo_de_nombre(text),
  public.kg_por_unidad(text), public.base_de_unidad(text, text, text), public.a_unidad_base(numeric, text, text, text),
  public.calcular_campos_captura(jsonb, jsonb)
  to authenticated, service_role;
