import { ROLES_ABASTO, ROLES_AVISOS, ROLES_CAMBIAN_ABASTO, ROLES_CAMBIAN_PENDIENTES_RED, ROLES_CATALOGOS, ROLES_PENDIENTES_RED, ROLES_REPORTES, ROLES_VEN_INSUMOS, ROLES_VEN_UMBRALES, tieneAlgunRol, type Espacio, type RolApp } from '../../lib/supabase/roles'
import { ROLES_DATOS_POR_REVISAR, ROLES_FIRMAN_INFORME, ROLES_INVENTARIO, ROLES_VEN_INFORME, ROLES_VISITAS } from '../centros/permisosCentros'
import { ROLES_ATIENDEN } from '../mando/atencion'

/**
 * Dudas de Ayuda, por pantalla. Van dentro de la app para leerse sin señal. Si cambia lo que dice o
 * dibuja una pantalla, se cambia aquí su respuesta.
 */
export interface TemaAyuda {
  id: string
  espacio: Espacio
  /** Nombre de la pantalla, como se lee en la app. */
  pantalla: string
  /** Quién la ve; sin roles, todos los de ese espacio. */
  roles?: readonly RolApp[]
  pregunta: string
  respuesta: string
}

/** Agregan pendientes en Centros. SUPUESTO: Formación no los ve. */
const ROLES_PENDIENTES_CENTRO: readonly RolApp[] = ['responsable_centro', 'campo', 'logistica']

const OLVIDE_MI_CONTRASENA = {
  pantalla: 'Tu cuenta',
  pregunta: 'Olvidé mi contraseña',
  respuesta: 'Pide una contraseña temporal a quien administra la app.',
}

export const TEMAS_AYUDA: TemaAyuda[] = [
  // Centros
  {
    id: 'hoy-huevos',
    espacio: 'centros',
    pantalla: 'Hoy',
    pregunta: '¿Qué significa cada huevo?',
    respuesta:
      'Hueco punteado: falta. A la mitad: la empezaste. Con flecha: está guardada en tu celular y espera señal. Con tache: no se pudo enviar, ábrela para ver qué falta. Con palomita: ya se envió. Café con signo: se envió con un aviso.',
  },
  {
    id: 'hoy-falta-rutina',
    espacio: 'centros',
    pantalla: 'Hoy',
    pregunta: 'No me aparece una rutina',
    respuesta: 'Hoy muestra lo que le toca a tu rol en tu centro. Si falta algo, avisa a tu responsable.',
  },
  {
    id: 'avisos-campana',
    espacio: 'centros',
    pantalla: 'Avisos',
    roles: ROLES_AVISOS.centros,
    pregunta: '¿Qué es la campana?',
    respuesta:
      'Dice cuántos avisos nuevos tienes: alertas, pendientes que te tocan, cambios en los que anotaste, casos y solicitudes de clientes, entregas por registrar y otros, según tu rol. Tócala para verlos y toca uno para ir a su pantalla. Al verlos quedan como vistos. Sin señal ves la última lista que se descargó.',
  },
  {
    id: 'capturar-sin-hora',
    espacio: 'centros',
    pantalla: 'Capturar',
    pregunta: '¿Dónde registro algo que no tiene hora?',
    respuesta: 'En Capturar. Elige lo que pasó y la app te pregunta paso por paso.',
  },
  {
    id: 'capturar-foto',
    espacio: 'centros',
    pantalla: 'Capturar',
    pregunta: 'No puedo tomar la foto',
    respuesta:
      'Si tu celular pregunta si permites usar la cámara, toca «Permitir» y vuelve a tocar «Tomar foto». Si la app dice «No pudimos usar esta foto», tómala otra vez con la cámara.',
  },
  {
    id: 'inventario-contar',
    espacio: 'centros',
    pantalla: 'Inventario',
    roles: ROLES_INVENTARIO,
    pregunta: '¿Cómo cuento la bodega?',
    respuesta:
      'Después de dar de comer, abre Inventario y toca «Hacer conteo». Anota lo que hay de cada producto: si no queda nada, pon 0; si no lo contaste, déjalo vacío. Se guarda solo en tu celular y puedes terminarlo después.',
  },
  {
    id: 'inventario-esperado',
    espacio: 'centros',
    pantalla: 'Inventario',
    roles: ROLES_INVENTARIO,
    pregunta: '¿Qué es «La app esperaba…»?',
    respuesta:
      'Es el conteo anterior más lo que entró, menos lo que salió y el alimento servido. Si no coincide, revisa si faltó registrar algo; si no, envía lo que contaste. No sale cuando falta algún dato para calcularlo, como la bitácora de hoy.',
  },
  {
    id: 'inventario-producto',
    espacio: 'centros',
    pantalla: 'Inventario',
    roles: ROLES_INVENTARIO,
    pregunta: 'Mi producto no está en la lista',
    respuesta: 'Elige «Otro» y escribe su nombre. Se guarda igual. Avisa a Compras para que lo ligue a un producto de la lista.',
  },
  {
    id: 'pendientes-avisar',
    espacio: 'centros',
    pantalla: 'Pendientes del centro',
    roles: ROLES_PENDIENTES_CENTRO,
    pregunta: '¿Cómo aviso que falta algo?',
    respuesta:
      'En Más, abre «Pendientes del centro» y toca «Agregar pendiente». Di qué falta, qué hay que enviar o qué hay que arreglar; puedes poner una foto. También funciona sin señal. El aviso solo se ve dentro de la app: si es urgente, además llama.',
  },
  {
    id: 'pendientes-o-por-enviar',
    espacio: 'centros',
    pantalla: 'Pendientes del centro',
    roles: ROLES_PENDIENTES_CENTRO,
    pregunta: '¿Es lo mismo que «Por enviar»?',
    respuesta: 'No. Pendientes del centro es lo que falta resolver en tu centro. Por enviar es lo que está guardado en tu celular y espera señal.',
  },
  {
    id: 'datos-por-revisar',
    espacio: 'centros',
    pantalla: 'Datos por revisar',
    roles: ROLES_DATOS_POR_REVISAR,
    pregunta: '¿Qué son los datos por revisar?',
    respuesta:
      'Números que se repiten varios días o que no cuadran con el anterior. No son alertas y pueden estar bien. Si está bien, toca «Está bien así» y di por qué: ya no vuelve a salir. Si no, corrígelo en el celular donde se capturó.',
  },
  {
    id: 'visitas-registrar',
    espacio: 'centros',
    pantalla: 'Visitas al centro',
    roles: ROLES_VISITAS,
    pregunta: '¿Cómo registro una visita al centro?',
    respuesta:
      'En Capturar toca «Registrar una visita». Anota el nombre, de dónde viene, si estuvo en otra granja con aves y si se desinfectó. No pidas identificación ni teléfono. Cuando se vaya, toca «Registrar salida» en «Visitas al centro», en Más. También funciona sin señal.',
  },
  {
    id: 'entregas-sin-senal',
    espacio: 'centros',
    pantalla: 'Entregas a clientes',
    roles: ['logistica'],
    pregunta: '¿Puedo registrar una entrega sin señal?',
    respuesta: 'Sí. Se guarda en tu celular y se envía sola al volver la señal. Si no se aceptó, en Por enviar dice por qué.',
  },
  {
    id: 'informe-dias',
    espacio: 'centros',
    pantalla: 'Informe semanal',
    roles: ROLES_VEN_INFORME,
    pregunta: '¿Qué días abarca el informe?',
    respuesta: 'De sábado a viernes. Lo arma la app con lo que capturó tu centro. Está en Más, en Informe semanal.',
  },
  {
    id: 'informe-firmar-tarde',
    espacio: 'centros',
    pantalla: 'Informe semanal',
    roles: ROLES_FIRMAN_INFORME,
    pregunta: '¿Cuándo lo firmo?',
    respuesta: 'Desde el sábado. Si se te pasó, Hoy te lo recuerda y lo puedes firmar después. Si faltaron rutinas, escribe por qué.',
  },
  {
    id: 'informe-llego-tarde',
    espacio: 'centros',
    pantalla: 'Informe semanal',
    roles: ROLES_VEN_INFORME,
    pregunta: '¿Y si algo llega después de la firma?',
    respuesta: 'Lo firmado no cambia y no hay que firmar otra vez. El informe muestra aparte qué cambió después.',
  },
  {
    id: 'enviar-sin-senal',
    espacio: 'centros',
    pantalla: 'Por enviar',
    pregunta: '¿Qué pasa si no hay señal?',
    respuesta: 'Nada se pierde. Lo que captures se guarda en tu celular y se envía solo cuando vuelve la señal.',
  },
  {
    id: 'enviar-con-error',
    espacio: 'centros',
    pantalla: 'Por enviar',
    pregunta: 'Dice «con error»',
    respuesta: 'Abre Por enviar, en Más. Ahí dice qué pasó y qué hacer.',
  },
  {
    id: 'cuenta-celular-de-otro',
    espacio: 'centros',
    pantalla: 'Tu cuenta',
    pregunta: '¿Puedo usar el celular de un compañero?',
    respuesta:
      'Sí. Sal de la app para que entre la otra persona. Lo tuyo se queda guardado en ese celular y se envía cuando vuelvas a entrar ahí mismo, en el lugar donde capturaste: el navegador o la app instalada.',
  },
  { id: 'cuenta-contrasena-centros', espacio: 'centros', ...OLVIDE_MI_CONTRASENA },

  // Mando
  {
    id: 'red-estados',
    espacio: 'mando',
    pantalla: 'Red',
    pregunta: '¿Qué significa el estado de cada centro?',
    respuesta:
      'Va junto al nombre, con ícono y palabra. «2 críticas»: tiene alertas críticas abiertas. «1 aviso»: tiene avisos abiertos. «Atención»: ayer faltaron rutinas. «Al día»: nada pendiente. «Por arrancar»: todavía no captura con la app. «Sin acceso a rutinas»: tu rol no incluye ese dato.',
  },
  {
    id: 'red-trentera',
    espacio: 'mando',
    pantalla: 'Red',
    roles: ['direccion', 'mvz'],
    pregunta: '¿Qué es la trentera del mes?',
    respuesta: 'Un huevo por día de los últimos 30: completo, a medias, sin capturar o sin dato. El último es hoy.',
  },
  {
    id: 'avisos-que-llega',
    espacio: 'mando',
    pantalla: 'Avisos',
    roles: ROLES_AVISOS.mando,
    pregunta: '¿Qué llega a la campana?',
    respuesta:
      'Lo de los últimos 14 días que le toca a tu rol: alertas abiertas, pendientes y, según el rol, informes, nombres de productos por ligar, casos y solicitudes de clientes o entregas por registrar. Lo que tú hiciste no te avisa. Verlo no lo resuelve: cada renglón te lleva a donde se atiende.',
  },
  {
    id: 'alertas-atender',
    espacio: 'mando',
    pantalla: 'Alertas',
    roles: ROLES_ATIENDEN,
    pregunta: '¿Cómo atiendo una alerta?',
    respuesta: 'Ábrela, revisa el dato y escribe qué se hizo. Queda con tu nombre y la fecha.',
  },
  {
    id: 'pendientes-atender',
    espacio: 'mando',
    pantalla: 'Pendientes',
    roles: ROLES_CAMBIAN_PENDIENTES_RED,
    pregunta: '¿Cómo digo que algo ya va en camino?',
    respuesta: 'Abre el pendiente y toca «Marcar en camino». Cuando llegue, toca «Marcar recibido» o «Marcar entregado». El centro lo ve la próxima vez que abra la app con señal.',
  },
  {
    id: 'pendientes-dias',
    espacio: 'mando',
    pantalla: 'Pendientes',
    roles: ROLES_PENDIENTES_RED,
    pregunta: '¿Desde cuándo se cuentan los días?',
    respuesta: 'Desde el día en que se anotó, aunque el celular lo haya enviado después. Los cerrados se ven 14 días más.',
  },
  {
    id: 'abasto-propuesta',
    espacio: 'mando',
    pantalla: 'Abasto',
    roles: ROLES_ABASTO,
    pregunta: '¿De dónde sale la cantidad a pedir?',
    respuesta:
      'De lo que cada centro registró: el alimento, de lo que come un ave según sus bitácoras, por las aves que hay hoy; lo demás, de la diferencia entre sus conteos. Es lo que usa en cuatro semanas, menos lo que tiene y lo que va en camino. Supone que las próximas cuatro semanas serán como las últimas: si las aves están creciendo, hará falta más. Al abrir un producto dice cuántos días tenían dato y si la última semana comieron distinto.',
  },
  {
    id: 'abasto-faltan-datos',
    espacio: 'mando',
    pantalla: 'Abasto',
    roles: ROLES_ABASTO,
    pregunta: '¿Por qué dice «Faltan datos»?',
    respuesta: 'Porque con lo registrado no se puede calcular, y la app no inventa la cantidad. Cada renglón dice qué falta. Compras puede escribir cuánto pedir.',
  },
  {
    id: 'abasto-en-camino',
    espacio: 'mando',
    pantalla: 'Abasto',
    roles: ROLES_CAMBIAN_ABASTO,
    pregunta: '¿Qué pasa cuando llega lo que pedí?',
    respuesta: 'Cuando el centro registra la entrada en Inventario, se descuenta solo de lo que va en camino. Si no la registró, toca «Ya llegó». Si el centro contó después de que lo marcaste, el renglón te avisa: quizá ya está en ese conteo.',
  },
  {
    id: 'indicadores-de-cuando',
    espacio: 'mando',
    pantalla: 'Indicadores',
    pregunta: '¿De qué semana son las cifras?',
    respuesta:
      'De la última semana completa, de sábado a viernes. Arriba puedes elegir otra; la que va en curso lo dice y no se compara. Para ver un centro día por día, toca «Ver sus últimos 14 días».',
  },
  {
    id: 'indicadores-informe',
    espacio: 'mando',
    pantalla: 'Indicadores',
    roles: ROLES_REPORTES,
    pregunta: '¿Por qué coinciden con el informe semanal?',
    respuesta:
      'Cuentan la misma semana con las mismas reglas. Si algo llegó o se corrigió después de la firma, aquí ya cuenta. El informe conserva lo firmado y dice aparte qué cambió.',
  },
  {
    id: 'indicadores-sin-dato',
    espacio: 'mando',
    pantalla: 'Indicadores',
    pregunta: '¿Qué significa «Sin dato»?',
    respuesta:
      'Que nadie lo capturó esa semana. No es cero. «No aplica»: el centro no tiene aves de ese tipo. «No se mide»: la rutina de ese centro no pide lo que hace falta para calcularlo.',
  },
  {
    id: 'indicadores-sin-permiso',
    espacio: 'mando',
    pantalla: 'Indicadores',
    pregunta: 'Dice que mi rol no incluye un dato',
    respuesta: 'No es que falte: tu rol no lo puede ver. Si lo necesitas para tu trabajo, pide a quien administra la app que revise tus roles.',
  },
  {
    id: 'reportes-red',
    espacio: 'mando',
    pantalla: 'Reportes',
    roles: ROLES_REPORTES,
    pregunta: '¿Qué es «La red en una hoja»?',
    respuesta: 'Dice qué centros firmaron su informe de la semana, cuáles faltan y las cifras de cada uno. Toca «Ver su informe» para abrir el de un centro.',
  },
  {
    id: 'reportes-pdf',
    espacio: 'mando',
    pantalla: 'Reportes',
    roles: ROLES_REPORTES,
    pregunta: '¿Cómo guardo un informe en PDF?',
    respuesta: 'Toca «Imprimir o guardar PDF». Donde se elige la impresora, escoge guardar como PDF. Sale lo que tienes abierto: la hoja de la red o el informe de un centro.',
  },
  {
    id: 'clientes-registrar',
    espacio: 'mando',
    pantalla: 'Clientes',
    roles: ['comercial', 'compras', 'mvz', 'administracion'],
    pregunta: 'Un cliente me llamó. ¿Cómo lo registro?',
    respuesta:
      'Si es un problema, en Clientes, Incidencias, toca «Registrar un caso». Si pide productos, en Solicitudes, toca «Registrar una solicitud». Comercial registra las dos cosas; el MVZ y Administración, los casos que atienden; Compras, las solicitudes. El cliente lo lee en su portal tal como lo escribas, sin tu nombre.',
  },
  {
    id: 'administracion-cuentas',
    espacio: 'mando',
    pantalla: 'Administración',
    roles: ROLES_VEN_UMBRALES,
    pregunta: '¿Quién puede crear cuentas?',
    respuesta: 'Solo quien administra la app. Dirección ve la lista.',
  },
  {
    id: 'administracion-productos',
    espacio: 'mando',
    pantalla: 'Administración',
    roles: ROLES_VEN_INSUMOS,
    pregunta: '¿Qué es un nombre por ligar?',
    respuesta:
      'Un producto que un centro escribió con un nombre que no está en el catálogo. Mientras no se ligue, no suma con ningún producto. Lo ligan Compras o quien administra la app, en Productos. Si se ligó mal, toca «Desligar».',
  },
  {
    id: 'administracion-rutinas',
    espacio: 'mando',
    pantalla: 'Administración',
    roles: ROLES_CATALOGOS,
    pregunta: 'Cambiar las preguntas de una rutina',
    respuesta:
      'En Administración, Rutinas, quien administra la app cambia los textos y agrega hasta 5 preguntas. Los centros no ven nada hasta publicar, y el cambio entra al día siguiente. Lo ya capturado se queda con sus preguntas. En Historial se puede regresar a una versión.',
  },
  { id: 'cuenta-contrasena-mando', espacio: 'mando', ...OLVIDE_MI_CONTRASENA },
]

/** Las dudas de ese espacio que le tocan a la persona, en el orden de la lista. */
export function temasPara(espacio: Espacio, roles: readonly RolApp[]): TemaAyuda[] {
  return TEMAS_AYUDA.filter((t) => t.espacio === espacio && (!t.roles || tieneAlgunRol(roles, t.roles)))
}
