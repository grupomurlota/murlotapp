-- =============================================================================
-- MurlotApp · 0028_alimento_existencias.sql
-- Existencias de la bodega (RF-CEN-10) por producto reconocido y por unidad, y la
-- diferencia de cada conteo contra lo que se esperaba.
--
-- Reglas:
--   - Un conteo fija la existencia; las entradas y lo preparado suman, las salidas y
--     los consumos restan. El orden es la hora de la PRIMERA captura: corregir un
--     conteo viejo no lo pasa después de lo que entró o salió desde entonces.
--   - Lo que comen las aves sale de las bitácoras (R-01, R-02) de los días
--     posteriores al conteo: se cuenta después de dar de comer.
--   - Lo esperado va completo o va nulo, nunca a medias. Es nulo sin un conteo
--     anterior; si el producto no se reconoce (puede ser alimento con otro nombre); y,
--     en alimento, si no tiene etapa, si el centro maneja más de un producto de esa
--     etapa (no se sabe cuál se sirvió) o si quien pregunta no ve las bitácoras.
--
-- Las vistas que ya existían conservan sus columnas y su orden; las nuevas van al final.
-- =============================================================================

-- ¿Veo las capturas de esa rutina en ese centro? Sin sesión (llave de servicio), sí.
-- Pide ver todas sus versiones: con una sola que no se vea, una suma quedaría a medias.
create function public.veo_rutina(centro uuid, codigo text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select auth.uid() is null
      or coalesce((select bool_and(public.puedo_ver_captura(veo_rutina.centro, p.id))
                     from public.plantillas_rutina p
                    where p.codigo = veo_rutina.codigo), false);
$$;

-- Alimento servido según las bitácoras. Los kilos se calculan aquí si la captura no los
-- trae: una app anterior no conoce los costales de 40 y 50 kg.
create view public.v_alimento_servido with (security_invoker = true) as
select s.captura_id, s.centro_id, s.parvada_id, s.fecha, s.etapa_alimento, s.kg, s.como
  from (
    select r.id as captura_id, r.centro_id, r.parvada_id, r.fecha,
           case r.codigo when 'R-01' then r.datos ->> 'alimento_tipo' else r.datos ->> 'alimento_etapa' end as etapa_alimento,
           coalesce(public.numero_captura(r.datos -> 'alimento_kg'),
                    round(public.numero_captura(r.datos -> 'alimento_cantidad') * public.kg_por_unidad(r.datos ->> 'alimento_unidad'), 3)) as kg,
           r.datos ->> 'alimento_como' as como
      from public.v_capturas_rutina r
     where r.codigo in ('R-01', 'R-02')
  ) s
 where s.kg is not null;

-- Movimientos (R-08). Un producto reconocido lleva el nombre del catálogo; si no, lo
-- escrito. La cantidad base sale siempre de la cantidad y su unidad.
create or replace view public.v_movimientos_inventario with (security_invoker = true) as
select r.id, r.centro_id, r.fecha,
       coalesce(r.capturado_inicial_en, r.capturado_en) as capturado_en,
       r.creado_por,
       coalesce(trim(i.nombre), trim(r.datos ->> 'producto')) as producto,
       lower(coalesce(trim(i.nombre), trim(r.datos ->> 'producto'))) as producto_clave,
       r.datos ->> 'tipo_movimiento' as tipo,
       public.numero_captura(r.datos -> 'cantidad') as cantidad,
       r.datos ->> 'unidad' as unidad,
       -- Una unidad que no se conoce se queda como se capturó.
       coalesce(public.a_unidad_base(public.numero_captura(r.datos -> 'cantidad'), r.datos ->> 'unidad', i.unidad_base, i.categoria),
                public.numero_captura(r.datos -> 'cantidad')) as cantidad_base,
       coalesce(public.base_de_unidad(r.datos ->> 'unidad', i.unidad_base, i.categoria), 'kg') as unidad_base,
       r.datos ->> 'origen_destino' as origen_destino,
       i.categoria,
       i.id as insumo_id,
       i.etapa_alimento
  from public.v_capturas_rutina r
  left join public.claves_insumo() k on k.clave = public.clave_insumo(r.datos ->> 'producto')
  left join public.insumos i on i.id = k.insumo_id
 where r.codigo = 'R-08';

-- Cada conteo de un producto empieza un tramo; el 0 es lo anterior al primero. Un
-- renglón por centro, producto, unidad y tramo, con lo contado y lo que cambió después.
-- De aquí salen v_existencias y v_conteos_inventario, para que cuenten igual.
-- Lo que no se reconoce se junta por clave_insumo, como en el celular y en
-- v_nombres_por_ligar: «Melaza» y «Meláza» son una sola existencia. Su nombre es el que se
-- escribió la última vez, y producto_clave, ese mismo en minúsculas: así lo busca la app
-- publicada.
create view public.v_tramos_inventario with (security_invoker = true) as
with mov as (
  -- Un conteo sin cantidad no fija nada: no es un cero.
  select m.*, coalesce(m.tipo = 'conteo' and m.cantidad_base is not null, false) as fija,
         coalesce(m.insumo_id::text, public.clave_insumo(m.producto)) as grupo
    from public.v_movimientos_inventario m
),
numerado as (
  select m.*,
         -- A la misma hora, el movimiento va antes que el conteo: ya está en lo contado.
         count(*) filter (where m.fija) over (
           partition by m.centro_id, m.grupo, m.unidad_base order by m.capturado_en, m.fija, m.id
         )::integer as tramo,
         first_value(m.producto) over (partition by m.centro_id, m.grupo order by m.capturado_en desc, m.id) as nombre,
         -- ¿Es el único producto de su etapa en el centro?
         -- SUPUESTO: otro de la misma etapa cuenta aunque ya no se mueva.
         min(m.insumo_id::text) over (partition by m.centro_id, m.etapa_alimento)
           = max(m.insumo_id::text) over (partition by m.centro_id, m.etapa_alimento) as unico
    from mov m
),
agrupado as (
  select n.centro_id, lower(max(n.nombre)) as producto_clave, n.unidad_base, n.tramo,
         max(n.nombre) as producto, max(n.categoria) as categoria,
         max(n.insumo_id::text)::uuid as insumo_id, max(n.etapa_alimento) as etapa_alimento, bool_and(n.unico) as unico,
         max(n.id::text) filter (where n.fija)::uuid as conteo_id,
         max(n.fecha) filter (where n.fija) as conteo_fecha,
         max(n.capturado_en) filter (where n.fija) as conteo_en,
         max(n.cantidad_base) filter (where n.fija) as contado,
         coalesce(sum(case when n.tipo in ('entrada', 'produccion') then n.cantidad_base
                           when n.tipo in ('salida', 'consumo') then -n.cantidad_base end), 0) as cambio,
         max(n.fecha) as ultima_fecha
    from numerado n
   group by n.centro_id, n.grupo, n.unidad_base, n.tramo
)
select a.centro_id, a.producto_clave, a.unidad_base, a.tramo, a.producto, a.categoria, a.insumo_id, a.etapa_alimento,
       a.conteo_id, a.conteo_fecha, a.conteo_en, a.contado, a.cambio, a.ultima_fecha,
       case when a.insumo_id is null then false
            when a.categoria <> 'alimento' then true
            when a.unidad_base <> 'kg' or a.etapa_alimento is null or not a.unico then false
            else public.veo_rutina(a.centro_id, 'R-01') and public.veo_rutina(a.centro_id, 'R-02') end as se_compara
  from agrupado a;

-- Existencia de hoy: el último conteo más lo que cambió después. No descuenta lo que
-- comen las aves; esperado_hoy sí, y es lo que debería dar un conteo hecho hoy.
create or replace view public.v_existencias with (security_invoker = true) as
select t.centro_id, t.producto_clave, t.producto, t.unidad_base, t.categoria,
       coalesce(t.contado, 0) + t.cambio as existencia,
       t.conteo_fecha as ultimo_conteo_fecha,
       t.ultimo_movimiento_fecha,
       t.insumo_id, t.etapa_alimento,
       case when t.contado is not null and t.se_compara then
         t.contado + t.cambio - case when t.categoria = 'alimento' then coalesce((
           select sum(s.kg) from public.v_alimento_servido s
            where s.centro_id = t.centro_id and s.etapa_alimento = t.etapa_alimento
              and s.fecha > t.conteo_fecha and s.fecha <= public.hoy_mx()), 0) else 0 end
       end as esperado_hoy
  from (
    select x.centro_id, x.producto_clave, x.unidad_base, x.categoria, x.insumo_id, x.etapa_alimento,
           x.contado, x.cambio, x.conteo_fecha, x.se_compara, x.tramo,
           max(x.producto) over w as producto,
           max(x.ultima_fecha) over w as ultimo_movimiento_fecha,
           max(x.tramo) over w as ultimo_tramo
      from public.v_tramos_inventario x
    window w as (partition by x.centro_id, x.producto_clave, x.unidad_base)
  ) t
 where t.tramo = t.ultimo_tramo;

-- Cada conteo contra lo que se esperaba: el conteo anterior más lo que cambió hasta
-- este, menos el alimento servido entre los dos.
create view public.v_conteos_inventario with (security_invoker = true) as
with par as (
  select t.*, lag(t.contado) over w as anterior, lag(t.cambio) over w as cambio_anterior, lag(t.conteo_fecha) over w as anterior_fecha
    from public.v_tramos_inventario t
  window w as (partition by t.centro_id, t.producto_clave, t.unidad_base order by t.tramo)
),
servido as (
  select s.centro_id, s.etapa_alimento, s.fecha, sum(s.kg) as kg
    from public.v_alimento_servido s
   group by s.centro_id, s.etapa_alimento, s.fecha
),
cuenta as (
  select p.conteo_id, p.centro_id, p.conteo_fecha, p.conteo_en, p.producto_clave, p.producto, p.unidad_base, p.contado, p.anterior_fecha,
         case when p.se_compara then p.anterior + p.cambio_anterior - coalesce(sum(s.kg), 0) end as esperado
    from par p
    left join servido s on p.categoria = 'alimento' and s.centro_id = p.centro_id and s.etapa_alimento = p.etapa_alimento
                       and s.fecha > p.anterior_fecha and s.fecha <= p.conteo_fecha
   where p.tramo > 0
   group by p.conteo_id, p.centro_id, p.conteo_fecha, p.conteo_en, p.producto_clave, p.producto, p.unidad_base, p.contado,
            p.anterior_fecha, p.se_compara, p.anterior, p.cambio_anterior
)
select c.conteo_id as id, c.centro_id, c.conteo_fecha as fecha, c.conteo_en as capturado_en, c.producto_clave, c.producto,
       c.unidad_base, c.contado, c.esperado, c.contado - c.esperado as diferencia, c.anterior_fecha as conteo_anterior_fecha
  from cuenta c;

-- Lo que se escribió y no corresponde a ningún producto: hay que ligarlo o darlo de alta.
create view public.v_nombres_por_ligar with (security_invoker = true) as
select n.clave as producto_clave,
       (array_agg(n.producto order by n.capturado_en desc, n.id))[1] as producto,
       count(*)::integer as veces,
       count(distinct n.centro_id)::integer as centros,
       max(n.fecha) as ultima_fecha
  from (
    select m.*, public.clave_insumo(m.producto) as clave
      from public.v_movimientos_inventario m
     where m.insumo_id is null
  ) n
 where n.clave <> ''
 group by n.clave;

-- -----------------------------------------------------------------------------
-- Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on function public.veo_rutina(uuid, text) from public, anon, authenticated;
grant execute on function public.veo_rutina(uuid, text) to authenticated, service_role;

revoke all on table
  public.v_alimento_servido, public.v_movimientos_inventario, public.v_tramos_inventario, public.v_existencias,
  public.v_conteos_inventario, public.v_nombres_por_ligar
  from public, anon, authenticated;
grant select on table
  public.v_alimento_servido, public.v_movimientos_inventario, public.v_tramos_inventario, public.v_existencias,
  public.v_conteos_inventario, public.v_nombres_por_ligar
  to authenticated, service_role;
