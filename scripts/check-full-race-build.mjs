import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
const textFiles = dir => readdirSync(dir, { withFileTypes: true }).flatMap(item => item.isDirectory() ? textFiles(join(dir, item.name)) : /\.(js|html)$/.test(item.name) ? [readFileSync(join(dir, item.name), 'utf8')] : [])
const production = textFiles('dist').join('\n')
const simulation = textFiles('dist-race-simulation').join('\n')
assert(!production.includes('TackWiseGpsDiagnostic'), 'development GPS diagnostics must not ship in production')
assert(!production.includes('synthetic-full-race'), 'simulation entry must not ship in production')
assert(!production.includes('TACKWISE_NATIVE_TEST_ONLY'), 'production must not contain simulation marker')
assert(simulation.includes('synthetic-full-race'))
assert(simulation.includes('TACKWISE_NATIVE_TEST_ONLY'))
assert(simulation.includes("connect-src 'none'"))
console.log('Passed: production exclusion and simulation network/build guards')
