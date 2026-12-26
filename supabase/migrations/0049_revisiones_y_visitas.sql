-- =============================================================================
-- MurlotApp · 0049_revisiones_y_visitas.sql
-- Datos por revisar (RF-CEN-07) y visitas al centro (RF-CEN-19).
--   - v_datos_por_revisar: números que se repiten o que no cuadran, de los últimos 14 días. Se calcula al leer: al
--     corregir la captura, el hallazgo se quita solo.
--   - datos_revisados: «Está bien así», con su motivo. Solo se agrega.
--   - visitas_centro y visitas_centro_salidas: quién entró, de dónde viene y si se desinfectó.
--   - ajustes_visitas: cuántos días pide el MVZ desde otra granja con aves. Nace vacío: nadie lo ha definido.
-- No son alertas: no tocan v_alertas ni los avisos, no detienen ninguna captura y no dicen quién capturó.
-- Las capturas y sus permisos no cambian: la app publicada sigue igual.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Quién revisa qué
-- -----------------------------------------------------------------------------

-- El kilometraje sigue a puedo_ver_captura() (0025): el MVZ no ve R-14 y logística no ve las bitácoras.
-- SUPUESTO: campo no ve los datos por revisar, para que no se lean como un señalamiento.
create function public.puedo_revisar_datos(p_centro uuid, p_regla text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_regla = 'km' then public.tengo_rol_en_centro(p_centro, array['responsable_centro', 'logistica', 'direccion']::public.rol_app[])
    when p_regla in ('repite', 'vacia', 'incompleta') then public.tengo_rol_en_centro(p_centro, array['responsable_centro', 'mvz', 'direccion']::public.rol_app[])
    else false
  end;
$$;

-- -----------------------------------------------------------------------------
-- 2. «Está bien así»
-- -----------------------------------------------------------------------------

create table public.datos_revisados (
  -- SIN default: lo crea el celular (UUID v4) para que reenviar no duplique.
  id               uuid primary key,
  centro_id        uuid not null references public.centros (id) on delete restrict,
  regla            text not null check (regla in ('repite', 'vacia', 'incompleta', 'km')),
  -- Las de v_datos_por_revisar que se aclaran juntas: de 1 a 40, de 1 a 120 caracteres cada una.
  claves           text[] not null check (
                     cardinality(claves) between 1 and 40
                     and array_position(claves, null) is null
                     and array_to_string(claves, E'\n') ~ '^([^\n]{1,120}\n)*[^\n]{1,120}$'
                   ),
  motivo           text not null check (length(motivo) between 1 and 300 and motivo = btrim(motivo, E' \t\r\n')),
  -- Hora del celular al aclararlo, no al enviarlo.
  hecho_en         timestamptz not null check (isfinite(hecho_en)),
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid
);

comment on table public.datos_revisados is
  'Datos por revisar que alguien dio por buenos, con su motivo (RF-CEN-07). Idempotente por id. Solo se agrega.';

create index datos_revisados_centro_idx on public.datos_revisados (centro_id);

-- Orden alfabético: *_autor va antes que *_columnas_comunes, que pone en creado_por a quien tiene la sesión.
create trigger datos_revisados_autor before insert on public.datos_revisados
  for each row execute function public.revisar_autor_de_envio();
create trigger datos_revisados_columnas_comunes before insert or update on public.datos_revisados
  for each row execute function public.fijar_columnas_comunes();
create trigger datos_revisados_auditar after insert or update or delete on public.datos_revisados
  for each row execute function public.auditar();

alter table public.datos_revisados enable row level security;
create policy datos_revisados_ver on public.datos_revisados for select to authenticated
  using (public.puedo_revisar_datos(centro_id, regla));
create policy datos_revisados_crear on public.datos_revisados for insert to authenticated
  with check (public.puedo_revisar_datos(centro_id, regla));

-- -----------------------------------------------------------------------------
-- 3. Datos por revisar
--    SUPUESTO: 3 bitácoras seguidas iguales y 1500 km de un jalón (el límite que ya usa R-14).
-- -----------------------------------------------------------------------------

-- Reglas:
--   repite: 3 o más bitácoras seguidas del mismo lugar con los mismos números. Un día sin capturar no corta la racha;
--     una bitácora distinta, sí. Que se repitan las aves, el alimento, el agua o la temperatura es normal: se sirve y se
--     ajusta lo mismo cada día. Lo raro es que se repitan dos o más clases de huevo, que se cuentan pieza por pieza, o que
--     haya muertes y las aves sigan iguales. SUPUESTO: sin nada de eso no sale. Los campos son los que R-01 y R-02 ya
--     comparan con ayer; en R-03, sus enteros obligatorios.
--   vacia: 0 aves o sin alimento. Con 0 aves solo mientras la parvada sigue activa: cerrarla es justo lo que se pide.
--   incompleta: falta un campo obligatorio de la versión con que se capturó. Los que dependen de otro campo no cuentan.
--   km: el kilometraje va para atrás, salta, no tiene regreso aunque ya hubo otro viaje, o el viaje fue de 0 km.
-- La clave no cambia mientras los números sean los mismos: con ella se sabe que ya se aclaró.
create view public.v_datos_por_revisar with (security_invoker = true) as
with permiso as materialized (
  select c.id as centro_id,
         public.puedo_revisar_datos(c.id, 'repite') as bitacoras,
         public.puedo_revisar_datos(c.id, 'km') as km
    from public.centros c
),
bitacora as materialized (
  select r.id, r.centro_id, r.codigo, r.fecha, r.datos, p.campos, p.validaciones,
         case when r.codigo <> 'R-03' then r.parvada_id end as parvada_id,
         case when r.codigo = 'R-03' then coalesce(r.area_id, public.uuid_o_nulo(r.datos ->> 'area')) end as area_id,
         coalesce(r.capturado_inicial_en, r.capturado_en) as momento
    from public.v_capturas_rutina r
    join permiso on permiso.centro_id = r.centro_id and permiso.bitacoras
    join public.plantillas_rutina p on p.id = r.plantilla_id and p.version = r.plantilla_version
   where r.codigo in ('R-01', 'R-02', 'R-03')
     and r.fecha > public.hoy_mx() - 14
     and (r.datos -> 'anulado') is distinct from 'true'::jsonb
),
-- La última bitácora de cada lugar y fecha, con sus números en un solo texto.
dia as (
  select distinct on (lugar, b.fecha) b.id, b.fecha, coalesce(b.parvada_id, b.area_id) as lugar,
         b.codigo || ':' || n.numeros as numeros, n.raro
    from bitacora b
   cross join lateral (
     select string_agg(x.campo || '=' || coalesce(trim_scale(x.numero)::text, ''), ',' order by x.campo) as numeros,
            count(*) filter (where x.numero > 0 and x.campo ~ '^huevo_') >= 2
              or count(*) filter (where x.numero > 0 and x.campo ~ '^mortalidad') > 0 as raro
       from (
         select q.campo, public.numero_captura(b.datos -> q.campo) as numero
           from (
             select jsonb_array_elements_text(v -> 'campos') as campo
               from jsonb_array_elements(b.validaciones) v
              where v ->> 'tipo' = 'repite_ayer'
             union
             select f ->> 'id'
               from jsonb_array_elements(b.campos) f
              where f ->> 'tipo' = 'entero' and f -> 'obligatorio' = 'true'::jsonb
                and not b.validaciones @> '[{"tipo": "repite_ayer"}]'::jsonb
           ) q
       ) x
   ) n
   where coalesce(b.parvada_id, b.area_id) is not null
   order by lugar, b.fecha, b.momento desc, b.id desc
),
racha as (
  select distinct on (i.lugar, i.numeros) i.lugar, i.numeros, min(i.fecha) as desde, max(i.fecha) as hasta,
         count(*)::integer as cuantas, (array_agg(i.id order by i.fecha desc))[1] as captura_id
    from (
      select d.*, row_number() over (partition by d.lugar order by d.fecha)
                  - row_number() over (partition by d.lugar, d.numeros order by d.fecha) as isla
        from dia d
    ) i
   where i.raro
   group by i.lugar, i.numeros, i.isla
  having count(*) >= 3
   order by i.lugar, i.numeros, max(i.fecha) desc
),
-- Un kilometraje que no es un número, o que ningún vehículo tiene, no se compara.
viaje as (
  select r.id, r.centro_id, r.fecha, btrim(r.datos ->> 'vehiculo') as vehiculo, k.inicial, k.final,
         lag(coalesce(k.final, k.inicial)) over v as anterior, lead(r.id) over v is not null as hay_otro
    from public.v_capturas_rutina r
    join permiso on permiso.centro_id = r.centro_id and permiso.km
   cross join lateral (
     select trim_scale(round(public.numero_captura(r.datos -> 'km_inicial'), 1)) as inicial,
            case when public.numero_captura(r.datos -> 'km_final') between 0 and 10000000
                 then trim_scale(round(public.numero_captura(r.datos -> 'km_final'), 1)) end as final
   ) k
   where r.codigo = 'R-14'
     and (r.datos -> 'anulado') is distinct from 'true'::jsonb
     and btrim(r.datos ->> 'vehiculo') <> ''
     and k.inicial between 0 and 10000000
  window v as (partition by r.centro_id, lower(btrim(r.datos ->> 'vehiculo'))
               order by coalesce(r.capturado_inicial_en, r.capturado_en), r.id)
),
hallazgo as (
  select 'repite:' || r.lugar || ':' || md5(r.numeros) as clave, 'repite' as regla, 'repite' as tipo,
         b.centro_id, b.parvada_id, b.area_id, b.codigo as plantilla_codigo, null::text as vehiculo, r.captura_id,
         r.desde, r.hasta, r.cuantas, null::numeric as km_antes, null::numeric as km_despues
    from racha r
    join bitacora b on b.id = r.captura_id
  union all
  select 'vacia:' || b.id || ':' || t.tipo, 'vacia', t.tipo,
         b.centro_id, b.parvada_id, b.area_id, b.codigo, null, b.id, b.fecha, b.fecha, 1, null, null
    from bitacora b
   cross join lateral (
     select case
       when public.numero_captura(b.datos -> 'hembras_presentes')
            + case b.codigo when 'R-01' then public.numero_captura(b.datos -> 'machos_presentes') else 0 end = 0 then 'aves'
       when coalesce(public.numero_captura(b.datos -> 'alimento_cantidad'), public.numero_captura(b.datos -> 'alimento_kg'), 0) = 0 then 'alimento'
     end as tipo
   ) t
   where b.codigo in ('R-01', 'R-02') and t.tipo is not null
  union all
  select 'incompleta:' || b.id, 'incompleta', 'incompleta',
         b.centro_id, b.parvada_id, b.area_id, b.codigo, null, b.id, b.fecha, b.fecha, 1, null, null
    from bitacora b
   where exists (
     select 1
       from jsonb_array_elements(b.campos) f
      where f -> 'obligatorio' = 'true'::jsonb
        and f ->> 'tipo' not in ('foto', 'calculado', 'parvada', 'area')
        and f ->> 'id' <> 'alimento_cantidad'
        and not f ? 'visibleSi'
        and coalesce(btrim(b.datos ->> (f ->> 'id'), E' \t\r\n'), '') in ('', '[]')
   )
  union all
  select concat_ws(':', 'km', v.id, t.tipo, t.antes, coalesce(t.despues::text, '')), 'km', t.tipo,
         v.centro_id, null, null, 'R-14', v.vehiculo, v.id, v.fecha, v.fecha, 1, t.antes, t.despues
    from viaje v
   cross join lateral (values
     ('atras', v.inicial < v.anterior, v.anterior, v.inicial),
     ('salto', v.inicial - v.anterior > 1500, v.anterior, v.inicial),
     ('salto', v.final - v.inicial > 1500, v.inicial, v.final),
     ('sin_regreso', v.final is null and v.hay_otro, v.inicial, null),
     ('cero', v.final = v.inicial, v.inicial, v.final)
   ) t (tipo, sale, antes, despues)
   where t.sale and v.fecha > public.hoy_mx() - 14
)
select h.clave, h.regla, h.tipo, h.centro_id, h.parvada_id, h.area_id, h.plantilla_codigo,
       -- Cómo se llama donde pasó: la parvada, el área o el vehículo.
       coalesce(p.codigo, ar.nombre, h.vehiculo) as lugar,
       h.captura_id, h.desde, h.hasta, h.cuantas, h.km_antes, h.km_despues, a.motivo, a.revisado_por, a.revisado_en
  from hallazgo h
  left join public.parvadas p on p.id = h.parvada_id
  left join public.areas ar on ar.id = h.area_id
  left join lateral (
    select d.motivo, d.creado_por as revisado_por, d.hecho_en as revisado_en
      from public.datos_revisados d
     -- Con la regla: quien solo revisa kilometraje no aclara una bitácora.
     where d.centro_id = h.centro_id and d.regla = h.regla and h.clave = any (d.claves)
     order by d.hecho_en desc, d.id desc
     limit 1
  ) a on true
 where h.tipo <> 'aves' or p.activa is distinct from false;

comment on view public.v_datos_por_revisar is
  'Números que se repiten o que no cuadran en los últimos 14 días (RF-CEN-07). No son alertas. Sin motivo = nadie lo ha aclarado.';

-- -----------------------------------------------------------------------------
-- 4. Visitas al centro
-- -----------------------------------------------------------------------------

create table public.visitas_centro (
  id                uuid primary key,
  centro_id         uuid not null references public.centros (id) on delete restrict,
  nombre            text not null check (length(nombre) <= 80 and btrim(nombre, E' \t\r\n') <> ''),
  viene_de          text not null check (length(viene_de) <= 80 and btrim(viene_de, E' \t\r\n') <> ''),
  -- ¿Estuvo en otra granja con aves?
  otra_granja       text not null check (otra_granja in ('si', 'no', 'no_sabe')),
  ultima_granja     text check (length(ultima_granja) <= 80 and btrim(ultima_granja, E' \t\r\n') <> ''),
  ultima_granja_el  date check (isfinite(ultima_granja_el)),
  desinfeccion      boolean not null,
  -- Hora del celular al entrar, no al enviarlo.
  entro_en          timestamptz not null check (isfinite(entro_en)),
  creado_en         timestamptz not null default now(),
  creado_por        uuid default auth.uid(),
  actualizado_en    timestamptz not null default now(),
  actualizado_por   uuid,
  constraint visitas_centro_id_centro unique (id, centro_id),
  -- El nombre de la otra granja puede no saberse; el día, sí hace falta.
  constraint visitas_centro_otra_granja check (
    case when otra_granja = 'si' then ultima_granja_el is not null
         else ultima_granja is null and ultima_granja_el is null end
  )
);

comment on table public.visitas_centro is
  'Quién entró al centro (RF-CEN-19). Datos de personas: solo lo mínimo, y no van al exporte, a los informes ni a auditoria. Por eso no lleva el disparador auditar: ahí los nombres no se podrían borrar. La fila ya dice quién la registró y cuándo.';

create index visitas_centro_centro_idx on public.visitas_centro (centro_id, entro_en desc);

create table public.visitas_centro_salidas (
  id               uuid primary key,
  visita_id        uuid not null,
  centro_id        uuid not null,
  salio_en         timestamptz not null check (isfinite(salio_en)),
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  constraint visitas_centro_salidas_visita foreign key (visita_id, centro_id)
    references public.visitas_centro (id, centro_id) on delete cascade
);

comment on table public.visitas_centro_salidas is
  'La salida de cada visita. Si dos celulares la anotan, cuenta la primera. Sin auditar, igual que visitas_centro.';

create index visitas_centro_salidas_visita_idx on public.visitas_centro_salidas (visita_id, salio_en);

-- Un celular con la fecha adelantada: rechazarlo lo dejaría atorado, porque al reenviar lleva la misma.
create function public.validar_visita_centro()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.entro_en := least(new.entro_en, now());
  -- least() ignora los nulos: sin otra granja, la fecha sigue nula.
  if new.ultima_granja_el is not null and isfinite(new.entro_en) then
    new.ultima_granja_el := least(new.ultima_granja_el, (new.entro_en at time zone 'America/Mexico_City')::date);
  end if;
  return new;
end;
$$;

create function public.validar_salida_de_visita()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.salio_en := least(new.salio_en, now());
  return new;
end;
$$;

create trigger visitas_centro_autor before insert on public.visitas_centro
  for each row execute function public.revisar_autor_de_envio();
create trigger visitas_centro_columnas_comunes before insert or update on public.visitas_centro
  for each row execute function public.fijar_columnas_comunes();
create trigger visitas_centro_validar before insert on public.visitas_centro
  for each row execute function public.validar_visita_centro();

create trigger visitas_centro_salidas_autor before insert on public.visitas_centro_salidas
  for each row execute function public.revisar_autor_de_envio();
create trigger visitas_centro_salidas_columnas_comunes before insert or update on public.visitas_centro_salidas
  for each row execute function public.fijar_columnas_comunes();
create trigger visitas_centro_salidas_validar before insert on public.visitas_centro_salidas
  for each row execute function public.validar_salida_de_visita();

-- SUPUESTO: registra solo el responsable, como dice el catálogo (R-13). Los nombres los ven él, el MVZ y Dirección.
alter table public.visitas_centro enable row level security;
create policy visitas_centro_ver on public.visitas_centro for select to authenticated
  using (public.tengo_rol_en_centro(centro_id, array['responsable_centro', 'mvz', 'direccion']::public.rol_app[]));
create policy visitas_centro_crear on public.visitas_centro for insert to authenticated
  with check (public.tengo_rol_en_centro(centro_id, array['responsable_centro']::public.rol_app[]));

alter table public.visitas_centro_salidas enable row level security;
create policy visitas_centro_salidas_ver on public.visitas_centro_salidas for select to authenticated
  using (public.tengo_rol_en_centro(centro_id, array['responsable_centro', 'mvz', 'direccion']::public.rol_app[]));
create policy visitas_centro_salidas_crear on public.visitas_centro_salidas for insert to authenticated
  with check (public.tengo_rol_en_centro(centro_id, array['responsable_centro']::public.rol_app[]));

-- Dice el dato, sin juzgarlo.
create view public.v_visitas_centro with (security_invoker = true) as
select v.id, v.centro_id, v.nombre, v.viene_de, v.otra_granja, v.ultima_granja, v.ultima_granja_el, v.desinfeccion,
       v.entro_en, v.creado_por,
       (select min(s.salio_en) from public.visitas_centro_salidas s where s.visita_id = v.id) as salio_en,
       (v.entro_en at time zone 'America/Mexico_City')::date - v.ultima_granja_el as dias_desde_otra_granja
  from public.visitas_centro v;

comment on view public.v_visitas_centro is
  'Visitas al centro con su salida y los días desde otra granja con aves. Trae nombres de personas: no se exporta.';

-- -----------------------------------------------------------------------------
-- 5. Días que pide el MVZ desde otra granja con aves
-- -----------------------------------------------------------------------------

create table public.ajustes_visitas (
  -- Un solo renglón. Sin renglón, o con el dato vacío, está sin definir: la app solo dice hace cuántos días fue.
  id                boolean primary key default true check (id),
  dias_otra_granja  integer check (dias_otra_granja between 1 and 365),
  creado_en         timestamptz not null default now(),
  creado_por        uuid default auth.uid(),
  actualizado_en    timestamptz not null default now(),
  actualizado_por   uuid
);

comment on table public.ajustes_visitas is
  'Cuántos días deben pasar desde otra granja con aves (RF-CEN-19). Lo define el MVZ; mientras no haya renglón, está sin definir.';

create trigger ajustes_visitas_columnas_comunes before insert or update on public.ajustes_visitas
  for each row execute function public.fijar_columnas_comunes();
create trigger ajustes_visitas_auditar after insert or update or delete on public.ajustes_visitas
  for each row execute function public.auditar();

alter table public.ajustes_visitas enable row level security;
create policy ajustes_visitas_ver on public.ajustes_visitas for select to authenticated
  using (public.tengo_rol(array['responsable_centro', 'mvz', 'direccion', 'admin_app']::public.rol_app[]));
create policy ajustes_visitas_crear on public.ajustes_visitas for insert to authenticated
  with check (public.tengo_rol_de_red(array['mvz', 'admin_app']::public.rol_app[]));
create policy ajustes_visitas_editar on public.ajustes_visitas for update to authenticated
  using (public.tengo_rol_de_red(array['mvz', 'admin_app']::public.rol_app[]))
  with check (public.tengo_rol_de_red(array['mvz', 'admin_app']::public.rol_app[]));

-- -----------------------------------------------------------------------------
-- 6. Permisos
-- -----------------------------------------------------------------------------

revoke all on table public.datos_revisados, public.v_datos_por_revisar, public.visitas_centro, public.visitas_centro_salidas,
  public.v_visitas_centro, public.ajustes_visitas from public, anon, authenticated;
grant select, insert on public.datos_revisados, public.visitas_centro, public.visitas_centro_salidas to authenticated;
grant select, insert, update on public.ajustes_visitas to authenticated;
grant select on public.v_datos_por_revisar, public.v_visitas_centro to authenticated;
grant select on public.datos_revisados, public.v_datos_por_revisar, public.visitas_centro, public.visitas_centro_salidas,
  public.v_visitas_centro, public.ajustes_visitas to service_role;

revoke all on function public.puedo_revisar_datos(uuid, text), public.validar_visita_centro(), public.validar_salida_de_visita()
  from public, anon, authenticated;
-- La usan las políticas y v_datos_por_revisar, que corre con los permisos de quien consulta.
grant execute on function public.puedo_revisar_datos(uuid, text) to authenticated, service_role;
