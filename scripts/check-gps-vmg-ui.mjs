// Synthetic coordinates only. Exercise the actual filtering hook with browser effects.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const server = await createServer({ server: { host: '127.0.0.1', port: 5194, strictPort: true } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()
  await page.goto('http://127.0.0.1:5194/')
  const results = await page.evaluate(async () => {
    const { default: React } = await import('/node_modules/.vite/deps/react.js')
    const { default: { createRoot } } = await import('/node_modules/.vite/deps/react-dom_client.js')
    const { useFilteredGps } = await import('/src/hooks/useFilteredGps.ts')
    document.querySelector('#root').remove()
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    let latest
    function Harness({ reading }) {
      latest = useFilteredGps(reading)
      return null
    }
    const realNow = Date.now
    const base = realNow()
    let currentTime = base
    Date.now = () => currentTime
    const push = async (seconds, latitude, longitude, course = 81) => {
      currentTime = base + seconds * 1000
      root.render(React.createElement(Harness, { reading: { status: 'watching', error: null,
        latitude, longitude, accuracyMeters: 2, speedKnots: 5, courseDegrees: course,
        courseReliable: true, timestamp: Date.now() } }))
      await new Promise(resolve => setTimeout(resolve, 25))
      return { reliable: latest.vmgCourseReliable, course: latest.courseDegrees, startReliable: latest.courseReliable }
    }
    const stationary = []
    for (let i = 0; i <= 80; i++) stationary.push(await push(i, 0, 0, 327.4))
    const moving = []
    for (let i = 1; i <= 78; i++) moving.push(await push(80 + i, -i * 0.000016, -i * 0.000012, 81))
    const stopped = []
    for (let i = 1; i <= 12; i++) stopped.push(await push(158 + i, -78 * 0.000016, -78 * 0.000012, 81))
    Date.now = realNow
    root.unmount()
    return { stationary, moving, stopped }
  })
  assert(results.stationary.every(sample => !sample.reliable))
  assert(results.moving.some(sample => sample.reliable && sample.course > 210 && sample.course < 225), JSON.stringify(results.moving))
  assert(results.moving.every(sample => !sample.reliable || (sample.course > 210 && sample.course < 225)))
  assert(results.stopped.every(sample => !sample.reliable))
  console.log('GPS VMG hook: synthetic stale course, disagreement, recovery and evidence expiry passed')
} finally {
  await browser?.close()
  await server.close()
}
