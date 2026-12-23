# MurlotApp · Léeme primero

**Estado:** fase 0, definición · **Fecha:** 18 de diciembre de 2026 · **Responsable de producto:** Jorge

MurlotApp es la aplicación de Grupo Murlota para operar la red. Es una sola app web, instalable en el celular, con tres espacios: **Centros** (rutinas de cada CIIDENNA, aunque no haya señal), **Mando** (la red completa para la dirección) y **Portal** (manuales, incidencias y solicitudes para productores, empresas, gobiernos, fundaciones y socios).

## Decisiones tomadas (18 de diciembre de 2026)

| ID | Decisión |
|---|---|
| D-017 | MurlotApp se construye como app web propia con Claude Code, sobre un repositorio de GitHub de la empresa y una base de datos estándar (PostgreSQL). El portal de clientes no se hace como artefacto de Claude porque los clientes externos no podrían guardar datos de forma segura. |
| D-018 | El portal incluye desde su primera versión a cuatro tipos de cliente: productores con granja Murlota, empresas que compran huevo, gobiernos y fundaciones, y socios de CIIDENNA. |
| D-019 | El espacio Centros funciona sin conexión: se captura con el celular aunque la señal sea intermitente y se envía al volver. |
| D-020 | Los avisos llegan por WhatsApp y por correo, además de la bandeja de la app. |
| D-021 | El piloto interno (Veranda y CDMX) se publica en Cloudflare Pages con Supabase gratuito, como app Vite + React, con usuarios internos de correo y contraseña. Ver 07. |

## Documentos del proyecto

| # | Documento | Para qué sirve |
|---|---|---|
| 01 | PRD | Qué es, para quién, objetivos, alcance, fases, reglas y riesgos |
| 02 | Requisitos funcionales y no funcionales | Cada requisito con su ID, prioridad y fase; matriz de permisos por rol |
| 03 | Arquitectura técnica | Tecnología, decisiones de arquitectura (ADR), flujos, seguridad, conexión con el Brain y costos |
| 04 | Modelo de datos | Tablas y vistas en lenguaje sencillo |
| 05 | Diseño UX/UI | Navegación, pantallas clave, flujos y cómo se aplica la dirección Trentera |
| 06 | Guía de ejecución con Claude Code | Cuentas a preparar, cómo usar Claude Code, plan por bloques e instrucciones para copiar y pegar |
| 07 | Piloto en Cloudflare y Supabase | Qué cambia para el piloto (D-021), cuentas, usuarios, alcance e instrucción de arranque para Claude Code |
| 08 | Diseño del acceso, las cuentas y el recorrido inicial | Cómo se entra, quién administra cuentas y cómo aprende una persona nueva. En esos temas manda sobre los demás documentos |
| Hoja | Usuarios (piloto) | Quién tiene acceso, con qué rol y centro. Sin contraseñas |
| Hoja | Catálogo de rutinas por centro | Las 25 rutinas que la app convierte en formularios |
| Hoja | Backlog | 46 historias de usuario con criterios de aceptación, prioridad, fase y bloque |
| Archivo | Paquete inicial del repositorio (zip) | CLAUDE.md, documentos en Markdown y catálogo en CSV para subir al repositorio el primer día |

## Cómo leerlos

- **Dirección:** PRD (secciones 1, 3, 7 y 8) y Arquitectura (sección 8, costos).
- **Responsables de centro y MVZ:** Catálogo de rutinas y Diseño (pantallas del espacio Centros). Su validación es necesaria antes de construir.
- **Comercial:** PRD (portal) y Requisitos (sección 4).
- **Quien construya:** todo, empezando por la Guía de ejecución.

## Siguientes pasos

1. Responder las preguntas abiertas del PRD (P-027 a P-035 en la hoja Preguntas abiertas).
2. Validar el Catálogo de rutinas con Veranda, CDMX y el MVZ.
3. Hacer y probar el prototipo clicable de las pantallas clave.
4. Preparar las cuentas de la sección 2 de la Guía de ejecución e iniciar el trámite de WhatsApp Business.
5. Crear el repositorio, subir el paquete inicial y arrancar el bloque 0 con Claude Code.
