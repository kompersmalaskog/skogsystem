// Länken till klockan (WatchConnectivity + HealthKit). Skickar klockans token och startar/stoppar vakten.
// Vakten startas med HKHealthStore.startWatchApp: det öppnar klockappen i ett träningspass även när den är stängd.
import Foundation
import WatchConnectivity
import HealthKit

final class KlockLank: NSObject, WCSessionDelegate {
    static let delad = KlockLank()
    private let halsa = HKHealthStore()

    func starta() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    func begarLov() {
        guard HKHealthStore.isHealthDataAvailable() else { return }
        halsa.requestAuthorization(toShare: [HKObjectType.workoutType()], read: []) { _, _ in }
    }

    /// Klockan får samma koppling som telefonen.
    func skickaToken(_ token: String) {
        guard WCSession.isSupported(), WCSession.default.activationState == .activated else { return }
        try? WCSession.default.updateApplicationContext(["token": token])
    }

    func startaVakt(_ orsak: KontrollOrsak) {
        let konfig = HKWorkoutConfiguration()
        konfig.activityType = .other
        konfig.locationType = .outdoor
        halsa.startWatchApp(with: konfig) { _, _ in }
        skicka(["vakt": "starta", "orsak": orsak.rawValue])
    }

    func stoppaVakt() {
        skicka(["vakt": "stoppa"])
    }

    private func skicka(_ data: [String: Any]) {
        guard WCSession.isSupported(), WCSession.default.activationState == .activated else { return }
        if WCSession.default.isReachable {
            WCSession.default.sendMessage(data, replyHandler: nil) { _ in WCSession.default.transferUserInfo(data) }
        } else {
            WCSession.default.transferUserInfo(data)
        }
    }

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        if activationState == .activated, let t = Nyckelring.las() { skickaToken(t) }
    }
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { WCSession.default.activate() }
}
