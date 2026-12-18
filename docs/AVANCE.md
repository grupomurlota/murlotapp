# MurlotApp · Avance

Este archivo lo mantiene Claude Code al terminar cada bloque: qué quedó, cómo probarlo, supuestos, preguntas para Murlota y siguiente paso.

## Estado

- Rama de trabajo: `piloto/bloques-0-4` (un commit por bloque).
- Bloque 0 terminado. Siguiente paso: bloque 1 (centros y rutinas).
- Convenciones técnicas para todos los bloques: `docs/TECNICO-PILOTO.md`.

---

## Bloque 0 · Base

### Qué quedó

- **Proyecto:** Vite 8 + React 19 + TypeScript 7 + Tailwind 4 + React Router 8. PWA instalable (vite-plugin-pwa, íconos, manifiesto en español, service worker con actualización automática). Fuentes con @fontsource y colores Trentera como tokens (`bg-costal`, `bg-boton`, `text-tinta`, …) en `src/index.css`.
- **Acceso:** pantalla Entrar con "Correo o usuario" (si no lleva @ se completa con `@equipo.grupomurlota.com`), contraseña con Mostrar/Ocultar y errores en palabras simples. Sin registro público. Cambio de contraseña obligatorio en el primer acceso (mínimo 10 caracteres). Guardas de ruta por sesión y rol; pantallas de cuenta desactivada, sin acceso y falta de configuración.
- **Espacios:** Centros (barra inferior Hoy · Capturar · Parvadas · Inventario · Más, barra de conexión fija) y Mando (menú lateral noche; desplegable en celular). Las páginas son esqueletos que llenan los bloques 1 a 4.
- **Base de datos** (`supabase/migrations/0001` a `0003`): personas (mismo id que la cuenta de acceso), organizaciones, centros, membresías con 13 roles (los de docs/04 más `admin_app`), dispositivos, auditoría con disparador genérico (antes y después), esquema `finanzas` con `movimientos_caja`, funciones auxiliares de permisos y RPC para el cambio de contraseña. **RLS en todas las tablas**; `anon` no ve nada.
- **Pruebas:** 98 en verde. Las de permisos corren en PGlite (PostgreSQL en memoria, sin Supabase) y demuestran por rol que cada quien solo ve y edita lo suyo; se comprobó que fallan si se quita cada política.
- **Revisión automática:** `.github/workflows/ci.yml` (lint, tipos, pruebas, build). `public/_redirects` para Cloudflare Pages.

### Cómo probarlo

```bash
npm install
npm run lint && npm run typecheck && npm test && npm run build
npm run dev   # sin .env.local muestra "Falta configurar la conexión"
```

Con `.env.local` (copiar `.env.example`) y las migraciones aplicadas según `supabase/APLICAR.md`, entrar con un usuario sin @ y comprobar el cambio obligatorio de contraseña.

### Supuestos (marcados `SUPUESTO:` en el código)

- Los roles de red (`direccion, mvz, compras, comercial, administracion, admin_app`) ven toda la red cuando su membresía no tiene centro.
- Una persona desactivada o con membresía vencida pierde todos sus permisos.
- "Hoy" es siempre la fecha de la Ciudad de México (`public.hoy_mx()`), no la del servidor (UTC).
- Solo `admin_app` da de alta personas y membresías; no puede tocar sus propias membresías, y los roles `direccion` y `administracion` solo los asigna quien además es dirección de red.
- `admin_app` no ve montos de caja chica.
- Caja chica: el responsable de centro ve solo lo que él capturó (CLAUDE.md), no todo su centro (la matriz de docs/02 dice "propio").
- La marca de cambio de contraseña guarda una huella de la temporal: no se puede "cambiar" a la misma contraseña.
- Centros es para `responsable_centro, campo, logistica, formacion`; Mando para los roles de red. Un MVZ solo con rol de red entra a Mando.
- Administración del Mando la ven `direccion` y `admin_app`.
- Estados y municipios de los centros en el seed: CDMX/Tlalpan, Veranda Veracruz/Xalapa, Veracruz Veracruz/Veracruz, Tetela Puebla/Tetela de Ocampo, Colmena Puebla/Zacatlán (inventados, por confirmar).

### Preguntas para Murlota

1. ¿En qué estado y municipio está cada CIIDENNA? ¿Quién es el socio y el responsable de cada centro?
2. Caja chica: ¿el responsable de centro ve todos los movimientos de su centro o solo los suyos?
3. ¿El MVZ (u otros roles de red) debe poder capturar en el espacio Centros, por ejemplo vacunas?
4. ¿Quién ve Administración en el Mando: solo `admin_app` y Dirección, o también Administración?
5. ¿El personal de un centro debe ver en la lista de personas a Dirección y al MVZ?

### Siguiente paso

Bloque 1: módulos, áreas, líneas genéticas, parvadas, motor de plantillas de rutina e importación del catálogo, pantalla Hoy con la trentera del día.
