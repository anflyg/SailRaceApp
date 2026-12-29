import Foundation

enum CommercialGrantClock {
    static let maximumLifetime: TimeInterval = 30 * 24 * 60 * 60

    static func elapsed(wallStart: TimeInterval, monotonicStart: TimeInterval, lastWall: TimeInterval,
                        wall: TimeInterval, monotonic: TimeInterval) -> TimeInterval? {
        let wallAge = max(0, max(wall, lastWall) - wallStart)
        let monotonicAge = monotonic - monotonicStart
        // Uptime resets at reboot. Use it when it tracks the same boot;
        // the Keychain high-water wall time preserves elapsed time otherwise.
        guard monotonicAge >= 0, abs(wallAge - monotonicAge) < 300 else { return wallAge }
        return max(wallAge, monotonicAge)
    }

    static func lifetime(verifiedAt: Date, entitlementExpiry: Date) -> TimeInterval? {
        let remaining = entitlementExpiry.timeIntervalSince(verifiedAt)
        return remaining > 0 ? min(maximumLifetime, remaining) : nil
    }
}
