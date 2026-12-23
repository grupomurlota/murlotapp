# MurlotApp

App web progresiva (PWA) de Grupo Murlota para operar su red de centros avícolas CIIDENNA y atender a sus clientes. Tres espacios en una sola app:

- **Centros**: cada CIIDENNA captura sus rutinas diarias (bitácoras, vacunas, inventario, vehículos, acopio, caja chica), aunque no haya señal.
- **Mando**: la dirección ve la red, indicadores, alertas, incidencias y solicitudes.
- **Portal**: productores, empresas, gobiernos, fundaciones y socios consultan manuales, abren incidencias y hacen solicitudes.

## Documentos (leer antes de cambiar algo grande)

- `docs/01-PRD.md`: qué y para quién, fases, reglas de negocio
- `docs/02-Requisitos.md`: requisitos con ID (RF-…, RNF-…) y matriz de permisos
- `docs/03-Arquitectura.md`: decisiones (ADR-01 a ADR-11), componentes, flujos
- `docs/04-Modelo-de-datos.md`: tablas y vistas
- `docs/05-Diseno-UX-UI.md`: navegación, pantallas, diseño Trentera
- `docs/06-Guia-ejecucion-Claude-Code.md`: plan por bloques
- `docs/07-Piloto-Cloudflare-Supabase.md`: **manda en el piloto** donde contradiga a 03 y 06
- `docs/08-Diseno-acceso-y-recorrido.md`: acceso, cuentas y recorrido inicial; **manda en esos temas** sobre los demás documentos
- `docs/AVANCE.md`: estado del trabajo, supuestos y preguntas (lo mantiene Claude Code)
- `routines/catalogo.csv`: plantillas de rutinas por centro

La fuente de verdad de estos documentos es el Brain de Murlota en Google Drive (carpeta 11_ESTRATEGIA_Y_PROYECTOS/MurlotApp). Si un cambio contradice un documento, avisa y propón actualizarlo; no lo ignores.

## Reglas que no se rompen

1. **Facturación y finanzas:** ninguna cifra de facturación, crédito o utilidad en código, datos de prueba, registros o exportes generales. Caja chica, cotizaciones y costos viven en el esquema `finanzas`, que solo leen los roles `direccion` y `administracion`.
2. **Textos para clientes:** nunca prometer producción, rentabilidad, sobrevivencia de las aves, compra de todo el huevo ni financiamiento. No usar "orgánico". Los precios al productor son restringidos.
3. **Permisos por fila (RLS) en todas las tablas**, con pruebas que demuestren que un rol no ve lo que no le toca. La pantalla nunca es la única barrera.
4. **Secretos:** nunca en el código ni en el repositorio. Solo en variables de entorno. La llave de servicio de Supabase solo en el servidor.
5. **Datos de prueba inventados.** Nunca copies datos reales de centros, clientes o personas al repositorio.
6. **Sin conexión en el espacio Centros:** toda captura debe guardarse en el celular, enviarse sola al volver la señal y no duplicarse (identificador UUID creado en el cliente, servidor idempotente).
7. **Idioma:** español de México. Portal con "usted"; Centros con "tú".

## Tecnología (piloto, D-021: ver docs/07)

- Vite + React + TypeScript + Tailwind CSS + React Router: app de una sola página, instalable (PWA con vite-plugin-pwa)
- Supabase (plan gratuito, proyecto `murlotapp-piloto`): PostgreSQL con RLS, acceso con correo o usuario y contraseña, Storage, Edge Functions
- Sin conexión: service worker + IndexedDB (Dexie) + cola de envío con reintentos
- Hosting: Vercel (`vercel.json`: build `npm run build`, salida `dist`, rutas de la app de una sola página). Decidido el 23 de diciembre de 2026; antes Cloudflare Pages (`public/_redirects` sigue sirviendo si se regresa)
- Variables: `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`. La llave secreta de Supabase solo en Edge Functions
- Después del piloto: avisos por WhatsApp Cloud API y correo; exporte nocturno al Brain con cuenta de servicio de Google (bloque 4 lo deja preparado)

## Diseño (Trentera, aspecto Costal; detalle en docs/05 §3)

- Fondo costal `#FBFBF8`, texto tinta `#14202A`, secundario `#4A555E`; pulpa `#D8D3C9` solo para la charola y su sección, los botones − y + del número, el fondo de una foto y el tinte al tocar un renglón, opción o botón secundario
- Títulos y cifras en Bricolage Grotesque 800, color noche `#0B3A5B`; interfaz en Libre Franklin (mínimo 16 px; 18 px en captura)
- Botón principal yema `#F2B32A` con texto y borde de 2 px `#2A1D00`, **uno por pantalla**; secundario con borde noche. "Pendiente" es neutro, no amarillo
- Enlaces `#00679E` sobre costal y noche sobre pulpa; error `#C8382A` y éxito `#22783F` solo sobre costal o blanco
- Azul Murlota `#0090D8` para sello, mapa, gráficas y fondos grandes; granate reservado para la Asociación Civil (no se usa en la app)
- Colores de huevo `#B8CC9E` `#9CCFD3` `#EDE6DA` `#7A4B32` solo pintan huevos
- Esquinas rectas (6 px en campos, 12 px en charolas), sin sombras ni degradados; renglones con líneas en lugar de tarjetas repetidas
- Permanent Marker solo en listas vacías y celebraciones, una por pantalla
- Zonas táctiles de 48 px (56 px en captura); WCAG 2.2 AA; el color nunca va solo
- Recurso propio: la trentera (charola de 30 huevos) como indicador de cumplimiento

## Estructura

```
src/features/centros  src/features/mando  src/features/admin  src/features/acceso
src/components/  src/lib/offline/  src/lib/routines/  src/lib/supabase/
supabase/migrations/  supabase/functions/  supabase/seed/  supabase/tests/
routines/  tests/  docs/  public/
```

## Usuarios del piloto

- Solo personal interno. Las cuentas las crea el rol `admin_app`; no hay registro público.
- Si el usuario escribe algo sin @, se completa con `@equipo.grupomurlota.com`.
- Primer acceso: cambio obligatorio de contraseña (`app_metadata.must_change_password`).
- Nunca guardes contraseñas en el repositorio, en datos de prueba ni en hojas de cálculo.

## Cómo trabajar

- Una tarea por rama y un pull request por tarea, con descripción de qué cambió y qué requisito (RF-…) cubre. En sesiones autónomas largas, una rama con un commit por bloque.
- Al terminar cada bloque o sesión, actualiza `docs/AVANCE.md`. Marca en el código con `SUPUESTO:` lo que decidiste sin confirmación.
- Para bloques grandes, primero un plan; espera aprobación antes de escribir código.
- Cada cambio de base de datos es una migración SQL nueva; nunca edites una migración ya aplicada.
- Definición de terminado: pruebas en verde (incluidas las de permisos), funciona sin señal si es del espacio Centros, textos en español de México, accesible, revisado en un celular de gama de entrada.
