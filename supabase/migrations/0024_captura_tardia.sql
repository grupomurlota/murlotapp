-- =============================================================================
-- MurlotApp · 0024_captura_tardia.sql
-- Dos datos para que el cumplimiento sea justo (RF-CEN-02, RF-MAN-02):
--   - Desde qué día se espera una rutina: una rutina nueva no deja faltantes en
--     los días en que todavía no existía.
--   - Qué se capturó después de su día. Sale siempre de la hora más temprana en que se
--     capturó: corregirla otro día no la vuelve tardía, y la que se hizo a tiempo sin
--     señal es a tiempo aunque llegue después, también si otro celular se adelantó.
-- =============================================================================

alter table public.plantillas_rutina add column esperada_desde date;
comment on column public.plantillas_rutina.esperada_desde is
  'Primer día en que se espera la rutina. Nula = siempre. No pasa sola a la versión siguiente: la migración que la publique la copia.';

-- La apertura del centro se espera desde mañana.
update public.plantillas_rutina set esperada_desde = public.hoy_mx() + 1 where codigo = 'R-26';

-- SUPUESTO: tarde es desde las 4:00 del día siguiente, hora de México. El margen cubre a
-- quien empieza de noche y termina pasada la medianoche. Sin hora, no es tardía.
-- La misma regla está en src/lib/dominio/capturaTardia.ts: si cambia una, cambia la otra.
create function public.es_captura_tardia(fecha date, capturado_en timestamptz)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(capturado_en >= ((fecha + 1)::timestamp + interval '4 hours') at time zone 'America/Mexico_City', false);
$$;

comment on function public.es_captura_tardia(date, timestamptz) is
  'Si algo de ese día se capturó desde las 4:00 del día siguiente, hora de México.';

-- Dos celulares pueden capturar la misma tarea. Si el que lo hizo tarde envía primero,
-- capturado_inicial_en se queda con su hora, y así debe seguir: el libro de aves ordena con
-- ella. Aquí se guarda la más temprana de los envíos que llegan después, solo si es anterior.
create table public.capturas_hora_temprana (
  captura_id   uuid primary key references public.capturas (id) on delete cascade,
  capturado_en timestamptz not null
);
comment on table public.capturas_hora_temprana is
  'Hora más temprana de una captura que llegó primero desde otro celular con una hora posterior. Sin renglón, vale capturado_inicial_en.';

-- Un reenvío pasa por aquí aunque la captura ya exista: enviar_captura() siempre intenta
-- «insert … on conflict do nothing». Si después se rechaza, esto también se deshace.
create function public.anotar_hora_temprana()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.capturas_hora_temprana as h (captura_id, capturado_en)
  select c.id, new.capturado_en
    from public.capturas c
   where c.id = new.id and new.capturado_en < c.capturado_inicial_en
  on conflict (captura_id) do update set capturado_en = least(h.capturado_en, excluded.capturado_en);
  return new;
end;
$$;

create trigger capturas_hora_temprana before insert on public.capturas
  for each row execute function public.anotar_hora_temprana();

alter table public.capturas_hora_temprana enable row level security;

-- La ve quien ve la captura. Nadie la escribe directo.
create policy capturas_hora_temprana_ver on public.capturas_hora_temprana
  for select to authenticated
  using (exists (select 1 from public.capturas c where c.id = captura_id));

-- Tareas cuyas capturas son todas tardías: con una a tiempo (una de varias áreas), la
-- tarea es a tiempo. Las capturas anteriores a capturado_inicial_en no la tienen y
-- cuentan como a tiempo. Cada quien ve solo las de las capturas que puede ver.
create view public.v_tareas_tardias with (security_invoker = true) as
select c.tarea_id, c.centro_id, c.fecha
  from public.capturas c
  left join public.capturas_hora_temprana h on h.captura_id = c.id
 where c.tarea_id is not null
 group by c.tarea_id, c.centro_id, c.fecha
having bool_and(public.es_captura_tardia(c.fecha, least(c.capturado_inicial_en, h.capturado_en)));

revoke all on function public.es_captura_tardia(date, timestamptz) from public, anon, authenticated;
grant execute on function public.es_captura_tardia(date, timestamptz) to authenticated, service_role;

revoke all on function public.anotar_hora_temprana() from public, anon, authenticated;

revoke all on table public.capturas_hora_temprana, public.v_tareas_tardias from public, anon, authenticated;
grant select on table public.capturas_hora_temprana, public.v_tareas_tardias to authenticated, service_role;
