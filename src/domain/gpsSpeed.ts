const EARTH_RADIUS_METERS = 6_371_000
const METERS_PER_SECOND_TO_KNOTS = 1.943844

export const GPS_SPEED_SOURCE_AGREEMENT_KNOTS = 1.5
export const GPS_SPEED_COORDS_WEIGHT = 0.7
export const GPS_SPEED_MAX_REASONABLE_KNOTS = 60
export const GPS_SPEED_MAX_POSITION_ACCURACY_METERS = 25
export const GPS_SPEED_MIN_POSITION_BASELINE_MS = 3000
export const GPS_SPEED_MAX_POSITION_BASELINE_MS = 5000
export const GPS_SPEED_LAST_KNOWN_GRACE_MS = 4000

export interface GpsSpeedPosition {
  latitude: number | null
  longitude: number | null
  accuracyMeters: number | null
  timestamp: number | null
}

export interface LastKnownGpsSpeed {
  speedKnots: number
  observedAt: number
}

export interface GpsSpeedFusionState {
  disagreementCount: number
  disagreementDirection: -1 | 1 | null
}

export function createGpsSpeedFusionState(): GpsSpeedFusionState {
  return { disagreementCount: 0, disagreementDirection: null }
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180
}

function isReasonableSpeed(speedKnots: number | null): speedKnots is number {
  return (
    speedKnots !== null &&
    Number.isFinite(speedKnots) &&
    speedKnots >= 0 &&
    speedKnots <= GPS_SPEED_MAX_REASONABLE_KNOTS
  )
}

export function isReliableGpsSpeedPosition(
  position: GpsSpeedPosition,
): position is GpsSpeedPosition & {
  latitude: number
  longitude: number
  accuracyMeters: number
  timestamp: number
} {
  return (
    position.latitude !== null &&
    Number.isFinite(position.latitude) &&
    position.latitude >= -90 &&
    position.latitude <= 90 &&
    position.longitude !== null &&
    Number.isFinite(position.longitude) &&
    position.longitude >= -180 &&
    position.longitude <= 180 &&
    position.accuracyMeters !== null &&
    Number.isFinite(position.accuracyMeters) &&
    position.accuracyMeters >= 0 &&
    position.accuracyMeters <= GPS_SPEED_MAX_POSITION_ACCURACY_METERS &&
    position.timestamp !== null &&
    Number.isFinite(position.timestamp)
  )
}

export function calculatePositionSpeedKnots(
  previous: GpsSpeedPosition | null,
  current: GpsSpeedPosition,
): number | null {
  if (
    previous === null ||
    !isReliableGpsSpeedPosition(previous) ||
    !isReliableGpsSpeedPosition(current)
  ) {
    return null
  }

  const elapsedSeconds = (current.timestamp - previous.timestamp) / 1000

  if (elapsedSeconds <= 0) {
    return null
  }

  const previousLatitude = toRadians(previous.latitude)
  const currentLatitude = toRadians(current.latitude)
  const latitudeDelta = currentLatitude - previousLatitude
  const longitudeDelta = toRadians(current.longitude - previous.longitude)
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(previousLatitude) *
      Math.cos(currentLatitude) *
      Math.sin(longitudeDelta / 2) ** 2
  const distanceMeters =
    EARTH_RADIUS_METERS *
    2 *
    Math.atan2(Math.sqrt(haversine), Math.sqrt(Math.max(0, 1 - haversine)))
  const speedKnots = (distanceMeters / elapsedSeconds) * METERS_PER_SECOND_TO_KNOTS

  return isReasonableSpeed(speedKnots) ? speedKnots : null
}

export function fuseGpsSpeedKnots(
  coordsSpeedKnots: number | null,
  positionSpeedKnots: number | null,
  previousSpeedKnots: number | null,
  state?: GpsSpeedFusionState,
): number | null {
  const coordsSpeed = isReasonableSpeed(coordsSpeedKnots) ? coordsSpeedKnots : null
  const positionSpeed = isReasonableSpeed(positionSpeedKnots) ? positionSpeedKnots : null

  if (coordsSpeed === null) {
    if (state) Object.assign(state, createGpsSpeedFusionState())
    return positionSpeed
  }

  if (positionSpeed === null) {
    if (state) Object.assign(state, createGpsSpeedFusionState())
    return coordsSpeed
  }

  if (Math.abs(coordsSpeed - positionSpeed) <= GPS_SPEED_SOURCE_AGREEMENT_KNOTS) {
    if (state) Object.assign(state, createGpsSpeedFusionState())
    return (
      coordsSpeed * GPS_SPEED_COORDS_WEIGHT +
      positionSpeed * (1 - GPS_SPEED_COORDS_WEIGHT)
    )
  }

  const direction = positionSpeed > coordsSpeed ? 1 : -1
  if (state) {
    state.disagreementCount = state.disagreementDirection === direction ? state.disagreementCount + 1 : 1
    state.disagreementDirection = direction
    if (state.disagreementCount >= 3) return positionSpeed
  }

  if (!isReasonableSpeed(previousSpeedKnots)) {
    return coordsSpeed
  }

  const coordsDelta = Math.abs(coordsSpeed - previousSpeedKnots)
  const positionDelta = Math.abs(positionSpeed - previousSpeedKnots)

  if (
    coordsDelta > GPS_SPEED_SOURCE_AGREEMENT_KNOTS &&
    positionDelta > GPS_SPEED_SOURCE_AGREEMENT_KNOTS
  ) {
    return previousSpeedKnots
  }

  return coordsDelta <= positionDelta ? coordsSpeed : positionSpeed
}

export function filterGpsSpeedKnots(speedValues: Array<number | null>): number | null {
  const sortedValues = speedValues
    .filter(isReasonableSpeed)
    .sort((first, second) => first - second)

  if (sortedValues.length === 0) {
    return null
  }

  const middleIndex = Math.floor(sortedValues.length / 2)

  if (sortedValues.length % 2 === 1) {
    return sortedValues[middleIndex]
  }

  return (sortedValues[middleIndex - 1] + sortedValues[middleIndex]) / 2
}

export function keepLastKnownGpsSpeedKnots(
  speedKnots: number | null,
  lastKnownSpeed: LastKnownGpsSpeed | null,
  now: number,
): number | null {
  if (isReasonableSpeed(speedKnots)) {
    return speedKnots
  }

  if (
    lastKnownSpeed === null ||
    !isReasonableSpeed(lastKnownSpeed.speedKnots) ||
    !Number.isFinite(lastKnownSpeed.observedAt)
  ) {
    return null
  }

  const elapsedMs = now - lastKnownSpeed.observedAt

  return elapsedMs >= 0 && elapsedMs <= GPS_SPEED_LAST_KNOWN_GRACE_MS
    ? lastKnownSpeed.speedKnots
    : null
}


export interface ScalarGpsSpeed {
  speedKnots: number
  observedAt: number
  uncertaintyKnots: number | null
  source: 'native' | 'position'
}

type SpeedFix = GpsSpeedPosition & {
  speedKnots: number | null
  speedAccuracyMetersPerSecond?: number | null
}

const SCALAR_POSITION_HISTORY_MS = 24000

// Compare independent sub-baselines before treating a long chord as current
// scalar evidence. Acceleration and curved tracks can make a long chord lag.
function steadyPositionSpeed(history: GpsSpeedPosition[], current: GpsSpeedPosition, timestamp: number): ScalarGpsSpeed | null {
  const first = history[0]
  if (!first || timestamp - first.timestamp! < 8000) return null
  const third = (timestamp - first.timestamp!) / 3
  const middle1 = history.find(point => point.timestamp! - first.timestamp! >= third)
  const middle2 = history.find(point => point.timestamp! - first.timestamp! >= 2 * third)
  if (!middle1 || !middle2) return null
  const intervals = [first, middle1, middle2, current]
  const speeds = intervals.slice(1).map((point, index) => calculatePositionSpeedKnots(intervals[index], point))
  const speed = calculatePositionSpeedKnots(first, current)
  if (speed === null || speeds.some(value => value === null || Math.abs(value - speed) > 0.25)) return null
  const error = (first.accuracyMeters! + current.accuracyMeters!) /
    ((timestamp - first.timestamp!) / 1000) * METERS_PER_SECOND_TO_KNOTS
  return speed > 1.5 * error ? { speedKnots: speed, observedAt: timestamp, uncertaintyKnots: error, source: 'position' } : null
}

/** Chronological scalar observations. Course and heading never enter this state. */
export class ScalarGpsSpeedEstimator {
  private last: ScalarGpsSpeed | null = null
  private lastNative: ScalarGpsSpeed | null = null
  private pending: ScalarGpsSpeed | null = null
  private positions: GpsSpeedPosition[] = []
  private higherPositionCount = 0
  private lastFixAt: number | null = null

  add(fix: SpeedFix, timestamp: number): ScalarGpsSpeed | null {
    if (this.last && timestamp - this.last.observedAt > GPS_SPEED_LAST_KNOWN_GRACE_MS) {
      this.last = this.lastNative = this.pending = null
    }
    if (this.lastFixAt !== null && timestamp - this.lastFixAt > GPS_SPEED_LAST_KNOWN_GRACE_MS) {
      this.positions = []
      this.higherPositionCount = 0
    }
    this.lastFixAt = timestamp
    this.positions = this.positions.filter(point => timestamp - point.timestamp! <= SCALAR_POSITION_HISTORY_MS)
    let positionSpeed: ScalarGpsSpeed | null = null
    if (isReliableGpsSpeedPosition(fix)) {
      const previous = this.positions.find(point => timestamp - point.timestamp! <= GPS_SPEED_MAX_POSITION_BASELINE_MS &&
        timestamp - point.timestamp! >= GPS_SPEED_MIN_POSITION_BASELINE_MS)
      const speed = calculatePositionSpeedKnots(previous ?? null, fix)
      if (previous && speed !== null) {
        const error = (previous.accuracyMeters! + fix.accuracyMeters) /
          ((timestamp - previous.timestamp!) / 1000) * METERS_PER_SECOND_TO_KNOTS
        if (speed > 1.5 * error) positionSpeed = {
          speedKnots: speed, observedAt: timestamp, uncertaintyKnots: error, source: 'position',
        }
      }
    }
    const error = fix.speedAccuracyMetersPerSecond
    const native: ScalarGpsSpeed | null = isReasonableSpeed(fix.speedKnots) ? {
      speedKnots: fix.speedKnots, observedAt: timestamp, source: 'native',
      uncertaintyKnots: error != null && Number.isFinite(error) && error >= 0 ? error * METERS_PER_SECOND_TO_KNOTS : null,
    } : null
    // A turn shortens the position chord. Only repeated, clearly faster
    // displacement can override native speed, and a native stop takes effect immediately.
    const nativeUnderreports = native && native.speedKnots > 0 && positionSpeed &&
      positionSpeed.speedKnots - native.speedKnots >
        Math.max(1.5, 1.5 * positionSpeed.uncertaintyKnots!, native.uncertaintyKnots ?? 0)
    this.higherPositionCount = nativeUnderreports ? this.higherPositionCount + 1 : 0
    const steady = isReliableGpsSpeedPosition(fix) ? steadyPositionSpeed(this.positions, fix, timestamp) : null
    if (isReliableGpsSpeedPosition(fix)) this.positions.push(fix)
    const corroboratedDisagreement = native && native.speedKnots > 0 && steady &&
      native.uncertaintyKnots !== null && steady.uncertaintyKnots! < native.uncertaintyKnots * 0.5 &&
      Math.abs(steady.speedKnots - native.speedKnots) > 0.15
    const observation = corroboratedDisagreement ? steady :
      this.higherPositionCount >= 3 ? positionSpeed : native ?? positionSpeed
    if (!observation) return this.last

    const previous = this.lastNative
    const elapsed = previous ? (timestamp - previous.observedAt) / 1000 : Infinity
    const jump = previous && Math.abs(observation.speedKnots - previous.speedKnots) > Math.max(2.5, 3 * elapsed)
    if (jump && observation.speedKnots > 0 && (!this.pending ||
        Math.abs(observation.speedKnots - this.pending.speedKnots) > 1)) {
      this.pending = observation
      return this.last
    }
    this.pending = null
    this.lastNative = observation
    const alpha = 1 - Math.exp(-elapsed / 0.55)
    this.last = {
      ...observation,
      speedKnots: !this.last || observation.speedKnots === 0 || jump ? observation.speedKnots :
        this.last.speedKnots + alpha * (observation.speedKnots - this.last.speedKnots),
    }
    return this.last
  }
}
