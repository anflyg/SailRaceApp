import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import type { GpsPosition, GpsSource } from './gpsSource'
import { createGpsDiagnostics } from './gpsDiagnostics'

interface NativePosition extends Omit<GpsPosition, 'headingDegrees'> { session: string }
interface DiagnosticPlugin {
  permission(): Promise<{ granted: boolean }>
  start(options: { session: string }): Promise<void>
  stop(options: { session: string }): Promise<void>
  stats(): Promise<{ callbacks: number; samples: number; batches: number; elapsedSeconds: number }>
  addListener(event: 'location', callback: (position: NativePosition) => void): Promise<PluginListenerHandle>
  addListener(event: 'gpsError', callback: (error: { message: string; session: string }) => void): Promise<PluginListenerHandle>
}
let plugin: DiagnosticPlugin | undefined
function nativePlugin() {
  return plugin ??= registerPlugin<DiagnosticPlugin>('TackWiseGpsDiagnostic')
}

export const gpsDiagnostics = /* @__PURE__ */ createGpsDiagnostics()
export const nativeGpsStats = () => nativePlugin().stats()

function accuracyTotals() {
  return { count: 0, horizontalSum: 0, horizontalCount: 0, speedAccuracySum: 0, speedAccuracyCount: 0, courseAccuracySum: 0, courseAccuracyCount: 0 }
}
export const accuracyStats: Record<string, ReturnType<typeof accuracyTotals>> = {}
let nextSession = 0
const activeWatches = new Map<string, () => Promise<void>>()

function countAccuracy(position: NativePosition) {
  const knots = (position.speedMetersPerSecond ?? -1) * 1.943844
  const bucket = knots < 0 ? 'unknown' : knots < 0.5 ? 'stationary' : knots < 1.25 ? '1 kn' : knots < 1.75 ? '1.5 kn' : knots < 2.5 ? '2 kn' : knots < 4 ? '3 kn' : '5+ kn'
  const totals = accuracyStats[bucket] ??= accuracyTotals()
  totals.count++
  const { accuracyMeters, speedAccuracyMetersPerSecond, courseAccuracyDegrees } = position
  if (accuracyMeters != null && accuracyMeters >= 0) { totals.horizontalSum += accuracyMeters; totals.horizontalCount++ }
  if (speedAccuracyMetersPerSecond != null && speedAccuracyMetersPerSecond >= 0) { totals.speedAccuracySum += speedAccuracyMetersPerSecond; totals.speedAccuracyCount++ }
  if (courseAccuracyDegrees != null && courseAccuracyDegrees >= 0) { totals.courseAccuracySum += courseAccuracyDegrees; totals.courseAccuracyCount++ }
}

export const developmentGpsSource: GpsSource = {
  foregroundOnly: true,
  isAvailable: () => Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('TackWiseGpsDiagnostic'),
  async requestPermission() { return (await nativePlugin().permission()).granted ? 'granted' : 'denied' },
  onIngest(result, timestamp) { gpsDiagnostics.ingest(result, timestamp) },
  async watchPosition(options, callback, signal) {
    const native = nativePlugin()
    const session = String(++nextSession)
    const listeners: PluginListenerHandle[] = []
    let stopped = false
    let firstFixTimer: number | undefined
    let started = false
    const stop = async () => {
      if (stopped) return
      stopped = true
      activeWatches.delete(session)
      signal?.removeEventListener('abort', abort)
      window.clearTimeout(firstFixTimer)
      if (started) gpsDiagnostics.stop(performance.now())
      await Promise.allSettled([...listeners.map(listener => listener.remove()), ...(started ? [native.stop({ session })] : [])])
    }
    const abort = () => { void stop() }
    activeWatches.set(session, stop)
    signal?.addEventListener('abort', abort, { once: true })
    const keep = async (subscription: Promise<PluginListenerHandle>) => {
      const listener = await subscription
      if (stopped) await listener.remove()
      else listeners.push(listener)
    }
    try {
      if (signal?.aborted) throw new Error('GPS cancelled')
      await keep(native.addListener('location', position => {
        if (stopped || position.session !== session) return
        window.clearTimeout(firstFixTimer)
        gpsDiagnostics.receive(position.timestamp, Date.now())
        countAccuracy(position)
        callback({ ...position, headingDegrees: null })
      }))
      if (stopped) throw new Error('GPS cancelled')
      await keep(native.addListener('gpsError', error => {
        if (!stopped && error.session === session) callback(null, new Error(error.message))
      }))
      if (stopped) throw new Error('GPS cancelled')
      started = true
      gpsDiagnostics.start(performance.now())
      firstFixTimer = window.setTimeout(() => callback(null, new Error('GPS timeout')), options.timeout)
      await native.start({ session })
      return session
    } catch (error) {
      await stop()
      throw error
    }
  },
  async clearWatch(watchId) { await activeWatches.get(watchId)?.() },
}
