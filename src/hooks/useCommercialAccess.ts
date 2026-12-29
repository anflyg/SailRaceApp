import { CapacitorHttp, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { accountSession, nativeCommercialAccess, type NativeGrant } from '../services/auth/native'
import { existingWorkerOrigin } from '../services/sync/nativeRuntime'

interface StoreKitBridge {
  product(): Promise<{ available: boolean; price?: string }>
  purchase(options: { ownerId: string }): Promise<{ state: 'verified' | 'pending' | 'cancelled'; transactionId?: string }>
  restore(): Promise<{ transactionIds: string[] }>
  transactions(): Promise<{ transactionIds: string[] }>
  finish(options: { transactionId: string }): Promise<void>
  manage(): Promise<void>
  addListener(event: 'transactionChanged', listener: (event: { transactionId: string }) => void): Promise<PluginListenerHandle>
}
const storeKit = registerPlugin<StoreKitBridge>('TackWiseStoreKit')

type Grant = Required<Pick<NativeGrant, 'owner' | 'source' | 'eligible'>> & { planExpiry?: number; expires: number; grantEnd: number; wall: number }
function commercialOrigin(): string | null {
  const configured: unknown = import.meta.env.VITE_COMMERCIAL_API_ORIGIN
  if (configured === undefined || configured === '') return existingWorkerOrigin
  if (typeof configured !== 'string') return null
  try {
    const url = new URL(configured)
    return url.protocol === 'https:' && url.origin === configured ? configured : null
  } catch { return null }
}
const apiOrigin = commercialOrigin()
const billingEnabled = import.meta.env.VITE_COMMERCIAL_BILLING_ENABLED === 'true'

function liveGrant(value: NativeGrant, owner: string, requestedAt: number): Grant | null {
  if (value.owner !== owner.toLowerCase() || !value.source || value.eligible === undefined ||
      !Number.isFinite(value.remainingMs) || !value.remainingMs || value.remainingMs <= 0) return null
  return { owner, source: value.source, eligible: value.eligible, planExpiry: value.planExpiry,
    expires: requestedAt + value.remainingMs, grantEnd: requestedAt + (value.planRemainingMs ?? value.remainingMs), wall: Date.now() }
}

export function useCommercialAccess(enabled: boolean, raceId: string | null) {
  const account = useMemo(() => enabled ? accountSession() : null, [enabled])
  useEffect(() => { if (enabled) localStorage.removeItem('tackwise:commercial-access:v1') }, [enabled])
  const [owner, setOwner] = useState(() => account?.snapshot().ownerId)
  const [grant, setGrant] = useState<Grant | null>(null)
  const [now, setNow] = useState(() => performance.now())
  const [failed, setFailed] = useState(false)
  const [price, setPrice] = useState<string>()
  const [billingStatus, setBillingStatus] = useState<'pending' | 'failed'>()
  const [busy, setBusy] = useState(false)
  const billingBusy = useRef(false)
  const submissions = useRef(new Set<string>())
  const raceGrant = useRef<{ raceId: string; owner: string; grantEnd: number } | null>(null)
  const generation = useRef(0)

  const refresh = useCallback(async (activate = false) => {
    const request = ++generation.current
    if (!apiOrigin || !account || !navigator.onLine || document.visibilityState !== 'visible') return
    try {
      const session = await account.current()
      if (!session || generation.current !== request) return
      const requestedAt = performance.now()
      const response = await nativeCommercialAccess.refresh(activate)
      if (generation.current !== request || account.snapshot().ownerId !== session.ownerId) return
      const next = liveGrant(response, session.ownerId, requestedAt)
      if (response.revoked || response.invalidClock ||
        (!next || next.source === 'free') && raceGrant.current && performance.now() < raceGrant.current.grantEnd) {
        raceGrant.current = null
      }
      setGrant(next)
      setNow(performance.now())
      setFailed(activate && !next)
    } catch { if (activate && generation.current === request) setFailed(true) }
  }, [account])

  const submitTransaction = useCallback(async (transactionId: string, expectedOwner?: string) => {
    if (!apiOrigin || !account || !navigator.onLine || !/^[0-9]{1,24}$/.test(transactionId) || submissions.current.has(transactionId)) return
    submissions.current.add(transactionId)
    try {
      const session = await account.current()
      if (!session || (expectedOwner && session.ownerId !== expectedOwner)) return
      const result = await CapacitorHttp.request({
        url: apiOrigin + '/v1/subscription/app-store',
        method: 'POST',
        headers: { Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'application/json' },
        data: { transactionId },
        disableRedirects: true,
      })
      if (result.status !== 200 || account.snapshot().ownerId !== session.ownerId) throw new Error('Verification unavailable')
      await storeKit.finish({ transactionId })
      await refresh()
    } finally { submissions.current.delete(transactionId) }
  }, [account, refresh])

  useEffect(() => {
    if (!billingEnabled || !account || !owner) return
    let disposed = false
    const handle = storeKit.addListener('transactionChanged', ({ transactionId }) => {
      if (!disposed) void submitTransaction(transactionId, owner).catch(() => {})
    })
    void handle.catch(() => {})
    const reconcile = () => {
      void storeKit.transactions().then(async ({ transactionIds }) => {
        for (const id of transactionIds) {
          if (disposed) break
          await submitTransaction(id, owner).catch(() => {})
        }
      }).catch(() => {})
    }
    const foreground = () => { if (document.visibilityState === 'visible') reconcile() }
    document.addEventListener('visibilitychange', foreground)
    window.addEventListener('online', reconcile)
    reconcile()
    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', foreground)
      window.removeEventListener('online', reconcile)
      void handle.then(listener => listener.remove()).catch(() => {})
    }
  }, [account, owner, submitTransaction])

  const runBilling = async (action: 'purchase' | 'restore' | 'manage') => {
    if (!billingEnabled || !owner || billingBusy.current) return
    billingBusy.current = true
    setBusy(true)
    setBillingStatus(undefined)
    try {
      if (action === 'manage') await storeKit.manage()
      else if (action === 'restore') {
        const { transactionIds } = await storeKit.restore()
        for (const id of transactionIds) await submitTransaction(id, owner)
        await refresh()
      } else {
        const session = await account?.current()
        if (!navigator.onLine || session?.ownerId !== owner) throw new Error('Verification unavailable')
        const requestedAt = performance.now()
        const response = await nativeCommercialAccess.refresh(false)
        if (!liveGrant(response, owner, requestedAt) || account?.snapshot().ownerId !== owner) {
          throw new Error('Verification unavailable')
        }
        const result = await storeKit.purchase({ ownerId: owner })
        if (result.state === 'pending') setBillingStatus('pending')
        if (result.state === 'verified' && result.transactionId) await submitTransaction(result.transactionId, owner)
      }
    } catch { setBillingStatus('failed') }
    finally { setBusy(false); billingBusy.current = false }
  }

  useEffect(() => {
    if (!account) return
    let observedOwner: string | undefined
    let observedStatus: string | undefined
    const readCached = async (id: string, version: number) => {
      try {
        const requestedAt = performance.now()
        const response = await nativeCommercialAccess.read()
        if (generation.current !== version || account.snapshot().ownerId !== id) return
        if (response.invalidClock) raceGrant.current = null
        const next = liveGrant(response, id, requestedAt)
        setGrant(next)
        setNow(performance.now())
      } catch { /* No cached access when the native vault cannot be read. */ }
    }
    const update = () => {
      const next = account.snapshot()
      const current = next.ownerId
      const previousStatus = observedStatus
      observedStatus = next.status
      setOwner(current)
      if (current !== observedOwner || next.status === 'signed_out') {
        observedOwner = current
        const version = ++generation.current
        raceGrant.current = null
        setGrant(null)
        if (current) void readCached(current, version).then(() => {
          if (generation.current === version && account.snapshot().status === 'signed_in') void refresh()
        })
      } else if (current && previousStatus !== 'signed_in' && next.status === 'signed_in') {
        void refresh()
      }
    }
    const foreground = () => {
      if (document.visibilityState !== 'visible') return
      setNow(performance.now())
      if (observedOwner) {
        const version = ++generation.current
        void readCached(observedOwner, version).then(() => {
          if (generation.current === version) void refresh()
        })
      }
    }
    const unsubscribe = account.subscribe(update)
    window.addEventListener('online', foreground)
    document.addEventListener('visibilitychange', foreground)
    update()
    return () => {
      generation.current++
      unsubscribe()
      window.removeEventListener('online', foreground)
      document.removeEventListener('visibilitychange', foreground)
    }
  }, [account, refresh])

  useEffect(() => {
    if (!enabled) return
    const timer = window.setInterval(() => setNow(performance.now()), 1000)
    return () => window.clearInterval(timer)
  }, [enabled])

  const valid = grant && owner && grant.owner === owner && now < grant.expires ? grant : null
  const pro = !!valid && valid.source !== 'free'
  useEffect(() => {
    if (!raceId || !owner || (raceGrant.current && (raceGrant.current.raceId !== raceId || raceGrant.current.owner !== owner))) {
      raceGrant.current = null
    }
    if (raceId && owner && pro && valid ) raceGrant.current = { raceId, owner, grantEnd: valid.grantEnd }
  }, [raceId, owner, pro, valid])
  const held = !!raceId && !!owner
    && raceGrant.current?.raceId === raceId && raceGrant.current.owner === owner

  return {
    locked: enabled && !pro && !held,
    source: valid?.source ?? 'free',
    eligible: valid?.eligible ?? false,
    expiry: valid?.planExpiry,
    activate: () => { setFailed(false); void refresh(true) },
    failed,
    price,
    billingEnabled,
    busy,
    billingStatus,
    loadPrice: () => { if (!billingEnabled) return; void storeKit.product().then(product => setPrice(product.price)).catch(() => setPrice(undefined)) },
    billing: (action: 'purchase' | 'restore' | 'manage') => { void runBilling(action) },
    signedIn: !!owner,
  }
}
