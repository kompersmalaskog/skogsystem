// Länken till klockan (WatchConnectivity + HealthKit). Skickar klockans token och startar/stoppar vakten.
// Vakten startas med HKHealthStore.startWatchApp: det öppnar klockappen i ett träningspass även när den är stängd.
import Foundation
import WatchConnectivity
import HealthKit
import UserNotifications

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

    /// Klockan har tagits av handleden under vakten (eller satts på igen). Ett besked i fickan, så att den som lagt klockan
    /// i bilen eller på en stubbe får veta. Gamla besked (kom fram sent, telefonen var utom räckhåll) visas inte.
    private func ta(_ data: [String: Any]) {
        guard let klocka = data["klocka"] as? String else { return }
        let c = UNUserNotificationCenter.current()
        let id = "klocka-av"
        c.removeDeliveredNotifications(withIdentifiers: [id])
        c.removePendingNotificationRequests(withIdentifiers: [id])
        guard klocka == "av" else { return }
        if let t = data["tid"] as? Double, Date.now.timeIntervalSince1970 - t > 10 * 60 { return }
        let inn = UNMutableNotificationContent()
        inn.title = "Klockan är av handleden"
        inn.body = "Larmet är på, men vakten ser dig inte förrän klockan sitter på igen."
        inn.sound = .default
        inn.interruptionLevel = .timeSensitive
        c.add(UNNotificationRequest(identifier: id, content: inn, trigger: nil))
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) { ta(message) }
    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) { ta(userInfo) }

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        if activationState == .activated, let t = Nyckelring.las() { skickaToken(t) }
    }
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { WCSession.default.activate() }
}
