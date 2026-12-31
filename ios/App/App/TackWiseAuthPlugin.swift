import AuthenticationServices
import Capacitor
import CryptoKit
import Darwin
import Security

/// Fixed-purpose Apple/Keychain bridge. Never logs arguments, tokens or errors.
@objc(TackWiseAuthPlugin)
public class TackWiseAuthPlugin: CAPPlugin, CAPBridgedPlugin, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    public let identifier = "TackWiseAuthPlugin"
    public let jsName = "TackWiseAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "credentialState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearCommercialGrant", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readCommercialGrant", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "refreshCommercialGrant", returnType: CAPPluginReturnPromise)
    ]
    private var commercialRequest = UUID()
    private var pending: CAPPluginCall?
    private var nonce: String?
    private var requestState: String?
    private var controller: ASAuthorizationController?
    private var anchor: ASPresentationAnchor?
    private var revocationObserver: NSObjectProtocol?
    private var service: String { (Bundle.main.bundleIdentifier ?? "TackWise") + ".auth.v1" }
    private let installMarker = "TackWiseAuth.install.v1"
    private let logoutMarker = "TackWiseAuth.logoutPending.v1"

    public override func load() {
        revocationObserver = NotificationCenter.default.addObserver(forName: ASAuthorizationAppleIDProvider.credentialRevokedNotification, object: nil, queue: .main) { [weak self] _ in
            guard let self = self else { return }
            // Fail closed in JS even if protected Keychain is temporarily unavailable.
            UserDefaults.standard.set(true, forKey: self.logoutMarker)
            self.eraseCommercialGrant()
            try? self.saveEnvelope(self.signedOut())
            self.notifyListeners("revoked", data: [:])
        }
    }
    deinit { if let observer = revocationObserver { NotificationCenter.default.removeObserver(observer) } }

    private func random() throws -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else { throw Failure.storage }
        return bytes.map { String(format: "%02x", $0) }.joined()
    }
    private enum Failure: Error { case storage }

    @objc func signIn(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.pending == nil else { call.reject("busy", "busy"); return }
            guard let window = self.bridge?.viewController?.view.window else { call.reject("unavailable", "unavailable"); return }
            do {
                let raw = try self.random()
                let state = try self.random()
                let request = ASAuthorizationAppleIDProvider().createRequest()
                request.requestedScopes = [] // No name or email collection.
                request.nonce = SHA256.hash(data: Data(raw.utf8)).map { String(format: "%02x", $0) }.joined()
                request.state = state
                self.nonce = raw
                self.requestState = state
                self.pending = call
                self.anchor = window
                let controller = ASAuthorizationController(authorizationRequests: [request])
                self.controller = controller
                controller.delegate = self
                controller.presentationContextProvider = self
                controller.performRequests()
            } catch { call.reject("unavailable", "unavailable") }
        }
    }
    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return anchor ?? ASPresentationAnchor()
    }
    private func finish() { pending = nil; nonce = nil; requestState = nil; controller = nil; anchor = nil }
    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let call = pending else { return }
        defer { finish() }
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              credential.state == requestState, let raw = nonce,
              let data = credential.identityToken, data.count <= 16384,
              let token = String(data: data, encoding: .utf8), !credential.user.isEmpty else {
            call.reject("invalid_credentials", "invalid_credentials"); return
        }
        call.resolve(["identityToken": token, "rawNonce": raw, "appleUser": credential.user])
    }
    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        let cancelled = (error as? ASAuthorizationError)?.code == .canceled
        pending?.reject(cancelled ? "cancelled" : "unavailable", cancelled ? "cancelled" : "unavailable")
        finish()
    }
    @objc func credentialState(_ call: CAPPluginCall) {
        guard let user = call.getString("appleUser"), !user.isEmpty, user.count <= 512 else { call.reject("invalid_credentials", "invalid_credentials"); return }
        ASAuthorizationAppleIDProvider().getCredentialState(forUserID: user) { state, error in
            guard error == nil else { call.reject("unavailable", "unavailable"); return }
            call.resolve(["state": state == .authorized ? "authorized" : state == .revoked || state == .notFound || state == .transferred ? "revoked" : "unknown"])
        }
    }

    private var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
         kSecAttrAccount as String: "session", kSecAttrSynchronizable as String: false]
    }
    private func signedOut() -> [String: Any] { ["revision": UUID().uuidString, "value": NSNull()] }
    private func saveEnvelope(_ envelope: [String: Any], at itemQuery: [String: Any]? = nil) throws {
        let query = itemQuery ?? self.query
        let data = try JSONSerialization.data(withJSONObject: envelope)
        let attrs: [String: Any] = [kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        let status = SecItemUpdate(query as CFDictionary, attrs as CFDictionary)
        if status == errSecItemNotFound {
            var item = query
            attrs.forEach { item[$0.key] = $0.value }
            guard SecItemAdd(item as CFDictionary, nil) == errSecSuccess else { throw Failure.storage }
        } else if status != errSecSuccess { throw Failure.storage }
    }
    private func envelope() throws -> [String: Any] {
        if !UserDefaults.standard.bool(forKey: installMarker) {
            // Keychain can survive uninstall. Never restore an orphaned old installation.
            let status = SecItemDelete(query as CFDictionary)
            guard status == errSecSuccess || status == errSecItemNotFound else { throw Failure.storage }
            eraseCommercialGrant()
            try saveEnvelope(signedOut())
            UserDefaults.standard.set(true, forKey: installMarker) // Non-secret installation marker only.
        }
        var request = query
        request[kSecReturnData as String] = true
        request[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        let status = SecItemCopyMatching(request as CFDictionary, &result)
        if status == errSecItemNotFound { let empty = signedOut(); try saveEnvelope(empty); return empty }
        guard status == errSecSuccess, let data = result as? Data,
              let value = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              value["revision"] is String else { throw Failure.storage }
        if UserDefaults.standard.bool(forKey: logoutMarker), value["value"] is String {
            let empty = signedOut()
            try saveEnvelope(empty)
            return empty
        }
        return value
    }
    @objc func readSession(_ call: CAPPluginCall) {
        DispatchQueue.main.async { do { call.resolve(try self.envelope()) } catch { call.reject("storage_unavailable", "storage_unavailable") } }
    }
    @objc func writeSession(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            do {
                let old = try self.envelope()
                guard let revision = call.getString("revision"), revision == old["revision"] as? String,
                      let value = call.getString("value"), value.utf8.count <= 16384 else { call.reject("stale_session", "stale_session"); return }
                try self.saveEnvelope(["revision": revision, "value": value])
                UserDefaults.standard.set(false, forKey: self.logoutMarker)
                call.resolve()
            } catch { call.reject("storage_unavailable", "storage_unavailable") }
        }
    }
    @objc func clearSession(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.eraseCommercialGrant()
            // Non-secret fail-closed latch: a locked Keychain must not restore old tokens.
            UserDefaults.standard.set(true, forKey: self.logoutMarker)
            do {
                _ = try self.envelope()
                let empty = self.signedOut()
                try self.saveEnvelope(empty) // Atomic logout tombstone invalidates old writes.
                call.resolve(empty)
            } catch { call.reject("storage_unavailable", "storage_unavailable") }
        }
    }
    private var commercialOrigin: String? {
        let candidate = Bundle.main.object(forInfoDictionaryKey: "TackWiseCommercialAPIOrigin") as? String
        let sandbox = Bundle.main.object(forInfoDictionaryKey: "TackWiseCommercialSandbox") as? String == "YES"
        let sandboxOrigin = "https://sandbox-api.tackwise.se"
        if sandbox { return candidate == sandboxOrigin ? sandboxOrigin : nil }
        guard candidate != sandboxOrigin else { return nil }
        return candidate.flatMap { $0.isEmpty || $0.hasPrefix("$(") ? nil : $0 } ?? "https://api.tackwise.se"
    }

    private var commercialQuery: [String: Any] {
        query.merging([kSecAttrAccount as String: "commercial-access-v2"]) { _, replacement in replacement }
    }

    private func eraseCommercialGrant() {
        commercialRequest = UUID()
        SecItemDelete(commercialQuery as CFDictionary)
    }

    @objc func clearCommercialGrant(_ call: CAPPluginCall) {
        Task { @MainActor in
            eraseCommercialGrant()
            call.resolve()
        }
    }

    private func commercialSession() throws -> (owner: UUID, token: String, revision: String)? {
        let saved = try envelope()
        guard let revision = saved["revision"] as? String, let value = saved["value"] as? String,
              let data = value.data(using: .utf8),
              let session = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let owner = (session["ownerId"] as? String).flatMap(UUID.init(uuidString:)),
              let token = session["accessToken"] as? String, !token.isEmpty else { return nil }
        return (owner, token, revision)
    }

    private func continuousSeconds() -> Double {
        var scale = mach_timebase_info_data_t()
        mach_timebase_info(&scale)
        return Double(mach_continuous_time()) * Double(scale.numer) / Double(scale.denom) / 1e9
    }

    private func isoDate(_ value: Any?) -> Date? {
        guard let text = value as? String else { return nil }
        let format = ISO8601DateFormatter()
        format.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return format.date(from: text) ?? ISO8601DateFormatter().date(from: text)
    }

    @MainActor private func commercialGrant() throws -> [String: Any] {
        guard let session = try commercialSession() else { return [:] }
        var request = commercialQuery
        request[kSecReturnData as String] = true
        request[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        let status = SecItemCopyMatching(request as CFDictionary, &item)
        if status == errSecItemNotFound { return [:] }
        guard status == errSecSuccess else { throw Failure.storage }
        guard let data = item as? Data,
              let grant = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              grant["owner"] as? String == session.owner.uuidString,
              let origin = commercialOrigin, grant["origin"] as? String == origin,
              let startWall = grant["wall"] as? Double,
              let startClock = grant["clock"] as? Double,
              let lastWall = grant["lastWall"] as? Double,
              let lifetime = grant["lifetime"] as? Double else { eraseCommercialGrant(); return [:] }
        let wall = Date().timeIntervalSince1970
        guard let age = CommercialGrantClock.elapsed(wallStart: startWall, monotonicStart: startClock,
                                                     lastWall: lastWall, wall: wall, monotonic: continuousSeconds()) else {
            eraseCommercialGrant()
            return ["invalidClock": true]
        }
        let remainingMs = (lifetime - age) * 1000
        guard remainingMs > 0 else { return [:] }
        var updated = grant
        updated["lastWall"] = max(lastWall, wall)
        try saveEnvelope(updated, at: commercialQuery)
        return [
            "owner": session.owner.uuidString.lowercased(),
            "source": grant["source"] ?? "free",
            "eligible": grant["eligible"] ?? false,
            "remainingMs": remainingMs,
            "planRemainingMs": max(0, ((grant["planLifetime"] as? Double ?? lifetime) - age) * 1000),
            "planExpiry": grant["planExpiry"] ?? NSNull()
        ]
    }

    @objc func readCommercialGrant(_ call: CAPPluginCall) {
        Task { @MainActor in
            do { call.resolve(try commercialGrant()) } catch { call.reject("storage_unavailable") }
        }
    }

    @objc func refreshCommercialGrant(_ call: CAPPluginCall) {
        Task { @MainActor in
            do {
                guard let session = try commercialSession() else { call.resolve([:]); return }
                guard let origin = commercialOrigin, let parsed = URLComponents(string: origin), parsed.scheme == "https", parsed.host != nil,
                      parsed.user == nil, parsed.password == nil, parsed.path.isEmpty, parsed.query == nil, parsed.fragment == nil,
                      let url = URL(string: origin + (call.getBool("activate") == true ? "/v1/trial" : "/v1/me")) else {
                    call.reject("configuration_missing"); return
                }
                let requestID = UUID()
                commercialRequest = requestID
                let startClock = continuousSeconds()
                let startWall = Date().timeIntervalSince1970
                var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
                request.httpMethod = call.getBool("activate") == true ? "POST" : "GET"
                request.setValue("Bearer " + session.token, forHTTPHeaderField: "Authorization")
                let connection = URLSession(configuration: .ephemeral, delegate: CommercialNoRedirect(), delegateQueue: nil)
                defer { connection.finishTasksAndInvalidate() }
                let (data, reply) = try await connection.data(for: request)
                guard commercialRequest == requestID, let current = try commercialSession(),
                      current.revision == session.revision, current.owner == session.owner else {
                    call.reject("stale_session"); return
                }
                guard let response = reply as? HTTPURLResponse, response.url == url else { call.reject("unavailable"); return }
                if response.statusCode == 401 || (request.httpMethod == "GET" && response.statusCode == 403) {
                    eraseCommercialGrant()
                    call.resolve(["revoked": true])
                    return
                }
                guard response.statusCode == 200, data.count <= 16384,
                      let body = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                      (body["userId"] as? String).flatMap(UUID.init(uuidString:)) == session.owner,
                      let access = body["entitlement"] as? [String: Any] else { call.reject("unavailable"); return }
                // A verified legacy response means commercial enrollment has ended.
                if request.httpMethod == "GET", body["verifiedAt"] == nil, access["trialEligible"] == nil,
                   let plan = access["plan"] as? String, ["free", "pro"].contains(plan),
                   let source = access["accessSource"] as? String, ["free", "app_store", "beta"].contains(source),
                   access["status"] is String, access["freeRacesUsed"] is Int {
                    eraseCommercialGrant()
                    call.resolve(["revoked": true])
                    return
                }
                guard let verified = isoDate(body["verifiedAt"]),
                      access["status"] as? String == "active", let source = access["accessSource"] as? String,
                      let eligible = access["trialEligible"] as? Bool else { call.reject("unavailable"); return }
                let end = isoDate(access["validUntil"])
                let lifetime: Double
                switch (access["plan"] as? String, source) {
                case ("free", "free") where access["validUntil"] is NSNull:
                    lifetime = CommercialGrantClock.maximumLifetime
                case ("pro", "trial"), ("pro", "beta"), ("pro", "app_store"):
                    guard let end, let verifiedLifetime = CommercialGrantClock.lifetime(verifiedAt: verified, entitlementExpiry: end) else {
                        eraseCommercialGrant()
                        call.resolve(["revoked": true])
                        return
                    }
                    lifetime = verifiedLifetime
                default: call.reject("unavailable"); return
                }
                try saveEnvelope([
                    "owner": session.owner.uuidString, "revision": session.revision, "origin": origin,
                    "wall": startWall, "lastWall": startWall, "clock": startClock, "lifetime": lifetime,
                    "planLifetime": end?.timeIntervalSince(verified) ?? lifetime,
                    "source": source, "eligible": eligible, "planExpiry": end.map { $0.timeIntervalSince1970 * 1000 as Any } ?? NSNull()
                ], at: commercialQuery)
                call.resolve(try commercialGrant())
            } catch { call.reject("unavailable") }
        }
    }

}

private final class CommercialNoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}
