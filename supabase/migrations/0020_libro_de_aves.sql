-- =============================================================================
-- MurlotApp · 0020_libro_de_aves.sql
-- Las aves de hoy de cada parvada salen de un libro calculado sobre sus capturas
-- (RF-CEN-08): bitácoras, salidas, entradas, separaciones, juntas, conteos y
-- cierres, por sexo. No hay tabla de saldos que se pueda desfasar: una captura
-- que llega tarde, se fusiona o se anula queda bien sin reparar nada.
--
-- Reglas:
--   - Orden: fecha efectiva, «orden», id. La bitácora (R-01, R-02) va al inicio
--     de su día, antes que los movimientos de ese día: quien cuenta, cuenta las
--     vivas, ya sin las muertas.
--   - Un conteo, un sexado con cantidades o un cierre FIJA las aves; lo demás
--     suma o resta a partir de ahí.
--   - El saldo se lleva por sexo y sin tope. Se muestra desde 0, y «sin_cuadrar»
--     es cuánto faltó.
--   - datos.anulado = true: la captura no cuenta.
--   - Una mortalidad imposible (negativa o de más de un millón) cuenta como 0.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Columnas e índices
-- -----------------------------------------------------------------------------

alter table public.parvadas
  add column fecha_alta date,
  add column cerrada_en date,
  add column motivo_cierre text,
  add column origen_parvada_id uuid,
  add constraint parvadas_origen_mismo_centro foreign key (origen_parvada_id, centro_id)
    references public.parvadas (id, centro_id) on delete restrict,
  -- SUPUESTO: mismo tope que en los movimientos. Un número imposible desbordaría la suma y dejaría sin
  -- leer las aves de todo el centro. NOT VALID: no revisa las parvadas que ya existen.
  add constraint parvadas_iniciales_tope check (hembras_iniciales <= 1000000 and machos_iniciales <= 1000000) not valid;
-- Después de agregarla: las parvadas que ya existen quedan sin fecha de alta.
alter table public.parvadas alter column fecha_alta set default public.hoy_mx();

comment on column public.parvadas.fecha_alta is 'Día desde el que la parvada está en la app. Nula en las anteriores a esta columna.';
comment on column public.parvadas.cerrada_en is 'Día en que salió la última ave y se cerró.';
comment on column public.parvadas.origen_parvada_id is 'Parvada de la que se separó (siempre del mismo centro).';

create index parvadas_origen_idx on public.parvadas (origen_parvada_id) where origen_parvada_id is not null;

-- Hora de la primera captura. capturado_en avanza cuando la captura se corrige, y
-- corregir no debe cambiar el lugar del movimiento en el libro. Las capturas
-- anteriores quedan nulas (se usa capturado_en) hasta que alguien las corrija.
alter table public.capturas add column capturado_inicial_en timestamptz;
comment on column public.capturas.capturado_inicial_en is
  'Hora del celular al capturar por primera vez; no cambia al corregir. Nula en las anteriores a esta columna: vale capturado_en.';

create function public.fijar_capturado_inicial()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.capturado_inicial_en := new.capturado_en;
  else
    new.capturado_inicial_en := coalesce(old.capturado_inicial_en, old.capturado_en);
  end if;
  return new;
end;
$$;

create trigger capturas_inicial before insert or update on public.capturas
  for each row execute function public.fijar_capturado_inicial();

create index capturas_parvada_idx on public.capturas (public.parvada_de_captura(parvada_id, datos));
create index capturas_parvada_destino_idx on public.capturas (public.uuid_o_nulo(datos ->> 'parvada_destino'));

-- -----------------------------------------------------------------------------
-- 2. El libro
-- -----------------------------------------------------------------------------

-- Día en que ocurrió un movimiento: el que anotó la persona, si es válido y no
-- posterior a la captura; si no, el de la captura.
create function public.fecha_efectiva(fecha date, datos jsonb)
returns date
language sql
immutable
set search_path = ''
as $$
  select case when public.fecha_o_nula(datos ->> 'fecha_movimiento') <= fecha
              then public.fecha_o_nula(datos ->> 'fecha_movimiento')
              else fecha end;
$$;

-- Un renglón por captura que cambia o fija las aves de la parvada. En los que
-- fijan, hembras y machos son lo contado; en los demás, lo que suman (+) o
-- restan (−). diferencia: lo contado menos lo que el libro daba justo antes.
-- security definer sin GRANT: ve toda la historia sin revisar permisos.
create function public.libro_aves(parvada uuid, sin_captura uuid default null)
returns table (
  captura_id uuid, codigo text, tipo text, fecha date, orden timestamptz,
  hembras integer, machos integer, fija boolean,
  saldo_hembras integer, saldo_machos integer, diferencia integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with pv as (
    select p.id, p.centro_id, p.hembras_iniciales, p.machos_iniciales
      from public.parvadas p
     where p.id = libro_aves.parvada
  ),
  papel as (
    select c.id, false as recibe
      from public.capturas c
     where public.parvada_de_captura(c.parvada_id, c.datos) = libro_aves.parvada
    union all
    select c.id, true
      from public.capturas c
     where public.uuid_o_nulo(c.datos ->> 'parvada_destino') = libro_aves.parvada
       and c.datos ->> 'tipo' = 'juntar'
  ),
  leida as (
    select c.id, pl.codigo, papel.recibe,
           case when pl.codigo = 'R-07' then c.datos ->> 'tipo' end as tipo,
           case when pl.codigo = 'R-07' then public.fecha_efectiva(c.fecha, c.datos) else c.fecha end as fecha,
           -- Con el reloj del celular mal, un movimiento puede traer una hora anterior a su propio día:
           -- aun así va después de la bitácora de ese día.
           case when pl.codigo = 'R-07'
                then greatest(coalesce(c.capturado_inicial_en, c.capturado_en),
                              c.fecha::timestamp at time zone 'America/Mexico_City' + interval '1 millisecond')
                else c.fecha::timestamp at time zone 'America/Mexico_City' end as orden,
           case pl.codigo when 'R-01' then public.numero_captura(c.datos -> 'mortalidad_hembras')
                          when 'R-02' then public.numero_captura(c.datos -> 'mortalidad')
                          else public.numero_captura(c.datos -> 'hembras') end as h,
           case pl.codigo when 'R-01' then public.numero_captura(c.datos -> 'mortalidad_machos')
                          when 'R-07' then public.numero_captura(c.datos -> 'machos') end as m,
           case when pl.codigo = 'R-07' then public.numero_captura(c.datos -> 'aves') end as sin_sexo
      from papel
      join public.capturas c on c.id = papel.id
      join pv on pv.centro_id = c.centro_id
      join public.plantillas_rutina pl on pl.id = c.plantilla_id and pl.version = c.plantilla_version
     where pl.codigo in ('R-01', 'R-02', 'R-07')
       and (pl.codigo = 'R-07' or not papel.recibe)
       and c.id is distinct from libro_aves.sin_captura
       and (c.datos -> 'anulado') is distinct from 'true'::jsonb
  ),
  evento as (
    -- SUPUESTO: las aves anotadas sin sexo se cuentan como hembras; los machos
    -- solo viven en reproductoras.
    select l.id, l.codigo, l.tipo, l.fecha, l.orden,
           coalesce(l.tipo in ('conteo', 'sexado', 'cierre'), false) as fija,
           case when l.codigo in ('R-01', 'R-02') then case when l.h between 0 and 1000000 then -l.h else 0 end
                when l.tipo = 'cierre' then 0
                when l.tipo in ('conteo', 'sexado') then l.h
                when l.recibe or l.tipo = 'entrada' then coalesce(l.h, case when l.m is null then l.sin_sexo end, 0)
                else -coalesce(l.h, case when l.m is null then l.sin_sexo end, 0) end::integer as h,
           case when l.codigo in ('R-01', 'R-02') then case when l.m between 0 and 1000000 then -l.m else 0 end
                when l.tipo = 'cierre' then 0
                when l.tipo in ('conteo', 'sexado') then l.m
                when l.recibe or l.tipo = 'entrada' then coalesce(l.m, 0)
                else -coalesce(l.m, 0) end::integer as m
      from leida l
     where l.codigo in ('R-01', 'R-02')
        or l.tipo in ('salida_cliente', 'salida_centro', 'descarte', 'separar', 'juntar', 'entrada', 'cierre')
        -- Un hueco no borra: solo fija si trae los dos números.
        or (l.tipo in ('conteo', 'sexado') and l.h is not null and l.m is not null)
  ),
  tramo as (
    -- Cada evento que fija empieza un tramo; el 0 parte de las aves iniciales.
    select e.*, count(*) filter (where e.fija) over (order by e.fecha, e.orden, e.id) as n
      from evento e
  ),
  cuenta as (
    select t.*,
           (case when t.n = 0 then pv.hembras_iniciales else 0 end
             + sum(t.h) over (partition by t.n order by t.fecha, t.orden, t.id))::integer as sh,
           (case when t.n = 0 then pv.machos_iniciales else 0 end
             + sum(t.m) over (partition by t.n order by t.fecha, t.orden, t.id))::integer as sm,
           pv.hembras_iniciales, pv.machos_iniciales
      from tramo t cross join pv
  )
  select k.id, k.codigo, k.tipo, k.fecha, k.orden, k.h, k.m, k.fija, k.sh, k.sm,
         case when k.fija then
           k.h + k.m
             - greatest(lag(k.sh, 1, k.hembras_iniciales) over w, 0)
             - greatest(lag(k.sm, 1, k.machos_iniciales) over w, 0)
         end
    from cuenta k
  window w as (order by k.fecha, k.orden, k.id)
   order by k.fecha, k.orden, k.id;
$$;

comment on function public.libro_aves(uuid, uuid) is
  'Movimientos de aves de una parvada en orden, con su saldo por sexo sin tope. Interna: ve toda la historia sin revisar permisos.';

-- Aves de hoy sin contar una captura (la que se está revisando). Interna.
create or replace function public.aves_de_parvada(parvada uuid, sin_captura uuid default null)
returns table (hembras integer, machos integer)
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(coalesce(u.saldo_hembras, pv.hembras_iniciales), 0),
         greatest(coalesce(u.saldo_machos, pv.machos_iniciales), 0)
    from public.parvadas pv
    left join lateral (
      select l.saldo_hembras, l.saldo_machos
        from public.libro_aves(pv.id, aves_de_parvada.sin_captura) l
       order by l.fecha desc, l.orden desc, l.captura_id desc
       limit 1
    ) u on true
   where pv.id = aves_de_parvada.parvada;
$$;

-- -----------------------------------------------------------------------------
-- 3. Resumen por parvada
-- -----------------------------------------------------------------------------

-- La misma regla que la política parvadas_ver: si cambia una, cambia la otra.
create function public.puedo_ver_parvada(centro uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.tengo_rol_en_centro(
           centro,
           array['direccion', 'mvz', 'responsable_centro', 'campo', 'compras', 'comercial']::public.rol_app[]
         )
         or public.es_admin_app();
$$;

-- security definer: las aves de hoy deben ser las mismas para todos, aunque campo
-- no vea los movimientos ni comercial las bitácoras. Por eso revisa el permiso
-- aquí. Comercial recibe solo las aves de hoy; lo demás, nulo.
create function public.resumen_aves(parvada uuid)
returns table (
  parvada_id uuid, centro_id uuid, hembras_actuales integer, machos_actuales integer,
  mortalidad_hembras_acumulada integer, mortalidad_machos_acumulada integer,
  salidas_acumuladas integer, ultima_bitacora date,
  entradas_acumuladas integer, traspasos_acumulados integer, aves_alojadas integer,
  porcentaje_mortalidad_acumulada numeric,
  ultimo_conteo_fecha date, ultimo_conteo_orden timestamptz, ultimo_conteo_diferencia integer,
  ultimo_evento_fecha date, ultimo_evento_orden timestamptz,
  sin_cuadrar integer, saldo_hembras integer, saldo_machos integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with recursive pv as (
    select p.id, p.centro_id, p.hembras_iniciales, p.machos_iniciales,
           auth.role() is distinct from 'authenticated'
             or public.es_admin_app()
             or public.tengo_rol_en_centro(
                  p.centro_id,
                  array['direccion', 'mvz', 'responsable_centro', 'campo', 'compras']::public.rol_app[]
                ) as detalle
      from public.parvadas p
     where p.id = resumen_aves.parvada
       and (auth.role() is distinct from 'authenticated' or public.puedo_ver_parvada(p.centro_id))
  ),
  descendiente (id) as (
    select p.id from public.parvadas p join pv on p.origen_parvada_id = pv.id
    union
    select p.id from public.parvadas p join descendiente d on p.origen_parvada_id = d.id
  ),
  libro as (
    -- viene_de: en una junta, la parvada que entrega las aves.
    select l.*, public.parvada_de_captura(c.parvada_id, c.datos) as viene_de
      from pv
      cross join lateral public.libro_aves(pv.id) l
      join public.capturas c on c.id = l.captura_id
  ),
  suma as (
    select coalesce(sum(-l.hembras) filter (where l.codigo in ('R-01', 'R-02')), 0)::integer as muertas_h,
           coalesce(sum(-l.machos) filter (where l.codigo in ('R-01', 'R-02')), 0)::integer as muertas_m,
           coalesce(sum(-l.hembras - l.machos) filter (where l.tipo in ('salida_cliente', 'salida_centro', 'descarte')), 0)::integer as salidas,
           coalesce(sum(l.hembras + l.machos) filter (where l.tipo = 'entrada' or (l.tipo = 'juntar' and l.viene_de <> pv.id)), 0)::integer as entradas,
           coalesce(sum(-l.hembras - l.machos) filter (where l.tipo = 'separar' or (l.tipo = 'juntar' and l.viene_de = pv.id)), 0)::integer as traspasos,
           coalesce(sum(l.hembras + l.machos) filter (where l.tipo = 'juntar' and l.viene_de in (select d.id from descendiente d)), 0)::integer as regresan,
           max(l.fecha) filter (where l.codigo in ('R-01', 'R-02')) as ultima_bitacora
      from libro l cross join pv
  ),
  ultimo as (
    select l.* from libro l order by l.fecha desc, l.orden desc, l.captura_id desc limit 1
  ),
  conteo as (
    select l.* from libro l where l.fija order by l.fecha desc, l.orden desc, l.captura_id desc limit 1
  ),
  final as (
    select pv.*, s.*,
           coalesce(u.saldo_hembras, pv.hembras_iniciales) as sh,
           coalesce(u.saldo_machos, pv.machos_iniciales) as sm,
           -- Las que regresan a una parvada de la que descienden ya estaban contadas.
           -- SUPUESTO: regresan todas las de esa junta, aunque a la descendiente le hayan entrado de otro lado.
           pv.hembras_iniciales + pv.machos_iniciales + s.entradas - s.regresan as alojadas,
           u.fecha as evento_fecha, u.orden as evento_orden,
           k.fecha as conteo_fecha, k.orden as conteo_orden, k.diferencia as conteo_diferencia
      from pv
      cross join suma s
      left join ultimo u on true
      left join conteo k on true
  )
  select f.id, f.centro_id, greatest(f.sh, 0), greatest(f.sm, 0),
         case when f.detalle then f.muertas_h end,
         case when f.detalle then f.muertas_m end,
         case when f.detalle then f.salidas end,
         case when f.detalle then f.ultima_bitacora end,
         case when f.detalle then f.entradas end,
         case when f.detalle then f.traspasos end,
         case when f.detalle then f.alojadas end,
         -- SUPUESTO: muertas entre alojadas; salidas y separaciones no cambian el denominador.
         case when f.detalle and f.alojadas > 0 then round(100.0 * (f.muertas_h + f.muertas_m) / f.alojadas, 1) end,
         case when f.detalle then f.conteo_fecha end,
         case when f.detalle then f.conteo_orden end,
         case when f.detalle then f.conteo_diferencia end,
         case when f.detalle then f.evento_fecha end,
         case when f.detalle then f.evento_orden end,
         greatest(-f.sh, 0) + greatest(-f.sm, 0), f.sh, f.sm
    from final f;
$$;

comment on function public.resumen_aves(uuid) is
  'Aves de hoy y acumulados de una parvada (una fila; ninguna si no puedes verla). Comercial recibe nulos la mortalidad y los movimientos.';

-- Diferencia de cada conteo de una parvada, para la vista de movimientos (que no
-- puede leer el libro). Va por parvada y no por conteo: así el libro se arma una sola
-- vez. Sin renglones para quien no ve esas capturas.
create function public.diferencias_de_conteo(parvada uuid)
returns table (captura_id uuid, diferencia integer)
language sql
stable
security definer
set search_path = ''
as $$
  select l.captura_id, l.diferencia
    from public.libro_aves(diferencias_de_conteo.parvada) l
    join public.capturas c on c.id = l.captura_id
   where l.fija
     and (auth.role() is distinct from 'authenticated' or public.puedo_ver_captura(c.centro_id, c.plantilla_id));
$$;

-- -----------------------------------------------------------------------------
-- 4. Vistas (mismas columnas de antes, en su orden, y las nuevas al final)
-- -----------------------------------------------------------------------------

create or replace view public.v_capturas_rutina with (security_invoker = true) as
select c.id, c.centro_id, p.codigo, c.fecha, c.datos, c.fotos, c.capturado_en, c.creado_por,
       public.parvada_de_captura(c.parvada_id, c.datos) as parvada_id, c.area_id,
       c.plantilla_id, c.plantilla_version, c.capturado_inicial_en
  from public.capturas c
  join public.plantillas_rutina p on p.id = c.plantilla_id and p.version = c.plantilla_version;

create or replace view public.v_aves_parvada with (security_invoker = true) as
select pv.id as parvada_id, pv.centro_id,
       r.hembras_actuales, r.machos_actuales,
       r.mortalidad_hembras_acumulada, r.mortalidad_machos_acumulada,
       r.salidas_acumuladas, r.ultima_bitacora,
       r.entradas_acumuladas, r.traspasos_acumulados, r.aves_alojadas, r.porcentaje_mortalidad_acumulada,
       r.ultimo_conteo_fecha, r.ultimo_conteo_orden, r.ultimo_conteo_diferencia,
       r.ultimo_evento_fecha, r.ultimo_evento_orden,
       r.sin_cuadrar, r.saldo_hembras, r.saldo_machos
  from public.parvadas pv
  cross join lateral public.resumen_aves(pv.id) r;

-- El centro va en la unión para que, al pedir uno, solo se armen los libros de sus parvadas.
create or replace view public.v_movimientos_parvada with (security_invoker = true) as
select m.id, m.centro_id, m.parvada_id, public.fecha_efectiva(m.fecha, m.datos) as fecha, m.capturado_en,
       m.datos ->> 'tipo' as tipo,
       public.uuid_o_nulo(m.datos ->> 'de_corral') as de_area_id,
       public.uuid_o_nulo(m.datos ->> 'a_corral') as a_area_id,
       public.numero_captura(m.datos -> 'aves')::integer as aves,
       m.datos ->> 'cliente_granja' as cliente_granja,
       m.creado_por,
       public.numero_captura(m.datos -> 'hembras')::integer as hembras,
       public.numero_captura(m.datos -> 'machos')::integer as machos,
       public.uuid_o_nulo(m.datos ->> 'parvada_destino') as parvada_destino_id,
       public.uuid_o_nulo(m.datos ->> 'centro_destino') as centro_destino_id,
       m.datos ->> 'motivo' as motivo,
       (m.datos -> 'anulado') is not distinct from 'true'::jsonb as anulado,
       d.diferencia,
       m.plantilla_id, m.plantilla_version, m.area_id,
       m.fecha as fecha_captura, m.capturado_inicial_en
  from public.v_capturas_rutina m
  left join (
    select pv.id as parvada_id, pv.centro_id, k.captura_id, k.diferencia
      from public.parvadas pv
      cross join lateral public.diferencias_de_conteo(pv.id) k
  ) d on d.centro_id = m.centro_id and d.parvada_id = m.parvada_id and d.captura_id = m.id
 where m.codigo = 'R-07';

-- -----------------------------------------------------------------------------
-- 5. Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on function
  public.fijar_capturado_inicial(), public.libro_aves(uuid, uuid), public.aves_de_parvada(uuid, uuid),
  public.fecha_efectiva(date, jsonb), public.puedo_ver_parvada(uuid), public.resumen_aves(uuid),
  public.diferencias_de_conteo(uuid)
  from public, anon, authenticated;
grant execute on function
  public.fecha_efectiva(date, jsonb), public.puedo_ver_parvada(uuid), public.resumen_aves(uuid),
  public.diferencias_de_conteo(uuid)
  to authenticated, service_role;

revoke all on table public.v_capturas_rutina, public.v_aves_parvada, public.v_movimientos_parvada from public, anon, authenticated;
grant select on table public.v_capturas_rutina, public.v_aves_parvada, public.v_movimientos_parvada to authenticated, service_role;
