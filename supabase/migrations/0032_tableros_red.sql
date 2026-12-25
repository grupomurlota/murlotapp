-- =============================================================================
-- MurlotApp · 0032_tableros_red.sql
-- Tableros de toda la red (RF-MAN-03, RF-MAN-10): las cifras de cada centro por semana.
--
-- Reglas:
--   - La semana es la del informe (0030): de sábado a viernes, con el sábado siguiente como
--     «corte». Una cifra de aquí es la misma del informe de ese centro; una prueba lo exige.
--   - Aquí no se divide ni se suma entre centros. Cada porcentaje sale como «_num» y «_den», y
--     la app los suma y divide en un solo lugar (src/lib/mando/tablero.ts): el promedio de los
--     porcentajes de dos centros no es el porcentaje de los dos.
--   - Cada bloque revisa su permiso en cada centro (docs/02 §9). Sin permiso va nulo y se
--     nombra en «sin_permiso»: nunca una cifra a medias.
--   - Un dato que nadie capturó va nulo, nunca en cero. Un centro no tiene semanas antes de
--     empezar a usar la app.
--   - Sin montos, y sin nombres de clientes, productores ni choferes.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Las cifras
-- -----------------------------------------------------------------------------

-- Desde qué día usa la app un centro. La misma regla que arranque_centros(): su fecha de
-- arranque o, si no tiene, su primera rutina. Si solo registra acopio, entregas o vehículos,
-- que no tienen tarea del día, desde el primero. Lo demás que no tiene tarea no cuenta: una
-- vacuna de meses atrás se puede anotar después. Nula si todavía no empieza. Interna.
create function public.inicio_en_la_app(centro uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select i.inicio
    from (select coalesce(
                   ce.fecha_arranque,
                   (select min(t.fecha) from public.tareas_rutina t where t.centro_id = ce.id),
                   (select min(c.fecha) from public.v_capturas_rutina c
                     where c.centro_id = ce.id and c.codigo in ('R-14', 'R-15', 'R-16'))) as inicio
            from public.centros ce
           where ce.id = inicio_en_la_app.centro) i
   where i.inicio <= public.hoy_mx();
$$;

-- El calendario de vacunas de las parvadas que ya se cerraron: v_calendario_vacunas solo trae las
-- activas. Una fila por dosis que tocaba antes del cierre. Son las reglas de esa vista (0025); si
-- cambia una allá, cambia aquí. Una prueba cierra una parvada y exige las mismas dosis. Interna:
-- no revisa permisos.
create function public.vacunas_de_parvadas_cerradas(p_centros uuid[])
returns table (parvada_id uuid, centro_id uuid, vacuna text, semana_edad integer, fecha_efectiva date, fecha_aplicada date)
language sql
stable
security definer
set search_path = ''
as $$
  with recursive cerrada as (
    select pv.id, pv.centro_id, pv.linea_id, pv.fecha_nacimiento, pv.cerrada_en
      from public.parvadas pv
     where pv.centro_id = any (p_centros) and not pv.activa and pv.cerrada_en is not null and pv.archivado_en is null
  ),
  prog as (
    select distinct c.id as parvada_id, pl.vacuna, pl.semana_edad, c.fecha_nacimiento + pl.semana_edad * 7 as fecha_programada
      from cerrada c
      join public.planes_vacunacion pl on pl.activo and (pl.linea_id is null or pl.linea_id = c.linea_id)
  ),
  linaje (parvada_id, centro_id, fecha_nacimiento, registrada_id, hasta) as (
    select c.id, c.centro_id, c.fecha_nacimiento, c.id, 'infinity'::date from cerrada c
    union
    select l.parvada_id, l.centro_id, l.fecha_nacimiento, hija.origen_parvada_id, least(l.hasta, hija.fecha_alta)
      from linaje l
      join public.parvadas hija on hija.id = l.registrada_id
     where hija.origen_parvada_id is not null and hija.fecha_alta is not null
  ),
  registro as (
    select l.parvada_id, r.codigo, r.id, r.fecha, r.capturado_en, r.datos, r.datos ->> 'vacuna' as vacuna, l.fecha_nacimiento,
           case when r.datos ->> 'semana_plan' ~ '^\d{1,3}$' then (r.datos ->> 'semana_plan')::integer end as semana_plan
      from public.v_capturas_rutina r
      join linaje l on l.registrada_id = r.parvada_id and l.centro_id = r.centro_id and r.fecha <= l.hasta
     where r.codigo in ('R-05', 'R-27')
  ),
  decision as (
    select distinct on (r.parvada_id, r.vacuna, r.semana_plan)
           r.parvada_id, r.vacuna, r.semana_plan as semana_edad,
           case when r.datos ->> 'decision' = 'aplazada'
                 and public.fecha_o_nula(r.datos ->> 'nueva_fecha') between r.fecha and r.fecha + 180
                then public.fecha_o_nula(r.datos ->> 'nueva_fecha') end as nueva_fecha,
           case when r.datos ->> 'decision' = 'ya_aplicada'
                 and public.fecha_o_nula(r.datos ->> 'fecha_aplicacion') between r.fecha_nacimiento
                     and greatest(r.fecha, (r.capturado_en at time zone 'America/Mexico_City')::date)
                then public.fecha_o_nula(r.datos ->> 'fecha_aplicacion') end as fecha_declarada
      from registro r
     where r.codigo = 'R-27'
     order by r.parvada_id, r.vacuna, r.semana_plan, r.capturado_en desc, r.id desc
  ),
  dosis as (
    select p.parvada_id, p.vacuna, p.semana_edad, p.fecha_programada,
           coalesce(d.nueva_fecha, p.fecha_programada) as fecha_efectiva, d.fecha_declarada,
           max(coalesce(d.nueva_fecha, p.fecha_programada))
             over (partition by p.parvada_id, p.vacuna order by p.semana_edad) as corrida
      from prog p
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
           w.parvada_id, w.vacuna, w.semana_edad, r.fecha as fecha_aplicada
      from ventana w
      join registro r on r.codigo = 'R-05' and r.parvada_id = w.parvada_id and r.vacuna = w.vacuna
                     and r.fecha >= w.inicio and (w.fin is null or r.fecha < w.fin)
     order by w.parvada_id, w.vacuna, w.semana_edad, abs(r.fecha - w.fecha_efectiva), r.fecha, r.capturado_en, r.id
  )
  select w.parvada_id, c.centro_id, w.vacuna, w.semana_edad, w.fecha_efectiva, coalesce(a.fecha_aplicada, w.fecha_declarada)
    from ventana w
    join cerrada c on c.id = w.parvada_id and w.fecha_efectiva < c.cerrada_en
    left join aplicada a on a.parvada_id = w.parvada_id and a.vacuna = w.vacuna and a.semana_edad = w.semana_edad;
$$;

-- Los bloques de cada centro y corte, del más viejo al más reciente. Interna: no revisa
-- permisos. Un bloque nulo es algo que el centro no tiene (sus módulos o sus rutinas no lo
-- incluyen y no hay datos).
--
-- Lee lo mismo que contenido_informe() y con las mismas reglas, pero todas las semanas de una
-- vez: pedir un informe por centro y por semana arma el libro de cada parvada decenas de veces.
-- Si cambia una regla allá, cambia aquí.
--
-- SUPUESTO: mortalidad de la semana = muertas entre el promedio de aves presentes en los días
-- con bitácora de esa semana.
-- SUPUESTO: en crecimiento están las parvadas que no son de postura ni reproductoras. Una que ya
-- cambió de etapa cuenta en las semanas en que llevaba bitácora de crecimiento.
-- SUPUESTO: mortalidad acumulada = muertas entre las aves que llegaron a la parvada, menos las
-- que se pasaron a otra: así, al sumar parvadas, ningún ave cuenta dos veces.
-- SUPUESTO, por confirmar con el MVZ: una vacuna se aplicó a tiempo si fue a más tardar 7 días
-- después de su fecha, porque el plan va por semanas de edad.
-- SUPUESTO: de una parvada que ya se cerró cuentan las vacunas que tocaban antes del día en que
-- se cerró. Una que no se aplicó sigue contando como vencida o sin registro.
create function public.cifras_de_la_red(p_centros uuid[], p_corte date, p_semanas integer)
returns table (centro_id uuid, corte date, cifras jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  with semana as materialized (
    select x.corte, x.corte - 7 as desde, x.corte - 1 as hasta
      from (select p_corte - 7 * n as corte from generate_series(0, p_semanas - 1) n) x
  ),
  celda as materialized (
    select ce.id as centro_id, ce.codigo, i.inicio, s.corte, s.desde, s.hasta
      from public.centros ce
      cross join lateral (select public.inicio_en_la_app(ce.id) as inicio) i
      join semana s on s.hasta >= i.inicio
     where ce.id = any (p_centros)
  ),
  captura as materialized (
    -- Una semana más atrás: el informe incluye las parvadas con capturas en la semana anterior.
    select r.id, r.centro_id, r.codigo, r.fecha, r.datos, r.parvada_id,
           public.corte_informe(r.fecha) + 7 as corte
      from public.v_capturas_rutina r
     where r.centro_id = any (p_centros)
       and r.fecha between p_corte - 7 * (p_semanas + 1) and p_corte - 1
       and (r.datos -> 'anulado') is distinct from 'true'::jsonb
  ),
  -- Parvadas ------------------------------------------------------------------
  con_captura as materialized (
    select distinct c.centro_id, c.parvada_id, c.corte from captura c where c.parvada_id is not null
  ),
  parvada as materialized (
    -- Las mismas de contenido_informe().
    select k.centro_id, k.corte, k.desde, k.hasta, k.inicio, k.codigo as centro_codigo,
           pv.id, pv.etapa::text as etapa, pv.area_id, pv.hembras_iniciales, pv.machos_iniciales,
           pv.fecha_alta, pv.fecha_nacimiento, pv.cerrada_en, pv.activa, pv.archivado_en,
           case when pv.origen_parvada_id is not null then (pv.creado_en at time zone 'America/Mexico_City')::date end as separada_en
      from celda k
      join public.parvadas pv on pv.centro_id = k.centro_id
     where (pv.archivado_en is null
            and (pv.activa or pv.cerrada_en is not null)
            and pv.fecha_nacimiento <= k.hasta
            and (pv.fecha_alta is null or pv.fecha_alta <= k.hasta)
            and (pv.cerrada_en is null or pv.cerrada_en >= k.desde - 7))
        or exists (select 1 from con_captura c
                    where c.centro_id = k.centro_id and c.parvada_id = pv.id and c.corte in (k.corte, k.corte - 7))
  ),
  libro as materialized (
    select pv.id as parvada_id, public.corte_informe(l.fecha) + 7 as corte, l.*
      from (select distinct p.id from parvada p) pv
      cross join lateral public.libro_aves(pv.id) l
     where l.fecha <= p_corte - 1
  ),
  saldo as materialized (
    -- El último de cada semana con movimientos; las demás se quedan con el anterior.
    select distinct on (l.parvada_id, l.corte) l.parvada_id, l.corte, l.saldo_hembras, l.saldo_machos
      from libro l
     order by l.parvada_id, l.corte, l.fecha desc, l.orden desc, l.captura_id desc
  ),
  libro_semana as materialized (
    select l.parvada_id, l.corte,
           sum(-l.hembras - l.machos) filter (where l.codigo in ('R-01', 'R-02')) as muertas,
           sum(l.hembras + l.machos) filter (where l.tipo in ('entrada', 'separar', 'juntar')) as traspasos
      from libro l
     group by l.parvada_id, l.corte
  ),
  servido as materialized (
    select s.captura_id, s.kg
      from public.v_alimento_servido s
     where s.centro_id = any (p_centros) and s.fecha between p_corte - 7 * p_semanas and p_corte - 1
  ),
  bitacora as materialized (
    select c.centro_id, c.parvada_id, c.corte,
           count(distinct c.fecha) as dias,
           bool_or(c.codigo = 'R-01') as de_reproductora,
           sum(n.huevo) as huevo,
           sum(n.huevo) filter (where n.hembras > 0) as postura_num,
           sum(n.hembras) filter (where n.hembras > 0 and n.huevo is not null) as postura_den,
           sum(n.incubable) filter (where n.huevo is not null) as incubable_num,
           sum(n.huevo) filter (where n.incubable is not null) as incubable_den,
           round(avg(n.presentes) filter (where n.presentes > 0), 1) as presentes
      from captura c
      cross join lateral (
        select case when c.codigo = 'R-01' then public.numero_captura(c.datos -> 'total_huevo') end as huevo,
               case when c.codigo = 'R-01' then public.numero_captura(c.datos -> 'hembras_presentes') end as hembras,
               case when c.codigo = 'R-01' then public.numero_captura(c.datos -> 'huevo_primera_incubable') end as incubable,
               public.numero_captura(c.datos -> 'hembras_presentes')
                 + case when c.codigo = 'R-01' then coalesce(public.numero_captura(c.datos -> 'machos_presentes'), 0) else 0 end as presentes
      ) n
     where c.codigo in ('R-01', 'R-02') and c.parvada_id is not null
     group by c.centro_id, c.parvada_id, c.corte
  ),
  parvada_semana as materialized (
    select p.centro_id, p.corte,
           case when p.fecha_alta is null or p.fecha_alta <= p.hasta then greatest(coalesce(u.saldo_hembras, p.hembras_iniciales), 0) end as hembras,
           case when p.fecha_alta is null or p.fecha_alta <= p.hasta then greatest(coalesce(u.saldo_machos, p.machos_iniciales), 0) end as machos,
           ls.muertas,
           case when b.presentes > 0 then ls.muertas end as mortalidad_num,
           case when ls.muertas is not null then b.presentes end as mortalidad_den,
           b.huevo, b.postura_num, b.postura_den, b.incubable_num, b.incubable_den,
           coalesce(b.dias, 0) as dias_bitacora,
           greatest(coalesce(b.dias, 0), coalesce(e.dias, 0)) as dias_posibles,
           (p.cerrada_en is null or p.cerrada_en >= p.desde)
             and case when b.parvada_id is not null then not b.de_reproductora
                      else p.etapa not in ('reproductora', 'postura') end as en_crecimiento,
           ac.muertas as acumulada_num,
           case when ac.muertas is not null then greatest(p.hembras_iniciales + p.machos_iniciales + coalesce(ac.traspasos, 0), 0) end as acumulada_den
      from parvada p
      left join bitacora b on b.centro_id = p.centro_id and b.parvada_id = p.id and b.corte = p.corte
      left join libro_semana ls on ls.parvada_id = p.id and ls.corte = p.corte
      left join lateral (
        select s.saldo_hembras, s.saldo_machos from saldo s
         where s.parvada_id = p.id and s.corte <= p.corte
         order by s.corte desc limit 1
      ) u on true
      left join lateral (
        select sum(x.muertas) as muertas, sum(x.traspasos) as traspasos
          from libro_semana x where x.parvada_id = p.id and x.corte <= p.corte
      ) ac on true
      left join lateral (
        -- Días en que le tocaba bitácora: la misma regla que parvadaEspera() y moduloDeParvada()
        -- de src/lib/routines/tareas.ts. La postura no lleva: su huevo se recoge por área (R-03).
        select greatest(least(p.hasta, public.hoy_mx(), p.cerrada_en - 1)
                        - greatest(p.desde, p.inicio, p.fecha_nacimiento, p.fecha_alta, p.separada_en) + 1, 0) as dias
          from (select coalesce(
                         (select m.tipo::text from public.areas a join public.modulos_centro m on m.id = a.modulo_id where a.id = p.area_id),
                         case p.etapa when 'reproductora' then 'reproductora' when 'postura' then 'ponedora' else 'crecedora' end) as tipo) mo
         where p.archivado_en is null and (p.activa or p.cerrada_en is not null)
           and exists (select 1 from public.modulos_centro m where m.centro_id = p.centro_id and m.tipo::text = mo.tipo and m.activo)
           and exists (select 1 from public.plantillas_rutina pl
                        where pl.vigente and p.centro_codigo = any (pl.centros)
                          and pl.codigo = case mo.tipo when 'reproductora' then 'R-01' when 'crecedora' then 'R-02' end)
      ) e on true
  ),
  produccion as (
    select s.centro_id, s.corte,
           sum(s.hembras) as hembras, sum(s.machos) as machos, sum(s.muertas) as mortalidad,
           sum(s.mortalidad_num) as mortalidad_num, sum(s.mortalidad_den) as mortalidad_den,
           sum(s.huevo) as huevo, sum(s.postura_num) as postura_num, sum(s.postura_den) as postura_den,
           sum(s.incubable_num) as incubable_num, sum(s.incubable_den) as incubable_den,
           sum(s.dias_bitacora) as dias_bitacora, sum(s.dias_posibles) as dias_posibles
      from parvada_semana s
     group by s.centro_id, s.corte
  ),
  crecimiento as (
    select s.centro_id, s.corte, sum(s.hembras) + sum(s.machos) as aves,
           sum(s.acumulada_num) as acumulada_num, sum(s.acumulada_den) as acumulada_den
      from parvada_semana s
     where s.en_crecimiento
     group by s.centro_id, s.corte
  ),
  recoleccion as (
    select c.centro_id, c.corte, sum(public.numero_captura(c.datos -> 'total_huevo')) as huevo
      from captura c where c.codigo = 'R-03'
     group by c.centro_id, c.corte
  ),
  alimento as (
    select c.centro_id, c.corte, sum(v.kg) as kg
      from servido v join captura c on c.id = v.captura_id
     group by c.centro_id, c.corte
  ),
  -- Incubación y vacunas --------------------------------------------------------
  lote as materialized (
    select l.centro_id, l.estado, l.fecha_ingreso, l.fecha_nacedora, l.fecha_eclosion,
           public.numero_captura(l.datos -> 'huevos_ingresados') as ingresados,
           public.numero_captura(l.datos -> 'huevos_a_nacedora') as a_nacedora,
           public.numero_captura(l.datos -> 'nacidos_vivos') as vivos
      from public.v_lotes_incubacion l
     where l.centro_id = any (p_centros)
       and (l.datos -> 'anulado') is distinct from 'true'::jsonb
  ),
  nacimiento as (
    -- Sobre los mismos huevos que v_lotes_incubacion: los que pasaron a nacedora o, sin ese
    -- dato, los que entraron. Sin fecha de nacimiento, la misma regla de contenido_informe().
    select l.centro_id, k.corte, count(*) as lotes, sum(l.ingresados) as cargados, sum(l.vivos) as nacidos,
           sum(l.vivos) filter (where b.base > 0) as num, sum(b.base) filter (where l.vivos is not null) as den
      from lote l
      join celda k on k.centro_id = l.centro_id and coalesce(l.fecha_eclosion, l.fecha_nacedora, l.fecha_ingreso) between k.desde and k.hasta
      cross join lateral (select coalesce(nullif(l.a_nacedora, 0), nullif(l.ingresados, 0)) as base) b
     where l.estado = 'eclosionado'
     group by l.centro_id, k.corte
  ),
  raiz as (
    -- Una parvada separada ya vivía en el centro: llegó cuando llegó la primera de su linaje.
    with recursive linaje as (
      select p.id, p.fecha_alta as llegada from public.parvadas p
       where p.centro_id = any (p_centros) and p.origen_parvada_id is null
      union all
      select h.id, l.llegada from public.parvadas h join linaje l on h.origen_parvada_id = l.id
    )
    select id, llegada from linaje
  ),
  calendario as (
    select v.parvada_id, v.centro_id, v.vacuna, v.semana_edad, v.fecha_efectiva, v.fecha_aplicada
      from public.v_calendario_vacunas v
     where v.centro_id = any (p_centros)
    union all
    select v.parvada_id, v.centro_id, v.vacuna, v.semana_edad, v.fecha_efectiva, v.fecha_aplicada
      from public.vacunas_de_parvadas_cerradas(p_centros) v
  ),
  dosis as (
    -- Dos renglones del plan con la misma vacuna y semana son la misma dosis.
    select distinct on (v.parvada_id, v.vacuna, v.semana_edad)
           v.centro_id, v.fecha_efectiva, v.fecha_aplicada
      from calendario v
      join public.parvadas pv on pv.id = v.parvada_id
      join raiz r on r.id = v.parvada_id
     -- Lo que le tocaba antes de llegar no es de este centro.
     where (r.llegada is null or v.fecha_efectiva >= r.llegada)
       -- Lo que ya traía puesto al separarse cuenta solo en la parvada de origen.
       and (pv.origen_parvada_id is null or pv.fecha_alta is null or v.fecha_efectiva >= pv.fecha_alta
            or v.fecha_aplicada is null or v.fecha_aplicada >= pv.fecha_alta)
     order by v.parvada_id, v.vacuna, v.semana_edad
  ),
  sanidad as (
    select k.centro_id, k.corte, count(*) as tocaban,
           count(*) filter (where d.fecha_aplicada <= d.fecha_efectiva + 7) as a_tiempo,
           count(*) filter (where d.fecha_aplicada > d.fecha_efectiva + 7) as tarde,
           -- Sin aplicar: mismos cortes que el calendario, contra hoy.
           count(*) filter (where d.fecha_aplicada is null and d.fecha_efectiva >= public.hoy_mx()) as por_aplicar,
           count(*) filter (where d.fecha_aplicada is null and d.fecha_efectiva between public.hoy_mx() - 28 and public.hoy_mx() - 1) as atrasadas,
           count(*) filter (where d.fecha_aplicada is null and d.fecha_efectiva < public.hoy_mx() - 28) as sin_registro
      from dosis d
      join celda k on k.centro_id = d.centro_id and d.fecha_efectiva between k.desde and k.hasta
     group by k.centro_id, k.corte
  ),
  -- Logística -----------------------------------------------------------------
  recepcion as materialized (
    select r.centro_id, public.corte_informe(r.fecha) + 7 as corte,
           public.numero_captura(c.datos -> 'total_piezas') as piezas, public.numero_captura(c.datos -> 'merma') as merma
      from public.v_recepciones_acopio r
      join public.v_capturas_rutina c on c.id = r.id
     where r.centro_id = any (p_centros) and r.fecha between p_corte - 7 * p_semanas and p_corte - 1
       and (c.datos -> 'anulado') is distinct from 'true'::jsonb
  ),
  acopio as (
    select r.centro_id, r.corte, count(*) as recepciones, sum(r.piezas) as piezas,
           sum(r.merma) as merma, sum(r.piezas) filter (where r.merma is not null) as merma_den
      from recepcion r
     group by r.centro_id, r.corte
  ),
  entrega as (
    select c.centro_id, c.corte, count(*) as hechas,
           count(*) filter (where public.hubo_incidencia(e.incidencias)) as con_incidencia
      from public.v_entregas e join captura c on c.id = e.id
     group by c.centro_id, c.corte
  ),
  salida as (
    select c.centro_id, c.corte, count(*) as salidas, sum(v.km_recorridos) as km
      from public.v_salidas_vehiculo v join captura c on c.id = v.id
     group by c.centro_id, c.corte
  ),
  -- Qué tiene cada centro -----------------------------------------------------
  tiene as materialized (
    select ce.id as centro_id,
           mo.tipos && array['reproductora', 'crecedora', 'ponedora']
             or exists (select 1 from parvada x where x.centro_id = ce.id)
             or exists (select 1 from recoleccion x where x.centro_id = ce.id) as aves,
           'crecedora' = any (mo.tipos) or exists (select 1 from crecimiento x where x.centro_id = ce.id) as crecimiento,
           'incubacion' = any (mo.tipos) or exists (select 1 from lote x where x.centro_id = ce.id) as incubacion,
           'acopio' = any (mo.tipos) or exists (select 1 from acopio x where x.centro_id = ce.id) as acopio,
           'R-15' = any (ru.codigos) or exists (select 1 from entrega x where x.centro_id = ce.id) as entregas,
           'R-14' = any (ru.codigos) or exists (select 1 from salida x where x.centro_id = ce.id) as vehiculos
      from public.centros ce
      cross join lateral (select coalesce(array_agg(m.tipo::text), '{}') as tipos
                            from public.modulos_centro m where m.centro_id = ce.id and m.activo) mo
      cross join lateral (select coalesce(array_agg(p.codigo), '{}') as codigos
                            from public.plantillas_rutina p where p.vigente and ce.codigo = any (p.centros)) ru
     where ce.id = any (p_centros)
  )
  select k.centro_id, k.corte, jsonb_build_object(
    'produccion', case when t.aves then jsonb_build_object(
      'hembras', p.hembras, 'machos', p.machos,
      'mortalidad', p.mortalidad, 'mortalidad_num', p.mortalidad_num, 'mortalidad_den', p.mortalidad_den,
      'huevo_reproductoras', p.huevo, 'postura_num', p.postura_num, 'postura_den', p.postura_den,
      'incubable_num', p.incubable_num, 'incubable_den', p.incubable_den,
      'huevo_ponedoras', re.huevo, 'alimento_kg', trim_scale(al.kg),
      'dias_bitacora', coalesce(p.dias_bitacora, 0), 'dias_posibles', coalesce(p.dias_posibles, 0)) end,
    'incubacion', case when t.incubacion then jsonb_build_object(
      'lotes', coalesce(n.lotes, 0), 'huevos_cargados', n.cargados, 'nacidos', n.nacidos,
      'nacimiento_num', n.num, 'nacimiento_den', n.den) end,
    'crecimiento', case when t.crecimiento then jsonb_build_object(
      'aves', cr.aves, 'mortalidad_acumulada_num', cr.acumulada_num, 'mortalidad_acumulada_den', cr.acumulada_den) end,
    'sanidad', case when t.aves then jsonb_build_object(
      'tocaban', coalesce(sa.tocaban, 0), 'a_tiempo', coalesce(sa.a_tiempo, 0), 'tarde', coalesce(sa.tarde, 0),
      'por_aplicar', coalesce(sa.por_aplicar, 0), 'atrasadas', coalesce(sa.atrasadas, 0), 'sin_registro', coalesce(sa.sin_registro, 0)) end,
    'acopio', case when t.acopio then jsonb_build_object(
      'recepciones', coalesce(ac.recepciones, 0), 'piezas', ac.piezas,
      'merma_num', ac.merma, 'merma_den', ac.merma_den) end,
    'entregas', case when t.entregas then jsonb_build_object(
      'hechas', coalesce(en.hechas, 0), 'con_incidencia', coalesce(en.con_incidencia, 0)) end,
    'vehiculos', case when t.vehiculos then jsonb_build_object(
      'salidas', coalesce(sv.salidas, 0), 'km', trim_scale(sv.km)) end,
    -- La firma, con la misma regla que informe_semanal(). «A tiempo» es el sábado del corte,
    -- con el margen de la madrugada de cualquier rutina (0024).
    'informe', jsonb_build_object(
      'firmado', f.firmado_en is not null, 'firmado_en', f.firmado_en,
      'a_tiempo', case when f.firmado_en is not null then not public.es_captura_tardia(k.corte, f.firmado_en) end))
    from celda k
    join tiene t on t.centro_id = k.centro_id
    left join produccion p on p.centro_id = k.centro_id and p.corte = k.corte
    left join recoleccion re on re.centro_id = k.centro_id and re.corte = k.corte
    left join alimento al on al.centro_id = k.centro_id and al.corte = k.corte
    left join nacimiento n on n.centro_id = k.centro_id and n.corte = k.corte
    left join crecimiento cr on cr.centro_id = k.centro_id and cr.corte = k.corte
    left join sanidad sa on sa.centro_id = k.centro_id and sa.corte = k.corte
    left join acopio ac on ac.centro_id = k.centro_id and ac.corte = k.corte
    left join entrega en on en.centro_id = k.centro_id and en.corte = k.corte
    left join salida sv on sv.centro_id = k.centro_id and sv.corte = k.corte
    left join lateral (
      select coalesce(r.firmado_en, c.capturado_en) as firmado_en
        from public.capturas c
        left join public.reportes_semanales r on r.captura_id = c.id and r.centro_id = c.centro_id and r.corte = c.fecha
       where c.centro_id = k.centro_id and c.fecha = k.corte
         and public.codigo_de_plantilla(c.plantilla_id) = 'R-21'
         and (r.id is not null or (c.datos -> 'firma') is not distinct from 'true'::jsonb)
       order by (r.id is not null) desc, c.capturado_en, c.id
       limit 1
    ) f on true
   order by k.centro_id, k.corte;
$$;

comment on function public.cifras_de_la_red(uuid[], date, integer) is
  'Cifras semanales por centro para los tableros. Interna: ve los centros que se le pidan sin revisar permisos; se lee con indicadores_red().';

-- -----------------------------------------------------------------------------
-- 2. Leer los tableros
-- -----------------------------------------------------------------------------

-- Única puerta para leerlos. p_corte: el sábado de la semana más reciente que se quiere; el
-- último posible es el de la semana en curso. Regresa:
--   { version, hoy, corte,
--     semanas: [{ corte, desde, hasta, semana_iso, en_curso, dias }],  -- de la más vieja a la última
--     centros: [{ id, codigo, nombre, arrancado, arranque, sin_permiso: [bloque],
--       semanas: [{ corte, produccion, incubacion, crecimiento, sanidad,
--                   logistica: { acopio, entregas, vehiculos }, informe }],
--       al_dia: { dias_alimento, cumplen_12_semanas: [{ parvada_id, codigo, fecha, aves }] } }] }
-- «dias»: cuántos van de los 7, contando hoy. «al_dia» es de hoy, sin importar p_corte.
-- Un centro que todavía no usa la app sale con arrancado = false y sin semanas.
create function public.indicadores_red(p_corte date, p_semanas integer default 12)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_hoy date := public.hoy_mx();
  v_centros uuid[];
  v_resultado jsonb;
begin
  -- Permiso primero. Sin sesión, o con una cuenta de cliente, no se pasa de aquí.
  if not public.es_personal_interno() then
    raise exception 'No puedes ver los indicadores de la red.' using errcode = '42501';
  end if;
  if p_corte is null or p_corte is distinct from public.corte_informe(p_corte) or p_corte > public.corte_informe(v_hoy) + 7 then
    raise exception 'Los indicadores se piden con la fecha de un sábado, a más tardar el de esta semana.' using errcode = '22023';
  end if;
  if p_semanas is null or p_semanas not between 1 and 26 then
    raise exception 'Pide de 1 a 26 semanas.' using errcode = '22023';
  end if;

  select coalesce(array_agg(ce.id), '{}') into v_centros
    from public.centros ce
   where public.es_admin_app() or public.puedo_ver_centro(ce.id);

  with rol as materialized (
    -- Los renglones de docs/02 §9: bitácoras, parvadas, inventario y reporte semanal los lee
    -- quien lee el informe; acopio y entregas, además, quien ve sus capturas (0025).
    -- SUPUESTO: comercial ve las aves de hoy, pero no las bitácoras; y administración y logística
    -- ven la bodega, pero no lo que comen las aves. Con esos permisos la cifra saldría a medias.
    select ce.id, ce.codigo, ce.nombre, public.inicio_en_la_app(ce.id) as inicio,
           public.puedo_ver_informe(ce.id) as informe,
           public.es_admin_app() or public.tengo_rol_en_centro(
             ce.id, array['direccion', 'responsable_centro', 'logistica', 'compras', 'comercial', 'administracion']::public.rol_app[]) as acopio,
           public.es_admin_app() or public.tengo_rol_en_centro(
             ce.id, array['direccion', 'responsable_centro', 'logistica', 'comercial', 'administracion']::public.rol_app[]) as entregas
      from public.centros ce
     where ce.id = any (v_centros)
  ),
  cifra as materialized (
    select * from public.cifras_de_la_red(v_centros, p_corte, p_semanas)
  ),
  alimento as materialized (
    select d.centro_id, d.existencia_kg, d.consumo_diario_kg from public.v_dias_alimento d where d.centro_id = any (v_centros)
  )
  select jsonb_build_object(
    'version', 1, 'hoy', v_hoy, 'corte', p_corte,
    'semanas', (
      select jsonb_agg(jsonb_build_object(
               'corte', s.corte, 'desde', s.corte - 7, 'hasta', s.corte - 1, 'semana_iso', extract(week from s.corte - 1)::integer,
               'en_curso', s.corte > v_hoy, 'dias', least(v_hoy - (s.corte - 7) + 1, 7)) order by s.corte)
        from (select p_corte - 7 * n as corte from generate_series(0, p_semanas - 1) n) s
    ),
    'centros', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', r.id, 'codigo', r.codigo, 'nombre', r.nombre,
               'arrancado', r.inicio is not null,
               -- La misma regla que arranque_centros(), que se lo oculta a quien no ve rutinas.
               'arranque', case when r.informe then coalesce(
                 (select ce.fecha_arranque from public.centros ce where ce.id = r.id),
                 (select min(t.fecha) from public.tareas_rutina t where t.centro_id = r.id)) end,
               'sin_permiso', to_jsonb(
                 case when r.informe then '{}'::text[] else array['produccion', 'incubacion', 'crecimiento', 'sanidad', 'bodega', 'informe'] end
                 || case when r.acopio then '{}'::text[] else array['acopio'] end
                 || case when r.entregas then '{}'::text[] else array['entregas', 'vehiculos'] end),
               'semanas', (
                 select coalesce(jsonb_agg(jsonb_build_object(
                          'corte', c.corte,
                          'produccion', case when r.informe then c.cifras -> 'produccion' end,
                          'incubacion', case when r.informe then c.cifras -> 'incubacion' end,
                          'crecimiento', case when r.informe then c.cifras -> 'crecimiento' end,
                          'sanidad', case when r.informe then c.cifras -> 'sanidad' end,
                          'logistica', jsonb_build_object(
                            'acopio', case when r.acopio then c.cifras -> 'acopio' end,
                            'entregas', case when r.entregas then c.cifras -> 'entregas' end,
                            'vehiculos', case when r.entregas then c.cifras -> 'vehiculos' end),
                          'informe', case when r.informe then c.cifras -> 'informe' end) order by c.corte), '[]'::jsonb)
                   from cifra c where c.centro_id = r.id),
               'al_dia', jsonb_build_object(
                 'dias_alimento', case when r.informe and r.inicio is not null then (
                   select jsonb_build_object('existencia_kg', trim_scale(a.existencia_kg), 'consumo_diario_kg', trim_scale(a.consumo_diario_kg))
                     from alimento a where a.centro_id = r.id) end,
                 -- De hoy a cuatro semanas.
                 'cumplen_12_semanas', case when r.informe and r.inicio is not null then (
                   select coalesce(jsonb_agg(jsonb_build_object(
                            'parvada_id', pv.id, 'codigo', pv.codigo, 'fecha', pv.fecha_nacimiento + 84, 'aves', v.hembras + v.machos)
                            order by pv.fecha_nacimiento, pv.codigo, pv.id), '[]'::jsonb)
                     from public.parvadas pv
                     cross join lateral public.aves_de_parvada_al(pv.id, v_hoy) v
                    where pv.centro_id = r.id and pv.activa and pv.archivado_en is null
                      and pv.etapa::text not in ('reproductora', 'postura')
                      and pv.fecha_nacimiento + 84 between v_hoy and v_hoy + 27
                      and v.hembras + v.machos > 0) end)
             ) order by r.codigo), '[]'::jsonb)
        from rol r
    ))
    into v_resultado;
  return v_resultado;
end;
$$;

comment on function public.indicadores_red(date, integer) is
  'Cifras semanales de cada centro que la persona alcanza (RF-MAN-03), con numeradores y denominadores. Cada bloque revisa su permiso: sin él va nulo y se nombra en sin_permiso.';

-- -----------------------------------------------------------------------------
-- Permisos (explícitos: nada se da solo)
-- -----------------------------------------------------------------------------

revoke all on function
  public.inicio_en_la_app(uuid), public.vacunas_de_parvadas_cerradas(uuid[]), public.cifras_de_la_red(uuid[], date, integer),
  public.indicadores_red(date, integer)
  from public, anon, authenticated;
grant execute on function public.indicadores_red(date, integer) to authenticated;
