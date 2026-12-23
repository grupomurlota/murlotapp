interface Props {
  numero: string
  /** Va debajo, en chico: así las cifras de una lista quedan alineadas aunque cambie la unidad. */
  unidad: string
}

/** Cifra con su unidad debajo, para el `valor` de un renglón. */
export function Cifra({ numero, unidad }: Props) {
  return (
    <>
      <span className="block">{numero}</span>{' '}
      <span className="block font-sans text-base font-normal text-tinta-2">{unidad}</span>
    </>
  )
}
