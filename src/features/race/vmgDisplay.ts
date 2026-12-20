import { calculateVelocityMadeGood } from '../../domain/navigation'
import { isFreshReliableVmgGps, isUsableWindReference } from '../../domain/windReference'
import type { CourseState, FilteredGpsReading, Race } from '../../types'

type RaceReference = Pick<Race, 'course' | 'windMeasurement'> & Partial<Pick<Race, 'id'>>

export function currentVmg(course: CourseState, gps: FilteredGpsReading, raceReference: RaceReference | null, liveRaceVmg?: { value: number | null }, now?: number): number | null {
  if (!isFreshReliableVmgGps(gps, now)) return null
  if (liveRaceVmg) return liveRaceVmg.value
  const matchesRace = !raceReference || (isUsableWindReference(raceReference.course?.windDirectionDegrees, raceReference.windMeasurement, raceReference.id) &&
    isUsableWindReference(course.windHeadingDegrees, raceReference.windMeasurement, raceReference.id))
  return matchesRace && isUsableWindReference(course.windHeadingDegrees, course.windMeasurement) && gps.speedKnots !== null && gps.courseDegrees !== null
    ? calculateVelocityMadeGood(gps.speedKnots, gps.courseDegrees, course.windHeadingDegrees)
    : null
}
