import { shortestAngleDeltaDegrees } from '../../domain/angles'
import { GPS_COURSE_CONSISTENCY_DEGREES } from '../../domain/gpsCourse'
import { calculateStartMetrics, type StartMetricsInput } from '../../domain/startLine'
import { isFreshReliableGps } from '../../domain/windReference'
import type { FilteredGpsReading, LiveGpsReading } from '../../types'

export function calculateLiveStartMetrics(
  input: Omit<StartMetricsInput, 'boatPosition' | 'currentAccuracyMeters' | 'speedKnots' | 'courseDegrees'>,
  gps: LiveGpsReading,
  filteredGps: FilteredGpsReading,
  now = Date.now(),
) {
  // A new raw timestamp must never make an older, deferred/cached COG fresh.
  const fusedCourse = filteredGps.courseDegrees
  const currentFilteredSample = filteredGps.timestamp === gps.timestamp && filteredGps.timestamp !== null &&
    Number.isFinite(filteredGps.timestamp) && filteredGps.timestamp <= now && now - filteredGps.timestamp <= 5000
  const nativeCourseReliable = filteredGps.courseReliable && currentFilteredSample && filteredGps.nativeCourseDegrees !== null &&
    Number.isFinite(filteredGps.nativeCourseDegrees) && filteredGps.nativeCourseDegrees >= 0 &&
    filteredGps.nativeCourseDegrees < 360 && fusedCourse !== null &&
    Math.abs(shortestAngleDeltaDegrees(filteredGps.nativeCourseDegrees, fusedCourse)) <= GPS_COURSE_CONSISTENCY_DEGREES
  // Only the current motion estimate can provide independent position evidence.
  const positionEvidenceAvailable = currentFilteredSample && filteredGps.positionCourseDegrees !== null &&
    Number.isFinite(filteredGps.positionCourseDegrees) && filteredGps.positionCourseDegrees >= 0 &&
    filteredGps.positionCourseDegrees < 360 && filteredGps.accuracyMeters !== null &&
    Number.isFinite(filteredGps.accuracyMeters) && filteredGps.accuracyMeters >= 0
  const positionCourseReliable = positionEvidenceAvailable && fusedCourse !== null &&
    Math.abs(shortestAngleDeltaDegrees(filteredGps.positionCourseDegrees!, fusedCourse)) <= GPS_COURSE_CONSISTENCY_DEGREES
  const sourceConflict = nativeCourseReliable && positionEvidenceAvailable &&
    Math.abs(shortestAngleDeltaDegrees(filteredGps.nativeCourseDegrees!, filteredGps.positionCourseDegrees!)) > GPS_COURSE_CONSISTENCY_DEGREES
  const selectedPosition = positionEvidenceAvailable && fusedCourse !== null &&
    Math.abs(shortestAngleDeltaDegrees(filteredGps.positionCourseDegrees!, fusedCourse)) <= GPS_COURSE_CONSISTENCY_DEGREES
  const courseAccepted = sourceConflict ? selectedPosition : nativeCourseReliable || positionCourseReliable
  const currentSpeed = filteredGps.presentationTimestamp === gps.timestamp && currentFilteredSample &&
    filteredGps.fusedSpeedKnots !== null && Number.isFinite(filteredGps.fusedSpeedKnots) &&
    filteredGps.speedKnots === filteredGps.fusedSpeedKnots ? filteredGps.speedKnots : null
  const freshCourse = isFreshReliableGps(filteredGps, fusedCourse, filteredGps.presentationTimestamp, now) && courseAccepted
  return calculateStartMetrics({
    ...input,
    boatPosition: gps.latitude !== null && gps.longitude !== null && gps.timestamp !== null &&
      Number.isFinite(gps.timestamp) && gps.timestamp <= now && now - gps.timestamp <= 5000
      ? { latitude: gps.latitude, longitude: gps.longitude } : null,
    currentAccuracyMeters: gps.accuracyMeters,
    speedKnots: currentSpeed,
    courseDegrees: freshCourse ? fusedCourse : null,
  })
}
