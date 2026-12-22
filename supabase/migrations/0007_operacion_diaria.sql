-- =============================================================================
-- MurlotApp · 0007_operacion_diaria.sql
-- Bloque 3. Operación diaria: parvadas (aves actuales y movimientos), calendario
-- de vacunación, lotes de incubación, inventario y días de alimento, vehículos,
-- entregas y acopio (RF-CEN-08 a 13). Caja chica (RF-CEN-14) ya vive en
-- finanzas.movimientos_caja (0002); la app la envía directo ahí.
--
-- Decisión (SUPUESTO, ver docs/AVANCE.md): las rutinas del celular siguen
-- entrando SOLO por public.enviar_captura (tabla capturas: un solo canal sin
-- señal, idempotente y con fusión por campo ya probados). Lo de este bloque son
-- VISTAS sobre capturas (security_invoker: heredan la RLS de capturas), así que
-- son idempotentes por construcción: reenviar o fusionar una captura no puede
-- duplicar un movimiento ni dejar una tabla «proyectada» desfasada.
-- Las reglas duras (más aves que las presentes, kilometraje hacia atrás) se
-- revisan en un disparador de capturas: enviar_captura falla con 22023 y un
-- mensaje claro, y la captura no se guarda.
--
-- Tablas nuevas solo para catálogos: planes de vacunación, vehículos e insumos.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Catálogos
-- -----------------------------------------------------------------------------

-- Plan de vacunación. vacuna = valor de la opción de R-05 (marek, gumboro, ...).
create table public.planes_vacunacion (
  id               uuid primary key default gen_random_uuid(),
  -- Nulo = aplica a todas las líneas.
  linea_id         uuid references public.lineas_geneticas (id) on delete restrict,
  vacuna           text not null check (vacuna ~ '^[a-z_]+$'),
  nombre           text not null check (length(trim(nombre)) > 0),
  -- Semana de edad en que toca (0 = primera semana).
  semana_edad      integer not null check (semana_edad between 0 and 120),
  via              text,
  dosis            text,
  activo           boolean not null default true,
  notas            text,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid
);

comment on table public.planes_vacunacion is
  'Plan de vacunación por semana de edad (RF-CEN-09). Lo edita el MVZ. El del piloto es provisional, por definir con el MVZ.';

create unique index planes_vacunacion_unico
  on public.planes_vacunacion (coalesce(linea_id, '00000000-0000-0000-0000-000000000000'::uuid), vacuna, semana_edad);

-- Vehículos de un centro (R-14 guarda el nombre como texto: así se liga).
create table public.vehiculos (
  id               uuid primary key default gen_random_uuid(),
  centro_id        uuid not null references public.centros (id) on delete restrict,
  nombre           text not null check (length(trim(nombre)) > 0),
  placas           text,
  activo           boolean not null default true,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  constraint vehiculos_nombre_unico unique (centro_id, nombre)
);

comment on table public.vehiculos is 'Vehículos por centro (RF-CEN-12). R-14 los nombra por su nombre.';

-- Insumos (R-08 guarda el producto como texto: se liga por nombre sin mayúsculas).
create table public.insumos (
  id               uuid primary key default gen_random_uuid(),
  nombre           text not null check (length(trim(nombre)) > 0),
  categoria        text not null check (categoria in ('alimento', 'ingrediente', 'vacuna', 'empaque', 'servicio', 'otro')),
  unidad_base      text not null check (unidad_base in ('kg', 'piezas', 'litros', 'frascos', 'm3')),
  activo           boolean not null default true,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid
);

comment on table public.insumos is 'Catálogo de insumos (RF-CEN-10). La categoría alimento cuenta para los días de alimento.';

create unique index insumos_nombre_unico on public.insumos (lower(trim(nombre)));

create trigger planes_vacunacion_columnas_comunes before insert or update on public.planes_vacunacion
  for each row execute function public.fijar_columnas_comunes();
create trigger vehiculos_columnas_comunes before insert or update on public.vehiculos
  for each row execute function public.fijar_columnas_comunes();
create trigger insumos_columnas_comunes before insert or update on public.insumos
  for each row execute function public.fijar_columnas_comunes();
create trigger planes_vacunacion_auditar after insert or update or delete on public.planes_vacunacion
  for each row execute function public.auditar();
create trigger vehiculos_auditar after insert or update or delete on public.vehiculos
  for each row execute function public.auditar();
create trigger insumos_auditar after insert or update or delete on public.insumos
  for each row execute function public.auditar();

alter table public.planes_vacunacion enable row level security;
alter table public.vehiculos enable row level security;
alter table public.insumos enable row level security;

-- Plan de vacunación: lo ve el personal interno; lo editan mvz y admin_app.
create policy planes_vacunacion_ver on public.planes_vacunacion
  for select to authenticated using (public.es_personal_interno());
create policy planes_vacunacion_crear on public.planes_vacunacion
  for insert to authenticated
  with check (public.tengo_rol_de_red(array['mvz']::public.rol_app[]) or public.es_admin_app());
create policy planes_vacunacion_editar on public.planes_vacunacion
  for update to authenticated
  using (public.tengo_rol_de_red(array['mvz']::public.rol_app[]) or public.es_admin_app())
  with check (public.tengo_rol_de_red(array['mvz']::public.rol_app[]) or public.es_admin_app());

-- Vehículos: quienes ven la logística del centro (sin mvz); los editan
-- logística del centro, dirección y admin_app.
create policy vehiculos_ver on public.vehiculos
  for select to authenticated
  using (
    public.tengo_rol_en_centro(
      centro_id,
      array['direccion', 'responsable_centro', 'logistica', 'comercial', 'administracion']::public.rol_app[]
    )
    or public.es_admin_app()
  );
create policy vehiculos_crear on public.vehiculos
  for insert to authenticated
  with check (public.tengo_rol_en_centro(centro_id, array['logistica', 'direccion']::public.rol_app[]) or public.es_admin_app());
create policy vehiculos_editar on public.vehiculos
  for update to authenticated
  using (public.tengo_rol_en_centro(centro_id, array['logistica', 'direccion']::public.rol_app[]) or public.es_admin_app())
  with check (public.tengo_rol_en_centro(centro_id, array['logistica', 'direccion']::public.rol_app[]) or public.es_admin_app());

-- Insumos: los ve el personal interno; los editan compras y admin_app.
create policy insumos_ver on public.insumos
  for select to authenticated using (public.es_personal_interno());
create policy insumos_crear on public.insumos
  for insert to authenticated
  with check (public.tengo_rol_de_red(array['compras']::public.rol_app[]) or public.es_admin_app());
create policy insumos_editar on public.insumos
  for update to authenticated
  using (public.tengo_rol_de_red(array['compras']::public.rol_app[]) or public.es_admin_app())
  with check (public.tengo_rol_de_red(array['compras']::public.rol_app[]) or public.es_admin_app());

revoke all on table public.planes_vacunacion, public.vehiculos, public.insumos from public, anon, authenticated;
grant select, insert, update on public.planes_vacunacion, public.vehiculos, public.insumos to authenticated;
grant all on public.planes_vacunacion, public.vehiculos, public.insumos to service_role;

-- -----------------------------------------------------------------------------
-- 2. Quién ve las capturas de cada rutina (matriz de docs/02 §9)
--    Logística (R-14 vehículos, R-15 entregas, R-16 acopio): sin mvz; las ven
--    comercial y administración; acopio también compras. Inventario (R-08):
--    también administración. Las demás, como en 0006.
-- -----------------------------------------------------------------------------

create or replace function public.codigo_de_plantilla(plantilla uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.codigo from public.plantillas_rutina p where p.id = plantilla;
$$;

create or replace function public.puedo_ver_captura(centro uuid, plantilla uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.es_admin_app()
    or public.puedo_capturar_rutina(centro, plantilla)
    or case public.codigo_de_plantilla(plantilla)
         when 'R-14' then public.tengo_rol_en_centro(centro, array['direccion', 'responsable_centro', 'comercial', 'administracion']::public.rol_app[])
         when 'R-15' then public.tengo_rol_en_centro(centro, array['direccion', 'responsable_centro', 'comercial', 'administracion']::public.rol_app[])
         when 'R-16' then public.tengo_rol_en_centro(centro, array['direccion', 'responsable_centro', 'comercial', 'administracion', 'compras']::public.rol_app[])
         when 'R-08' then public.tengo_rol_en_centro(centro, array['direccion', 'mvz', 'compras', 'responsable_centro', 'administracion']::public.rol_app[])
         else public.tengo_rol_en_centro(centro, array['direccion', 'mvz', 'compras', 'responsable_centro']::public.rol_app[])
       end;
$$;

drop policy capturas_ver on public.capturas;
create policy capturas_ver on public.capturas
  for select to authenticated
  using (public.puedo_ver_captura(centro_id, plantilla_id));

-- -----------------------------------------------------------------------------
-- 3. Funciones de apoyo
-- -----------------------------------------------------------------------------

-- Texto 'AAAA-MM-DD' → date, o nulo (una fecha mal escrita no rompe las vistas).
create or replace function public.fecha_o_nula(texto text)
returns date
language plpgsql
immutable
set search_path = ''
as $$
begin
  if texto is null or texto !~ '^\d{4}-\d{2}-\d{2}$' then
    return null;
  end if;
  return texto::date;
exception when others then
  return null;
end;
$$;

-- Parvada de una captura: la columna (rutinas de hoy) o el campo «parvada»
-- (rutinas por evento como R-05 y R-07).
create or replace function public.parvada_de_captura(parvada uuid, datos jsonb)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select coalesce(parvada, public.uuid_o_nulo(datos ->> 'parvada'));
$$;

-- Aves actuales de una parvada sin contar una captura (la que se está
-- revisando). security definer: la regla dura debe ver toda la historia de la
-- parvada aunque quien envía no vea todas las rutinas.
-- SUPUESTO: las aves que salen en R-07 (salida a cliente o descarte) se restan
-- de las hembras; R-07 no distingue sexo y los machos solo viven en
-- reproductoras, donde casi no hay salidas.
create or replace function public.aves_de_parvada(parvada uuid, sin_captura uuid default null)
returns table (hembras integer, machos integer)
language sql
stable
security definer
set search_path = ''
as $$
  with c as (
    select c.datos, p.codigo
      from public.capturas c
      join public.plantillas_rutina p on p.id = c.plantilla_id and p.version = c.plantilla_version
     where public.parvada_de_captura(c.parvada_id, c.datos) = parvada
       and c.id is distinct from sin_captura
  ),
  t as (
    select
      coalesce(sum(case when codigo = 'R-01' then public.numero_captura(datos -> 'mortalidad_hembras')
                        when codigo = 'R-02' then public.numero_captura(datos -> 'mortalidad') end), 0) as mort_h,
      coalesce(sum(case when codigo = 'R-01' then public.numero_captura(datos -> 'mortalidad_machos') end), 0) as mort_m,
      coalesce(sum(case when codigo = 'R-07' and datos ->> 'tipo' in ('salida_cliente', 'descarte')
                        then public.numero_captura(datos -> 'aves') end), 0) as salidas
      from c
  )
  select greatest(pv.hembras_iniciales - t.mort_h - t.salidas, 0)::integer,
         greatest(pv.machos_iniciales - t.mort_m, 0)::integer
    from public.parvadas pv, t
   where pv.id = parvada;
$$;

-- Último kilometraje de un vehículo (por nombre, sin mayúsculas) registrado
-- antes de un momento, sin contar una captura.
create or replace function public.ultimo_km_vehiculo(centro uuid, vehiculo text, antes_de timestamptz, sin_captura uuid default null)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select max(greatest(coalesce(public.numero_captura(c.datos -> 'km_final'), 0),
                      coalesce(public.numero_captura(c.datos -> 'km_inicial'), 0)))
    from public.capturas c
   where c.centro_id = centro
     and public.codigo_de_plantilla(c.plantilla_id) = 'R-14'
     and lower(trim(c.datos ->> 'vehiculo')) = lower(trim(vehiculo))
     and c.capturado_en < antes_de
     and c.id is distinct from sin_captura;
$$;

-- -----------------------------------------------------------------------------
-- 4. Reglas duras de operación al guardar una captura (RF-CEN-07)
--    Corre después de capturas_validar (orden alfabético: «capturas_reglas_operacion»
--    va antes; no depende de él). Dentro de enviar_captura: si falla, no se guarda nada.
-- -----------------------------------------------------------------------------

create or replace function public.validar_reglas_operacion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_codigo text := public.codigo_de_plantilla(new.plantilla_id);
  v_parvada uuid;
  v_hembras integer;
  v_machos integer;
  v_aves numeric;
  v_km_ini numeric;
  v_km_fin numeric;
  v_km_ant numeric;
begin
  if v_codigo in ('R-05', 'R-07') then
    v_parvada := public.parvada_de_captura(new.parvada_id, new.datos);
    v_aves := public.numero_captura(new.datos -> case when v_codigo = 'R-05' then 'aves_vacunadas' else 'aves' end);
    if v_parvada is not null and v_aves is not null then
      if not exists (select 1 from public.parvadas p where p.id = v_parvada and p.centro_id = new.centro_id) then
        raise exception 'La parvada no es de este centro.' using errcode = '22023';
      end if;
      select a.hembras, a.machos into v_hembras, v_machos from public.aves_de_parvada(v_parvada, new.id) a;
      if v_aves > coalesce(v_hembras, 0) + coalesce(v_machos, 0) then
        raise exception '%', case when v_codigo = 'R-05'
            then format('Las aves vacunadas (%s) no pueden ser más que las presentes en la parvada (%s).', v_aves, v_hembras + v_machos)
            else format('Las aves que mueves (%s) no pueden ser más que las presentes en la parvada (%s).', v_aves, v_hembras + v_machos)
          end
          using errcode = '22023';
      end if;
    end if;
  elsif v_codigo = 'R-14' then
    v_km_ini := public.numero_captura(new.datos -> 'km_inicial');
    v_km_fin := public.numero_captura(new.datos -> 'km_final');
    if v_km_ini is not null and v_km_fin is not null and v_km_fin < v_km_ini then
      raise exception 'El kilometraje final no puede ser menor que el inicial.' using errcode = '22023';
    end if;
    if v_km_ini is not null and new.datos ->> 'vehiculo' is not null then
      v_km_ant := public.ultimo_km_vehiculo(new.centro_id, new.datos ->> 'vehiculo', new.capturado_en, new.id);
      if v_km_ant is not null and v_km_ini < v_km_ant then
        raise exception 'El kilometraje (%) no puede ser menor que el último registrado de este vehículo (%).', v_km_ini, v_km_ant
          using errcode = '22023';
      end if;
    end if;
  end if;
  return new;
end;
$$;

create trigger capturas_reglas_operacion before insert or update on public.capturas
  for each row execute function public.validar_reglas_operacion();

-- Un traslado o sexado (R-07) mueve la parvada al corral destino: su área
-- actual es la del traslado más reciente. Se recalcula entero (no «aplica» el
-- cambio), así reenviar o fusionar la captura da siempre el mismo resultado.
create or replace function public.actualizar_area_parvada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parvada uuid := public.parvada_de_captura(new.parvada_id, new.datos);
  v_area uuid;
begin
  if public.codigo_de_plantilla(new.plantilla_id) <> 'R-07' or v_parvada is null then
    return null;
  end if;
  select public.uuid_o_nulo(c.datos ->> 'a_corral') into v_area
    from public.capturas c
   where public.codigo_de_plantilla(c.plantilla_id) = 'R-07'
     and public.parvada_de_captura(c.parvada_id, c.datos) = v_parvada
     and c.datos ->> 'tipo' in ('traslado', 'sexado')
     and public.uuid_o_nulo(c.datos ->> 'a_corral') is not null
   order by c.capturado_en desc, c.id desc
   limit 1;
  if v_area is not null
     and exists (select 1 from public.areas a where a.id = v_area and a.centro_id = new.centro_id) then
    update public.parvadas set area_id = v_area where id = v_parvada and area_id is distinct from v_area;
  end if;
  return null;
end;
$$;

create trigger capturas_area_parvada after insert or update on public.capturas
  for each row execute function public.actualizar_area_parvada();

revoke all on function public.validar_reglas_operacion(), public.actualizar_area_parvada() from public, anon, authenticated;
-- Tampoco estas dos: ven toda la historia sin revisar permisos (security definer) y solo las usa
-- validar_reglas_operacion. Si authenticated pudiera llamarlas, vería datos de otros centros.
revoke all on function public.aves_de_parvada(uuid, uuid), public.ultimo_km_vehiculo(uuid, text, timestamptz, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Vistas (security_invoker: cada quien ve solo lo que la RLS de capturas,
--    parvadas, etc. le deja ver)
-- -----------------------------------------------------------------------------

-- Capturas con el código de su rutina (base de las demás vistas).
create view public.v_capturas_rutina with (security_invoker = true) as
select c.id, c.centro_id, p.codigo, c.fecha, c.datos, c.fotos, c.capturado_en, c.creado_por,
       public.parvada_de_captura(c.parvada_id, c.datos) as parvada_id, c.area_id
  from public.capturas c
  join public.plantillas_rutina p on p.id = c.plantilla_id and p.version = c.plantilla_version;

-- Aves actuales por parvada (RF-CEN-08): iniciales − mortalidad (R-01, R-02) − salidas (R-07).
create view public.v_aves_parvada with (security_invoker = true) as
with t as (
  select parvada_id,
         sum(case when codigo = 'R-01' then public.numero_captura(datos -> 'mortalidad_hembras')
                  when codigo = 'R-02' then public.numero_captura(datos -> 'mortalidad') end) as mort_h,
         sum(case when codigo = 'R-01' then public.numero_captura(datos -> 'mortalidad_machos') end) as mort_m,
         sum(case when codigo = 'R-07' and datos ->> 'tipo' in ('salida_cliente', 'descarte')
                  then public.numero_captura(datos -> 'aves') end) as salidas,
         max(fecha) filter (where codigo in ('R-01', 'R-02')) as ultima_bitacora
    from public.v_capturas_rutina
   where parvada_id is not null
   group by parvada_id
)
select pv.id as parvada_id, pv.centro_id,
       greatest(pv.hembras_iniciales - coalesce(t.mort_h, 0) - coalesce(t.salidas, 0), 0)::integer as hembras_actuales,
       greatest(pv.machos_iniciales - coalesce(t.mort_m, 0), 0)::integer as machos_actuales,
       coalesce(t.mort_h, 0)::integer as mortalidad_hembras_acumulada,
       coalesce(t.mort_m, 0)::integer as mortalidad_machos_acumulada,
       coalesce(t.salidas, 0)::integer as salidas_acumuladas,
       t.ultima_bitacora
  from public.parvadas pv
  left join t on t.parvada_id = pv.id;

-- Movimientos de parvada (R-07).
create view public.v_movimientos_parvada with (security_invoker = true) as
select id, centro_id, parvada_id, fecha, capturado_en,
       datos ->> 'tipo' as tipo,
       public.uuid_o_nulo(datos ->> 'de_corral') as de_area_id,
       public.uuid_o_nulo(datos ->> 'a_corral') as a_area_id,
       public.numero_captura(datos -> 'aves')::integer as aves,
       datos ->> 'cliente_granja' as cliente_granja,
       creado_por
  from public.v_capturas_rutina
 where codigo = 'R-07';

-- Vacunas aplicadas (R-05).
create view public.v_vacunaciones with (security_invoker = true) as
select id, centro_id, parvada_id, fecha, capturado_en,
       datos ->> 'vacuna' as vacuna,
       datos ->> 'via' as via,
       public.numero_captura(datos -> 'frascos')::integer as frascos,
       datos ->> 'lote_biologico' as lote_biologico,
       public.numero_captura(datos -> 'aves_vacunadas')::integer as aves_vacunadas,
       creado_por
  from public.v_capturas_rutina
 where codigo = 'R-05';

-- Calendario de vacunas por parvada activa (RF-CEN-09).
-- estado: aplicada | vencida (ya pasó, en los últimos 28 días) | hoy | proxima
-- (próximos 7 días) | futura | sin_registro (pasó hace más de 28 días sin
-- registro: SUPUESTO, parvadas que llegaron a la app ya vacunadas; no alerta).
create view public.v_calendario_vacunas with (security_invoker = true) as
with prog as (
  select pv.id as parvada_id, pv.centro_id, pv.codigo as parvada_codigo, pl.id as plan_id,
         pl.vacuna, pl.nombre, pl.via, pl.semana_edad,
         (pv.fecha_nacimiento + pl.semana_edad * 7) as fecha_programada
    from public.parvadas pv
    join public.planes_vacunacion pl
      on pl.activo and (pl.linea_id is null or pl.linea_id = pv.linea_id)
   where pv.activa and pv.archivado_en is null
),
apl as (
  -- Una aplicación cubre la dosis del plan más cercana en fecha de esa vacuna.
  select distinct on (p.parvada_id, p.plan_id)
         p.parvada_id, p.plan_id, v.id as vacunacion_id, v.fecha as fecha_aplicada
    from prog p
    join public.v_vacunaciones v on v.parvada_id = p.parvada_id and v.vacuna = p.vacuna
   where abs(v.fecha - p.fecha_programada) <= 21
   order by p.parvada_id, p.plan_id, abs(v.fecha - p.fecha_programada)
)
select p.parvada_id, p.centro_id, p.parvada_codigo, p.plan_id, p.vacuna, p.nombre, p.via, p.semana_edad,
       p.fecha_programada, a.vacunacion_id, a.fecha_aplicada,
       case
         when a.vacunacion_id is not null then 'aplicada'
         when p.fecha_programada < public.hoy_mx() - 28 then 'sin_registro'
         when p.fecha_programada < public.hoy_mx() then 'vencida'
         when p.fecha_programada = public.hoy_mx() then 'hoy'
         when p.fecha_programada <= public.hoy_mx() + 7 then 'proxima'
         else 'futura'
       end as estado
  from prog p
  left join apl a on a.parvada_id = p.parvada_id and a.plan_id = p.plan_id;

-- Lotes de incubación (RF-CEN-11). Un lote es UNA captura de R-04 que se
-- completa en tres momentos (carga, nacedora, eclosión) con el mismo id: la
-- fusión por campo de enviar_captura la va llenando.
create view public.v_lotes_incubacion with (security_invoker = true) as
select id, centro_id, fecha, capturado_en, creado_por, datos,
       public.uuid_o_nulo(datos ->> 'incubadora') as incubadora_area_id,
       public.fecha_o_nula(datos ->> 'fecha_ingreso') as fecha_ingreso,
       datos ->> 'linea' as linea,
       public.numero_captura(datos -> 'huevos_ingresados')::integer as huevos_ingresados,
       public.numero_captura(datos -> 'descartados')::integer as descartados,
       public.uuid_o_nulo(datos ->> 'nacedora') as nacedora_area_id,
       public.fecha_o_nula(datos ->> 'fecha_nacedora') as fecha_nacedora,
       public.fecha_o_nula(datos ->> 'fecha_eclosion') as fecha_eclosion,
       public.numero_captura(datos -> 'nacidos_vivos')::integer as nacidos_vivos,
       public.numero_captura(datos -> 'nacidos_muertos')::integer as nacidos_muertos,
       public.numero_captura(datos -> 'no_nacidos')::integer as no_nacidos,
       public.numero_captura(datos -> 'hembras')::integer as hembras,
       public.numero_captura(datos -> 'machos')::integer as machos,
       public.numero_captura(datos -> 'porcentaje_nacimiento') as porcentaje_nacimiento,
       case
         when datos ? 'nacidos_vivos' then 'eclosionado'
         when datos ? 'nacedora' or datos ? 'fecha_nacedora' then 'en_nacedora'
         else 'cargado'
       end as estado
  from public.v_capturas_rutina
 where codigo = 'R-04';

-- Movimientos de inventario (R-08). cantidad_base: kilos si se puede convertir;
-- si no, la cantidad en su unidad (piezas).
create view public.v_movimientos_inventario with (security_invoker = true) as
select r.id, r.centro_id, r.fecha, r.capturado_en, r.creado_por,
       trim(r.datos ->> 'producto') as producto,
       lower(trim(r.datos ->> 'producto')) as producto_clave,
       r.datos ->> 'tipo_movimiento' as tipo,
       public.numero_captura(r.datos -> 'cantidad') as cantidad,
       r.datos ->> 'unidad' as unidad,
       coalesce(public.numero_captura(r.datos -> 'cantidad_kg'), public.numero_captura(r.datos -> 'cantidad')) as cantidad_base,
       case when r.datos ->> 'unidad' = 'piezas' then 'piezas' else 'kg' end as unidad_base,
       r.datos ->> 'origen_destino' as origen_destino,
       i.categoria
  from public.v_capturas_rutina r
  left join public.insumos i on lower(trim(i.nombre)) = lower(trim(r.datos ->> 'producto'))
 where r.codigo = 'R-08';

-- Existencias por centro y producto: el último conteo (por hora de captura)
-- más entradas menos salidas y consumos posteriores.
create view public.v_existencias with (security_invoker = true) as
with ult as (
  select distinct on (centro_id, producto_clave)
         centro_id, producto_clave, cantidad_base, capturado_en, fecha
    from public.v_movimientos_inventario
   where tipo = 'conteo'
   order by centro_id, producto_clave, capturado_en desc
),
mov as (
  select m.centro_id, m.producto_clave,
         max(m.producto) as producto,
         max(m.unidad_base) as unidad_base,
         max(m.categoria) as categoria,
         max(m.fecha) as ultimo_movimiento_fecha,
         coalesce(sum(case when u.capturado_en is not null and m.capturado_en <= u.capturado_en then 0
                           when m.tipo = 'entrada' then m.cantidad_base
                           when m.tipo in ('salida', 'consumo') then -m.cantidad_base
                           else 0 end), 0) as cambio
    from public.v_movimientos_inventario m
    left join ult u on u.centro_id = m.centro_id and u.producto_clave = m.producto_clave
   group by m.centro_id, m.producto_clave
)
select m.centro_id, m.producto_clave, m.producto, m.unidad_base, m.categoria,
       coalesce(u.cantidad_base, 0) + m.cambio as existencia,
       u.fecha as ultimo_conteo_fecha,
       m.ultimo_movimiento_fecha
  from mov m
  left join ult u on u.centro_id = m.centro_id and u.producto_clave = m.producto_clave;

-- Días de alimento por centro (RF-CEN-10).
-- SUPUESTO: el alimento que comen las aves se descuenta con las bitácoras
-- (alimento_kg de R-01 y R-02) desde el último conteo de alimento; en R-08,
-- «consumo» es para otros insumos. El consumo diario es el promedio de los
-- días con bitácora de los últimos 7 días. Todo el alimento del centro junto
-- (sin separar por etapa).
create view public.v_dias_alimento with (security_invoker = true) as
with alim as (
  select centro_id, sum(existencia) as existencia_kg, max(ultimo_conteo_fecha) as ultimo_conteo
    from public.v_existencias
   where categoria = 'alimento' and unidad_base = 'kg'
   group by centro_id
),
bit as (
  select centro_id, fecha, sum(public.numero_captura(datos -> 'alimento_kg')) as kg
    from public.v_capturas_rutina
   where codigo in ('R-01', 'R-02')
   group by centro_id, fecha
)
select a.centro_id,
       round(greatest(a.existencia_kg - coalesce((select sum(b.kg) from bit b
                                                  where b.centro_id = a.centro_id
                                                    and b.fecha > coalesce(a.ultimo_conteo, '-infinity'::date)), 0), 0), 1) as existencia_kg,
       round((select avg(b.kg) from bit b where b.centro_id = a.centro_id and b.fecha > public.hoy_mx() - 7 and b.kg > 0), 1) as consumo_diario_kg,
       a.ultimo_conteo
  from alim a;

-- Salidas de vehículo (R-14) y último kilometraje.
create view public.v_salidas_vehiculo with (security_invoker = true) as
select id, centro_id, fecha, capturado_en, creado_por,
       trim(datos ->> 'vehiculo') as vehiculo,
       datos ->> 'chofer' as chofer,
       public.numero_captura(datos -> 'km_inicial') as km_inicial,
       public.numero_captura(datos -> 'km_final') as km_final,
       public.numero_captura(datos -> 'km_recorridos') as km_recorridos,
       public.numero_captura(datos -> 'combustible')::integer as combustible_cuartos,
       datos ->> 'destino' as destino,
       datos ->> 'carga' as carga
  from public.v_capturas_rutina
 where codigo = 'R-14';

create view public.v_ultimo_km with (security_invoker = true) as
select distinct on (centro_id, lower(vehiculo))
       centro_id, vehiculo, greatest(coalesce(km_final, 0), coalesce(km_inicial, 0)) as km, fecha
  from public.v_salidas_vehiculo
 where vehiculo is not null
 order by centro_id, lower(vehiculo), capturado_en desc;

-- Entregas (R-15).
create view public.v_entregas with (security_invoker = true) as
select id, centro_id, fecha, capturado_en, creado_por,
       datos ->> 'destino_tipo' as destino_tipo,
       datos ->> 'destino' as destino,
       datos ->> 'solicitud' as solicitud,
       datos ->> 'productos' as productos,
       datos ->> 'recibio' as recibio,
       datos ->> 'incidencias' as incidencias
  from public.v_capturas_rutina
 where codigo = 'R-15';

-- Recepciones de acopio (R-16).
create view public.v_recepciones_acopio with (security_invoker = true) as
select id, centro_id, coalesce(public.fecha_o_nula(datos ->> 'fecha'), fecha) as fecha, capturado_en, creado_por,
       trim(datos ->> 'productor') as productor,
       public.numero_captura(datos -> 'total_piezas')::integer as total_piezas,
       public.numero_captura(datos -> 'merma')::integer as merma,
       public.numero_captura(datos -> 'porcentaje_merma') as porcentaje_merma,
       public.numero_captura(datos -> 'porcentaje_primera') as porcentaje_primera
  from public.v_capturas_rutina
 where codigo = 'R-16';

revoke all on table
  public.v_capturas_rutina, public.v_aves_parvada, public.v_movimientos_parvada, public.v_vacunaciones,
  public.v_calendario_vacunas, public.v_lotes_incubacion, public.v_movimientos_inventario, public.v_existencias,
  public.v_dias_alimento, public.v_salidas_vehiculo, public.v_ultimo_km, public.v_entregas, public.v_recepciones_acopio
  from public, anon, authenticated;
grant select on table
  public.v_capturas_rutina, public.v_aves_parvada, public.v_movimientos_parvada, public.v_vacunaciones,
  public.v_calendario_vacunas, public.v_lotes_incubacion, public.v_movimientos_inventario, public.v_existencias,
  public.v_dias_alimento, public.v_salidas_vehiculo, public.v_ultimo_km, public.v_entregas, public.v_recepciones_acopio
  to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Catálogos iniciales (INVENTADOS y provisionales)
-- -----------------------------------------------------------------------------

-- SUPUESTO: plan de vacunación provisional, por definir con el MVZ. Semanas
-- plausibles, no un plan real.
insert into public.planes_vacunacion (vacuna, nombre, semana_edad, via, notas)
values
  ('marek',            'Marek',                         0,  'subcutanea',   'Provisional, por definir con el MVZ'),
  ('gumboro',          'Gumboro',                       2,  'agua',         'Provisional, por definir con el MVZ'),
  ('bronquitis',       'Bronquitis',                    3,  'ocular',       'Provisional, por definir con el MVZ'),
  ('nc_bronquitis',    'Newcastle + Bronquitis',        4,  'ocular',       'Provisional, por definir con el MVZ'),
  ('viruela',          'Viruela',                       8,  'puncion_ala',  'Provisional, por definir con el MVZ'),
  ('triple',           'Triple',                        10, 'intramuscular','Provisional, por definir con el MVZ'),
  ('encefalomielitis', 'Encefalomielitis',              12, 'agua',         'Provisional, por definir con el MVZ'),
  ('nc_bronquitis',    'Newcastle + Bronquitis (refuerzo)', 16, 'aspersion', 'Provisional, por definir con el MVZ')
on conflict do nothing;

insert into public.insumos (nombre, categoria, unidad_base)
values
  ('Alimento iniciador', 'alimento', 'kg'),
  ('Alimento crecimiento', 'alimento', 'kg'),
  ('Alimento desarrollo', 'alimento', 'kg'),
  ('Alimento postura', 'alimento', 'kg'),
  ('Alimento reproductora', 'alimento', 'kg'),
  ('Maíz', 'ingrediente', 'kg'),
  ('Pasta de soya', 'ingrediente', 'kg'),
  ('Salvado', 'ingrediente', 'kg'),
  ('Aceite', 'ingrediente', 'litros'),
  ('Calcio fino', 'ingrediente', 'kg'),
  ('Calcio grueso', 'ingrediente', 'kg'),
  ('Hi-Shell', 'ingrediente', 'kg'),
  ('Caremix', 'ingrediente', 'kg'),
  ('Nitrógeno', 'otro', 'litros'),
  ('Gas', 'servicio', 'litros'),
  ('Paja', 'otro', 'kg'),
  ('Etiquetas', 'empaque', 'piezas'),
  ('Cajas', 'empaque', 'piezas')
on conflict do nothing;
