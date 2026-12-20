// Real AppShell and storage, with synthetic GPS and an injected test-only wind sensor.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const server = await createServer({
  server: { host: '127.0.0.1', port: 5191, strictPort: true },
  plugins: [{ name: 'synthetic-wind-test', enforce: 'pre', transform(code, id) {
    if (!id.endsWith('/src/services/sensors/windHeadingService.ts')) return
    const signature = 'export async function measureWindHeading(onDiagnostics?: (diagnostics: WindHeadingDiagnostics) => void): Promise<WindHeadingMeasurementResult | null> {'
    assert.ok(code.includes(signature), 'wind test double targets the actual sensor entry point')
    return code.slice(0, code.indexOf(signature)) + `${signature}
  const outcome = window.__WIND_TEST_OUTCOME__ ?? 'good'
  const measurement: WindHeadingMeasurementResult = {
    headingDegrees: 0, selectedHeadingDegrees: 0, selectedHeadingSource: 'back-vector-row',
    qualityModel: 'core-motion-v1', sampleCount: 40, referenceFrame: 'true-north',
    quality: outcome === 'poor' ? 'poor' : outcome === 'unstable' ? 'unstable' : 'good',
    accuracyDegrees: outcome === 'poor' ? 54.4 : 2,
    spreadDegrees: outcome === 'poor' || outcome === 'unstable' ? 0.62 : 1,
    nativeDebug: null,
  }
  if (outcome === 'failed') throw new WindHeadingMeasurementError('failed', 'wind_measurement_failed')
  if (outcome === 'unstable') throw new WindHeadingMeasurementError('unstable', 'wind_measurement_unstable', measurement)
  return measurement
}`
  } }],
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort())
  await context.addInitScript(() => {
    let initial
    const position = () => {
      const timestamp = Date.now()
      initial ??= timestamp
      return { timestamp, coords: { latitude: (timestamp - initial) / 1000 * 3 / 111320,
        longitude: 0, accuracy: 2, speed: 3, heading: 0, altitude: null, altitudeAccuracy: null } }
    }
    Object.defineProperty(navigator, 'geolocation', { value: {
      getCurrentPosition: success => success(position()),
      watchPosition: success => { success(position()); return setInterval(() => success(position()), 1000) },
      clearWatch: id => clearInterval(id),
    } })
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') })
  const advance = seconds => page.clock.runFor(seconds * 1000)
  const nav = name => page.getByRole('button', { name, exact: true }).click()
  const snapshot = () => page.evaluate(() => ({
    logger: JSON.parse(localStorage.getItem('aster-race:race-logger:v1')),
    races: JSON.parse(localStorage.getItem('aster-race:race-storage:v1')).racesById,
  }))
  await page.goto('http://127.0.0.1:5191/')
  await advance(3)
  await page.locator('.aster-race-splash').waitFor({ state: 'detached' })
  await nav('Start')
  const timer = page.locator('.timer-display')
  await timer.click()
  await advance(12)
  await timer.click() // Pause so navigation is available; recording stays active.
  let state = await snapshot()
  const id = state.logger.activeRaceId
  const prior = state.races[id].samples
  assert.ok(prior.length > 0)
  assert.equal(state.races[id].course, undefined)
  await nav('Bana')
  await page.getByRole('button', { name: 'A', exact: true }).click()
  await advance(2)
  await page.getByRole('button', { name: 'B', exact: true }).click()
  const windButton = page.locator('.wind-arrow-button')
  const measure = async (outcome, savedQuality) => {
    await page.evaluate(outcome => { window.__WIND_TEST_OUTCOME__ = outcome }, outcome)
    await windButton.click()
    if (savedQuality) await page.waitForFunction(({ id, savedQuality }) => {
      const race = JSON.parse(localStorage.getItem('aster-race:race-storage:v1')).racesById[id]
      return race.course?.startLine && race.windMeasurement?.quality === savedQuality
    }, { id, savedQuality })
  }
  await measure('poor', 'poor')
  state = await snapshot()
  assert.equal(state.logger.activeRaceId, id)
  assert.deepEqual(state.races[id].samples.slice(0, prior.length), prior)
  assert.match(await page.locator('.course-display-debug').innerText(), /Kvalitet: dålig/)
  const afterPoor = state.races[id].samples.length
  await advance(6)
  state = await snapshot()
  assert(state.races[id].samples.length > afterPoor)
  assert(state.races[id].samples.slice(afterPoor).every(sample => sample.vmgWindKnots === undefined))

  await windButton.click()
  await measure('failed', null)
  await page.getByText('Kunde inte mäta vind', { exact: false }).waitFor()
  assert.equal((await snapshot()).races[id].windMeasurement, undefined)
  await measure('unstable', null)
  assert.equal((await snapshot()).races[id].windMeasurement, undefined)
  await measure('good', 'good')
  assert.match(await page.locator('.course-display-debug').innerText(), /Kvalitet: bra/)
  const afterGood = (await snapshot()).races[id].samples.length
  await advance(6)
  state = await snapshot()
  assert(state.races[id].samples.slice(afterGood).some(sample => typeof sample.vmgWindKnots === 'number'))
  const lockedCourse = state.races[id].course
  const lockedWind = state.races[id].windMeasurement
  await nav('Start')
  await page.locator('.duration-button').filter({ hasText: '1' }).click()
  await timer.click()
  assert.equal((await snapshot()).logger.activeRaceId, id)
  await advance(60)
  assert.ok((await snapshot()).races[id].startGunTime)
  await nav('Bana')
  await windButton.click()
  state = await snapshot()
  assert.deepEqual(state.races[id].course, lockedCourse)
  assert.deepEqual(state.races[id].windMeasurement, lockedWind)
  assert.equal(state.logger.activeRaceId, id)

  for (const [width, height, textSize] of [[390, 844, 16], [360, 780, 28]]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(textSize => { document.documentElement.style.fontSize = `${textSize}px` }, textSize)
    for (const selector of ['.start-a', '.start-b', '.wind-arrow-button', '.clear-button']) {
      const target = page.locator(selector)
      await target.scrollIntoViewIfNeeded()
      const inside = await target.evaluate(element => {
        const box = element.getBoundingClientRect()
        const view = element.closest('.course-view').getBoundingClientRect()
        return box.width > 0 && box.height > 0 && box.left >= view.left && box.right <= view.right &&
          box.top >= view.top && box.bottom <= view.bottom
      })
      assert(inside, `${selector} must remain reachable with ${textSize}px text`)
    }
  }
  assert.deepEqual(errors, [])
  console.log('Course metadata UI: PASS (synthetic sensors; no external requests)')
} finally {
  if (browser) await browser.close()
  await server.close()
}
