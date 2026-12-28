import { ProValue } from '../../components/CommercialAccess'
import { useSpokenInstruments } from './useSpokenInstruments'
import { currentVmg } from './vmgDisplay'
import { formatSignedDegrees, formatDegrees, formatKnots, formatSignedKnots } from '../../domain/format'
import { useTranslation } from '../../i18n/LanguageContext'
import { normalizeDegrees } from '../../domain/angles'
import { COURSE_SAMPLE_MAX_AGE_MS, getWindRelativeCourseDegrees } from '../../domain/windShiftInstrument'
import { isFreshReliableVmgGps, isUsableWindReference } from '../../domain/windReference'
import { useEffect, useState } from 'react'
import { RecordingControl } from '../../components/RecordingControl'
import { WindShiftDots, WindShiftScale, emptyOutput } from './WindShiftInstruments'
import type { WindInstrumentOutput } from '../../domain/windShiftInstrument'
import { isFreshTacticalHeading, NO_TACTICAL_HEADING, type TacticalHeading } from '../../hooks/useTacticalHeading'
import type { CompassDisplayMode, SpeechSettings } from '../../services/appSettingsStorage'
import type { CourseState, FilteredGpsReading, Race, RollPitchValues } from '../../types'

interface RaceDashboardViewProps {
  onUpgrade?: () => void
  speechSettings?: SpeechSettings
  windShiftDegreesPerDot?: number
  motionTime?: number
  displayedSpeedKnots?: number | null
  liveRaceVmg?: { value: number | null }
  raceWindReference?: { w0: number; wvmg: number } | null
  course: CourseState
  gps: FilteredGpsReading
  rollPitch?: RollPitchValues | null
  heading?: TacticalHeading
  compassDisplayMode: CompassDisplayMode
  laylineAlphaDegrees: number
  windInstrumentOutput?: WindInstrumentOutput
  recordingActive?: boolean
  onStopRecording?: () => void
  raceReference?: Pick<Race, 'course' | 'windMeasurement'> & Partial<Pick<Race, 'id'>> | null
}

export function RaceDashboardView({
  course,
  onUpgrade,
  speechSettings,
  windShiftDegreesPerDot = 5,
  motionTime,
  displayedSpeedKnots,
  liveRaceVmg,
  raceWindReference = null,
  gps,
  heading = NO_TACTICAL_HEADING,
  rollPitch = null,
  compassDisplayMode,
  laylineAlphaDegrees,
  windInstrumentOutput = emptyOutput,
  recordingActive = false,
  onStopRecording = () => {},
  raceReference = null,
}: RaceDashboardViewProps) {
  const { t, language } = useTranslation()
  const speedKnots = displayedSpeedKnots === undefined ? gps.speedKnots : displayedSpeedKnots
  const windReferenceCompatible = isUsableWindReference(course.windHeadingDegrees, course.windMeasurement)
  const [freshnessTick, setFreshnessTick] = useState(0)
  useEffect(() => {
    if (motionTime !== undefined) return
    const now = Date.now()
    const times = [gps.timestamp, gps.presentationTimestamp].filter((value): value is number =>
      typeof value === 'number' && Number.isFinite(value) && value + COURSE_SAMPLE_MAX_AGE_MS + 1 > now)
    if (!times.length) return
    const remaining = Math.min(...times) + COURSE_SAMPLE_MAX_AGE_MS + 1 - now
    const timeout = window.setTimeout(() => setFreshnessTick((tick) => tick + 1), remaining)
    return () => window.clearTimeout(timeout)
  }, [gps.timestamp, gps.presentationTimestamp, freshnessTick, motionTime])
  const freshDisplayCourse = isFreshTacticalHeading(heading)
  const freshVmgCourse = isFreshReliableVmgGps(gps, motionTime)
  const matchingWindReference = windReferenceCompatible && course.windHeadingDegrees !== null &&
    windInstrumentOutput.state.originWindHeadingDegrees === normalizeDegrees(course.windHeadingDegrees) &&
    windInstrumentOutput.state.alphaDegrees === laylineAlphaDegrees
  const courseHeading = compassDisplayMode === 'wind-relative' &&
    windReferenceCompatible && course.windHeadingDegrees !== null
    ? freshDisplayCourse && heading.degrees !== null
      ? getWindRelativeCourseDegrees(heading.degrees, course.windHeadingDegrees)
      : null
    : freshDisplayCourse ? heading.degrees : null
  const hasDisplayCourse = courseHeading !== null
  const matchesRace = !raceReference || (isUsableWindReference(raceReference.course?.windDirectionDegrees, raceReference.windMeasurement, raceReference.id) &&
    isUsableWindReference(course.windHeadingDegrees, raceReference.windMeasurement, raceReference.id))
  const scaleOrigin = raceReference
    ? (isUsableWindReference(raceReference.course?.windDirectionDegrees, raceReference.windMeasurement, raceReference.id) ? raceReference.course!.windDirectionDegrees! : null)
    : (windReferenceCompatible ? course.windHeadingDegrees : null)
  const legacyReason = course.windHeadingDegrees === null ? 'sailing.vmgMissingWind' :
    course.windMeasurement && course.windMeasurement.referenceFrame !== 'true-north' ? 'sailing.vmgNorth' :
    !windReferenceCompatible ? 'sailing.vmgQuality' :
    !matchesRace ? 'sailing.vmgRaceMismatch' : !freshVmgCourse ? 'sailing.vmgGps' : null
  const rawVmg = currentVmg(course, gps, raceReference, liveRaceVmg, motionTime)
  const velocityMadeGood = rawVmg === null || speedKnots === null || gps.speedKnots === null ? null :
    liveRaceVmg ? rawVmg : gps.speedKnots === 0 ? 0 : rawVmg * speedKnots / gps.speedKnots
  const reason = liveRaceVmg ? (velocityMadeGood === null ? legacyReason ?? 'sailing.vmgRaceMismatch' : null) : legacyReason
  const velocityValue = velocityMadeGood !== null ? formatSignedKnots(velocityMadeGood) : '--'
  const velocityLabel = t('sailing.vmgWind')
  const velocityClassName = course.windHeadingDegrees !== null ? 'velocity-mode-vmg' : 'velocity-mode-unset'
  const validDots = matchingWindReference && freshDisplayCourse
  useSpokenInstruments(speechSettings, {
    speed: speedKnots !== null && Number.isFinite(speedKnots) ? formatKnots(speedKnots) : null,
    vmg: !onUpgrade && velocityMadeGood !== null && Number.isFinite(velocityMadeGood) ? velocityValue : null,
    heading: !onUpgrade && courseHeading !== null && Number.isFinite(courseHeading) ? formatDegrees(courseHeading).replace('°', '') : null,
  }, language, !onUpgrade && validDots ? windInstrumentOutput.liftDots : 0, !onUpgrade && validDots ? windInstrumentOutput.headerDots : 0, windShiftDegreesPerDot)

  return (
    <section className="view-section race-view">
      <div className="race-grid with-wind-cues">
        <div className="metric-box speed-with-attitude" aria-label={t('sailing.speed')}>
          <div className="speed-secondary-row">
            <span className="sailing-roll"><span><small>R</small> {onUpgrade ? <ProValue onClick={onUpgrade} /> : rollPitch && Number.isFinite(rollPitch.rollDegrees) ? formatSignedDegrees(rollPitch.rollDegrees) : '—'}</span></span>
            <span className="sailing-pitch"><span><small>S</small> {onUpgrade ? <ProValue onClick={onUpgrade} /> : rollPitch && Number.isFinite(rollPitch.pitchDegrees) ? formatSignedDegrees(rollPitch.pitchDegrees) : '—'}</span></span>
          </div>
          <span className="metric-value">{speedKnots !== null ? formatKnots(speedKnots) : '--'}</span>
          <span className="metric-label">{t('sailing.speed')}</span>
        </div>

        <WindShiftDots validReference={!onUpgrade && matchingWindReference && freshDisplayCourse} output={onUpgrade ? emptyOutput : windInstrumentOutput} />

        <div className="metric-box" aria-label={t('sailing.heading')}>
          <span className="metric-value">{onUpgrade ? <ProValue onClick={onUpgrade} /> : hasDisplayCourse ? formatDegrees(courseHeading) : '--'}</span>
          <span className="metric-label">{t('sailing.heading')}</span>
        </div>

        <div className={`metric-box velocity-made-good ${velocityClassName}`} aria-label={velocityLabel}>
          <span className="metric-value">{onUpgrade ? <ProValue onClick={onUpgrade} /> : velocityValue}</span>
          <span className="metric-label">{velocityLabel}</span>
          {!onUpgrade && reason ? <span className="vmg-unavailable-reason">{t(reason)}</span> : null}
        </div>
      </div>

      <div className="race-instrument-footer with-wind-scale">
        {onUpgrade ? <ProValue onClick={onUpgrade} /> : <WindShiftScale windReference={raceWindReference} originWindDegrees={scaleOrigin} />}
      </div>
      {recordingActive ? <RecordingControl active onStop={onStopRecording} compact showStatus={false} /> : null}
    </section>
  )
}
