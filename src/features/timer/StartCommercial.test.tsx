import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { LanguageProvider } from '../../i18n/LanguageContext'
import { translations } from '../../i18n/translations'
import { StartTimerView } from './StartTimerView'

const fixture = vi.hoisted(() => ({ status: 'gps_missing' as string | null, approximate: false }))
vi.mock('../../hooks/useCountdown', () => ({ useCountdown: () => ({ seconds: 300, status: 'running', toggle() {}, pause() {}, reset() {} }) }))
vi.mock('./liveStartMetrics', () => ({ calculateLiveStartMetrics: () => ({ ttlSeconds: 12, burnSeconds: 288, status: fixture.status, approximate: fixture.approximate }) }))
const course = { points: { startA: null, startB: null, kryss1: null, lans1: null }, windHeadingDegrees: null }
const gps = { status: 'idle' as const, error: null, latitude: null, longitude: null, accuracyMeters: null, speedKnots: null, courseDegrees: null, courseReliable: false, timestamp: null }
function render(language: 'en' | 'sv', locked: boolean, enabled = true) {
  return renderToStaticMarkup(<LanguageProvider language={language} setLanguage={() => {}}><StartTimerView selectedMinutes={5} course={course} gps={gps} startMotion={null} onSelectedMinutesChange={() => {}} advisoryStartEnabled={enabled} onUpgrade={locked ? () => {} : undefined} /></LanguageProvider>)
}
describe('Start commercial presentation', () => {
  for (const language of ['en', 'sv'] as const) {
    it.each(['gps_missing', 'gps_unreliable', 'line_missing', 'line_unreliable'] as const)('shows %s guidance in '+language, status => {
      fixture.status = status; fixture.approximate = false
      const html = render(language, true)
      expect(html).toContain(translations[language][`start.status.${status}`])
      expect(html.match(/>PRO<\/button>/g)).toHaveLength(2)
      expect(html).not.toContain('12 s')
      expect(render(language, true, false)).not.toContain(translations[language][`start.status.${status}`])
    })
    it('hides calculation status and values only for Free in '+language, () => {
      fixture.status = 'outside_line'; fixture.approximate = true
      const free = render(language, true); const pro = render(language, false)
      expect(free).not.toContain(translations[language]['start.status.outside_line'])
      expect(free).not.toContain(translations[language]['start.approximate'])
      expect(free).not.toContain('12 s')
      expect(pro).toContain(translations[language]['start.status.outside_line'])
      expect(pro).toContain(translations[language]['start.approximate'])
      expect(pro).toContain('12 s')
    })
  }
})
