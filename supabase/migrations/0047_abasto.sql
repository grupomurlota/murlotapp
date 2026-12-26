-- =============================================================================
-- MurlotApp · 0047_abasto.sql
-- Mando → Abasto (RF-MAN-06): existencias por centro, lo que piden los centros y los clientes, y la propuesta de
-- compra para cuatro semanas.
--   - abasto_ajustes: lo único que se guarda. Cuánto pedir en lugar de la propuesta, una nota y lo que ya va en
--     camino. Una fila por centro y producto (o vacuna). Sin montos.
--   - abasto_de_la_red(): todo lo que se ve en la pantalla. Corre con los permisos de quien pregunta.
--   - guardar_abasto(): la única forma de escribir.
--
-- Decisiones (SUPUESTO):
--   - Leen Dirección, MVZ, Compras, Administración y Administrador de la app, de toda la red. Cambia Compras; el
--     MVZ, solo cantidad y nota de las vacunas.
--   - Alimento: solo cuentan las parvadas activas, cada una con la etapa de su última bitácora. El uso diario es la
--     suma de lo que come cada una, en promedio de sus días con dato de los últimos 28 (sin contar hoy).
--   - Alimento, lo que queda: un día completo desde el conteo en que una de esas parvadas no tiene bitácora se estima
--     con su promedio. Sin bitácora no quiere decir que no comieron.
--   - Lo demás: lo que falta entre un conteo y el siguiente, de los últimos 56 días.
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
begin
  if not public.tengo_rol_de_red(array['direccion', 'mvz', 'compras', 'administracion', 'admin_app']::public.rol_app[]) then
    raise exception 'Tu usuario no puede ver el abasto.' using errcode = '42501';
  end if;

  with ex as materialized (
    select e.*, i.nombre, i.unidad_base as unidad_catalogo, i.unidad_habitual
      from public.v_existencias e
      join public.insumos i on i.id = e.insumo_id and i.activo and i.categoria <> 'vacuna'
      join public.centros c on c.id = e.centro_id and c.activo
  ),
  -- Un renglón por centro y producto, en la unidad del catálogo si la hay.
  una as (
    select distinct on (x.centro_id, x.insumo_id) x.*,
           exists (select 1 from ex o
                    where o.centro_id = x.centro_id and o.insumo_id = x.insumo_id and o.unidad_base <> x.unidad_base
                      and o.ultimo_movimiento_fecha >= v_hoy - 56) as otra_unidad
      from ex x
     order by x.centro_id, x.insumo_id, (x.unidad_base = x.unidad_catalogo) desc, x.ultimo_movimiento_fecha desc, x.unidad_base
  ),
  mov as materialized (
    select m.centro_id, m.insumo_id, m.unidad_base, m.tipo, m.cantidad_base, m.capturado_en
      from public.v_movimientos_inventario m
     where m.insumo_id is not null and m.tipo in ('entrada', 'produccion', 'consumo')
  ),
  conteos as materialized (
    select t.centro_id, t.insumo_id, t.unidad_base, t.tramo, t.categoria, t.conteo_fecha, t.conteo_en, t.contado, t.cambio
      from public.v_tramos_inventario t
     where t.tramo > 0 and t.insumo_id is not null
  ),
  ve as (
    select c.id as centro_id, public.veo_rutina(c.id, 'R-01') and public.veo_rutina(c.id, 'R-02') as bitacoras,
           exists (select 1 from ex e
                    where e.centro_id = c.id and e.categoria = 'ingrediente' and e.ultimo_movimiento_fecha >= v_hoy - 56) as prepara
      from public.centros c
     where c.activo
  ),
  comida as materialized (
    select s.centro_id, s.parvada_id, s.etapa_alimento, s.fecha, sum(s.kg) as kg
      from public.v_alimento_servido s
     where s.etapa_alimento is not null and s.fecha <= v_hoy
     group by s.centro_id, s.parvada_id, s.etapa_alimento, s.fecha
  ),
  -- Quién come hoy cada etapa y cuánto al día. «desde»: el día en que llegó; nulo si ya estaba antes de la app.
  come as materialized (
    select c.centro_id, c.etapa_alimento, c.parvada_id,
           avg(c.kg) filter (where c.fecha between v_hoy - 28 and v_hoy - 1) as diario,
           case when p.fecha_alta is not null
                then least(p.fecha_alta, (select min(t.fecha) from comida t where t.parvada_id = c.parvada_id)) end as desde
      from comida c
      join public.parvadas p on p.id = c.parvada_id and p.activa and p.archivado_en is null
     where c.kg > 0
     group by c.centro_id, c.etapa_alimento, c.parvada_id, p.fecha_alta
    having max(c.fecha) = (select max(t.fecha) from comida t where t.parvada_id = c.parvada_id and t.kg > 0)
  ),
  servido as (
    select e.centro_id, e.etapa_alimento, e.diario, d.dias, d.ultimo
      from (select m.centro_id, m.etapa_alimento, sum(m.diario) as diario from come m group by m.centro_id, m.etapa_alimento) e
      cross join lateral (
        select count(distinct c.fecha)::integer as dias, max(c.fecha) as ultimo
          from comida c
          join come m on m.parvada_id = c.parvada_id and m.etapa_alimento = c.etapa_alimento
         where c.centro_id = e.centro_id and c.etapa_alimento = e.etapa_alimento and c.kg > 0
           and c.fecha between v_hoy - 28 and v_hoy - 1
      ) d
  ),
  -- Cada conteo con el anterior. «habia»: lo contado entonces más lo que entró y menos lo que salió o se consumió.
  entre as (
    select t.centro_id, t.insumo_id, t.unidad_base, t.conteo_fecha, t.conteo_en, t.contado,
           lag(t.conteo_fecha) over w as desde, lag(t.conteo_en) over w as desde_en, lag(t.contado + t.cambio) over w as habia
      from conteos t
     where t.categoria <> 'alimento'
    window w as (partition by t.centro_id, t.insumo_id, t.unidad_base order by t.tramo)
  ),
  usado as (
    -- Si el conteo subió sin una entrada, ese tramo no dice cuánto se usó: no cuenta ni en uso ni en días.
    select u.centro_id, u.insumo_id, u.unidad_base,
           sum(u.uso) filter (where u.uso >= 0) as uso, (sum(u.dias) filter (where u.uso >= 0))::integer as dias_con_dato,
           min(u.desde) as desde, max(u.conteo_fecha) as hasta
      from (
        select e.*, e.conteo_fecha - e.desde as dias,
               e.habia - e.contado + coalesce((
                 select sum(m.cantidad_base) from mov m
                  where m.centro_id = e.centro_id and m.insumo_id = e.insumo_id and m.unidad_base = e.unidad_base
                    and m.tipo = 'consumo' and m.capturado_en > e.desde_en and m.capturado_en <= e.conteo_en), 0) as uso
          from entre e
         where e.desde >= v_hoy - 56
      ) u
     where u.dias > 0
     group by u.centro_id, u.insumo_id, u.unidad_base
  ),
  cuenta as (
    select u.*, a.cantidad, a.nota, a.en_camino_en, a.actualizado_en as cambiado_en,
           -- Lo que ya entró desde que se marcó no se cuenta dos veces.
           nullif(greatest(a.en_camino - coalesce((
             select sum(m.cantidad_base) from mov m
              where m.centro_id = u.centro_id and m.insumo_id = u.insumo_id and m.unidad_base = u.unidad_base
                and m.tipo in ('entrada', 'produccion') and m.capturado_en > a.en_camino_en), 0), 0), 0) as en_camino,
           -- Consumo ya capturado después del último conteo: la existencia ya lo restó.
           coalesce((
             select sum(m.cantidad_base) from mov m
              where m.centro_id = u.centro_id and m.insumo_id = u.insumo_id and m.unidad_base = u.unidad_base and m.tipo = 'consumo'
                and m.capturado_en > (select max(t.conteo_en) from conteos t
                                       where t.centro_id = u.centro_id and t.insumo_id = u.insumo_id and t.unidad_base = u.unidad_base)), 0) as consumido,
           case when u.categoria = 'alimento' then s.diario else c.uso / nullif(c.dias_con_dato, 0) end as diario,
           case when u.categoria = 'alimento' then s.dias else c.dias_con_dato end as con_dato,
           h.kg as estimado, h.dias as dias_estimados,
           case when u.categoria = 'alimento' then v_hoy - 28 else c.desde end as desde,
           case when u.categoria = 'alimento' then v_hoy - 1 else c.hasta end as hasta,
           case
             when u.unidad_base <> u.unidad_catalogo or u.otra_unidad then 'otra_unidad'
             when u.ultimo_conteo_fecha is null then 'sin_conteo'
             when u.ultimo_conteo_fecha < v_hoy - 14 then 'conteo_viejo'
             when u.categoria = 'alimento' and not ve.bitacoras then 'sin_permiso'
             when u.categoria = 'alimento' and u.etapa_alimento is null then 'sin_etapa'
             when u.categoria = 'alimento' and u.esperado_hoy is null then 'varios_productos'
             when u.categoria = 'alimento' and s.dias is null
                  and exists (select 1 from comida x where x.centro_id = u.centro_id and x.etapa_alimento = u.etapa_alimento) then 'nadie_lo_come'
             when u.categoria = 'alimento' and (s.dias is null or s.dias < 7 or s.ultimo < v_hoy - 7) then 'pocos_dias'
             when u.categoria = 'alimento' and ve.prepara then 'se_prepara'
             when u.categoria <> 'alimento' and c.hasta is null then 'un_conteo'
             when u.categoria <> 'alimento' and c.dias_con_dato is null then 'no_cuadra'
             when u.categoria <> 'alimento' and c.dias_con_dato < 7 then 'un_conteo'
           end as motivo
      from una u
      join ve on ve.centro_id = u.centro_id
      left join servido s on s.centro_id = u.centro_id and s.etapa_alimento = u.etapa_alimento
      -- Días completos desde el conteo en que una parvada que lo come no tiene ninguna bitácora con alimento.
      left join lateral (
        select sum(m.diario) as kg, count(distinct n.n)::integer as dias
          from come m
          cross join generate_series(1, v_hoy - 1 - u.ultimo_conteo_fecha) as n (n)
         where u.categoria = 'alimento' and m.centro_id = u.centro_id and m.etapa_alimento = u.etapa_alimento and m.diario is not null
           and (m.desde is null or u.ultimo_conteo_fecha + n.n >= m.desde)
           and not exists (select 1 from comida t where t.parvada_id = m.parvada_id and t.fecha = u.ultimo_conteo_fecha + n.n)
      ) h on true
      left join usado c on c.centro_id = u.centro_id and c.insumo_id = u.insumo_id and c.unidad_base = u.unidad_base
      left join public.abasto_ajustes a on a.centro_id = u.centro_id and a.insumo_id = u.insumo_id
  ),
  final as (
    select q.*, q.motivo is null or q.motivo = 'se_prepara' as se_sabe,
           case when q.categoria = 'alimento' then greatest(q.esperado_hoy - coalesce(q.estimado, 0), 0)
                else greatest(q.existencia - greatest(q.diario * (v_hoy - q.ultimo_conteo_fecha) - q.consumido, 0), 0) end as disponible
      from cuenta q
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'centro_id', f.centro_id, 'insumo_id', f.insumo_id, 'nombre', f.nombre, 'categoria', f.categoria,
           'unidad', f.unidad_base, 'unidad_habitual', f.unidad_habitual, 'conteo_fecha', f.ultimo_conteo_fecha,
           'existencia', case when f.ultimo_conteo_fecha is not null then trim_scale(f.existencia) end,
           'uso', case when f.se_sabe then jsonb_build_object(
             'por', case when f.categoria = 'alimento' then 'bitacoras' else 'conteos' end,
             'diario', trim_scale(round(f.diario, 2)), 'desde', f.desde, 'hasta', f.hasta, 'dias_con_dato', f.con_dato,
             'dias_estimados', coalesce(f.dias_estimados, 0),
             'dias', f.hasta - f.desde + case when f.categoria = 'alimento' then 1 else 0 end) end,
           'necesita', case when f.se_sabe then ceil(round(f.diario * 28, 3)) end,
           'disponible', case when f.se_sabe then trim_scale(round(f.disponible, 1)) end,
           'en_camino', trim_scale(f.en_camino), 'en_camino_en', case when f.en_camino is not null then f.en_camino_en end,
           'propuesta', case when f.motivo is null
             then greatest(ceil(round(f.diario * 28 - f.disponible - coalesce(f.en_camino, 0), 3)), 0) end,
           'motivo', f.motivo, 'cantidad', trim_scale(f.cantidad), 'nota', f.nota, 'cambiado_en', f.cambiado_en
         ) order by f.nombre, f.centro_id), '[]'::jsonb)
    into v_productos
    from final f;

  with ex as materialized (
    select e.centro_id, e.etapa_alimento, e.ultimo_conteo_fecha from public.v_existencias e
  ),
  reciente as materialized (
    select distinct s.centro_id, s.etapa_alimento
      from public.v_alimento_servido s
     where s.fecha between v_hoy - 7 and v_hoy - 1 and s.kg > 0 and s.etapa_alimento is not null
  ),
  dias as materialized (
    select d.centro_id, d.existencia_kg, d.consumo_diario_kg from public.v_dias_alimento d where d.ultimo_conteo is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'codigo', c.codigo, 'nombre', c.nombre,
           'ultimo_conteo', (select max(e.ultimo_conteo_fecha) from ex e where e.centro_id = c.id),
           -- Sin ver las bitácoras, la cifra saldría sin descontar lo servido.
           'dias_alimento', (select jsonb_build_object('existencia_kg', d.existencia_kg, 'consumo_diario_kg', d.consumo_diario_kg)
                               from dias d
                              where d.centro_id = c.id and public.veo_rutina(c.id, 'R-01') and public.veo_rutina(c.id, 'R-02')),
           'etapas_sin_producto', (select coalesce(jsonb_agg(r.etapa_alimento order by r.etapa_alimento), '[]'::jsonb)
                                     from reciente r
                                    where r.centro_id = c.id
                                      and not exists (select 1 from ex e where e.centro_id = c.id and e.etapa_alimento = r.etapa_alimento))
         ) order by c.codigo), '[]'::jsonb)
    into v_centros
    from public.centros c
   where c.activo;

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
      select a.parvada_id, nullif(a.hembras_actuales + a.machos_actuales, 0) as aves from public.v_aves_parvada a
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
    'por_ligar', (select count(*) from public.v_nombres_por_ligar));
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

revoke all on function public.abasto_de_la_red(), public.guardar_abasto(jsonb) from public, anon, authenticated;
grant execute on function public.abasto_de_la_red(), public.guardar_abasto(jsonb) to authenticated;
