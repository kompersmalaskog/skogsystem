// Klockans vakt (Martin 2026-12-08: "den får inte bli tjatig, då slutar folk använda den").
//
// Igång bara när föraren är borta från maskinen (iPhone-appen säger till) eller har tryckt Motorsåg / Farligt jobb.
// TYST så länge föraren rör sig. Helt stilla i STILLA_SEK → kraftig vibration och "Allt bra?" → rör sig föraren SVAR_ROR_SEK sekunder räknas det som Allt bra; varken tryck eller rörelse på SVAR_SEK → larm.
// Högst EN fråga per stillastående: efter ett svar frågar klockan inte igen förrän föraren rört sig ordentligt (ROR_SEK) och sedan
// blivit stilla på nytt. Har sällskap: inga frågor på en timme. Pulsen används inte — en medvetslös person har ofta puls.
//
// Vakten kör som ett träningspass (HKWorkoutSession), annars får en klockapp inte köra i bakgrunden. Det drar batteri ungefär som
// ett träningspass, därför är den bara igång när den behövs. Gränserna matchar servern (lib/hemkomst/regler.ts).
import Foundation
import HealthKit
import CoreMotion
import WatchKit
import UserNotifications

@MainActor
final class Vakt: NSObject, ObservableObject {
    enum Tillstand: Equatable {
        case av
        case vaktar
        case fragar(sedan: Date)
        case larmat
    }

    static let STILLA_SEK = 3 * 60
    static let SVAR_SEK = 60.0
    static let ROR_SEK = 60
    /// Rör sig föraren så här många sekunder medan klockan frågar räknas det som "Allt bra" (Martin 2026-12-09):
    /// den som lever och bara missade vibrationen ska aldrig larmas. Ett enstaka ryck räcker inte.
    static let SVAR_ROR_SEK = 10
    static let LIVSTECKEN_SEK = 10 * 60.0
    static let SALLSKAP_SEK = 60 * 60.0
    /// Rörelse under så här mycket (g, utan tyngdkraften) räknas som stilla. En arm i arbete ligger långt över, en sovande arm under.
    static let STILLA_GRANS = 0.04

    @Published private(set) var tillstand: Tillstand = .av
    @Published private(set) var orsak: KontrollOrsak?
    /// När vakten startade på klockan ("Farligt jobb · sedan 10:20").
    @Published private(set) var startad: Date?

    /// Modellen skickar handlingarna till servern.
    var skicka: ((Handling) async -> Void)?

    private let halsa = HKHealthStore()
    private var pass: HKWorkoutSession?
    private let rorelse = CMMotionManager()
    private var timer: Timer?
    private var maxDennaSekund = 0.0
    private var stillaSek = 0
    private var rordSek = 0
    private var rordUnderFraga = 0
    private var maste_rora_sig = false
    private var sallskapTill: Date?
    private var senastLivstecken = Date.distantPast
    private var senastVibration = Date.distantPast

    var igang: Bool { tillstand != .av }

    func begarLov() {
        guard HKHealthStore.isHealthDataAvailable() else { return }
        halsa.requestAuthorization(toShare: [HKObjectType.workoutType()], read: []) { _, _ in }
    }

    func starta(_ o: KontrollOrsak) {
        orsak = o
        guard pass == nil else { return }
        startad = .now
        let konfig = HKWorkoutConfiguration()
        konfig.activityType = .other
        konfig.locationType = .outdoor
        do {
            let s = try HKWorkoutSession(healthStore: halsa, configuration: konfig)
            s.startActivity(with: .now)
            pass = s
        } catch {
            // Utan träningspass vaktar klockan bara medan appen är öppen. Servern larmar ändå om den inte hör något.
        }
        stillaSek = 0
        rordSek = 0
        maste_rora_sig = false
        maxDennaSekund = 1
        if rorelse.isDeviceMotionAvailable {
            rorelse.deviceMotionUpdateInterval = 0.1
            rorelse.startDeviceMotionUpdates(to: .main) { [weak self] data, _ in
                guard let self, let a = data?.userAcceleration else { return }
                let styrka = (a.x * a.x + a.y * a.y + a.z * a.z).squareRoot()
                MainActor.assumeIsolated { self.maxDennaSekund = max(self.maxDennaSekund, styrka) }
            }
        }
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.tick() }
        }
        tillstand = .vaktar
        senastLivstecken = .now
    }

    func stoppa() {
        timer?.invalidate()
        timer = nil
        rorelse.stopDeviceMotionUpdates()
        pass?.end()
        pass = nil
        orsak = nil
        startad = nil
        sallskapTill = nil
        tillstand = .av
    }

    /// Föraren svarade Allt bra (eller Jag är ok efter ett larm).
    func alltBra() {
        stillaSek = 0
        rordSek = 0
        maste_rora_sig = true
        tillstand = .vaktar
        UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: ["fraga"])
        Task { await skicka?(.allt_bra) }
    }

    func harSallskap() {
        sallskapTill = Date.now.addingTimeInterval(Self.SALLSKAP_SEK)
        stillaSek = 0
        maste_rora_sig = true
        tillstand = .vaktar
        UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: ["fraga"])
        Task { await skicka?(.sallskap) }
    }

    private func tick() {
        let stilla = maxDennaSekund < Self.STILLA_GRANS
        maxDennaSekund = 0
        let nu = Date.now

        if nu.timeIntervalSince(senastLivstecken) >= Self.LIVSTECKEN_SEK {
            senastLivstecken = nu
            Task { await skicka?(.vakt) }
        }

        switch tillstand {
        case .av, .larmat:
            return
        case .vaktar:
            if stilla {
                stillaSek += 1
                rordSek = 0
            } else {
                stillaSek = 0
                rordSek += 1
                if rordSek >= Self.ROR_SEK { maste_rora_sig = false }
            }
            let pausad = sallskapTill.map { nu < $0 } ?? false
            if stillaSek >= Self.STILLA_SEK && !maste_rora_sig && !pausad {
                fraga(nu)
            }
        case .fragar(let sedan):
            // Rör sig föraren ordentligt medan klockan frågar lever hen: räknas som Allt bra, inget larm.
            if !stilla {
                rordUnderFraga += 1
                if rordUnderFraga >= Self.SVAR_ROR_SEK { alltBra(); return }
            }
            if nu.timeIntervalSince(senastVibration) >= 3 {
                senastVibration = nu
                WKInterfaceDevice.current().play(.notification)
            }
            if nu.timeIntervalSince(sedan) >= Self.SVAR_SEK {
                tillstand = .larmat
                WKInterfaceDevice.current().play(.failure)
                Task { await skicka?(.larm) }
            }
        }
    }

    private func fraga(_ nu: Date) {
        tillstand = .fragar(sedan: nu)
        rordUnderFraga = 0
        senastVibration = nu
        WKInterfaceDevice.current().play(.notification)
        Task { await skicka?(.fragat) }
        // En notis också, så att skärmen tänds om handleden är nere.
        let inn = UNMutableNotificationContent()
        inn.title = "Allt bra?"
        inn.body = "Du har varit stilla en stund. Tryck Allt bra."
        inn.sound = .default
        inn.interruptionLevel = .timeSensitive
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "fraga", content: inn, trigger: nil))
    }
}
