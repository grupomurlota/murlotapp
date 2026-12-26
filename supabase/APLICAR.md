# Cómo aplicar la base de datos en Supabase

Pasos para dejar lista la base del proyecto `murlotapp-piloto` desde el panel de Supabase, sin instalar nada. Toma unos 15 minutos.

> Nunca pegues aquí ni en el repositorio contraseñas, llaves o correos reales. Donde veas `CORREO_DEL_ADMIN` o `NOMBRE_COMPLETO`, escríbelos solo en el SQL Editor, al momento.

## 1. Migraciones (en orden)

En Supabase: **SQL Editor → New query**. Para cada archivo, copia todo su contenido, pégalo y presiona **Run**. Espera "Success" antes de pasar al siguiente.

1. `supabase/migrations/0001_base.sql`: organizaciones, personas, centros, membresías, dispositivos, auditoría, funciones de permisos y RLS.
2. `supabase/migrations/0002_finanzas.sql`: esquema `finanzas` y caja chica.
3. `supabase/migrations/0003_cuentas.sql`: función para el cambio obligatorio de contraseña.
4. `supabase/migrations/0004_centros_rutinas.sql` (bloque 1): módulos de cada centro, áreas, líneas genéticas, plan semanal, parvadas, plantillas de rutina (vacías) y tareas del día, con RLS y auditoría. Usa la extensión `uuid-ossp` (Supabase ya la trae en el esquema `extensions`; la migración solo se asegura de que esté) para comprobar el id de cada tarea.
5. `supabase/migrations/0005_plantillas_fase1.sql` (bloque 1): las rutinas de fase 1 de Veranda y CDMX. La generó `scripts/importar-catalogo.ts` a partir de `routines/catalogo.csv` y `routines/campos/`; no la edites a mano. Necesita 0004. Para cambiar una rutina después, sube su `"version"` en `routines/campos/R-XX.json` y corre `npm run rutinas:importar -- --salida supabase/migrations/00NN_plantillas_vN.sql`: genera una migración nueva solo con las versiones nuevas (nunca reescribe una que ya existe). Desde 0050 las rutinas también se cambian en la app; si una ya se cambió ahí, esa migración se detiene sin cambiar nada, para no deshacerlo.
6. `supabase/migrations/0006_capturas.sql` (bloque 2): capturas de rutina, conflictos de sincronización, la función `public.enviar_captura(jsonb)` que usa el celular para enviar sin duplicar, y el bucket privado `evidencias` con sus políticas de Storage. Necesita 0004 y 0005. Ver la sección 5 para comprobar el bucket.
7. `supabase/migrations/0007_operacion_diaria.sql` (bloque 3): catálogos de plan de vacunación (provisional, por definir con el MVZ), vehículos e insumos; vistas de operación sobre las capturas (aves actuales, movimientos, calendario de vacunas, lotes de incubación, existencias y días de alimento, salidas de vehículo, entregas y acopio); reglas que rechazan más aves que las presentes y kilometraje hacia atrás; y quién ve cada rutina de logística y acopio. Necesita 0006. No crea tablas de caja chica: usa `finanzas.movimientos_caja` de 0002.
8. `supabase/migrations/0008_mando.sql` (bloque 4): umbrales de alerta (provisionales, por definir con el MVZ), atención de alertas y las vistas del Mando (indicadores por parvada y día, cumplimiento de rutinas y alertas de los últimos 14 días). Necesita 0007.
9. `supabase/migrations/0009_permisos_explicitos.sql`: permisos que los proyectos nuevos de Supabase ya no dan solos. Al crear el proyecto, deja **apagado** «Grant API access to new tables automatically». Necesita 0008.
10. `supabase/migrations/0010_arranque_centros.sql`: fecha de arranque por centro y función `arranque_centros()`. Aplícala **antes** de publicar la versión de la app que la usa. Necesita 0004.
11. `supabase/migrations/0011_acceso_funciones.sql`: estado de cada cuenta (`mi_estado_de_acceso()`), quién puede cambiar a quién y el guardado completo de roles. Solo agrega funciones. Necesita 0003. Aplicada en `murlotapp-piloto` el 22 de diciembre de 2026.
12. `supabase/migrations/0012_cuentas_protegidas.sql`: `admin_app` siempre es de toda la red, y Dirección, Administración y Administrador de la app solo los da o quita Dirección. Necesita 0011. Aplicada en `murlotapp-piloto` el 22 de diciembre de 2026.
13. `supabase/migrations/0013_envios_en_pausa.sql`: con contraseña temporal no se ven datos ni se envía hasta cambiarla, y cada envío debe ser de la persona que tiene la sesión. Necesita 0011 y va después de 0012. Aplicada en `murlotapp-piloto` el 22 de diciembre de 2026.
14. `supabase/migrations/0014_entrar_con_codigo.sql`: quien entra con un código enviado a su correo crea su contraseña aunque la temporal ya haya vencido; la base lleva el tope de 10 correos al día por dirección (`apartar_correo()`), y completa la huella y el correo que falten. Agrega una tabla y dos funciones, y cambia dos funciones; no cambia políticas. Necesita 0013. Sus pasos están en la [sección 12](#12-entrar-con-código-0014-y-correos).
15. `supabase/migrations/0020_libro_de_aves.sql`: las aves de hoy de cada parvada se calculan por sexo con sus capturas, con conteos, entradas, salidas y separaciones. Agrega columnas a `parvadas` y `capturas`, y columnas al final de tres vistas. Necesita 0009. Aplicada en `murlotapp-piloto` el 24 de diciembre de 2026.
16. `supabase/migrations/0021_movimientos_de_parvada.sql`: separar crea la parvada nueva, cerrar la cierra y anular lo deshace. Deja de rechazar vacunas y movimientos con más aves que las calculadas. Necesita 0020 y va el mismo día. Aplicada en `murlotapp-piloto` el 24 de diciembre de 2026.
17. `supabase/migrations/0022_plantillas_aves.sql`: versión 2 de las rutinas de vacunación (R-05) y movimientos de parvada (R-07). La generó `scripts/importar-catalogo.ts`; no la edites a mano. Necesita 0021 y **va al final**, cuando los celulares ya tengan la app nueva. Aplicada en `murlotapp-piloto` el 24 de diciembre de 2026. Los pasos de las tres están en la [sección 13](#13-parvadas-que-cuadran-0020-a-0022).
18. `supabase/migrations/0023_plantillas_captura.sql`: versión 2 de incubación (R-04), limpieza (R-10) y cierre (R-19), y dos rutinas nuevas: apertura del centro (R-26) y aplazar o aclarar una vacuna (R-27). La generó `scripts/importar-catalogo.ts`; no la edites a mano. Necesita 0013 y 0022.
19. `supabase/migrations/0024_captura_tardia.sql`: desde qué día se espera una rutina (`esperada_desde`) y qué se capturó después de su día (`v_tareas_tardias`). Necesita 0020 y 0023, y va **enseguida** de 0023.
20. `supabase/migrations/0025_vacunas_y_lotes.sql`: vacunas aplicadas tarde, aplazadas o declaradas, y sobre qué huevos se calcula cada nacimiento. Campo ya puede ver las vacunas registradas. Necesita 0021 y 0023.
21. `supabase/migrations/0026_alertas_utiles.sql`: caída de postura, mínimo de aves muertas y límites que se pueden apagar. No apaga ningún límite que ya avisa. Necesita 0008 y 0025. Los pasos de las cuatro están en la [sección 14](#14-captura-y-alertas-0023-a-0026).
22. `supabase/migrations/0027_alimento_catalogo.sql`: otros nombres de cada producto (un nombre es de un solo producto), costales y bultos de 40 y 50 kg, la etapa de cada alimento y el día de conteo de cada centro. Necesita 0013.
23. `supabase/migrations/0028_alimento_existencias.sql`: existencias por producto reconocido y por unidad, la diferencia de cada conteo y los nombres por ligar. Necesita 0020 y 0027.
24. `supabase/migrations/0029_plantillas_alimento.sql`: versión 2 de las bitácoras (R-01 y R-02) y de inventario (R-08). La generó `scripts/importar-catalogo.ts`; no la edites a mano. Necesita 0028 y **va días después de la app**. Los pasos de las tres están en la [sección 15](#15-bodega-y-alimento-0027-a-0029).
25. `supabase/migrations/0030_informe_semanal.sql`: el informe semanal de cada centro, su copia al firmarlo y quién puede leerlo. Necesita 0020, 0026 y 0028.
26. `supabase/migrations/0032_tableros_red.sql`: las cifras de cada centro por semana para Indicadores y Reportes. Necesita 0030. En un proyecto con la app en uso va **antes** que 0031.
27. `supabase/migrations/0031_plantilla_r21_v2.sql`: versión 2 de la firma del informe (R-21). La generó `scripts/importar-catalogo.ts`; no la edites a mano. Necesita 0030 y **va después de la app**. Los pasos de las tres están en la [sección 16](#16-informe-semanal-y-tableros-0030-a-0032).
28. `supabase/migrations/0033_separaciones_en_cualquier_orden.sql`: si llega una captura a una parvada cuya separación ya se había anulado, la separación vuelve a valer y queda el aviso. Corrige también la mortalidad cuando regresan aves que entraron de fuera. Necesita 0021. No depende de 0030 a 0032. Los pasos están en la [sección 17](#17-separaciones-anuladas-0033).
29. `supabase/migrations/0034_pendientes.sql`: los pendientes de cada centro, con su historia, sus permisos y sus fotos, y cada solicitud de insumos (R-24) en esa lista. Solo agrega; redefine una función, `puedo_ver_evidencia`. Necesita 0013. Va **antes** de la app nueva. Aplicada en `murlotapp-piloto` el 26 de diciembre de 2026. Los pasos están en la [sección 18](#18-pendientes-del-centro-0034).
30. `supabase/migrations/0035_avisos.sql`: la bandeja de avisos de cada persona, calculada con sus permisos, y hasta cuándo la vio. Solo agrega. Necesita 0030 y 0034. Aplicada en `murlotapp-piloto` el 26 de diciembre de 2026. Los pasos están en la [sección 19](#19-avisos-dentro-de-la-app-0035).
31. `supabase/migrations/0036_portal_cimientos.sql`: la base de permisos del portal de clientes, el aviso de privacidad, los interruptores para abrirlo y las reglas de las cuentas de cliente. El portal queda **cerrado**. Necesita 0035. Aplicada en `murlotapp-piloto` el 26 de diciembre de 2026.
32. `supabase/migrations/0037_portal_granjas.sql`: las granjas de clientes, sus visitas y capacitaciones, y lo que cada cliente ve en «Mi granja». Necesita 0036. Aplicada en `murlotapp-piloto` el 26 de diciembre de 2026. Los pasos de las dos están en la [sección 20](#20-portal-de-clientes-0036-y-0037).
33. `supabase/migrations/0038_portal_biblioteca.sql`: los documentos para clientes, a quién se le muestra cada uno y el bucket privado `biblioteca`. Solo agrega. Necesita 0037. **Aplicada en `murlotapp-piloto` el 26 de diciembre de 2026.**
34. `supabase/migrations/0039_portal_incidencias.sql`: los casos de clientes, con su conversación, las notas del equipo, el tiempo objetivo y el bucket privado `portal` para las fotos. Necesita 0037. **Aplicada en `murlotapp-piloto` el 26 de diciembre de 2026.**
35. `supabase/migrations/0040_portal_solicitudes.sql`: el catálogo sin precios, las solicitudes y las cotizaciones, que viven en `finanzas`. Suma a los avisos del equipo los casos y las solicitudes de clientes. Necesita 0039. **Aplicada en `murlotapp-piloto` el 26 de diciembre de 2026.**
36. `supabase/migrations/0041_portal_mi_centro.sql`: las semanas firmadas que ve un socio de su centro, y que solo Dirección cambie el socio de un centro. Necesita 0032 y 0036. **Aplicada en `murlotapp-piloto` el 26 de diciembre de 2026.** Los pasos de las cuatro están en la [sección 21](#21-portal-biblioteca-incidencias-solicitudes-y-mi-centro-0038-a-0041).
37. `supabase/migrations/0042_portal_pedidos.sql`: los pedidos recurrentes de empresas, sus entregas con fotos y el origen del huevo. Sin montos. Necesita 0039 y 0040, y PostgreSQL 14 o más nuevo. **Aplicada en `murlotapp-piloto` el 26 de diciembre de 2026.**
38. `supabase/migrations/0043_portal_programas.sql`: los programas de gobiernos y fundaciones, sus beneficiarios por clave, sus capacitaciones, sus documentos y el bucket privado `programas`. Necesita 0037 y 0038. **Aplicada en `murlotapp-piloto` el 26 de diciembre de 2026.** Los pasos de las dos están en la [sección 22](#22-portal-pedidos-de-empresas-y-programas-0042-y-0043).
39. `supabase/migrations/0045_portal_avisos.sql`: los avisos de los clientes en el portal. Suma a los del equipo las entregas por registrar, y no deja que dos personas encimen la misma entrega. Necesita 0043. Los pasos están en la [sección 23](#23-avisos-de-los-clientes-0045).
40. `supabase/migrations/0046_atencion_a_clientes.sql`: el equipo registra casos y solicitudes a petición de un cliente, y una cotización vencida se puede pedir de nuevo. Agrega columnas y funciones, y redefine las que lee el portal. Necesita 0045 y va **antes** de la app nueva. Los pasos están en la [sección 24](#24-atención-a-clientes-0046).
41. `supabase/migrations/0047_abasto.sql`: la propuesta de compra a cuatro semanas y lo que Compras ajusta. Solo agrega. Necesita 0028, 0034 y 0040. Los pasos están en la [sección 25](#25-abasto-0047).
42. `supabase/migrations/0048_apertura_y_contacto.sql`: el teléfono de atención del portal, que nace vacío, y qué le falta a cada cliente antes de abrirle. Agrega dos columnas y dos funciones, y redefine `portal_inicio`. Necesita 0043. Los pasos están en la [sección 26](#26-teléfono-de-atención-y-qué-le-falta-a-cada-cliente-0048).
43. `supabase/migrations/0049_revisiones_y_visitas.sql`: los datos por revisar y las visitas al centro. Solo agrega. Necesita 0034. Los pasos están en la [sección 27](#27-datos-por-revisar-y-visitas-al-centro-0049).
44. `supabase/migrations/0050_editor_de_plantillas.sql`: cambiar las rutinas desde la app, con borrador, motivo e historial. Agrega una tabla y dos columnas, quita el permiso de escribir directo en las rutinas y redefine `enviar_captura`. Necesita 0024. Los pasos están en la [sección 28](#28-cambiar-las-rutinas-en-la-app-0050).
45. `supabase/migrations/0051_ajustes_del_portal.sql`: el teléfono de atención también con el portal cerrado, y leer las capturas más rápido con los mismos permisos. No crea tablas. Necesita 0048. Los pasos están en la [sección 29](#29-portal-cerrado-y-lectura-de-capturas-0051).
46. `supabase/migrations/0052_ajustes_de_tableros.sql`: el tope de fotos de cada cliente ya no cuenta las del equipo ni olvida las de quien perdió su acceso, y el informe semanal dice qué se escribió al enviarlo con «No» en la firma. No crea tablas. Necesita 0030 y 0042. Los pasos están en la [sección 35](#35-tope-de-fotos-e-informe-sin-firmar-0052).
47. Las migraciones que vengan después, siempre en orden numérico.

**En otro proyecto donde la app ya esté en uso, no apliques 0011 a 0013 seguidas:** sigue la [sección 11](#11-acceso-y-cuentas-0011-a-0013), que incluye revisiones previas y varios días de espera.

Reglas:

- Cada migración se aplica **una sola vez**. Si aparece un error de SQL, no se aplicó nada de ese archivo: corrige la causa y vuelve a pegar el archivo **completo**. Si lo que falla es la conexión, primero revisa si sus tablas o funciones ya existen.
- No dejes texto seleccionado al presionar **Run**: el editor ejecuta solo la selección.
- En `0003`, `0007`, `0012`, `0013`, `0014`, `0036` y `0037` el editor puede avisar «This query includes destructive operations». Es esperado: presiona **Run query**.
- Nunca se edita una migración ya aplicada; los cambios van en una migración nueva.

## 2. Datos base (seed)

Con las migraciones aplicadas, pega y ejecuta `supabase/seed/seed.sql`. Crea la organización Grupo Murlota y los cinco centros (Veranda y CDMX activos; Veracruz, Tetela y Colmena inactivos). Se puede correr más de una vez sin duplicar. **No crea personas ni cuentas.**

Los estados y municipios de los centros son provisionales (marcados `SUPUESTO` en el archivo). Corrígelos cuando haya datos confirmados:

```sql
update public.centros set estado = 'ESTADO', municipio = 'MUNICIPIO' where codigo = 'VER';
```

Desde el bloque 1 el seed agrega también (necesita 0004):

- Los **módulos** de cada centro (docs/04 §2), incluida incubación en Veranda y Veracruz, acopio en CDMX y capacitación en Colmena.
- Las **líneas genéticas** Domi, Tetra y Coral, sin color de huevo ni origen (no constan en los documentos): llénalos en Mando → Administración cuando el MVZ los confirme.
- El **plan semanal** de Veranda (el ejemplo de R-20 del catálogo) y uno provisional de CDMX (`SUPUESTO`), que el responsable del centro corrige desde la app.

Las áreas (casetas, corrales, incubadoras) y las parvadas reales **no** van en el seed: se dan de alta en la app (Administración y Parvadas).

### 2.1 Datos de demostración (opcional, solo para probar)

`supabase/seed/demo.sql` carga áreas y 6 parvadas **inventadas** de Veranda y CDMX para ver la app con contenido antes del piloto. Pégalo después del seed si quieres probar. Se puede correr más de una vez sin duplicar.

**Bórralos antes de empezar el piloto real** (todos sus identificadores empiezan con `de000000-`):

```sql
-- Desde 0006: primero los conflictos y las capturas de esas áreas, parvadas o sus tareas.
delete from public.conflictos_sincronizacion
 where captura_id in (
   select k.id from public.capturas k
     left join public.tareas_rutina t on t.id = k.tarea_id
    where k.area_id::text like 'de000000-%' or k.parvada_id::text like 'de000000-%'
       or t.area_id::text like 'de000000-%' or t.parvada_id::text like 'de000000-%'
 );
delete from public.capturas k
 using public.tareas_rutina t
 where t.id = k.tarea_id
   and (t.area_id::text like 'de000000-%' or t.parvada_id::text like 'de000000-%');
delete from public.capturas
 where area_id::text like 'de000000-%' or parvada_id::text like 'de000000-%';
delete from public.tareas_rutina
 where area_id::text like 'de000000-%' or parvada_id::text like 'de000000-%';
delete from public.parvadas where id::text like 'de000000-%';
delete from public.areas where id::text like 'de000000-%';
```

Si ya hay capturas de los bloques siguientes ligadas a esas parvadas o áreas, el borrado fallará por las referencias: bórralas primero (o pide ayuda antes de seguir).

## 3. Exponer el esquema `finanzas` en la API

La caja chica vive en un esquema aparte. Para que la app pueda usarlo:

1. **Project Settings → Data API** (en algunos paneles aparece como **Settings → API**).
2. En **Exposed schemas**, agrega `finanzas` (deja `public` y `graphql_public` como están).
3. Guarda.

Exponerlo no lo abre: solo pueden leer quienes las políticas permiten (dirección y administración todo; quien capturó, lo suyo).

## 4. Desactivar el registro público

**Authentication → Sign In / Providers** (en algunos paneles, **Authentication → Providers**, sección general):

- **Allow new users to sign up**: desactivado.
- Proveedor **Email**: activado (para entrar con correo y contraseña).

Así solo existen las cuentas que crea el administrador.

En el mismo proveedor **Email** (o en **Authentication → Policies / Passwords**, según el panel):

- **Minimum password length**: `10`. La app ya pide 10 caracteres, pero así Supabase también lo exige aunque alguien intente cambiar su contraseña sin pasar por la pantalla (por omisión el mínimo es 6).

## 5. Bucket privado para fotos (`evidencias`)

La migración `0006_capturas.sql` crea el bucket `evidencias` (privado, hasta 5 MB por foto, solo JPEG, PNG o WebP) y sus políticas. No hace falta crearlo a mano; si ya lo habías creado desde **Storage → New bucket**, la migración lo respeta (no lo duplica), pero revisa que **Public bucket** esté desactivado.

Cómo funciona:

- Cada foto se guarda en `ID_DEL_CENTRO/AAAA-MM/uuid.jpg`: la primera carpeta es el id del centro (`public.centros.id`).
- **Suben** quienes capturan alguna rutina en ese centro. **Leen** quienes pueden ver la captura que trae esa foto (la misma regla que `public.capturas`) y quien la subió (desde 0013, solo con su cuenta activa y sin contraseña temporal pendiente). Así, por ejemplo, Comercial o Logística no ven las fotos de las bitácoras. **Nadie** reemplaza ni borra fotos: subir dos veces el mismo nombre responde «ya existe» y la app lo toma como subida hecha.
- Las capturas solo se escriben con `public.enviar_captura(jsonb)`: la app no tiene permiso de insertar ni cambiar filas de `public.capturas` directo.
- Los comprobantes de caja chica van en `ID_DEL_CENTRO/finanzas/...` y solo los leen Dirección y Administración.

Para comprobarlo, en el **SQL Editor**:

```sql
-- Debe regresar una fila con public = false.
select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'evidencias';

-- Debe regresar evidencias_subir (INSERT) y evidencias_ver (SELECT), y ninguna de UPDATE o DELETE.
select policyname, cmd from pg_policies
 where schemaname = 'storage' and tablename = 'objects' and policyname like 'evidencias_%'
 order by policyname;
```

Y para probar las capturas como una persona (cambia `ID_DE_LA_PERSONA`; todo se deshace con `rollback`):

```sql
begin;
select set_config('request.jwt.claims', '{"sub":"ID_DE_LA_PERSONA","role":"authenticated"}', true);
set local role authenticated;
select count(*) from public.capturas;                    -- solo las de sus centros y rutinas
select count(*) from public.conflictos_sincronizacion;   -- responsable, MVZ y Dirección; campo ve 0
select count(*) from storage.objects where bucket_id = 'evidencias';
rollback;
```

## 6. Crear el primer usuario `admin_app`

1. **Authentication → Users → Add user → Create new user**.
2. Escribe el correo del administrador y una contraseña temporal. Marca **Auto Confirm User**. Guarda la contraseña temporal en el gestor de contraseñas, nunca en un chat ni en un documento.
3. En el **SQL Editor**, pega lo siguiente, cambia `CORREO_DEL_ADMIN` y `NOMBRE_COMPLETO` y presiona **Run**:

```sql
do $$
declare
  v_id uuid;
begin
  select id into v_id from auth.users where email = lower('CORREO_DEL_ADMIN');
  if v_id is null then
    raise exception 'No existe la cuenta. Créala primero en Authentication → Users.';
  end if;

  -- Obliga a cambiar la contraseña temporal en el primer acceso
  -- (y guarda su huella para comprobar que de verdad se cambió).
  perform public.exigir_cambio_de_contrasena(v_id);

  -- Perfil (usa el mismo id que la cuenta).
  insert into public.personas (id, nombre, correo)
  values (v_id, 'NOMBRE_COMPLETO', lower('CORREO_DEL_ADMIN'))
  on conflict (id) do nothing;

  -- Rol admin_app para toda la red (sin centro).
  insert into public.membresias (persona_id, rol) values (v_id, 'admin_app');
end $$;
```

`admin_app` da de alta usuarios y configura la app, pero **no ve la caja chica** ni la auditoría de finanzas. Si esa persona también es de Dirección, agrégale otra membresía:

```sql
insert into public.membresias (persona_id, rol)
select id, 'direccion' from auth.users where email = lower('CORREO_DEL_ADMIN');
```

### Dar de alta a más personas

Desde el bloque 4 se hace en **Mando → Administración → Usuarios** (necesita la función `admin-usuarios` de la sección 9). Lo que sigue queda como plan B desde el SQL Editor.

Igual que arriba: crea la cuenta en **Authentication → Users** (si la persona no tiene correo, usa `usuario@equipo.grupomurlota.com`) y luego:

```sql
do $$
declare
  v_id uuid;
begin
  select id into v_id from auth.users where email = lower('CORREO_DE_LA_PERSONA');
  if v_id is null then
    raise exception 'No existe la cuenta. Créala primero en Authentication → Users.';
  end if;
  perform public.exigir_cambio_de_contrasena(v_id);
  insert into public.personas (id, nombre, correo)
  values (v_id, 'NOMBRE_COMPLETO', lower('CORREO_DE_LA_PERSONA'))
  on conflict (id) do nothing;
  -- Roles de centro: responsable_centro, campo, logistica, formacion. Códigos: VER, CDMX.
  insert into public.membresias (persona_id, centro_id, rol)
  select v_id, c.id, 'campo' from public.centros c where c.codigo = 'VER';
end $$;
```

Nadie puede cambiar sus propios roles desde la app. `direccion`, `administracion` y `admin_app` son roles reservados: desde la app solo los da o quita quien tiene `admin_app` y además es Dirección de toda la red (la base también lo exige en los cambios directos desde `0012`). Desde el SQL Editor no hay esa limitación: asígnalos con cuidado y sigue la regla de la sección 9 para las cuentas que ya existen.

### Poner otra contraseña temporal desde Supabase

Lo normal es **Mando → Administración → Usuarios → Nueva contraseña temporal**. Esto es solo para cuando la app no te deja o nadie más puede hacerlo (por ejemplo, el único administrador olvidó la suya). También sirve después de aplicar 0013. Los botones *Send password recovery* y *Send magic link* de Supabase **no sirven**: la app no acepta enlaces por correo (`detectSessionInUrl: false`).

En el **SQL Editor**, cambia `ESCRIBE_AQUI` (10 o más letras y números, sin espacios ni símbolos) y `CORREO_DE_LA_PERSONA`, y presiona **Run**:

```sql
do $$
declare
  v_correo text := lower('CORREO_DE_LA_PERSONA');
  v_clave  text := 'ESCRIBE_AQUI';
  v_id     uuid;
begin
  if v_clave !~ '^[A-Za-z0-9]{10,}$' then
    raise exception 'No se cambió nada: la contraseña debe tener 10 o más letras y números, sin espacios ni símbolos.';
  end if;

  select id into v_id from auth.users where email = v_correo;
  if v_id is null then
    raise exception 'No se cambió nada: no existe una cuenta con ese correo.';
  end if;

  update auth.users
     set encrypted_password = extensions.crypt(v_clave, extensions.gen_salt('bf', 10)), updated_at = now()
   where id = v_id;
  perform public.exigir_cambio_de_contrasena(v_id);
end $$;
```

Si dice «Success», la contraseña ya cambió y la persona tiene 7 días para poner la suya. Si sale un error, no cambió nada: corrige lo que dice el mensaje y repite. Al terminar, borra la consulta sin guardarla.

Para dar de baja: `update public.personas set activa = false where correo = lower('CORREO_DE_LA_PERSONA');` (nunca se borra a una persona).

Para quitar un rol se usa la fecha de México (`public.hoy_mx()`), no `current_date`, que en Supabase es la de Londres (UTC) y después de las 18:00 ya es «mañana»:

```sql
-- Rol que se usó al menos un día: termina ayer (queda el historial).
update public.membresias m
   set hasta = public.hoy_mx() - 1
  from public.personas p, public.centros c
 where m.persona_id = p.id and m.centro_id = c.id
   and p.correo = lower('CORREO_DE_LA_PERSONA') and c.codigo = 'VER' and m.rol = 'campo'
   and m.desde < public.hoy_mx();

-- Rol asignado por error HOY (empezó hoy): bórralo; poner «hasta = ayer» chocaría con «desde = hoy».
delete from public.membresias m
 using public.personas p, public.centros c
 where m.persona_id = p.id and m.centro_id = c.id
   and p.correo = lower('CORREO_DE_LA_PERSONA') and c.codigo = 'VER' and m.rol = 'campo'
   and m.desde >= public.hoy_mx();
```

Para un rol de red (sin centro), quita la tabla `centros` y cambia la condición por `m.centro_id is null`.

## 7. Verificar que RLS está activo en todas las tablas

Esta consulta debe regresar **cero filas** (cada fila sería una tabla sin permisos por fila):

```sql
select n.nspname as esquema, c.relname as tabla
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p')
  and n.nspname in ('public', 'finanzas')
  and not c.relrowsecurity;
```

Para ver todas las tablas con su estado y su número de políticas:

```sql
select n.nspname as esquema,
       c.relname as tabla,
       c.relrowsecurity as rls_activo,
       (select count(*) from pg_policies p where p.schemaname = n.nspname and p.tablename = c.relname) as politicas
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p')
  and n.nspname in ('public', 'finanzas')
order by 1, 2;
```

Y esta debe regresar **cero filas** (tablas que un visitante sin sesión podría leer o modificar):

```sql
select n.nspname || '.' || c.relname as tabla
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p', 'v')
  and n.nspname in ('public', 'finanzas')
  and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')
    or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete'));
```

Revisa también **Database → Advisors → Security Advisor**: no debe marcar tablas sin RLS.

### Probar lo que ve un rol desde el SQL Editor

El SQL Editor entra como dueño de las tablas y ve todo. Para ver lo que vería una persona, simula su sesión dentro de una transacción (cambia `ID_DE_LA_PERSONA` por el id de `auth.users`):

```sql
begin;
select set_config('request.jwt.claims', '{"sub":"ID_DE_LA_PERSONA","role":"authenticated"}', true);
set local role authenticated;
select codigo, nombre from public.centros;   -- solo sus centros
select count(*) from finanzas.movimientos_caja;
rollback;
```

### Comprobar la función de cambio de contraseña

La función `public.marcar_contrasena_cambiada()` modifica `auth.users`. Confirma que el dueño de las funciones puede hacerlo (debe decir `true`):

```sql
select has_table_privilege('postgres', 'auth.users', 'update');
```

`public.marcar_contrasena_cambiada()` solo quita la marca si la contraseña ya no es la temporal: compara contra la huella que guardó `public.exigir_cambio_de_contrasena()`. Por eso las altas de arriba usan esa función y no un `update` a mano.

Si dijera `false`, avisa antes de abrir el piloto: el primer acceso no podría completarse.

## 8. Pruebas locales (para desarrollo)

Las mismas migraciones (incluidas `0005_plantillas_fase1.sql`, `0006_capturas.sql` y `0007_operacion_diaria.sql`, con las políticas de Storage sobre un sustituto mínimo de `storage.objects`), el seed y el demo se prueban sin Supabase con `npm test` (PGlite en memoria, `supabase/tests/`; `crearBaseDePrueba({ demo: true })` carga además `demo.sql`). Si una migración nueva rompe un permiso, esas pruebas fallan antes de llegar al proyecto real.

---

## 9. Función `admin-usuarios` (alta de cuentas desde el Mando)

La pantalla **Administración → Usuarios** llama a esta función. Solo atiende a quien tiene `admin_app`. La llave secreta la pone Supabase dentro de la función (`supabase/functions/_shared/llaves.ts`): **no la copies a ningún lado**.

> En `murlotapp-piloto` está desplegada, desde el 22 de diciembre de 2026, la versión que necesita la migración `0011`.

Reglas para cambiar cuentas:

- **Nadie restablece ahí su propia contraseña.** Para cambiarla, usa **Cambiar contraseña** en el menú de Mando o en **Centros → Más**. Si la olvidaste, te da una temporal otra persona que administre.
- Lo recomendable es que al menos dos personas tengan `admin_app` y Dirección de toda la red.
- **Dirección, Administración y Administrador de la app son roles reservados.** Solo los da o los quita quien tiene `admin_app` **y** Dirección de toda la red. Las cuentas que ya tienen uno solo las cambia, desactiva o restablece alguien con esos dos roles y sin fecha de fin.
- **Antes de dar un rol reservado a una cuenta que ya existe:** (1) Dirección toca «Nueva contraseña temporal» en esa cuenta y se la entrega a la persona; (2) espera a que la persona entre y la cambie; (3) entonces le da el rol. Así, la persona estrena el rol con una contraseña que solo ella conoce. Si das el rol antes del cambio, la app responde «Primero debe cambiar su contraseña temporal».
- **Las cuentas de clientes** se dan de alta en **Clientes**, en la ficha de cada uno, con su correo completo. Piden un aviso de privacidad publicado y una versión de la función que las conozca (sección 20.3).
- Si no hay nadie que pueda hacerlo, usa [«Poner otra contraseña temporal desde Supabase»](#poner-otra-contraseña-temporal-desde-supabase) (sección 6).

Para desplegarla con la CLI:

1. Instala la CLI de Supabase y entra: `npx supabase login`.
2. Desde la carpeta del proyecto: `npx supabase link --project-ref TU_PROJECT_REF` (el ref está en Project Settings → General).
3. Despliega: `npx supabase functions deploy admin-usuarios`.

Para desplegarla **sin la CLI**, desde el panel (así está desplegada hoy). El panel recibe un solo archivo:

1. En la carpeta del proyecto, corre `npm run funcion:unir -- admin-usuarios --salida ../admin-usuarios.ts`. Une la función con lo que usa de `_shared`. El archivo queda fuera del proyecto y no se sube a GitHub. Si no tienes el proyecto en tu computadora, pide a Claude Code que lo prepare.
2. En Supabase, abre **Edge Functions → admin-usuarios** y entra a su código. Reemplaza **todo** por el contenido de ese archivo.
3. Despliega. No cambies el nombre de la función ni sus demás opciones.

Al terminar, con cualquiera de las dos formas, prueba: entra a la app con tu usuario `admin_app` → Mando → Administración → Usuarios → crea una cuenta de prueba. Luego desactívala.

Si la pantalla dice «Solo quien administra la app puede dar de alta o cambiar cuentas», revisa que tu membresía `admin_app` esté vigente (sección 6).

## 10. Exporte nocturno al Brain (preparado, apagado)

La función `exporte-nocturno` copia las vistas operativas (nunca `finanzas`) a una hoja de Google, una pestaña por vista. Mientras `EXPORTE_ACTIVO` no sea `true` no hace nada. Para activarla:

1. En Google Cloud, crea una **cuenta de servicio** con la API de Google Sheets habilitada y descarga su llave JSON. Guárdala en el gestor de contraseñas, no en Drive ni en el repositorio.
2. Crea la hoja de cálculo en el Brain (`11_ESTRATEGIA_Y_PROYECTOS/MurlotApp`) y compártela como **Editor** con el correo de la cuenta de servicio.
3. En Supabase → **Edge Functions → Secrets**, agrega:
   - `GOOGLE_CUENTA_SERVICIO`: el contenido del JSON.
   - `EXPORTE_HOJA_ID`: el id de la hoja (lo que va entre `/d/` y `/edit` en su enlace).
   - `EXPORTE_SECRETO`: un texto largo al azar.
   - `EXPORTE_ACTIVO`: `true`.
4. Despliega: `npx supabase functions deploy exporte-nocturno --no-verify-jwt` (la protege `EXPORTE_SECRETO`, no la sesión).
5. Programa la corrida nocturna en el **SQL Editor** (necesita las extensiones `pg_cron` y `pg_net`, que se activan en Database → Extensions). Cambia `TU_PROJECT_REF` y `TU_SECRETO`:

```sql
-- 2:30 a. m. de la Ciudad de México = 8:30 UTC.
-- select cron.schedule(
--   'exporte-nocturno',
--   '30 8 * * *',
--   $$ select net.http_post(
--        url := 'https://TU_PROJECT_REF.supabase.co/functions/v1/exporte-nocturno',
--        headers := jsonb_build_object('x-exporte-secreto', 'TU_SECRETO')
--      ) $$
-- );
```

Quita los `--` para activarlo. Para apagarlo: `select cron.unschedule('exporte-nocturno');` o cambia `EXPORTE_ACTIVO` a `false`.

## 11. Acceso y cuentas: 0011 a 0013

> **Estado de `murlotapp-piloto`:**
>
> - **Entrega B:** publicada el 22 de diciembre de 2026.
> - **Entrega C:** aplicada el 22 de diciembre de 2026.
>
> Los pasos 11.1 a 11.4 quedan para otro proyecto que ya esté en uso. 11.5 sirve en cualquier momento.

Son dos entregas, con varios días entre una y otra:

- **Entrega B:** la migración `0011`, la función `admin-usuarios` y la versión nueva de la app. Agrega funciones y no quita permisos a nadie.
- **Entrega C:** las migraciones `0012` y `0013`. La base empieza a exigir las reglas: quién cambia cuentas, y que nadie con contraseña temporal vea datos ni envíe hasta cambiarla.

Si el proyecto es nuevo y todavía no hay personas ni celulares usando la app, aplica las migraciones seguidas (sección 1) y despliega la función (sección 9). No necesitas el resto de esta sección.

**Para saber en qué punto vas**, pega esto en el SQL Editor. Solo lee; se puede repetir cuando quieras:

```sql
select '0010' as revision, to_regprocedure('public.arranque_centros()') is not null as listo
union all
select '0011', to_regprocedure('public.mi_estado_de_acceso()') is not null
union all
select '0012', exists (select 1 from pg_constraint where conname = 'membresias_admin_app_red')
union all
select '0013', to_regprocedure('public.exigir_envio_de(jsonb, text)') is not null
union all
select 'pausa activa', exists (
  select 1 from pg_proc
   where oid = to_regprocedure('public.cuenta_habilitada()') and prosrc like '%estado_de_cuenta%'
)
order by revision;
```

«pausa activa» dice si la base detiene a quien tiene una contraseña temporal. Es `true` desde `0013`, y solo vuelve a `false` si se usa el archivo de emergencia de 11.5.

### 11.1 Entrega B: 0011, función y app

Hazlo **fuera del horario de captura**: al actualizarse, la app se recarga y puede borrar un formulario de caja chica a medio llenar.

1. Revisa con la consulta de arriba que `0010` diga `true` y las demás `false`. Si no es así, detente y pide ayuda.
2. Aplica `supabase/migrations/0011_acceso_funciones.sql` como dice la sección 1. Repite la consulta: `0011` debe decir `true`.
3. Despliega la función `admin-usuarios` (sección 9). Es la misma función de antes, con cambios.
4. En seguida, publica la versión nueva de la app: se fusiona su pull request en GitHub y Vercel la publica sola. Hasta entonces, cambiar roles puede responder «Actualiza la app para cambiar roles». Es esperado.
5. Entra a la app con tu cuenta. Comprueba que Mando abre y que **Mando → Administración → Usuarios** muestra la lista.

No cambies el orden: la función nueva necesita `0011`.

### 11.2 Espera varios días

Cada celular recibe la versión nueva cuando abre la app con señal. La versión anterior no indica quién capturó, ni explica por qué un envío está en espera. Por eso la entrega C se aplica cuando todos los celulares ya se actualizaron.

**Mientras solo tengan cuenta quienes administran**, basta con que abran la versión nueva, con señal, en sus propios celulares y computadoras. No hay que preguntar en los centros.

Cuando ya haya cuentas del personal, pregunta en cada centro si abrieron la app con señal en todos sus celulares. Como ayuda, esta consulta dice con qué versión se envió la última foto de cada persona. Quien no ha enviado fotos no aparece, y una foto tomada antes de actualizar puede salir como «app anterior»:

```sql
select distinct on (p.id) p.nombre, o.created_at as ultima_foto,
       case when o.user_metadata ? 'autor_id' then 'app nueva' else 'app anterior' end as version
  from storage.objects o
  join public.personas p on p.id = o.owner
 where o.bucket_id = 'evidencias' and p.activa
 order by p.id, o.created_at desc;
```

**Si un celular sigue con la app anterior** (los envíos no salen, o no se ven las rutinas, y la app no explica por qué):

1. Con señal, cierra la app por completo y vuelve a abrirla. Espera un minuto: se actualiza sola. Si sigue igual, ciérrala y ábrela otra vez.
2. Si pide cambiar la contraseña, cámbiala. Si no la acepta, puede estar vencida: pide otra temporal.
3. Abre **Más → Por enviar**. Lo que está pendiente sale solo. Si algo quedó con error, toca «Reintentar».

**No borres la app ni los datos del navegador:** ahí están las capturas que faltan por enviar.

### 11.3 Antes de la entrega C: revisiones

Haz la revisión 2 unos días antes, para que cada quien tenga tiempo de cambiar su contraseña. El día que vas a aplicar C, haz las cinco en este orden. **Si un resultado no es el esperado, no sigas.** Todas se pegan en el SQL Editor. Solo la segunda consulta de la revisión 2 cambia algo; las demás solo leen.

**Revisión 1. Ningún administrador de la app ligado a un centro.** Debe decir `0`. Cuenta también los roles que ya terminaron:

```sql
select count(*) as con_centro from public.membresias where rol = 'admin_app' and centro_id is not null;
```

Si dice otro número, detente y pide ayuda: `0012` no se podría aplicar.

**Revisión 2. Cuentas que quedarían en pausa.** Con `0013`, quien tenga una contraseña temporal sin cambiar no verá datos y sus envíos esperarán en el celular. No se pierden: salen solos cuando cambie su contraseña. Quienes administran o son de Dirección salen primero:

```sql
select p.nombre, p.correo,
       case
         when t.persona_id is null then '1. Marca sin huella: paso obligatorio'
         when t.creado_en + interval '7 days' <= now() then '2. Vencida: poner otra temporal'
         else '3. Vence el ' || to_char((t.creado_en + interval '7 days') at time zone 'America/Mexico_City', 'DD/MM/YYYY HH24:MI')
       end as situacion,
       public.cuenta_reservada(p.id) as direccion_o_administra
  from public.personas p
  join auth.users u on u.id = p.id
  left join public.contrasenas_temporales t on t.persona_id = p.id
 where p.activa
   and (t.persona_id is not null or u.raw_app_meta_data ->> 'must_change_password' = 'true')
 order by direccion_o_administra desc, situacion, p.nombre;
```

Si no sale nadie, pasa a la revisión 3. Si sale alguien, resuélvelo según la columna `situacion`, **empezando por quienes dicen `true` en `direccion_o_administra`**. Si la única persona que administra queda en pausa, nadie podrá poner contraseñas desde la app.

- **«1. Marca sin huella». Este paso es obligatorio.** Con `0013` estas personas no podrían cambiar su contraseña, porque la base no tiene con qué compararla. Esta consulta lo corrige para todas a la vez y les da 7 días para cambiarla:

  ```sql
  select p.correo, public.exigir_cambio_de_contrasena(p.id)
    from public.personas p
    join auth.users u on u.id = p.id
   where p.activa
     and u.raw_app_meta_data ->> 'must_change_password' = 'true'
     and not exists (select 1 from public.contrasenas_temporales t where t.persona_id = p.id);
  ```

  No cambia la contraseña de nadie: cada persona entra con la que ya tiene y la app le pide una nueva, distinta. Si alguien no la recuerda, dale otra temporal.

- **«2. Vencida».** Dale otra contraseña temporal en **Mando → Administración → Usuarios → Nueva contraseña temporal**. Si la app no te deja, o si es la única cuenta que administra, usa [«Poner otra contraseña temporal desde Supabase»](#poner-otra-contraseña-temporal-desde-supabase) (sección 6). También sirve después de aplicar 0013.
- **«3. Vence el…».** La persona solo tiene que entrar y cambiarla.

Pide a quienes dicen `true` en `direccion_o_administra` que entren y cambien su contraseña **antes** de seguir. Después repite la primera consulta de esta revisión: ya no debe salir nadie en la situación 1, ni nadie con `true`. Las demás personas pueden cambiarla después; mientras tanto estarán en pausa.

**Revisión 3. Alguien podrá seguir administrando.** Debe salir al menos una persona: cuenta activa, con Dirección y Administrador de la app de toda la red, sin fecha de fin. Lo mejor es que salgan dos:

```sql
select p.nombre, p.correo
  from public.personas p
 where public.estado_de_cuenta(p.id) = 'activa'
   and 2 = (
     select count(distinct m.rol)
       from public.membresias m
      where m.persona_id = p.id
        and m.rol in ('direccion', 'admin_app')
        and m.centro_id is null
        and m.hasta is null
        and m.desde <= public.hoy_mx()
   )
 order by p.nombre;
```

Si no sale nadie, detente: después de `0012` nadie podría dar ni quitar Dirección, Administración o Administrador de la app desde la app. Busca la causa:

- **La persona tiene una contraseña temporal sin cambiar.** Se resuelve en la revisión 2.
- **Uno de sus dos roles tiene fecha de fin, o le falta un rol.** Agrégale el que falte con la consulta que corresponda. **No uses «Crear el primer usuario» de la sección 6 con una cuenta que ya existe:** le pondría su contraseña como temporal. Cambia `CORREO_DE_LA_PERSONA`; si se repite, no agrega el rol dos veces.

Si le falta Administrador de la app:

```sql
insert into public.membresias (persona_id, rol)
select p.id, 'admin_app'
  from public.personas p
 where p.correo = lower('CORREO_DE_LA_PERSONA')
   and p.activa
   and not exists (
     select 1 from public.membresias m
      where m.persona_id = p.id and m.rol = 'admin_app'
        and m.centro_id is null and m.hasta is null and m.desde <= public.hoy_mx()
   );
```

Si le falta Dirección:

```sql
insert into public.membresias (persona_id, rol)
select p.id, 'direccion'
  from public.personas p
 where p.correo = lower('CORREO_DE_LA_PERSONA')
   and p.activa
   and not exists (
     select 1 from public.membresias m
      where m.persona_id = p.id and m.rol = 'direccion'
        and m.centro_id is null and m.hasta is null and m.desde <= public.hoy_mx()
   );
```

Repite la primera consulta de esta revisión. Si todavía no sale nadie, detente y pide ayuda.

**Revisión 4. Las fotos guardan quién las tomó.** Debe decir `1`:

```sql
select count(*) as columna
  from information_schema.columns
 where table_schema = 'storage' and table_name = 'objects' and column_name = 'user_metadata';
```

Si dice `0`, detente y pide ayuda: `0013` no se podría aplicar.

**Revisión 5. Los celulares ya tienen la app nueva** (11.2).

### 11.4 Entrega C: 0012 y 0013

1. Aplica `supabase/migrations/0012_cuentas_protegidas.sql`. El editor avisa de operaciones destructivas: es esperado, presiona **Run query**.
2. Aplica `supabase/migrations/0013_envios_en_pausa.sql`. El editor avisa lo mismo.
3. Repite la consulta del inicio de esta sección: los cinco renglones deben decir `true`.
4. Entra a la app con tu cuenta. Comprueba que Mando abre con datos y que Usuarios muestra la lista.
5. Haz la prueba completa que sigue.

**Prueba con una cuenta inventada.** Quien solo administra no puede capturar, así que hace falta otra cuenta. La contraseña temporal la maneja una persona: no va en un chat ni en un documento.

1. En **Mando → Administración → Centros**, al abrir el centro, en **Datos del centro**, revisa que el centro de la prueba tenga su **fecha de arranque**. Si está vacía, pon la fecha en que el centro empezará de verdad, posterior a hoy; si aún no se sabe, pon una fecha futura y corrígela después. Con la fecha de hoy, o vacía, el Mando avisaría rutinas faltantes desde mañana.
2. En **Mando → Administración → Usuarios**, crea una cuenta con un usuario y un nombre inventados, y el rol Responsable de centro en ese centro.
3. Entra con esa cuenta en otro celular, o en una ventana privada del navegador, y cambia la contraseña temporal.
4. En **Hoy**, abre «Apertura y cierre del centro», elige Momento y Hora, escribe `PRUEBA` en Observaciones, toma una foto que no muestre personas y envía. Espera a que no quede nada en **Más → Por enviar**. La captura, su foto y la cuenta desactivada se quedan para siempre; no cambian aves, inventario ni indicadores. Si activas el exporte nocturno en los 35 días siguientes, la prueba saldrá en la hoja.
5. Revisa que la foto guardó a su autor:

   ```sql
   select coalesce((user_metadata ->> 'autor_id') = owner::text, false) as autor_correcto
     from storage.objects
    where bucket_id = 'evidencias'
    order by created_at desc
    limit 1;
   ```

   - `true`: está bien.
   - `false`: revisa que ese equipo tenga la app nueva (11.2). Si ya la tiene, detente y avisa a quien da soporte a la app. No lo escribas en el repositorio, que es público.
   - **Ninguna fila:** todavía no ha llegado ninguna foto, así que no se ha comprobado nada. Revisa «Por enviar» y repite.

6. En Usuarios, toca «Nueva contraseña temporal» en esa cuenta para comprobar que funciona. Después toca **Desactivar**.

### 11.5 Si algo sale mal después de 0013

Las capturas no se pierden: esperan en los celulares. Pide a la persona que cierre y abra la app con señal. Si sigue igual, mira en qué estado está su cuenta. Esta consulta solo lee:

```sql
select p.nombre, p.correo, public.estado_de_cuenta(p.id) as estado
  from public.personas p
 order by estado, p.nombre;
```

- **`contrasena_temporal`:** la pausa funciona como debe. La persona tiene que cambiar su contraseña. Si venció o no la recuerda, dale otra desde Usuarios. Si la app no te deja, o si es la única cuenta que administra, usa [«Poner otra contraseña temporal desde Supabase»](#poner-otra-contraseña-temporal-desde-supabase) (sección 6). **No uses `regresar_0013.sql`:** la app le seguiría pidiendo cambiarla.
- **`activa`, y aun así la base la trata como si estuviera en pausa** (no ve datos, o sus envíos siempre esperan): primero revisa en Usuarios que tenga un rol vigente en su centro, y en **Más → Por enviar** que lo pendiente no sea de otra persona; en esos casos `regresar_0013.sql` no ayuda. Si las dos cosas están bien, es una falla de `0013`. Este es el único caso para `regresar_0013.sql`. Con el sí de Murlota, pega completo `supabase/emergencia/regresar_0013.sql` en el SQL Editor y presiona **Run**.
- **`desactivada`:** no puede entrar a propósito. Si debe volver, toca **Reactivar** en Usuarios. La cuenta inventada de 11.4 sale así.
- **Cualquier otro estado:** detente y pide ayuda.

Qué hace `regresar_0013.sql`:

- Quita la pausa de la base por contraseña temporal, para todas las cuentas.
- No quita lo demás: la app sigue pidiendo el cambio de contraseña y guarda los envíos hasta que se haga. Las cuentas desactivadas siguen sin acceso, y cada envío debe seguir siendo de la persona que tiene la sesión.
- No es una migración: no se copia a `supabase/migrations/`.

Después de usarlo, la consulta del inicio de la sección 11 dice `false` en «pausa activa».

**Para volver a poner la pausa**, ya corregida la falla, repite la revisión 2 de 11.3 y pega completo `supabase/emergencia/volver_a_0013.sql`. «pausa activa» debe volver a decir `true`.

Los dos archivos se pueden aplicar más de una vez. Si falta `0013`, se detienen y no cambian nada. **No vuelvas a aplicar `0013`:** solo se aplica una vez.

## 12. Entrar con código: 0014 y `correos`

Con esto, Supabase Auth genera un código de 8 números para entrar y la función `correos` lo manda al correo de la persona. Son tres piezas, en este orden:

- **La migración `0014`.** Quien entra con un código crea su contraseña aunque la temporal ya haya vencido, y la base lleva el tope de 10 correos al día por dirección.
- **La función `correos`.** Es la única que manda correos. Solo manda el código para entrar: en español, sin enlaces ni imágenes. El código vence en 15 minutos.
- **El «Send Email hook» de Supabase Auth.** Hace que Auth le pida cada correo a `correos`. Se enciende al final.

Las cuentas `@equipo.grupomurlota.com` no tienen buzón: nunca reciben correos y siguen entrando con su usuario y su contraseña.

**Para saber en qué punto vas**, pega esto en el SQL Editor. Solo lee; se puede repetir cuando quieras:

```sql
select '0014' as revision, to_regprocedure('public.apartar_correo(text)') is not null as listo;
```

### 12.1 Antes de empezar

**Quién envía.** `correos` envía con Resend. Hace falta una cuenta con un dominio de envío verificado y una llave con permiso solo de envío, solo para ese dominio.

- En el DNS agrega **solo** los registros que muestre Resend para ese dominio de envío. No cambies los demás registros de correo del dominio principal.
- En Resend deja apagados el seguimiento de clics y el de aperturas: agregan enlaces e imágenes al correo.
- La llave va directo a los secretos de Supabase (12.4). Nunca a un chat, a un documento ni al repositorio.

**Ajustes de Supabase.** En **Authentication → Sign In / Providers**, proveedor **Email**:

| Ajuste | Valor |
|---|---|
| Enable magic links and email OTP | Encendido |
| Email OTP length | `8`. Con otro valor, `correos` no manda ningún código |
| Email OTP expiration | `900` (15 minutos, lo que dice el correo). Nunca `0`: Supabase lo toma como 24 horas |

En la misma pantalla, el proveedor **Phone** va apagado: los códigos solo se mandan por correo.

### 12.2 Migración 0014

1. La consulta de arriba debe decir `false`. Si dice `true`, ya está aplicada: pasa a 12.3.
2. Aplica `supabase/migrations/0014_entrar_con_codigo.sql` como dice la sección 1. El editor avisa de operaciones destructivas: es esperado, presiona **Run query**.
3. Repite la consulta: debe decir `true`.

Se puede aplicar con la app en uso: no cambia políticas ni quita permisos a nadie. Al aplicarse completa dos datos, sin tocar a quien ya los tiene:

- Cada cuenta marcada para cambiar su contraseña queda con su huella. Su temporal vence 7 días después de aplicar la migración.
- Cada persona sin correo escrito queda con el de su cuenta, en minúsculas.

### 12.3 Función `correos`

Supabase Auth la llama con un pedido firmado, no con la sesión de una persona. Por eso se despliega **sin** verificación de JWT; la función revisa la firma de cada pedido y rechaza los demás.

Con la CLI (después de `login` y `link`, como en la sección 9): `npx supabase functions deploy correos --no-verify-jwt`.

**Sin la CLI**, desde el panel:

1. En la carpeta del proyecto, corre `npm run funcion:unir -- correos --salida ../correos.ts`. El archivo queda fuera del proyecto y no se sube a GitHub.
2. En Supabase, abre **Edge Functions** y crea una función nueva desde el editor. Su nombre es `correos`, tal cual. Reemplaza **todo** el código por el contenido de ese archivo.
3. Apaga la verificación de JWT de la función (**Verify JWT**; en algunos paneles, «Verify JWT with legacy secret») y despliega. Si el panel no muestra esa opción, detente y despliégala con la CLI.

Mientras no tenga sus tres secretos, la función responde que no está configurada y no envía nada.

### 12.4 Secretos y hook

Hazlo en este orden. El hook se guarda hasta el final: desde que se enciende, **todos** los correos de Auth pasan por `correos`.

1. **Authentication → Hooks → Send Email hook.** Tipo HTTPS, con la dirección `https://TU_PROJECT_REF.supabase.co/functions/v1/correos` (el ref está en Project Settings → General). Genera el secreto y cópialo, **sin guardar todavía** el hook.
2. **Edge Functions → Secrets.** Agrega los tres. Los valores los escribe una persona, ahí mismo:
   - `SEND_EMAIL_HOOK_SECRET`: el secreto del hook, completo, con `v1,whsec_` al inicio.
   - `RESEND_API_KEY`: la llave de Resend.
   - `CORREO_REMITENTE`: quién firma el correo, con la forma `Nombre <direccion@dominio>`. El dominio es el que verificaste en Resend.

   La dirección del proyecto y la llave de servicio las pone Supabase: no se agregan.
3. Repasa los ajustes de 12.1.
4. Regresa al hook, **guárdalo y enciéndelo**.
5. **En seguida, Authentication → Rate Limits → «Rate limit for sending emails»: `2000`.** Es el límite por hora de todo el proyecto y cuenta cada pedido que llega a `correos`, también los que no envía. No salen más correos por subirlo: cada dirección conserva su tope de 10 al día. Si el panel no te deja cambiarlo, detente y pide ayuda.

### 12.5 Prueba

Con una cuenta inventada. El buzón lo controla quien hace la prueba.

1. En **Mando → Administración → Usuarios**, crea una cuenta con un nombre inventado y el correo de ese buzón de prueba.
2. En Supabase, **Authentication → Users**, abre el menú de esa cuenta y toca *Send magic link*. Debe llegar un correo en español, sin enlaces, con un código de 8 números y con `CORREO_REMITENTE` como remitente, y no debe caer en correo no deseado. Aquí solo se comprueba que el correo llega: el código no se usa.
3. En **Edge Functions → correos → Invocations**, revisa la llamada: respondió `200` en menos de 3 segundos, también la primera vez. Auth espera 5 segundos en total.
4. En la misma cuenta, toca *Send password recovery*. Debe fallar y no debe llegar nada: `correos` solo manda códigos para entrar.
5. Cuando ya no la necesites, desactiva la cuenta en Usuarios.

**Si el correo no llega,** mira el registro de la función (**Edge Functions → correos → Logs**). Cada falla deja un renglón que empieza con `correos` y termina con lo que falló. El registro nunca lleva el código, la dirección ni una llave.

| El renglón termina en | Qué revisar |
|---|---|
| `sin configurar` | Falta alguno de los tres secretos |
| `firma` | `SEND_EMAIL_HOOK_SECRET` no es el secreto del hook, o no está completo |
| `CORREO_NO_ENVIADO` | «Email OTP length» no dice `8`, o el pedido llegó incompleto |
| `CORREO_NO_DISPONIBLE` | Se pidió otro tipo de correo (recuperación, invitación, cambio de correo). Es lo esperado: no se manda |
| `base` y un código, o `base sin respuesta` | Falta `0014` (12.2), o la base tardó en contestar |
| `tope` | Esa dirección ya llegó a 10 correos hoy. Mañana, hora de México, vuelve a empezar |
| `resend` y un número, o `resend sin respuesta` | Resend no aceptó el envío. Revisa la llave, el remitente y el dominio; `429` es el límite de envíos de tu plan de Resend |
| No hay renglón, y la llamada respondió `200` | La cuenta es `@equipo.grupomurlota.com` o está desactivada: no se le manda. Si no es eso, Resend sí recibió el correo: búscalo en Resend y en correo no deseado |
| No hay renglón ni llamada | El hook no está encendido o su dirección no es la de la función. Si sí lo está, mira los registros de Auth: «email rate limit exceeded» pide subir el límite por hora (12.4) |

### 12.6 Para detener los correos

Apaga **Enable magic links and email OTP** (Authentication → Sign In / Providers → Email). Auth deja de pedir códigos para entrar, y `correos` no manda ningún otro tipo de correo. La contraseña sigue sirviendo.

**No apagues el hook para esto:** Supabase volvería a mandar sus propios correos, en inglés y con enlace.

Para reanudarlos, vuelve a encender ese ajuste.

## 13. Parvadas que cuadran: 0020 a 0022

> **Estado de `murlotapp-piloto`:** las tres están aplicadas desde el 24 de diciembre de 2026, en el orden de abajo.

Con esto, el número de aves de cada parvada sale de sus capturas y se corrige con un conteo físico. También se pueden separar y juntar parvadas, cerrarlas y anular un movimiento equivocado. Va en este orden:

1. **Las migraciones `0020` y `0021`, el mismo día.** La app publicada sigue funcionando con ellas: las vistas solo agregan columnas. Desde `0021`, una vacuna o un movimiento con más aves que las calculadas ya no se rechaza.
2. **La versión nueva de la app.** Mientras no exista la versión 2 de las rutinas, trabaja con la 1 y no muestra lo nuevo.
3. **La migración `0022`, al final,** cuando los celulares ya tengan la app nueva. Una app anterior no sabe preguntar a qué centro van las aves, y no dejaría terminar una salida a otro centro.

Si el proyecto es nuevo y todavía no hay celulares usando la app, aplica las tres seguidas (sección 1). No necesitas el resto de esta sección.

**Para saber en qué punto vas**, pega esto en el SQL Editor. Solo lee; se puede repetir cuando quieras:

```sql
select '0020' as revision, to_regprocedure('public.resumen_aves(uuid)') is not null as listo
union all
select '0021', to_regprocedure('public.centros_de_la_red()') is not null
union all
select '0022', exists (select 1 from public.plantillas_rutina where codigo = 'R-07' and version = 2)
order by revision;
```

### 13.1 Migraciones 0020 y 0021

1. La consulta de arriba debe decir `false` en las tres. Si no es así, detente y pide ayuda.
2. Guarda el resultado de esta consulta, para compararlo después. Solo lee:

   ```sql
   select parvada_id, hembras_actuales, machos_actuales from public.v_aves_parvada order by 1;
   ```

3. Aplica `supabase/migrations/0020_libro_de_aves.sql` como dice la sección 1.
4. Repite la consulta del paso 2. Debe dar lo mismo, salvo en las parvadas que tuvieron capturas mientras tanto. Si otra cambió, detente y pide ayuda antes de seguir.
5. Aplica `supabase/migrations/0021_movimientos_de_parvada.sql`. Repite la consulta de avance: `0020` y `0021` deben decir `true`.
6. Mira cuántas parvadas necesitan un conteo. Solo lee:

   ```sql
   select count(*) filter (where sin_cuadrar > 0) as por_contar, count(*) as total from public.v_aves_parvada;
   ```

   Una parvada «por contar» no es una falla: ya le faltaban aves y antes solo se veía en 0.
7. Entra a la app con tu cuenta y comprueba que Mando abre con datos.

### 13.2 La app nueva

1. Publica la versión nueva de la app: se fusiona su pull request en GitHub y Vercel la publica sola.
2. Pide a cada responsable de centro y al MVZ que abran la app **con señal** en todos sus celulares. Confírmalo persona por persona: no hay una consulta que diga qué versión tiene cada celular.
3. Avísales que el primer conteo físico de cada parvada es el que pone su número al día. Primero se sacan las muertas del día y luego se cuentan solo las vivas.

### 13.3 Migración 0022

1. La consulta de avance debe decir `true` en `0020` y `0021`, y `false` en `0022`.
2. Aplica `supabase/migrations/0022_plantillas_aves.sql`.
3. Revisa que haya una sola versión vigente de cada rutina, y que sea la 2. Solo lee:

   ```sql
   select codigo, version from public.plantillas_rutina where vigente and codigo in ('R-05', 'R-07') order by codigo;
   ```

4. Abre la app con señal con la cuenta de un responsable. En el detalle de una parvada debe aparecer «Contar aves».

Lo que alguien capturó sin señal con la versión 1 se acepta y se cuenta bien aunque llegue después.

**Cada semana, durante el arranque y mientras no esté `0033`,** busca capturas que quedaron en una parvada cuya separación se anuló. Debe decir `0`; si no, avisa a quien da soporte a la app. Solo lee:

```sql
select count(*) from public.v_capturas_rutina c join public.parvadas p on p.id = c.parvada_id
 where p.archivado_en is not null and p.origen_parvada_id is not null;
```

### 13.4 Para regresar

Regresa solo la parte que falla, con el sí de Murlota.

- **Las rutinas.** Esto vuelve a la versión 1 y la app deja de ofrecer lo nuevo. Lo ya capturado con la 2 sigue contando. Pégalo completo:

  ```sql
  begin;
  update public.plantillas_rutina set vigente = false where codigo in ('R-05', 'R-07') and version = 2;
  update public.plantillas_rutina set vigente = true where codigo in ('R-05', 'R-07') and version = 1;
  commit;
  ```

  Para volver a la versión 2, cambia primero la 1 a `false` y después la 2 a `true`. No vuelvas a aplicar `0022`.
- **La app.** Primero regresa las rutinas a la versión 1. Luego pide a cada responsable de centro y al MVZ que abran la app **con señal** en todos sus celulares y confirmen que «Por enviar» está vacío: la app anterior no sabe que lo de una parvada nueva espera a su separación, y podría quedar con error. Después, en Vercel, vuelve al despliegue anterior. Con la app anterior:
  - Las parvadas separadas se siguen viendo. Las cerradas dejan de salir en la lista; no se borran.
  - Los movimientos nuevos salen con su clave (`separar`, `juntar`, `cierre`), y uno anulado se ve como si siguiera vigente. Las aves de hoy sí son correctas, porque las calcula la base.
  - El cumplimiento de días pasados se cuenta como antes: puede cambiar en las parvadas que se cerraron o se separaron.
- **La base.** No borres columnas ni funciones. Si el cálculo de aves fallara, se corrige con una migración nueva; pide ayuda.

Una parvada que nació de una separación no se deshace al regresar.

## 14. Captura y alertas: 0023 a 0026

> **Estado de `murlotapp-piloto`:** aplicadas las cuatro el 24 de diciembre de 2026, con las revisiones de 14.2 en orden. No las vuelvas a aplicar en ese proyecto.

Con esto, la apertura y el cierre del centro son dos rutinas, se puede capturar lo que faltó en los últimos 7 días, una vacuna se puede aplazar o declarar ya aplicada, y Mando avisa cuando la postura cae. Va en este orden, **la misma noche**:

1. **Las cuatro migraciones, seguidas y en orden.** La app publicada sigue funcionando con ellas: las vistas solo agregan columnas.
2. **La versión nueva de la app,** enseguida.

No dependen de `0014`: se aplican igual si todavía no está.

Si el proyecto es nuevo y todavía no hay celulares usando la app, aplica las cuatro seguidas (sección 1). No necesitas el resto de esta sección, salvo la 14.4.

### 14.1 Antes de empezar

1. Hazlo **de noche, después del cierre de los centros y antes de las 12** (hora de México). La apertura se espera desde el día siguiente al que se aplica `0024`.
2. Pide a cada responsable de centro que abra la app **con señal** en todos sus celulares y confirme que «Por enviar» está vacío. Un cierre del mismo día capturado en dos celulares, uno con cada versión de la rutina, quedaría con error en uno de los dos.
3. Revisa que esté lo que se necesita. Solo lee; las seis filas deben decir `true`:

   ```sql
   select '0013' as revision, to_regprocedure('public.exigir_envio_de(jsonb, text)') is not null as listo
   union all
   select '0020', to_regprocedure('public.libro_aves(uuid, uuid)') is not null
   union all
   select '0021', to_regprocedure('public.aplicar_movimiento_parvada()') is not null
   union all
   select '0022', exists (select 1 from public.plantillas_rutina where codigo = 'R-05' and version = 2 and vigente)
   union all
   select 'versiones 1', (select count(*) = 3 from public.plantillas_rutina where vigente and version = 1 and codigo in ('R-04', 'R-10', 'R-19'))
   union all
   select 'sin 0023 a 0026', not exists (select 1 from public.plantillas_rutina where codigo in ('R-26', 'R-27'))
      and to_regclass('public.v_tareas_tardias') is null and to_regclass('public.v_tendencia_parvada') is null
   order by revision;
   ```

   Si alguna dice `false`, detente y pide ayuda.
4. Guarda el resultado de estas dos consultas, para compararlo después. Solo leen:

   ```sql
   select indicador, etapa, centro_id, severidad, valor, activo from public.umbrales_alerta order by 1, 2, 3, 4;
   ```

   ```sql
   select indicador, severidad, count(*) from public.v_alertas group by 1, 2 order by 1, 2;
   ```

### 14.2 Las cuatro migraciones

1. Aplica, en este orden y como dice la sección 1: `0023_plantillas_captura.sql`, `0024_captura_tardia.sql`, `0025_vacunas_y_lotes.sql` y `0026_alertas_utiles.sql`. No te detengas entre `0023` y `0024`: mientras falte `0024`, Mando cuenta como faltante la apertura de los días pasados.
2. Si una falla, no sigas con la siguiente. La app publicada funciona igual con las que ya entraron. Si la que falla es `0024` y no se resuelve esa noche, regresa las rutinas (14.4).
3. Revisa las rutinas vigentes. Solo lee:

   ```sql
   select codigo, version, esperada_desde from public.plantillas_rutina
    where vigente and codigo in ('R-04', 'R-10', 'R-19', 'R-26', 'R-27') order by codigo;
   ```

   Deben salir cinco: las tres primeras en versión 2, y R-26 y R-27 en versión 1. Solo R-26 lleva fecha, y es la de mañana.
4. Revisa los límites. Solo lee:

   ```sql
   select indicador, etapa, severidad, valor, activo, apagado, minimo_aves, por_definir from public.umbrales_alerta order by 1, 2, 3;
   ```

   Todo lo que guardaste en el paso 14.1 sigue igual, con `apagado` en `false` y `minimo_aves` en `0`. Hay dos renglones nuevos de `caida_postura`: el aviso, en 10, y la crítica, apagada. Los dos dicen `por_definir`.
5. Repite la segunda consulta que guardaste. Las alertas de antes siguen; puede haber nuevas de `caida_postura`. Las de `nacimiento_minimo` no cambian mientras no haya lotes con «Huevos que pasaron a nacedora».
6. Revisa que las vistas respeten los permisos de cada persona. Solo lee; las siete deben decir `security_invoker=true`:

   ```sql
   select relname, reloptions from pg_class
    where oid in ('public.v_capturas_rutina'::regclass, 'public.v_tareas_tardias'::regclass, 'public.v_calendario_vacunas'::regclass,
                  'public.v_lotes_incubacion'::regclass, 'public.v_indicadores_parvada_dia'::regclass, 'public.v_tendencia_parvada'::regclass,
                  'public.v_alertas'::regclass)
    order by relname;
   ```

7. Revisa quién puede leerlas y usar la función. Solo lee; `app` debe decir `true` y `visitante`, `false`, en todas:

   ```sql
   select v as nombre, has_table_privilege('authenticated', v, 'select') as app, has_table_privilege('anon', v, 'select') as visitante
     from unnest(array['public.capturas_hora_temprana', 'public.v_tareas_tardias', 'public.v_calendario_vacunas', 'public.v_lotes_incubacion',
                       'public.v_indicadores_parvada_dia', 'public.v_tendencia_parvada', 'public.v_alertas']) v
   union all
   select f, has_function_privilege('authenticated', f, 'execute'), has_function_privilege('anon', f, 'execute')
     from unnest(array['public.es_captura_tardia(date, timestamptz)', 'public.puedo_ver_captura(uuid, uuid)']) f;
   ```

8. Entra a la app con tu cuenta y comprueba que Red, Indicadores y Alertas abren con datos.

### 14.3 La app nueva y la mañana siguiente

1. Publica la versión nueva de la app: se fusiona su pull request en GitHub y Vercel la publica sola.
2. A la mañana siguiente, con la cuenta de un responsable: en Hoy debe salir «Apertura del centro». En Mando → Red no deben aparecer aperturas faltantes de días pasados.
3. Pide a los centros que abran la app con señal. Quien siga con la anterior puede capturar; solo no ve lo nuevo.
4. **Con el MVZ:** en Mando → Administración → Umbrales se confirman los límites, se pone desde cuántas aves muertas avisar y, si él lo decide, se apaga uno en un centro. Nada de eso se hace solo.

Lo que alguien capturó sin señal con la versión anterior de una rutina se acepta aunque llegue después, y un lote que empezó con la versión 1 se termina con la 1.

### 14.4 Para regresar

Regresa solo la parte que falla, con el sí de Murlota.

- **Las rutinas.** Pega completo `supabase/emergencia/regresar_plantillas_captura.sql`. Quedan vigentes las versiones 1 de R-04, R-10 y R-19, y se retiran R-26 y R-27. Lo ya capturado no se toca, y un lote que empezó con la versión 2 se termina con ella. Se puede correr dos veces.

  Para volver a las versiones nuevas no apliques otra vez `0023`. Pega esto; la apertura se vuelve a esperar desde el día siguiente:

  ```sql
  begin;
  update public.plantillas_rutina set vigente = false where codigo in ('R-04', 'R-10', 'R-19') and version = 1;
  update public.plantillas_rutina set vigente = true where (codigo in ('R-04', 'R-10', 'R-19') and version = 2) or (codigo in ('R-26', 'R-27') and version = 1);
  update public.plantillas_rutina set esperada_desde = public.hoy_mx() + 1 where codigo = 'R-26' and version = 1;
  commit;
  ```

- **La app.** En Vercel, vuelve al despliegue anterior: funciona con la base nueva. Una vacuna aplazada se ve con su fecha del plan, y lo capturado después se ve como a tiempo.
- **Las alertas.** En Mando → Administración → Umbrales, quita «Avisar» a la caída de postura y pon en 0 las aves muertas. Hazlo antes de regresar la app: la anterior no tiene esas opciones.
- **La base.** No borres tablas, columnas, vistas ni funciones.

## 15. Bodega y alimento: 0027 a 0029

> **Estado de `murlotapp-piloto`:** las tres migraciones se aplicaron el 24 de diciembre de 2026. Fueron juntas, sin esperar los días del paso 3, porque todavía no había capturas ni personal con la app.

Con esto, el producto se elige de una lista y se reconoce aunque se escriba distinto, hay costales de 40 y 50 kg, la bodega se cuenta en una sola pantalla y cada conteo dice cuánto faltó o sobró. Va en este orden, y **la última parte espera días**:

1. **Migraciones 0027 y 0028.** Solo agregan. La app publicada sigue funcionando con ellas.
2. **La versión nueva de la app.** Trabaja con las rutinas que ya están vigentes.
3. **Días después, 0029** (las rutinas nuevas), cuando todos los celulares tengan la app nueva. Una app anterior puede capturarlas, pero no calcula los kilos de los costales de 40 y 50: los días de alimento y los indicadores quedarían cortos.

No dependen de `0014`: se aplican igual si todavía no está. Si el proyecto es nuevo y todavía no hay celulares usando la app, aplica las tres seguidas (sección 1).

**Para saber en qué punto vas**, pega esto en el SQL Editor. Solo lee; se puede repetir cuando quieras:

```sql
select '0027' as revision, to_regclass('public.insumos_nombres') is not null as listo
union all
select '0028', to_regclass('public.v_conteos_inventario') is not null
union all
select '0029', exists (select 1 from public.plantillas_rutina where codigo = 'R-08' and version = 2)
order by revision;
```

### 15.1 Antes de empezar

1. La consulta de arriba debe decir `false` en las tres. Si no es así, detente y pide ayuda.
2. Revisa que esté lo que se necesita. Solo lee; las cuatro filas deben decir `true`:

   ```sql
   select '0013' as revision, to_regprocedure('public.exigir_envio_de(jsonb, text)') is not null as listo
   union all
   select '0020', to_regprocedure('public.libro_aves(uuid, uuid)') is not null
   union all
   select '0026', to_regclass('public.v_tendencia_parvada') is not null
   union all
   select 'versiones 1', (select count(*) = 3 from public.plantillas_rutina where vigente and version = 1 and codigo in ('R-01', 'R-02', 'R-08'))
   order by revision;
   ```

3. Guarda el resultado de estas dos consultas, para compararlo después. Solo leen. No las copies al repositorio:

   ```sql
   select centro_id, producto_clave, unidad_base, existencia, ultimo_conteo_fecha from public.v_existencias order by 1, 2, 3;
   ```

   ```sql
   select centro_id, existencia_kg, consumo_diario_kg, ultimo_conteo from public.v_dias_alimento order by 1;
   ```

### 15.2 Migraciones 0027 y 0028

1. Aplica, en este orden y como dice la sección 1: `0027_alimento_catalogo.sql` y `0028_alimento_existencias.sql`. Si la segunda falla, la app sigue funcionando con la primera sola.
2. Repite las dos consultas que guardaste. Deben dar lo mismo, salvo en estos casos, que son correcciones:
   - Un producto que se capturó en unidades distintas ahora sale en un renglón por unidad.
   - Un ingrediente que se lleva en litros (el aceite) y se capturó en kilos ahora sale en litros, con el mismo número.
   - Los nombres que solo cambian en acentos o espacios ahora son un solo renglón, estén o no en el catálogo: sus cantidades se juntan y vale el conteo más reciente.
   - Un producto del catálogo ahora sale con su nombre del catálogo, aunque se haya escrito distinto (`maiz` ahora es `maíz`). Lo que no está en el catálogo sale como se escribió la última vez.
   - Un conteo o un movimiento que se corrigió después ya no cambia de lugar: ni borra lo que entró o salió entre tanto, ni se suma otra vez encima de un conteo posterior.
   - Una vacuna del catálogo que se capturó en piezas ahora sale en frascos, con el mismo número.
   - Los números de existencia se ven con tres decimales (`300` ahora es `300.000`).

   Si algo más cambió, detente y pide ayuda antes de publicar la app.
3. Revisa la conversión y que las rutinas sigan en la versión 1. Solo lee; las dos columnas deben decir `true`:

   ```sql
   select public.kg_por_unidad('bulto_50') = 50 as conversion,
          (select count(*) = 3 from public.plantillas_rutina where vigente and version = 1 and codigo in ('R-01', 'R-02', 'R-08')) as rutinas;
   ```

4. Revisa que las vistas respeten los permisos de cada persona. Solo lee; las seis deben decir `security_invoker=true`:

   ```sql
   select relname, reloptions from pg_class
    where oid in ('public.v_alimento_servido'::regclass, 'public.v_movimientos_inventario'::regclass, 'public.v_tramos_inventario'::regclass,
                  'public.v_existencias'::regclass, 'public.v_conteos_inventario'::regclass, 'public.v_nombres_por_ligar'::regclass)
    order by relname;
   ```

5. Revisa quién puede leer y usar lo nuevo. Solo lee; `app` debe decir `true` y `visitante`, `false`, en todas:

   ```sql
   select v as nombre, has_table_privilege('authenticated', v, 'select') as app, has_table_privilege('anon', v, 'select') as visitante
     from unnest(array['public.insumos_nombres', 'public.v_alimento_servido', 'public.v_movimientos_inventario', 'public.v_tramos_inventario',
                       'public.v_existencias', 'public.v_conteos_inventario', 'public.v_nombres_por_ligar']) v
   union all
   select f, has_function_privilege('authenticated', f, 'execute'), has_function_privilege('anon', f, 'execute')
     from unnest(array['public.veo_rutina(uuid, text)', 'public.clave_insumo(text)', 'public.claves_insumo()', 'public.insumo_de_nombre(text)',
                       'public.kg_por_unidad(text)', 'public.a_unidad_base(numeric, text, text, text)', 'public.base_de_unidad(text, text, text)',
                       'public.calcular_campos_captura(jsonb, jsonb)']) f;
   ```

6. Revisa que la tabla nueva tenga RLS y que nadie pueda borrar. Solo lee; debe decir `true` y `false`:

   ```sql
   select relrowsecurity as rls, has_table_privilege('authenticated', oid, 'delete') as borra from pg_class where oid = 'public.insumos_nombres'::regclass;
   ```

7. Busca productos del catálogo que ya estuvieran repetidos (el mismo nombre con otro acento o espacio). Solo lee; lo normal es que no salga ninguno:

   ```sql
   select string_agg(nombre, ' / ' order by activo desc, creado_en, id) as repetidos from public.insumos
    group by public.clave_insumo(nombre) having count(*) > 1;
   ```

   Si sale alguno, no es un error y la migración no lo cambió: todo lo capturado cuenta con el primero. Cuando esté la app nueva, Compras le cambia el nombre al otro en Productos. Desde `0027` ya no se puede repetir un nombre.
8. Entra a la app con tu cuenta y comprueba que Red y Alertas abren con datos; con la de un responsable, que Inventario abre.

### 15.3 La app nueva y los ajustes, en este orden

1. Publica la versión nueva de la app: se fusiona su pull request en GitHub y Vercel la publica sola.
2. Pide a cada centro que abra la app **con señal** en todos sus celulares. Se reconoce porque en Inventario «Hacer conteo» abre una pantalla con todos los productos. Confírmalo persona por persona: no hay una consulta que diga qué versión tiene cada celular.
3. **Antes de ligar nombres:** en cada centro que mezcla su propio alimento, el MVZ o quien administra la app apaga los días de alimento de ese centro, en Mando → Administración → Umbrales: en el aviso y en la crítica, «Poner un límite propio para un centro» y quitar «Avisar». Al reconocerse los productos, un centro sin alimento hecho tendría una alerta crítica todos los días. **Mientras esté apagada, la app no avisa si a ese centro se le acaba el alimento:** acuerden quién lo vigila.
4. Dirección pone el día de conteo de cada centro en Mando → Administración → Centros, al abrir el centro. Mientras no se cambie, es el lunes.
5. Compras, o quien administra la app, abre Mando → Administración → Productos, completa la unidad habitual y la etapa de cada alimento, y liga los nombres. Un nombre mal ligado se desliga ahí mismo.
6. Cada centro hace un primer conteo completo, después de dar de comer. La diferencia sale desde el segundo.

Mientras no esté `0029`, los bultos de 40 y 50 kg se anotan en kilos.

### 15.4 Migración 0029, días después

1. La consulta de avance debe decir `true` en `0027` y `0028`, y `false` en `0029`. No sigas si falta algún celular del paso 15.3.2.
2. Hazlo **de noche, después del cierre de los centros**. Antes, pide a cada responsable de centro que abra la app **con señal** en todos sus celulares y confirme que «Por enviar» está vacío. La bitácora de una parvada capturada en dos celulares, uno con cada versión de la rutina, no se junta: queda con error en el segundo que la envía, y su mortalidad y su alimento no llegan.
3. Aplica `supabase/migrations/0029_plantillas_alimento.sql`.
4. Pide a los centros que abran la app **con señal** en todos sus celulares antes de la primera bitácora del día siguiente, por la misma razón: el que no lo haga sigue con la versión 1.
5. Revisa que haya una sola versión vigente de cada rutina, y que sea la 2. Solo lee:

   ```sql
   select codigo, version from public.plantillas_rutina where vigente and codigo in ('R-01', 'R-02', 'R-08') order by codigo;
   ```

6. Abre la app con señal con la cuenta de un responsable. En una bitácora debe salir «¿Cómo sacaste la cantidad?».
7. **A los dos días,** busca bitácoras con alimento y sin kilos: son de un celular con la app anterior. Debe decir `0`; si no, busca ese celular y actualiza su app. Esos kilos sí se descuentan de lo esperado en la bodega, pero no cuentan en los días de alimento ni en los indicadores hasta que se corrija la bitácora. Solo lee:

   ```sql
   select count(*) from public.v_capturas_rutina
    where codigo in ('R-01', 'R-02') and datos ? 'alimento_cantidad' and datos ->> 'alimento_kg' is null;
   ```

Lo que alguien capturó sin señal con la versión 1 se acepta aunque llegue después, y se corrige con la 1, salvo que otro celular ya haya enviado la misma bitácora con la 2. En ese caso, lo que falte se agrega corrigiendo la que sí se envió. **Desde 0050 esto ya no pasa:** la base junta las dos en la versión de la primera que llegó.

### 15.5 Para regresar

Regresa solo la parte que falla, con el sí de Murlota.

- **Las rutinas.** Pega completo `supabase/emergencia/regresar_plantillas_alimento.sql`. Quedan vigentes las versiones 1 de R-01, R-02 y R-08. Lo ya capturado no se toca y sigue contando. Se puede correr dos veces.

  Cambia las versiones **de noche y con «Por enviar» vacío** en todos los celulares, igual que en 15.4 (pasos 2 y 4), tanto al regresar como al volver a las nuevas: la misma bitácora con dos versiones queda con error en uno de los dos celulares. Desde 0050 las dos se juntan, y ya no hace falta vaciar «Por enviar».

  Para volver a las versiones nuevas no apliques otra vez `0029`. Pega esto:

  ```sql
  begin;
  update public.plantillas_rutina set vigente = false where codigo in ('R-01', 'R-02', 'R-08') and version = 1;
  update public.plantillas_rutina set vigente = true where codigo in ('R-01', 'R-02', 'R-08') and version = 2;
  commit;
  ```

- **La app.** Primero regresa las rutinas, si ya aplicaste `0029`. Luego pide a los centros que envíen o terminen sus conteos a medias: la app anterior no los muestra. Después, en Vercel, vuelve al despliegue anterior: funciona con la base nueva. Si un producto tiene existencia en dos unidades, sale en dos renglones.
- **Un nombre mal ligado.** Se desliga en Administración → Productos. Las capturas no cambian.
- **La base.** No borres tablas, columnas, vistas ni funciones.

## 16. Informe semanal y tableros: 0030 a 0032

> **Estado de `murlotapp-piloto`:** las tres se aplicaron el 25 de diciembre de 2026, la 0031 al final. Fueron el mismo día porque todavía no había capturas ni personal con la app.

Con esto, la app arma el informe de cada centro con lo que capturó, el responsable lo firma y la base guarda una copia de lo firmado. En Mando, Indicadores y Reportes muestran las mismas cifras para toda la red. Va en este orden:

1. **Migración 0030** (el informe) y luego **0032** (los tableros). Solo agregan: la app publicada sigue funcionando con ellas.
2. **La versión nueva de la app.** Trabaja con la versión de la firma que ya está vigente.
3. **Al final, 0031** (la firma nueva), cuando los responsables ya tengan la app nueva en sus celulares. La app anterior no sabe llenar sola cuántas rutinas faltaron y se lo preguntaría a la persona.

Si el proyecto es nuevo y todavía no hay celulares usando la app, aplica las tres seguidas, en orden numérico (sección 1).

**Para saber en qué punto vas**, pega esto en el SQL Editor. Solo lee; se puede repetir cuando quieras:

```sql
select '0030' as revision, to_regprocedure('public.informe_semanal(uuid, date)') is not null as listo
union all
select '0031', exists (select 1 from public.plantillas_rutina where codigo = 'R-21' and version = 2)
union all
select '0032', to_regprocedure('public.indicadores_red(date, integer)') is not null
order by revision;
```

### 16.1 Antes de empezar

1. La consulta de arriba debe decir `false` en las tres. Si no es así, detente y pide ayuda.
2. Revisa que esté lo que se necesita. Solo lee; las cuatro filas deben decir `true`:

   ```sql
   select '0020' as revision, to_regprocedure('public.libro_aves(uuid, uuid)') is not null as listo
   union all
   select '0026', to_regclass('public.v_tendencia_parvada') is not null
   union all
   select '0028', to_regclass('public.v_conteos_inventario') is not null
   union all
   select 'firma', (select count(*) = 1 from public.plantillas_rutina where codigo = 'R-21' and version = 1 and vigente)
   order by revision;
   ```

3. Elige un día que no sea sábado, que es cuando se firma.

### 16.2 Migraciones 0030 y 0032

1. Aplica `0030_informe_semanal.sql`, como dice la sección 1. Si falla, no sigas: no cambió nada.
2. Revisa quién puede usar cada función. Solo lee; `app` y `visitante` deben decir lo mismo que `debe_app` y `false`:

   ```sql
   select f as nombre, debe_app, has_function_privilege('authenticated', f, 'execute') as app, has_function_privilege('anon', f, 'execute') as visitante
     from (values ('public.informe_semanal(uuid, date)', true), ('public.puedo_ver_informe(uuid)', true), ('public.corte_informe(date)', true),
                  ('public.contenido_informe(uuid, date)', false), ('public.congelar_informe()', false),
                  ('public.hubo_incidencia(text)', false)) v (f, debe_app);
   ```

3. Revisa que nadie lea directo las copias firmadas. Solo lee; debe decir `true`, `false`, `false` y `0`:

   ```sql
   select c.relrowsecurity as rls, has_table_privilege('authenticated', c.oid, 'select') as app, has_table_privilege('anon', c.oid, 'select') as visitante,
          (select count(*) from pg_policies where schemaname = 'public' and tablename = 'reportes_semanales') as politicas
     from pg_class c where c.oid = 'public.reportes_semanales'::regclass;
   ```

4. Revisa que el informe se pueda armar en todos los centros. Solo lee; sale un renglón por centro, con `se_arma` en `true`:

   ```sql
   select ce.codigo, public.contenido_informe(ce.id, public.corte_informe(public.hoy_mx())) is not null as se_arma from public.centros ce order by 1;
   ```

5. Aplica `0032_tableros_red.sql`. Si falla, la app nueva funciona con `0030` sola: Indicadores queda como antes y Reportes muestra el informe por centro.
6. Revisa quién puede usar sus funciones. Solo lee; `app` debe decir `true` solo en `indicadores_red`, y `visitante`, `false` en las cuatro:

   ```sql
   select f as nombre, has_function_privilege('authenticated', f, 'execute') as app, has_function_privilege('anon', f, 'execute') as visitante
     from unnest(array['public.indicadores_red(date, integer)', 'public.cifras_de_la_red(uuid[], date, integer)', 'public.inicio_en_la_app(uuid)',
                       'public.vacunas_de_parvadas_cerradas(uuid[])']) f;
   ```

7. Mide cuánto tarda el periodo más largo. Solo lee; busca `Execution Time` en el último renglón. Si pasa de 3,000 ms, detente y pide ayuda antes de publicar la app:

   ```sql
   explain analyze select * from public.cifras_de_la_red((select array_agg(id) from public.centros), public.corte_informe(public.hoy_mx()), 26);
   ```

8. Entra a la app con tu cuenta y comprueba que Red, Indicadores y Alertas abren. Con la de un responsable, que se puede enviar una captura.

### 16.3 La app nueva

1. Publica la versión nueva de la app: se fusiona su pull request en GitHub y Vercel la publica sola.
2. Con una cuenta de Dirección, en Mando → Reportes: elige la última semana y compara las aves y el huevo de un centro con los de su informe, en «Ver su informe». Deben ser iguales si no cambió nada después de la firma.
3. En Mando → Indicadores, elige la misma semana: las cifras de ese centro deben ser las mismas.
4. Con una cuenta de MVZ: en Reportes debe decir «Tu rol no incluye: acopio, entregas y vehículos».
5. Pide a cada responsable de centro que abra la app **con señal** en todos sus celulares. Se reconoce porque en Más aparece «Informe semanal». Confírmalo persona por persona.

Mientras no esté `0031`, el informe se firma con la versión 1: funciona igual, pero no obliga a escribir por qué faltaron rutinas.

### 16.4 Migración 0031, al final

1. La consulta de avance debe decir `true` en `0030` y `0032`, y `false` en `0031`. No sigas si falta algún celular del paso 16.3.5.
2. Hazlo en un día que no sea sábado y con «Por enviar» vacío en los celulares de los responsables. Si dos celulares firman la misma semana, uno con cada versión, el segundo queda con error.
3. Aplica `supabase/migrations/0031_plantilla_r21_v2.sql`.
4. Revisa que haya una sola versión vigente, y que sea la 2. Solo lee:

   ```sql
   select codigo, version, nombre from public.plantillas_rutina where vigente and codigo = 'R-21';
   ```

5. Pide a los responsables que abran la app **con señal** antes del sábado.
6. **El sábado,** después de la primera firma, revisa que se guardó su copia. Solo lee; `con_copia` debe decir `true`:

   ```sql
   select ce.codigo, r.corte, r.contenido is not null as con_copia, r.llegaron_despues
     from public.reportes_semanales r join public.centros ce on ce.id = r.centro_id order by r.corte desc, ce.codigo limit 10;
   ```

   Si dice `false`, la firma vale y no se perdió nada, pero ese informe muestra las cifras de hoy en lugar de una copia. Pide ayuda.

Lo que alguien firmó sin señal con la versión 1 se acepta aunque llegue después.

### 16.5 Para regresar

Regresa solo la parte que falla, con el sí de Murlota, y en este orden si son varias:

- **La firma.** Pega completo `supabase/emergencia/regresar_plantilla_informe.sql`, con «Por enviar» vacío en los celulares. Queda vigente la versión 1 de R-21. Las firmas, sus comentarios y las copias se quedan. Se puede correr dos veces. En su encabezado dice cómo volver a la versión 2; no apliques otra vez `0031`.
- **La app.** Primero regresa la firma, si ya aplicaste `0031`. Después, en Vercel, vuelve al despliegue anterior: funciona con la base nueva. Lo que se firme con ella también guarda su copia.
- **La base.** No borres tablas, columnas ni funciones: la app anterior no las usa y las copias firmadas no se pueden volver a calcular igual.

## 17. Separaciones anuladas: 0033

> **Estado de `murlotapp-piloto`:** aplicada el 25 de diciembre de 2026. La consulta del paso 1 decía 0.

Sin ella, si alguien anula una separación y después llega una captura que otro celular tenía guardada para la parvada nueva, esas aves cuentan dos veces o la parvada queda oculta. Con esta migración la separación vuelve a valer, la captura cuenta y el responsable lo ve en «Datos distintos», con el aviso de juntarla con la de origen si no se separó. Ese movimiento lleva la **fecha de la separación**, no la de hoy: si la de origen se contó después, con otra fecha las aves contarían dos veces. Funciona con la app publicada y se puede aplicar antes o después de publicar la nueva.

Si vas a aplicar también las de la sección 16, el orden es `0030`, `0032`, `0033`, la app nueva y, al final, `0031`.

1. Busca capturas que ya hayan quedado así. Solo lee; debe decir `0`. Si no, detente y pide ayuda: la migración no corrige lo ya guardado.

   ```sql
   select count(*)
     from public.capturas c
     join public.parvadas p on p.centro_id = c.centro_id and p.id <> c.id
      and p.id in (public.parvada_de_captura(c.parvada_id, c.datos), public.uuid_o_nulo(c.datos ->> 'parvada_destino'))
    where p.archivado_en is not null and p.origen_parvada_id is not null
      and (c.datos -> 'anulado') is distinct from 'true'::jsonb;
   ```

2. Guarda las aves de hoy para compararlas. Solo lee:

   ```sql
   select pv.codigo, r.hembras_actuales, r.machos_actuales, r.aves_alojadas, r.porcentaje_mortalidad_acumulada
     from public.parvadas pv cross join lateral public.resumen_aves(pv.id) r where pv.archivado_en is null order by 1;
   ```

3. Aplica `supabase/migrations/0033_separaciones_en_cualquier_orden.sql`, como dice la sección 1.
4. Repite la consulta del paso 2. Las aves de hoy deben ser las mismas. La mortalidad solo puede bajar, y solo en parvadas a las que regresaron más aves de las que habían salido.
5. Revisa que quedó puesta y que nadie la pueda llamar. Solo lee; debe decir `true`, `false` y `false`:

   ```sql
   select exists (select 1 from pg_trigger where tgname = 'capturas_recuperar_separacion' and tgenabled = 'O') as puesta,
          has_function_privilege('authenticated', 'public.recuperar_separacion()', 'execute') as app,
          has_function_privilege('anon', 'public.recuperar_separacion()', 'execute') as visitante;
   ```

**Para regresar,** con el sí de Murlota: `drop trigger capturas_recuperar_separacion on public.capturas;`. Las separaciones que ya volvieron a valer se quedan así, y otra vez hace falta la consulta semanal de la sección 13.3. El cálculo de la mortalidad se queda como está: no cambia las aves. Para volver a ponerla no apliques otra vez el archivo; pega esto:

```sql
create trigger capturas_recuperar_separacion after insert or update on public.capturas
  for each row execute function public.recuperar_separacion();
```

## 18. Pendientes del centro: 0034

> **Estado de `murlotapp-piloto`:** aplicada el 26 de diciembre de 2026 y comparada con la de las pruebas: igual. No la vuelvas a aplicar en ese proyecto.

Con esto, cada centro lleva una lista de lo que falta, lo que hay que enviar y lo que hay que arreglar, y el Mando ve la de todos. Va en este orden:

1. **Migración 0034.** Solo agrega: la app publicada sigue igual. Desde ese momento cada solicitud de insumos (R-24) entra también a la lista.
2. **La versión nueva de la app.** Si por error sale antes, no se pierde nada: lo que se anote espera en el celular y la lista sale vacía.

### 18.1 Antes de empezar

1. Revisa en qué punto vas. Solo lee; `ya_aplicada` debe decir `false`, y `lista_para_aplicar`, `true`. Si no, detente y pide ayuda.

   ```sql
   select to_regclass('public.v_incidencias') is not null as ya_aplicada,
          to_regprocedure('public.exigir_envio(uuid, text)') is not null as lista_para_aplicar;
   ```

2. Mira cuántas solicitudes de insumos hay. Solo lee. Todas van a entrar **abiertas**, porque nadie registró si llegaron; avisa a los responsables que cierren las que ya recibieron.

   ```sql
   select ce.codigo, count(*) as solicitudes
     from public.capturas c join public.centros ce on ce.id = c.centro_id
    where public.codigo_de_plantilla(c.plantilla_id) = 'R-24' group by 1 order by 1;
   ```

### 18.2 Migración 0034

1. Aplica `supabase/migrations/0034_pendientes.sql`, como dice la sección 1.
2. Revisa las tablas y sus permisos. Solo lee; deben salir dos renglones, con `con_rls`, `lee` y `agrega` en `true`, `edita`, `borra` y `visitante` en `false`, y 2 políticas en cada uno:

   ```sql
   select c.relname, c.relrowsecurity as con_rls,
          has_table_privilege('authenticated', c.oid, 'select') as lee,
          has_table_privilege('authenticated', c.oid, 'insert') as agrega,
          has_table_privilege('authenticated', c.oid, 'update') as edita,
          has_table_privilege('authenticated', c.oid, 'delete') as borra,
          has_table_privilege('anon', c.oid, 'select') as visitante,
          (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas
     from pg_class c
    where c.oid in ('public.incidencias'::regclass, 'public.incidencias_cambios'::regclass) order by 1;
   ```

3. Revisa las políticas. Solo lee; deben ser cuatro: una de `SELECT` y una de `INSERT` por tabla, todas para `authenticated`.

   ```sql
   select tablename, policyname, cmd, roles from pg_policies
    where schemaname = 'public' and tablename in ('incidencias', 'incidencias_cambios') order by 1, 2;
   ```

4. Revisa que cada solicitud de insumos tenga su pendiente. Solo lee; los dos números deben ser iguales:

   ```sql
   select count(*) as solicitudes, count(i.id) as con_pendiente
     from public.capturas c left join public.incidencias i on i.id = c.id
    where public.codigo_de_plantilla(c.plantilla_id) = 'R-24';
   ```

   Si faltan, corre otra vez solo el bloque de `0034` que está entre `-- relleno: inicio` y `-- relleno: fin`. Se puede repetir sin duplicar.

5. Revisa que las fotos se vean por las dos vías. Solo lee; los dos deben decir `true`:

   ```sql
   select pg_get_functiondef('public.puedo_ver_evidencia(text)'::regprocedure) like '%public.capturas%' as capturas,
          pg_get_functiondef('public.puedo_ver_evidencia(text)'::regprocedure) like '%public.incidencias%' as pendientes;
   ```

6. Revisa quién puede usar las funciones nuevas. Solo lee; `app` debe decir `true` solo en `dias_abierta`, y `visitante`, `false` en todas:

   ```sql
   select f as nombre, has_function_privilege('authenticated', f, 'execute') as app, has_function_privilege('anon', f, 'execute') as visitante
     from unnest(array['public.dias_abierta(date, date, date)', 'public.revisar_autor_de_envio()', 'public.validar_incidencia()',
                       'public.validar_cambio_de_incidencia()', 'public.aplicar_cambio_de_incidencia()',
                       'public.pedido_a_incidencia()', 'public.pedido_de_captura(jsonb)']) f;
   ```

7. Con la app publicada y la cuenta de un responsable, comprueba que se puede enviar una captura y que se ven las fotos de una anterior.

### 18.3 La app nueva

1. Publica la versión nueva de la app: se fusiona su pull request en GitHub y Vercel la publica sola.
2. Con una cuenta de campo, en modo avión, agrega un pendiente que diga «PRUEBA», con foto. Quita el modo avión: debe salir de «Por enviar» solo.
3. Con la cuenta del responsable del mismo centro, ábrelo, mira la foto y cancélalo con la nota «Prueba».
4. Con una cuenta de Compras o de Dirección, en Mando → Pendientes, debe verse en «Cerrados».

### 18.4 Para regresar

Con el sí de Murlota:

- **La app: no vuelvas al despliegue anterior** si algún celular ya guardó pendientes. La versión anterior no sabe enviarlos: se quedarían en el celular y gastaría batería intentándolo. Publica una versión nueva que oculte las entradas y conserve la cola de envío. Esto manda sobre lo que dicen las secciones 14 a 16 de volver al despliegue anterior.
- **La base se queda como está.** No borres las tablas: ahí está lo que anotaron los centros.
- **Solo si las solicitudes de insumos dejaran de enviarse,** quita el puente con una migración nueva que diga:

  ```sql
  drop trigger capturas_pedido on public.capturas;
  ```

  Las solicitudes se siguen guardando, sin entrar a la lista. Para volver a ponerlo, pega esto y después corre el bloque del relleno (paso 18.2.4):

  ```sql
  create trigger capturas_pedido after insert or update of datos on public.capturas
    for each row execute function public.pedido_a_incidencia();
  ```

## 19. Avisos dentro de la app: 0035

> **Estado de `murlotapp-piloto`:** aplicada el 26 de diciembre de 2026 y comparada con la de las pruebas: igual. No la vuelvas a aplicar en ese proyecto.

Con esto, el personal ve una campana con lo nuevo: alertas, pendientes, informes, datos distintos y nombres de productos por ligar. Solo agrega una tabla y tres funciones: la app publicada sigue igual. Va **después de 0034** (sección 18). Da lo mismo aplicarla antes o después de publicar la app nueva: mientras falte, la campana no aparece.

1. Revisa en qué punto vas. Solo lee; `ya_aplicada` debe decir `false`, y `lista_para_aplicar`, `true`. Si no, detente y pide ayuda.

   ```sql
   select to_regprocedure('public.mis_avisos(uuid)') is not null as ya_aplicada,
          to_regclass('public.incidencias_cambios') is not null
            and to_regprocedure('public.corte_informe(date)') is not null as lista_para_aplicar;
   ```

2. Aplica `supabase/migrations/0035_avisos.sql`, como dice la sección 1.
3. Revisa la tabla y sus permisos. Solo lee; `con_rls` y `lee` deben decir `true`, los demás `false`, y `politicas`, 1:

   ```sql
   select c.relrowsecurity as con_rls,
          has_table_privilege('authenticated', c.oid, 'select') as lee,
          has_table_privilege('authenticated', c.oid, 'insert') as agrega,
          has_table_privilege('authenticated', c.oid, 'update') as edita,
          has_table_privilege('authenticated', c.oid, 'delete') as borra,
          has_table_privilege('anon', c.oid, 'select') as visitante,
          (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas
     from pg_class c where c.oid = 'public.avisos_vistos'::regclass;
   ```

4. Revisa las funciones. Solo lee; `app` debe decir `true` en las tres y `visitante`, `false`. `con_permisos_de_la_base` debe decir `true` solo en `marcar_avisos_vistos`: si `mis_avisos` dijera `true`, enseñaría de más; detente y pide ayuda.

   ```sql
   select p.proname as nombre, p.prosecdef as con_permisos_de_la_base,
          has_function_privilege('authenticated', p.oid, 'execute') as app,
          has_function_privilege('anon', p.oid, 'execute') as visitante
     from pg_proc p
    where p.oid in ('public.mis_avisos(uuid)'::regprocedure, 'public.marcar_avisos_vistos(timestamptz, uuid)'::regprocedure,
                    'public.fecha_corta(date)'::regprocedure) order by 1;
   ```

5. Con la app nueva publicada, entra con una cuenta de Dirección: la campana debe aparecer en el menú, y la página Avisos no debe decir «Puede faltar algún aviso». Haz lo mismo con el responsable de un centro.

**Para regresar,** con el sí de Murlota: quita la función y la campana desaparece sola, sin publicar otra app. No borres la tabla.

```sql
drop function public.mis_avisos(uuid);
```

Para volver a ponerla, corre solo la parte de `0035` que crea `mis_avisos`, y sus permisos del final.

## 20. Portal de clientes: 0036 y 0037

> **Estado de `murlotapp-piloto`:** 0036, 0037 y la función `admin-usuarios` están aplicadas desde el 26 de diciembre de 2026. No vuelvas a aplicar las migraciones en ese proyecto. La app se publica con el portal cerrado y sin aviso de privacidad publicado: los pasos de 20.4 siguen pendientes.

Con esto, el Mando tiene la sección **Clientes** y un cliente puede entrar a su propio espacio. **Todo se publica con el portal cerrado:** no entra ningún cliente hasta que Dirección publique el aviso de privacidad y lo abra. Va después de 0034 y 0035 (secciones 18 y 19), en este orden: las dos migraciones, la función `admin-usuarios` y la app.

### 20.1 Antes de empezar

1. Busca cuentas de cliente con centro o ligadas a Grupo Murlota. Solo lee; debe decir `0`. Si no, detente y pide ayuda: con una que tenga centro, aunque ya haya terminado, 0036 no se aplica.

   ```sql
   select count(*)
     from public.membresias m left join public.organizaciones o on o.id = m.organizacion_id
    where m.rol in ('cliente_admin', 'cliente_usuario') and (m.centro_id is not null or o.tipo = 'murlota');
   ```

2. Revisa en qué punto vas. Solo lee; `ya_aplicada` debe decir `false`, y `lista_para_aplicar`, `true`. Si no, detente y pide ayuda.

   ```sql
   select to_regclass('public.portal_config') is not null as ya_aplicada,
          to_regprocedure('public.mis_avisos(uuid)') is not null as lista_para_aplicar;
   ```

### 20.2 Las dos migraciones

1. Aplica `supabase/migrations/0036_portal_cimientos.sql` y después `supabase/migrations/0037_portal_granjas.sql`, como dice la sección 1.
2. Revisa las tablas y sus permisos. Solo lee; deben salir seis renglones, con `con_rls` y `lee` en `true`, y `borra` y `visitante` en `false`. `agrega` y `edita` deben decir `true` solo en `granjas_cliente` y `seguimientos_granja`, que llevan 3 políticas; las demás llevan 1:

   ```sql
   select c.relname, c.relrowsecurity as con_rls,
          has_table_privilege('authenticated', c.oid, 'select') as lee,
          has_table_privilege('authenticated', c.oid, 'insert') as agrega,
          has_table_privilege('authenticated', c.oid, 'update') as edita,
          has_table_privilege('authenticated', c.oid, 'delete') as borra,
          has_table_privilege('anon', c.oid, 'select') as visitante,
          (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas
     from pg_class c
    where c.oid in ('public.portal_config'::regclass, 'public.clientes_portal'::regclass, 'public.avisos_privacidad'::regclass,
                    'public.aceptaciones_aviso'::regclass, 'public.granjas_cliente'::regclass, 'public.seguimientos_granja'::regclass)
    order by 1;
   ```

3. Revisa quién puede usar las funciones. Solo lee; deben salir 14 renglones. `visitante` debe decir `false` en todas, y `app`, `false` solo en `exigir_cliente`, `granja_no_cambia_de_organizacion`, `membresia_cliente` y `revisar_membresia_de_cliente`:

   ```sql
   select p.proname as nombre, has_function_privilege('authenticated', p.oid, 'execute') as app,
          has_function_privilege('anon', p.oid, 'execute') as visitante
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('membresia_cliente', 'es_cliente_de', 'exigir_cliente', 'portal_inicio', 'portal_aceptar_aviso',
                        'soy_cuenta_de_cliente', 'publicar_aviso_privacidad', 'cambiar_portal', 'abrir_cliente', 'aprobar_vacunas_portal',
                        'puedo_crear_cliente', 'revisar_membresia_de_cliente', 'granja_no_cambia_de_organizacion', 'portal_mi_granja')
    order by 1;
   ```

4. Revisa que el portal quedó cerrado. Solo lee; `abierto` y `vacunas_aprobadas` deben decir `false`, y los otros dos, `0`:

   ```sql
   select abierto, vacunas_aprobadas, (select count(*) from public.avisos_privacidad) as avisos,
          (select count(*) from public.clientes_portal where abierto) as clientes_abiertos
     from public.portal_config;
   ```

5. Con la app publicada y la cuenta de un responsable, comprueba que se ven las fotos de una captura anterior; con la de quien captura caja chica, que ve sus movimientos.

### 20.3 La función y la app

1. Vuelve a desplegar `admin-usuarios`, como dice la [sección 9](#9-función-admin-usuarios-alta-de-cuentas-desde-el-mando). La versión nueva también atiende a la app anterior.
2. En Mando → Administración → Usuarios, comprueba que la lista abre igual que antes.
3. Publica la versión nueva de la app.
4. Con una cuenta de Dirección, abre Mando → Clientes: debe decir «Falta publicar el aviso de privacidad», y en «Apertura del portal», «Cerrado».

### 20.4 Para abrir el portal

Solo con el sí de Murlota, y cuando ya estén el aviso de privacidad aprobado, los planes de pago de Supabase y Vercel (docs/07) y alguien a cargo de contestar a los clientes.

1. Dirección: Mando → Clientes → Apertura del portal. Pega el texto aprobado, revísalo y publícalo. Un aviso publicado no se corrige: se publica otra versión y todos la aceptan de nuevo.
2. Comercial o quien administra la app da de alta **un** cliente de prueba con su granja. Quien administra la app le crea su cuenta en la misma ficha.
3. Dirección abre el portal y a ese cliente. Entra con esa cuenta: pide cambiar la contraseña, aceptar el aviso y muestra su inicio.
4. Si todo está bien, abre a los demás, de uno en uno.

### 20.5 Para cerrar o regresar

- **Cerrar** es inmediato: Mando → Clientes → Apertura del portal → «Cerrar el portal». Si la app no abre, pega esto:

  ```sql
  update public.portal_config set abierto = false, cambiado_en = now() where id;
  ```

  Lo que un cliente ya tenía guardado en su celular (el nombre de su organización y el aviso) se borra cuando abra la app con señal o salga de su cuenta.
- **La app:** cierra primero el portal. Después puedes volver al despliegue anterior: funciona con la base nueva. Con ella, un cliente ve que su cuenta aún no está lista.
- **La base se queda como está.** No borres las tablas: ahí están los clientes y quién aceptó cada aviso.

## 21. Portal, biblioteca, incidencias, solicitudes y Mi centro: 0038 a 0041

> **Estado de `murlotapp-piloto`:** 0038 a 0041 están aplicadas desde el 26 de diciembre de 2026 y pasaron las revisiones de la base de 21.2 a 21.5. Falta 21.6 (los archivos), que pide subir archivos de prueba. El portal sigue cerrado.

Con esto, el portal tiene Biblioteca, Incidencias y Solicitudes, y un socio ve las semanas firmadas de su centro. En el Mando, Clientes gana sus pestañas, y en Centros, el responsable y logística ven lo de las granjas que atienden. **El portal sigue como esté:** aplicar esto no lo abre.

Va después de 0036 y 0037 (sección 20), en este orden: 0038, 0039, 0040, 0041 y, al final, la app. No hay que volver a desplegar ninguna función. La app publicada funciona igual con la base nueva; si la app nueva sale antes que la base, las pantallas nuevas dicen que no pudieron traer los datos.

### 21.1 Antes de empezar

Revisa en qué punto vas. Solo lee; debe decir `ya_aplicada` en `false`, `lista_para_aplicar` en `true`, `portal_abierto` en `false` y `buckets` en `0`. Si no, detente y pide ayuda. Un bucket que ya exista con ese nombre no lo cambia la migración: podría quedar público o sin límites.

```sql
select to_regclass('public.documentos_biblioteca') is not null as ya_aplicada,
       to_regprocedure('public.portal_mi_granja(uuid)') is not null
         and to_regprocedure('public.cifras_de_la_red(uuid[], date, integer)') is not null as lista_para_aplicar,
       (select abierto from public.portal_config) as portal_abierto,
       (select count(*) from storage.buckets where id in ('biblioteca', 'portal')) as buckets;
```

### 21.2 Biblioteca: 0038

1. Aplica `supabase/migrations/0038_portal_biblioteca.sql`, como dice la sección 1.
2. Revisa la tabla. Solo lee; `con_rls`, `lee`, `agrega` y `edita` deben decir `true`; `borra` y `visitante`, `false`; y `politicas`, 3:

   ```sql
   select c.relrowsecurity as con_rls,
          has_table_privilege('authenticated', c.oid, 'select') as lee,
          has_table_privilege('authenticated', c.oid, 'insert') as agrega,
          has_table_privilege('authenticated', c.oid, 'update') as edita,
          has_table_privilege('authenticated', c.oid, 'delete') as borra,
          has_table_privilege('anon', c.oid, 'select') as visitante,
          (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas
     from pg_class c where c.oid = 'public.documentos_biblioteca'::regclass;
   ```

3. Revisa las funciones. Solo lee; deben salir 6 renglones, con `visitante` en `false`. `app` dice `false` solo en `biblioteca_de` y `fechar_documento_biblioteca`. `con_permisos_de_la_base` dice `false` solo en `fechar_documento_biblioteca` y `puedo_ver_documento`; si `puedo_ver_documento` dijera `true`, enseñaría de más: detente y pide ayuda.

   ```sql
   select p.proname as nombre, p.prosecdef as con_permisos_de_la_base,
          has_function_privilege('authenticated', p.oid, 'execute') as app,
          has_function_privilege('anon', p.oid, 'execute') as visitante
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('fechar_documento_biblioteca', 'puedo_editar_biblioteca', 'biblioteca_de', 'portal_biblioteca',
                        'portal_puede_leer_documento', 'puedo_ver_documento')
    order by 1;
   ```

4. Revisa el bucket. Solo lee; debe decir `false`, `10485760` (10 MB) y `application/pdf`:

   ```sql
   select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'biblioteca';
   ```

### 21.3 Incidencias: 0039

1. Aplica `supabase/migrations/0039_portal_incidencias.sql`.
2. Revisa las tablas. Solo lee; deben salir cuatro renglones, con `con_rls` y `lee` en `true`, y `borra` y `visitante` en `false`. `agrega` dice `true` solo en `notas_incidencia` y `objetivos_respuesta`; `edita`, solo en `objetivos_respuesta`. `politicas`: 1 en `incidencias_cliente` y `mensajes_incidencia`, 2 en `notas_incidencia` y 3 en `objetivos_respuesta`.

   ```sql
   select c.relname, c.relrowsecurity as con_rls,
          has_table_privilege('authenticated', c.oid, 'select') as lee,
          has_table_privilege('authenticated', c.oid, 'insert') as agrega,
          has_table_privilege('authenticated', c.oid, 'update') as edita,
          has_table_privilege('authenticated', c.oid, 'delete') as borra,
          has_table_privilege('anon', c.oid, 'select') as visitante,
          (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas
     from pg_class c
    where c.oid in ('public.incidencias_cliente'::regclass, 'public.mensajes_incidencia'::regclass,
                    'public.notas_incidencia'::regclass, 'public.objetivos_respuesta'::regclass)
    order by 1;
   ```

3. Revisa las funciones. Solo lee; deben salir 15 renglones, con `visitante` en `false`. `app` dice `false` solo en `atiende_incidencia` y `guardar_mensaje_incidencia`:

   ```sql
   select p.proname as nombre, has_function_privilege('authenticated', p.oid, 'execute') as app,
          has_function_privilege('anon', p.oid, 'execute') as visitante
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('atiende_incidencia', 'puedo_atender_incidencia', 'puedo_ver_incidencia', 'carpeta_de_foto_portal',
                        'portal_puede_subir_foto', 'portal_puede_ver_foto', 'puedo_subir_foto_de_incidencia', 'guardar_mensaje_incidencia',
                        'portal_abrir_incidencia', 'portal_incidencias', 'portal_incidencia', 'portal_responder_incidencia',
                        'portal_cerrar_incidencia', 'atender_incidencia', 'responder_incidencia')
    order by 1;
   ```

4. Revisa el bucket. Solo lee; debe decir `false`, `5242880` (5 MB) e `image/jpeg`:

   ```sql
   select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'portal';
   ```

5. Revisa quién sube y quién baja archivos. Solo lee; deben salir seis renglones, todos para `authenticated`: `biblioteca_subir`, `evidencias_subir` y `portal_subir` con `INSERT`, y `biblioteca_ver`, `evidencias_ver` y `portal_ver` con `SELECT`. Si hay otra política, `UPDATE` o `DELETE`, detente y pide ayuda.

   ```sql
   select policyname, cmd, roles from pg_policies
    where schemaname = 'storage' and tablename = 'objects' order by 1;
   ```

### 21.4 Solicitudes y cotizaciones: 0040

1. Aplica `supabase/migrations/0040_portal_solicitudes.sql`. Va después de 0039: también pone en la campana del equipo los casos sin contestar y las solicitudes por atender.
2. Revisa las tablas. Solo lee; deben salir cuatro renglones, con `con_rls` y `lee` en `true`, y `borra` y `visitante` en `false`. `agrega` y `edita` dicen `true` solo en `productos_catalogo`, que lleva 3 políticas; las demás llevan 1. `servidor` dice `false` solo en `cotizaciones`: la llave de servicio tampoco lee montos.

   ```sql
   select n.nspname as esquema, c.relname, c.relrowsecurity as con_rls,
          has_table_privilege('authenticated', c.oid, 'select') as lee,
          has_table_privilege('authenticated', c.oid, 'insert') as agrega,
          has_table_privilege('authenticated', c.oid, 'update') as edita,
          has_table_privilege('authenticated', c.oid, 'delete') as borra,
          has_table_privilege('anon', c.oid, 'select') as visitante,
          has_table_privilege('service_role', c.oid, 'select') as servidor,
          (select count(*) from pg_policies p where p.schemaname = n.nspname and p.tablename = c.relname) as politicas
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.oid in ('public.productos_catalogo'::regclass, 'public.solicitudes'::regclass,
                    'public.lineas_solicitud'::regclass, 'finanzas.cotizaciones'::regclass)
    order by 1, 2;
   ```

3. Revisa las funciones. Solo lee; deben salir 11 renglones, con `visitante` en `false`. `app` dice `false` solo en `conceptos_validos`:

   ```sql
   select p.proname as nombre, has_function_privilege('authenticated', p.oid, 'execute') as app,
          has_function_privilege('anon', p.oid, 'execute') as visitante
     from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'finanzas'::regnamespace)
      and p.proname in ('conceptos_validos', 'portal_catalogo', 'portal_crear_solicitud', 'portal_solicitudes', 'portal_solicitud',
                        'portal_cancelar_solicitud', 'portal_cotizacion', 'portal_aceptar_cotizacion', 'enviar_cotizacion',
                        'retirar_cotizacion', 'avanzar_solicitud')
    order by 1;
   ```

4. Revisa los avisos. Solo lee; `app`, `casos` y `solicitudes` deben decir `true`; `visitante` y `con_permisos_de_la_base`, `false`. Si `con_permisos_de_la_base` dijera `true`, enseñaría de más: detente y pide ayuda.

   ```sql
   select p.prosecdef as con_permisos_de_la_base,
          has_function_privilege('authenticated', p.oid, 'execute') as app,
          has_function_privilege('anon', p.oid, 'execute') as visitante,
          p.prosrc like '%casos_clientes%' as casos, p.prosrc like '%solicitudes_clientes%' as solicitudes
     from pg_proc p where p.oid = 'public.mis_avisos(uuid)'::regprocedure;
   ```

5. Con una cuenta de Dirección, abre Avisos en la app publicada: debe abrir como siempre y no decir «Puede faltar algún aviso».

### 21.5 Mi centro: 0041

1. Aplica `supabase/migrations/0041_portal_mi_centro.sql`. Desde ese momento, solo Dirección de toda la red cambia el socio de un centro.
2. Revisa la función y el disparador. Solo lee; `app` y `disparador` deben decir `true`; `visitante` e `interna`, `false`:

   ```sql
   select has_function_privilege('authenticated', 'public.portal_mi_centro(uuid, integer)', 'execute') as app,
          has_function_privilege('anon', 'public.portal_mi_centro(uuid, integer)', 'execute') as visitante,
          exists (select 1 from pg_trigger
                   where tgname = 'centros_socio' and tgrelid = 'public.centros'::regclass and tgenabled = 'O') as disparador,
          has_function_privilege('authenticated', 'public.revisar_socio_del_centro()', 'execute') as interna;
   ```

3. Mira qué socio tiene hoy cada centro. Solo lee; Dirección debe reconocerlos antes de encenderle datos a un socio. Un centro sin socio sale con `socio` vacío.

   ```sql
   select ce.codigo, o.nombre as socio, o.tipo
     from public.centros ce left join public.organizaciones o on o.id = ce.socio_id order by 1;
   ```

4. Corre otra vez las tres revisiones de la [sección 7](#7-verificar-que-rls-está-activo-en-todas-las-tablas).

### 21.6 Los archivos: lo que solo se prueba en Supabase

El tamaño y el tipo los aplica Storage, no la base: las pruebas automáticas no los cubren. Usa archivos de prueba sin datos reales.

1. **Tamaño y tipo.** En **Storage**, trata de subir a mano estos cuatro archivos. **Los cuatro deben rechazarse.** Si alguno entra, bórralo ahí mismo, no publiques la app y pide ayuda.

   | Bucket | Archivo | Por qué se rechaza |
   |---|---|---|
   | `biblioteca` | Un PDF de más de 10 MB | Tamaño |
   | `biblioteca` | Una imagen JPEG pequeña | Tipo |
   | `portal` | Un JPEG de más de 5 MB | Tamaño |
   | `portal` | Una imagen PNG pequeña | Tipo |

   Storage mira el tipo que dice el archivo, no su contenido: un archivo con otro contenido y nombre terminado en `.pdf` sí entra.

2. **Publica la app** (21.7) y, con una cuenta de Dirección, sube en Mando → Clientes → Biblioteca un PDF que se llame «PRUEBA», para productores. Déjalo en borrador.
3. **Sin sesión no se baja nada.** En una ventana privada, abre esta dirección, con el id del proyecto y la ruta del archivo (`select archivo from public.documentos_biblioteca where titulo = 'PRUEBA';`). Debe dar error, nunca el PDF:

   ```
   https://ID_DEL_PROYECTO.supabase.co/storage/v1/object/public/biblioteca/RUTA_DEL_ARCHIVO
   ```

4. **Quién lo ve en borrador.** Simula la sesión de cada persona, como en la [sección 7](#probar-lo-que-ve-un-rol-desde-el-sql-editor), con esta consulta. A Dirección le debe decir `1`; a una persona de campo, `0`:

   ```sql
   begin;
   select set_config('request.jwt.claims', '{"sub":"ID_DE_LA_PERSONA","role":"authenticated"}', true);
   set local role authenticated;
   select count(*) from storage.objects
    where bucket_id = 'biblioteca'
      and name = 'RUTA_DEL_ARCHIVO';
   rollback;
   ```

5. **Publicado.** Publica «PRUEBA» y repite el paso 4: a la persona de campo ahora le dice `1`. Con el portal cerrado, a una cuenta de cliente, si ya hay alguna, le dice `0`.
6. **Retirado.** Retira «PRUEBA» y repite: la persona de campo vuelve a `0`. Déjalo retirado; desde la app no se borra.

Lo que baja un cliente se prueba al abrir el portal (21.8).

### 21.7 La app nueva

1. Publica la versión nueva de la app.
2. Con una cuenta de Dirección, abre Mando → Clientes. Deben abrir sin error Biblioteca, Incidencias, Solicitudes y Catálogo, vacías, y «Apertura del portal» debe seguir en «Cerrado».
3. Con una cuenta de Compras, en Solicitudes no debe verse ningún monto, y no debe salir Incidencias.
4. Con el responsable de un centro, abre Más → Clientes: debe abrir sin error y vacía.
5. Con el MVZ de toda la red, en «Apertura del portal» debe salir solo «Próximas vacunas», en «No se ven». No lo cambies: el MVZ decide cuándo mostrarlas.
6. Con quien administra la app, sin Dirección, abre Administración → Centros: el socio se lee, pero no se cambia. Guarda otro dato del mismo centro, por ejemplo su día de conteo, y comprueba que se guardó.

### 21.8 Antes de abrir el portal

Además de lo que pide la sección 20.4:

1. Que haya documentos publicados, y productos encendidos en el catálogo con sus tipos de cliente. Sin eso, el cliente ve las dos partes vacías.
2. Que haya quien conteste los casos (Comercial, MVZ, Administración y logística) y quien cotice (Administración).
3. Que Dirección haya elegido el socio de cada centro y qué ve cada uno. Los datos empiezan apagados. Antes de encenderlos, que confirme si el socio debe ver las cifras al momento o las del día de la firma: hoy, una captura que llega después de la firma cambia lo que ve.
4. Con **un** cliente de prueba abierto, y desde un iPhone y un Android con la app instalada:
   - Lee un PDF, guárdalo, ábrelo en modo avión y sal de la cuenta: al salir se borra lo guardado.
   - Reporta un caso con una foto. Debe llegar al Mando con su foto. En Storage, bájala y comprueba que no trae ubicación.
   - Con la cuenta de prueba de **otra** organización, también abierta, repite la consulta del paso 21.6.4 con `bucket_id = 'portal'` y la ruta de esa foto: debe decir `0`. Con la del cliente que la subió, `1`.
   - Pide un producto, cotiza con un importe de prueba evidente y acéptalo con la cuenta de administrador del cliente. Con la de usuario, la cotización no se ve.
5. Al terminar, cancela o cierra lo de prueba. Una solicitud confirmada la cancela Comercial o Compras; un caso resuelto lo cierra el cliente.

### 21.9 Para cerrar o regresar

- **Lo primero, siempre, es cerrar el portal** (sección 20.5). Es inmediato, también para los archivos.
- **Solo una parte.** No hace falta cerrar todo: en Biblioteca se retiran documentos, en Catálogo se apagan productos y en «Apertura del portal» se apaga lo que ve un socio.
- **Si las fotos llenaran el espacio,** detén las subidas de los casos. Se sigue pudiendo reportar y contestar sin fotos:

  ```sql
  drop policy portal_subir on storage.objects;
  ```

  Para regresarla, corre otra vez solo el bloque `create policy portal_subir` de `0039`.
- **Si la campana fallara** después de 0040, regresa la función de 0035: copia de `0035_avisos.sql` el bloque de `mis_avisos` completo, cambia `create function` por `create or replace function` y córrelo. Los avisos de clientes dejan de salir; lo demás sigue igual.
- **La app:** con el portal ya cerrado, puedes volver al despliegue anterior; funciona con la base nueva. Los documentos que un cliente guardó siguen en su celular hasta que vuelva la versión nueva, porque la anterior no sabe borrarlos.
- **La base se queda como está.** No borres tablas, buckets ni archivos: ahí están los casos, las solicitudes y las cotizaciones aceptadas.

---

## 22. Portal, pedidos de empresas y programas: 0042 y 0043

> **Estado de `murlotapp-piloto`:** 0042 y 0043 están aplicadas desde el 26 de diciembre de 2026 y pasaron las revisiones de la base de 22.2 y 22.3. Falta 22.4 (los archivos), que pide subir archivos de prueba. El portal sigue cerrado.

Con esto, una empresa ve **Mis pedidos** y un gobierno o una fundación, **Mi programa**. En el Mando, Clientes gana las pestañas Pedidos y Programas, y en Centros → Más → Clientes, logística registra las entregas de su centro. **El portal sigue como esté:** aplicar esto no lo abre.

Va después de 0041 (sección 21), en este orden: 0042, 0043 y, al final, la app. No hay que volver a desplegar ninguna función. La app publicada funciona igual con la base nueva; si la app nueva sale antes que la base, las pantallas nuevas dicen que no pudieron traer los datos.

### 22.1 Antes de empezar

Revisa en qué punto vas. Solo lee; debe decir `ya_aplicada` en `false`, `lista_para_aplicar` y `version_suficiente` en `true`, `portal_abierto` en `false` y `buckets` en `0`. Si no, detente y pide ayuda.

```sql
select to_regclass('public.pedidos_huevo') is not null or to_regclass('public.programas') is not null as ya_aplicada,
       to_regprocedure('public.portal_mi_centro(uuid, integer)') is not null
         and to_regprocedure('public.carpeta_de_foto_portal(text)') is not null
         and to_regprocedure('public.fechar_documento_biblioteca()') is not null as lista_para_aplicar,
       current_setting('server_version_num')::integer >= 140000 as version_suficiente,
       (select abierto from public.portal_config) as portal_abierto,
       (select count(*) from storage.buckets where id = 'programas') as buckets;
```

### 22.2 Pedidos de empresas: 0042

1. Aplica `supabase/migrations/0042_portal_pedidos.sql`, como dice la sección 1. El editor puede avisar «This query includes destructive operations». Es esperado: los renglones que se quitan son de un pedido o una entrega que alguien corrige, y al aplicarla no se borra nada.
2. Revisa las tablas. Solo lee; deben salir cuatro renglones, con `con_rls` y `lee` en `true`, `agrega`, `edita`, `borra` y `visitante` en `false`, y `politicas` en 1. Se escribe solo con funciones.

   ```sql
   select c.relname, c.relrowsecurity as con_rls,
          has_table_privilege('authenticated', c.oid, 'select') as lee,
          has_table_privilege('authenticated', c.oid, 'insert') as agrega,
          has_table_privilege('authenticated', c.oid, 'update') as edita,
          has_table_privilege('authenticated', c.oid, 'delete') as borra,
          has_table_privilege('anon', c.oid, 'select') as visitante,
          (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas
     from pg_class c
    where c.oid in ('public.pedidos_huevo'::regclass, 'public.lineas_pedido'::regclass,
                    'public.entregas_pedido'::regclass, 'public.origenes_entrega'::regclass)
    order by 1;
   ```

3. Revisa las funciones. Solo lee; deben salir 14 renglones, con `visitante` en `false`. `app` dice `false` solo en `agenda_de_pedido`, `fechas_de_pedido`, `lineas_de_pedido` y `lineas_entrega_validas`:

   ```sql
   select p.proname as nombre, has_function_privilege('authenticated', p.oid, 'execute') as app,
          has_function_privilege('anon', p.oid, 'execute') as visitante
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('lineas_entrega_validas', 'puedo_ver_pedido', 'puedo_registrar_entrega', 'puedo_subir_foto_de_entrega',
                        'puedo_ver_foto_de_entrega', 'portal_puede_ver_foto_entrega', 'fechas_de_pedido', 'agenda_de_pedido',
                        'lineas_de_pedido', 'guardar_pedido', 'entregas_del_equipo', 'registrar_entrega', 'recepciones_para_origen',
                        'portal_mis_pedidos')
    order by 1;
   ```

### 22.3 Programas: 0043

1. Aplica `supabase/migrations/0043_portal_programas.sql`.
2. Revisa las tablas. Solo lee; deben salir cuatro renglones, con `con_rls`, `lee`, `agrega` y `edita` en `true`, `borra` y `visitante` en `false`, y `politicas` en 3:

   ```sql
   select c.relname, c.relrowsecurity as con_rls,
          has_table_privilege('authenticated', c.oid, 'select') as lee,
          has_table_privilege('authenticated', c.oid, 'insert') as agrega,
          has_table_privilege('authenticated', c.oid, 'update') as edita,
          has_table_privilege('authenticated', c.oid, 'delete') as borra,
          has_table_privilege('anon', c.oid, 'select') as visitante,
          (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas
     from pg_class c
    where c.oid in ('public.programas'::regclass, 'public.beneficiarios'::regclass,
                    'public.capacitaciones_programa'::regclass, 'public.documentos_programa'::regclass)
    order by 1;
   ```

3. Revisa las funciones. Solo lee; deben salir 7 renglones, con `visitante` en `false`. `app` dice `false` solo en `cifras_de_programa`, `medicion_de_granjas` y `programa_no_cambia_de_organizacion`. Si algo no coincide, detente y pide ayuda.

   ```sql
   select p.proname as nombre, has_function_privilege('authenticated', p.oid, 'execute') as app,
          has_function_privilege('anon', p.oid, 'execute') as visitante
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('programa_no_cambia_de_organizacion', 'medicion_de_granjas', 'cifras_de_programa', 'avance_programas',
                        'seguimiento_de_la_red', 'portal_mi_programa', 'portal_puede_leer_documento_programa')
    order by 1;
   ```

4. Revisa el bucket. Solo lee; debe decir `false`, `10485760` (10 MB) y `application/pdf`:

   ```sql
   select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'programas';
   ```

5. Revisa quién sube y quién baja archivos. Solo lee; deben salir diez renglones, todos para `authenticated`. Con `INSERT`: `biblioteca_subir`, `evidencias_subir`, `portal_entregas_subir`, `portal_subir` y `programas_subir`. Con `SELECT`: `biblioteca_ver`, `evidencias_ver`, `portal_entregas_ver`, `portal_ver` y `programas_ver`. Si hay otra política, `UPDATE` o `DELETE`, detente y pide ayuda.

   ```sql
   select policyname, cmd, roles from pg_policies
    where schemaname = 'storage' and tablename = 'objects' order by 1;
   ```

6. Corre otra vez las tres revisiones de la [sección 7](#7-verificar-que-rls-está-activo-en-todas-las-tablas).

### 22.4 El archivo: lo que solo se prueba en Supabase

En **Storage**, trata de subir a mano al bucket `programas` un PDF de más de 10 MB y una imagen JPEG pequeña, sin datos reales. **Los dos deben rechazarse.** Si alguno entra, bórralo ahí mismo, no publiques la app y pide ayuda.

### 22.5 La app nueva

1. Publica la versión nueva de la app.
2. Con una cuenta de Dirección, abre Mando → Clientes: Pedidos y Programas deben abrir sin error y vacías. En Programas, «Seguimiento de la red» cuenta las granjas de clientes que ya haya.
3. Con el MVZ de toda la red, en Clientes no debe salir Pedidos y sí Programas.
4. Con el responsable o la logística de un centro, abre Más → Clientes → Entregas: debe abrir sin error y vacía.
5. Sin un aviso de privacidad publicado no se pueden crear pedidos ni programas, y las pantallas lo dicen. Es lo esperado.

### 22.6 Antes de abrirlo a una empresa, un gobierno o una fundación

Además de lo que piden las secciones 20.4 y 21.8:

1. **Empresa:** que haya productos de huevo en Catálogo, su pedido en Clientes → Pedidos con el centro que lo entrega, y quien registre las entregas. Con **una** empresa de prueba, registra una entrega con una foto y un origen: la empresa debe ver la comunidad, el municipio y el estado, nunca el nombre de la productora. Baja la foto en Storage y comprueba que no trae ubicación.
2. **Gobierno o fundación:** que el convenio diga qué datos se pueden guardar. La app solo pide la clave del padrón, el municipio y la granja: no pongas nombres, teléfonos ni CURP. Los documentos se publican uno por uno; revisa antes que no lleven datos personales.
3. Con la cuenta de prueba de **otra** organización abierta, repite la consulta del paso 21.6.4 con `bucket_id = 'portal'` y la ruta de la foto, y con `bucket_id = 'programas'` y la ruta de un documento publicado: las dos deben decir `0`.

### 22.7 Para cerrar o regresar

- **Lo primero, siempre, es cerrar el portal** (sección 20.5), o solo a esa organización.
- **Un documento** se retira en su programa, y deja de bajarse en ese momento.
- **Un pedido** se pone en pausa o se termina: sus entregas de mañana en adelante dejan de salir.
- **La app:** puedes volver al despliegue anterior; funciona con la base nueva y no enseña estas pantallas.
- **La base se queda como está.** No borres tablas, buckets ni archivos.

---

## 23. Avisos de los clientes: 0045

> **Estado de `murlotapp-piloto`:** 0045 está aplicada desde el 26 de diciembre de 2026 y pasó las revisiones de la base. No la vuelvas a aplicar en ese proyecto. El portal sigue cerrado.

Con esto, cada cliente ve en el portal una campana con lo que pasó en los últimos 30 días: respuestas a sus casos, su cotización, sus entregas, documentos y visitas. En la campana del equipo, Comercial, Compras y la logística de cada centro ven además las entregas de clientes por registrar. Y si dos personas registran, mueven o cancelan la misma entrega, a la segunda se le dice en lugar de encimar lo de la primera. **El portal sigue como esté:** aplicar esto no lo abre.

Va después de 0043 (sección 22): primero 0045 y al final la app. No hay que volver a desplegar ninguna función. La app publicada funciona igual con la base nueva; si la app nueva sale antes que la base, no se pierde nada, pero el portal no enseña la campana, una entrega se puede encimar, como hoy, y una entrega ya hecha se rechaza si el pedido cambió de días: se queda en el celular y entra con «Enviar otra vez» al aplicar 0045.

### 23.1 Antes de empezar

Revisa en qué punto vas. Solo lee; debe decir `ya_aplicada` en `false` y `lista_para_aplicar` en `true`. Si no, detente y pide ayuda.

```sql
select to_regclass('public.avisos_portal_vistos') is not null as ya_aplicada,
       to_regclass('public.documentos_programa') is not null
         and to_regprocedure('public.entregas_del_equipo(uuid, date, date)') is not null as lista_para_aplicar;
```

### 23.2 La base

1. Aplica `supabase/migrations/0045_portal_avisos.sql`, como dice la sección 1. Si el editor avisa «This query includes destructive operations», es esperado: al aplicarla no se borra nada.
2. Revisa la tabla. Solo lee; `con_rls` debe decir `true`; `lee`, `agrega` y `visitante`, `false`; y `politicas`, 0. Nadie la lee directo, así que el Security Advisor puede sugerir ponerle políticas: no hace falta.

   ```sql
   select c.relrowsecurity as con_rls,
          has_table_privilege('authenticated', c.oid, 'select') as lee,
          has_table_privilege('authenticated', c.oid, 'insert') as agrega,
          has_table_privilege('anon', c.oid, 'select') as visitante,
          (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas
     from pg_class c
    where c.oid = 'public.avisos_portal_vistos'::regclass;
   ```

3. Revisa las funciones. Solo lee; deben salir 6 renglones, con `app` en `true` y `visitante` en `false`. Si algo no coincide, detente y pide ayuda.

   ```sql
   select p.proname as nombre, has_function_privilege('authenticated', p.oid, 'execute') as app,
          has_function_privilege('anon', p.oid, 'execute') as visitante
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('portal_avisos', 'portal_marcar_avisos_vistos', 'mis_avisos', 'entregas_del_equipo', 'registrar_entrega', 'portal_solicitud')
    order by 1;
   ```

4. Corre otra vez las tres revisiones de la [sección 7](#7-verificar-que-rls-está-activo-en-todas-las-tablas).

### 23.3 La app nueva

1. Publica la versión nueva de la app.
2. Con una cuenta del equipo, abre la campana en Mando y en un centro: los avisos de siempre deben seguir ahí.
3. Con la logística de un centro, abre Más → Clientes → Entregas con señal, y luego en modo avión: la lista debe seguir ahí y decir de cuándo es. Con una entrega **de prueba**, regístrala en modo avión y quítalo: debe salir sola de «Por enviar».
4. Con el portal cerrado, lo del cliente se prueba al abrirlo: con **un** cliente de prueba, contesta un caso y comprueba que su campana dice «1 nuevo» y que, al abrirla, deja de decirlo.

### 23.4 Para regresar

- **La app:** antes, pide a la logística de cada centro que abra la app con señal y confirme que «Por enviar» está vacío. La versión anterior no sabe enviar una entrega guardada sin señal: se queda en el celular hasta que vuelva la versión nueva, y mientras tanto «Por enviar» dice que no falta nada. Después puedes volver al despliegue anterior: funciona con la base nueva y no enseña la campana del portal.
- **La base se queda como está.** Las entregas por registrar siguen saliendo en la campana del equipo.
- **Si la campana del equipo fallara** después de 0045, regresa la función de 0040: copia de `0040_portal_solicitudes.sql` el bloque de `mis_avisos` completo y córrelo. Dejan de salir las entregas por registrar; lo demás sigue igual. Para volver a ponerla, copia de `0045_portal_avisos.sql` solo su bloque de `mis_avisos`: el archivo completo no se puede correr dos veces.

---

## 24. Atención a clientes: 0046

> **Estado de `murlotapp-piloto`:** 0046 está aplicada desde el 26 de diciembre de 2026 y pasó las revisiones de la base. No la vuelvas a aplicar en ese proyecto. El portal sigue cerrado.

Con esto, el equipo registra en Mando → Clientes el caso o la solicitud de un cliente que llamó, escribió o recibió una visita, y el cliente lo ve en su portal. Además, una cotización que pasó de su fecha se dice como vencida y el administrador del cliente puede pedir otra. **El portal sigue como esté:** aplicar esto no lo abre.

Va después de 0045 (sección 23) y **antes de la app**. No hay que volver a desplegar ninguna función del servidor. La app publicada funciona igual con la base nueva. **Al revés no:** si la app nueva sale antes que 0046, en Mando no cargan Incidencias ni Solicitudes, y en Centros no carga Clientes. No se pierde nada: vuelven al aplicarla.

Si 0045, 0046, 0047, 0048 y 0049 siguen por aplicar, van las cinco en ese orden, cada una con sus revisiones, y al final una sola versión de la app.

### 24.1 Antes de empezar

Revisa en qué punto vas. Solo lee; debe decir `ya_aplicada` en `false` y `lista_para_aplicar` en `true`. Si no, detente y pide ayuda.

```sql
select to_regprocedure('public.registrar_incidencia(jsonb)') is not null as ya_aplicada,
       to_regclass('public.avisos_portal_vistos') is not null
         and to_regprocedure('public.portal_avisos(uuid)') is not null as lista_para_aplicar;
```

### 24.2 La base

1. Aplica `supabase/migrations/0046_atencion_a_clientes.sql`, como dice la sección 1. Si el editor avisa «This query includes destructive operations», es esperado: al aplicarla no se borra nada.
2. Revisa las columnas. Solo lee; deben salir 3 renglones, con `acepta_vacio` en `YES`: `medio` en `incidencias_cliente`, y `cotizacion_pedida_en` y `medio` en `solicitudes`.

   ```sql
   select table_name as tabla, column_name as columna, is_nullable as acepta_vacio
     from information_schema.columns
    where table_schema = 'public' and table_name in ('incidencias_cliente', 'solicitudes')
      and column_name in ('medio', 'cotizacion_pedida_en')
    order by 1, 2;
   ```

3. Revisa las funciones. Solo lee; deben salir 12 renglones, con `visitante` en `false`. `app` dice `false` solo en `estado_de_cotizacion`, `guardar_solicitud` y `revisar_cliente_atendido`. Si algo no coincide, detente y pide ayuda.

   ```sql
   select p.proname as nombre, has_function_privilege('authenticated', p.oid, 'execute') as app,
          has_function_privilege('anon', p.oid, 'execute') as visitante
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('revisar_cliente_atendido', 'registrar_incidencia', 'guardar_solicitud', 'registrar_solicitud',
                        'portal_crear_solicitud', 'estado_de_cotizacion', 'portal_pedir_cotizacion_nueva',
                        'cotizaciones_por_renovar', 'portal_incidencias', 'portal_solicitudes', 'portal_solicitud', 'portal_avisos')
    order by 1;
   ```

4. Revisa que lo anterior no cambió. Solo lee; los dos números deben ser `0`: nada de lo que ya había quedó como registrado por el equipo.

   ```sql
   select (select count(*) from public.incidencias_cliente where medio is not null) as casos,
          (select count(*) from public.solicitudes where medio is not null or cotizacion_pedida_en is not null) as solicitudes;
   ```

5. Corre otra vez las tres revisiones de la [sección 7](#7-verificar-que-rls-está-activo-en-todas-las-tablas).

### 24.3 La app nueva

1. Publica la versión nueva de la app.
2. Con Comercial, abre Clientes → Incidencias y Clientes → Solicitudes: deben abrir sin error. Sin un aviso de privacidad publicado, en lugar del botón dicen «falta que Dirección publique el aviso de privacidad». Es lo esperado.
3. Con el responsable o la logística de un centro, abre Más → Clientes: debe abrir sin error y sin botón para registrar.
4. Con el aviso publicado y **un** cliente de prueba, registra un caso y una solicitud desde el Mando. El cliente debe verlos como registrados a su petición, sin el nombre de quien los registró.

### 24.4 Para regresar

- **La app:** puedes volver al despliegue anterior; funciona con la base nueva y no enseña los botones para registrar. En un caso ya registrado por el equipo, esa versión firma el primer mensaje con el nombre de quien lo registró, solo a la vista del equipo.
- **La base se queda como está.** No borres las columnas: dicen cómo llegó cada caso.
- **Si la campana del portal fallara** después de 0046, copia de `0045_portal_avisos.sql` solo su bloque de `portal_avisos`, cambia su primera línea de `create function` a `create or replace function` y córrelo. Dejan de salir los avisos de lo registrado a petición del cliente y de la cotización vencida; lo demás sigue igual. Para volver a ponerlos, copia el mismo bloque de `0046_atencion_a_clientes.sql`: el archivo completo no se puede correr dos veces.

---

## 25. Abasto: 0047

> **Estado de `murlotapp-piloto`:** 0047 está aplicada desde el 26 de diciembre de 2026 y pasó las revisiones de la base. No la vuelvas a aplicar en ese proyecto.

Con esto, Mando → Abasto deja de decir que está en preparación: propone qué pedir para cuatro semanas con lo que cada centro registró, y Compras lo ajusta. Nada de esto lleva montos. La base solo gana una tabla y tres funciones; no cambia nada de lo que ya hay.

Va después de 0046 (sección 24) y antes de la app. No hay que volver a desplegar ninguna función del servidor. La app publicada funciona igual con la base nueva; si la app nueva sale antes que 0047, Abasto dice «Todavía no está listo» y lo demás funciona.

### 25.1 Antes de empezar

Revisa en qué punto vas. Solo lee; debe decir `ya_aplicada` en `false` y `lista_para_aplicar` en `true`. Si no, detente y pide ayuda.

```sql
select to_regclass('public.abasto_ajustes') is not null as ya_aplicada,
       to_regclass('public.v_tramos_inventario') is not null
         and to_regclass('public.v_incidencias') is not null
         and to_regclass('public.lineas_solicitud') is not null as lista_para_aplicar;
```

### 25.2 La base

1. Aplica `supabase/migrations/0047_abasto.sql`, como dice la sección 1. Si el editor avisa «This query includes destructive operations», es esperado: al aplicarla no se borra nada.
2. Revisa la tabla. Solo lee; debe salir un renglón, con `con_rls` y `lee` en `true`; `agrega`, `edita`, `borra` y `visitante` en `false`; y `politicas` en 1. Se escribe solo con `guardar_abasto()`.

   ```sql
   select c.relrowsecurity as con_rls,
          has_table_privilege('authenticated', c.oid, 'select') as lee,
          has_table_privilege('authenticated', c.oid, 'insert') as agrega,
          has_table_privilege('authenticated', c.oid, 'update') as edita,
          has_table_privilege('authenticated', c.oid, 'delete') as borra,
          has_table_privilege('anon', c.oid, 'select') as visitante,
          (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas
     from pg_class c
    where c.oid = 'public.abasto_ajustes'::regclass;
   ```

3. Revisa las funciones. Solo lee; deben salir 3 renglones, con `app` en `true` y `visitante` en `false`. `con_permisos_de_la_base` dice `false` en `abasto_de_la_red`, que lee con los permisos de cada quien, y `true` en `aves_por_dia` y `guardar_abasto`, que primero revisan el rol. Si algo no coincide, detente y pide ayuda.

   ```sql
   select p.proname as nombre, has_function_privilege('authenticated', p.oid, 'execute') as app,
          has_function_privilege('anon', p.oid, 'execute') as visitante, p.prosecdef as con_permisos_de_la_base
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in ('abasto_de_la_red', 'aves_por_dia', 'guardar_abasto')
    order by 1;
   ```

4. Corre otra vez las tres revisiones de la [sección 7](#7-verificar-que-rls-está-activo-en-todas-las-tablas).

### 25.3 La app nueva

1. Publica la versión nueva de la app.
2. Con Compras de toda la red, abre Mando → Abasto: debe abrir sin error. Mientras los centros tengan pocos conteos y bitácoras, casi todo sale en «Faltan datos», con lo que falta. Es lo esperado.
3. Con Compras, toca «Cambiar» en un producto, escribe una nota de prueba, guárdala y luego bórrala. Con el MVZ, «Cambiar» debe salir solo en las vacunas.
4. Con Administración, no deben salir las vacunas ni lo que piden los centros, y los alimentos dicen que su rol no ve cuánto se sirve.
5. Con Comercial, Abasto no debe salir en el menú.
6. **Antes de comprar con esta lista,** compara un producto con el conteo a mano de su centro.

### 25.4 Para regresar

- **La app:** puedes volver al despliegue anterior; funciona con la base nueva y Abasto vuelve a decir que está en preparación.
- **La base se queda como está.** No borres la tabla: guarda lo que Compras ajustó. Nada más la usa.
- **Un ajuste equivocado** se corrige en la pantalla: al vaciar la cantidad, vuelve a valer la propuesta. Quién cambió qué queda en la auditoría.

---

## 26. Teléfono de atención y qué le falta a cada cliente: 0048

> **Estado de `murlotapp-piloto`:** 0048 está aplicada desde el 26 de diciembre de 2026 y pasó las revisiones de la base. No la vuelvas a aplicar en ese proyecto. El portal sigue cerrado y sin teléfono de atención.

Con esto, Dirección pone el teléfono y el horario a los que llaman los clientes, y antes de abrirle a uno la app dice qué le falta: su cuenta, su granja, su pedido, su programa o su centro, documentos y productos. Junto a cada cuenta de cliente dice en qué va. **El portal sigue como esté:** aplicar esto no lo abre, y el teléfono nace vacío.

Va después de 0047 (sección 25) y antes de la app. No hay que volver a desplegar ninguna función del servidor. La app publicada funciona igual con la base nueva; si la app nueva sale antes que 0048, no se pierde nada: no enseña el teléfono ni lo que falta, y lo demás funciona.

### 26.1 Antes de empezar

Revisa en qué punto vas. Solo lee; debe decir `ya_aplicada` en `false` y `lista_para_aplicar` en `true`. Si no, detente y pide ayuda.

```sql
select to_regprocedure('public.preparacion_del_portal()') is not null as ya_aplicada,
       to_regclass('public.portal_config') is not null
         and to_regclass('public.contrasenas_temporales') is not null
         and to_regclass('public.productos_catalogo') is not null
         and to_regclass('public.pedidos_huevo') is not null
         and to_regclass('public.programas') is not null
         and to_regprocedure('public.biblioteca_de(uuid)') is not null as lista_para_aplicar;
```

Anota también cómo está el portal. Solo lee; al terminar debe decir lo mismo.

```sql
select abierto, vacunas_aprobadas, (select count(*) from public.clientes_portal where abierto) as clientes_abiertos
  from public.portal_config;
```

### 26.2 La base

1. Aplica `supabase/migrations/0048_apertura_y_contacto.sql`, como dice la sección 1. Si el editor avisa «This query includes destructive operations», es esperado: al aplicarla no se borra nada.
2. Vuelve a correr la segunda consulta de 26.1: debe decir lo mismo que antes. Después revisa el teléfono. Solo lee; `telefono_atencion` y `horario_atencion` deben salir vacíos (`NULL`).

   ```sql
   select telefono_atencion, horario_atencion from public.portal_config;
   ```

3. Revisa las funciones. Solo lee; deben salir 3 renglones, con `app` y `con_permisos_de_la_base` en `true` y `visitante` en `false`. Si algo no coincide, detente y pide ayuda.

   ```sql
   select p.proname as nombre, has_function_privilege('authenticated', p.oid, 'execute') as app,
          has_function_privilege('anon', p.oid, 'execute') as visitante, p.prosecdef as con_permisos_de_la_base
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('fijar_contacto_portal', 'portal_inicio', 'preparacion_del_portal')
    order by 1;
   ```

4. Corre otra vez las tres revisiones de la [sección 7](#7-verificar-que-rls-está-activo-en-todas-las-tablas).

### 26.3 La app nueva

1. Publica la versión nueva de la app.
2. Con Dirección, abre Mando → Clientes → Apertura del portal: debe salir «Teléfono de atención» vacío y, si ya hay clientes, cada uno dice «Listo para abrir» o «Le falta: …». No abras nada.
3. **El teléfono lo pone Dirección** cuando decida cuál es (docs/AVANCE.md, P-068). Mientras esté vacío, un reporte urgente le pide al cliente llamar a su contacto en Grupo Murlota.
4. Con quien administra la app, abre un cliente que ya tenga una cuenta: junto a ella dice si falta cambiar la contraseña temporal, si ya venció o si falta aceptar el aviso.

### 26.4 Para regresar

- **El teléfono:** en la misma pantalla, déjalo vacío y guarda. El portal deja de enseñarlo, y su horario también se borra.
- **La app:** puedes volver al despliegue anterior; funciona con la base nueva y no enseña el teléfono.
- **La base se queda como está.** Las dos columnas y las dos funciones nuevas no cambian nada de lo que había.
- **Si los clientes no pudieran entrar** después de 0048, copia de `0036_portal_cimientos.sql` solo su bloque de `portal_inicio`, cambia su primera línea de `create function` a `create or replace function` y córrelo. El portal deja de enseñar el teléfono; lo demás sigue igual. Para volver a ponerlo, copia el mismo bloque de `0048_apertura_y_contacto.sql`: el archivo completo no se puede correr dos veces.

---

## 27. Datos por revisar y visitas al centro: 0049

> **Estado de `murlotapp-piloto`:** 0049 está aplicada desde el 26 de diciembre de 2026 y pasó las revisiones de la base. No la vuelvas a aplicar en ese proyecto. Las tablas están vacías.

Con esto, cada centro ve los números que se repiten o que no cuadran, y dice por qué están bien; y el responsable anota quién entra al centro, también sin señal. No son alertas: no cambian las alertas ni los avisos, y no detienen ninguna captura. La base gana cuatro tablas y dos vistas; no cambia nada de lo que ya hay.

Va después de 0048 (sección 26) y antes de la app. No hay que volver a desplegar ninguna función del servidor. La app publicada funciona igual con la base nueva; si la app nueva sale antes que 0049, no se pierde nada: los datos por revisar dicen en Centros que no se pudieron leer y no salen en el Mando, y las visitas esperan en el celular hasta que la apliques.

**Las visitas guardan nombres de personas.** Antes de registrar la primera de verdad, Dirección decide qué aviso de privacidad se pone en la entrada y cuánto tiempo se guardan los nombres (docs/AVANCE.md, P-076). Hoy nada los borra solo.

### 27.1 Antes de empezar

Revisa en qué punto vas. Solo lee; debe decir `ya_aplicada` en `false` y `lista_para_aplicar` en `true`. Si no, detente y pide ayuda.

```sql
select to_regclass('public.visitas_centro') is not null as ya_aplicada,
       to_regclass('public.v_capturas_rutina') is not null
         and to_regprocedure('public.numero_captura(jsonb)') is not null
         and to_regprocedure('public.revisar_autor_de_envio()') is not null as lista_para_aplicar;
```

### 27.2 La base

1. Aplica `supabase/migrations/0049_revisiones_y_visitas.sql`, como dice la sección 1. Si el editor avisa «This query includes destructive operations», es esperado: al aplicarla no se borra nada.
2. Revisa las tablas. Solo lee; deben salir 4 renglones, con `con_rls`, `lee` y `agrega` en `true`, y `borra` y `visitante` en `false`. `edita` dice `true` solo en `ajustes_visitas`. `politicas` es 3 en `ajustes_visitas` y 2 en las demás.

   ```sql
   select c.relname as tabla, c.relrowsecurity as con_rls,
          has_table_privilege('authenticated', c.oid, 'select') as lee,
          has_table_privilege('authenticated', c.oid, 'insert') as agrega,
          has_table_privilege('authenticated', c.oid, 'update') as edita,
          has_table_privilege('authenticated', c.oid, 'delete') as borra,
          has_table_privilege('anon', c.oid, 'select') as visitante,
          (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas
     from pg_class c
    where c.relnamespace = 'public'::regnamespace
      and c.relname in ('ajustes_visitas', 'datos_revisados', 'visitas_centro', 'visitas_centro_salidas')
    order by 1;
   ```

3. Revisa las vistas. Solo lee; deben salir 2 renglones, con `con_permisos_de_quien_consulta` y `lee` en `true`, y `visitante` en `false`.

   ```sql
   select c.relname as vista, coalesce('security_invoker=true' = any (c.reloptions), false) as con_permisos_de_quien_consulta,
          has_table_privilege('authenticated', c.oid, 'select') as lee,
          has_table_privilege('anon', c.oid, 'select') as visitante
     from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relname in ('v_datos_por_revisar', 'v_visitas_centro')
    order by 1;
   ```

4. Revisa que todo empieza vacío. Solo lee; los tres números deben ser `0`. Los días desde otra granja empiezan sin definir: los pone el MVZ en la app.

   ```sql
   select (select count(*) from public.datos_revisados) as revisados,
          (select count(*) from public.visitas_centro) as visitas,
          (select count(*) from public.ajustes_visitas) as ajustes;
   ```

5. Corre otra vez las tres revisiones de la [sección 7](#7-verificar-que-rls-está-activo-en-todas-las-tablas).

En el SQL Editor, `v_datos_por_revisar` siempre sale vacía: solo enseña lo que toca a la persona que tiene la sesión. Se revisa en la app.

### 27.3 La app nueva

1. Publica la versión nueva de la app.
2. Con el responsable de un centro, abre Más → Datos por revisar: debe abrir sin error. Si hay renglones, compara uno con su captura antes de tocar «Está bien así»: lo aclarado no vuelve a salir. Una parvada sin huevo ni muertes no debe salir por repetir el alimento o el agua.
3. Con el responsable, en modo avión, abre Capturar → Registrar una visita y anota una **de prueba**, con el nombre `Visita de prueba`. Quita el modo avión: debe salir sola de «Por enviar». Después toca «Registrar salida».
4. Con el MVZ, abre Mando → Indicadores, entra a ese centro y busca «Visitas al centro»: ahí está la de prueba. Con personal de campo o logística no debe salir en ningún lado.
5. Con el MVZ, abre Mando → Administración → Umbrales: «Días desde otra granja» debe estar vacío. Déjalo así hasta que lo defina (P-074).
6. Borra la visita de prueba con la consulta de 27.4.

### 27.4 Para regresar

- **La app:** antes, pide a cada responsable que abra la app con señal y confirme que «Por enviar» está vacío. La versión anterior no sabe enviar visitas ni datos revisados: se quedan en el celular hasta que vuelva la versión nueva, y mientras tanto «Por enviar» dice que no falta nada. Después puedes volver al despliegue anterior: funciona con la base nueva.
- **La base se queda como está.** No borres las tablas: guardan quién entró y por qué un dato estaba bien.
- **Para borrar la visita de prueba,** corre esto. Borra también su salida y no se puede deshacer. Debe regresar un renglón por cada visita con ese nombre exacto:

  ```sql
  delete from public.visitas_centro where nombre = 'Visita de prueba' returning id, entro_en;
  ```

- **Si los centros dejaran de actualizarse** después de 0049 y fuera por los datos por revisar, quita solo esa vista. No guarda nada: la app sigue y esa pantalla dice que no se pudo leer.

  ```sql
  drop view public.v_datos_por_revisar;
  ```

  Para volver a ponerla, copia de `0049_revisiones_y_visitas.sql` su bloque, desde `create view public.v_datos_por_revisar` hasta el primer punto y coma, y córrelo junto con esto:

  ```sql
  revoke all on table public.v_datos_por_revisar from public, anon, authenticated;
  grant select on public.v_datos_por_revisar to authenticated, service_role;
  ```

---

## 28. Cambiar las rutinas en la app: 0050

> **Estado de `murlotapp-piloto`:** 0050 está aplicada desde el 26 de diciembre de 2026 y pasó las revisiones de la base. No la vuelvas a aplicar en ese proyecto. Falta 28.3: que cada centro abra la app nueva antes de publicar el primer cambio.

Con esto, quien administra la app cambia los textos y las preguntas de las rutinas en Mando → Administración → Rutinas, ve cómo quedan y las publica con un motivo. Dirección lo ve. Aplicarla no cambia ninguna rutina ni ninguna captura.

También arregla un caso de antes: si dos celulares mandan la misma tarea con versiones distintas de la rutina, la base las junta en lugar de marcar error en la segunda.

Va después de 0049 (sección 27) y antes de la app. No hay que volver a desplegar ninguna función del servidor. La app publicada funciona igual con la base nueva; si la app nueva sale antes que 0050, no se pierde nada: la pestaña Rutinas dice «Todavía no está disponible.».

### 28.1 Antes de empezar

Revisa en qué punto vas. Solo lee; debe decir `ya_aplicada` en `false` y `lista_para_aplicar` en `true`. Si no, detente y pide ayuda.

```sql
select to_regclass('public.ediciones_plantilla') is not null as ya_aplicada,
       to_regprocedure('public.enviar_captura_interna(jsonb)') is not null
         and to_regprocedure('public.exigir_envio_de(jsonb, text)') is not null
         and exists (select 1 from information_schema.columns
                      where table_schema = 'public' and table_name = 'plantillas_rutina' and column_name = 'esperada_desde') as lista_para_aplicar;
```

Anota también cuántas versiones hay. Solo lee; al terminar debe decir lo mismo.

```sql
select count(*) as versiones, count(*) filter (where vigente) as vigentes, max(version) as la_mas_alta
  from public.plantillas_rutina;
```

### 28.2 La base

1. Aplica `supabase/migrations/0050_editor_de_plantillas.sql`, como dice la sección 1. Si el editor avisa «This query includes destructive operations», es esperado: al aplicarla no se borra nada.
2. Vuelve a correr la segunda consulta de 28.1: debe decir lo mismo que antes.
3. Revisa las dos tablas. Solo lee; deben salir 2 renglones, con `con_rls` y `lee` en `true`, y `agrega`, `edita`, `borra` y `visitante` en `false`. Nadie escribe directo: todo pasa por las funciones.

   ```sql
   select c.relname as tabla, c.relrowsecurity as con_rls,
          has_table_privilege('authenticated', c.oid, 'select') as lee,
          has_table_privilege('authenticated', c.oid, 'insert') as agrega,
          has_table_privilege('authenticated', c.oid, 'update') as edita,
          has_table_privilege('authenticated', c.oid, 'delete') as borra,
          has_table_privilege('anon', c.oid, 'select') as visitante
     from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relname in ('ediciones_plantilla', 'plantillas_rutina')
    order by 1;
   ```

4. Revisa las funciones. Solo lee; deben salir 10 renglones, con `visitante` en `false` en todos. `app` dice `false` en las cuatro internas (`armar_plantilla`, `borrador_de_plantilla`, `exigir_editor_de_plantillas` y `texto_de_plantilla`) y `true` en las otras seis. Si algo no coincide, detente y pide ayuda.

   ```sql
   select p.proname as nombre, has_function_privilege('authenticated', p.oid, 'execute') as app,
          has_function_privilege('anon', p.oid, 'execute') as visitante
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('armar_plantilla', 'borrador_de_plantilla', 'descartar_borrador_plantilla', 'enviar_captura',
                        'exigir_editor_de_plantillas', 'guardar_borrador_plantilla', 'historial_de_plantilla',
                        'libertades_de_plantilla', 'publicar_plantilla', 'texto_de_plantilla')
    order by 1;
   ```

5. Corre otra vez las tres revisiones de la [sección 7](#7-verificar-que-rls-está-activo-en-todas-las-tablas).
6. En un centro, captura una bitácora con señal: debe salir sola de «Por enviar».

### 28.3 La app nueva

1. Publica la versión nueva de la app.
2. Con quien administra la app, abre Mando → Administración → Rutinas: todas deben decir «Sin cambios». Caja chica, plan semanal e informe semanal no salen en la lista.
3. Con Dirección, abre la misma pestaña: ve las rutinas, sin poder cambiarlas. Con un responsable de centro no debe salir.
4. **Antes de publicar el primer cambio,** pide a cada centro que abra la app **con señal** en todos sus celulares y que la actualice si se lo pide. Un celular con la app anterior usa el cambio en cuanto lo baja, sin esperar al día en que entra. Si el cambio es de días o de centros, además contaría con él los días que ya pasaron.
5. Empieza con un cambio pequeño, por ejemplo la ayuda de una pregunta. Entra al día siguiente: ese día, revisa en un celular que se vea bien.

### 28.4 Para regresar

- **Un cambio publicado:** en la misma rutina, abre Historial y toca «Regresar a esta». Se publica como un cambio nuevo, y entra ese mismo día si no cambian los días ni los centros. Lo ya capturado no se toca.
- **Para que nadie publique por ahora,** corre esto. Lo publicado sigue igual; al guardar o publicar, la app dice «No tienes permiso para este cambio».

  ```sql
  revoke execute on function public.guardar_borrador_plantilla(text, uuid, jsonb, timestamptz, uuid) from authenticated;
  revoke execute on function public.publicar_plantilla(uuid, timestamptz, text) from authenticated;
  ```

  Para volver a permitirlo:

  ```sql
  grant execute on function public.guardar_borrador_plantilla(text, uuid, jsonb, timestamptz, uuid) to authenticated;
  grant execute on function public.publicar_plantilla(uuid, timestamptz, text) to authenticated;
  ```

- **La app:** puedes volver al despliegue anterior; funciona con la base nueva. Si ya se publicó un cambio de días o de centros, regrésalo antes desde Historial y espera a que entre: la app anterior cuenta todos los días con la última versión.
- **La base se queda como está.** No borres versiones ni la tabla: cada captura necesita la suya, y ahí queda quién cambió qué.
- **Los archivos de `supabase/emergencia` para regresar rutinas** (secciones 14.4 y 15.5) se detienen, sin cambiar nada, si alguna de sus rutinas ya se cambió en la app. En ese caso pide ayuda: hace falta una migración nueva.
- **Si las capturas dejaran de llegar** después de 0050, esto regresa el envío a como estaba. Dos versiones de la misma tarea vuelven a marcar error en la segunda.

  ```sql
  create or replace function public.enviar_captura(p jsonb)
  returns jsonb
  language plpgsql
  security definer
  set search_path = ''
  as $$
  begin
    perform public.exigir_envio_de(p, 'PT401');
    return public.enviar_captura_interna(p);
  end;
  $$;
  ```

  Para volver a poner el de 0050, copia de `0050_editor_de_plantillas.sql` su bloque de `enviar_captura` y córrelo. El archivo completo no se puede correr dos veces.

---

## 29. Portal cerrado y lectura de capturas: 0051

> **Estado de `murlotapp-piloto`:** 0051 está aplicada desde el 26 de diciembre de 2026 y pasó las revisiones de la base. No la vuelvas a aplicar en ese proyecto. El portal sigue cerrado.

Hace dos cosas:

- **Portal:** a un cliente con el portal cerrado le dice a qué teléfono llamar, si Dirección ya puso uno. Así la app también sabe qué organizaciones siguen siendo suyas y no borra un reporte sin enviar solo porque se cerró el portal.
- **Capturas:** el permiso de leerlas se revisa una vez por centro y rutina, no en cada captura. Cada persona ve exactamente lo mismo que antes.

**El portal sigue como esté:** aplicar esto no lo abre.

Va después de 0050 (sección 28) y antes de la app. No hay que volver a desplegar ninguna función del servidor. La app publicada funciona igual con la base nueva; si la app nueva sale antes que 0051, no se pierde nada: con el portal cerrado no enseña el teléfono, y lo demás funciona.

### 29.1 Antes de empezar

Revisa en qué punto vas. Solo lee; debe decir `ya_aplicada` en `false` y `lista_para_aplicar` en `true`. Si no, detente y pide ayuda.

```sql
select to_regprocedure('public.rutinas_que_veo()') is not null as ya_aplicada,
       to_regprocedure('public.puedo_ver_captura(uuid, uuid)') is not null
         and to_regprocedure('public.membresia_cliente(uuid)') is not null
         and to_regprocedure('public.fijar_contacto_portal(text, text)') is not null
         and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'capturas' and policyname = 'capturas_ver') as lista_para_aplicar;
```

Anota cómo está el portal. Solo lee; al terminar debe decir lo mismo.

```sql
select abierto, telefono_atencion, (select count(*) from public.clientes_portal where abierto) as clientes_abiertos
  from public.portal_config;
```

Anota cuántas capturas ve un responsable de centro y cuántas alguien de campo. Solo lee. Córrela una vez por persona, con su id de `auth.users` en lugar de `ID_DE_LA_PERSONA`:

```sql
begin;
select set_config('request.jwt.claims', '{"sub":"ID_DE_LA_PERSONA","role":"authenticated"}', true);
set local role authenticated;
select count(*) as capturas_que_ve from public.capturas where fecha < public.hoy_mx();
rollback;
```

### 29.2 La base

1. Aplica `supabase/migrations/0051_ajustes_del_portal.sql`, como dice la sección 1. Si el editor avisa «This query includes destructive operations», es esperado: al aplicarla no se borra nada.
2. Vuelve a correr la consulta del portal y las de las capturas de 29.1: deben decir lo mismo que antes. Las capturas solo pueden subir, si en ese rato llegó alguna de otro día.
3. Revisa las funciones. Solo lee; deben salir 2 renglones, con `app` y `con_permisos_de_la_base` en `true` y `visitante` en `false`.

   ```sql
   select p.proname as nombre, has_function_privilege('authenticated', p.oid, 'execute') as app,
          has_function_privilege('anon', p.oid, 'execute') as visitante, p.prosecdef as con_permisos_de_la_base
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in ('portal_inicio', 'rutinas_que_veo')
    order by 1;
   ```

4. Revisa el permiso de leer capturas. Solo lee; debe salir 1 renglón, con `una_vez_por_rutina` en `true`.

   ```sql
   select policyname as permiso, qual like '%rutinas_que_veo%' as una_vez_por_rutina
     from pg_policies where schemaname = 'public' and tablename = 'capturas' and cmd = 'SELECT';
   ```

5. Corre otra vez las tres revisiones de la [sección 7](#7-verificar-que-rls-está-activo-en-todas-las-tablas).

### 29.3 La app nueva

1. Publica la versión nueva de la app. Si sale junto con la de la sección 28, es la misma.
2. Con un responsable de centro, abre Hoy y una bitácora de ayer: deben verse como siempre.
3. Con Dirección, abre Mando → Red e Indicadores: deben decir lo mismo que antes.
4. Si ya hay una cuenta de cliente de prueba, entra con ella con el portal cerrado: dice «Por ahora el portal no está abierto para usted». Si Dirección ya puso un teléfono, sale ahí.

### 29.4 Para regresar

- **La app:** puedes volver al despliegue anterior; funciona con la base nueva. Esa versión sí borra un reporte sin enviar cuando se cierra el portal.
- **La lectura de capturas:** si alguien dejara de ver capturas que le tocan, corre esto. Vuelve el permiso de antes, que da lo mismo y tarda más.

  ```sql
  alter policy capturas_ver on public.capturas
    using (public.puedo_ver_captura(centro_id, plantilla_id));
  ```

  Para volver a poner el de 0051:

  ```sql
  alter policy capturas_ver on public.capturas
    using ((centro_id, plantilla_id) in (select v.centro_id, v.plantilla_id from public.rutinas_que_veo() v));
  ```

- **El teléfono con el portal cerrado:** si Dirección no lo quiere así, copia de `0048_apertura_y_contacto.sql` su bloque de `portal_inicio` y córrelo. Con el portal cerrado, la app deja de enseñarlo y ya no borra sola el reporte de una organización que dejó de ser suya; se borra al salir.
- **La base se queda como está.** No borres `rutinas_que_veo()`: de ella depende el permiso de leer capturas.

## 35. Tope de fotos e informe sin firmar: 0052

Hace dos cosas:

- **Fotos de clientes:** cada organización puede subir 60 fotos en 24 horas. Ahora cuentan todas las de su carpeta, menos las que subió alguien del equipo. Antes, si una persona del equipo también era de esa organización, sus fotos le gastaban el tope al cliente; y si se borraba el acceso de alguien, las suyas dejaban de contar.
- **Informe semanal:** si se envió con «No» en la firma, quien lo va a firmar ve quién lo envió, su comentario y el motivo de las rutinas faltantes, aunque se haya escrito en otro celular.

No crea tablas, no cambia quién puede hacer qué ni abre el portal.

Va después de 0051 (sección 29) y antes de la app. No hay que volver a desplegar ninguna función del servidor. La app publicada funciona igual con la base nueva; si la app nueva sale antes que 0052, no se pierde nada: el informe dice, como hoy, que se envió desde otro celular, sin decir qué se escribió.

### 35.1 Antes de empezar

Revisa en qué punto vas. Solo lee; debe decir `ya_aplicada` en `false` y `lista_para_aplicar` en `true`. Si no, detente y pide ayuda.

```sql
select coalesce((select p.prosrc like '%sin_firmar%' from pg_proc p where p.oid = to_regprocedure('public.informe_semanal(uuid, date)')), false) as ya_aplicada,
       to_regprocedure('public.informe_semanal(uuid, date)') is not null
         and to_regprocedure('public.puedo_subir_foto_de_entrega(text)') is not null
         and to_regprocedure('public.rutinas_que_veo()') is not null as lista_para_aplicar;
```

### 35.2 La base

1. Aplica `supabase/migrations/0052_ajustes_de_tableros.sql`, como dice la sección 1. Se puede correr dos veces sin problema.
2. Revisa las funciones. Solo lee; deben salir 2 renglones, con `app`, `con_permisos_de_la_base` y `es_la_nueva` en `true` y `visitante` en `false`.

   ```sql
   select p.proname as nombre, has_function_privilege('authenticated', p.oid, 'execute') as app,
          has_function_privilege('anon', p.oid, 'execute') as visitante, p.prosecdef as con_permisos_de_la_base,
          p.prosrc like '%sin_firmar%' or p.prosrc like '%America/Mexico_City%' as es_la_nueva
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in ('informe_semanal', 'portal_puede_subir_foto')
    order by 1;
   ```

3. Corre otra vez las tres revisiones de la [sección 7](#7-verificar-que-rls-está-activo-en-todas-las-tablas).

### 35.3 La app nueva

1. Publica la versión nueva de la app.
2. Con un responsable de centro, abre el informe de la semana pasada: debe verse como siempre, con su firma si ya la tenía.
3. Si hay uno que se envió con «No» desde otro celular, bajo «Falta firmar» dice quién lo envió y qué escribió. No envíes uno solo para probar: queda guardado.

### 35.4 Para regresar

- **La app:** puedes volver al despliegue anterior; funciona con la base nueva.
- **El informe:** si dejara de abrir, copia de `0030_informe_semanal.sql` su bloque, desde `create function public.informe_semanal` hasta el primer `$$;`, cambia `create function` por `create or replace function` y córrelo. No se pierde ningún informe ni ninguna firma.
- **El tope de fotos:** copia de `0042_portal_pedidos.sql` su bloque, desde `create or replace function public.portal_puede_subir_foto` hasta el primer `$$;`, y córrelo.
