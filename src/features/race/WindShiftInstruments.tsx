import { useEffect, useRef, useState } from 'react'
import { formatDegrees } from '../../domain/format'
import { shortestAngleDeltaDegrees } from '../../domain/angles'
import {
  createWindInstrumentState,
  clampWindShiftScalePosition,
  stepWindInstrument,
  type WindInstrumentOutput,
} from '../../domain/windShiftInstrument'
import type { CourseState } from '../../types'
import { useTranslation } from '../../i18n/LanguageContext'
import { isUsableWindReference } from '../../domain/windReference'
import { isFreshTacticalHeading, type TacticalHeading } from '../../hooks/useTacticalHeading'

export const emptyOutput: WindInstrumentOutput = {
  state: createWindInstrumentState(),
  liftDots: 0,
  headerDots: 0,
  isReferenced: false,
  estimatedWindHeadingDegrees: null,
  estimatedWindShiftDegrees: null,
  scalePositionDegrees: null,
  courseHeadingDegrees: null,
}

export function useWindShiftInstrumentOutput(
  course: CourseState,
  heading: TacticalHeading,
  alphaDegrees: number,
  indicatorDegreesPerDot: number,
  startGunTimeMs: number | null,
  raceId: string | null,
): WindInstrumentOutput {
  const stateRef = useRef(emptyOutput.state)
  const [output, setOutput] = useState(emptyOutput)
  const windHeading = course.windHeadingDegrees
  const referenceFrame = isUsableWindReference(windHeading, course.windMeasurement) ? 'true-north' : undefined
  const tacticalHeading = heading.degrees
  const resetKey = useRef({ measurement: course.windMeasurement, raceId, eligibleAfter: 0 })

  useEffect(() => {
    if (resetKey.current.measurement !== course.windMeasurement || resetKey.current.raceId !== raceId) {
      stateRef.current = createWindInstrumentState()
      resetKey.current = { measurement: course.windMeasurement, raceId, eligibleAfter: Date.now() }
    }
    const update = () => {
      const next = stepWindInstrument(stateRef.current, {
        nowMs: Date.now(),
        timestamp: heading.timestamp,
        courseDegrees: tacticalHeading,
        courseReliable: isFreshTacticalHeading(heading),
        windHeadingDegrees: windHeading,
        windReferenceFrame: referenceFrame,
        alphaDegrees,
        indicatorDegreesPerDot,
        startGunTimeMs: startGunTimeMs === null ? null : Math.max(startGunTimeMs, resetKey.current.eligibleAfter),
      })
      stateRef.current = next.state
      setOutput((current) => sameVisibleOutput(current, next) ? current : next)
    }

    update()
    if (!isFreshTacticalHeading(heading)) return
    const interval = window.setInterval(update, 1_000)
    return () => window.clearInterval(interval)
  }, [
    alphaDegrees,
    indicatorDegreesPerDot,
    startGunTimeMs,
    raceId,
    course.windMeasurement,
    heading.timestamp,
    tacticalHeading,
    referenceFrame,
    windHeading,
  ])

  return output
}

interface InstrumentProps {
  validReference: boolean
  output: WindInstrumentOutput
}

export function WindShiftDots({ validReference, output }: InstrumentProps) {
  const { t } = useTranslation()

  return (
    <div className="wind-tack-cues">
      <div className="wind-cue-dots header" aria-label={t('sailing.header')}>
        {renderDots(validReference ? output.headerDots : 0, true)}
      </div>
      <div className="wind-cue-dots lift" aria-label={t('sailing.lift')}>
        {renderDots(validReference ? output.liftDots : 0)}
      </div>
    </div>
  )
}

interface WindShiftScaleProps {
  windReference: { w0: number; wvmg: number } | null
  originWindDegrees?: number | null
}

export function WindShiftScale({ windReference, originWindDegrees = null }: WindShiftScaleProps) {
  const { t } = useTranslation()
  const position = windReference === null ? null : clampWindShiftScalePosition(shortestAngleDeltaDegrees(windReference.wvmg, windReference.w0))
  const origin = windReference?.w0 ?? originWindDegrees

  return (
    <div className="wind-shift-scale" aria-label={t('sailing.windShiftScale')}>
      <span className="wind-shift-origin">{origin === null ? '—°' : formatDegrees(origin)}</span>
      <span className="wind-shift-endpoint start">−30°</span>
      <span className="wind-shift-endpoint end">+30°</span>
      <div className="wind-shift-track" aria-hidden="true">
        {[1, 2, 4, 5].map((position) => (
          <span key={position} className="wind-shift-tick" style={{ left: `${position * 100 / 6}%` }} />
        ))}
        <span className="wind-shift-center-tick" />
        {position !== null ? (
          <span
            className="wind-shift-marker"
            style={{ left: `${((position + 30) / 60) * 100}%` }}
          />
        ) : null}
      </div>
    </div>
  )
}

function renderDots(activeCount: number, fromCenterOnLeft = false) {
  return [0, 1, 2].map((index) => (
    <span key={index} className={`wind-cue-dot ${(fromCenterOnLeft ? index >= 3 - activeCount : index < activeCount) ? 'active' : ''}`} />
  ))
}

function sameVisibleOutput(first: WindInstrumentOutput, second: WindInstrumentOutput): boolean {
  return first.liftDots === second.liftDots && first.headerDots === second.headerDots &&
    first.scalePositionDegrees === second.scalePositionDegrees && first.isReferenced === second.isReferenced &&
    first.state.originWindHeadingDegrees === second.state.originWindHeadingDegrees &&
    first.state.alphaDegrees === second.state.alphaDegrees
}
