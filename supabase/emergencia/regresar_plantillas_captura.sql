-- =============================================================================
-- MurlotApp · Emergencia · Regresar las rutinas de captura (0023)
--
-- Vuelve a dejar vigentes las versiones 1 de incubación (R-04), limpieza (R-10) y cierre (R-19), y
-- retira la apertura del centro (R-26) y «Aplazar o aclarar una vacuna» (R-27). Cuándo usarlo y cómo
-- volver a las versiones nuevas: supabase/APLICAR.md, sección 14.4.
--
-- No es una migración: no se aplica sola ni va en migrations/. Se pega completo en el SQL Editor.
--
-- Qué se queda: todo lo capturado. Un lote que empezó con la versión 2 se termina con la 2, y lo que
-- venga en camino desde un celular se acepta. Una vacuna aplazada o declarada sigue igual.
--
-- Se puede aplicar más de una vez.
-- =============================================================================

begin;

-- Si no están las versiones que se esperan se detiene aquí, sin cambiar nada.
do $$
begin
  if (select count(*) from public.plantillas_rutina
       where (codigo, version) in (('R-04', 1), ('R-04', 2), ('R-10', 1), ('R-10', 2), ('R-19', 1), ('R-19', 2), ('R-26', 1), ('R-27', 1))) <> 8 then
    raise exception 'Falta aplicar 0023_plantillas_captura.sql. No se cambió nada.';
  end if;
  if exists (select 1 from public.plantillas_rutina
              where (codigo in ('R-04', 'R-10', 'R-19') and version > 2) or (codigo in ('R-26', 'R-27') and version > 1)) then
    raise exception 'Hay una versión más nueva de estas rutinas. No se cambió nada: pide ayuda.';
  end if;
end;
$$;

-- Primero se quita la nueva: solo puede haber una vigente por código.
update public.plantillas_rutina set vigente = false
 where vigente and ((codigo in ('R-04', 'R-10', 'R-19') and version = 2) or (codigo in ('R-26', 'R-27') and version = 1));

update public.plantillas_rutina set vigente = true
 where not vigente and codigo in ('R-04', 'R-10', 'R-19') and version = 1;

commit;
