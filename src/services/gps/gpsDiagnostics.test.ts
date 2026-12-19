import { describe, expect, it } from 'vitest'
import { createGpsDiagnostics } from './gpsDiagnostics'

describe('transient GPS diagnostics', () => {
  it('accounts for every receipt and excludes stopped time and gaps across watches', () => {
    const diagnostics = createGpsDiagnostics()
    diagnostics.start(0)
    diagnostics.receive(1000, 1000)
    diagnostics.ingest('processed', 1000)
    diagnostics.receive(1000, 4001)
    diagnostics.ingest('duplicate', 1000)
    diagnostics.receive(500, 5000)
    diagnostics.ingest('outOfOrder', 500)
    diagnostics.receive(null, 5000)
    diagnostics.ingest('invalid', null)
    diagnostics.receive(5000, 5000)
    diagnostics.ingest('processed', 5000)
    diagnostics.stop(5000)
    diagnostics.start(20000)
    diagnostics.receive(20500, 20500)
    diagnostics.ingest('processed', 20500)
    expect(diagnostics.snapshot(21000)).toEqual({ received: 6, processed: 3, duplicate: 1, outOfOrder: 1,
      invalid: 1, delayed: 2, unaccounted: 0, elapsedSeconds: 6, longestGapMs: 4000, receivedHz: 1, processedHz: 0.5 })
  })
})
