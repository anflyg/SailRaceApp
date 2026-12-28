// Synthetic presentation fixtures only; native motion/GPS requires device evidence.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { createServer } from 'vite'
import { chromium } from 'playwright'
const out = process.env.PHASE1_SCREENSHOTS ?? '/private/tmp/phase1-screenshots'
await fs.mkdir(out, { recursive: true })
const server = await createServer({ server: { host: '127.0.0.1', port: 5193, strictPort: true } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  for (const width of [320, 390, 430]) {
    for (const scale of [1, 1.4]) {
      await page.setViewportSize({ width, height: width === 320 && scale === 1 ? 568 : 932 })
      await page.goto('http://127.0.0.1:5193/?manual=1&view=race')
      await page.locator('.speed-secondary-row').waitFor()
      await page.locator('.aster-race-splash').waitFor({ state: 'detached' })
      await page.evaluate(scale => { document.documentElement.style.fontSize = `${16 * scale}px` }, scale)
      const bounds = await page.evaluate(() => {
        const rect = selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width, height: r.height } }
        const style = getComputedStyle(document.querySelector('.speed-secondary-row'))
        const metricValues = document.querySelectorAll('.metric-box .metric-value')
        const speedValue = metricValues[0]
        const headingValue = metricValues[1]
        return { roll: rect('.sailing-roll'), pitch: rect('.sailing-pitch'), speed: rect('.speed-with-attitude .metric-value'), speedLabel: rect('.speed-with-attitude .metric-label'), dots: rect('.wind-tack-cues'), speedFontSize: getComputedStyle(speedValue).fontSize, headingFontSize: getComputedStyle(headingValue).fontSize, border: style.borderWidth, background: style.backgroundColor, scroll: document.documentElement.scrollWidth }
      })
      assert(bounds.roll.bottom <= bounds.speed.y && bounds.pitch.bottom <= bounds.speed.y, JSON.stringify({ width, scale, ...bounds }))
      assert(bounds.speed.bottom <= bounds.speedLabel.y && bounds.speedLabel.bottom <= bounds.dots.y)
      assert.equal(bounds.speedFontSize, bounds.headingFontSize)
      assert(bounds.roll.x >= 0 && bounds.pitch.right <= width && bounds.scroll <= width)
      assert.equal(bounds.border, '0px')
      assert.equal(bounds.background, 'rgba(0, 0, 0, 0)')
      await page.screenshot({ path: `${out}/sailing-${width}-${scale}.png`, fullPage: true })
    }
  }
  // Exercise the advisory preference through Settings and a running Start countdown.
  const advisoryPage = await browser.newPage()
  await advisoryPage.goto('http://127.0.0.1:5193/')
  const toggle = advisoryPage.getByRole('switch', { name: 'Visa TTL och BURN' })
  const advisory = advisoryPage.getByRole('dialog', { name: 'Rådgivande startinformation' })
  assert.equal(await toggle.isChecked(), false)
  await toggle.click()
  await advisory.waitFor()
  assert.equal(await toggle.isChecked(), false)
  await advisory.getByRole('button', { name: 'Avbryt' }).click()
  assert.equal(await toggle.isChecked(), false)
  await toggle.click()
  await advisory.getByRole('button', { name: 'Aktivera' }).click()
  assert.equal(await toggle.isChecked(), true)
  await advisoryPage.reload()
  await toggle.waitFor()
  assert.equal(await toggle.isChecked(), true)
  await advisoryPage.getByRole('button', { name: 'Start', exact: true }).click()
  const timer = advisoryPage.locator('.timer-display')
  await timer.click()
  await advisoryPage.getByText('TTL', { exact: true }).waitFor()
  await advisoryPage.getByText('BURN', { exact: true }).waitFor()
  await advisoryPage.locator('.start-status').waitFor()
  await timer.click()
  await advisoryPage.getByRole('button', { name: 'Inställningar' }).click()
  await toggle.click()
  assert.equal(await advisory.isVisible(), false)
  assert.equal(await toggle.isChecked(), false)
  await advisoryPage.getByRole('button', { name: 'English' }).click()
  const englishToggle = advisoryPage.getByRole('switch', { name: 'Show TTL and BURN' })
  await englishToggle.click()
  const englishAdvisory = advisoryPage.getByRole('dialog', { name: 'Advisory start information' })
  await englishAdvisory.getByRole('button', { name: 'Cancel' }).click()
  assert.equal(await englishToggle.isChecked(), false)
  await advisoryPage.getByRole('button', { name: 'Start', exact: true }).click()
  await timer.click()
  await advisoryPage.locator('.timer-running').waitFor()
  assert.equal(await advisoryPage.getByText('TTL', { exact: true }).count(), 0)
  assert.equal(await advisoryPage.getByText('BURN', { exact: true }).count(), 0)
  assert.equal(await advisoryPage.locator('.start-status').count(), 0)
  await advisoryPage.getByText('GPS', { exact: true }).waitFor()
  await advisoryPage.getByRole('button', { name: 'End race' }).click()
  await advisoryPage.getByRole('dialog').getByRole('button', { name: 'End race' }).click()
  await advisoryPage.reload()
  assert.equal(await englishToggle.isChecked(), false)
  await advisoryPage.close()
  // Exercise actual Setup input validation/persistence and conservative capture.
  await page.goto('http://127.0.0.1:5193/')
  const distance = page.locator('.bow-distance-setting input')
  await distance.fill('4.2')
  await page.reload()
  await page.locator('.bow-distance-setting input').waitFor()
  assert.equal(await page.locator('.bow-distance-setting input').inputValue(), '4.2')
  await page.locator('.bow-distance-setting input').fill('16')
  await page.reload()
  assert.equal(await page.locator('.bow-distance-setting input').inputValue(), '4.2')
  assert(await page.locator('.setup-bow-distance').evaluate(e => e.getBoundingClientRect().bottom <= document.querySelector('#instruments-heading').getBoundingClientRect().top))
  await page.screenshot({ path: `${out}/setup-distance.png`, fullPage: true })
  // Mount Course and Start with fixed synthetic sensors to test input gates.
  await page.evaluate(async () => {
    const { default: React } = await import('/node_modules/.vite/deps/react.js')
    const { default: { createRoot } } = await import('/node_modules/.vite/deps/react-dom_client.js')
    const { CourseSetupView } = await import('/src/features/course/CourseSetupView.tsx')
    const { RaceDashboardView } = await import('/src/features/race/RaceDashboardView.tsx')
    const { StartTimerView } = await import('/src/features/timer/StartTimerView.tsx')
    const { LanguageProvider } = await import('/src/i18n/LanguageContext.tsx')
    document.querySelector('#root').remove()
    const container = document.createElement('div'); container.className = 'app-shell'; document.body.append(container)
    const root = createRoot(container)
    const point = (x,y) => ({ latitude: y/111320, longitude: x/111320, quality: 'good', accuracyAtSet: 3 })
    const measurement = { qualityModel: 'core-motion-v1', headingDegrees: 0, selectedHeadingDegrees: 0, selectedHeadingSource: 'back-vector-row', sampleCount: 40, referenceFrame: 'true-north', quality: 'good', spreadDegrees: 1, nativeDebug: null }
    const course = { points: { startA: point(-10,20), startB: point(10,22), kryss1: null, lans1: null }, windHeadingDegrees: 0, windMeasurement: measurement }
    const gps = { status: 'watching', latitude: 0, longitude: 0, accuracyMeters: 3, timestamp: Date.now(), courseReliable: true, courseDegrees: 0, nativeCourseDegrees: 0, positionCourseDegrees: 0, speedKnots: 2 / .514444, fusedSpeedKnots: 2 / .514444 }
    gps.presentationTimestamp = gps.timestamp
    const startMotion = { timestamp: gps.timestamp, speedKnots: gps.speedKnots, courseDegrees: 0, speedError: 0.05, courseError: 2, approximate: false }
    const noop = () => {}
    window.phase1 = (view, patch = {}) => root.render(React.createElement(LanguageProvider, { language: 'en', setLanguage: noop }, React.createElement('main', { className: 'app-panel' },
      view === 'course' ? React.createElement(CourseSetupView, { course: { ...course, ...patch }, gps, onToggleCoursePoint: noop, onWindHeadingChange: noop, onWindMeasurement: noop, onClearCourse: noop, gpsStatusMessage: null }) : view === 'race' ? React.createElement(RaceDashboardView, { course, gps, compassDisplayMode: 'normal', laylineAlphaDegrees: 90, ...patch }) : React.createElement(StartTimerView, { course, gps, startMotion, advisoryStartEnabled: true, heading: { degrees: 0, timestamp: Date.now() }, selectedMinutes: 1, onSelectedMinutesChange: noop, phoneToBowMeters: 4, ...patch }))))
    window.phase1('course')
  })
  await page.getByText('B end favored, 6°', { exact: false }).waitFor()
  assert.equal(await page.locator('.course-wind-feedback').count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Mät igen' }).count(), 0)
  await page.screenshot({ path: `${out}/course-advantage.png`, fullPage: true })
  await page.evaluate(() => window.phase1('course', { windHeadingDegrees: 90 }))
  assert.equal(await page.locator('.start-advantage').count(), 0)
  await page.evaluate(() => window.phase1('timer'))
  await page.locator('.timer-display').click()
  await page.locator('.start-metric-row').first().waitFor()
  assert.equal(await page.locator('.start-metric-row strong').first().textContent(), '9 s')
  await page.evaluate(() => window.phase1('timer', { heading: { degrees: null, timestamp: null } }))
  await page.waitForFunction(() => document.querySelector('.start-metric-row strong')?.textContent === '—')
  assert.equal(await page.locator('.start-metric-row strong').nth(1).textContent(), '—')
  await page.screenshot({ path: `${out}/start-heading-unavailable.png`, fullPage: true })
  await page.evaluate(() => window.phase1('race', { raceWindReference: { w0: 359, wvmg: 1 } }))
  await page.locator('.wind-shift-marker').waitFor()
  assert.equal(await page.locator('.wind-shift-marker').evaluate(element => element.style.left), '53.3333%')
  await page.evaluate(() => window.phase1('race', { raceWindReference: { w0: 359, wvmg: 1 }, heading: { degrees: null, timestamp: null } }))
  assert.equal(await page.locator('.wind-shift-marker').evaluate(element => element.style.left), '53.3333%')
  assert.deepEqual(errors, [])
  console.log(`Race performance UI checks passed; screenshots: ${out}`)
} finally { await browser?.close(); await server.close() }
