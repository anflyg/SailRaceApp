import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { isFreshTacticalHeading, NO_TACTICAL_HEADING } from '../domain/tacticalHeading'
import { StartTimerView } from '../features/timer/StartTimerView'
import { calculateLiveStartMetrics } from '../features/timer/liveStartMetrics'
import { RaceDashboardView } from '../features/race/RaceDashboardView'
import { useWindShiftInstrumentOutput } from '../features/race/WindShiftInstruments'
import { useGpsPresentation } from '../hooks/useFilteredGps'
import { useLiveGps } from '../hooks/useLiveGps'
import { useRaceVmgWind } from '../hooks/useRaceVmgWind'
import { LanguageProvider } from '../i18n/LanguageContext'
import type { AppLanguage } from '../i18n/translations'
import { createSimulatedGpsSource } from './simulatedGpsSource'
import { createSailingSimulator } from './sailingSimulator'
import { FULL_RACE_CONFIG, FULL_RACE_DURATION_SECONDS, fullRaceCourse } from './fullRace'

const RACE_ID = 'synthetic-full-race'
declare global {
  interface Window { __FULL_RACE_STATUS__?: { elapsed: number; active: boolean; gun: boolean; vmg: number | null; wind: { w0: number; wvmg: number } | null; ttl: number | null; burn: number | null } }
}

/** A dedicated entry point: no race storage, recording, auth UI or sync. */
export function FullRaceApp() {
  const [language, setLanguage] = useState<AppLanguage>('en')
  const course = useMemo(fullRaceCourse, [])
  const [source] = useState(() => createSimulatedGpsSource(createSailingSimulator(FULL_RACE_CONFIG), Date.now))
  const [elapsed, setElapsed] = useState(0)
  const [raceId, setRaceId] = useState<string | null>(null)
  const [gun, setGun] = useState<number | null>(null)
  const [showRace, setShowRace] = useState(false)
  const finished = useRef(false)
  const { gps, motion, startMotion } = useLiveGps(true, source)
  const filtered = useGpsPresentation(gps, motion)
  const syntheticHeading = { degrees: source.currentSample().targetCourseDegrees, timestamp: gps.timestamp }
  const heading = isFreshTacticalHeading(syntheticHeading) ? syntheticHeading : NO_TACTICAL_HEADING
  const vmg = useRaceVmgWind(raceId, course, heading, 90, filtered, true)
  const wind = useWindShiftInstrumentOutput(course, heading, 90, 5, gun, raceId)
  const begin = vmg.begin
  const invalidate = vmg.invalidate
  useEffect(() => {
    const timer = window.setInterval(() => {
      const sample = source.advance()
      setElapsed(sample.elapsedTimeSeconds)
      if (sample.elapsedTimeSeconds >= FULL_RACE_DURATION_SECONDS) window.clearInterval(timer)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [source])
  useEffect(() => {
    if (elapsed < FULL_RACE_DURATION_SECONDS || finished.current) return
    finished.current = true
    invalidate()
    setRaceId(null)
    setGun(null)
  }, [elapsed, invalidate])
  useEffect(() => {
    const metrics = calculateLiveStartMetrics({ startA: course.points.startA, startB: course.points.startB,
      countdownSeconds: 60 - elapsed, phoneToBowMeters: 0 }, gps, startMotion)
    window.__FULL_RACE_STATUS__ = { elapsed, active: raceId !== null, gun: gun !== null, vmg: vmg.value,
      wind: vmg.windReference, ttl: metrics.ttlSeconds, burn: metrics.burnSeconds }
    return () => { delete window.__FULL_RACE_STATUS__ }
  }, [course, elapsed, startMotion, gps, gun, raceId, vmg.value, vmg.windReference])
  const start = useCallback(() => {
    setRaceId(RACE_ID)
    return { raceId: RACE_ID, revision: 1 }
  }, [])
  const startGun = useCallback(() => {
    const time = Date.now()
    begin(RACE_ID, time, course)
    setGun(time)
    return true
  }, [begin, course])
  const finishCountdown = useCallback(() => setShowRace(true), [])
  return <LanguageProvider language={language} setLanguage={setLanguage}>
    <div className={`app-shell ${showRace ? 'race' : 'timer'}`}><main className="app-panel">
      {showRace ? <RaceDashboardView course={course} gps={filtered} heading={heading} compassDisplayMode="normal"
        laylineAlphaDegrees={90} windInstrumentOutput={wind} recordingActive={raceId !== null}
        liveRaceVmg={{ value: vmg.value }} raceWindReference={vmg.windReference} /> :
        <StartTimerView autoStart selectedMinutes={1} course={course} gps={gps} startMotion={startMotion} heading={heading}
          onSelectedMinutesChange={() => {}} onCountdownStart={start} onStartGun={startGun}
          onFinish={finishCountdown} recordingActive={raceId !== null} />}
    </main></div>
  </LanguageProvider>
}
