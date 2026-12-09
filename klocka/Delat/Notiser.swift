// Påminnelserna ligger PÅ KLOCKAN (lokala notiser), så de kommer också utan täckning:
//   15 min före Hem senast: "Snart Hem senast"     — Jag är hemma · +1 timme
//   vid Hem senast:          "Svara nu, annars larm" — Jag är hemma · +1 timme
// Påminnelserna lägger iPhone-appen (de syns på klockan när telefonen är låst). Klockan lägger dem bara när den saknar telefon.
// Larmet till arbetsledningen skickas ALDRIG härifrån (servern, eller klockans vakt).
import UserNotifications

enum Notiser {
    static let kategori = "hemkomst"
    static let hemma = "hemma"
    static let forlang = "forlang"

    static func registrera() {
        let c = UNUserNotificationCenter.current()
        c.requestAuthorization(options: [.alert, .sound]) { _, _ in }
        let kat = UNNotificationCategory(identifier: kategori, actions: [
            UNNotificationAction(identifier: hemma, title: "Jag är hemma", options: []),
            UNNotificationAction(identifier: forlang, title: "+1 timme", options: []),
        ], intentIdentifiers: [], options: [])
        c.setNotificationCategories([kat])
    }

    /// Lägger om påminnelserna efter passet som det står på servern. Inget pass = inga påminnelser.
    static func planera(_ pass: PassSvar?) {
        let c = UNUserNotificationCenter.current()
        c.removeAllPendingNotificationRequests()
        guard let pass, pass.lage != .hemma else { return }
        let hem = Klocka.text(pass.hem_senast)
        let larm = Klocka.text(pass.larm_tid)
        lagg(c, id: "fore", vid: pass.hem_senast.addingTimeInterval(-15 * 60),
             titel: "Snart Hem senast", text: "Hem senast \(hem). Är du på väg? Tryck +1 timme om du behöver mer tid.")
        lagg(c, id: "nu", vid: pass.hem_senast,
             titel: "Svara nu", text: "Du skulle vara hemma \(hem). Larmet går \(larm) om du inte svarar.")
    }

    private static func lagg(_ c: UNUserNotificationCenter, id: String, vid: Date, titel: String, text: String) {
        let sek = vid.timeIntervalSinceNow
        guard sek > 1 else { return }
        let inn = UNMutableNotificationContent()
        inn.title = titel
        inn.body = text
        inn.sound = .default
        inn.categoryIdentifier = kategori
        inn.interruptionLevel = .timeSensitive
        c.add(UNNotificationRequest(identifier: id, content: inn, trigger: UNTimeIntervalNotificationTrigger(timeInterval: sek, repeats: false)))
    }
}

enum Klocka {
    private static let f: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "sv_SE")
        f.dateFormat = "HH:mm"
        return f
    }()
    static func text(_ d: Date) -> String { f.string(from: d) }
}
