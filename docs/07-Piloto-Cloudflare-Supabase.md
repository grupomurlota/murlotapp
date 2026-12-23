# MurlotApp · Piloto en Cloudflare y Supabase

**Estado:** v0.2 · **Fecha:** 22 de diciembre de 2026 · **Decisión:** D-021 · **Para:** Jorge y Claude Code

Este documento manda sobre 03 Arquitectura y 06 Guía de ejecución en lo que se contradigan, mientras dure el piloto. Al terminar el piloto se decide qué pasa a la arquitectura definitiva.

> **Cambio del 23 de diciembre de 2026:** la app se publica en **Vercel**, no en Cloudflare Pages. Donde este documento diga Cloudflare, léase Vercel. El plan gratuito de Vercel (Hobby) es solo para uso personal o no comercial, así que Murlota necesita el plan Pro. Pendiente: registrar la decisión en el Brain.

## 1. Qué cambia y por qué

El piloto es interno: solo personal de Murlota, en Veranda y CDMX. Por eso se usa lo más sencillo y gratuito que cumpla las reglas de seguridad.

| Antes (03 Arquitectura) | En el piloto (D-021) | Por qué |
|---|---|---|
| ADR-02: Next.js | Vite + React + TypeScript: app de una sola página, instalable (PWA) | Se publica como archivos estáticos en Cloudflare Pages, sin adaptadores. Los datos y permisos viven en Supabase, con permisos por fila |
| ADR-04: Vercel Pro | Cloudflare Pages, plan gratuito | Sin costo. Publica sola desde GitHub y da una vista previa por rama |
| ADR-08: acceso con código, sin contraseña | Correo y código de un solo uso, o correo (o usuario) y contraseña. El administrador crea la cuenta con una contraseña temporal y la persona la cambia en su primer acceso | Son solo usuarios internos y algunos no tienen correo. El código llega con la etapa 2 de docs/08 y usa un servicio de correo propio |
| Dos proyectos de Supabase (pruebas y producción) en plan Pro | Un proyecto gratuito: `murlotapp-piloto` | Sin costo durante el piloto. Primero lleva datos inventados y después los reales del piloto |
| Avisos por WhatsApp y correo | Bandeja dentro de la app | WhatsApp y correo llegan después del piloto, sin trámites ni costos mientras se valida |
| Exporte nocturno al Brain | Se mantiene (bloque 4) | Además sirve de respaldo, porque el plan gratuito no incluye las copias diarias del plan Pro |

Lo que no cambia: las reglas de CLAUDE.md, el modelo de datos (04), el diseño Trentera (05), el trabajo sin señal en Centros (D-019) y el esquema `finanzas` separado (ADR-10).

## 2. Límites del plan gratuito

Consultados el 18 de diciembre de 2026; revisarlos antes de crecer.

| Servicio | Límite que importa | Qué significa para el piloto |
|---|---|---|
| Supabase Free | 500 MB de base de datos por proyecto, 1 GB de archivos, 5 GB de salida de datos, 2 proyectos activos | Suficiente para dos centros. Las fotos se comprimen en el celular (unos 200 KB cada una) |
| Supabase Free | El proyecto se pausa tras una semana sin uso | Con captura diaria no pasa. Si se pausa, se reactiva desde el panel de Supabase |
| Cloudflare Pages Free | 500 publicaciones al mes, una a la vez; visitas y tráfico sin límite | Suficiente: cada cambio subido a GitHub es una publicación |

Pasar a Supabase Pro (desde 25 USD al mes) cuando se abra el portal de clientes o se sumen los otros tres centros.

## 3. Cuentas

Las crea una persona de Murlota con oficina@grupomurlota.com. Las contraseñas van a un gestor de contraseñas, nunca a un chat ni a un documento.

| Cuenta | Qué hacer |
|---|---|
| GitHub | Repositorio `grupomurlota/murlotapp` con el paquete inicial subido. Es **público**: nunca lleva llaves, contraseñas ni datos reales |
| Supabase | Organización "Grupo Murlota" (Free) y proyecto `murlotapp-piloto`. Desactivar el registro público. Copiar la URL del proyecto y la llave publicable (*publishable key*) |
| Cloudflare | Cuenta gratuita. Workers & Pages, crear un proyecto de Pages conectado al repositorio |
| Claude Code (claude.ai/code) | Conectar GitHub e instalar la Claude GitHub App en la organización `grupomurlota` |
| Conector de Supabase en Claude (opcional, recomendado) | Permite que Claude Code aplique las migraciones al proyecto piloto sin intervención |

**Llaves:** la llave publicable de Supabase se puede ver en el navegador y está protegida por los permisos por fila; va en las variables de Cloudflare y del entorno de Claude Code. La llave secreta (*secret* o *service_role*) nunca va a Cloudflare, al repositorio, a un chat ni al entorno de Claude Code. Solo la usan las funciones del servidor de Supabase.

## 4. Usuarios del piloto

- **Lista oficial:** la hoja "MurlotApp — Usuarios (piloto)" de esta carpeta: nombre, correo, rol, centro y estado. **No lleva contraseñas.**
- **Alta:** mientras no exista la pantalla de usuarios, el administrador crea la cuenta en Supabase (Authentication, Users, Add user, Create new user, con la confirmación automática) y la persona se registra en la tabla de membresías con su rol y centro. Después se hace desde Mando, Administración, con una función del servidor que solo puede usar el rol `admin_app`.
- **Primer acceso:** la app obliga a cambiar la contraseña temporal (marca `must_change_password` en los metadatos de la cuenta). Mínimo 10 caracteres.
- **Personas sin correo:** se les asigna un usuario como `maria.veranda`. La app lo convierte en `maria.veranda@equipo.grupomurlota.com`; a esa dirección no se envía nada.
- **Contraseña temporal:** se entrega en persona o por WhatsApp directo, nunca en un grupo.
- **Baja:** se desactiva la cuenta y se marca en la hoja; nunca se borra a una persona con registros.
- **Roles:** los de docs/04 (`direccion`, `mvz`, `responsable_centro`, `campo`, `logistica`, `compras`, `comercial`, `administracion`, `formacion`) más `admin_app`, que da de alta usuarios y configura plantillas y umbrales.
- **Verificación en dos pasos** para Dirección y Administración y para quien administra las cuentas (RF-ACC-04): con una app de autenticación. Llega con la etapa 4 de docs/08.

## 5. Alcance del piloto

| Bloque | Qué incluye | Requisitos |
|---|---|---|
| 0. Base | Proyecto, diseño Trentera, PWA, acceso con contraseña, personas, centros, membresías y roles con permisos por fila, pruebas y revisión automática en GitHub | RF-ACC-01 a 03, 05 a 07 |
| 1. Centros y rutinas | Módulos, áreas, parvadas, motor de plantillas, rutinas de fase 1 de Veranda y CDMX, pantalla Hoy con la trentera | RF-CEN-01 a 03 |
| 2. Captura sin señal | Base local, cola de envío, fotos comprimidas, pendientes por enviar, validaciones | RF-CEN-04 a 07 |
| 3. Operación diaria | Parvadas, vacunas, incubación, inventario, vehículos y caja chica (en `finanzas`) | RF-CEN-08 a 14 |
| 4. Mando básico | Red de los dos centros, cumplimiento, alertas por umbral, administración de usuarios y exporte al Brain | RF-CEN-15, RF-MAN |

Fuera del piloto: portal de clientes, avisos por WhatsApp y por correo, y los otros tres centros. El correo se usa solo para los códigos de acceso y las invitaciones (docs/08).

Los umbrales de alerta llevan valores provisionales marcados "por definir con el MVZ" (P-035) y se editan en Administración.

## 6. Instrucción de arranque para Claude Code

Se pega tal cual en una sesión nueva de claude.ai/code sobre el repositorio `grupomurlota/murlotapp`.

```
Eres el equipo de desarrollo de MurlotApp. Trabaja de forma autónoma toda esta sesión: nadie podrá responder preguntas hasta mañana.

1. Lee CLAUDE.md y docs/07-Piloto-Cloudflare-Supabase.md (manda sobre los demás documentos donde se contradigan). Después lee docs/01 a docs/06, docs/backlog.csv y routines/catalogo.csv.

2. Construye el piloto interno para los centros Veranda y CDMX, en este orden y hasta donde alcances:

Bloque 0. Base
- Vite + React + TypeScript + Tailwind + React Router. PWA instalable con vite-plugin-pwa. Fuentes con @fontsource (Bricolage Grotesque, Libre Franklin, Permanent Marker) y los colores Trentera de docs/05.
- Cliente de Supabase con VITE_SUPABASE_URL y VITE_SUPABASE_PUBLISHABLE_KEY (están en el entorno). No uses ni pidas la llave secreta.
- Acceso con correo o usuario y contraseña: si lo escrito no lleva @, añade @equipo.grupomurlota.com. En el primer acceso, obliga a cambiar la contraseña (app_metadata.must_change_password). Sin registro público.
- Migraciones SQL en supabase/migrations: personas, organizaciones, centros, membresías con roles (docs/04 más admin_app), registro de cambios, esquema finanzas separado. Permisos por fila (RLS) en todas las tablas.
- Pruebas: Vitest para la lógica y pruebas de permisos que demuestren que cada rol solo ve y edita lo suyo.
- GitHub Actions con lint, revisión de tipos, pruebas y build. Archivo public/_redirects para que Cloudflare Pages sirva la app de una sola página.

Bloque 1. Centros y rutinas: módulos, áreas, líneas genéticas y parvadas (docs/04). Motor de plantillas de rutina versionadas en JSON. Importa las rutinas de fase 1 que aplican a Veranda y CDMX desde routines/catalogo.csv. Pantalla Hoy con la trentera del día (docs/05).

Bloque 2. Captura sin señal: IndexedDB con Dexie, cola de envío con reintentos, UUID creado en el celular y servidor idempotente, fotos comprimidas en el celular, pantalla de pendientes por enviar, validaciones RF-CEN-04 a RF-CEN-07. Pruebas que simulen pérdida de señal.

Bloque 3. Operación diaria: movimientos de parvada, calendario de vacunación, lotes de incubación, inventario con días de alimento restantes, salidas de vehículos y caja chica en el esquema finanzas (RF-CEN-08 a RF-CEN-14).

Bloque 4. Mando básico: vista de la red con los dos centros, cumplimiento del día y de la semana, alertas por umbral con valores provisionales marcados "por definir con el MVZ" y editables en Administración. Pantalla de Administración de usuarios con una función de Supabase (Edge Function) que solo puede usar el rol admin_app. Deja preparado, sin activar, el exporte nocturno a Google Sheets.

3. Base de datos:
- Si el conector de Supabase está disponible en esta sesión, aplica las migraciones al proyecto murlotapp-piloto, carga datos inventados (supabase/seed) y comprueba los permisos con consultas reales por rol. No crees cuentas de personas reales.
- Si no está disponible, deja las migraciones listas y escribe supabase/APLICAR.md con los pasos para pegarlas en el SQL Editor de Supabase.

4. Forma de trabajar:
- Trabaja en una sola rama. Al terminar cada bloque: build, lint y pruebas en verde, un commit "Bloque N: ..." y súbela (push). Abre un pull request hacia main si puedes.
- No te detengas a preguntar. Si algo no está definido, elige la opción más sencilla y fácil de cambiar, márcala en el código con "SUPUESTO:" y anótala en docs/AVANCE.md.
- Al terminar cada bloque, actualiza docs/AVANCE.md: qué quedó, cómo probarlo, supuestos, preguntas para Murlota y siguiente paso.
- Respeta las reglas de CLAUDE.md: ninguna cifra de facturación, crédito o utilidad; datos de prueba inventados; textos en español de México, de "tú" en Centros; ninguna llave en el repositorio.
- Si se te acaba el contexto, deja el avance en docs/AVANCE.md y sigue desde ahí.

5. Al final, escribe al inicio de docs/AVANCE.md un resumen para Jorge con lo que debe hacer por la mañana: publicar en Cloudflare Pages, crear su usuario administrador, aplicar las migraciones si no se aplicaron y probar en el celular.
```

## 7. Si la sesión se detiene

Abrir la sesión en claude.ai/code y escribir: "Continúa con el siguiente bloque según docs/AVANCE.md, con las mismas reglas." Si se cerró, abrir una sesión nueva sobre el mismo repositorio y la misma rama con esa frase.

## 8. Después de la primera noche

1. Leer docs/AVANCE.md en GitHub y revisar el pull request.
2. Publicar en Cloudflare Pages: Workers & Pages, crear, Pages, conectar con GitHub, elegir `murlotapp`. Comando de build `npm run build`, carpeta de salida `dist`. Variables: `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`. Cada rama da una dirección de vista previa.
3. Si las migraciones no se aplicaron, seguir supabase/APLICAR.md.
4. Crear la cuenta de administrador de Jorge en Supabase y su membresía `admin_app`, como explique docs/AVANCE.md.
5. Abrir la dirección en el celular, instalar la app y probar una rutina sin señal (modo avión).
6. Dar de alta a las personas de la hoja de usuarios y empezar el piloto en Veranda y CDMX.
