import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 0 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await page.goto(server.resolvedUrls.local[0])
  await page.evaluate(async () => {
    const { default: React } = await import('/node_modules/.vite/deps/react.js')
    const { default: { createRoot } } = await import('/node_modules/.vite/deps/react-dom_client.js')
    const { DeleteAccount } = await import('/src/components/AccountPanel.tsx')
    const { LanguageProvider } = await import('/src/i18n/LanguageContext.tsx')
    const container = document.createElement('main')
    document.body.replaceChildren(container)
    const root = createRoot(container)
    window.deletionCalls = 0
    window.renderDeletion = language => {
      root.render(React.createElement(LanguageProvider, { key: language, language, setLanguage() {} },
        React.createElement(DeleteAccount, {
          session: { snapshot: () => ({ ownerId: 'synthetic-owner' }) },
          ownerId: 'synthetic-owner',
          disabled: false,
          onBusy() {},
          async requestDeletion() {
            if (++window.deletionCalls === 1) throw new Error('simulated lost response')
          },
        })))
    }
    window.renderDeletion('en')
  })
  await page.getByRole('button', { name: 'Delete account', exact: true }).click()
  assert.match(await page.getByRole('group').innerText(), /permanently deleted.*Cancel any subscription separately/s)
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  assert.equal(await page.evaluate(() => window.deletionCalls), 0)
  await page.getByRole('button', { name: 'Delete account', exact: true }).click()
  await page.getByRole('button', { name: 'Confirm account deletion' }).click()
  await page.getByRole('alert').getByText(/could not confirm/).waitFor()
  await page.getByRole('button', { name: 'Try again' }).click()
  await page.getByRole('button', { name: 'Confirm account deletion' }).click()
  await page.getByRole('status').getByText(/Request received/).waitFor()
  assert.equal(await page.evaluate(() => window.deletionCalls), 2)
  await page.evaluate(() => window.renderDeletion('sv'))
  await page.getByRole('button', { name: 'Radera konto', exact: true }).click()
  assert.match(await page.getByRole('group').innerText(), /raderas permanent.*abonnemang separat/s)
  console.log('Mobile account deletion UI: confirmation, cancellation, uncertain response, retry and pending passed.')
} finally {
  await browser?.close()
  await server.close()
}
