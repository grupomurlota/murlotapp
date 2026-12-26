/** Los datos de un pedido o de una entrega, uno debajo de otro. Los que no hay no salen. */
export function DatosPedidoLeidos({ datos }: { datos: readonly (readonly [nombre: string, valor: string | null])[] }) {
  return (
    <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
      {datos.map(([nombre, valor]) =>
        valor ? (
          <div key={nombre} className="min-w-0">
            <dt className="text-base text-tinta-2">{nombre}</dt>
            <dd className="text-lg leading-snug font-bold wrap-anywhere whitespace-pre-line">{valor}</dd>
          </div>
        ) : null,
      )}
    </dl>
  )
}
