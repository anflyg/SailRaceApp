# ADR-013 Commercial access

## Status

Product policy approved. Implementation and release verification are pending.

## Decision

This decision supersedes the first-three-races allowance and unresolved billing product choices in ADR-001 and the commercial admission policy in ADR-003. The upload protocol, ADR-002 beta administration, private storage, ownership, retention and deletion fences remain applicable.

The server resolves effective access from independently expiring beta, App Store and one-time trial grants. Effective access priority is paid Pro, Beta, Trial, then Free. Purchasing Pro leaves the original Beta and Trial dates intact. Natural expiry or revocation returns the account to the next still-valid grant. Trial activation requires authenticated consent and an atomic server-time write. An existing trial start is immutable and retries return the original result. Beta access cannot consume the trial.

New race admission requires effective Pro access at the existing authoritative SQL admission boundary. Previously accepted idempotent retries remain valid, and accepted analysis jobs may finish. Commercial access controls private advanced analysis independently of owner-only listing, export and deletion. Existing upload counters and response fields remain available for older clients. New acceptance does not increment the counters.

The iPhone enforces instrument access at presentation and speech boundaries. The existing calculations, countdown and recording continue offline. Each successful verification refreshes the account-scoped offline window to the earlier of the verified grant expiry and 30 days. The native auth bridge fetches the verified result over HTTPS from a build-configured Worker origin and stores it in the device-only Keychain, bound to the current account and installation. Commercial instruments remain available to an already authorized race until it finishes. Account switches, sign-out and confirmed revocation invalidate access. The device-only Keychain retains a wall-clock high-water mark across relaunch and reboot. Continuous elapsed time is used when available; the wall clock provides a fallback after reboot. Clock manipulation can affect offline validity and server authorization remains authoritative. Offline data never authorizes Worker actions.

The annual App Store product uses a product ID supplied by the owner and the localized StoreKit price. The Swedish launch price is SEK 349 per year and the planned regular price is SEK 399. StoreKit account binding uses the existing opaque account UUID. The server verifies the application, product, environment, account binding, current transaction state and expiry using Apple's supported verification interfaces. Cancellation leaves access valid through the verified paid period. Billing retry alone grants no access. Signed grace-period evidence can authorize access until its verified end. Notifications reconcile from current Apple status, and bounded periodic reconciliation covers missed notifications. Sandbox verification uses dedicated synthetic accounts and a separately gated Worker route on existing infrastructure; production entitlements must reject sandbox transactions.

## Security and privacy evidence

Keep billing credentials server-side. Retain only the account binding, transaction identifiers and state needed to prevent reassignment or stale updates and to reconcile an active subscription. Account erasure covers this data, subject to a documented retention obligation. Never log transaction payloads. Update the GDPR inventory and processing record and confirm the public privacy notice before production billing.

CRA verification covers direct API admission, cross-account isolation, stale and duplicate billing events, offline account switching, and deletion races. Record local verification for affected ADR-007 controls alongside the implementation. Keep production deletion and billing gates subject to their existing release approvals.

For simulator or sandbox testing on existing infrastructure, set `VITE_COMMERCIAL_API_ORIGIN` and the Xcode build setting `TACKWISE_COMMERCIAL_API_ORIGIN` to the same isolated HTTPS Worker origin and use a build bound to that environment's Auth project. Leave commercial access disabled in builds that lack a verified environment.
