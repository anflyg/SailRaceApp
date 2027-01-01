# TackWise Product Suite

**TackWise - Race smarter.**

## Purpose

TackWise is a sailing race support and analysis platform that helps sailors prepare for a race, execute the start and race, record sailing data and improve through post-race analysis.

The suite consists of:
- **TackWise Race** - iPhone app used before and during racing.
- **TackWise Watch** - sailing-focused watch/companion device.
- **TackWise Analysis** - web-based post-race analysis.
- **TackWise Cloud** - shared identity, sync and storage infrastructure.

The implementation repositories are separated by responsibility:
- `anflyg/SailRaceApp` owns TackWise Race and remains the suite-level source of truth for product, security and privacy architecture.
- `anflyg/TackWiseAnalysis` owns the Analysis web frontend.
- `anflyg/tackwise-api` owns the shared cloud/backend/API implementation for Race and Analysis.
- `anflyg/tackwise-contracts` owns shared versioned schemas and contracts.

## Core product principles

### Offline-first racing

Race-critical functions must work without Internet access. Cloud services are for sync, backup, history, analysis and licensing, not for executing a race.

### Clear separation of responsibilities

Race and Watch are optimized for fast, high-contrast use while sailing. Analysis is optimized for detailed post-race investigation on a larger screen.

### Shared identity

End users authenticate with **Sign in with Apple**. Traditional password accounts are not planned. The same TackWise identity is used across Race and Analysis, with an opaque Supabase user UUID as internal identity.

### Security and privacy by design

TackWise follows security-by-design and privacy-by-design/default. GPS and race location data are treated as personal data. CRA and GDPR evidence is built incrementally as the product evolves.

## Commercial access

Free includes offline countdown, speed over ground and deliberate local race recording. Advanced instruments display PRO and suppress their values in speech and accessibility. Free users retain access to their owned race list, data export and deletion. New cloud uploads and advanced private analysis require active Pro access.

Trial grants full Pro access for 30 days after explicit activation, once per account. The server controls expiry. The trial requires no payment method in TackWise and does not renew or convert into a subscription.

Pro is an annual auto-renewable App Store subscription. The owner-approved Swedish introductory launch price is SEK 299 per year, with SEK 399 per year as the regular price (owner confirmation 2027-01-01). The purchase screen uses the current localized StoreKit price. Any future price change or subscriber price preservation is configured separately in App Store Connect.

Authorized beta and TestFlight participants receive full Pro access through the existing server-managed, expiring beta authorization. Beta access does not consume trial eligibility. Trial and Beta retain their original expiry dates if Pro is purchased. Effective access follows Pro, Beta, Trial, then Free. The iPhone refreshes verified offline access for up to 30 days at a time, bounded by the grant expiry, with continuity for an already authorized race.

## Product relationship

```text
                    TACKWISE
                 Race smarter.
                      |
        +-------------+-------------+
        |             |             |
        v             v             v
  TackWise Race  TackWise Watch  TackWise Analysis
     iPhone       watch/device         Web
        |             |             |
        +-------------+-------------+
                      |
                 TackWise Cloud
```

Detailed requirements are maintained in the individual product documents. This file defines the high-level product boundaries.
