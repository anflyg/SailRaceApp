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
  // Require a current source supporting the fusion result, not display COG.
  const supportedCourse = [filteredGps.nativeCourseDegrees, filteredGps.positionCourseDegrees].some(source =>
    source !== null && Number.isFinite(source) && source >= 0 && source <= 360 && filteredGps.courseDegrees !== null &&
    Math.abs(shortestAngleDeltaDegrees(source, filteredGps.courseDegrees)) <= GPS_COURSE_CONSISTENCY_DEGREES)
  const freshMotion = filteredGps.presentationTimestamp === gps.timestamp && filteredGps.timestamp === gps.timestamp &&
    isFreshReliableGps(filteredGps, filteredGps.courseDegrees, filteredGps.presentationTimestamp, now) && supportedCourse &&
    filteredGps.fusedSpeedKnots !== null && Number.isFinite(filteredGps.fusedSpeedKnots)
  return calculateStartMetrics({
    ...input,
    boatPosition: gps.latitude !== null && gps.longitude !== null && gps.timestamp !== null &&
      Number.isFinite(gps.timestamp) && gps.timestamp <= now && now - gps.timestamp <= 5000
      ? { latitude: gps.latitude, longitude: gps.longitude } : null,
    currentAccuracyMeters: gps.accuracyMeters,
    speedKnots: filteredGps.speedKnots,
    courseDegrees: freshMotion ? filteredGps.courseDegrees : null,
  })
}
