import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { LanguageProvider } from '../../i18n/LanguageContext'
import { SetupView, stepBowDistance } from './SetupView'
import { defaultSpeechSettings } from '../../services/appSettingsStorage'

function renderSetup(language: 'sv' | 'en', enabled = false, locked = false) {
  const speech = defaultSpeechSettings()
  if (enabled) for (const key of ['speed', 'vmg', 'heading'] as const) speech[key].enabled = true
  return renderToStaticMarkup(
    <LanguageProvider language={language} setLanguage={() => {}}>
      <SetupView
        onUpgrade={locked ? () => {} : undefined}
        advisoryStartEnabled={false}
        onAdvisoryStartChange={() => {}}
        speechSettings={speech}
        onSpeechSettingsChange={() => {}}
        gps={{ status: 'watching', error: null, latitude: null, longitude: null, accuracyMeters: null, speedKnots: null, courseDegrees: null, courseReliable: false, timestamp: null }}
        attitude={{ status: 'watching', error: null, rollDegrees: null, pitchDegrees: null, motionAvailable: true, headingAvailable: true, timestamp: null }}
        rollPitch={locked ? { rollDegrees: 17, pitchDegrees: -23 } : null}
        isCalibrated={false}
        onCalibrate={() => {}}
        laylineAlphaDegrees={90}
        onLaylineAlphaDegreesChange={() => {}}
        windShiftDegreesPerDot={5}
        onWindShiftDegreesPerDotChange={() => {}}
        compassDisplayMode="wind-relative"
        onCompassDisplayModeChange={() => {}}
      />
    </LanguageProvider>,
  )
}

describe('SetupView settings', () => {
  it('hides locked attitude values and Pro speech controls while leaving speed and countdown controls available', () => {
    const html = renderSetup('sv', true, true)
    expect(html).not.toContain('17°')
    expect(html).not.toContain('23°')
    expect(html.match(/>PRO<\/button>/g)).toHaveLength(5)
    expect(html).toContain('Läs upp fart')
    expect(html).toContain('Läs upp startnedräkning')
    expect(html.match(/<select/g)).toHaveLength(1)
  })
  it('renders independent accessible speech controls with the approved intervals', () => {
    const html = renderSetup('sv')
    expect(html).toContain('Röstmeddelanden')
    for (const label of ['Läs upp fart', 'Läs upp VMG', 'Läs upp kurs', 'Läs upp lovning och fallning', 'Läs upp startnedräkning']) expect(html).toContain(label)
    expect(html.match(/type="checkbox"/g)).toHaveLength(6)
    expect(html.match(/<select/g)).toBeNull()
    const enabledHtml = renderSetup('sv', true)
    expect(enabledHtml.match(/<select/g)).toHaveLength(3)
    for (const interval of [15, 30, 60, 120, 240]) expect(enabledHtml.match(new RegExp(`value="${interval}"`, 'g'))).toHaveLength(3)
    expect(html).not.toContain('checked=')
  })
  it('shows both calibrated axes, the existing calibration button and status', () => {
    const html = renderSetup('sv')
    const rollIndex = html.indexOf('Rullning (R)')
    const buttonIndex = html.indexOf('Kalibrera nolläge')
    const pitchIndex = html.indexOf('Stampning (S)')

    expect(rollIndex).toBeGreaterThan(-1)
    expect(pitchIndex).toBeGreaterThan(rollIndex)
    expect(buttonIndex).toBeGreaterThan(pitchIndex)
    expect(html).toContain('Ej kalibrerad')
  })

  it('shows Swedish compass options and the Slagvinkel label', () => {
    const html = renderSetup('sv')
    expect(html).toContain('Kompass')
    expect(html).toContain('Vanlig')
    expect(html).toContain('Vindrelativ')
    expect(html).toContain('Slagvinkel')
    expect(html).toContain('90°')
    expect(html).not.toContain('setup-layline-toggle')
    expect(html).not.toContain('LAYLINE')
    expect(html).toContain('aria-pressed="true">Vindrelativ')
  })

  it('shows English compass options and tack-angle accessibility labels', () => {
    const html = renderSetup('en')
    expect(html).toContain('Compass')
    expect(html).toContain('Normal')
    expect(html).toContain('Wind-relative')
    expect(html).toContain('Tack angle')
    expect(html).toContain('Decrease tack angle')
  })

  it('adds one compact wind sensitivity row and no additional controls or graphics', () => {
    const sv = renderSetup('sv')
    const en = renderSetup('en')
    expect(sv).toContain('Vindvridindikator grad/prick')
    expect(en).toContain('Wind shift degrees/dot')
    expect(sv.match(/class="setup-layline-alpha-row"/g)).toHaveLength(2)
    expect(sv.match(/class="setup-layline-alpha-control"/g)).toHaveLength(2)
    expect(sv).toContain('<strong>5</strong>')
  })

  it('steps bow distance by tenths within the existing range', () => {
    expect(stepBowDistance(0, -1)).toBe(0)
    expect(stepBowDistance(0.2, 1)).toBe(0.3)
    expect(stepBowDistance(15, 1)).toBe(15)
    expect(renderSetup('sv')).toContain('aria-label="Öka avståndet till för"')
    expect(renderSetup('en')).toContain('aria-label="Decrease distance to bow"')
  })

  it('shows the About section after account controls in Swedish without inventing an app version', () => {
    const html = renderSetup('sv')
    const accountIndex = html.indexOf('Inloggning')
    const manualIndex = html.indexOf('Användarmanual')
    const aboutIndex = html.indexOf('Om TackWise')

    expect(manualIndex).toBeGreaterThan(accountIndex)
    expect(aboutIndex).toBeGreaterThan(manualIndex)
    expect(html).toContain('href="https://www.tackwise.se/manuals/tackwise-race-user-manual-sv.pdf"')
    expect(html).toContain('<p class="settings-about-version-row"><span>Appversion</span> <strong>Inte tillgänglig</strong></p>')
    expect(html).not.toContain('Produkt')
    expect(html).not.toContain('TackWise Race')
    expect(html).not.toContain('Race smarter.')
    expect(html).not.toMatch(/\b\d+\.\d+\.\d+\s+\(\d+\)/)
  })

  it('shows the About section labels in English', () => {
    const html = renderSetup('en')

    expect(html).toContain('User manual')
    expect(html).toContain('href="https://www.tackwise.se/manuals/tackwise-race-user-manual-en.pdf"')
    expect(html).toContain('About TackWise')
    expect(html).toContain('<p class="settings-about-version-row"><span>App version</span> <strong>Unavailable</strong></p>')
    expect(html).not.toContain('Product')
    expect(html).not.toContain('TackWise Race')
    expect(html).not.toContain('Race smarter.')
  })

  it('keeps the lower Settings cards ordered and decorates the existing status and manual link', () => {
    const html = renderSetup('en')
    const gps = html.indexOf('settings-gps-status')
    const account = html.indexOf('settings-card account-panel')
    const help = html.indexOf('settings-help-link')
    const about = html.indexOf('settings-about')

    expect(gps).toBeGreaterThan(-1)
    expect(account).toBeGreaterThan(gps)
    expect(help).toBeGreaterThan(account)
    expect(about).toBeGreaterThan(help)
    expect(html).toContain('class="settings-status-indicator" aria-hidden="true"')
    expect(html).toContain('class="settings-help-title"')
    expect(html).toContain('class="settings-external-icon" aria-hidden="true"')
  })
})
