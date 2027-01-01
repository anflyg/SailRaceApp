import { CapacitorHttp } from '@capacitor/core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isolatedDeletionOrigin, nativeAccountDeletion } from './accountDeletion'
import type { AccountSession } from './types'

vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => 'ios' },
  CapacitorHttp: { request: vi.fn() },
}))

const origin = 'https://deletion-test.example'
const url = origin + '/v1/account/deletion'
const ownerId = 'synthetic-owner'
const current = vi.fn()
const session: AccountSession = {
  current,
  snapshot: () => ({ status: 'signed_in', ownerId }),
  subscribe: () => () => {},
  restore: vi.fn(),
  signIn: vi.fn(),
  logout: vi.fn(),
}

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
})

describe('native account deletion request', () => {
  it('only enables an explicit HTTPS origin outside the production and billing sandbox hosts', () => {
    for (const invalid of [undefined, 'http://example.test', origin + '/path', 'https://api.tackwise.se',
      'https://sandbox-api.tackwise.se', 'https://user@example.test']) {
      expect(isolatedDeletionOrigin(invalid)).toBeNull()
    }
    expect(isolatedDeletionOrigin(origin)).toBe(origin)
  })

  it('refuses to dispatch after an account switch', async () => {
    vi.stubEnv('VITE_ACCOUNT_DELETION_TEST_ORIGIN', origin)
    current.mockResolvedValue({ ownerId: 'other-owner', accessToken: 'synthetic' })
    await expect(nativeAccountDeletion()!(session, ownerId)).rejects.toThrow()
    expect(CapacitorHttp.request).not.toHaveBeenCalled()
  })

  it('requires an exact pending acknowledgment and permits an explicit retry', async () => {
    vi.stubEnv('VITE_ACCOUNT_DELETION_TEST_ORIGIN', origin)
    current.mockResolvedValue({ ownerId, accessToken: 'synthetic' })
    vi.mocked(CapacitorHttp.request)
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({ status: 202, url, headers: {}, data: { state: 'completed' } })
      .mockResolvedValueOnce({ status: 202, url, headers: {}, data: { state: 'requested' } })
    const deletion = nativeAccountDeletion()!
    await expect(deletion(session, ownerId)).rejects.toThrow()
    await expect(deletion(session, ownerId)).rejects.toThrow()
    await expect(deletion(session, ownerId)).resolves.toBeUndefined()
    expect(CapacitorHttp.request).toHaveBeenLastCalledWith({
      url, method: 'POST', headers: { Authorization: 'Bearer synthetic' },
      disableRedirects: true, connectTimeout: 15000, readTimeout: 30000,
    })
  })
})
