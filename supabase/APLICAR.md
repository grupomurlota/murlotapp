# Cómo aplicar la base de datos en Supabase

Pasos para dejar lista la base del proyecto `murlotapp-piloto` desde el panel de Supabase, sin instalar nada. Toma unos 15 minutos.

> Nunca pegues aquí ni en el repositorio contraseñas, llaves o correos reales. Donde veas `CORREO_DEL_ADMIN` o `NOMBRE_COMPLETO`, escríbelos solo en el SQL Editor, al momento.

## 1. Migraciones (en orden)

En Supabase: **SQL Editor → New query**. Para cada archivo, copia todo su contenido, pégalo y presiona **Run**. Espera "Success" antes de pasar al siguiente.

1. `supabase/migrations/0001_base.sql`: organizaciones, personas, centros, membresías, dispositivos, auditoría, funciones de permisos y RLS.
2. `supabase/migrations/0002_finanzas.sql`: esquema `finanzas` y caja chica.
3. `supabase/migrations/0003_cuentas.sql`: función para el cambio obligatorio de contraseña.
4. `supabase/migrations/0004_centros_rutinas.sql` (bloque 1): módulos de cada centro, áreas, líneas genéticas, plan semanal, parvadas, plantillas de rutina (vacías) y tareas del día, con RLS y auditoría. Usa la extensión `uuid-ossp` (Supabase ya la trae en el esquema `extensions`; la migración solo se asegura de que esté) para comprobar el id de cada tarea.
5. `supabase/migrations/0005_plantillas_fase1.sql` (bloque 1): las rutinas de fase 1 de Veranda y CDMX. La generó `scripts/importar-catalogo.ts` a partir de `routines/catalogo.csv` y `routines/campos/`; no la edites a mano. Necesita 0004. Para cambiar una rutina después, sube su `"version"` en `routines/campos/R-XX.json` y corre `npm run rutinas:importar -- --salida supabase/migrations/00NN_plantillas_vN.sql`: genera una migración nueva solo con las versiones nuevas (nunca reescribe una que ya existe).
6. `supabase/migrations/0006_capturas.sql` (bloque 2): capturas de rutina, conflictos de sincronización, la función `public.enviar_captura(jsonb)` que usa el celular para enviar sin duplicar, y el bucket privado `evidencias` con sus políticas de Storage. Necesita 0004 y 0005. Ver la sección 5 para comprobar el bucket.
7. `supabase/migrations/0007_operacion_diaria.sql` (bloque 3): catálogos de plan de vacunación (provisional, por definir con el MVZ), vehículos e insumos; vistas de operación sobre las capturas (aves actuales, movimientos, calendario de vacunas, lotes de incubación, existencias y días de alimento, salidas de vehículo, entregas y acopio); reglas que rechazan más aves que las presentes y kilometraje hacia atrás; y quién ve cada rutina de logística y acopio. Necesita 0006. No crea tablas de caja chica: usa `finanzas.movimientos_caja` de 0002.
8. `supabase/migrations/0008_mando.sql` (bloque 4): umbrales de alerta (provisionales, por definir con el MVZ), atención de alertas y las vistas del Mando (indicadores por parvada y día, cumplimiento de rutinas y alertas de los últimos 14 días). Necesita 0007.
9. `supabase/migrations/0009_permisos_explicitos.sql`: permisos que los proyectos nuevos de Supabase ya no dan solos. Al crear el proyecto, deja **apagado** «Grant API access to new tables automatically». Necesita 0008.
10. `supabase/migrations/0010_arranque_centros.sql`: fecha de arranque por centro y función `arranque_centros()`. Aplícala **antes** de publicar la versión de la app que la usa. Necesita 0004.
11. Las migraciones que agreguen los bloques siguientes (`0011_...`), siempre en orden numérico.

Reglas:

- Cada migración se aplica **una sola vez**. Si aparece un error de SQL, no se aplicó nada de ese archivo: corrige la causa y vuelve a pegar el archivo **completo**. Si lo que falla es la conexión, primero revisa si sus tablas o funciones ya existen.
- No dejes texto seleccionado al presionar **Run**: el editor ejecuta solo la selección.
- En `0003` y `0007` el editor avisa «This query includes destructive operations». Es esperado: presiona **Run query**.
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
- **Suben** quienes capturan alguna rutina en ese centro. **Leen** quienes pueden ver la captura que trae esa foto (la misma regla que `public.capturas`) y quien la subió. Así, por ejemplo, Comercial o Logística no ven las fotos de las bitácoras. **Nadie** reemplaza ni borra fotos: subir dos veces el mismo nombre responde «ya existe» y la app lo toma como subida hecha.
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

`admin_app` no puede asignarse roles a sí mismo, y los roles `direccion` y `administracion` (los que ven la caja chica) solo los puede asignar desde la app quien además es Dirección de red. Desde el SQL Editor no hay esa limitación: asígnalos con cuidado.

### Poner otra contraseña temporal desde Supabase

Lo normal es **Mando → Administración → Usuarios → Nueva contraseña temporal**. Esto es solo para cuando nadie más puede hacerlo (por ejemplo, el único administrador olvidó la suya). Los botones *Send password recovery* y *Send magic link* de Supabase **no sirven**: la app no acepta enlaces por correo (`detectSessionInUrl: false`).

En el **SQL Editor**, cambia `ESCRIBE_AQUI` (10 o más letras y números) y `CORREO_DE_LA_PERSONA` (tres veces), presiona **Run** y borra la consulta al terminar, sin guardarla:

```sql
with nueva as (select 'ESCRIBE_AQUI' as clave)
update auth.users u
   set encrypted_password = extensions.crypt(nueva.clave, extensions.gen_salt('bf', 10)), updated_at = now()
  from nueva
 where u.email = lower('CORREO_DE_LA_PERSONA') and nueva.clave ~ '^[A-Za-z0-9]{10,}$';

select public.exigir_cambio_de_contrasena(id) from auth.users where email = lower('CORREO_DE_LA_PERSONA');

select case when updated_at > now() - interval '1 minute' then 'LISTO' else 'NO SE CAMBIÓ' end as resultado
  from auth.users where email = lower('CORREO_DE_LA_PERSONA');
```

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

La pantalla **Administración → Usuarios** llama a esta función. Solo la acepta quien tiene `admin_app`. La llave secreta la pone Supabase dentro de la función (`supabase/functions/_shared/llaves.ts`): **no la copies a ningún lado**.

La contraseña de quien tiene Dirección o Administración solo la restablece alguien que tenga `admin_app` **y** Dirección de toda la red. Si no hay nadie así, se hace con el SQL de la sección 6 («Poner otra contraseña temporal desde Supabase»).

1. Instala la CLI de Supabase y entra: `npx supabase login`.
2. Desde la carpeta del proyecto: `npx supabase link --project-ref TU_PROJECT_REF` (el ref está en Project Settings → General).
3. Despliega: `npx supabase functions deploy admin-usuarios`.
4. Prueba: entra a la app con tu usuario `admin_app` → Mando → Administración → Usuarios → crea una cuenta de prueba. Luego desactívala.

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

