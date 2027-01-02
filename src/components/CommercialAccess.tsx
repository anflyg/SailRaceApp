import { useEffect, useRef } from 'react'
import { useTranslation } from '../i18n/LanguageContext'
import type { useCommercialAccess } from '../hooks/useCommercialAccess'

export function ProValue({ onClick }: { onClick: () => void }) {
  return <button type="button" className="pro-instrument-value" onClick={onClick}>PRO</button>
}

type Access = ReturnType<typeof useCommercialAccess>

export function CommercialSettings({ access, onOpen }: { access: Access; onOpen: () => void }) {
  const { language } = useTranslation()
  const labels = language === 'sv'
    ? { free: 'Free', trial: 'Provperiod', beta: 'TestFlight / Beta', app_store: 'Pro' }
    : { free: 'Free', trial: 'Trial', beta: 'TestFlight / Beta', app_store: 'Pro' }
  return <section className="settings-card" aria-labelledby="subscription-heading">
    <h2 className="settings-card-heading" id="subscription-heading"><svg className="settings-icon" aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/></svg> {language === 'sv' ? 'Prenumeration' : 'Subscription'}</h2>
    <div className="settings-subscription-content">
      <p className="settings-subscription-row">{labels[access.source]}</p>
      {access.expiry && <p className="settings-subscription-row"><span>{language === 'sv' ? 'Åtkomst till' : 'Access through'}</span>
        <strong>{new Date(access.expiry).toLocaleDateString(language)}</strong>
      </p>}
      {access.billingEnabled && access.source === 'app_store' && <button className="settings-subscription-button secondary-button" type="button" disabled={access.busy} onClick={() => access.billing('manage')}>
      {language === 'sv' ? 'Hantera prenumeration' : 'Manage subscription'}
      </button>}
      <button className="settings-subscription-button primary-button" type="button" onClick={onOpen}>{language === 'sv' ? 'Visa åtkomstalternativ' : 'View access options'}</button>
    </div>
  </section>
}

export function CommercialDialog({ access, onClose }: { access: Access; onClose: () => void }) {
  const { language } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  const sv = language === 'sv'
  const beta = access.source === 'beta'
  const sandbox = import.meta.env.MODE === 'apple-sandbox'
  const configuredPrivacyUrl: unknown = import.meta.env.VITE_PRIVACY_POLICY_URL
  const privacyUrl = typeof configuredPrivacyUrl === 'string' && configuredPrivacyUrl.startsWith('https://') ? configuredPrivacyUrl : null
  const canPurchase = access.billingEnabled && access.signedIn && access.source !== 'app_store' && (!beta || sandbox) && access.price && (privacyUrl || sandbox)
  return <dialog ref={dialog} onCancel={onClose} aria-labelledby="commercial-heading">
    <h2 id="commercial-heading">TackWise Pro</h2>
    <p>{sv ? 'Avancerade seglingsinstrument, molnsynk och privat raceanalys.' : 'Advanced sailing instruments, cloud sync and private race analysis.'}</p>
    {beta && <p>{sv ? 'Du har full åtkomst via TestFlight / Beta.' : 'You have full access through TestFlight / Beta.'}</p>}
    {access.eligible && <button type="button" onClick={access.activate}>{sv ? 'Aktivera 30 dagars provperiod' : 'Activate 30-day trial'}</button>}
    {access.eligible && <p>{sv ? 'Provperioden övergår inte automatiskt i en prenumeration.' : 'The trial does not automatically become a subscription.'}</p>}
    {canPurchase && <>
      <button type="button" disabled={access.busy} onClick={() => access.billing('purchase')}>
        {sv ? `Prenumerera – ${access.price} per år` : `Subscribe – ${access.price} per year`}
      </button>
      <p>{sv ? 'Prenumerationen förnyas automatiskt varje år tills du avslutar den.' : 'The subscription renews automatically every year until cancelled.'}</p>
      <p><a href="https://www.apple.com/legal/internet-services/itunes/dev/stdeula/">{sv ? 'Villkor' : 'Terms'}</a>
        {privacyUrl && <> {' · '}<a href={privacyUrl}>{sv ? 'Integritetspolicy' : 'Privacy policy'}</a></>}</p>
    </>}
    {access.billingEnabled && access.signedIn && (!beta || sandbox) && <button type="button" disabled={access.busy} onClick={() => access.billing('restore')}>
      {sv ? 'Återställ köp' : 'Restore purchases'}
    </button>}
    {access.billingStatus && <p role="status">{access.billingStatus === 'pending'
      ? (sv ? 'Köpet väntar på godkännande.' : 'Purchase is pending.')
      : (sv ? 'Köpet kunde inte verifieras. Försök igen.' : 'The purchase could not be verified. Try again.')}</p>}
    {access.failed && <p role="status">{sv ? 'Provperioden kunde inte aktiveras.' : 'The trial could not be activated.'}</p>}
    <form method="dialog" onSubmit={onClose}>
      <button type="submit">{sv ? 'Stäng' : 'Close'}</button>
    </form>
  </dialog>
}
