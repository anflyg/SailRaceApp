import { existingWorkerOrigin } from './nativeRuntime'

export const sandboxCommercialOrigin = 'https://sandbox-api.tackwise.se'

export function resolveCommercialOrigin(configured: unknown, sandbox: boolean): string | null {
  if (sandbox) return configured === sandboxCommercialOrigin ? sandboxCommercialOrigin : null
  if (configured === undefined || configured === '') return existingWorkerOrigin
  if (typeof configured !== 'string') return null
  try {
    const url = new URL(configured)
    return url.protocol === 'https:' && url.origin === configured && url.origin !== sandboxCommercialOrigin ? configured : null
  } catch {
    return null
  }
}

export const sandboxCommercialBuild = import.meta.env.MODE === 'apple-sandbox'
export const commercialApiOrigin = resolveCommercialOrigin(import.meta.env.VITE_COMMERCIAL_API_ORIGIN, sandboxCommercialBuild)
