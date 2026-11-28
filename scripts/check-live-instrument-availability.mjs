// Synthetic coordinates only. Exercise React retention and live TTL recalculation.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const server = await createServer({ server: { host: '127.0.0.1', port: 5194, strictPort: true } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  // Replace only the account adapter for synthetic owner/session events.
  await page.route('**/src/services/auth/native.ts', route => route.fulfill({ contentType: 'application/javascript', body: `
    let state = { status: 'signed_out' };
    const listeners = new Set();
    const account = { snapshot: () => state, subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener) },
      restore: async () => {}, current: async () => null };
    window.syntheticAccount = next => { state = next; listeners.forEach(listener => listener()) };
    export const accountSession = () => account;
  ` }))
  await page.goto('http://127.0.0.1:5194/')
  await page.clock.install()
  await page.evaluate(async () => {
    const { default: React } = await import('/node_modules/.vite/deps/react.js')
    const { default: { createRoot } } = await import('/node_modules/.vite/deps/react-dom_client.js')
    const { LanguageProvider } = await import('/src/i18n/LanguageContext.tsx')
    const { RaceDashboardView } = await import('/src/features/race/RaceDashboardView.tsx')
    const { useVmgDisplay } = await import('/src/features/race/vmgDisplay.ts')
    const { StartTimerView } = await import('/src/features/timer/StartTimerView.tsx')
    const { useRaceVmgWind } = await import('/src/hooks/useRaceVmgWind.ts')
    document.querySelector('#root').remove()
    const root = createRoot(document.body.appendChild(document.createElement('div')))
    const point = (east, north) => ({ latitude: north / 111320, longitude: east / 111320, quality: 'good' })
    const wind = degrees => ({ headingDegrees: degrees, selectedHeadingDegrees: degrees, selectedHeadingSource: 'back-vector-row',
      qualityModel: 'core-motion-v1', sampleCount: 40, referenceFrame: 'true-north', quality: 'good',
      accuracyDegrees: 2, spreadDegrees: 1, nativeDebug: null })
    const course = { points: { startA: point(-10, 20), startB: point(10, 20) }, windHeadingDegrees: 0, windMeasurement: wind(0) }
    const gps = { ...point(0, 0), status: 'watching', error: null, accuracyMeters: 2, speedKnots: 2 / .514444,
      courseDegrees: 0, nativeCourseDegrees: 0, positionCourseDegrees: 0, fusedCourseDegrees: 0,
      nativeSpeedKnots: 2 / .514444, positionSpeedKnots: 2 / .514444, fusedSpeedKnots: 2 / .514444,
      courseReliable: true, vmgCourseReliable: false, timestamp: Date.now(), presentationTimestamp: Date.now(), sampleCount: 4 }
    let update
    function Harness() {
      const [state, setState] = React.useState({ gps, course, race: 'race-a', development: false, offset: 0, tab: 'race', hdg: null })
      update = changes => setState(current => ({ ...current, ...changes,
        gps: { ...current.gps, timestamp: Date.now(), presentationTimestamp: Date.now(), ...changes.gps } }))
      const runtime = useRaceVmgWind(state.race, state.course, { degrees: state.hdg, timestamp: state.gps.timestamp }, 90, state.gps, state.development)
      window.runtime = runtime
      const reference = state.race ? { id: state.race, course: { windDirectionDegrees: state.course.windHeadingDegrees }, windMeasurement: state.course.windMeasurement } : null
      const liveRaceVmg = state.development ? { value: runtime.value } : undefined
      const displayedVmg = useVmgDisplay({ course: state.course, gps: state.gps, recordingActive: state.race !== null,
        raceReference: reference, liveRaceVmg, raceWindReference: runtime.windReference,
        context: runtime.displayContext === null ? null : JSON.stringify([state.race, runtime.displayContext]) })
      return React.createElement(LanguageProvider, { language: 'sv', setLanguage() {} },
        state.tab === 'race' ? React.createElement(RaceDashboardView, { course: state.course, gps: state.gps, compassDisplayMode: 'normal', laylineAlphaDegrees: 90,
          recordingActive: state.race !== null, raceReference: reference, displayedVmg,
          liveRaceVmg, raceWindReference: runtime.windReference }) : null,
        React.createElement(StartTimerView, { course: state.course, gps: state.gps, filteredGps: state.gps,
          phoneToBowMeters: state.offset, selectedMinutes: 1, onSelectedMinutesChange() {} }))
    }
    root.render(React.createElement(Harness))
    window.fixture = { update: changes => update(changes), wind, course }
  })
  const vmg = page.locator('.velocity-made-good .metric-value')
  const reason = page.locator('.vmg-unavailable-reason')
  const ttl = page.locator('.start-metric-row').filter({ hasText: 'TTL' }).locator('strong')
  const burn = page.locator('.start-metric-row').filter({ hasText: 'BURN' }).locator('strong')
  const change = async changes => { await page.evaluate(changes => window.fixture.update(changes), changes); await page.waitForTimeout(30) }
  await vmg.waitFor()
  assert.equal(await vmg.textContent(), '--')
  await change({ gps: { vmgCourseReliable: true } })
  const valid = await vmg.textContent()
  assert.notEqual(valid, '--')
  await change({ gps: { vmgCourseReliable: false, courseReliable: false } })
  assert.equal(await vmg.textContent(), valid)
  assert.equal(await reason.textContent(), 'GPS-kurs otillförlitlig')
  await change({ tab: 'setup' })
  await change({ tab: 'race' })
  assert.equal(await vmg.textContent(), valid, 'tab navigation must retain the last valid label')
  await change({ gps: { vmgCourseReliable: true, courseReliable: true, speedKnots: 5 } })
  assert.equal(await vmg.textContent(), '5,0')
  await change({ race: 'race-b', gps: { vmgCourseReliable: false } })
  assert.equal(await vmg.textContent(), '--')
  for (const reset of [{ race: null }]) {
    await change({ gps: { vmgCourseReliable: true } })
    await change({ ...reset, gps: { vmgCourseReliable: false } })
    assert.equal(await vmg.textContent(), '--')
  }
  for (const snapshot of [{ status: 'signed_in', ownerId: '00000000-0000-4000-8000-000000000001' }, { status: 'signed_out' }, { status: 'error', error: 'invalid_credentials' }]) {
    await change({ gps: { vmgCourseReliable: true } })
    await change({ gps: { vmgCourseReliable: false } })
    assert.notEqual(await vmg.textContent(), '--')
    await page.evaluate(snapshot => window.syntheticAccount(snapshot), snapshot)
    await page.waitForTimeout(30)
    assert.equal(await vmg.textContent(), '--', 'real account subscription must invalidate display retention')
  }
  await page.evaluate(() => window.syntheticAccount({ status: 'signed_out' }))
  await change({ gps: { vmgCourseReliable: true } })
  await page.clock.runFor(6001)
  await page.waitForTimeout(30)
  assert.notEqual(await vmg.textContent(), '--', 'stale GPS holds only the VMG label')
  assert.equal(await reason.textContent(), 'GPS-kurs otillförlitlig')
  await change({ gps: { vmgCourseReliable: true } })
  await page.evaluate(() => window.fixture.update({ course: { ...window.fixture.course, windHeadingDegrees: 90, windMeasurement: window.fixture.wind(90) }, gps: { vmgCourseReliable: false } }))
  await page.waitForTimeout(30)
  assert.equal(await vmg.textContent(), '--')
  await page.evaluate(() => window.fixture.update({ course: window.fixture.course, race: 'race-c', development: true }))
  await page.waitForTimeout(30)
  await page.evaluate(() => window.runtime.begin('race-c', Date.now(), window.fixture.course))
  await change({ gps: { vmgCourseReliable: true } })
  assert.notEqual(await vmg.textContent(), '--')
  const devValid = await vmg.textContent()
  await change({ gps: { vmgCourseReliable: false } })
  assert.equal(await vmg.textContent(), devValid)
  assert.equal(await page.evaluate(() => window.runtime.value), null, 'held display must not enter the current VMG calculation')
  assert.equal(await reason.textContent(), 'GPS-kurs otillförlitlig')
  for (let second = 0; second < 38; second++) {
    await page.clock.runFor(1000)
    await change({ hdg: 325 })
  }
  assert.notEqual(await page.evaluate(() => window.runtime.windReference.wvmg), 0)
  assert.equal(await vmg.textContent(), '--', 'a newly accepted Wvmg must invalidate the old numeric label')
  await change({ gps: { vmgCourseReliable: true } })
  assert.notEqual(await vmg.textContent(), '--')
  await page.evaluate(() => window.runtime.invalidate())
  await page.waitForTimeout(30)
  assert.equal(await vmg.textContent(), '--')
  await change({ gps: { speedKnots: 2 / .514444, courseReliable: true } })
  await page.locator('.timer-display').click()
  assert.equal(await ttl.textContent(), '10 s')
  assert.equal(await burn.textContent(), '+50 s')
  await change({ offset: 4 })
  assert.equal(await ttl.textContent(), '—')
  assert.equal(await burn.textContent(), '—')
  await change({ offset: 0, gps: { accuracyMeters: 6 } })
  assert.equal(await ttl.textContent(), '—')
  await change({ gps: { accuracyMeters: 2 } })
  assert.equal(await ttl.textContent(), '10 s')
  await change({ gps: { nativeCourseDegrees: null, positionCourseDegrees: null } })
  assert.equal(await ttl.textContent(), '—')
  await change({ gps: { nativeCourseDegrees: 0, positionCourseDegrees: 0 } })
  assert.equal(await ttl.textContent(), '10 s')
  await page.clock.runFor(6001)
  await page.waitForTimeout(30)
  assert.equal(await ttl.textContent(), '—', 'TTL must expire while countdown continues without GPS')
  assert.equal(await burn.textContent(), '—')
  assert.deepEqual(errors, [])
  console.log('Live instruments: VMG hold/recovery/tab continuity/reset in both paths, account and accepted-reference invalidation, zero/positive offset TTL, quality/source rejection and expiry passed')
} finally {
  await browser?.close()
  await server.close()
}
