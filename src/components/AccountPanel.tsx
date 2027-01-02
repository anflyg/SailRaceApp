import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useTranslation } from '../i18n/LanguageContext'
import { nativeAccountDeletion } from '../services/auth/accountDeletion'
import { accountSession } from '../services/auth/native'
import { copyAccountIdToClipboard } from './accountIdClipboard'
import type { AccountSession, AccountSnapshot } from '../services/auth/types'
import './AccountPanel.css'
const unavailable: AccountSnapshot = { status: 'signed_out' }
const noSubscribe = () => () => {}
const unavailableSnapshot = () => unavailable

export function AccountPanel({ session: injected }: { session?: AccountSession | null }) {
  const { t } = useTranslation()
  const session = useMemo(() => injected === undefined ? accountSession() : injected, [injected])
  const state = useSyncExternalStore(session?.subscribe ?? noSubscribe, session?.snapshot ?? unavailableSnapshot, session?.snapshot ?? unavailableSnapshot)
  const requestDeletion = useMemo(nativeAccountDeletion, [])
  const [deleting, setDeleting] = useState(false)
  const [logoutFailed, setLogoutFailed] = useState(false)
  const [copyFeedback, setCopyFeedback] = useState<'copied' | 'fallback' | null>(null)
  const fallbackInput = useRef<HTMLInputElement>(null)
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const signedInOwnerId = state.status === 'signed_in' && state.ownerId ? state.ownerId : null
  useEffect(() => () => { if (feedbackTimer.current) clearTimeout(feedbackTimer.current) }, [])
  useEffect(() => {
    if (copyFeedback === 'fallback') {
      fallbackInput.current?.focus()
      fallbackInput.current?.select()
    }
  }, [copyFeedback])
  const copyAccountId = async () => {
    if (!signedInOwnerId) return
    const copied = await copyAccountIdToClipboard(signedInOwnerId)
    setCopyFeedback(copied ? 'copied' : 'fallback')
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current)
    if (copied) feedbackTimer.current = setTimeout(() => setCopyFeedback(null), 1800)
  }
  useEffect(() => {
    if (!session) return
    const restore = () => { if (document.visibilityState === 'visible') void session.restore().catch(() => {}) }
    restore()
    window.addEventListener('online', restore)
    document.addEventListener('visibilitychange', restore)
    return () => { window.removeEventListener('online', restore); document.removeEventListener('visibilitychange', restore) }
  }, [session])
  const busy = state.status === 'restoring' || state.status === 'signing_in'
  const canRetryLogout = logoutFailed || (state.status === 'error' && state.error === 'storage_unavailable')
  const label = state.status === 'signed_in' ? t('account.signedIn') : busy ? t('account.busy')
    : state.status === 'offline' ? t('account.offline')
    : state.error === 'storage_unavailable' ? t('account.storage') : state.error && state.error !== 'cancelled' ? t('account.error') : t('account.signedOut')
  return <section className="settings-card account-panel" aria-labelledby="account-heading">
    <h2 className="settings-card-heading" id="account-heading"><svg className="settings-icon" aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c.7-3.5 3.1-5.3 7-5.3s6.3 1.8 7 5.3"/></svg> {t(state.ownerId ? 'account.settingsTitle' : 'account.title')}</h2>
    <div className="account-panel-content">
      {!state.ownerId && <button className="account-sign-in" type="button" disabled={!session || busy || logoutFailed}
        onClick={() => { void session?.signIn().catch(() => {}) }}> {t('account.signIn')}</button>}
      <p className={state.status === 'signed_in' ? 'account-status signed-in' : 'account-status'} role="status"><span className="settings-status-indicator" aria-hidden="true" /> {label}</p>
      {signedInOwnerId && <div className="account-id-control">
        <span className="account-id-label">{t('account.idLabel')}</span>
        <div className="account-id-row">
          <code className="account-id-value">{signedInOwnerId}</code>
          <button className="account-sign-out account-id-copy" type="button" onClick={() => void copyAccountId()}>{t('account.copyId')}</button>
        </div>
        {copyFeedback === 'copied' && <p className="account-id-feedback" role="status">{t('account.idCopied')}</p>}
        {copyFeedback === 'fallback' && <div className="account-id-fallback">
          <p className="account-id-feedback" role="status">{t('account.copyFallback')}</p>
          <input ref={fallbackInput} aria-label={t('account.idLabel')} readOnly value={signedInOwnerId} onFocus={event => event.currentTarget.select()} />
        </div>}
      </div>}
      {session && (state.ownerId || canRetryLogout) && <button className="account-sign-out" type="button" disabled={busy || deleting} onClick={() => {
        void session.logout().then(() => setLogoutFailed(false)).catch(() => setLogoutFailed(true))
      }}>{t('account.signOut')}</button>}
      {session && state.ownerId && requestDeletion &&
        <DeleteAccount key={state.ownerId} session={session} ownerId={state.ownerId}
          disabled={state.status !== 'signed_in'} onBusy={setDeleting} requestDeletion={requestDeletion} />}
      {logoutFailed && <p role="alert">{t('account.logoutError')}</p>}
    </div>
  </section>
}

export function DeleteAccount({ session, ownerId, disabled, onBusy, requestDeletion }: {
  session: AccountSession
  ownerId: string
  disabled: boolean
  onBusy: (busy: boolean) => void
  requestDeletion: NonNullable<ReturnType<typeof nativeAccountDeletion>>
}) {
  const { t } = useTranslation()
  const [phase, setPhase] = useState<'idle' | 'confirm' | 'sending' | 'pending' | 'unknown'>('idle')
  const inFlight = useRef(false)
  const confirm = async () => {
    if (disabled || inFlight.current || phase !== 'confirm' || session.snapshot().ownerId !== ownerId) return
    inFlight.current = true
    onBusy(true)
    setPhase('sending')
    try {
      await requestDeletion(session, ownerId)
      setPhase('pending')
    } catch {
      setPhase('unknown')
    } finally {
      inFlight.current = false
      onBusy(false)
    }
  }

  return <div className="account-deletion">
    {(phase === 'idle' || phase === 'unknown') &&
      <button className="account-sign-out account-delete" type="button" disabled={disabled}
        onClick={() => setPhase('confirm')}>{t(phase === 'idle' ? 'account.delete' : 'account.deleteRetry')}</button>}
    {phase === 'confirm' && <div role="group" aria-labelledby="account-deletion-warning">
      <p id="account-deletion-warning">{t('account.deleteWarning')}</p>
      <button className="account-sign-out account-delete" type="button" disabled={disabled}
        onClick={() => void confirm()}>{t('account.deleteConfirm')}</button>
      <button className="account-sign-out" type="button" onClick={() => setPhase('idle')}>{t('account.deleteCancel')}</button>
    </div>}
    {phase === 'sending' && <p role="status">{t('account.deleteSending')}</p>}
    {phase === 'pending' && <p role="status">{t('account.deletePending')}</p>}
    {phase === 'unknown' && <p role="alert">{t('account.deleteUnknown')}</p>}
  </div>
}
