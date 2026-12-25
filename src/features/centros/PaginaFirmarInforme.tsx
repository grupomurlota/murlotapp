import { useState } from 'react'
import { Navigate, useParams } from 'react-router'
import { EnlaceBoton } from '../../components/Boton'
import { Cargando } from '../../components/Cargando'
import { EstadoVacio } from '../../components/EstadoVacio'
import { plantillaPorId } from '../../lib/offline/cache'
import { useInforme } from '../../lib/offline/informe'
import type { ValoresCaptura } from '../../lib/routines/tipos'
import { tieneAlgunRol } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { fechaHoyMexico, type EstadoTareaRutina } from '../../lib/supabase/tipos'
import { FormularioCaptura } from './captura/FormularioCaptura'
import type { Lugar } from './captura/logica'
import { RUTINA_INFORME, corteDeRuta, dijoNo, estadoFirma, faltantesEnCentro, firmaEnServidor, idFirma, rutaInforme, useSemanaEnCelular } from './firmaInforme'
import { ROLES_FIRMAN_INFORME } from './permisosCentros'
import { buscarPlantilla } from './rutinasCentro'
import { useCatalogoActivo } from './useCatalogoActivo'

const SIN_LUGAR: Lugar = { areaId: null, parvadaId: null }
/** Un «No» ya enviado no es firma: al abrirlo otra vez, se vuelve a preguntar. */
const PREGUNTAR_OTRA_VEZ = ['firma']

/** /centros/informe/:corte/firmar — la firma del informe, con lo que la app ya sabe de esa semana. */
export function PaginaFirmarInforme() {
  const { corte: pedido } = useParams()
  const { roles } = useSesion()
  const hoy = fechaHoyMexico()
  const corte = corteDeRuta(pedido, hoy)
  if (!corte) return <Navigate to="/centros/informe" replace />
  if (corte !== pedido || hoy < corte || !tieneAlgunRol(roles, ROLES_FIRMAN_INFORME)) return <Navigate to={rutaInforme(corte)} replace />
  return <FirmarCorte key={corte} corte={corte} />
}

interface AlAbrir {
  centroId: string
  valoresApp: ValoresCaptura | undefined
  volverAPedir: readonly string[] | undefined
  estadoServidor: EstadoTareaRutina | null
  /** El informe se puede ver: al terminar se regresa a él. */
  conInforme: boolean
}

function FirmarCorte({ corte }: { corte: string }) {
  const { centro, catalogo, aviso } = useCatalogoActivo()
  const enCelular = useSemanaEnCelular(centro?.id ?? null, corte)
  const { informe, cargando, actualizando, disponible, fresco } = useInforme(centro?.id ?? null, corte)
  // Se fija al abrir: al enviarla ya está firmada, y la persona tiene que ver que se guardó.
  const [alAbrir, setAlAbrir] = useState<AlAbrir | null>(null)
  if (aviso || !catalogo || !centro) return <>{aviso}</>

  const id = idFirma(centro.id, corte)
  // Si otro celular ya la envió, se firma con su misma versión: la base no junta dos versiones en una captura.
  const enviada = firmaEnServidor(catalogo, centro.id, corte) ? catalogo.tareas.find((t) => t.id === id) : undefined
  const fila = (enviada && plantillaPorId(catalogo, enviada.plantilla_id)) ?? buscarPlantilla(catalogo, centro, RUTINA_INFORME)
  if (!fila) {
    return (
      <EstadoVacio
        nota="No encontramos esta rutina para tu centro"
        accion={
          <EnlaceBoton to="/centros/hoy" tamano="captura">
            Volver a Hoy
          </EnlaceBoton>
        }
      />
    )
  }

  if (alAbrir?.centroId !== centro.id) {
    if (!enCelular || cargando) return <Cargando texto="Abriendo la firma…" />
    const local = enCelular.firma
    const volverAPedir = dijoNo(local) ? PREGUNTAR_OTRA_VEZ : undefined
    if (!disponible) {
      const estadoServidor = volverAPedir ? null : (catalogo.tareas.find((t) => t.id === id)?.estado ?? null)
      setAlAbrir({ centroId: centro.id, valoresApp: undefined, volverAPedir, estadoServidor, conInforme: false })
    } else {
      // Nadie firma lo que no puede ver.
      const estado = informe && estadoFirma({ firma: informe.firma, local, enServidor: firmaEnServidor(catalogo, centro.id, corte), fresco })
      if (estado === 'sin_confirmar' && actualizando) return <Cargando texto="Abriendo la firma…" />
      if (!informe || (estado !== 'falta' && estado !== 'con_error')) return <Navigate to={rutaInforme(corte)} replace />
      const { faltan } = faltantesEnCentro(catalogo, centro, corte, informe, enCelular.capturas)
      setAlAbrir({
        centroId: centro.id,
        valoresApp: {
          ...(faltan.length > 0 ? { faltaron_rutinas: 'si', rutinas_faltantes: faltan.length } : { faltaron_rutinas: 'no' }),
          datos_hasta: informe.actual.calculado_en,
        },
        volverAPedir,
        estadoServidor: null,
        conInforme: true,
      })
    }
    return null
  }
  return (
    <FormularioCaptura
      fila={fila}
      centro={centro}
      catalogo={catalogo}
      tareaId={id}
      estadoServidor={alAbrir.estadoServidor}
      fecha={corte}
      lugar={SIN_LUGAR}
      textoLugar={null}
      valoresApp={alAbrir.valoresApp}
      volverAPedir={alAbrir.volverAPedir}
      volverA={alAbrir.conInforme ? rutaInforme(corte) : '/centros/hoy'}
      volverTexto={alAbrir.conInforme ? 'Volver al informe' : 'Volver a Hoy'}
    />
  )
}
