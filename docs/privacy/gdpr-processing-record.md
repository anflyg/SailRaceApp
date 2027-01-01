# GDPR Processing Record

**Status:** Initial engineering record; legal bases and final controller details require review before commercial launch.

## Core processing activities

### Account/authentication
Purpose: identify the user across TackWise services.
Data: Apple/Supabase identity data, opaque user UUID, `profiles`, `entitlements`, `entitlement_admin_audit` and related account state. Account deletion covers these records; personal profile/entitlement/Auth data is deleted after deletion no longer depends on its references. Any separately retained operational audit record is minimized and has a reviewed purpose, access restriction and retention period. A lawful-retention exception must be separately documented and scoped.
Processors/providers: Apple, Supabase.

### On-device race heading

The owner-approved recording change was reviewed on 2026-12-21. The product purpose is sailor review and portable race export. One optional filtered true-north angle is attached to an existing race sample at 1 Hz near the gun and 0.2 Hz otherwise, only while recording and only while current. Location and timestamps make heading personal race telemetry. The app needs neither raw motion nor a separate heading history, additional collection permission, new processor, or extra retention period.

HDG follows existing local race retention and deletion. JSON, CSV and GPX are user-initiated exports. Files already shared are managed by their recipient. The existing native share path stages a ZIP in the app cache. Explicit sync of a completed race can carry the already-defined raw-v1 optional field through the existing authenticated private upload path. Local race deletion does not delete accepted remote artifacts. Cloud release remains subject to the accepted privacy decisions and the documented residual account-erasure risk. Documented local review covers this field and the app version/build recording provenance. It does not approve any new cloud processing or collection of wind lineage. Physical-device checks for freshness, mount orientation and omission on loss remain pending.

### Race synchronization and storage
Purpose: sync, backup, history and analysis requested by the user.
Data: versioned GPS/location telemetry and necessary race/course/sensor context in private compressed objects; opaque owner/race UUIDs, timestamps, duration/distance, raw version, compressed digest/size, object reference and short-lived upload-reservation metadata in PostgreSQL. The initial format excludes local display names and unrelated identity/device data.
Providers: Supabase, Cloudflare.
Retention/controls: accepted data follows user race/account deletion; prepared but unaccepted reservations expire after 24 hours and unreferenced private objects are targeted for cleanup within a further 24 hours. Every upload phase is authenticated and UUID-scoped; no client receives R2 credentials. The owner-approved service and security legal bases, provider terms and transfer assessment are recorded below. Accepted provider backup and log retention applies.

### Analysis
Purpose: calculate and present race-performance insights.
Data: race telemetry, course metadata and derived results.

[ADR-004](../architecture/decisions/adr-004-analysis-dispatch-lifecycle-and-cleanup.md) adds accepted architecture, with implementation deferred: PostgreSQL-authoritative analysis runs and finite retry/lease state; transient Cloudflare Queues/DLQ messages containing only race UUID and analysis version; a trusted route-less consumer resolving private object metadata server-side. The envelope is pseudonymous personal data, separate from product analytics, and contains no user UUID, telemetry, object key or credentials.

Providers: Supabase for durable metadata; Cloudflare for Worker execution, transient delivery and private raw/derived R2. Browser access is through authenticated owner-scoped Worker APIs only. A bounded summary excludes GPS streams/raw tracks/internal fields; exact result metrics/schema remain later decisions. Operational logs exclude payloads, user UUIDs, keys, digests, tokens and provider bodies.

Retention/controls: preserve immutable raw and historical analysis versions until authorized deletion; apply the owner-accepted standard provider log/backup retention and transfer safeguards recorded below. Abandoned-upload cleanup retains the approximately 48-hour target with the ADR's one-hour post-expiry grace and finite attempts. [ADR-006](../architecture/decisions/adr-006-cross-store-race-and-account-deletion.md) now records the retryable cross-store race/account deletion architecture. Keep the approved object-reference, provider-uncertainty and manual-recovery safeguards. The owner accepted residual incomplete end-to-end erasure verification.

### Product analytics (not yet collecting)
Purpose: improve product reliability and usability.
Data: minimized non-location events only: app version, feature use, operational outcome, safe error category, and bounded duration/performance measurement.
Providers: undecided; no provider/SDK is approved.
Conditions before collection: document lawful basis and any consent requirement, processor/transfer assessment, retention, event schema, security controls, and public privacy notice. Raw race/GPS telemetry, raw race payloads, Apple identifiers, email, tokens, secrets, advertising identifiers, marketing and profiling are outside this activity.

### Entitlement and beta access
Purpose: administer commercial access and provide security traceability for operator beta grants and revocations. Historical Free allowance processing remains relevant until the commercial cutover.
Data: opaque user UUID, commercial/product plan, access source, status, expiry and free-race counter. Beta-administration audit evidence is limited to opaque event/user UUIDs, action, timestamp, applicable grant expiry and an approved authority/operator identifier. Later App Store verification must minimize transaction data; beta administration uses UUID-scoped, mandatory-expiry authorization. Do not retain email, Apple/TestFlight identity, tokens, secrets or race data for this activity.
Providers: Supabase; Apple when StoreKit/App Store verification is implemented.

## Principles

- Collect only what is required for defined product purposes.
- Document lawful basis, retention and data transfers before production use.
- Maintain appropriate processor agreements/configuration with service providers.
- Reassess when adding analytics, marketing, sharing or social functionality.
- Update the public privacy notice and this record before collecting analytics or introducing billing verification.

### M2 native account client boundary

Optional foreground Apple authentication exchanges an ephemeral nonce-bound ID
token with Supabase. The iPhone persists only minimized session credentials in
app-private device-only Keychain, with no email/name request, analytics or GPS
transfer. Local logout clears that session independently of offline race storage;
server logout is best effort if online. Public configuration, provider/legal-basis
and processor/transfer/notice review and physical storage/logout evidence are
prerequisites for an approved live environment. No live processing was enabled or
verified in this implementation. [Concrete controls](../architecture/authentication.md).


### Static marketing website preview (2026-11-16)

Purpose: deliver a separate public-safe Swedish marketing preview for owner review.
Implementation: private `anflyg/TackWiseWebsite`, separate Git-connected Cloudflare
Pages project `tackwisewebsite`; [implementation/evidence PR](https://github.com/anflyg/TackWiseWebsite/pull/1).
No account, form, payment, application API, direct Supabase/R2 access, race/GPS
processing, analytics SDK, analytics cookies or advertising tracking was added.
Product screenshots use only built-in synthetic/manual fixtures, with source
commits/provenance recorded in the website repository.

Provider: Cloudflare Pages/edge delivery. Technical requests can include IP
address, request time, URL and network/client metadata. The website does not store
visitor data itself. Observed preview responses additionally contain Cloudflare
`NEL` and `Report-To` headers for network-error reporting; removal requested in
static `_headers` did not suppress the outer-edge headers on `pages.dev`.
Do not assume that no application analytics means no provider processing.

## Owner-approved commercial privacy decisions (2027-01-01)

The approved public policy is https://www.tackwise.se/privacy. TackWiseWebsite
PR #4 is merged and the owner has verified the public policy. The app's
commercial-access and subscription UI uses this URL through
`VITE_PRIVACY_POLICY_URL`.

The owner accepted the Supabase DPA and international transfer assessment, and
the standard Supabase and Cloudflare log and backup retention. The owner accepted
Cloudflare's standard DPA/SCC basis for transfers. Actual R2 bucket jurisdiction
is not verified, so no exclusive EU storage claim is made. Privacy notice review
items for controller/contact, service and security purposes/legal bases, provider
terms and transfer safeguards, retention, backups/logs and manual rights contact
are closed based on the owner approval and public policy.

The owner accepted the residual risk that end-to-end account erasure, including
live Supabase Auth deletion, is not fully verified, based on existing automated
tests, code review and historical live R2 S3 evidence. This is a risk acceptance,
not proof of full technical verification or legal compliance. Keep admission
gates, fencing, operator reconciliation and restore safeguards. Do not report
an individual deletion complete while its workflow remains unresolved.

Website publication and routing were verified by the owner. This record does not change separate deployment, DNS or application release gates.

### Commercial access additions

The account UUID, trial timestamps and minimal App Store transaction state administer access, verify purchases and prevent cross-account transaction reuse. Apple provides signed purchase and subscription status. Supabase stores the account-linked grant records. The Worker verifies notifications and transaction state. Account deletion covers grant rows through the Auth UUID foreign keys. The public privacy notice and processor records are approved. The owner has accepted the documented residual account-erasure verification risk. Preserve deletion gates and recovery safeguards.

Owner race export returns the accepted compressed archive through the authenticated Worker. The export path rechecks owner admission, and the response excludes private object identifiers. A race or account deletion request creates a durable lifecycle record and closes admission. End-to-end erasure and retention of restricted fencing evidence require isolated provider verification before rollout.

### Account closure and access requests

The confirmed Settings action sends the existing bearer over native HTTPS to the configured isolated owner-data endpoint. The app supplies no target account in the request and introduces no durable client deletion record. The authenticated request closes cloud admission and may leave an unresolved deletion job. Session and job identifiers are sensitive operational data. Keep evidence and access restricted per the [retention policy](retention-policy.md).

Existing local race export provides JSON, CSV and GPX. The existing authenticated cloud export returns an eligible owner's per-race compressed raw archive before admission closes. Neither is an account-level access response or portability bundle. A reviewed rights process still needs to enumerate account/profile and entitlement data, race metadata and analysis, and any relevant retained operational or provider records. Define identity verification, how to handle a request after closure, secure delivery and the scope of any exclusions. Local or previously shared exports and Apple's separate subscription records follow their own lifecycles.

## Manual rights requests

Send access, correction and portability requests to gettackwise@gmail.com. Record the request and deadline in a restricted location, verify identity through a controlled account-authenticated channel without requesting passwords or identity documents by default, and clarify scope when necessary. Inventory relevant account, race and analysis data, including applicable provider-held data. Provide an appropriately secure copy in a usable portable format where applicable, or make the justified correction. Respond within the applicable GDPR deadline, record the outcome and any lawful exceptions, and minimize and delete request records according to an approved schedule. Escalate unresolved identity, provider or deletion issues to the controller. Existing per-race exports do not constitute a complete account access response.
