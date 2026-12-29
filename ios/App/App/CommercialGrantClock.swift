import Foundation

enum CommercialGrantClock {
    static let maximumLifetime: TimeInterval = 30 * 24 * 60 * 60

    static func elapsed(wallStart: TimeInterval, monotonicStart: TimeInterval, lastWall: TimeInterval,
                        wall: TimeInterval, monotonic: TimeInterval) -> TimeInterval? {
        let wallAge = wall - wallStart
        let monotonicAge = monotonic - monotonicStart
        // Never use a wall clock adjustment to recover elapsed offline validity.
        guard wall >= lastWall, monotonicAge >= 0, abs(wallAge - monotonicAge) < 60 else { return nil }
        return max(wallAge, monotonicAge)
    }

    static func lifetime(verifiedAt: Date, entitlementExpiry: Date) -> TimeInterval? {
        let remaining = entitlementExpiry.timeIntervalSince(verifiedAt)
        return remaining > 0 ? min(maximumLifetime, remaining) : nil
    }
}
