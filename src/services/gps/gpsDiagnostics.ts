import type { GpsSource } from './gpsSource'

type Disposition = Parameters<NonNullable<GpsSource['onIngest']>>[0]

/** Transient counters only. No positions or raw sample history are retained. */
export function createGpsDiagnostics() {
  const counts: Record<Disposition, number> = { processed: 0, duplicate: 0, outOfOrder: 0, invalid: 0 }
  let received = 0
  let delayed = 0
  let lastProcessedAt: number | null = null
  let longestGapMs = 0
  let activeSince: number | null = null
  let activeMs = 0
  return {
    start(now: number) { activeSince ??= now },
    stop(now: number) {
      if (activeSince !== null) activeMs += now - activeSince
      activeSince = null
      lastProcessedAt = null
    },
    receive(timestamp: number | null, arrival: number) {
      received++
      if (timestamp !== null && arrival - timestamp > 2000) delayed++
    },
    ingest(result: Disposition, timestamp: number | null) {
      counts[result]++
      if (result === 'processed' && timestamp !== null) {
        if (lastProcessedAt !== null) longestGapMs = Math.max(longestGapMs, timestamp - lastProcessedAt)
        lastProcessedAt = timestamp
      }
    },
    snapshot(now: number) {
      const elapsedSeconds = (activeMs + (activeSince === null ? 0 : now - activeSince)) / 1000
      return { ...counts, received, delayed, elapsedSeconds, longestGapMs,
        unaccounted: received - counts.processed - counts.duplicate - counts.outOfOrder - counts.invalid,
        receivedHz: elapsedSeconds > 0 ? received / elapsedSeconds : null,
        processedHz: elapsedSeconds > 0 ? counts.processed / elapsedSeconds : null }
    },
  }
}
