-- =============================================================================
-- MurlotApp · 0021_movimientos_de_parvada.sql
-- Lo que provoca cada movimiento de parvada (R-07) además de cambiar el número de
-- aves (RF-CEN-08): separar crea la parvada nueva, cerrar la cierra, un traslado la
-- cambia de corral y anular deshace lo anterior.
--
-- Reglas:
--   - La parvada nueva de una separación tiene como id el id de la captura que la
--     creó: reenviar no duplica y el celular la conoce antes de tener señal.
--   - Todo se recalcula con las capturas vigentes; nada se acumula.
--   - Mover o vacunar más aves que las que calcula la app ya no se rechaza: se
--     guarda y queda en «sin_cuadrar» hasta el siguiente conteo. Un rechazo dejaba
--     atorado en el celular algo que sí pasó en el corral.
--   - Anular es enviar la misma captura con datos.anulado = true.
--
-- También: la parvada separada conserva las vacunas que ya traía (RF-CEN-09) y la
-- lista de centros para registrar una salida a otro.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Reglas al guardar
-- -----------------------------------------------------------------------------

-- R-14 queda igual que en 0007.
create or replace function public.validar_reglas_operacion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_codigo text := public.codigo_de_plantilla(new.plantilla_id);
  v_tipo text := new.datos ->> 'tipo';
  v_anulado boolean := (new.datos -> 'anulado') is not distinct from 'true'::jsonb;
  v_parvada uuid;
  v_destino uuid;
  v_campo text;
  v_km_ini numeric;
  v_km_fin numeric;
  v_km_ant numeric;
begin
  if v_codigo in ('R-05', 'R-07') then
    -- Reenvío: «insert … on conflict do nothing» pasa por aquí aunque la captura ya
    -- exista, y quizá con solo una parte de sus datos. Si algo cambia, se revisa en
    -- la actualización, ya con todo junto.
    if tg_op = 'INSERT' and exists (select 1 from public.capturas c where c.id = new.id) then
      return new;
    end if;

    -- SUPUESTO: tope de un millón por captura. No compara con las aves presentes:
    -- solo evita que un número imposible deje sin leer las vistas de todo el centro.
    foreach v_campo in array array['aves_vacunadas', 'aves', 'hembras', 'machos'] loop
      if public.numero_captura(new.datos -> v_campo) not between 0 and 1000000 then
        raise exception 'Revisa el número de aves: debe estar entre 0 y 1,000,000.' using errcode = '22023';
      end if;
    end loop;

    v_parvada := public.parvada_de_captura(new.parvada_id, new.datos);
    if (v_parvada is not null or (v_codigo = 'R-07' and v_tipo = 'separar'))
       and not exists (select 1 from public.parvadas p where p.id = v_parvada and p.centro_id = new.centro_id) then
      raise exception 'La parvada no es de este centro.' using errcode = '22023';
    end if;
  end if;

  if v_codigo = 'R-07' then
    if tg_op = 'UPDATE' and old.datos ->> 'tipo' = 'separar'
       and (v_tipo is distinct from 'separar'
            or v_parvada is distinct from public.parvada_de_captura(old.parvada_id, old.datos)) then
      raise exception 'Una separación guardada no cambia de tipo ni de parvada. Anúlala y registra el movimiento correcto.'
        using errcode = '22023';
    end if;

    if v_anulado then
      if v_tipo = 'separar'
         and (tg_op = 'INSERT' or (old.datos -> 'anulado') is distinct from 'true'::jsonb)
         and exists (
           select 1 from public.capturas c
            where (public.parvada_de_captura(c.parvada_id, c.datos) = new.id
                   or public.uuid_o_nulo(c.datos ->> 'parvada_destino') = new.id)
              and c.centro_id = new.centro_id
              and c.id <> new.id
              and (c.datos -> 'anulado') is distinct from 'true'::jsonb
         ) then
        raise exception 'Ya hay capturas en la parvada nueva. Júntala con la de origen.' using errcode = '22023';
      end if;
    elsif v_tipo = 'juntar' then
      v_destino := public.uuid_o_nulo(new.datos ->> 'parvada_destino');
      if v_destino = v_parvada then
        raise exception 'Una parvada no se junta con ella misma.' using errcode = '22023';
      end if;
      if not exists (select 1 from public.parvadas p where p.id = v_destino and p.centro_id = new.centro_id) then
        raise exception 'La parvada con la que juntas no es de este centro.' using errcode = '22023';
      end if;
    elsif v_tipo = 'salida_centro' then
      if public.uuid_o_nulo(new.datos ->> 'centro_destino') = new.centro_id then
        raise exception 'El centro de destino es este mismo centro.' using errcode = '22023';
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

-- -----------------------------------------------------------------------------
-- 2. Corral
-- -----------------------------------------------------------------------------

-- Pone la parvada en el corral de su último traslado vigente, en el orden del libro.
-- «quitado» son los datos del traslado que dejó de contar, si lo hubo: solo entonces,
-- y si no queda otro, regresa al corral con el que se separó o al «de corral» del que
-- se quitó. Interna.
create function public.recalcular_corral_parvada(parvada uuid, centro uuid, quitado jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_area uuid;
begin
  select a.id into v_area
    from public.capturas c
    join public.areas a on a.id = public.uuid_o_nulo(c.datos ->> 'a_corral') and a.centro_id = c.centro_id
   where public.parvada_de_captura(c.parvada_id, c.datos) = recalcular_corral_parvada.parvada
     and c.centro_id = recalcular_corral_parvada.centro
     and public.codigo_de_plantilla(c.plantilla_id) = 'R-07'
     and c.datos ->> 'tipo' in ('traslado', 'sexado')
     and (c.datos -> 'anulado') is distinct from 'true'::jsonb
   order by public.fecha_efectiva(c.fecha, c.datos) desc, coalesce(c.capturado_inicial_en, c.capturado_en) desc, c.id desc
   limit 1;

  if v_area is null and quitado is not null then
    select a.id into v_area
      from (
        select 1 as prioridad, public.uuid_o_nulo(c.datos ->> 'a_corral') as area
          from public.capturas c
         where c.id = recalcular_corral_parvada.parvada
           and public.codigo_de_plantilla(c.plantilla_id) = 'R-07'
           and c.datos ->> 'tipo' = 'separar'
        union all
        select 2, public.uuid_o_nulo(quitado ->> 'de_corral')
      ) o
      join public.areas a on a.id = o.area and a.centro_id = recalcular_corral_parvada.centro
     order by o.prioridad
     limit 1;
  end if;

  if v_area is not null then
    update public.parvadas p
       set area_id = v_area
     where p.id = recalcular_corral_parvada.parvada
       and p.centro_id = recalcular_corral_parvada.centro
       and p.area_id is distinct from v_area;
  end if;
end;
$$;

-- Solo actúa con un traslado o sexado que trae corral: cualquier otro movimiento
-- desharía el corral que alguien cambió al editar la parvada.
create or replace function public.actualizar_area_parvada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parvada uuid := public.parvada_de_captura(new.parvada_id, new.datos);
  v_antes uuid;
  v_mueve boolean;
  v_movia boolean := false;
begin
  if public.codigo_de_plantilla(new.plantilla_id) is distinct from 'R-07' then
    return null;
  end if;
  v_mueve := coalesce(new.datos ->> 'tipo' in ('traslado', 'sexado'), false)
             and public.uuid_o_nulo(new.datos ->> 'a_corral') is not null
             and (new.datos -> 'anulado') is distinct from 'true'::jsonb;
  if tg_op = 'UPDATE' then
    v_antes := public.parvada_de_captura(old.parvada_id, old.datos);
    v_movia := coalesce(old.datos ->> 'tipo' in ('traslado', 'sexado'), false)
               and public.uuid_o_nulo(old.datos ->> 'a_corral') is not null
               and (old.datos -> 'anulado') is distinct from 'true'::jsonb;
  end if;

  if v_movia and (not v_mueve or v_antes is distinct from v_parvada) then
    perform public.recalcular_corral_parvada(v_antes, new.centro_id, old.datos);
  end if;
  if v_mueve then
    perform public.recalcular_corral_parvada(v_parvada, new.centro_id, null);
  end if;
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Separar y cerrar
-- -----------------------------------------------------------------------------

-- Cierra la parvada con su último cierre vigente; si ya no queda ninguno, la reabre.
-- Una parvada que alguien desactivó a mano (sin fecha de cierre) no se toca. Interna.
create function public.recalcular_cierre_parvada(parvada uuid, centro uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cierre record;
begin
  select public.fecha_efectiva(c.fecha, c.datos) as fecha, nullif(trim(c.datos ->> 'motivo'), '') as motivo
    into v_cierre
    from public.capturas c
   where public.parvada_de_captura(c.parvada_id, c.datos) = recalcular_cierre_parvada.parvada
     and c.centro_id = recalcular_cierre_parvada.centro
     and public.codigo_de_plantilla(c.plantilla_id) = 'R-07'
     and c.datos ->> 'tipo' = 'cierre'
     and (c.datos -> 'anulado') is distinct from 'true'::jsonb
   order by public.fecha_efectiva(c.fecha, c.datos) desc, coalesce(c.capturado_inicial_en, c.capturado_en) desc, c.id desc
   limit 1;

  if found then
    update public.parvadas p
       set activa = false, cerrada_en = v_cierre.fecha, motivo_cierre = v_cierre.motivo
     where p.id = recalcular_cierre_parvada.parvada
       and p.centro_id = recalcular_cierre_parvada.centro
       and (p.activa, p.cerrada_en, p.motivo_cierre) is distinct from (false, v_cierre.fecha, v_cierre.motivo);
  else
    update public.parvadas p
       set activa = p.archivado_en is null, cerrada_en = null, motivo_cierre = null
     where p.id = recalcular_cierre_parvada.parvada
       and p.centro_id = recalcular_cierre_parvada.centro
       and p.cerrada_en is not null;
  end if;
end;
$$;

create function public.aplicar_movimiento_parvada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parvada uuid;
  v_antes uuid;
  v_tipo text := new.datos ->> 'tipo';
  v_tipo_antes text;
  v_anulado boolean := (new.datos -> 'anulado') is not distinct from 'true'::jsonb;
  v_estaba_anulado boolean := false;
  v_hembras integer;
  v_machos integer;
  v_origen public.parvadas%rowtype;
  v_area uuid;
  v_codigo text;
  v_intento integer := 1;
  v_restriccion text;
begin
  if public.codigo_de_plantilla(new.plantilla_id) is distinct from 'R-07' then
    return null;
  end if;
  v_parvada := public.parvada_de_captura(new.parvada_id, new.datos);
  if tg_op = 'UPDATE' then
    v_antes := public.parvada_de_captura(old.parvada_id, old.datos);
    v_tipo_antes := old.datos ->> 'tipo';
    v_estaba_anulado := (old.datos -> 'anulado') is not distinct from 'true'::jsonb;
  end if;

  if v_tipo = 'separar' then
    -- La misma cuenta que hace el libro al restarlas de la parvada de origen.
    v_hembras := public.numero_captura(new.datos -> 'hembras');
    v_machos := public.numero_captura(new.datos -> 'machos');
    if v_hembras is null and v_machos is null then
      v_hembras := public.numero_captura(new.datos -> 'aves');
    end if;
    v_hembras := coalesce(v_hembras, 0);
    v_machos := coalesce(v_machos, 0);

    if v_tipo_antes = 'separar' then
      -- Código, corral, línea y etapa no se tocan: pudieron editarse después.
      update public.parvadas p
         set hembras_iniciales = v_hembras,
             machos_iniciales = v_machos,
             -- De ella dependen las vacunas que ya traía y desde cuándo le tocan rutinas.
             fecha_alta = public.fecha_efectiva(new.fecha, new.datos),
             activa = case when v_anulado then false
                           when v_estaba_anulado then p.cerrada_en is null
                           else p.activa end,
             archivado_en = case when v_anulado then coalesce(p.archivado_en, now())
                                 when not v_estaba_anulado then p.archivado_en end
       where p.id = new.id
         and p.origen_parvada_id = v_parvada
         and p.centro_id = new.centro_id;
    else
      -- Esta función se salta los permisos por fila: sin esta revisión, un id elegido
      -- a propósito tocaría una parvada ajena.
      if exists (select 1 from public.parvadas p where p.id = new.id) then
        raise exception 'Ya existe una parvada con el id de esta separación.' using errcode = '22023';
      end if;
      select * into strict v_origen from public.parvadas p where p.id = v_parvada and p.centro_id = new.centro_id;
      select a.id into v_area
        from public.areas a
       where a.id = public.uuid_o_nulo(new.datos ->> 'a_corral') and a.centro_id = new.centro_id;
      v_codigo := coalesce(nullif(trim(new.datos ->> 'codigo_nuevo'), ''), v_origen.codigo || '-B');

      -- Un código repetido nunca se rechaza (dejaría atoradas las capturas de la
      -- parvada nueva): se numera. Se intenta guardar en vez de preguntar antes,
      -- porque dos envíos con el mismo código pueden llegar a la vez.
      loop
        begin
          insert into public.parvadas (
            id, centro_id, area_id, linea_id, codigo, lote_origen, fecha_nacimiento, hembras_iniciales, machos_iniciales,
            etapa, destino, activa, archivado_en, origen_parvada_id, fecha_alta
          )
          values (
            new.id, new.centro_id, coalesce(v_area, v_origen.area_id), v_origen.linea_id,
            v_codigo || case when v_intento > 1 then '-' || v_intento else '' end,
            v_origen.lote_origen, v_origen.fecha_nacimiento, v_hembras, v_machos,
            v_origen.etapa, v_origen.destino, not v_anulado, case when v_anulado then now() end,
            v_origen.id, public.fecha_efectiva(new.fecha, new.datos)
          );
          exit;
        exception when unique_violation then
          get stacked diagnostics v_restriccion = constraint_name;
          if v_restriccion <> 'parvadas_codigo_unico' then
            raise exception 'Ya existe una parvada con el id de esta separación.' using errcode = '22023';
          end if;
          v_intento := v_intento + 1;
        end;
      end loop;
    end if;
  end if;

  if v_tipo_antes = 'cierre' and (v_tipo is distinct from 'cierre' or v_antes is distinct from v_parvada) then
    perform public.recalcular_cierre_parvada(v_antes, new.centro_id);
  end if;
  if v_tipo = 'cierre' then
    perform public.recalcular_cierre_parvada(v_parvada, new.centro_id);
  end if;
  return null;
end;
$$;

create trigger capturas_movimiento_parvada after insert or update on public.capturas
  for each row execute function public.aplicar_movimiento_parvada();

-- -----------------------------------------------------------------------------
-- 4. Vacunas de una parvada separada y lista de centros
-- -----------------------------------------------------------------------------

-- Igual que en 0007 (mismas columnas), y además una vacuna cuenta si se le aplicó a
-- la parvada de la que se separó, a cualquier nivel, antes o el mismo día de la
-- separación: esas aves ya la traían.
-- SUPUESTO: al juntar rige el calendario de la parvada que recibe.
create or replace view public.v_calendario_vacunas with (security_invoker = true) as
with recursive prog as (
  select pv.id as parvada_id, pv.centro_id, pv.codigo as parvada_codigo, pl.id as plan_id,
         pl.vacuna, pl.nombre, pl.via, pl.semana_edad,
         (pv.fecha_nacimiento + pl.semana_edad * 7) as fecha_programada
    from public.parvadas pv
    join public.planes_vacunacion pl
      on pl.activo and (pl.linea_id is null or pl.linea_id = pv.linea_id)
   where pv.activa and pv.archivado_en is null
),
linaje (parvada_id, vacunada_id, hasta) as (
  -- hasta: último día en que una vacuna de «vacunada_id» le tocó a estas aves.
  select pv.id, pv.id, 'infinity'::date
    from public.parvadas pv
   where pv.activa and pv.archivado_en is null
  union
  select l.parvada_id, hija.origen_parvada_id, least(l.hasta, hija.fecha_alta)
    from linaje l
    join public.parvadas hija on hija.id = l.vacunada_id
   where hija.origen_parvada_id is not null and hija.fecha_alta is not null
),
apl as (
  -- Una aplicación cubre la dosis del plan más cercana en fecha de esa vacuna.
  select distinct on (p.parvada_id, p.plan_id)
         p.parvada_id, p.plan_id, v.id as vacunacion_id, v.fecha as fecha_aplicada
    from prog p
    join linaje l on l.parvada_id = p.parvada_id
    join public.v_vacunaciones v on v.parvada_id = l.vacunada_id and v.vacuna = p.vacuna and v.fecha <= l.hasta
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

-- Centros a los que pueden salir aves. Cada quien ve solo su centro en la tabla; de
-- los demás, el personal interno recibe id, código y nombre, y nada más.
-- SUPUESTO: también los que todavía no usan la app (activo = false).
create function public.centros_de_la_red()
returns table (id uuid, codigo text, nombre text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.codigo, c.nombre
    from public.centros c
   where c.archivado_en is null
     and public.es_personal_interno()
   order by c.nombre;
$$;

-- -----------------------------------------------------------------------------
-- 5. Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on function
  public.validar_reglas_operacion(), public.actualizar_area_parvada(), public.aplicar_movimiento_parvada(),
  public.recalcular_corral_parvada(uuid, uuid, jsonb), public.recalcular_cierre_parvada(uuid, uuid),
  public.centros_de_la_red()
  from public, anon, authenticated;
grant execute on function public.centros_de_la_red() to authenticated, service_role;

revoke all on table public.v_calendario_vacunas from public, anon, authenticated;
grant select on table public.v_calendario_vacunas to authenticated, service_role;
