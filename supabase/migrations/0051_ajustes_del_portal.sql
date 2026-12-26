-- =============================================================================
-- MurlotApp · 0051_ajustes_del_portal.sql
--   - portal_inicio(): el teléfono de atención llega también con el portal cerrado, y dice cuáles organizaciones son
--     de la persona, abiertas o no (RF-POR-01, RF-POR-02, RF-POR-04).
--   - rutinas_que_veo() y capturas_ver: el permiso de leer capturas se resuelve una vez por centro y rutina, no en
--     cada renglón. Cada quien ve exactamente las mismas capturas que antes.
-- No crea tablas ni cambia si el portal está abierto. La app publicada sigue igual con esta base.
--
-- Decisiones (SUPUESTO):
--   - A quien se le cierra el portal, o todavía no se le abre, puede ver a dónde llamar.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. La entrada del portal
-- -----------------------------------------------------------------------------

-- La de 0048, con dos cambios: `contacto` va si la persona es de alguna organización, aunque esté cerrada, y `suyas`
-- trae los ids de todas las suyas: con ellos la app conserva un reporte sin enviar mientras la organización siga siendo
-- suya. Con la cuenta en pausa no se sabe: va nulo.
create or replace function public.portal_inicio()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with suyas as (
    select o.id, o.nombre, o.tipo, public.membresia_cliente(o.id) as rol
      from public.organizaciones o
     where o.id in (select m.organizacion_id from public.membresias m where m.persona_id = (select auth.uid()))
       and public.membresia_cliente(o.id) is not null
  ), abiertas as (
    select s.*
      from suyas s
      join public.clientes_portal c on c.organizacion_id = s.id and c.abierto
     where exists (select 1 from public.portal_config where abierto)
  ), aviso as (
    select v.version, v.texto from public.avisos_privacidad v order by v.version desc limit 1
  )
  select jsonb_build_object(
    'estado', case
      when not exists (select 1 from abiertas) then 'cerrado'
      when not exists (
        select 1
          from public.aceptaciones_aviso a
          join aviso v on v.version = a.version
         where a.persona_id = (select auth.uid())
      ) then 'aviso'
      else 'abierto'
    end,
    'organizaciones', coalesce(
      (select jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre, 'tipo', a.tipo, 'rol', a.rol) order by a.nombre, a.id)
         from abiertas a),
      '[]'::jsonb
    ),
    'suyas', case when public.mi_persona_id() is not null then
      coalesce((select jsonb_agg(s.id order by s.id) from suyas s), '[]'::jsonb)
    end,
    'aviso', (
      select jsonb_build_object('version', v.version, 'texto', v.texto) from aviso v where exists (select 1 from abiertas)
    ),
    'contacto', (
      select jsonb_build_object('telefono', p.telefono_atencion, 'horario', p.horario_atencion)
        from public.portal_config p
       where p.telefono_atencion is not null and exists (select 1 from suyas)
    )
  );
$$;

comment on function public.portal_inicio() is
  'Qué puede abrir en el portal quien tiene la sesión: estado, sus organizaciones abiertas, los ids de todas las suyas, el aviso de privacidad vigente y a dónde llamar.';

-- -----------------------------------------------------------------------------
-- 2. Quién lee cada captura
-- -----------------------------------------------------------------------------

-- La regla sigue siendo puedo_ver_captura() (0025). Aquí se pregunta por cada centro y rutina, que son pocos y no
-- crecen con el tiempo; las capturas sí crecen.
create function public.rutinas_que_veo()
returns table (centro_id uuid, plantilla_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, p.id
    from public.centros c
   cross join public.plantillas_rutina p
   where public.puedo_ver_captura(c.id, p.id);
$$;

comment on function public.rutinas_que_veo() is
  'Los centros y rutinas cuyas capturas puede leer quien llama, según puedo_ver_captura(). La usa la política capturas_ver.';

revoke all on function public.rutinas_que_veo() from public, anon, authenticated;
grant execute on function public.rutinas_que_veo() to authenticated, service_role;

alter policy capturas_ver on public.capturas
  using ((centro_id, plantilla_id) in (select v.centro_id, v.plantilla_id from public.rutinas_que_veo() v));
