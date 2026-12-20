import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { LanguageProvider } from '../../src/i18n/LanguageContext'
import { defaultSpeechSettings } from '../../src/services/appSettingsStorage'
const calls: { method: string; options: { text?: string } }[] = []
Object.assign(window, { speechCalls: calls, CapacitorCustomPlatform: { name: 'ios' }, Capacitor: {
  PluginHeaders: [{ name: 'SpokenAccessibility', methods: ['speak', 'startSignal'].map(name => ({ name, rtype: 'promise' })) }],
  nativePromise: (_plugin: string, method: string, options: { text?: string }) => { calls.push({ method, options }); return Promise.resolve() },
} })
const { useSpokenInstruments } = await import('../../src/features/race/useSpokenInstruments')
const { StartTimerView } = await import('../../src/features/timer/StartTimerView')
const gps = { status: 'idle', error: null, latitude: null, longitude: null, accuracyMeters: null, speedKnots: null, courseDegrees: null, courseReliable: false, timestamp: null } as const
const course = { points: { startA: null, startB: null, kryss1: null, lans1: null }, windHeadingDegrees: null }
function Instruments({ lift, header, valid }: { lift: number; header: number; valid: boolean }) {
  const settings = defaultSpeechSettings()
  settings.speed = { enabled: true, interval: 15 }; settings.vmg = { enabled: true, interval: 30 }; settings.heading = { enabled: true, interval: 60 }; settings.windShift = true
  useSpokenInstruments(settings, { speed: valid ? '5,2' : null, vmg: valid ? '3,5' : null, heading: valid ? '130' : null }, 'sv', lift, header, 5)
  return null
}
function App() {
  const [tab, setTab] = useState('race'); const [lift, setLift] = useState(0); const [header, setHeader] = useState(0); const [valid, setValid] = useState(true)
  Object.assign(window, { setTab, setLift, setHeader, setValid })
  return <LanguageProvider language="sv" setLanguage={() => {}}>{tab === 'race' ? <Instruments lift={lift} header={header} valid={valid} /> : tab === 'timer' ? <StartTimerView spokenCountdown selectedMinutes={1} course={course} gps={gps} startMotion={null} onSelectedMinutesChange={() => {}} /> : null}</LanguageProvider>
}
createRoot(document.getElementById('root')!).render(<App />)
