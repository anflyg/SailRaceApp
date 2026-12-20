import { useEffect, useRef } from 'react'
import type { AppLanguage } from '../../i18n/translations'
import type { SpeechSettings, SpokenInstrument } from '../../services/appSettingsStorage'
import { speak } from '../../services/spokenAccessibility'

type Values = Record<SpokenInstrument, string | null>
export function useSpokenInstruments(settings: SpeechSettings | undefined, values: Values, language: AppLanguage, lift: number, header: number, degreesPerDot: number) {
  const latest = useRef({ values, language })
  latest.current = { values, language }
  const speed = settings?.speed
  const vmg = settings?.vmg
  const heading = settings?.heading
  useEffect(() => {
    if (!speed?.enabled) return
    const timer = window.setInterval(() => { const { values, language } = latest.current; if (document.visibilityState === 'visible' && values.speed !== null) speak(`${language === 'sv' ? 'Fart' : 'Speed'} ${values.speed}`, language) }, speed.interval * 1000)
    return () => window.clearInterval(timer)
  }, [speed?.enabled, speed?.interval])
  useEffect(() => {
    if (!vmg?.enabled) return
    const timer = window.setInterval(() => { const { values, language } = latest.current; if (document.visibilityState === 'visible' && values.vmg !== null) speak(`VMG ${values.vmg}`, language) }, vmg.interval * 1000)
    return () => window.clearInterval(timer)
  }, [vmg?.enabled, vmg?.interval])
  useEffect(() => {
    if (!heading?.enabled) return
    const timer = window.setInterval(() => { const { values, language } = latest.current; if (document.visibilityState === 'visible' && values.heading !== null) speak(`${language === 'sv' ? 'Kurs' : 'Heading'} ${values.heading}`, language) }, heading.interval * 1000)
    return () => window.clearInterval(timer)
  }, [heading?.enabled, heading?.interval])
  const previous = useRef({ lift, header })
  useEffect(() => {
    const changed = previous.current.lift !== lift || previous.current.header !== header
    previous.current = { lift, header }
    if (document.visibilityState !== 'visible' || !settings?.windShift || !changed || (!lift && !header)) return
    const label = language === 'sv' ? (lift ? 'Lovat' : 'Fallit') : (lift ? 'Lifted' : 'Header')
    speak(`${label} ${(lift || header) * degreesPerDot} ${language === 'sv' ? 'grader' : 'degrees'}`, language)
  }, [lift, header, degreesPerDot, language, settings?.windShift])
}
