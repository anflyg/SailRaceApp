import { CapacitorHttp, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { accountSession } from '../services/auth/native'
import { existingWorkerOrigin } from '../services/sync/nativeRuntime'
import { record } from '../services/sync/types'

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

type AccessSource = 'free' | 'trial' | 'app_store' | 'beta'
type Grant = { owner: string; source: AccessSource; eligible: boolean; expires: number; received: number; planExpiry?: number }
const cacheKey = 'tackwise:commercial-access:v1'
const sevenDaysMs = 7 * 24 * 60 * 60 * 1000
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

function readGrant(owner: string | undefined): Grant | null {
  if (!owner) return null
  try {
    const value: unknown = JSON.parse(localStorage.getItem(cacheKey) ?? 'null')
    return record(value) && value.owner === owner && typeof value.received === 'number'
      && typeof value.expires === 'number' && typeof value.eligible === 'boolean'
      && (value.source === 'free' || value.source === 'trial' || value.source === 'app_store' || value.source === 'beta')
      ? { owner, received: value.received, expires: value.expires, eligible: value.eligible, source: value.source, planExpiry: typeof value.planExpiry === 'number' ? value.planExpiry : undefined } : null
  } catch { return null }
}

function parseGrant(value: unknown, owner: string, received: number): Grant | null {
  if (!record(value) || value.userId !== owner || typeof value.verifiedAt !== 'string' || !record(value.entitlement)) return null
  const verifiedAt = Date.parse(value.verifiedAt)
  const { accessSource, plan, status, trialEligible, validUntil } = value.entitlement
  if (!Number.isFinite(verifiedAt) || status !== 'active' || typeof trialEligible !== 'boolean') return null
  if (accessSource === 'free' && plan === 'free' && validUntil === null) {
    return { owner, source: 'free', eligible: trialEligible, received, expires: received + sevenDaysMs }
  }
  if ((accessSource !== 'trial' && accessSource !== 'app_store' && accessSource !== 'beta')
    || plan !== 'pro' || typeof validUntil !== 'string') return null
  const remaining = Date.parse(validUntil) - verifiedAt
  if (!Number.isFinite(remaining) || remaining <= 0) return null
  return { owner, source: accessSource, eligible: false, received, expires: received + Math.min(remaining, sevenDaysMs), planExpiry: Date.parse(validUntil) }
}

export function useCommercialAccess(enabled: boolean, raceId: string | null) {
  const account = useMemo(() => enabled ? accountSession() : null, [enabled])
  const [owner, setOwner] = useState(() => account?.snapshot().ownerId)
  const [grant, setGrant] = useState(() => readGrant(owner))
  const [now, setNow] = useState(Date.now)
  const [failed, setFailed] = useState(false)
  const [price, setPrice] = useState<string>()
  const [billingStatus, setBillingStatus] = useState<'pending' | 'failed'>()
  const [busy, setBusy] = useState(false)
  const billingBusy = useRef(false)
  const submissions = useRef(new Set<string>())
  const raceGrant = useRef<{ raceId: string; owner: string } | null>(null)
  const generation = useRef(0)

  const refresh = useCallback(async (activate = false) => {
    const request = ++generation.current
    if (!apiOrigin || !account || !navigator.onLine || document.visibilityState !== 'visible') return
    try {
      const session = await account.current()
      if (!session || generation.current !== request) return
      const response = await CapacitorHttp.request({
        url: apiOrigin + (activate ? '/v1/trial' : '/v1/me'),
        method: activate ? 'POST' : 'GET',
        headers: { Authorization: `Bearer ${session.accessToken}` },
        disableRedirects: true,
      })
      if (generation.current !== request || account.snapshot().ownerId !== session.ownerId) return
      if (response.status === 401) {
        raceGrant.current = null
        localStorage.removeItem(cacheKey)
        setGrant(null)
      }
      if (response.status !== 200) { if (activate) setFailed(true); return }
      const received = Date.now()
      const next = parseGrant(response.data, session.ownerId, received)
      if (next?.source === 'free' || !next) raceGrant.current = null
      setGrant(next)
      setNow(received)
      setFailed(activate && !next)
      if (next) localStorage.setItem(cacheKey, JSON.stringify(next))
      else localStorage.removeItem(cacheKey)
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
    if (!account || !owner) return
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
    if (!owner || billingBusy.current) return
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
        const result = await storeKit.purchase({ ownerId: owner })
        if (result.state === 'pending') setBillingStatus('pending')
        if (result.state === 'verified' && result.transactionId) await submitTransaction(result.transactionId, owner)
      }
    } catch { setBillingStatus('failed') }
    finally { setBusy(false); billingBusy.current = false }
  }

  useEffect(() => {
    if (!account) return
    const update = () => {
      const next = account.snapshot()
      setOwner(next.ownerId)
      setGrant(current => current?.owner === next.ownerId ? current : readGrant(next.ownerId))
      if (next.status === 'signed_out') {
        generation.current++
        raceGrant.current = null
        setGrant(null)
        localStorage.removeItem(cacheKey)
      }
      if (next.status === 'signed_in') void refresh()
    }
    const foreground = () => { setNow(Date.now()); void refresh() }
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
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [enabled])

  const valid = grant && owner && grant.owner === owner && now >= grant.received && now < grant.expires ? grant : null
  const pro = !!valid && valid.source !== 'free'
  useEffect(() => {
    if (!raceId || !owner || (raceGrant.current && (raceGrant.current.raceId !== raceId || raceGrant.current.owner !== owner))) {
      raceGrant.current = null
    }
    if (raceId && owner && pro) raceGrant.current = { raceId, owner }
  }, [raceId, owner, pro])
  const held = !!raceId && !!owner && !!grant && now >= grant.received && !navigator.onLine
    && raceGrant.current?.raceId === raceId && raceGrant.current.owner === owner

  return {
    locked: enabled && !pro && !held,
    source: valid?.source ?? 'free',
    eligible: valid?.eligible ?? false,
    expiry: valid?.planExpiry,
    activate: () => { setFailed(false); void refresh(true) },
    failed,
    price,
    busy,
    billingStatus,
    loadPrice: () => { void storeKit.product().then(product => setPrice(product.price)).catch(() => setPrice(undefined)) },
    billing: (action: 'purchase' | 'restore' | 'manage') => { void runBilling(action) },
    signedIn: !!owner,
  }
}
