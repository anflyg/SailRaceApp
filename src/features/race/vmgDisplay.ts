import { useState } from 'react'
import { calculateVelocityMadeGood } from '../../domain/navigation'
import { isFreshReliableVmgGps, isUsableWindReference } from '../../domain/windReference'
import type { CourseState, FilteredGpsReading, Race } from '../../types'

interface VmgDisplay {
  context: string | null
  value: number | null
}

/** Numeric-label state only; never a source of instrument or recorded values. */
export function nextVmgDisplay(previous: VmgDisplay | null, context: string | null, current: number | null): VmgDisplay {
  const value = context === null ? null : current !== null && Number.isFinite(current) ? current
    : previous?.context === context ? previous.value : null
  return previous && previous.context === context && previous.value === value ? previous : { context, value }
}

type RaceReference = Pick<Race, 'course' | 'windMeasurement'> & Partial<Pick<Race, 'id'>>
interface VmgDisplayInput {
  context: string | null
  course: CourseState
  gps: FilteredGpsReading
  recordingActive: boolean
  raceReference: RaceReference | null
  liveRaceVmg?: { value: number | null }
  raceWindReference: { w0: number; wvmg: number } | null
}

/** Current validated VMG only. Retention never enters this calculation. */
export function currentVmg(course: CourseState, gps: FilteredGpsReading, raceReference: RaceReference | null, liveRaceVmg?: { value: number | null }): number | null {
  if (!isFreshReliableVmgGps(gps)) return null
  if (liveRaceVmg) return liveRaceVmg.value
  const matchesRace = !raceReference || (isUsableWindReference(raceReference.course?.windDirectionDegrees, raceReference.windMeasurement, raceReference.id) &&
    isUsableWindReference(course.windHeadingDegrees, raceReference.windMeasurement, raceReference.id))
  return matchesRace && isUsableWindReference(course.windHeadingDegrees, course.windMeasurement) && gps.speedKnots !== null && gps.courseDegrees !== null
    ? calculateVelocityMadeGood(gps.speedKnots, gps.courseDegrees, course.windHeadingDegrees)
    : null
}

/** AppShell owns this transient label state, so tab navigation cannot discard it. */
export function useVmgDisplay({ context, course, gps, recordingActive, raceReference, liveRaceVmg, raceWindReference }: VmgDisplayInput): number | null {
  const current = currentVmg(course, gps, raceReference, liveRaceVmg)
  const matchesRace = !raceReference || (isUsableWindReference(raceReference.course?.windDirectionDegrees, raceReference.windMeasurement, raceReference.id) &&
    isUsableWindReference(course.windHeadingDegrees, raceReference.windMeasurement, raceReference.id))
  const displayContext = context !== null && isUsableWindReference(course.windHeadingDegrees, course.windMeasurement) &&
    (liveRaceVmg ? raceWindReference !== null : matchesRace)
    ? JSON.stringify([context, recordingActive, raceReference?.id, course.windHeadingDegrees,
      course.windMeasurement, raceReference?.windMeasurement, raceWindReference, !!liveRaceVmg])
    : null
  const [held, setHeld] = useState(() => nextVmgDisplay(null, displayContext, current))
  const display = nextVmgDisplay(held, displayContext, current)
  if (display !== held) setHeld(display)
  return display.value
}
