// Exercise the shared watch and rendered Start panel using synthetic positions only.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const port = 5196
const server = await createServer({ server: { host: '127.0.0.1', port, strictPort: true } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 730 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.clock.install()
  await page.goto(`http://127.0.0.1:${port}/`)
  await page.evaluate(async () => {
    const { default: React } = await import('/node_modules/.vite/deps/react.js')
    const { default: { createRoot } } = await import('/node_modules/.vite/deps/react-dom_client.js')
    const { LanguageProvider } = await import('/src/i18n/LanguageContext.tsx')
    const { StartTimerView } = await import('/src/features/timer/StartTimerView.tsx')
    const { RaceDashboardView } = await import('/src/features/race/RaceDashboardView.tsx')
    const { useGpsPresentation } = await import('/src/hooks/useFilteredGps.ts')
    const { useLiveGps } = await import('/src/hooks/useLiveGps.ts')
    const { createSailingSimulator, sampleToGpsPosition } = await import('/src/simulation/sailingSimulator.ts')
    const { calculateTimeToLine } = await import('/src/domain/startLine.ts')
    document.querySelector('#root').remove()
    const root = createRoot(document.body.appendChild(document.createElement('main')))
    let callback, sim, fixture, course, key = 0, maneuverHeading
    const source = { isAvailable: () => true, requestPermission: async () => 'granted',
      watchPosition: async (_, accept) => { callback = accept; return 'start-synthetic' }, clearWatch: async () => {} }
    const point = (x, y) => ({ longitude: x, latitude: y, quality: 'good' })
    function App({ maneuverHeading }) {
      const { gps, startMotion, motion } = useLiveGps(true, source, undefined, maneuverHeading)
      const filtered = useGpsPresentation(gps, motion)
      window.startBrowserMotion = { startMotion, motion, timestamp: gps.timestamp }
      return React.createElement(LanguageProvider, { language: 'en', setLanguage() {} },
        React.createElement(React.Fragment, null,
          React.createElement(StartTimerView, { gps, startMotion, advisoryStartEnabled: true, selectedMinutes: 1, course, onSelectedMinutesChange() {} }),
          React.createElement(RaceDashboardView, { gps: filtered, heading: maneuverHeading, course,
            compassDisplayMode: 'normal', laylineAlphaDegrees: 90 })))
    }
    function render() { root.render(React.createElement(App, { key, maneuverHeading })) }
    window.startTest = {
      configure(options) {
        key++
        callback = null
        fixture = options
        maneuverHeading = { degrees: null, timestamp: null }
        const preTurn = options.accelerate ? 0 : 65
        const speedProfile = [{ elapsedTimeSeconds: 0, speedKnots: 1.5 }, { elapsedTimeSeconds: 48, speedKnots: 1.5 },
          { elapsedTimeSeconds: 54, speedKnots: 6 }]
        const config = { origin: { latitude: 0, longitude: 0 }, courseDegrees: preTurn, accuracyMeters: options.accuracy ?? (options.positionOnly ? 1 : 2),
          startTimestamp: Date.now(), ...(options.accelerate ? { speedProfile } : { targetSpeedKnots: options.speed }) }
        sim = createSailingSimulator(config)
        for (let i = 0; i < 55 - options.remaining; i++) sim.step()
        const reference = createSailingSimulator(config)
        for (let i = 0; i < 60 - options.remaining; i++) reference.step()
        const before = reference.currentSample()
        const line = before.latitude + options.speed * 0.514444 * options.remaining / 111320
        course = { points: { startA: point(-0.02, line), startB: point(0.02, line) }, windHeadingDegrees: null }
        render()
      },
      ready() { return !!callback },
      heading(degrees) { maneuverHeading = { degrees, timestamp: Date.now() }; render() },
      fix({ turn = false, frozenCourse = false } = {}) {
        if (turn) sim.setCommandedCourseDegrees(0)
        const sample = sim.step()
        const fix = sampleToGpsPosition(sample)
        fix.timestamp = Date.now()
        if (frozenCourse) fix.courseDegrees = 65
        if (fixture.noise) {
          const i = sample.elapsedTimeSeconds
          fix.latitude += 0.6 * Math.sin(i / 3) / 111320
          fix.longitude += 0.6 * Math.cos(i / 4) / 111320
          fix.speedMetersPerSecond += (fixture.speed === 0 ? 0 : 0.16 * Math.sin(i * 1.3) + 0.08) * 0.514444
          fix.courseDegrees = ((fix.courseDegrees + 12 * Math.sin(i / 2)) % 360 + 360) % 360
        }
        if (fixture.highUncertainty) { fix.speedAccuracyMetersPerSecond = 1.18; fix.courseAccuracyDegrees = 42 }
        if (fixture.unknown) { delete fix.courseAccuracyDegrees; delete fix.speedAccuracyMetersPerSecond }
        if (fixture.positionOnly) { fix.courseDegrees = null; fix.speedMetersPerSecond = null }
        callback(fix)
        const truth = calculateTimeToLine({ boatPosition: sample, startA: course.points.startA, startB: course.points.startB,
          courseDegrees: sample.groundTruthCourseDegrees, speedKnots: sample.groundTruthSpeedKnots })
        return { truth, timestamp: fix.timestamp }
      },
    }
  })
  const read = () => page.evaluate(() => {
    const [ttl, burn] = Array.from(document.querySelectorAll('.start-metric-row strong'), e => e.textContent.trim())
    const parts = document.querySelector('.timer-display').textContent.trim().split(':').map(Number)
    const numeric = text => text === '—' ? null : Number(text.replace(/[s ]/g, ''))
    const speed = document.querySelector('.speed-with-attitude .metric-value')?.textContent?.trim().replace(',', '.')
    return { sog: speed && Number.isFinite(Number(speed)) ? Number(speed) : null, ttl: numeric(ttl), burn: numeric(burn), approximate: document.querySelector('.start-status')?.textContent.includes('APPROXIMATE TTL / BURN') ?? false,
      quality: document.querySelector('.start-status')?.textContent, countdown: parts[0] * 60 + parts[1] }
  })
  const configure = async options => {
    await page.evaluate(options => window.startTest.configure(options), options)
    await page.waitForFunction(() => window.startTest.ready())
    await page.locator('.timer-display').click()
    await page.locator('.start-metric-row').first().waitFor()
    await page.clock.runFor((60 - options.remaining - 5) * 1000)
  }
  const fix = async (options = {}, elapsed = 1000) => {
    await page.clock.runFor(elapsed)
    const truth = await page.evaluate(options => window.startTest.fix(options), options)
    await page.waitForFunction(timestamp => window.startBrowserMotion.timestamp === timestamp, truth.timestamp)
    const ui = await read()
    if (ui.ttl !== null) assert.equal(ui.burn, ui.countdown - ui.ttl, 'rendered BURN uses the displayed TTL')
    return { ...truth, ...ui }
  }
  const heading = async degrees => {
    await page.evaluate(degrees => window.startTest.heading(degrees), degrees)
    await page.waitForTimeout(20)
  }

  for (const options of [{ speed: 1.5, remaining: 15 }, { speed: 2.6, remaining: 10, unknown: true },
    { speed: 4, remaining: 8, positionOnly: true }, { speed: 6, remaining: 5 }]) {
    await configure(options)
    for (let i = 0; i < 5; i++) {
      await heading(65)
      await fix()
    }
    assert.notEqual((await read()).ttl, null, JSON.stringify(options))
    await heading(65)
    await page.clock.runFor(250)
    await heading(0)
    await page.clock.runFor(250)
    await heading(0)
    assert.equal((await read()).ttl, null, 'the raw HDG boundary clears TTL between GPS fixes')

    let recovered = null
    for (let i = 1; i <= 3; i++) {
      const result = await fix({ turn: true, frozenCourse: options.speed === 6 && i === 1 }, i === 1 ? 500 : 1000)
      if (options.speed === 6 && i === 1) assert.equal(result.ttl, null, 'the last pre-turn course cannot survive the boundary')
      if (result.ttl !== null && recovered === null) {
        recovered = i
        assert(Math.abs(result.ttl - result.truth) <= 1, JSON.stringify({ options, result }))
        assert(result.countdown >= 2 && result.countdown <= 15, JSON.stringify(result))
        if (options.unknown || options.positionOnly) {
          assert(result.approximate)
          assert.equal(result.quality, 'APPROXIMATE TTL / BURN')
        }
      }
    }
    assert(recovered !== null, JSON.stringify(options))
    console.log(`${options.speed} kn, ${options.remaining} s remaining: recovered on post-turn fix ${recovered}`)
  }

  await configure({ speed: 3, remaining: 10, accelerate: true })
  const ttls = []
  for (let i = 0; i < 7; i++) {
    const result = await fix()
    assert(result.ttl !== null && Math.abs(result.ttl - result.truth) <= 1, JSON.stringify(result))
    ttls.push(result.ttl)
  }
  assert(ttls.at(-1) < ttls[0], JSON.stringify(ttls))
  await page.clock.runFor(5001)
  await page.waitForFunction(() => document.querySelector('.start-metric-row strong')?.textContent === '—')
  assert.equal((await read()).ttl, null, 'stale motion clears the rendered TTL')
  for (const noise of [false, true]) {
    const report = []
    for (const speed of [0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 6]) {
      const row = { speed, samples: 0, available: 0, maxError: 0, falseTtl: 0, maxDropout: 0 }
      for (const accuracy of [3, 5, 6, 8, 8.1]) {
        await configure({ speed, accuracy, remaining: 15, noise, highUncertainty: true })
        let dropout = 0
        for (let second = 0; second < 9; second++) {
          await heading(second < 4 ? 65 : 0)
          const rendered = await fix({ turn: second >= 4 }, second % 3 === 0 ? 800 : 1100)
          row.samples++
          if (rendered.sog === null) row.maxDropout = Math.max(row.maxDropout, ++dropout)
          else {
            dropout = 0
            row.available++
            row.maxError = Math.max(row.maxError, Math.abs(rendered.sog - speed))
          }
          if (rendered.ttl !== null && (speed < 1 || accuracy > 8 || rendered.truth === null)) row.falseTtl++
          if (rendered.ttl !== null && accuracy > 5) assert(rendered.approximate)
        }
      }
      assert.equal(row.available, row.samples, JSON.stringify(row))
      assert(row.maxError <= 0.3 + Number.EPSILON, JSON.stringify(row))
      assert.equal(row.falseTtl, 0, JSON.stringify(row))
      report.push(row)
    }
    console.log(JSON.stringify({ noise, matrix: report }))
  }
  assert.deepEqual(errors, [])
  console.log('Acceleration, signed BURN, approximate labels and GPS expiration passed')
} finally {
  await browser?.close()
  await server.close()
}
