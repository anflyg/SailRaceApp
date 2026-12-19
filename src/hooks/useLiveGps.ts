import { useEffect, useRef, useState } from 'react'
import { GpsMotionEstimator, type GpsMotionEstimate } from '../domain/gpsMotion'
import { NO_TACTICAL_HEADING, type TacticalHeading } from '../domain/tacticalHeading'
import { StartMotionEstimator, type StartMotionEstimate } from '../domain/startMotion'
import { normalizeDegrees } from '../domain/angles'
import { capacitorGpsSource } from '../services/gps/capacitorGpsSource'
import type { GpsPosition, GpsSource, GpsSourceOptions } from '../services/gps/gpsSource'
import type { LiveGpsReading, LiveGpsStatus } from '../types'

const METERS_PER_SECOND_TO_KNOTS = 1.943844

export const MIN_RELIABLE_COURSE_SPEED_KNOTS = 1.5

const initialReading: LiveGpsReading = {
  status: 'idle',
  error: null,
  latitude: null,
  longitude: null,
  accuracyMeters: null,
  speedKnots: null,
  courseDegrees: null,
  courseReliable: false,
  timestamp: null,
}

const liveGpsOptions: GpsSourceOptions = {
  enableHighAccuracy: true,
  timeout: 10000,
  maximumAge: 1000,
  minimumUpdateInterval: 1000,
  interval: 1000,
}

function finiteNumberOrNull(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function validAccuracy(value: number | null): number | null {
  return value !== null && Number.isFinite(value) && value >= 0 ? value : null
}

function speedMetersPerSecondToKnots(speedMetersPerSecond: number | null): number | null {
  if (speedMetersPerSecond === null || speedMetersPerSecond < 0) {
    return null
  }

  return speedMetersPerSecond * METERS_PER_SECOND_TO_KNOTS
}

function normalizeGpsCourse(courseDegrees: number | null): number | null {
  if (courseDegrees === null || courseDegrees < 0) {
    return null
  }

  return normalizeDegrees(courseDegrees)
}

export function gpsReadingFromPosition(position: GpsPosition, status: LiveGpsStatus): LiveGpsReading {
  const speedKnots = speedMetersPerSecondToKnots(finiteNumberOrNull(position.speedMetersPerSecond))
  const courseDegrees = normalizeGpsCourse(finiteNumberOrNull(position.courseDegrees))
  const courseReliable =
    courseDegrees !== null &&
    speedKnots !== null &&
    speedKnots >= MIN_RELIABLE_COURSE_SPEED_KNOTS

  return {
    status,
    error: null,
    latitude: finiteNumberOrNull(position.latitude),
    longitude: finiteNumberOrNull(position.longitude),
    accuracyMeters: finiteNumberOrNull(position.accuracyMeters),
    speedKnots,
    courseDegrees,
    courseReliable,
    timestamp: finiteNumberOrNull(position.timestamp),
    ...(position.speedAccuracyMetersPerSecond === undefined ? {} : { speedAccuracyMetersPerSecond: validAccuracy(position.speedAccuracyMetersPerSecond) }),
    ...(position.courseAccuracyDegrees === undefined ? {} : { courseAccuracyDegrees: validAccuracy(position.courseAccuracyDegrees) }),
  }
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }

  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string') {
      return message
    }
  }

  return 'gps_unavailable'
}

export function useLiveGps(enabled = true, gpsSource: GpsSource = capacitorGpsSource, heading: TacticalHeading = NO_TACTICAL_HEADING, maneuverHeading: TacticalHeading = NO_TACTICAL_HEADING) {
  const [reading, setReading] = useState(initialReading)
  const [motion, setMotion] = useState<GpsMotionEstimate | null>(null)
  const [startMotion, setStartMotion] = useState<StartMotionEstimate | null>(null)
  const startEstimator = useRef<StartMotionEstimator | null>(null)
  useEffect(() => {
    if (startEstimator.current?.observeHeading(maneuverHeading, gpsSource.now?.() ?? Date.now())) setStartMotion(null)
  }, [maneuverHeading, gpsSource])
  const headingRef = useRef(heading)
  useEffect(() => { headingRef.current = heading }, [heading])

  useEffect(() => {
    if (!enabled) {
      setReading(initialReading)
      setMotion(null)
      setStartMotion(null)
      return
    }
    let stop: (() => void) | null = null

    const start = () => {
      const controller = new AbortController()
      let cancelled = false
      let watchId: string | null = null
      let latestTimestamp: number | null = null
      const estimator = new GpsMotionEstimator()
      const start = new StartMotionEstimator()
      startEstimator.current = start
      setStartMotion(null)
      setReading({ ...initialReading, status: 'requesting' })
      setMotion(null)

      const updateStatus = (status: LiveGpsStatus, error: string | null = null) => {
        if (!cancelled) setReading(current => ({ ...current, status, error }))
      }
      const ingest = (position: GpsPosition, status: LiveGpsStatus) => {
        if (cancelled) return
        const next = gpsReadingFromPosition(position, status)
        const timestamp = next.timestamp
        if (latestTimestamp !== null && timestamp !== null && timestamp <= latestTimestamp) {
          gpsSource.onIngest?.(timestamp === latestTimestamp ? 'duplicate' : 'outOfOrder', timestamp)
          return
        }
        const estimate = estimator.add(next, headingRef.current, gpsSource.now?.() ?? Date.now())
        gpsSource.onIngest?.(estimate ? 'processed' : 'invalid', timestamp)
        if (!estimate) return
        latestTimestamp = estimate.timestamp
        setReading(next)
        setMotion(estimate)
        setStartMotion(start.add(next, estimate.scalarSpeed))
      }
      const watch = async () => {
        if (!gpsSource.isAvailable()) { updateStatus('unavailable', 'gps_unsupported'); return }
        try {
          const permission = await gpsSource.requestPermission()
          if (cancelled) return
          if (permission !== 'granted') { updateStatus('error', 'gps_permission_denied'); return }
          if (gpsSource.getCurrentPosition) {
            const position = await gpsSource.getCurrentPosition(liveGpsOptions)
            if (cancelled) return
            ingest(position, 'requesting')
          }
          // Ingest at the source boundary. React may present only the final fix in a native batch.
          watchId = await gpsSource.watchPosition(liveGpsOptions, (position, error) => {
            if (cancelled) return
            if (error) updateStatus('error', getErrorMessage(error))
            else if (!position) updateStatus('unavailable', 'gps_position_missing')
            else ingest(position, 'watching')
          }, controller.signal)
          if (cancelled) await gpsSource.clearWatch(watchId)
          else setReading(current => current.status === 'requesting' ? { ...current, status: 'watching' } : current)
        } catch (error) {
          updateStatus('error', getErrorMessage(error))
        }
      }
      void watch()
      return () => {
        cancelled = true
        controller.abort()
        if (startEstimator.current === start) startEstimator.current = null
        if (watchId !== null) void gpsSource.clearWatch(watchId).catch(() => undefined)
      }
    }

    const updateVisibility = () => {
      if (gpsSource.foregroundOnly && document.visibilityState !== 'visible') {
        stop?.()
        stop = null
        setReading(initialReading)
        setMotion(null)
        setStartMotion(null)
      } else if (!stop) stop = start()
    }
    updateVisibility()
    if (gpsSource.foregroundOnly) document.addEventListener('visibilitychange', updateVisibility)
    return () => {
      document.removeEventListener('visibilitychange', updateVisibility)
      stop?.()
    }
  }, [enabled, gpsSource])

  return { gps: enabled ? reading : initialReading, motion: enabled ? motion : null, startMotion: enabled ? startMotion : null }
}
