-- =============================================================================
-- MurlotApp · 0047_abasto.sql
-- Mando → Abasto (RF-MAN-06): existencias por centro, lo que piden los centros y los clientes, y la propuesta de
-- compra para cuatro semanas.
--   - abasto_ajustes: lo único que se guarda. Cuánto pedir en lugar de la propuesta, una nota y lo que ya va en
--     camino. Una fila por centro y producto (o vacuna). Sin montos.
--   - abasto_de_la_red(): todo lo que se ve en la pantalla. Corre con los permisos de quien pregunta.
--   - aves_por_dia(): cuántas aves tenía cada parvada cada día, del libro de aves (0020). La usa la de arriba.
--   - guardar_abasto(): la única forma de escribir.
--
-- Alimento, por centro y etapa:
--   1. Por ave = kilos servidos en 28 días (sin hoy) ÷ aves de esas mismas bitácoras, sumadas día por día.
--   2. Al día = por ave × las aves que hoy comen esa etapa en parvadas activas.
--   3. Estimado = por ave × las aves que comían esa etapa cada día completo sin bitácora desde el conteo.
--   4. Queda = lo contado, más lo que entró, menos lo que salió, menos lo servido desde el conteo, menos lo estimado.
--   5. Pedir = al día × 28, menos lo que queda y menos lo que va en camino; nunca menos de cero.
-- Se cuentan aves y no parvadas: separar, juntar o cerrar no las duplica ni las pierde.
--
-- Decisiones (SUPUESTO):
--   - Leen Dirección, MVZ, Compras, Administración y Administrador de la app, de toda la red. Cambia Compras; el
--     MVZ, solo cantidad y nota de las vacunas.
--   - Las aves de una bitácora son las del libro al empezar ese día, ya sin las muertas y antes de los movimientos.
--   - Una bitácora sin aves conocidas, con dos etapas el mismo día, o del día en que la parvada se separó o se juntó,
--     no entra en «por ave»: ni sus kilos ni sus aves. Lo que se sirvió sí se resta de la bodega.
--   - Si un conteo o sexado posterior cambió las aves de un día en más de 5%, las de ese día estaban mal: su bitácora
--     no entra en «por ave», y lo que falte ese día se estima con las aves ya corregidas.
--   - Las próximas cuatro semanas se parecen a las últimas. Si lo que come un ave en los últimos 7 días (con 4 o más
--     días con dato) difiere más de 15%, se dice aparte: la propuesta no cambia.
--   - Una parvada activa sin alimento anotado en los últimos 7 días sigue contando con todas sus aves, y se avisa.
--   - La etapa de un día es la de la última bitácora hasta ese día. Si la parvada no tiene, la de la parvada de la que
--     se separó. Si nadie la anotó en 28 días, la parvada no entra y la pantalla lo dice.
--   - Si a una parvada que come esa etapa le faltan sus aves, no hay cifra: hay que contarlas.
--   - Lo demás: lo que falta entre un conteo y el siguiente, de los últimos 56 días. Entre dos conteos en cero no
--     había qué usar: ese tramo no cuenta.
--   - De la bodega se leen los últimos 120 días. Lo que no se movió en ese tiempo no sale.
--   - Una salida no es consumo: puede ir a otro centro y allá ya cuenta.
--   - Hacen falta 7 días con dato, y un conteo de 14 días o menos. Si no alcanza, no hay cifra: hay un motivo.
--   - Un centro que cuenta ingredientes quizá prepara su alimento: se dice cuánto usa, sin proponer cuánto pedir.
--   - Lo que piden los centros y los clientes se ve, pero no se suma: no está ligado a los productos de la bodega.
--   - De las vacunas se dan aves por vacunar, nunca frascos: cuántas dosis trae un frasco no está en la app.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Lo que Compras ajusta
-- -----------------------------------------------------------------------------

create table public.abasto_ajustes (
  id               uuid primary key default gen_random_uuid(),
  centro_id        uuid not null references public.centros (id) on delete restrict,
  insumo_id        uuid references public.insumos (id) on delete restrict,
  -- La clave del plan de vacunación. No es un insumo de la bodega.
  vacuna           text,
  -- En la unidad de la bodega (kg, piezas, litros, frascos); en vacunas, frascos. Nula = vale la propuesta.
  cantidad         numeric(12, 3) check (cantidad between 0 and 1000000),
  -- La leen todos los que ven Abasto: nunca un precio.
  nota             text check (length(nota) <= 200 and nota !~ '\$'),
  en_camino        numeric(12, 3) check (en_camino > 0 and en_camino <= 1000000),
  -- Desde cuándo: las entradas capturadas después se le descuentan.
  en_camino_en     timestamptz,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  constraint abasto_ajustes_de_que check (num_nonnulls(insumo_id, vacuna) = 1),
  constraint abasto_ajustes_en_camino check ((en_camino is null) = (en_camino_en is null)),
  constraint abasto_ajustes_uno unique nulls not distinct (centro_id, insumo_id, vacuna)
);

comment on table public.abasto_ajustes is
  'Lo que Compras ajusta a la propuesta de compra (RF-MAN-06), sin montos. Se escribe solo con guardar_abasto().';

create index abasto_ajustes_insumo_idx on public.abasto_ajustes (insumo_id);

create trigger abasto_ajustes_columnas_comunes before insert or update on public.abasto_ajustes
  for each row execute function public.fijar_columnas_comunes();
create trigger abasto_ajustes_auditar after insert or update or delete on public.abasto_ajustes
  for each row execute function public.auditar();

alter table public.abasto_ajustes enable row level security;
create policy abasto_ajustes_ver on public.abasto_ajustes for select to authenticated
  using ((select public.tengo_rol_de_red(array['direccion', 'mvz', 'compras', 'administracion', 'admin_app']::public.rol_app[])));

-- -----------------------------------------------------------------------------
-- 2. Lo que se ve
-- -----------------------------------------------------------------------------

-- Un renglón por parvada y día, desde p_desde hasta mañana; el de mañana son las aves de ahora. Cada día, las aves con
-- que empezó, ya sin las muertas de su bitácora: la misma regla del libro (0020).
--   aves: nulo si no se sabe (nadie las ha contado o la cuenta no cuadra). presente: ese día ya había llegado y no se
--   había ido. mezclada: ese día se separó o se juntó. corregida: un conteo o sexado posterior dijo que eran otras; las
--   aves ya van corregidas, salvo las de una que se juntó con otra y se contó después, que no se saben.
-- security definer: el libro no se lee con sesión. Por eso revisa el rol aquí; a los demás no les da renglones.
create function public.aves_por_dia(p_parvadas uuid[], p_desde date)
returns table (centro_id uuid, parvada_id uuid, fecha date, aves integer, activa boolean, presente boolean, mezclada boolean, corregida boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with pv as materialized (
    select p.id, p.centro_id, p.hembras_iniciales, p.machos_iniciales, p.fecha_alta, p.cerrada_en,
           p.origen_parvada_id is not null as separada, p.activa and p.archivado_en is null as activa
      from public.parvadas p
     where p.id = any (aves_por_dia.p_parvadas)
       and (select public.tengo_rol_de_red(array['direccion', 'mvz', 'compras', 'admin_app']::public.rol_app[]))
  ),
  libro as materialized (
    select pv.id, l.* from pv cross join lateral public.libro_aves(pv.id) l
  ),
  -- Desde qué día vale cada saldo: el de una bitácora, ese mismo día; el de un movimiento, el siguiente.
  saldo as (
    select distinct on (x.id, x.desde) x.*
      from (
        select l.id, greatest(l.fecha + case l.codigo when 'R-07' then 1 else 0 end, aves_por_dia.p_desde) as desde,
               l.fecha, l.orden, l.captura_id, l.saldo_hembras as h, l.saldo_machos as m,
               bool_or(l.codigo = 'R-07') over (partition by l.id order by l.fecha, l.orden, l.captura_id) as contada
          from libro l
        union all
        select pv.id, aves_por_dia.p_desde, null, null, null, pv.hembras_iniciales, pv.machos_iniciales, false from pv
      ) x
     order by x.id, x.desde, x.fecha desc nulls last, x.orden desc, x.captura_id desc
  ),
  vale as (
    select s.*, lead(s.desde) over (partition by s.id order by s.desde) as hasta from saldo s
  ),
  extremos as (
    select l.id, min(l.fecha) as primera, max(l.fecha) as ultima from libro l group by l.id
  ),
  conteo as materialized (
    select l.id, l.fecha, l.diferencia from libro l where l.tipo in ('conteo', 'sexado') and l.fecha >= aves_por_dia.p_desde
  ),
  -- Las que se juntaron con una cuyas aves se corrigieron después: no se sabe de cuál de las dos era el error.
  junta as materialized (
    select j.id, max(j.fecha) as fecha
      from libro j
      join libro r on r.captura_id = j.captura_id and r.id <> j.id
     where j.tipo = 'juntar' and j.fecha >= aves_por_dia.p_desde and j.hembras + j.machos < 0
       and (select abs(sum(k.diferencia)) > 0.05 * (r.saldo_hembras + r.saldo_machos + sum(k.diferencia))
              from conteo k where k.id = r.id and k.fecha >= r.fecha)
     group by j.id
  )
  select pv.centro_id, pv.id, d.dia,
         -- El día en que se separó, sus aves todavía cuentan en la de origen.
         case when pv.separada and d.dia <= pv.fecha_alta then 0
              when x.mal then greatest(x.libro + x.ajuste, 0)
              when v.h > 0 or v.m > 0 then x.libro
              when v.h = 0 and v.m = 0 and v.contada then 0 end,
         pv.activa,
         (pv.fecha_alta is null or d.dia >= least(pv.fecha_alta, e.primera))
           and (pv.activa or d.dia <= coalesce(pv.cerrada_en, e.ultima, '-infinity'::date)),
         pv.separada and d.dia = pv.fecha_alta
           or exists (select 1 from libro l where l.id = pv.id and l.tipo in ('separar', 'juntar') and l.fecha = d.dia),
         x.mal or coalesce(d.dia <= j.fecha, false)
    from pv
    cross join lateral (select aves_por_dia.p_desde + n as dia from generate_series(0, public.hoy_mx() + 1 - aves_por_dia.p_desde) n) d
    join vale v on v.id = pv.id and d.dia >= v.desde and (v.hasta is null or d.dia < v.hasta)
    -- Lo que después se contó de más o de menos contra el libro de ese día.
    cross join lateral (
      select y.*, abs(y.ajuste) > 0.05 * (y.libro + y.ajuste) as mal
        from (
          select greatest(v.h, 0) + greatest(v.m, 0) as libro,
                 coalesce((select sum(k.diferencia) from conteo k where k.id = pv.id and k.fecha >= d.dia), 0)::integer as ajuste
        ) y
    ) x
    left join junta j on j.id = pv.id
    left join extremos e on e.id = pv.id;
$$;

comment on function public.aves_por_dia(uuid[], date) is
  'Aves con que empezó cada día cada parvada, según el libro (RF-MAN-06). Sin renglones para quien no es de red o no ve las aves.';

-- Sin «security definer» a propósito: cada consulta pasa por los permisos por fila que ya existen.
-- Nulo en vacunas, pedidos o clientes = ese rol no los ve; una lista vacía = no hay.
create function public.abasto_de_la_red()
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_hoy constant date := public.hoy_mx();
  v_productos jsonb;
  v_centros jsonb;
  v_vacunas jsonb;
  v_pedidos jsonb;
  v_clientes jsonb;
  v_por_ligar bigint;
begin
  if not public.tengo_rol_de_red(array['direccion', 'mvz', 'compras', 'administracion', 'admin_app']::public.rol_app[]) then
    raise exception 'Tu usuario no puede ver el abasto.' using errcode = '42501';
  end if;

  with recursive mov as materialized (
    select m.id, m.centro_id, m.insumo_id, m.producto, m.unidad_base, m.tipo, m.cantidad_base, m.fecha, m.capturado_en,
           coalesce(m.tipo = 'conteo' and m.cantidad_base is not null, false) as fija
      from public.v_movimientos_inventario m
     where m.fecha >= v_hoy - 120
  ),
  -- Los mismos tramos que v_tramos_inventario (0028), pero solo con lo que se leyó: esa vista recorre toda la historia.
  tramos as materialized (
    select n.centro_id, n.insumo_id, n.unidad_base, n.tramo,
           max(n.fecha) filter (where n.fija) as conteo_fecha, max(n.capturado_en) filter (where n.fija) as conteo_en,
           max(n.cantidad_base) filter (where n.fija) as contado,
           coalesce(sum(case when n.tipo in ('entrada', 'produccion') then n.cantidad_base
                             when n.tipo in ('salida', 'consumo') then -n.cantidad_base end), 0) as cambio,
           coalesce(sum(n.cantidad_base) filter (where n.tipo = 'consumo'), 0) as consumo, max(n.fecha) as ultima
      from (
        select m.*, count(*) filter (where m.fija) over (
                 partition by m.centro_id, m.insumo_id, m.unidad_base order by m.capturado_en, m.fija, m.id) as tramo
          from mov m
         where m.insumo_id is not null
      ) n
     group by n.centro_id, n.insumo_id, n.unidad_base, n.tramo
  ),
  ex as materialized (
    select distinct on (t.centro_id, t.insumo_id, t.unidad_base)
           t.centro_id, t.insumo_id, t.unidad_base, t.conteo_fecha, t.conteo_en, t.contado + t.cambio as existencia, t.consumo as consumido,
           max(t.ultima) over (partition by t.centro_id, t.insumo_id, t.unidad_base) as ultima,
           i.nombre, i.categoria, i.etapa_alimento, i.activo, i.unidad_base as unidad_catalogo, i.unidad_habitual
      from tramos t
      join public.insumos i on i.id = t.insumo_id
     order by t.centro_id, t.insumo_id, t.unidad_base, t.tramo desc
  ),
  -- Un renglón por centro y producto, en la unidad del catálogo si la hay.
  una as (
    select distinct on (x.centro_id, x.insumo_id) x.*,
           exists (select 1 from ex o
                    where o.centro_id = x.centro_id and o.insumo_id = x.insumo_id and o.unidad_base <> x.unidad_base
                      and o.ultima >= v_hoy - 56) as otra_unidad,
           exists (select 1 from ex o
                    where o.centro_id = x.centro_id and o.etapa_alimento = x.etapa_alimento and o.insumo_id <> x.insumo_id) as varios
      from ex x
     where x.activo and x.categoria <> 'vacuna'
     order by x.centro_id, x.insumo_id, (x.unidad_base = x.unidad_catalogo) desc, x.ultima desc, x.unidad_base
  ),
  ve as (
    select c.id as centro_id, public.veo_rutina(c.id, 'R-01') and public.veo_rutina(c.id, 'R-02') as bitacoras,
           exists (select 1 from ex e
                    where e.centro_id = c.id and e.activo and e.categoria = 'ingrediente' and e.ultima >= v_hoy - 56) as prepara
      from public.centros c
     where c.activo
  ),
  comida as materialized (
    select s.centro_id, s.parvada_id, s.etapa_alimento, s.fecha, sum(s.kg) as kg
      from public.v_alimento_servido s
     where s.etapa_alimento is not null and s.fecha between v_hoy - 28 and v_hoy
     group by s.centro_id, s.parvada_id, s.etapa_alimento, s.fecha
  ),
  aves as materialized (
    select a.*
      from public.aves_por_dia(array(
             select p.id from public.parvadas p join public.centros c on c.id = p.centro_id and c.activo
              where p.activa and p.archivado_en is null
             union
             select c.parvada_id from comida c where c.parvada_id is not null
           ), v_hoy - 28) a
  ),
  -- 1. Lo que come un ave al día.
  por_ave as (
    select b.centro_id, b.etapa_alimento, sum(b.kg) filter (where b.sirve) / sum(b.aves) filter (where b.sirve) as kg,
           (count(distinct b.fecha) filter (where b.sirve and b.kg > 0))::integer as dias,
           max(b.fecha) filter (where b.sirve and b.kg > 0) as ultimo,
           count(distinct b.fecha) filter (where b.kg > 0) as dias_servidos,
           -- Los que habría si no se hubieran corregido las aves.
           count(distinct b.fecha) filter (where (b.sirve or b.corregida) and b.kg > 0) as dias_sin_corregir,
           max(b.fecha) filter (where (b.sirve or b.corregida) and b.kg > 0) as ultimo_sin_corregir,
           case when count(distinct b.fecha) filter (where b.sirve and b.kg > 0 and b.fecha >= v_hoy - 7) >= 4
                then sum(b.kg) filter (where b.sirve and b.fecha >= v_hoy - 7) / sum(b.aves) filter (where b.sirve and b.fecha >= v_hoy - 7) end as kg_7
      from (
        select c.centro_id, min(c.etapa_alimento) as etapa_alimento, c.fecha, sum(c.kg) as kg, a.aves, a.corregida,
               coalesce(a.aves > 0 and not a.corregida, false) as sirve
          from comida c
          left join aves a on a.parvada_id = c.parvada_id and a.fecha = c.fecha
         where c.fecha < v_hoy and a.mezclada is not true
         group by c.centro_id, c.parvada_id, c.fecha, a.aves, a.corregida
        having count(*) = 1
      ) b
     group by b.centro_id, b.etapa_alimento
  ),
  -- Cada parvada y las que le dieron origen, con el día en que se separó de cada una.
  linaje (parvada_id, de, hasta, nivel) as (
    select a.parvada_id, a.parvada_id, null::date, 0 from aves a where a.fecha = v_hoy
    union all
    select l.parvada_id, p.origen_parvada_id, least(l.hasta, p.fecha_alta), l.nivel + 1
      from linaje l
      join public.parvadas p on p.id = l.de and p.origen_parvada_id is not null
     where l.nivel < 10
  ),
  -- Qué etapa comía cada parvada cada día desde el conteo más viejo que sirve, y quién no tiene bitácora ese día.
  dia as materialized (
    select a.*, e.etapa_alimento,
           -- El día en que se separan o se juntan, la bitácora de una puede traer lo de las dos.
           bool_or(exists (select 1 from comida c where c.parvada_id = a.parvada_id and c.fecha = a.fecha))
             over (partition by a.centro_id, a.fecha, case when not a.mezclada then a.parvada_id end) as con_bitacora
      from aves a
      left join lateral (
        select c.etapa_alimento
          from linaje l
          join comida c on c.parvada_id = l.de
         where l.parvada_id = a.parvada_id and (l.nivel = 0 or c.fecha <= least(l.hasta, a.fecha))
         -- Primero lo suyo hasta ese día, luego lo de su origen y, si llegó sin bitácora, la primera que tuvo.
         order by case when c.fecha <= a.fecha then l.nivel else 100 end,
                  case when c.fecha <= a.fecha then a.fecha - c.fecha else c.fecha - a.fecha end, c.kg desc, c.etapa_alimento
         limit 1
      ) e on true
     where a.fecha >= v_hoy - 14
  ),
  -- 2. Las aves de hoy. Una parvada que quedó en cero y a la que le siguen sirviendo sí tiene aves: faltan.
  ahora as (
    select d.centro_id, d.etapa_alimento, sum(d.aves)::integer as aves,
           bool_or(d.aves is null or d.aves = 0 and exists (
             select 1 from comida c join aves x on x.parvada_id = c.parvada_id and x.fecha = c.fecha
              where c.parvada_id = d.parvada_id and c.kg > 0 and x.aves = 0 and not x.mezclada and not x.corregida)) as faltan
      from dia d
     where d.fecha = v_hoy + 1 and d.activa
     group by d.centro_id, d.etapa_alimento
  ),
  -- Cada conteo con el anterior. «habia»: lo contado entonces más lo que entró y menos lo que salió, sin restar lo consumido.
  usado as (
    -- Si el conteo subió sin una entrada, ese tramo no dice cuánto se usó; si no había nada, tampoco.
    select u.centro_id, u.insumo_id, u.unidad_base,
           sum(u.uso) filter (where u.sirve) as uso, (sum(u.dias) filter (where u.sirve))::integer as dias_con_dato,
           min(u.desde) as desde, max(u.conteo_fecha) as hasta, bool_and(u.uso = 0 and u.contado = 0) as en_cero
      from (
        select e.*, e.conteo_fecha - e.desde as dias, e.habia - e.contado as uso,
               e.habia >= e.contado and e.habia > 0 as sirve
          from (
            select t.*, lag(t.conteo_fecha) over w as desde, lag(t.contado + t.cambio + t.consumo) over w as habia
              from tramos t
             where t.tramo > 0
            window w as (partition by t.centro_id, t.insumo_id, t.unidad_base order by t.tramo)
          ) e
         where e.desde >= v_hoy - 56 and e.conteo_fecha > e.desde
      ) u
     group by u.centro_id, u.insumo_id, u.unidad_base
  ),
  cuenta as (
    select u.*, a.cantidad, a.nota, a.en_camino_en, a.actualizado_en as cambiado_en, u.conteo_en > a.en_camino_en as contado_despues,
           -- Lo que ya entró desde que se marcó no se cuenta dos veces.
           nullif(greatest(a.en_camino - coalesce((
             select sum(m.cantidad_base) from mov m
              where m.centro_id = u.centro_id and m.insumo_id = u.insumo_id and m.unidad_base = u.unidad_base
                and m.tipo in ('entrada', 'produccion') and m.capturado_en > a.en_camino_en), 0), 0), 0) as en_camino,
           case when u.categoria = 'alimento' then k.kg * n.aves else c.uso / nullif(c.dias_con_dato, 0) end as diario,
           case when u.categoria = 'alimento' and abs(k.kg_7 - k.kg) > 0.15 * k.kg then k.kg_7 * n.aves end as diario_7,
           case when u.categoria = 'alimento' then k.dias else c.dias_con_dato end as con_dato,
           case when u.categoria = 'alimento' then n.aves end as aves,
           k.kg * h.aves as estimado, h.dias as dias_estimados, s.kg as servido,
           case when u.categoria = 'alimento' then v_hoy - 28 else c.desde end as desde,
           case when u.categoria = 'alimento' then v_hoy - 1 else c.hasta end as hasta,
           case
             when u.unidad_base <> u.unidad_catalogo or u.otra_unidad or u.categoria = 'alimento' and u.unidad_base <> 'kg' then 'otra_unidad'
             when u.conteo_fecha is null then 'sin_conteo'
             when u.conteo_fecha < v_hoy - 14 then 'conteo_viejo'
             when u.categoria = 'alimento' then case
               when not ve.bitacoras then 'sin_permiso'
               when u.etapa_alimento is null then 'sin_etapa'
               when u.varios then 'varios_productos'
               when n.faltan or h.faltan then 'sin_aves'
               when coalesce(n.aves, 0) = 0
                    and exists (select 1 from comida x where x.centro_id = u.centro_id and x.etapa_alimento = u.etapa_alimento) then 'nadie_lo_come'
               when (k.dias < 7 or k.ultimo < v_hoy - 7) and k.dias_sin_corregir >= 7 and k.ultimo_sin_corregir >= v_hoy - 7 then 'aves_corregidas'
               when k.dias < 7 and k.dias_servidos >= 7 then 'sin_aves'
               when k.dias is null or k.dias < 7 or k.ultimo < v_hoy - 7 then 'pocos_dias'
               when ve.prepara then 'se_prepara' end
             when c.hasta is null then 'un_conteo'
             when c.en_cero then 'en_cero'
             when c.dias_con_dato is null then 'no_cuadra'
             when c.dias_con_dato < 7 then 'un_conteo'
           end as motivo
      from una u
      join ve on ve.centro_id = u.centro_id
      left join por_ave k on k.centro_id = u.centro_id and k.etapa_alimento = u.etapa_alimento
      left join ahora n on n.centro_id = u.centro_id and n.etapa_alimento = u.etapa_alimento
      -- 3. Los días completos desde el conteo en que a una parvada que lo comía le falta la bitácora.
      left join lateral (
        select sum(d.aves) as aves, count(distinct d.fecha)::integer as dias, bool_or(d.aves is null) as faltan
          from dia d
         where d.centro_id = u.centro_id and d.etapa_alimento = u.etapa_alimento and d.fecha > u.conteo_fecha and d.fecha < v_hoy
           and d.presente and not d.con_bitacora and d.aves is distinct from 0
      ) h on true
      left join lateral (
        select sum(x.kg) as kg from comida x
         where x.centro_id = u.centro_id and x.etapa_alimento = u.etapa_alimento and x.fecha > u.conteo_fecha
      ) s on true
      left join usado c on c.centro_id = u.centro_id and c.insumo_id = u.insumo_id and c.unidad_base = u.unidad_base
      left join public.abasto_ajustes a on a.centro_id = u.centro_id and a.insumo_id = u.insumo_id
  ),
  final as (
    -- 4. Lo que queda. En lo demás, el consumo ya capturado después del conteo ya está restado de la existencia.
    select q.*, q.motivo is null or q.motivo = 'se_prepara' as se_sabe,
           greatest(q.existencia - case when q.categoria = 'alimento' then coalesce(q.servido, 0) + coalesce(q.estimado, 0)
                                        else greatest(q.diario * (v_hoy - q.conteo_fecha) - q.consumido, 0) end, 0) as disponible
      from cuenta q
  )
  select (
    select coalesce(jsonb_agg(jsonb_build_object(
             'centro_id', f.centro_id, 'insumo_id', f.insumo_id, 'nombre', f.nombre, 'categoria', f.categoria,
             'unidad', f.unidad_base, 'unidad_habitual', f.unidad_habitual, 'conteo_fecha', f.conteo_fecha,
             'existencia', trim_scale(f.existencia),
             'uso', case when f.se_sabe then jsonb_build_object(
               'por', case when f.categoria = 'alimento' then 'bitacoras' else 'conteos' end,
               'diario', trim_scale(round(f.diario, 2)), 'aves', f.aves, 'desde', f.desde, 'hasta', f.hasta, 'dias_con_dato', f.con_dato,
               'dias_estimados', f.dias_estimados, 'diario_7', trim_scale(round(f.diario_7, 2)),
               'dias', f.hasta - f.desde + case when f.categoria = 'alimento' then 1 else 0 end) end,
             'necesita', case when f.se_sabe then ceil(round(f.diario * 28, 3)) end,
             'disponible', case when f.se_sabe then trim_scale(round(f.disponible, 1)) end,
             'en_camino', trim_scale(f.en_camino), 'en_camino_en', case when f.en_camino is not null then f.en_camino_en end,
             'contado_despues', f.en_camino is not null and coalesce(f.contado_despues, false),
             'propuesta', case when f.motivo is null
               then greatest(ceil(round(f.diario * 28 - f.disponible - coalesce(f.en_camino, 0), 3)), 0) end,
             'motivo', f.motivo, 'cantidad', trim_scale(f.cantidad), 'nota', f.nota, 'cambiado_en', f.cambiado_en
           ) order by f.nombre, f.centro_id), '[]'::jsonb)
      from final f
  ), (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', c.id, 'codigo', c.codigo, 'nombre', c.nombre,
             'ultimo_conteo', (select max(m.fecha) from mov m where m.centro_id = c.id and m.fija),
             'etapas_sin_producto', (select coalesce(jsonb_agg(distinct r.etapa_alimento), '[]'::jsonb)
                                       from comida r
                                      where r.centro_id = c.id and r.kg > 0 and r.fecha between v_hoy - 7 and v_hoy - 1
                                        and not exists (select 1 from ex e where e.centro_id = c.id and e.etapa_alimento = r.etapa_alimento)),
             'parvadas_sin_bitacora', (select count(*) from dia d
                                        where d.centro_id = c.id and d.fecha = v_hoy + 1 and d.activa and d.etapa_alimento is null
                                          and d.aves is distinct from 0),
             -- Las que sí entran con sus aves, pero hace más de una semana que nadie anota lo que comen.
             'parvadas_sin_alimento_reciente', (
               select count(*)
                 from (select 1 from dia d
                        where d.centro_id = c.id and d.activa and d.fecha >= v_hoy - 7
                        group by d.parvada_id
                       having bool_and(case when d.fecha <= v_hoy then d.presente and not d.con_bitacora
                                            else d.etapa_alimento is not null and d.aves is distinct from 0 end)) s)
           ) order by c.codigo), '[]'::jsonb)
      from public.centros c
     where c.activo
  ), (
    select count(distinct k.clave)
      from mov m cross join lateral (select public.clave_insumo(m.producto) as clave) k
     where m.insumo_id is null and k.clave <> ''
  )
    into v_productos, v_centros, v_por_ligar;

  if public.tengo_rol_de_red(array['direccion', 'mvz', 'compras', 'admin_app']::public.rol_app[]) then
    with dosis as (
      -- El plan de la red y el de la línea pueden traer la misma dosis: cuenta una vez.
      select distinct on (v.parvada_id, v.vacuna, v.semana_edad)
             v.centro_id, v.parvada_id, v.vacuna, v.nombre, v.fecha_efectiva, v.estado
        from public.v_calendario_vacunas v
        join public.centros c on c.id = v.centro_id and c.activo
       where v.estado in ('vencida', 'hoy', 'proxima', 'futura') and v.fecha_efectiva <= v_hoy + 28
       order by v.parvada_id, v.vacuna, v.semana_edad, v.nombre
    ),
    aves as (
      -- Una parvada activa con cero aves es una que nadie ha contado: falta el dato, no es cero.
      select r.parvada_id, nullif(r.hembras_actuales + r.machos_actuales, 0) as aves
        from (select distinct d.parvada_id from dosis d) d cross join lateral public.resumen_aves(d.parvada_id) r
    ),
    suma as (
      select d.centro_id, d.vacuna, min(d.nombre) as nombre, count(*)::integer as dosis, min(d.fecha_efectiva) as desde,
             count(*) filter (where d.estado = 'vencida')::integer as vencidas,
             case when bool_and(a.aves is not null) then sum(a.aves)::integer end as aves
        from dosis d
        left join aves a on a.parvada_id = d.parvada_id
       group by d.centro_id, d.vacuna
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'centro_id', s.centro_id, 'vacuna', s.vacuna, 'nombre', s.nombre, 'dosis', s.dosis, 'aves', s.aves,
             'desde', s.desde, 'vencidas', s.vencidas, 'cantidad', trim_scale(a.cantidad), 'nota', a.nota,
             'en_camino', trim_scale(a.en_camino), 'en_camino_en', a.en_camino_en, 'cambiado_en', a.actualizado_en
           ) order by s.nombre, s.centro_id), '[]'::jsonb)
      into v_vacunas
      from suma s
      left join public.abasto_ajustes a on a.centro_id = s.centro_id and a.vacuna = s.vacuna;

    select coalesce(jsonb_agg(jsonb_build_object(
             'id', i.id, 'centro_id', i.centro_id, 'texto', i.texto, 'cantidad', i.cantidad, 'para_el', i.para_el,
             'prioridad', i.prioridad, 'categoria', i.categoria, 'estado', i.estado, 'dias_abierta', i.dias_abierta
           ) order by i.prioridad = 'urgente' desc, i.para_el, i.abierta_el, i.id), '[]'::jsonb)
      into v_pedidos
      from public.v_incidencias i
     where i.cerrada_el is null and (i.categoria = 'abasto' or i.le_toca_a = 'compras');
  end if;

  -- Sin organización, lugar, notas ni montos: aquí solo importa qué y cuánto.
  if public.tengo_rol_de_red(array['direccion', 'compras', 'administracion', 'admin_app']::public.rol_app[]) then
    select coalesce(jsonb_agg(jsonb_build_object(
             'solicitud_id', s.id, 'folio', s.folio, 'estado', s.estado, 'fecha', coalesce(s.fecha_programada, s.fecha_deseada),
             'centro_id', g.centro_id, 'producto', l.nombre, 'cantidad', l.cantidad, 'unidad', l.unidad
           ) order by coalesce(s.fecha_programada, s.fecha_deseada), s.folio, l.nombre), '[]'::jsonb)
      into v_clientes
      from public.solicitudes s
      join public.lineas_solicitud l on l.solicitud_id = s.id and l.vende_murlota
      join public.productos_catalogo p on p.id = l.producto_id and p.categoria in ('insumo', 'aminoacido', 'empaque')
      left join public.granjas_cliente g on g.id = s.granja_id
     where s.estado in ('confirmada', 'programada');
  end if;

  return jsonb_build_object(
    'hoy', v_hoy, 'centros', v_centros, 'productos', v_productos, 'vacunas', v_vacunas, 'pedidos', v_pedidos, 'clientes', v_clientes,
    'por_ligar', v_por_ligar);
end;
$$;

comment on function public.abasto_de_la_red() is
  'Existencias, propuesta de compra a cuatro semanas, vacunas por aplicar y lo que piden centros y clientes (RF-MAN-06). Sin montos.';

-- -----------------------------------------------------------------------------
-- 3. Lo que se cambia
-- -----------------------------------------------------------------------------

-- p: {centro_id, insumo_id | vacuna} y una o varias de cantidad, nota y en_camino. Solo cambia las que vienen; nulo
-- borra. Repetirlo no duplica: gana el último.
create function public.guardar_abasto(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_centro uuid;
  v_insumo uuid;
  v_vacuna text;
  v_en_camino numeric;
begin
  if not public.tengo_rol_de_red(array['compras']::public.rol_app[])
     and not (public.tengo_rol_de_red(array['mvz']::public.rol_app[]) and p ->> 'vacuna' is not null and not p ? 'en_camino') then
    raise exception 'Tu usuario no puede cambiar el abasto.' using errcode = '42501';
  end if;
  -- Una clave que no se conoce (un precio) se rechaza, no se ignora.
  if jsonb_typeof(p) is distinct from 'object'
     or p - array['centro_id', 'insumo_id', 'vacuna', 'cantidad', 'nota', 'en_camino'] <> '{}'::jsonb
     or not p ?| array['cantidad', 'nota', 'en_camino'] then
    raise exception 'No se entiende el cambio.' using errcode = '22023';
  end if;
  v_centro := (p ->> 'centro_id')::uuid;
  v_insumo := (p ->> 'insumo_id')::uuid;
  v_vacuna := p ->> 'vacuna';
  v_en_camino := (p ->> 'en_camino')::numeric;
  if num_nonnulls(v_insumo, v_vacuna) <> 1
     or not exists (select 1 from public.centros c where c.id = v_centro and c.activo)
     or (v_insumo is not null and not exists (
           select 1 from public.insumos i where i.id = v_insumo and i.activo and i.categoria <> 'vacuna'))
     or (v_vacuna is not null and not exists (select 1 from public.planes_vacunacion v where v.vacuna = v_vacuna)) then
    raise exception 'Ese producto o ese centro ya no está activo.' using errcode = '22023';
  end if;

  insert into public.abasto_ajustes as a (centro_id, insumo_id, vacuna, cantidad, nota, en_camino, en_camino_en)
  values (v_centro, v_insumo, v_vacuna, (p ->> 'cantidad')::numeric, nullif(btrim(p ->> 'nota', E' \t\r\n'), ''),
          v_en_camino, case when v_en_camino is not null then now() end)
  on conflict (centro_id, insumo_id, vacuna) do update set
    -- Lo que ya se pidió no se vuelve a pedir: al marcarlo en camino, la cantidad ajustada se quita.
    cantidad = case when p ? 'cantidad' then excluded.cantidad when v_en_camino is not null then null else a.cantidad end,
    nota = case when p ? 'nota' then excluded.nota else a.nota end,
    en_camino = case when p ? 'en_camino' then excluded.en_camino else a.en_camino end,
    en_camino_en = case when p ? 'en_camino' then excluded.en_camino_en else a.en_camino_en end;
end;
$$;

comment on function public.guardar_abasto(jsonb) is
  'Compras ajusta cuánto pedir, anota y marca lo que va en camino; el MVZ, cantidad y nota de las vacunas (RF-MAN-06).';

-- -----------------------------------------------------------------------------
-- 4. Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on table public.abasto_ajustes from public, anon, authenticated;
grant select on table public.abasto_ajustes to authenticated;
grant all on table public.abasto_ajustes to service_role;

revoke all on function public.aves_por_dia(uuid[], date), public.abasto_de_la_red(), public.guardar_abasto(jsonb) from public, anon, authenticated;
grant execute on function public.aves_por_dia(uuid[], date), public.abasto_de_la_red(), public.guardar_abasto(jsonb) to authenticated;
