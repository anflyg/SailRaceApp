import { NO_TACTICAL_HEADING } from '../../domain/tacticalHeading'
import { GOOD_GPS_ACCURACY_METERS } from '../../domain/gps'
import { normalizeDegrees } from '../../domain/angles'
import { bowPosition } from '../../domain/bowGeometry'
import { calculateStartMetrics, KNOTS_TO_METERS_PER_SECOND, projectStartLineCrossing, type StartMetricsInput } from '../../domain/startLine'
import { START_FIX_APPROXIMATE_AGE_MS, START_FIX_MAX_AGE_MS, type StartMotionEstimate } from '../../domain/startMotion'
import type { LiveGpsReading } from '../../types'

export function calculateLiveStartMetrics(
  input: Omit<StartMetricsInput, 'boatPosition' | 'currentAccuracyMeters' | 'speedKnots' | 'courseDegrees'>,
  gps: LiveGpsReading,
  motion: StartMotionEstimate | null,
  now = Date.now(),
) {
  const age = gps.timestamp === null ? Infinity : now - gps.timestamp
  const fresh = age >= 0 && age <= START_FIX_MAX_AGE_MS && (gps.status === 'watching' || gps.status === 'requesting')
  const boatPosition = fresh && gps.latitude !== null && gps.longitude !== null
    ? { latitude: gps.latitude, longitude: gps.longitude } : null
  const current = fresh && motion?.timestamp === gps.timestamp ? motion : null
  const metrics = calculateStartMetrics({
    ...input,
    boatPosition,
    currentAccuracyMeters: gps.accuracyMeters,
    speedKnots: current?.speedKnots ?? null,
    courseDegrees: current?.courseDegrees ?? null,
  }, now)
  if (metrics.ttlSeconds === null || !current || current.speedKnots === null || current.courseDegrees === null ||
      !boatPosition || !input.startA || !input.startB) return { ...metrics, approximate: false }

  const bow = bowPosition(boatPosition, input.phoneToBowMeters ?? 0, input.heading ?? NO_TACTICAL_HEADING, now)
  if (!bow) return { ...metrics, approximate: false }
  const ttl = metrics.ttlSeconds
  const projection = projectStartLineCrossing({
    boatPosition: bow, startA: input.startA, startB: input.startB,
    speedKnots: current.speedKnots, courseDegrees: current.courseDegrees,
  })
  // Horizontal GPS error can move an otherwise valid ray past an endpoint.
  const positionUncertain = projection !== null && gps.accuracyMeters! >= projection.lateralClearanceMeters
  // Probe the same finite segment at the bounds of current angular and speed evidence.
  const slow = current.speedKnots - current.speedError
  const largeChange = [-1, 1].some(sign => {
    const bound = projectStartLineCrossing({
      boatPosition: bow, startA: input.startA!, startB: input.startB!,
      speedKnots: slow, courseDegrees: normalizeDegrees(current.courseDegrees! + sign * current.courseError),
    })
    return bound === null || Math.abs(bound.seconds - ttl) > Math.max(2, ttl * 0.3) ||
      gps.accuracyMeters! >= bound.lateralClearanceMeters
  })
  return { ...metrics, approximate: current.approximate || gps.accuracyMeters! > GOOD_GPS_ACCURACY_METERS || age > START_FIX_APPROXIMATE_AGE_MS || metrics.status === 'line_unreliable' ||
    positionUncertain || largeChange || gps.accuracyMeters! / (current.speedKnots * KNOTS_TO_METERS_PER_SECOND) > 2 }
}
