# MurlotApp · Guía de ejecución con Claude Code

**Estado:** v0.1 · **Fecha:** 18 de diciembre de 2026 · **Para:** Jorge y quien construya MurlotApp

## 1. Qué se hace dónde

| Trabajo | Dónde | Por qué |
|---|---|---|
| Documentos del proyecto (PRD, arquitectura, diseño, requisitos, backlog) | Claude, en este proyecto, guardados en el Brain | Es trabajo de redacción y decisión; el Brain es la fuente de verdad |
| Prototipo clicable para validar pantallas | Claude, como diseño interactivo | Se valida antes de programar y se itera rápido |
| Código de la app, base de datos, pruebas y publicación | **Claude Code**, sobre un repositorio de GitHub de la empresa | Necesita un repositorio permanente, ejecutar la app, correr pruebas y desplegar |
| Cuentas, pagos, dominios y permisos | Personas de Murlota | Son decisiones y datos de la empresa |

## 2. Cuentas que hay que preparar (una vez)

Todas con correos de la empresa (por ejemplo oficina@grupomurlota.com), nunca personales, y con las contraseñas en un gestor de contraseñas.

| Cuenta | Para qué | Notas |
|---|---|---|
| GitHub (organización "grupomurlota") | Guardar el código | Crear el repositorio privado `murlotapp` con un README |
| Claude con Claude Code | Construir la app | Planes Pro, Max, Team o Enterprise (con asiento que incluya Claude Code) |
| Supabase | Base de datos, acceso y archivos | Dos proyectos: `murlotapp-pruebas` y `murlotapp-produccion`. Pro al salir a producción |
| Vercel | Publicar la app | Conectar al repositorio de GitHub; plan Pro para uso comercial |
| Dominio grupomurlota.com | Dirección `app.grupomurlota.com` | Quien administre el dominio agrega los registros DNS (P-020) |
| Resend (o similar) | Correos de la app | Verificar el dominio de envío con registros DNS |
| Meta Business y WhatsApp Business Platform | Avisos por WhatsApp | Verificar la empresa, registrar un número dedicado y aprobar plantillas. Puede tardar días: iniciar pronto |
| Google Cloud (proyecto "murlotapp") | Cuenta de servicio para leer la biblioteca y escribir exportes en el Brain | Compartir con esa cuenta solo las carpetas necesarias |

## 3. Dos maneras de usar Claude Code

### Opción A. En el navegador, sin instalar nada (recomendada para empezar)

1. Entrar a **claude.ai/code** con la cuenta de Claude.
2. Conectar GitHub cuando lo pida. En planes Team o Enterprise, un administrador de la organización de Claude debe activar antes el conector de GitHub.
3. Instalar la **Claude GitHub App** en la organización "grupomurlota" para que Claude pueda trabajar en el repositorio privado.
4. Usar el entorno **Default**: tiene acceso a los registros de paquetes (npm), suficiente para construir. Las llaves de Supabase de pruebas se agregan como variables del entorno.
5. Elegir el repositorio `murlotapp`, escribir la tarea y enviar. Claude trabaja en una rama y la sube; se revisa el cambio y se crea el pull request.
6. Vercel publica una vista previa de cada pull request; al unirlo a la rama principal, publica la versión real.

### Opción B. En la computadora (para trabajo con la app corriendo en local)

Instalar desde una terminal:

- macOS, Linux o WSL: `curl -fsSL https://claude.ai/install.sh | bash`
- Windows PowerShell: `irm https://claude.ai/install.ps1 | iex`
- También está la app de escritorio de Claude, pestaña **Code**.

Después:

```
git clone https://github.com/grupomurlota/murlotapp.git
cd murlotapp
claude
```

Claude Code lee el archivo `CLAUDE.md` del repositorio al iniciar cada sesión.

**Conectar Supabase a Claude Code (opcional, útil):** Supabase tiene un servidor MCP oficial. Desde la carpeta del proyecto:

```
claude mcp add --scope project --transport http supabase "https://mcp.supabase.com/mcp"
```

Luego, dentro de Claude Code, escribir `/mcp`, elegir supabase y autorizar en el navegador. Conéctalo solo al proyecto de pruebas y, si se puede, en modo de solo lectura para producción.

## 4. Preparar el repositorio (primer día)

1. Crear el repositorio privado `grupomurlota/murlotapp` con un README.
2. Subir el **paquete inicial** que acompaña esta guía: `CLAUDE.md` y la carpeta `docs/` con estos documentos en Markdown.
3. Conectar el repositorio a Vercel y a los dos proyectos de Supabase.
4. Proteger la rama principal: nada entra sin pull request y pruebas en verde.

## 5. Contenido del archivo CLAUDE.md

El texto completo está en el archivo `CLAUDE.md` del paquete inicial. Resume:

- Qué es MurlotApp y dónde están los documentos (`docs/`).
- Las reglas que no se rompen: sin cifras de facturación fuera de finanzas, textos según el FAQ, permisos por fila en cada tabla, nunca secretos en el código, datos de prueba inventados.
- La tecnología elegida y la estructura de carpetas.
- La definición de "terminado": pruebas, revisión de permisos, funciona sin señal cuando aplica, textos en español de México, diseño Trentera.

## 6. Plan de construcción y qué pedirle a Claude Code

**Para el piloto, las cuentas, el alcance y la instrucción de arranque vigentes están en 07 Piloto en Cloudflare y Supabase (D-021).** Cada bloque dura aproximadamente una semana. Al final de cada uno, alguien del equipo prueba en su celular y se anotan los cambios.

| Bloque | Objetivo | Instrucción para Claude Code (copiar y pegar) | Lo valida |
|---|---|---|---|
| 0. Base | Proyecto listo para construir | "Lee CLAUDE.md y docs/. Crea el proyecto Next.js con TypeScript y Tailwind usando los colores y fuentes del diseño Trentera (docs/05). Configura Supabase (pruebas), acceso por código de correo, la tabla de personas, organizaciones y membresías con permisos por fila, pruebas automáticas y GitHub Actions. Haz que la app sea instalable como PWA. Abre un pull request con lo hecho y lo que falta." | Jorge |
| 1. Centros y rutinas | Ver la pantalla Hoy con rutinas reales | "Implementa centros, módulos, áreas, líneas genéticas y parvadas (docs/04). Crea el motor de plantillas de rutina e importa las rutinas de fase 1 de routines/catalogo.csv. Construye la pantalla Hoy con la trentera del día (docs/05)." | Responsable de Veranda |
| 2. Captura sin señal | Capturar sin conexión con fotos | "Implementa la captura de rutinas con base local IndexedDB, cola de envío con reintentos, identificadores creados en el celular, fotos comprimidas y la pantalla de pendientes por enviar. Agrega las validaciones de docs/02 (RF-CEN-04 a RF-CEN-07). Escribe pruebas que simulen pérdida de señal." | Personal de campo de Veranda y CDMX |
| 3. Parvadas, vacunas e inventario | Operación diaria completa | "Implementa movimientos de parvada, calendario de vacunación con avisos, lotes de incubación, inventario con días de alimento restantes, salidas de vehículos y caja chica en el esquema finanzas con sus permisos (RF-CEN-08 a RF-CEN-14)." | MVZ y responsables |
| 4. Informe semanal y Mando | La dirección ve la red | "Genera el informe semanal del sábado (RF-CEN-15), el mapa de la red, la trentera del mes, los indicadores de docs/04 sección 9, las alertas por umbral y el exporte nocturno a Google Sheets del Brain con una cuenta de servicio." | Dirección |
| 5. Piloto | Usar en serio en Veranda y CDMX | "Corrige lo anotado en el piloto (lista adjunta). Revisa rendimiento en un Android de gama de entrada y la accesibilidad de las pantallas de captura." | Responsables y dirección |
| 6 a 9. Portal | Clientes en la app | Un bloque para acceso de clientes y biblioteca; otro para incidencias con avisos por WhatsApp; otro para solicitudes y catálogo; otro para las vistas de empresa, programa y socio (RF-POR). | Comercial y clientes piloto |

Consejos para trabajar con Claude Code:

- Una tarea por sesión y un pull request por tarea.
- Pedir primero un plan ("modo plan") en los bloques grandes y aprobarlo antes de que escriba código.
- Pegar los errores tal cual aparecen.
- Cuando cambie una decisión, actualizar el documento en el Brain y su copia en `docs/`, y avisarlo en la siguiente sesión.

## 7. Seguridad mientras se construye

- Las llaves (Supabase, WhatsApp, correo, Google) se guardan como variables de entorno en Vercel, Supabase y el entorno de Claude Code; nunca se pegan en un chat ni se suben al repositorio.
- Las pruebas usan datos inventados. Los datos reales de centros y clientes solo viven en el proyecto de producción.
- El conector de Supabase en Claude Code va al proyecto de pruebas; a producción, solo lectura y solo cuando haga falta.

## 8. Lista para arrancar

- [ ] Responsable de producto y presupuesto mensual aprobados
- [ ] Repositorio `grupomurlota/murlotapp` creado con el paquete inicial
- [ ] Claude Code funcionando (navegador o computadora) con acceso al repositorio
- [ ] Proyectos de Supabase (pruebas y producción) y Vercel conectados
- [ ] Dominio `app.grupomurlota.com` apuntando a Vercel
- [ ] Trámite de WhatsApp Business iniciado
- [ ] Prototipo validado con Veranda, CDMX y tres clientes
- [ ] Umbrales de alerta definidos por el MVZ
