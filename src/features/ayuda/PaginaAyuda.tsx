import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Boton } from '../../components/Boton'
import { FilaLista, ListaFilas } from '../../components/FilaLista'
import { Seccion } from '../../components/Seccion'
import { t } from '../../lib/idioma/idioma'
import type { Espacio } from '../../lib/supabase/roles'
import { useSesion } from '../../lib/supabase/sesionContexto'
import { ESTADO_REPETIR } from '../recorrido/contexto'
import { recorridoDe } from '../recorrido/pasos'
import { InstalarApp } from './InstalarApp'
import { temasPara, type TemaAyuda } from './temas'

/** Ayuda (RF-ACC-12, RF-ACC-13): repetir el recorrido, dudas por pantalla según el rol e instalar la app. Abre sin señal. */
export function PaginaAyuda({ espacio }: { espacio: Espacio }) {
  const { roles } = useSesion()
  const navegar = useNavigate()
  const recorrido = recorridoDe(espacio, roles)
  const enCentros = espacio === 'centros'

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      {recorrido ? (
        <Boton
          tamano={enCentros ? 'captura' : 'normal'}
          ancho={enCentros}
          className={enCentros ? '' : 'self-start'}
          onClick={() => void navegar(recorrido.ruta, { state: ESTADO_REPETIR })}
        >
          {t('Repetir recorrido')}
        </Boton>
      ) : null}

      <DudasPorPantalla temas={temasPara(espacio, roles)} />

      <Seccion titulo={t('Instalar la app')}>
        <InstalarApp />
      </Seccion>
    </div>
  )
}

/** Las dudas, agrupadas por pantalla en el orden en que vienen. Una abierta a la vez. */
export function DudasPorPantalla({ temas }: { temas: readonly Pick<TemaAyuda, 'id' | 'pantalla' | 'pregunta' | 'respuesta'>[] }) {
  const [abierta, setAbierta] = useState<string | null>(null)
  const pantallas = [...new Set(temas.map((tema) => tema.pantalla))]
  return (
    <Seccion titulo={t('Dudas por pantalla')}>
      <div className="flex flex-col gap-6">
        {pantallas.map((pantalla) => (
          <div key={pantalla} className="flex flex-col gap-2">
            <h3 className="text-xl">{t(pantalla)}</h3>
            <ListaFilas>
              {temas
                .filter((tema) => tema.pantalla === pantalla)
                .map(({ id, pregunta, respuesta }) => (
                  <FilaLista key={id} titulo={t(pregunta)} abierta={abierta === id} alTocar={() => setAbierta(abierta === id ? null : id)}>
                    <p className="max-w-prose text-lg leading-snug text-pretty">{t(respuesta)}</p>
                  </FilaLista>
                ))}
            </ListaFilas>
          </div>
        ))}
      </div>
    </Seccion>
  )
}
