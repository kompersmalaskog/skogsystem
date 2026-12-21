// Länken till iPhone-appen (WatchConnectivity). Telefonen skickar klockans token (så att den bara behöver kopplas en gång, i telefonen)
// och säger till när föraren gått från maskinen eller kommit tillbaka.
import Foundation
import WatchConnectivity

final class TelefonLank: NSObject, WCSessionDelegate {
    static let delad = TelefonLank()
    weak var modell: Modell?

    func starta() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    /// Klockan säger till telefonen att den tagits av handleden (eller satts på igen). Telefonen visar beskedet i fickan.
    func klockanAv(_ av: Bool) {
        guard WCSession.isSupported(), WCSession.default.activationState == .activated else { return }
        let data: [String: Any] = ["klocka": av ? "av" : "pa", "tid": Date.now.timeIntervalSince1970]
        if WCSession.default.isReachable {
            WCSession.default.sendMessage(data, replyHandler: nil) { _ in WCSession.default.transferUserInfo(data) }
        } else {
            WCSession.default.transferUserInfo(data)
        }
    }

    private func ta(_ data: [String: Any]) {
        let token = data["token"] as? String
        let vakt = data["vakt"] as? String
        let orsak = (data["orsak"] as? String).flatMap(KontrollOrsak.init(rawValue:))
        Task { @MainActor in
            guard let modell = self.modell else { return }
            if let token { modell.tokenFranTelefon(token) }
            if vakt == "starta", let orsak { modell.vakt.starta(orsak) }
            if vakt == "stoppa" { modell.vakt.stoppa() }
            await modell.uppdatera()
        }
    }

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        if activationState == .activated { ta(session.receivedApplicationContext) }
    }

    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        ta(applicationContext)
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        ta(message)
    }

    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        ta(userInfo)
    }
}
