import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const fixture = '\0tackwise:commercial-auth-fixture'
const server = await createServer({
  plugins: [{
    name: 'commercial-auth-fixture',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === '../services/auth/native' && importer?.endsWith('/useCommercialAccess.ts')) return fixture
    },
    load(id) {
      if (id !== fixture) return
      return `
        export const accountSession = () => window.commercialFixture.account
        export const nativeCommercialAccess = {
          read: async () => window.commercialFixture.grant,
          refresh: async () => window.commercialFixture.grant,
          clear: async () => { window.commercialFixture.grant = {} },
        }
      `
    },
  }],
  server: { host: '127.0.0.1', port: 5199, strictPort: true },
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const origin = 'http://127.0.0.1:5199'
  const external = []
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => { if (!request.url().startsWith(origin)) external.push(request.url()) })
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') })
  await page.goto(origin)
  await page.evaluate(async () => {
    const { default: React } = await import('/node_modules/.vite/deps/react.js')
    const { default: { createRoot } } = await import('/node_modules/.vite/deps/react-dom_client.js')
    const { useCommercialAccess } = await import('/src/hooks/useCommercialAccess.ts')
    const { RaceDashboardView } = await import('/src/features/race/RaceDashboardView.tsx')
    const { CourseSetupView } = await import('/src/features/course/CourseSetupView.tsx')
    const { LanguageProvider } = await import('/src/i18n/LanguageContext.tsx')
    const { CommercialSettings, CommercialDialog } = await import('/src/components/CommercialAccess.tsx')
    const owner = '10000000-0000-4000-8000-000000000001'
    const second = '10000000-0000-4000-8000-000000000002'
    let snapshot = { ownerId: owner, status: 'signed_in' }
    const listeners = new Set()
    const container = document.createElement('main')
    container.id = 'commercial-test'
    container.className = 'app-shell race'
    document.body.replaceChildren(container)
    const fixture = window.commercialFixture = {
      account: {
        snapshot: () => snapshot,
        current: async () => ({ ownerId: snapshot.ownerId, accessToken: 'synthetic-only' }),
        subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener) },
      },
      grant: { owner, source: 'free', eligible: true, remainingMs: 180000 },
      setAccess(source, remainingMs = 180000) {
        this.grant = { owner, source, remainingMs, eligible: source === 'free' }
        window.dispatchEvent(new Event('online'))
      },
      switchAccount() {
        snapshot = { ownerId: second, status: 'signed_in' }
        listeners.forEach(listener => listener())
      },
    }
    const root = createRoot(container)
    const gps = { status: 'watching', error: null, latitude: 0, longitude: 0, accuracyMeters: 2,
      speedKnots: 4, courseDegrees: 42, courseReliable: true, timestamp: Date.now() }
    const course = { points: { startA: null, startB: null, kryss1: null, lans1: null }, windHeadingDegrees: null }
    function Harness({ raceId }) {
      const access = useCommercialAccess(true, raceId)
      return React.createElement(LanguageProvider, { language: 'en', setLanguage() {} },
        React.createElement('output', { 'data-access': access.source, 'data-locked': String(access.locked) }, raceId ?? ''),
        React.createElement(RaceDashboardView, { course, gps, displayedSpeedKnots: 4,
          heading: { degrees: 42, timestamp: Date.now() }, compassDisplayMode: 'normal', laylineAlphaDegrees: 90,
          onUpgrade: access.locked ? () => {} : undefined }),
        React.createElement(CourseSetupView, { course: { ...course, points: { ...course.points,
          startA: { latitude: 0, longitude: 0, quality: 'good' },
          startB: { latitude: 0, longitude: 0.001, quality: 'poor' } } }, gps,
          onUpgrade: access.locked ? () => {} : undefined, onToggleCoursePoint() {},
          onWindHeadingChange() {}, onWindMeasurement() {}, onClearCourse() {}, gpsStatusMessage: null }),
        React.createElement(CommercialSettings, { access, onOpen() {} }),
        window.commercialFixture.showDialog ? React.createElement(CommercialDialog, { access, onClose() {} }) : null,
      )
    }
    fixture.render = raceId => root.render(React.createElement(Harness, { raceId }))
    fixture.render(null)
  })
  const verify = async (source, locked) => {
    await page.locator(`#commercial-test output[data-access="${source}"][data-locked="${locked}"]`).waitFor({ state: 'attached', timeout: 5000 })
    assert.equal(await page.locator('#commercial-test .speed-with-attitude .metric-value').textContent(), '4,0')
    assert.equal(await page.getByLabel('Heading', { exact: true }).locator('.metric-value').textContent(), locked ? 'PRO' : '042°')
    assert.equal(await page.locator('.course-view').getByText('Start advantage withheld: poor GPS endpoints. Recapture A/B with better GPS.').count(), 1)
    assert.equal(await page.locator('.course-view').getByText('Tap A/B when the bow is at the mark.', { exact: false }).count(), 0)
    assert.equal(await page.locator('.course-view .start-advantage button').count(), locked ? 1 : 0)
  }
  await verify('free', true)
  if (process.env.TACKWISE_SCREENSHOTS) {
    await page.locator('#commercial-test .race-view').screenshot({ path: process.env.TACKWISE_SCREENSHOTS + '/free-instruments.png' })
    await page.locator('#commercial-test .settings-card').screenshot({ path: process.env.TACKWISE_SCREENSHOTS + '/subscription-settings.png' })
    await page.evaluate(() => { window.commercialFixture.showDialog = true; window.commercialFixture.render(null) })
    await page.locator('dialog[open]').waitFor()
    await page.locator('dialog').screenshot({ path: process.env.TACKWISE_SCREENSHOTS + '/upgrade-dialog.png' })
    await page.evaluate(() => { window.commercialFixture.showDialog = false; window.commercialFixture.render(null) })
  }
  for (const source of ['trial', 'app_store', 'beta']) {
    await page.evaluate(value => window.commercialFixture.setAccess(value), source)
    await verify(source, false)
    if (source === 'app_store' && process.env.TACKWISE_SCREENSHOTS) {
      await page.locator('#commercial-test .race-view').screenshot({ path: process.env.TACKWISE_SCREENSHOTS + '/pro-instruments.png' })
    }
  }
  // Existing race remains authorized through a lost connection and grant expiry.
  await page.evaluate(() => window.commercialFixture.setAccess('beta', 5000))
  await page.evaluate(() => window.commercialFixture.render('active-race'))
  await page.locator('#commercial-test output').filter({ hasText: 'active-race' }).waitFor({ state: 'attached', timeout: 5000 })
  await page.context().setOffline(true)
  await page.clock.runFor(6000)
  await verify('free', false)
  await page.evaluate(() => window.commercialFixture.render(null))
  await verify('free', true)
  await page.context().setOffline(false)
  await page.evaluate(() => window.commercialFixture.setAccess('app_store'))
  await verify('app_store', false)
  await page.evaluate(() => window.commercialFixture.switchAccount())
  await verify('free', true)
  assert.deepEqual(external, [])
  assert.deepEqual(errors, [])
  console.log('Commercial UI: Free, Trial, Pro, Beta, SOG, locked heading, offline expiry, active-race continuity and account switch passed with injected native grants.')
} finally {
  await browser?.close()
  await server.close()
}
