import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const root = resolve(import.meta.dirname, '..')
const bundle = 'com.anflyg.tackwise.race-simulation'
const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8', ...options })
  if (result.error || result.status !== 0) throw new Error(`${command} failed: ${result.error?.message ?? result.stderr ?? result.status}`)
  return result.stdout
}
if (process.platform !== 'darwin') throw new Error('Requires macOS with Xcode and an iPhone 17 Pro simulator')
const devices = JSON.parse(run('xcrun', ['simctl', 'list', 'devices', 'available', '--json']))
const matches = Object.values(devices.devices).flat().filter(device => device.name === 'iPhone 17 Pro' && device.isAvailable)
if (!matches.length) throw new Error('No available iPhone 17 Pro simulator')
const device = matches.find(item => item.state === 'Booted') ?? matches[0]
run('npm', ['run', 'build:race-simulation'], { stdio: 'inherit' })
const temp = mkdtempSync(join(tmpdir(), 'tackwise-race-simulation-'))
mkdirSync(join(temp, 'ios'), { recursive: true })
cpSync(join(root, 'ios'), join(temp, 'ios'), { recursive: true })
mkdirSync(join(temp, 'scripts'), { recursive: true })
cpSync(join(root, 'scripts', 'guard-native-test-build.sh'), join(temp, 'scripts', 'guard-native-test-build.sh'), { recursive: true })
cpSync(join(root, 'dist-race-simulation'), join(temp, 'dist-race-simulation'), { recursive: true })
cpSync(join(root, 'package.json'), join(temp, 'package.json'))
symlinkSync(join(root, 'node_modules'), join(temp, 'node_modules'), 'dir')
writeFileSync(join(temp, 'capacitor.config.json'), JSON.stringify({ appId: bundle, appName: 'TackWise Simulation', webDir: 'dist-race-simulation', loggingBehavior: 'none', backgroundColor: '#FFFFFF' }))
// Only the disposable project is changed. The simulator app has no Watch target.
const project = join(temp, 'ios', 'App', 'App.xcodeproj', 'project.pbxproj')
let pbx = readFileSync(project, 'utf8')
const appBlock = /504EC3031FED79650016851F \/\* App \*\/ = \{[\s\S]*?name = App;/
const match = pbx.match(appBlock)
if (!match || !match[0].includes('A82500000000000000000004') || !match[0].includes('AA5545000000000000000002')) throw new Error('Unexpected Xcode project; refusing to build')
pbx = pbx.replace(appBlock, match[0].replace('A82500000000000000000004,', '').replace('AA5545000000000000000002,', ''))
writeFileSync(project, pbx)
const delegate = join(temp, 'ios', 'App', 'App', 'AppDelegate.swift')
let swift = readFileSync(delegate, 'utf8')
for (const plugin of ['WindHeadingPlugin', 'TackWiseAuthPlugin', 'WatchCountdownPlugin']) {
  const registration = `        bridge?.registerPluginInstance(${plugin}())`
  if (!swift.includes(registration)) throw new Error(`Unexpected native plugin registration: ${plugin}`)
  swift = swift.replace(registration, '')
}
writeFileSync(delegate, swift)
run('/usr/libexec/PlistBuddy', ['-c', 'Set :CFBundleDisplayName TackWise Simulation', join(temp, 'ios/App/App/Info.plist')])
run(join(root, 'node_modules', '.bin', 'cap'), ['copy', 'ios'], { cwd: temp, stdio: 'inherit' })
const products = join(temp, 'products')
run('xcodebuild', ['-project', join(temp, 'ios/App/App.xcodeproj'), '-target', 'App', '-configuration', 'Debug', '-sdk', 'iphonesimulator', `CONFIGURATION_BUILD_DIR=${products}`, `PRODUCT_BUNDLE_IDENTIFIER=${bundle}`, 'CODE_SIGNING_ALLOWED=NO', 'CODE_SIGN_ENTITLEMENTS=', 'DEVELOPMENT_TEAM=', 'TACKWISE_NATIVE_TEST_BUILD=1', 'SKIP_INSTALL=YES', 'build'], { cwd: temp, stdio: 'inherit' })
const app = join(products, 'App.app')
const builtId = run('/usr/libexec/PlistBuddy', ['-c', 'Print :CFBundleIdentifier', join(app, 'Info.plist')]).trim()
if (!builtId.startsWith('com.anflyg.tackwise.race-simulation')) throw new Error('Built app is not simulator-only; refusing installation')
if (builtId !== bundle) throw new Error('Built simulator identifier differs from requested install identifier; refusing installation')
if (device.state !== 'Booted') run('xcrun', ['simctl', 'boot', device.udid])
run('xcrun', ['simctl', 'bootstatus', device.udid, '-b'])
run('open', ['-a', 'Simulator'])
run('xcrun', ['simctl', 'install', device.udid, app])
run('xcrun', ['simctl', 'launch', device.udid, bundle])
const output = join(root, 'simulation-results', `full-race-${new Date().toISOString().replaceAll(':', '-')}`)
mkdirSync(output, { recursive: true })
console.log(`Simulation running on ${device.name}. Screenshots: ${output}`)
let previous = 0
for (const [seconds, name] of [[45, 'prestart'], [80, 'upwind'], [330, 'windward'], [500, 'leeward'], [575, 'finish']]) {
  await delay((seconds - previous) * 1000)
  run('xcrun', ['simctl', 'io', device.udid, 'screenshot', join(output, `${name}.png`)])
  previous = seconds
}
writeFileSync(join(output, 'result.json'), JSON.stringify({ scenario: 'synthetic-full-race', durationSeconds: 570, screenshots: 5 }, null, 2))
console.log('Simulation screenshots captured; inspect them to verify the native run.')
