-- =============================================================================
-- MurlotApp · Emergencia · Regresar la firma del informe semanal (0031)
--
-- Vuelve a dejar vigente la versión 1 de R-21. Con ella no se pide el motivo de las rutinas que
-- faltaron, y la rutina se vuelve a llamar «Reporte semanal del centro». Úsalo solo si la firma falla:
-- el informe se sigue viendo igual y se sigue guardando su copia al firmar.
--
-- No es una migración: no se aplica sola ni va en migrations/. Se pega completo en el SQL Editor.
-- Córrelo con «Por enviar» vacío en los celulares: si un celular firma con una versión y otro con la otra,
-- al segundo le sale un error.
--
-- Qué se queda: todas las firmas, sus comentarios y motivos, y las copias. Lo que venga en camino desde un
-- celular con la versión 2 se acepta.
--
-- Para volver a la versión 2 no apliques otra vez 0031. Pega esto:
--   begin;
--   update public.plantillas_rutina set vigente = false where codigo = 'R-21' and version = 1;
--   update public.plantillas_rutina set vigente = true where codigo = 'R-21' and version = 2;
--   commit;
--
-- Se puede aplicar más de una vez.
-- =============================================================================

begin;

-- Si no están las versiones que se esperan se detiene aquí, sin cambiar nada.
do $$
begin
  if (select count(*) from public.plantillas_rutina where codigo = 'R-21' and version in (1, 2)) <> 2 then
    raise exception 'Falta aplicar 0031_plantilla_r21_v2.sql. No se cambió nada.';
  end if;
  if exists (select 1 from public.plantillas_rutina where codigo = 'R-21' and version > 2) then
    raise exception 'Hay una versión más nueva de esta rutina. No se cambió nada: pide ayuda.';
  end if;
end;
$$;

-- Primero se quita la nueva: solo puede haber una vigente por código.
update public.plantillas_rutina set vigente = false where vigente and codigo = 'R-21' and version = 2;

update public.plantillas_rutina set vigente = true where not vigente and codigo = 'R-21' and version = 1;

commit;
