import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { AccountPanel } from './AccountPanel'
import { copyAccountIdToClipboard } from './accountIdClipboard'
import { LanguageProvider } from '../i18n/LanguageContext'
import type { AccountSession, AccountSnapshot } from '../services/auth/types'
const render = (state: AccountSnapshot, language: 'sv' | 'en', enabled = true) => {
  const session: AccountSession = { snapshot: () => state, subscribe: () => () => {}, current: vi.fn(), signIn: vi.fn(), logout: vi.fn(), restore: vi.fn() }
  return renderToStaticMarkup(<LanguageProvider language={language} setLanguage={vi.fn()}><AccountPanel session={enabled ? session : null} /></LanguageProvider>)
}
describe('localized optional account UI', () => {
  it('keeps Apple sign-in visible but disabled when native auth is unavailable', () => {
    const html = render({ status: 'signed_out' }, 'en', false)
    expect(html).toContain('class="settings-card account-panel"')
    expect(html).toContain('class="settings-card-heading" id="account-heading"')
    expect(html).toContain('> Sign in</h2>')
    expect(html).toContain('<button class="account-sign-in" type="button" disabled=""> Sign in with Apple</button>')
    expect(html).toContain('Signed out')
    expect(html).not.toContain('configured iPhone')
    expect(html).not.toContain('optional')
    expect(html).not.toContain('Uploads of recorded races are disabled')
    expect(html).not.toContain('Check session')
  })
  it('localizes sign-in and only displays the current signed-in account ID', () => {
    const ownerId = 'c2dc4f4e-5837-4e16-a4cc-72f42b64fe43'
    const signedOut = render({ status: 'signed_out' }, 'sv')
    expect(signedOut).toContain('> Inloggning</h2>')
    expect(signedOut).toContain('Logga in med Apple'); expect(signedOut).toContain('Inte inloggad')
    expect(signedOut).not.toContain('Kontrollera session')
    expect(signedOut).not.toContain(ownerId)
    expect(signedOut).not.toContain('Kopiera konto-ID')
    const html = render({ status: 'signed_in', ownerId }, 'en')
    expect(html).toContain('Account</h2>'); expect(html).toContain('class="account-status signed-in" role="status"'); expect(html).toContain('Signed in'); expect(html).toContain('Sign out')
    expect(html).toContain(`<code class="account-id-value">${ownerId}</code>`)
    expect(html).toContain('Copy account ID')
    const swedish = render({ status: 'signed_in', ownerId }, 'sv')
    expect(swedish).toContain('Konto-ID')
    expect(swedish).toContain('Kopiera konto-ID')
  })
  it('copies the account ID and reports when clipboard access fails', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    await expect(copyAccountIdToClipboard('account-uuid', { writeText })).resolves.toBe(true)
    expect(writeText).toHaveBeenCalledWith('account-uuid')
    await expect(copyAccountIdToClipboard('account-uuid', { writeText: vi.fn().mockRejectedValue(new Error('denied')) })).resolves.toBe(false)
    await expect(copyAccountIdToClipboard('account-uuid', null)).resolves.toBe(false)
  })
  it('shows actionable offline and protected-storage states without surfacing cancellation', () => {
    expect(render({ status: 'offline' }, 'sv')).toContain('Offline')
    expect(render({ status: 'signed_out', error: 'cancelled' }, 'en')).toContain('Signed out')
    expect(render({ status: 'signed_out', error: 'cancelled' }, 'en')).not.toContain('cancelled')
    const blocked = render({ status: 'error', error: 'storage_unavailable' }, 'sv')
    expect(blocked).toContain('Lås upp telefonen')
    expect(blocked).toContain('account-sign-out')
    expect(blocked).toContain('Logga ut')
  })
})
