import Foundation

@main
struct CommercialGrantClockTests {
    static func main() {
        let day: TimeInterval = 86_400
        let wall: TimeInterval = 1_800_000_000
        let monotonic: TimeInterval = 900
        let verified = Date(timeIntervalSince1970: wall)
        precondition(CommercialGrantClock.lifetime(verifiedAt: verified, entitlementExpiry: verified + 365 * day) == 30 * day)
        precondition(CommercialGrantClock.lifetime(verifiedAt: verified, entitlementExpiry: verified + 3 * day) == 3 * day)
        precondition(CommercialGrantClock.lifetime(verifiedAt: verified, entitlementExpiry: verified) == nil)
        precondition(CommercialGrantClock.lifetime(verifiedAt: verified + 15 * day, entitlementExpiry: verified + 20 * day) == 5 * day)

        func elapsed(_ wallNow: TimeInterval, _ ticks: TimeInterval, last: TimeInterval = wall) -> TimeInterval? {
            CommercialGrantClock.elapsed(wallStart: wall, monotonicStart: monotonic, lastWall: last, wall: wallNow, monotonic: ticks)
        }
        precondition(elapsed(wall + 30 * day, monotonic + 30 * day) == CommercialGrantClock.maximumLifetime)
        precondition(elapsed(wall + 10, monotonic + 12) == 12)
        precondition(elapsed(wall + 10, monotonic + 12, last: wall + 11) == 12)
        precondition(elapsed(wall + 10, monotonic - 5) == 10)
        precondition(elapsed(wall + 10, monotonic + day) == 10)
        print("Commercial clock: 30-day cap, server expiry, refresh, wall-clock adjustment and reboot fallback PASS")
    }
}
