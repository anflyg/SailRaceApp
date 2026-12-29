import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { createServer } from 'vite'
import { chromium } from 'playwright'
const server = await createServer({ configFile: 'vite.race-simulation.config.ts', server: { host: '127.0.0.1', port: 5195, strictPort: true } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()
  const errors = [], external = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', request => { if (!request.url().startsWith('http://127.0.0.1:5195/')) external.push(request.url()) })
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') })
  await page.goto('http://127.0.0.1:5195/')
  const trace = []
  const step = async seconds => {
    for (let i = 0; i < seconds; i++) {
      await page.clock.runFor(1000)
      await page.waitForTimeout(1)
      if (process.env.TACKWISE_FULL_RACE_TRACE) trace.push(await page.evaluate(() => window.__FULL_RACE_STATUS__))
    }
  }
  await step(30)
  const prestart = await page.evaluate(() => window.__FULL_RACE_STATUS__)
  assert.equal(prestart.active, true)
  assert.notEqual(prestart.ttl, null)
  assert.notEqual(prestart.burn, null)
  await step(32)
  const started = await page.evaluate(() => window.__FULL_RACE_STATUS__)
  assert.equal(started.gun, true)
  assert.notEqual(started.wind, null)
  if (process.env.TACKWISE_FULL_RACE_OFFLINE === '1') {
    await page.context().setOffline(true)
    assert.equal(await page.evaluate(() => navigator.onLine), false)
  }
  await step(70)
  const upwind = await page.evaluate(() => window.__FULL_RACE_STATUS__)
  assert.notEqual(upwind.vmg, null)
  await step(440)
  const finish = await page.evaluate(() => window.__FULL_RACE_STATUS__)
  assert.equal(finish.elapsed, 570)
  assert.equal(finish.active, false)
  assert.equal(finish.wind, null)
  assert.equal(finish.vmg, null)
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), [])
  assert.deepEqual(external, [])
  assert.deepEqual(errors, [])
  if (process.env.TACKWISE_FULL_RACE_TRACE) {
    await writeFile(process.env.TACKWISE_FULL_RACE_TRACE, JSON.stringify(trace))
  }
  console.log('Passed: automatic countdown, TTL/BURN, gun, VMG, finish invalidation, no local storage or external requests')
} finally { await browser?.close(); await server.close() }
