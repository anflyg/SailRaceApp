import { GPS_SPEED_LAST_KNOWN_GRACE_MS } from '../../domain/gpsSpeed'

export interface SailingSpeedState {
  speed: number
  observedAt: number
}

export function updateSailingSpeed(previous: SailingSpeedState | null, speed: number, observedAt: number): SailingSpeedState | null {
  if (!Number.isFinite(speed) || speed < 0 || !Number.isFinite(observedAt)) return previous
  if (previous && observedAt <= previous.observedAt) return previous
  if (!previous || observedAt - previous.observedAt > GPS_SPEED_LAST_KNOWN_GRACE_MS || speed === 0) {
    return { speed, observedAt }
  }
  const weight = 1 - Math.exp(-(observedAt - previous.observedAt) / 3000)
  return { speed: previous.speed + weight * (speed - previous.speed), observedAt }
}
