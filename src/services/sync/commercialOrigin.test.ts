import { expect, it } from 'vitest'
import { resolveCommercialOrigin, sandboxCommercialOrigin } from './commercialOrigin'

it('requires the exact Sandbox origin and rejects production fallback', () => {
  for (const origin of [undefined, '', 'https://api.tackwise.se', sandboxCommercialOrigin + '/', 'http://sandbox-api.tackwise.se']) {
    expect(resolveCommercialOrigin(origin, true)).toBeNull()
  }
  expect(resolveCommercialOrigin(sandboxCommercialOrigin, true)).toBe(sandboxCommercialOrigin)
  expect(resolveCommercialOrigin(sandboxCommercialOrigin, false)).toBeNull()
  expect(resolveCommercialOrigin(undefined, false)).toBe('https://api.tackwise.se')
  expect(resolveCommercialOrigin('https://api.tackwise.se', false)).toBe('https://api.tackwise.se')
})
