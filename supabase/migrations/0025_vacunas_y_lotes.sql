-- =============================================================================
-- MurlotApp · 0025_vacunas_y_lotes.sql
--   - Calendario de vacunas (RF-CEN-09): una vacuna aplicada tarde cuenta para su
--     dosis, y una dosis se puede aplazar o declarar ya aplicada (R-27).
--   - Campo ve las vacunas registradas (matriz de docs/02 §9). Antes no podía leerlas
--     y una aplicada le salía como vencida.
--   - Lotes de incubación (RF-CEN-11): cada uno dice sobre qué huevos se calcula su
--     porcentaje de nacimiento.
-- Las vistas conservan sus columnas y su orden; las nuevas van al final.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Quién ve las capturas de vacunas
-- -----------------------------------------------------------------------------

-- Igual que en 0007, más campo en R-05 y R-27. Verlas no le permite enviarlas.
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
         when 'R-05' then public.tengo_rol_en_centro(centro, array['direccion', 'mvz', 'compras', 'responsable_centro', 'campo']::public.rol_app[])
         when 'R-27' then public.tengo_rol_en_centro(centro, array['direccion', 'mvz', 'compras', 'responsable_centro', 'campo']::public.rol_app[])
         else public.tengo_rol_en_centro(centro, array['direccion', 'mvz', 'compras', 'responsable_centro']::public.rol_app[])
       end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Calendario de vacunas
-- -----------------------------------------------------------------------------

-- Una dosis es una vacuna del plan en una semana de edad de una parvada. Su fecha
-- efectiva es la nueva si se aplazó; si no, la programada.
--
-- Qué aplicación (R-05) cuenta para cada dosis: las dosis de una misma vacuna se
-- reparten el tiempo en ventanas seguidas que no se enciman, así que una aplicación
-- nunca cubre dos dosis.
--   - La primera ventana empieza 21 días antes de su fecha. La última no termina.
--   - Las demás empiezan 21 días antes de su fecha efectiva o, si la dosis anterior
--     está a menos de 42 días, a la mitad entre las dos; nunca el mismo día de la
--     dosis anterior ni antes.
--   - Aplazar una dosis que está a 42 días o más de la anterior no atrasa el inicio de
--     su ventana: si el biológico llega antes de la nueva fecha y se aplica, cuenta.
--   - Si en una ventana caen varias, vale la más cercana a la fecha efectiva.
-- SUPUESTO: los 21 días, por confirmar con el MVZ.
--
-- Como en 0021, lo registrado en la parvada de la que se separó, antes o el mismo día
-- de la separación, vale también para la nueva: las aplicaciones y las decisiones.
-- SUPUESTO: al juntar rige el calendario de la parvada que recibe.
--
-- Solo cuenta lo capturado en el centro de la parvada, y una fecha imposible (un año mal
-- escrito) no vale como decisión: la dosis sigue en su fecha y avisando.
-- SUPUESTO: se aplaza a lo más 180 días.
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
linaje (parvada_id, centro_id, fecha_nacimiento, registrada_id, hasta) as (
  -- hasta: último día en que lo registrado en «registrada_id» le tocó a estas aves.
  select pv.id, pv.centro_id, pv.fecha_nacimiento, pv.id, 'infinity'::date
    from public.parvadas pv
   where pv.activa and pv.archivado_en is null
  union
  select l.parvada_id, l.centro_id, l.fecha_nacimiento, hija.origen_parvada_id, least(l.hasta, hija.fecha_alta)
    from linaje l
    join public.parvadas hija on hija.id = l.registrada_id
   where hija.origen_parvada_id is not null and hija.fecha_alta is not null
),
registro as (
  select l.parvada_id, r.codigo, r.id, r.fecha, r.capturado_en, r.datos, r.datos ->> 'vacuna' as vacuna, l.fecha_nacimiento,
         -- El patrón evita que un número imposible deje sin leer todo el calendario.
         case when r.datos ->> 'semana_plan' ~ '^\d{1,3}$' then (r.datos ->> 'semana_plan')::integer end as semana_plan
    from public.v_capturas_rutina r
    join linaje l on l.registrada_id = r.parvada_id and l.centro_id = r.centro_id and r.fecha <= l.hasta
   where r.codigo in ('R-05', 'R-27')
),
decision as (
  -- La que vale es la más reciente, aunque otra más vieja llegue después. Lleva la
  -- semana del plan: si el plan cambia de semana, deja de aplicar.
  select distinct on (r.parvada_id, r.vacuna, r.semana_plan)
         r.parvada_id, r.vacuna, r.semana_plan as semana_edad,
         case when r.datos ->> 'decision' = 'aplazada'
               and public.fecha_o_nula(r.datos ->> 'nueva_fecha') between r.fecha and r.fecha + 180
              then public.fecha_o_nula(r.datos ->> 'nueva_fecha') end as nueva_fecha,
         -- Nadie sabe hoy que algo «ya se aplicó» mañana: una fecha posterior al día en
         -- que se capturó no da la dosis por hecha. Una anterior al nacimiento, tampoco.
         case when r.datos ->> 'decision' = 'ya_aplicada'
               and public.fecha_o_nula(r.datos ->> 'fecha_aplicacion') between r.fecha_nacimiento
                   and greatest(r.fecha, (r.capturado_en at time zone 'America/Mexico_City')::date)
              then public.fecha_o_nula(r.datos ->> 'fecha_aplicacion') end as fecha_declarada,
         r.datos ->> 'motivo' as motivo, nullif(trim(r.datos ->> 'nota'), '') as nota
    from registro r
   where r.codigo = 'R-27'
   order by r.parvada_id, r.vacuna, r.semana_plan, r.capturado_en desc, r.id desc
),
dosis as (
  -- Dos renglones del plan con la misma vacuna y semana (uno de la red y otro de la
  -- línea) son la misma dosis. «corrida»: su fecha efectiva, sin quedar antes que la de
  -- una dosis anterior que se aplazó mucho.
  select p.parvada_id, p.vacuna, p.semana_edad, p.fecha_programada,
         coalesce(d.nueva_fecha, p.fecha_programada) as fecha_efectiva,
         d.nueva_fecha, d.fecha_declarada, d.motivo, d.nota,
         max(coalesce(d.nueva_fecha, p.fecha_programada))
           over (partition by p.parvada_id, p.vacuna order by p.semana_edad) as corrida
    from (select distinct parvada_id, vacuna, semana_edad, fecha_programada from prog) p
    left join decision d on d.parvada_id = p.parvada_id and d.vacuna = p.vacuna and d.semana_edad = p.semana_edad
),
con_previa as (
  select d.*, lag(d.corrida) over (partition by d.parvada_id, d.vacuna order by d.semana_edad) as previa
    from dosis d
),
con_inicio as (
  select c.*,
         case when c.previa is null then least(c.fecha_programada, c.fecha_efectiva) - 21
              else greatest(b.toca - least(21, (b.toca - c.previa) / 2), c.previa + 1)
         end as inicio
    from con_previa c
    cross join lateral (
      select case when c.fecha_programada - c.previa >= 42 then least(c.fecha_programada, c.corrida) else c.corrida end as toca
    ) b
),
ventana as (
  select i.*, lead(i.inicio) over (partition by i.parvada_id, i.vacuna order by i.semana_edad) as fin
    from con_inicio i
),
aplicada as (
  select distinct on (w.parvada_id, w.vacuna, w.semana_edad)
         w.parvada_id, w.vacuna, w.semana_edad, r.id as vacunacion_id, r.fecha as fecha_aplicada
    from ventana w
    join registro r on r.codigo = 'R-05' and r.parvada_id = w.parvada_id and r.vacuna = w.vacuna
                   and r.fecha >= w.inicio and (w.fin is null or r.fecha < w.fin)
   order by w.parvada_id, w.vacuna, w.semana_edad, abs(r.fecha - w.fecha_efectiva), r.fecha, r.capturado_en, r.id
)
select p.parvada_id, p.centro_id, p.parvada_codigo, p.plan_id, p.vacuna, p.nombre, p.via, p.semana_edad,
       p.fecha_programada, a.vacunacion_id,
       coalesce(a.fecha_aplicada, w.fecha_declarada) as fecha_aplicada,
       case
         when a.vacunacion_id is not null or w.fecha_declarada is not null then 'aplicada'
         when w.fecha_efectiva < public.hoy_mx() - 28 then 'sin_registro'
         when w.fecha_efectiva < public.hoy_mx() then 'vencida'
         when w.fecha_efectiva = public.hoy_mx() then 'hoy'
         when w.fecha_efectiva <= public.hoy_mx() + 7 then 'proxima'
         else 'futura'
       end as estado,
       w.fecha_efectiva,
       case when w.nueva_fecha is not null then w.motivo end as aplazada_motivo,
       case when w.nueva_fecha is not null then w.nota end as aplazada_nota,
       -- Declarada: «ya se aplicó», sin registro ni foto. Una aplicación registrada le gana.
       (a.vacunacion_id is null and w.fecha_declarada is not null) as declarada
  from prog p
  join ventana w on w.parvada_id = p.parvada_id and w.vacuna = p.vacuna and w.semana_edad = p.semana_edad
  left join aplicada a on a.parvada_id = p.parvada_id and a.vacuna = p.vacuna and a.semana_edad = p.semana_edad;

-- -----------------------------------------------------------------------------
-- 3. Lotes de incubación
-- -----------------------------------------------------------------------------

-- El porcentaje se calcula aquí y no se lee de la captura: un lote sin los huevos que
-- pasaron a nacedora (los de la versión 1, o si no se anotaron) lo da sobre los que
-- entraron, y base_nacimiento dice cuál fue. Mismo redondeo que al capturar.
create or replace view public.v_lotes_incubacion with (security_invoker = true) as
select l.id, l.centro_id, l.fecha, l.capturado_en, l.creado_por, l.datos,
       public.uuid_o_nulo(l.datos ->> 'incubadora') as incubadora_area_id,
       public.fecha_o_nula(l.datos ->> 'fecha_ingreso') as fecha_ingreso,
       l.datos ->> 'linea' as linea,
       n.ingresados::integer as huevos_ingresados,
       public.numero_captura(l.datos -> 'descartados')::integer as descartados,
       public.uuid_o_nulo(l.datos ->> 'nacedora') as nacedora_area_id,
       public.fecha_o_nula(l.datos ->> 'fecha_nacedora') as fecha_nacedora,
       public.fecha_o_nula(l.datos ->> 'fecha_eclosion') as fecha_eclosion,
       n.vivos::integer as nacidos_vivos,
       public.numero_captura(l.datos -> 'nacidos_muertos')::integer as nacidos_muertos,
       public.numero_captura(l.datos -> 'no_nacidos')::integer as no_nacidos,
       public.numero_captura(l.datos -> 'hembras')::integer as hembras,
       public.numero_captura(l.datos -> 'machos')::integer as machos,
       round(n.vivos / coalesce(nullif(n.a_nacedora, 0), nullif(n.ingresados, 0)) * 100, 1) as porcentaje_nacimiento,
       case
         when l.datos ? 'nacidos_vivos' then 'eclosionado'
         when l.datos ? 'nacedora' or l.datos ? 'fecha_nacedora' then 'en_nacedora'
         else 'cargado'
       end as estado,
       l.plantilla_id, l.plantilla_version,
       n.a_nacedora::integer as huevos_a_nacedora,
       round(n.vivos / nullif(n.ingresados, 0) * 100, 1) as porcentaje_sobre_ingresados,
       case when n.a_nacedora > 0 then 'nacedora' when n.ingresados > 0 then 'ingresados' end as base_nacimiento
  from public.v_capturas_rutina l
  cross join lateral (
    select public.numero_captura(l.datos -> 'nacidos_vivos') as vivos,
           public.numero_captura(l.datos -> 'huevos_ingresados') as ingresados,
           public.numero_captura(l.datos -> 'huevos_a_nacedora') as a_nacedora
  ) n
 where l.codigo = 'R-04';

-- -----------------------------------------------------------------------------
-- 4. Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on function public.puedo_ver_captura(uuid, uuid) from public, anon, authenticated;
grant execute on function public.puedo_ver_captura(uuid, uuid) to authenticated, service_role;

revoke all on table public.v_calendario_vacunas, public.v_lotes_incubacion from public, anon, authenticated;
grant select on table public.v_calendario_vacunas, public.v_lotes_incubacion to authenticated, service_role;
