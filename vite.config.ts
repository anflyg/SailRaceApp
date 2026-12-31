import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'

function readBuildSetting(name: string): string | null {
  try {
    const project = fs.readFileSync('ios/App/App.xcodeproj/project.pbxproj', 'utf8')
    return project.match(new RegExp(`${name}\\s*=\\s*([^;]+);`))?.[1]?.trim() ?? null
  } catch {
    return null
  }
}

const appVersion = process.env.VITE_APP_VERSION ?? readBuildSetting('MARKETING_VERSION')
const buildNumber = process.env.VITE_BUILD_NUMBER ?? readBuildSetting('CURRENT_PROJECT_VERSION')

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), {
    name: 'apple-sandbox-build',
    apply: 'build',
    generateBundle() {
      if (mode !== 'apple-sandbox') return
      if (process.env.VITE_COMMERCIAL_API_ORIGIN !== 'https://sandbox-api.tackwise.se'
        || process.env.VITE_COMMERCIAL_ACCESS_ENABLED !== 'true'
        || process.env.VITE_COMMERCIAL_BILLING_ENABLED !== 'true'
        || !process.env.VITE_PRIVACY_POLICY_URL?.startsWith('https://')) {
        this.error('Apple Sandbox requires its exact commercial origin, billing flags and HTTPS privacy URL.')
      }
      this.emitFile({ type: 'asset', fileName: 'apple-sandbox-build', source: 'https://sandbox-api.tackwise.se' })
    },
  }],
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(appVersion),
    'import.meta.env.VITE_BUILD_NUMBER': JSON.stringify(buildNumber),
  },
}))
