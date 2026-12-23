/**
 * `storage.from(bucket)` del cliente de demostración: upload, download, createSignedUrl y remove,
 * con la forma de storage-js.
 *
 * Cada archivo tiene su fila en storage.objects, que se escribe y se lee con el rol de la sesión:
 * las políticas de Storage de las migraciones aplican igual que en Supabase. El contenido se guarda
 * aparte, en demo_interno.archivos (bytea), que solo toca el superusuario de la base local.
 */
import type { Transaction } from '@electric-sql/pglite'
import type { BaseDemo, ContextoSql } from './baseLocal'
import { aErrorPostgrest } from './errores'

/** Error con la forma de StorageApiError de storage-js. */
export interface ErrorStorageDemo {
  name: 'StorageApiError' | 'StorageUnknownError'
  message: string
  status: number
  statusCode: string
}

type Cuerpo = Blob | ArrayBuffer | ArrayBufferView | string

interface OpcionesUpload {
  upsert?: boolean
  contentType?: string
  cacheControl?: string
  /** Datos propios de quien sube; Supabase los guarda en `storage.objects.user_metadata`. */
  metadata?: Record<string, unknown>
}

function errorStorage(message: string, statusCode: string, status = 400): ErrorStorageDemo {
  return { name: 'StorageApiError', message, status, statusCode }
}

/** Traduce un error de la base al que daría la API de Storage: HTTP 400 y el código real en `statusCode`. */
function aErrorStorage(error: unknown): ErrorStorageDemo {
  const { code, message } = aErrorPostgrest(error)
  if (code === '23505') return errorStorage('The resource already exists', '409')
  if (code === '42501') return errorStorage('new row violates row-level security policy', '403')
  if (code === '23503') return errorStorage('Bucket not found', '404')
  if (code === '55P03') return errorStorage('The resource is locked', '423')
  return { name: 'StorageUnknownError', message, status: 500, statusCode: '500' }
}

async function aBytes(cuerpo: Cuerpo): Promise<{ bytes: Uint8Array; tipo: string | null }> {
  if (typeof cuerpo === 'string') return { bytes: new TextEncoder().encode(cuerpo), tipo: 'text/plain;charset=UTF-8' }
  if (cuerpo instanceof ArrayBuffer) return { bytes: new Uint8Array(cuerpo), tipo: null }
  if (ArrayBuffer.isView(cuerpo)) {
    return { bytes: new Uint8Array(cuerpo.buffer.slice(cuerpo.byteOffset, cuerpo.byteOffset + cuerpo.byteLength)), tipo: null }
  }
  return { bytes: new Uint8Array(await cuerpo.arrayBuffer()), tipo: cuerpo.type || null }
}

function aBlob(bytes: Uint8Array, tipo: string): Blob {
  const copia = new Uint8Array(bytes.byteLength)
  copia.set(bytes)
  return new Blob([copia.buffer], { type: tipo })
}

function base64(bytes: Uint8Array): string {
  let binario = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binario)
}

/** Vuelve al superusuario dentro de la misma transacción (para tocar demo_interno). */
async function comoSuperusuario(tx: Transaction): Promise<void> {
  await tx.exec('reset role')
}

export class BucketDemo {
  readonly #obtenerBase: () => Promise<BaseDemo>
  readonly #contexto: () => ContextoSql
  readonly #bucket: string

  constructor(obtenerBase: () => Promise<BaseDemo>, contexto: () => ContextoSql, bucket: string) {
    this.#obtenerBase = obtenerBase
    this.#contexto = contexto
    this.#bucket = bucket
  }

  async #transaccion<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    const base = await this.#obtenerBase()
    return base.transaccion(this.#contexto(), fn)
  }

  /** ¿La sesión puede ver ese objeto? (Política de select de storage.objects.) */
  async #puedeVer(tx: Transaction, ruta: string): Promise<boolean> {
    const res = await tx.query('select 1 from storage.objects where bucket_id = $1 and name = $2', [this.#bucket, ruta])
    return res.rows.length > 0
  }

  async #leerArchivo(ruta: string): Promise<{ blob: Blob | null; error: ErrorStorageDemo | null }> {
    try {
      const fila = await this.#transaccion(async (tx) => {
        if (!(await this.#puedeVer(tx, ruta))) return null
        await comoSuperusuario(tx)
        const res = await tx.query<{ datos: Uint8Array; tipo: string }>(
          'select datos, tipo from demo_interno.archivos where bucket_id = $1 and name = $2',
          [this.#bucket, ruta],
        )
        return res.rows[0] ?? null
      })
      if (!fila) return { blob: null, error: errorStorage('Object not found', '404', 400) }
      return { blob: aBlob(fila.datos, fila.tipo), error: null }
    } catch (error) {
      return { blob: null, error: aErrorStorage(error) }
    }
  }

  async upload(
    ruta: string,
    cuerpo: Cuerpo,
    opciones: OpcionesUpload = {},
  ): Promise<{ data: { id: string; path: string; fullPath: string } | null; error: ErrorStorageDemo | null }> {
    try {
      const { bytes, tipo } = await aBytes(cuerpo)
      const tipoFinal = opciones.contentType ?? tipo ?? 'application/octet-stream'
      const metadata = JSON.stringify({ mimetype: tipoFinal, size: bytes.byteLength, cacheControl: opciones.cacheControl ?? '3600' })
      const metadataPropia = opciones.metadata ? JSON.stringify(opciones.metadata) : null
      const id = await this.#transaccion(async (tx) => {
        const nuevoId = globalThis.crypto.randomUUID()
        await tx.query(
          `insert into storage.objects (id, bucket_id, name, metadata, user_metadata)
           values ($1::uuid, $2, $3, $4::text::jsonb, $5::text::jsonb)
           ${
             opciones.upsert
               ? `on conflict (bucket_id, name) do update
                    set metadata = excluded.metadata, user_metadata = excluded.user_metadata, updated_at = now()`
               : ''
           }`,
          [nuevoId, this.#bucket, ruta, metadata, metadataPropia],
        )
        await comoSuperusuario(tx)
        const objeto = await tx.query<{ id: string }>('select id from storage.objects where bucket_id = $1 and name = $2', [
          this.#bucket,
          ruta,
        ])
        await tx.query(
          `insert into demo_interno.archivos (bucket_id, name, tipo, datos) values ($1, $2, $3, $4::bytea)
           on conflict (bucket_id, name) do update set tipo = excluded.tipo, datos = excluded.datos, actualizado_en = now()`,
          [this.#bucket, ruta, tipoFinal, bytes],
        )
        return objeto.rows[0]?.id ?? nuevoId
      })
      return { data: { id, path: ruta, fullPath: `${this.#bucket}/${ruta}` }, error: null }
    } catch (error) {
      return { data: null, error: aErrorStorage(error) }
    }
  }

  async download(ruta: string): Promise<{ data: Blob | null; error: ErrorStorageDemo | null }> {
    const { blob, error } = await this.#leerArchivo(ruta)
    return { data: blob, error }
  }

  /**
   * SUPUESTO: en el modo demostración la URL firmada es una URL local del navegador
   * (URL.createObjectURL) o, si no existe, una URL data:. No caduca.
   */
  async createSignedUrl(
    ruta: string,
    _segundos: number,
  ): Promise<{ data: { signedUrl: string } | null; error: ErrorStorageDemo | null }> {
    const { blob, error } = await this.#leerArchivo(ruta)
    if (!blob) return { data: null, error }
    if (typeof URL.createObjectURL === 'function') return { data: { signedUrl: URL.createObjectURL(blob) }, error: null }
    const bytes = new Uint8Array(await blob.arrayBuffer())
    return { data: { signedUrl: `data:${blob.type};base64,${base64(bytes)}` }, error: null }
  }

  async remove(rutas: string[]): Promise<{ data: { name: string; bucket_id: string }[] | null; error: ErrorStorageDemo | null }> {
    try {
      const borradas = await this.#transaccion(async (tx) => {
        const res = await tx.query<{ name: string }>(
          'delete from storage.objects where bucket_id = $1 and name = any ($2::text[]) returning name',
          [this.#bucket, rutas],
        )
        const nombres = res.rows.map((f) => f.name)
        if (nombres.length > 0) {
          await comoSuperusuario(tx)
          await tx.query('delete from demo_interno.archivos where bucket_id = $1 and name = any ($2::text[])', [
            this.#bucket,
            nombres,
          ])
        }
        return nombres
      })
      return { data: borradas.map((name) => ({ name, bucket_id: this.#bucket })), error: null }
    } catch (error) {
      return { data: null, error: aErrorStorage(error) }
    }
  }
}
