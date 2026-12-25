-- =============================================================================
-- MurlotApp · 0033_separaciones_en_cualquier_orden.sql
-- (RF-CEN-05, RF-CEN-08)
--   - Anular una separación y capturar en la parvada nueva da lo mismo en cualquier orden.
--     Con capturas en la nueva, la anulación ya se rechazaba (0021). Si la anulación llegaba
--     primero, la captura se quedaba en una parvada archivada y sus aves contaban también en
--     la de origen.
--   - Mortalidad acumulada: las aves que le entraron de fuera a una parvada que se separó
--     cuentan como nuevas cuando se junta con la de origen.
-- No cambia tablas, vistas ni permisos: la app publicada sigue igual. No corrige lo ya guardado.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. La separación vuelve a valer
-- -----------------------------------------------------------------------------

-- Llega una captura vigente que nombra a una parvada (como suya o como destino) cuya
-- separación está anulada: se le quita la anulación, que reactiva la parvada
-- (aplicar_movimiento_parvada), y queda constancia en conflictos_sincronizacion. La captura
-- nunca se rechaza. Es la misma pregunta que hace validar_reglas_operacion() al anular.
--   - «anulado» conserva su marca de hora: el reenvío de esa anulación, con la misma marca, no
--     vuelve a ganar; una anulación nueva, sí, y pasa por la revisión de siempre.
--   - Quitar la anulación es otra actualización de capturas y vuelve a pasar por aquí: si la
--     parvada de origen también salió de una separación anulada, se recupera igual.
--   - El aviso pide juntar con la fecha de la separación: si la de origen ya se contó después,
--     juntar con la fecha de hoy sumaría otra vez esas aves a lo contado.
--   - El renglón se bloquea antes de leerlo: si la anulación y la captura llegan a la vez, la
--     segunda espera y ve lo que dejó la primera.
create function public.recuperar_separacion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_separacion public.capturas%rowtype;
  v_codigo text;
begin
  if (new.datos -> 'anulado') is not distinct from 'true'::jsonb then
    return null;
  end if;

  for v_id in
    select distinct x.id
      from (values (public.parvada_de_captura(new.parvada_id, new.datos)),
                   (public.uuid_o_nulo(new.datos ->> 'parvada_destino'))) as x (id)
     where x.id <> new.id
     order by x.id
  loop
    -- La parvada nueva tiene como id el de la captura que la separó.
    select * into v_separacion
      from public.capturas c
     where c.id = v_id and c.centro_id = new.centro_id
       for no key update;
    continue when not found
      or public.codigo_de_plantilla(v_separacion.plantilla_id) is distinct from 'R-07'
      or v_separacion.datos ->> 'tipo' is distinct from 'separar'
      or (v_separacion.datos -> 'anulado') is distinct from 'true'::jsonb;

    update public.capturas c
       set datos = c.datos || '{"anulado": false}'::jsonb
     where c.id = v_id;

    select p.codigo into v_codigo from public.parvadas p where p.id = v_id;
    -- Directo y no con registrar_conflicto_sincronizacion(): quien envía la bitácora puede no
    -- tener permiso de registrar movimientos. Una por cada vez que se recupera.
    insert into public.conflictos_sincronizacion
      (captura_id, centro_id, campo, valor_a, valor_b, valor_final, dispositivo_a, dispositivo_b)
    select v_id, new.centro_id, 'Separación anulada', to_jsonb('Anulada'::text), t.texto, t.texto,
           v_separacion.dispositivo, new.dispositivo
      from (select to_jsonb(format('Vuelve a valer: llegó una captura de %s. Si no se separó, júntala con la de origen, con la fecha de la separación.', v_codigo)) as texto) t;
  end loop;
  return null;
end;
$$;

comment on function public.recuperar_separacion() is
  'Una captura vigente en una parvada cuya separación se anuló le quita la anulación y deja constancia. Interna.';

-- Va después de capturas_movimiento_parvada (orden alfabético): un cierre ya quedó aplicado.
create trigger capturas_recuperar_separacion after insert or update on public.capturas
  for each row execute function public.recuperar_separacion();

revoke all on function public.recuperar_separacion() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Aves que regresan
-- -----------------------------------------------------------------------------

-- Igual que en 0020, salvo «alojadas». La misma cuenta está en aplicarEventos()
-- (src/lib/dominio/aves.ts).
create or replace function public.resumen_aves(parvada uuid)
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
           -- SUPUESTO: no regresan más de las que salieron de aquí a otra parvada; las de más le entraron de
           -- fuera a la descendiente y aquí son nuevas.
           pv.hembras_iniciales + pv.machos_iniciales + s.entradas - least(s.regresan, s.traspasos) as alojadas,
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
