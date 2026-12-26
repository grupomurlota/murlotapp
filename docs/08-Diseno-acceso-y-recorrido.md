# MurlotApp · Diseño del acceso, las cuentas y el recorrido inicial

**Estado:** aprobado el 23 de diciembre de 2026. Etapa 1 publicada; de la etapa 5, el recorrido de Centros y de Mando, la Ayuda y la instalación; siguen las etapas 2 a 4 · **Fecha:** 23 de diciembre de 2026 · **Base:** PRD v0.2, secciones 5.5 y 5.6 · **Cubre:** RF-ACC-01, 04 a 06 y 08 a 13

En acceso y cuentas, este documento manda sobre los demás. Es un resumen: el detalle de las etapas 2 a 5 y las tareas de Murlota están en la versión completa, que va en el Brain.

## 1. Qué se busca

- Que cada persona entre con su correo y un código, o con su contraseña, y que recupere el acceso sin esperar a nadie.
- Que solo entre quien fue invitado, con el rol y el centro correctos, y que quede registro de quién dio cada permiso.
- Que una persona nueva sepa usar la app en su primer día.

Tres cosas no deben pasar nunca: perder capturas sin enviar, dejar a alguien de campo sin poder trabajar por falta de señal, o que Dirección se quede fuera de su propia app.

## 2. Decisiones

| Tema | Decisión |
|---|---|
| Entrar | Código o contraseña (elegido por Murlota el 23 de diciembre de 2026). Los roles reservados sumarán un segundo paso |
| Contraseña olvidada | Se usará la misma entrada con código, y de ahí a «Crea tu contraseña nueva» |
| Invitaciones | Tabla propia, con vencimiento de 7 días |
| Reglas de acceso | Se exigen en la base de datos, no solo en la pantalla |
| Recorrido | Componente propio y pequeño, de 5 pasos como máximo |

## 3. Etapa 1: lo que se corrigió

Se encontró al preparar este diseño, y cada punto tiene una prueba automática.

1. **Cambiar un rol borraba los demás.** La pantalla ahora carga, muestra y guarda todos los roles y centros de la persona.
2. **Un cambio de rol podía quedar a medias.** `guardar_membresias()` revisa primero todos los permisos y aplica todo o nada.
3. **Un cambio podía decir que funcionó sin hacerlo.** Si algo no se pudo cambiar, la app lo dice.
4. **Quien administraba podía desactivar a Dirección.** Las cuentas con un rol reservado solo las cambia Dirección de toda la red que también administre cuentas.
5. **Un administrador limitado a un centro podía crear cuentas para toda la red.** `admin_app` siempre es de toda la red.
6. **La contraseña temporal solo se exigía en la pantalla y no vencía.** Mientras no se cambie, la base no reconoce ningún rol, y vence a los 7 días.
7. **«Salir» cerraba la sesión sin avisar.** Ahora dice qué falta por enviar y ofrece enviarlo.
8. **En un celular compartido, un envío podía quedar a nombre de la siguiente persona.** Cada envío sale solo con la sesión de quien capturó, y la base también lo revisa.
9. **Una persona desactivada podía seguir viendo sus propias fotos un tiempo.** La base exige una cuenta activa.
10. **El comprobante de caja chica sin enviar se borraba del celular a los 7 días.** Se conserva hasta que el movimiento se envía.

Reglas que quedaron:

- **Roles reservados:** `direccion`, `administracion` y `admin_app`. Nadie cambia su propia cuenta. Quien cambia una cuenta reservada debe conservar `direccion` y `admin_app` de toda la red, sin fecha de fin; así siempre queda alguien que administre.
- **Las mismas reglas valen al escribir directo en las tablas**, no solo desde la app.
- **Una cuenta en pausa no pierde nada.** Con la cuenta desactivada o con una contraseña temporal, la app no reemplaza lo guardado en el celular y las capturas quedan pendientes. Los envíos quedan pendientes y la app los reintenta sola.

| Entrega | Qué trajo | Estado |
|---|---|---|
| A | Conservar el comprobante de caja chica | Publicada el 22 de diciembre de 2026 |
| B | Migración 0011, función `admin-usuarios` y la app que las usa | Publicada el 22 de diciembre de 2026 |
| C | Migraciones 0012 y 0013: las mismas reglas dentro de la base | Aplicadas el 22 de diciembre de 2026 |

Las funciones están en [docs/04, sección 1.1](04-Modelo-de-datos.md#11-reglas-de-cuentas-y-envíos) y los pasos para aplicarlas en [supabase/APLICAR.md, sección 11](../supabase/APLICAR.md#11-acceso-y-cuentas-0011-a-0013).

## 4. Etapa 2: código y contraseña

- Entrar con un código de 6 dígitos enviado al correo, o con contraseña.
- «¿Olvidaste tu contraseña?» con el mismo código.
- Correos en español, enviados por una función propia.
- Quien no tiene correo entrará con usuario y contraseña, y un administrador le dará una temporal si la olvida.

## 5. Etapa 3: cuentas

- Invitar con uno o más roles y centros, con una vista previa de qué podrá ver y hacer la persona.
- Invitaciones que vencen, se reenvían o se cancelan.
- Cerrar a distancia las sesiones de una persona.
- Historial de cada cuenta: quién la creó, quién cambió sus roles y quién la desactivó.

## 6. Etapa 4: segundo paso

- Una app de autenticación para Dirección, Administración y quien administra cuentas.
- El segundo paso no detendrá la captura en los centros.

## 7. Etapa 5: recorrido y ayuda

- **Recorrido.** La primera vez que alguien abre Hoy o Red, de 2 a 5 pasos, según su rol, señalan las partes de esa pantalla. Se salta con un toque, se repite desde Ayuda y en Centros funciona sin señal. No crea capturas ni cambia de pantalla.
- **Cuándo no sale.** Durante una captura, con la cuenta en pausa o si la persona ya empezó a usar la pantalla. Si la app se cierra a la mitad, sigue en el mismo paso.
- **Lo visto es de cada persona,** también en un celular compartido.
- **La primera foto.** Una indicación breve aparece la primera vez que una rutina pide foto.
- **Ayuda,** en Más y en el menú del Mando: repetir el recorrido, dudas por pantalla según el rol e instalar la app. Abre sin señal.
- **Instalar la app,** en Ayuda y en Entrar: con un botón donde el navegador lo permite, y con pasos en los demás; los de iPhone llevan dibujos.
- **En iPhone, los pasos para instalar no salen si hay algo por enviar:** lo guardado en Safari no pasa a la app instalada. Primero se envía. Si solo hay capturas a medias, la app avisa y deja ver los pasos.
- Quien solo administra cuentas ve el recorrido de Red.

## 8. Cuentas de clientes

- **Quién las crea:** quien administra la app, en Mando → Clientes, en la ficha de cada cliente. Pide correo completo, que no sea del equipo, y un aviso de privacidad publicado. No se manda correo: la contraseña temporal se ve una vez y se entrega en persona.
- **Dos roles:** administrador y usuario de su organización. Nunca llevan centro. Los dos ven lo mismo y pueden reportar y pedir; solo el administrador ve los montos de una cotización y la acepta.
- **Alguien con varias organizaciones** usa la misma cuenta y cambia entre ellas en Cuenta. Quitarlo de una le pone fecha de fin; no borra nada ni cambia las demás.
- **El centro de un socio** no va en su cuenta: es el dato «Socio» del centro, y solo lo cambia Dirección.
- **Un rol interno manda:** quien es del equipo entra a Centros o a Mando, no al portal.
- **Primera entrada:** cambia su contraseña, acepta el aviso de privacidad y llega a su inicio. Cada versión nueva del aviso se acepta otra vez.
- **«Usted» para clientes y «tú» para el equipo,** también con contraseña temporal o cuenta desactivada. Si la base no contesta quién es, el texto va sin ninguno de los dos. Tampoco lo llevan Entrar ni las pantallas de error, que usan los dos.
- **Recorrido y Ayuda del portal:** la primera vez que abre Inicio, de 4 a 5 pasos según el tipo de cliente señalan las secciones y la Ayuda, con las mismas reglas de la sección 7. La Ayuda se abre desde Inicio: repetir el recorrido, dudas según el tipo de cliente e instalar la app.
- **Sin señal** el portal abre con lo último que se supo; con señal, la respuesta nueva manda. Los documentos que la persona guardó se leen sin señal, y Mi granja enseña lo último que se vio, con su fecha. Al cerrarse el portal, eso se borra en cuanto la app se abre con señal. Un reporte sin enviar se queda en el celular, también si se cierra el portal o la sesión vence sola; se borra si la organización deja de ser suya. Al salir se borra todo lo guardado en ese celular; si hay un reporte sin enviar, antes se dice.
- **Portal cerrado:** la pantalla vale para quien nunca ha entrado y para quien ya lo usaba, y dice a dónde llamar si Dirección puso un teléfono.
- **Con varias organizaciones** se cambia de una a otra desde el nombre, arriba. Inicio y Cuenta dicen cuál de las otras tiene avisos nuevos.
- **La pantalla Entrar** es la misma para todos. Dice a quién pedirle otra contraseña: el equipo, a quien administra la app; los clientes, a su contacto en Grupo Murlota.

## 9. Orden de construcción

| Etapa | Incluye |
|---|---|
| 1. Corregir | Sección 3 |
| 2. Código y contraseña | Sección 4 |
| 3. Cuentas | Sección 5 |
| 4. Segundo paso | Sección 6 |
| 5. Recorrido y ayuda | Sección 7 |

Las cuentas de clientes (sección 8) van con el portal, aparte de estas etapas.

Cada etapa se publica por separado, con pruebas y una rama propia. El personal entra cuando las cinco estén publicadas, para que todos tengan recorrido desde su primer día.

Cada etapa que cambia permisos se publica en tres pasos: primero una migración que solo agrega funciones y tablas; después la app que las usa, y se espera a que los celulares se actualicen; al final, la migración que aplica las restricciones.
