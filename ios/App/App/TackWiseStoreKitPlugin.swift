import Capacitor
import StoreKit
import UIKit

@objc(TackWiseStoreKitPlugin)
public final class TackWiseStoreKitPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TackWiseStoreKitPlugin"
    public let jsName = "TackWiseStoreKit"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "product", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "transactions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "manage", returnType: CAPPluginReturnPromise)
    ]
    private var updates: Task<Void, Never>?
    private var productID: String? {
        guard let value = Bundle.main.object(forInfoDictionaryKey: "TackWiseAnnualProductID") as? String,
              !value.isEmpty, !value.hasPrefix("$(") else { return nil }
        return value
    }

    private var sandboxBuild: Bool {
        Bundle.main.object(forInfoDictionaryKey: "TackWiseCommercialSandbox") as? String == "YES"
    }

    private func accepts(_ transaction: Transaction) -> Bool {
        guard transaction.productID == productID else { return false }
        if !sandboxBuild { return true }
        guard #available(iOS 16.0, *) else { return false }
        return transaction.environment == .sandbox
    }

    public override func load() {
        updates = Task { [weak self] in
            for await result in Transaction.updates {
                guard let self, case .verified(let transaction) = result,
                      self.accepts(transaction) else { continue }
                self.notifyListeners("transactionChanged", data: ["transactionId": String(transaction.id)])
            }
        }
    }

    deinit { updates?.cancel() }

    private func annualProduct() async throws -> Product? {
        if sandboxBuild { guard #available(iOS 16.0, *) else { return nil } }
        guard let productID else { return nil }
        return try await Product.products(for: [productID]).first {
            $0.type == .autoRenewable && $0.subscription?.subscriptionPeriod.unit == .year
                && $0.subscription?.subscriptionPeriod.value == 1
        }
    }

    @objc func product(_ call: CAPPluginCall) {
        Task {
            do {
                guard let product = try await annualProduct() else { call.resolve(["available": false]); return }
                call.resolve(["available": true, "price": product.displayPrice])
            } catch { call.reject("unavailable") }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let owner = call.getString("ownerId").flatMap(UUID.init(uuidString:)) else {
            call.reject("invalid_account"); return
        }
        Task { @MainActor in
            do {
                guard let product = try await annualProduct() else { call.reject("unavailable"); return }
                switch try await product.purchase(options: [.appAccountToken(owner)]) {
                case .success(.verified(let transaction)) where accepts(transaction):
                    call.resolve(["state": "verified", "transactionId": String(transaction.id)])
                case .success:
                    call.reject("unverified")
                case .pending:
                    call.resolve(["state": "pending"])
                case .userCancelled:
                    call.resolve(["state": "cancelled"])
                @unknown default:
                    call.reject("unavailable")
                }
            } catch { call.reject("unavailable") }
        }
    }

    @objc func transactions(_ call: CAPPluginCall) {
        Task {
            var ids = Set<String>()
            for await result in Transaction.currentEntitlements {
                if case .verified(let transaction) = result, accepts(transaction) {
                    ids.insert(String(transaction.id))
                }
            }
            for await result in Transaction.unfinished {
                if case .verified(let transaction) = result, accepts(transaction) {
                    ids.insert(String(transaction.id))
                }
            }
            call.resolve(["transactionIds": Array(ids)])
        }
    }

    @objc func restore(_ call: CAPPluginCall) {
        Task { @MainActor in
            do {
                try await AppStore.sync()
                var transactionIDs: [String] = []
                for await result in Transaction.currentEntitlements {
                    if case .verified(let transaction) = result, accepts(transaction) {
                        transactionIDs.append(String(transaction.id))
                    }
                }
                call.resolve(["transactionIds": transactionIDs])
            } catch { call.reject("unavailable") }
        }
    }

    @objc func finish(_ call: CAPPluginCall) {
        guard let id = call.getString("transactionId").flatMap(UInt64.init) else { call.reject("invalid_transaction"); return }
        Task {
            for await result in Transaction.unfinished {
                if case .verified(let transaction) = result, accepts(transaction), transaction.id == id {
                    await transaction.finish()
                    break
                }
            }
            call.resolve()
        }
    }

    @objc func manage(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let scene = bridge?.viewController?.view.window?.windowScene else { call.reject("unavailable"); return }
            do { try await AppStore.showManageSubscriptions(in: scene); call.resolve() }
            catch { call.reject("unavailable") }
        }
    }
}
