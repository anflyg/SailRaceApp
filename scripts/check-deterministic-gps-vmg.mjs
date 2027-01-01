// Synthetic positions only. Exercise chronological GPS ingestion and the rendered Sailing dashboard.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { createServer } from 'vite'
import { chromium, webkit } from 'playwright'

const server = await createServer({ optimizeDeps: { include: ["react-dom"] }, server: { host: '127.0.0.1', port: 5195, strictPort: true } })
let browser
let layoutBrowser
try {
  await server.listen()
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 730 } })
  await page.goto('http://127.0.0.1:5195/')
  const results = await page.evaluate(async () => {
    const { default: React } = await import('/node_modules/.vite/deps/react.js')
    const { default: { createRoot } } = await import('/node_modules/.vite/deps/react-dom_client.js')
    const { default: { flushSync } } = await import('/node_modules/.vite/deps/react-dom.js')
    const { useGpsPresentation } = await import('/src/hooks/useFilteredGps.ts')
    const { useLiveGps } = await import('/src/hooks/useLiveGps.ts')
    const { RaceDashboardView } = await import('/src/features/race/RaceDashboardView.tsx')
    const { LanguageProvider } = await import('/src/i18n/LanguageContext.tsx')
    const { createSailingSimulator, sampleToGpsPosition } = await import('/src/simulation/sailingSimulator.ts')
    const { createGpsDiagnostics } = await import('/src/services/gps/gpsDiagnostics.ts')
    document.querySelector('#root').remove()
    const root = createRoot(document.body.appendChild(document.createElement('main')))
    const wind = { headingDegrees: 0, selectedHeadingDegrees: 0, selectedHeadingSource: 'back-vector-row', qualityModel: 'core-motion-v1', sampleCount: 40, referenceFrame: 'true-north', quality: 'good', accuracyDegrees: 2, spreadDegrees: 1 }
    const course = { points: { startA: null, startB: null, kryss1: null, lans1: null }, windHeadingDegrees: 0, windMeasurement: wind }
    const realNow = Date.now
    let now = Date.parse('2026-01-01T12:00:00Z')
    Date.now = () => now
    let positionCallback
    let filtered
    const accounting = createGpsDiagnostics()
    const source = { isAvailable: () => true, requestPermission: async () => 'granted',
      watchPosition: async (_, callback) => { positionCallback = callback; return 'synthetic' }, clearWatch: async () => {}, onIngest: accounting.ingest }
    function Harness({ heading }) {
      const { gps, motion } = useLiveGps(true, source, heading)
      filtered = useGpsPresentation(gps, motion)
      return React.createElement(LanguageProvider, { language: 'en', setLanguage() {} },
        React.createElement(RaceDashboardView, { course, gps: filtered, heading, compassDisplayMode: 'normal', laylineAlphaDegrees: 90 }))
    }
    const render = (key, degrees = null) => flushSync(() => root.render(React.createElement(Harness, { key, heading: { degrees, timestamp: now } })))
    const emit = fix => { accounting.receive(fix.timestamp, now); positionCallback(fix) }
    const number = selector => {
      const text = document.querySelector(selector).textContent
      return text === '--' ? null : Number(text.replace(',', '.'))
    }
    const output = () => ({ cog: filtered.fusedCourseDegrees, sampleCount: filtered.sampleCount,
      timestamp: filtered.presentationTimestamp, hdg: document.querySelector('[aria-label="Heading"] .metric-value')?.textContent ?? null,
      speed: number('.speed-with-attitude .metric-value'), vmg: number('.velocity-made-good .metric-value') })
    const scenarios = []
    for (const knots of [1, 1.5, 2.5, 2.6, 4, 5, 6]) {
      for (const name of ['steady', 'negative', 'missing COG', 'correlated noise', 'tack', 'gybe', 'gradual turn', 'GPS gap', 'stale speed', 'stationary', 'accel/decel', 'repeated tacks', 'repeated gybes']) {
        positionCallback = null
        const key = `${knots} ${name}`
        const initialCourse = name === 'negative' ? 180 : name === 'gybe' || name === 'repeated gybes' ? 135 : 45
        const profile = name === 'accel/decel' ? [{ elapsedTimeSeconds: 0, speedKnots: 0 }, { elapsedTimeSeconds: 15, speedKnots: knots }, { elapsedTimeSeconds: 39, speedKnots: knots }, { elapsedTimeSeconds: 52, speedKnots: 0 }] : undefined
        const simulator = createSailingSimulator({ origin: { latitude: 0, longitude: 0 }, courseDegrees: initialCourse, accuracyMeters: 3,
          startTimestamp: now, ...(profile ? { speedProfile: profile } : { targetSpeedKnots: knots }) })
        render(key)
        await new Promise(resolve => setTimeout(resolve, 0))
        if (!positionCallback) throw Error('GPS watch did not start')
        const samples = []
        let last
        for (let second = 1; second <= 85; second++) {
          if (second >= 32 && name === 'tack') simulator.setCommandedCourseDegrees(330)
          if (second >= 32 && name === 'gybe') simulator.setCommandedCourseDegrees(225)
          if (second >= 32 && name === 'repeated tacks') simulator.setCommandedCourseDegrees(Math.floor((second - 32) / 13) % 2 === 0 ? 315 : 45)
          if (second >= 32 && name === 'repeated gybes') simulator.setCommandedCourseDegrees(Math.floor((second - 32) / 13) % 2 === 0 ? 225 : 135)
          if (second >= 32 && name === 'gradual turn') simulator.setCommandedCourseDegrees(45 - Math.min(75, (second - 31) * 5))
          const sample = simulator.step()
          now = sample.timestamp
          const fix = sampleToGpsPosition(sample)
          fix.speedAccuracyMetersPerSecond = 1.18
          fix.courseAccuracyDegrees = 42
          if (name === 'missing COG') fix.courseDegrees = null
          if (name === 'stale speed') fix.speedMetersPerSecond = 1.2 / 1.943844
          if (name === 'tack') fix.courseDegrees = initialCourse
          if (name === 'correlated noise') {
            fix.latitude += (1.3 * Math.sin(second * 0.31) + 0.6 * Math.sin(second * 0.09)) / 111320
            fix.longitude += 1.2 * Math.cos(second * 0.31) / 111320
          }
          if (name === 'stationary' && last) Object.assign(fix, last)
          if (name === 'stationary') last = { latitude: fix.latitude, longitude: fix.longitude }
          const boundaryHeading = name === 'correlated noise' || name === 'missing COG' ? null : (sample.targetCourseDegrees + 12) % 360
          render(key, boundaryHeading)
          if (name === 'GPS gap' && second >= 32 && second < 40) continue
          flushSync(() => emit(fix))
          samples.push({ second, ...output(), truthSpeed: sample.groundTruthSpeedKnots, truthCourse: sample.groundTruthCourseDegrees })
        }
        scenarios.push({ knots, name, samples })
        now += 10000
      }
    }
    // Several fixes arrive in one turn of the event loop, followed by a duplicate and a late fix.
    render('batch')
    await new Promise(resolve => setTimeout(resolve, 0))
    const batchTime = now
    const base = { latitude: 0, longitude: 0, speedMetersPerSecond: 1, courseDegrees: 0, headingDegrees: null, accuracyMeters: 2 }
    flushSync(() => {
      for (let i = 3; i >= 0; i--) emit({ ...base, timestamp: batchTime - i * 1000, latitude: -i / 111195 })
      emit({ ...base, timestamp: batchTime })
      emit({ ...base, timestamp: batchTime - 1000 })
    })
    const batch = { ...output(), batchTime, accounting: accounting.snapshot(performance.now()) }
    Date.now = realNow
    root.unmount()
    return { scenarios, batch }
  })
  assert.equal(results.batch.timestamp, results.batch.batchTime)
  assert.equal(results.batch.sampleCount, 4)
  assert.equal(results.batch.accounting.duplicate, 1)
  assert.equal(results.batch.accounting.outOfOrder, 1)
  assert.equal(results.batch.accounting.invalid, 0)
  assert.equal(results.batch.accounting.unaccounted, 0)
  const angularError = (course, truth) => Math.abs((course - truth + 540) % 360 - 180)
  for (const { knots, name, samples } of results.scenarios) {
    const key = `${knots} kn ${name}`
    for (const sample of samples) if (sample.vmg !== null) {
      assert(Number.isFinite(sample.vmg) && sample.speed !== null && Math.abs(sample.vmg) <= sample.speed, `${key}: displayed VMG/SOG bound`)
    }
    const steady = samples.filter(sample => sample.second > 24)
    const available = steady.filter(sample => sample.vmg !== null)
    if (['steady', 'negative', 'missing COG'].includes(name)) {
      if (knots >= 1.5) assert(available.length / steady.length >= 0.95, `${key}: ${available.length}/${steady.length}`)
      assert(available.every(sample => (name === 'negative' ? sample.vmg < 0 : sample.vmg > 0) && angularError(sample.cog, sample.truthCourse) < 6), `${key}: wrong sign or course`)
    }
    if (name === 'correlated noise') assert(available.every(sample => angularError(sample.cog, sample.truthCourse) < 25), `${key}: erroneous correlated-noise COG`)
    if (name === 'stationary') assert(samples.every(sample => sample.vmg === null && sample.cog === null), `${key}: false motion`)
    if (name === 'GPS gap') assert.equal(samples.find(sample => sample.second === 40).vmg, null, `${key}: pre-gap evidence survived`)
    if (name === 'stale speed') assert(available.every(sample => Math.abs(sample.speed - knots) < 0.12), `${key}: stale native speed used`)
    if (name === 'accel/decel') {
      assert(samples.filter(sample => sample.second >= 58).every(sample => sample.vmg === null), `${key}: VMG after stop`)
      if (knots >= 1.5) assert(samples.some(sample => sample.second >= 22 && sample.second <= 39 && sample.vmg !== null), `${key}: no VMG after acceleration`)
    }
    const end = name === 'gradual turn' ? 46 : 32
    const isManeuver = ['tack', 'gybe', 'gradual turn'].includes(name)
    const recovery = isManeuver ? samples.find(sample => sample.second >= end && sample.vmg !== null && angularError(sample.cog, sample.truthCourse) <= 15) : null
    if (isManeuver && knots >= 1.5) assert(recovery && recovery.second - end <= 25, `${key}: failed to recover`)
    if (isManeuver) assert(samples.filter(sample => sample.second >= end + 2 && sample.vmg !== null).every(sample => angularError(sample.cog, sample.truthCourse) <= 25), `${key}: stale course after maneuver`)
    console.log(JSON.stringify({ knots, name, available: available.length, measured: steady.length, recoverySeconds: recovery ? recovery.second - end : null }))
  }
  if (process.env.TACKWISE_SAILING_TRACE) {
    await writeFile(process.env.TACKWISE_SAILING_TRACE, JSON.stringify(results.scenarios))
  }
  console.log('Chronological batch accounting and rendered Sailing VMG/SOG passed')

  // Use native WebKit line wrapping at a narrow viewport when Playwright WebKit is installed.
  try { layoutBrowser = await webkit.launch() } catch { layoutBrowser = browser }
  const setup = await layoutBrowser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true })
  await setup.goto('http://127.0.0.1:5195/')
  const bounds = await setup.locator('.setup-bow-distance').evaluate(bowSetting => {
    const heading = document.querySelector('#instruments-heading')
    const box = bowSetting.getBoundingClientRect()
    return { bottom: box.bottom, headingTop: heading.getBoundingClientRect().top, height: box.height,
      viewport: window.innerWidth, scrollable: bowSetting.closest('.setup-view').scrollHeight > bowSetting.closest('.setup-view').clientHeight }
  })
  assert(bounds.height > 15 && bounds.headingTop >= bounds.bottom && bounds.scrollable && bounds.viewport === 320, JSON.stringify(bounds))
  console.log(`Setup bow setting and Sailing instruments do not overlap at 320 px (${layoutBrowser === browser ? 'Chromium' : 'WebKit'})`)
} finally {
  if (layoutBrowser && layoutBrowser !== browser) await layoutBrowser.close()
  await browser?.close()
  await server.close()
}
