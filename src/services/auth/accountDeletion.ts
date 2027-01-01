import { Capacitor, CapacitorHttp } from '@capacitor/core'
import type { AccountSession } from './types'

export type RequestAccountDeletion = (session: AccountSession, ownerId: string) => Promise<void>

export function isolatedDeletionOrigin(configured: unknown): string | null {
  if (typeof configured !== 'string') return null
  try {
    const url = new URL(configured)
    if (url.protocol === 'https:' && url.origin === configured &&
      !['api.tackwise.se', 'sandbox-api.tackwise.se'].includes(url.hostname)) return configured
  } catch {
    // Invalid configuration leaves deletion unavailable.
  }
  return null
}

export function nativeAccountDeletion(): RequestAccountDeletion | null {
  const origin = isolatedDeletionOrigin(import.meta.env.VITE_ACCOUNT_DELETION_TEST_ORIGIN)
  if (Capacitor.getPlatform() !== 'ios' || !origin) return null
  const url = origin + '/v1/account/deletion'
  return async (session, ownerId) => {
    const current = await session.current()
    if (!current || current.ownerId !== ownerId || session.snapshot().ownerId !== ownerId) {
      throw new Error('Deletion account changed')
    }
    const response = await CapacitorHttp.request({
      url,
      method: 'POST',
      headers: { Authorization: 'Bearer ' + current.accessToken },
      disableRedirects: true,
      connectTimeout: 15000,
      readTimeout: 30000,
    })
    if (response.status !== 202 || (response.url && response.url !== url) ||
      response.data?.state !== 'requested') throw new Error('Deletion request not acknowledged')
  }
}
