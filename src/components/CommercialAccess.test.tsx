import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { LanguageProvider } from '../i18n/LanguageContext'
import type { useCommercialAccess } from '../hooks/useCommercialAccess'
import { CommercialDialog, CommercialSettings } from './CommercialAccess'

type Access = ReturnType<typeof useCommercialAccess>

function render(source: Access['source'], language: 'en' | 'sv' = 'en', billingEnabled = true, expiry?: number) {
  const access: Access = {
    source, locked: source === 'free', eligible: source === 'free', expiry,
    activate: vi.fn(), failed: false, price: '349,00 kr', billingEnabled, busy: false, billingStatus: undefined,
    loadPrice: vi.fn(), billing: vi.fn(), signedIn: true,
  }
  return renderToStaticMarkup(<LanguageProvider language={language} setLanguage={vi.fn()}>
    <CommercialSettings access={access} onOpen={vi.fn()} />
    <CommercialDialog access={access} onClose={vi.fn()} />
  </LanguageProvider>)
}

describe('commercial presentation', () => {
  it.each([
    ['free', 'Free'],
    ['trial', 'Trial'],
    ['app_store', 'Pro'],
    ['beta', 'TestFlight / Beta'],
  ] as const)('shows %s in subscription settings', (source, label) => {
    expect(render(source)).toContain(`<p class="settings-subscription-row">${label}</p>`)
  })

  it('shows localized consent, renewal terms and price for an eligible Free user', () => {
    vi.stubEnv('VITE_PRIVACY_POLICY_URL', 'https://privacy.example.test')
    try {
      const html = render('free', 'sv')
      expect(html).toContain('Aktivera 30 dagars provperiod')
      expect(html).toContain('övergår inte automatiskt')
      expect(html).toContain('349,00 kr')
      expect(html).toContain('förnyas automatiskt varje år')
      expect(html).toContain('Återställ köp')
    } finally { vi.unstubAllEnvs() }
  })

  it('offers the trial without showing Apple billing actions in a pilot build', () => {
    vi.stubEnv('VITE_PRIVACY_POLICY_URL', 'https://privacy.example.test')
    try {
      const html = render('free', 'en', false)
      expect(html).toContain('Activate 30-day trial')
      expect(html).not.toContain('Subscribe')
      expect(html).not.toContain('Restore purchases')
      expect(render('app_store', 'en', false)).not.toContain('Manage subscription')
    } finally { vi.unstubAllEnvs() }
  })

  it('shows subscription management for paid users and omits billing controls for Beta', () => {
    expect(render('app_store')).toContain('Manage subscription')
    expect(render('beta')).not.toContain('Restore purchases')
    expect(render('trial')).not.toContain('Activate 30-day trial')
  })
  it('keeps the existing localized access-through date row and primary full-width action', () => {
    const expiry = Date.parse('2027-07-14T12:00:00.000Z')
    const html = render('trial', 'sv', true, expiry)
    expect(html).toContain(`<span>Åtkomst till</span><strong>${new Date(expiry).toLocaleDateString('sv')}</strong>`)
    expect(html).toContain('class="settings-subscription-button primary-button"')
  })
  it('permits internal Sandbox purchases without a published privacy URL, including Beta testers', () => {
    vi.stubEnv('MODE', 'apple-sandbox')
    vi.stubEnv('VITE_PRIVACY_POLICY_URL', '')
    try {
      expect(render('free')).toContain('Subscribe')
      expect(render('beta')).toContain('Subscribe')
      expect(render('free')).not.toContain('Privacy policy</a>')
    } finally { vi.unstubAllEnvs() }
  })
  it('keeps the production purchase gate when the privacy URL is absent', () => {
    vi.stubEnv('MODE', 'production')
    vi.stubEnv('VITE_PRIVACY_POLICY_URL', '')
    try { expect(render('free')).not.toContain('Subscribe') } finally { vi.unstubAllEnvs() }
  })

})
