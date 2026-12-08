// iPhone-appens hela tillstånd och de två zonerna (hembasen och maskinen). Servern bestämmer läget; telefonen säger bara
// till när något händer (hemma, borta från maskinen, tillbaka) och visar det servern svarar.
import Foundation
import CoreLocation
import UIKit

@MainActor
final class TelefonModell: NSObject, ObservableObject, CLLocationManagerDelegate {
    static let delad = TelefonModell()

    @Published private(set) var kopplad: Bool
    @Published private(set) var laget: Laget?
    @Published private(set) var arbetar = false
    @Published private(set) var platsLov: CLAuthorizationStatus = .notDetermined
    @Published var fel: String?

    /// Hembasens zon: inne = hemma. 150 m tar uppfarten men inte grannens skog.
    static let HEM_RADIE = 150.0
    /// Maskinens zon. Längre bort än så = borta från maskinen → klockan vaktar.
    static let MASKIN_RADIE = 100.0
    /// En maskin som skickat en punkt så här nyligen kör — då sitter föraren i den, hur långt telefonen än tycks vara.
    static let MASKIN_KOR_SEK = 3 * 60.0

    private let lm = CLLocationManager()
    private var token: String?
    var pass: PassSvar? { laget?.pass }

    override init() {
        token = Nyckelring.las()
        kopplad = token != nil
        super.init()
        lm.delegate = self
        lm.desiredAccuracy = kCLLocationAccuracyHundredMeters
        platsLov = lm.authorizationStatus
    }

    // MARK: Koppla

    func koppla(kod: String) async {
        arbetar = true
        defer { arbetar = false }
        do {
            let (t, _) = try await Api.koppla(kod: kod, enhet: .iphone)
            Nyckelring.spara(t)
            token = t
            kopplad = true
            fel = nil
            KlockLank.delad.skickaToken(t)
            KlockLank.delad.begarLov()
            fragaOmPlats()
            await uppdatera()
        } catch ApiFel.nej(let text) {
            fel = text
        } catch {
            fel = "Ingen täckning. Försök igen när du har nät."
        }
    }

    // MARK: Läsa och svara

    func uppdatera() async {
        guard let token else { return }
        do {
            satt(try await Api.hamta(token: token))
        } catch ApiFel.inteKopplad {
            avkoppla()
        } catch {}
    }

    func svara(_ h: Handling, position: CLLocation? = nil) async {
        guard let token else { return }
        arbetar = true
        defer { arbetar = false }
        let pos = (position ?? lm.location).map { Position(lat: $0.coordinate.latitude, lng: $0.coordinate.longitude) }
        do {
            satt(try await Api.svara(token: token, h, position: pos))
            fel = nil
        } catch ApiFel.nej(let text) {
            fel = text
        } catch ApiFel.inteKopplad {
            avkoppla()
        } catch {
            fel = "Ingen täckning. Försöker igen när du har nät."
        }
    }

    private func satt(_ l: Laget) {
        laget = l
        Notiser.planera(l.pass)
        lagZoner()
    }

    private func avkoppla() {
        Nyckelring.taBort()
        token = nil
        kopplad = false
        laget = nil
        Notiser.planera(nil)
        lm.monitoredRegions.forEach { lm.stopMonitoring(for: $0) }
        fel = "Telefonen är inte kopplad längre. Koppla den igen."
    }

    // MARK: Zonerna

    func fragaOmPlats() {
        if lm.authorizationStatus == .notDetermined { lm.requestWhenInUseAuthorization() }
        else if lm.authorizationStatus == .authorizedWhenInUse { lm.requestAlwaysAuthorization() }
    }

    func startaZoner() {
        guard kopplad else { return }
        // Betydande platsbyten väcker appen då och då (också när den är stängd): då läses maskinens nya plats och zonerna läggs om.
        if CLLocationManager.significantLocationChangeMonitoringAvailable() { lm.startMonitoringSignificantLocationChanges() }
        lagZoner()
    }

    private func lagZoner() {
        guard CLLocationManager.isMonitoringAvailable(for: CLCircularRegion.self) else { return }
        for r in lm.monitoredRegions { lm.stopMonitoring(for: r) }
        if let hem = laget?.hem {
            let r = CLCircularRegion(center: .init(latitude: hem.lat, longitude: hem.lng), radius: Self.HEM_RADIE, identifier: "hem")
            r.notifyOnEntry = true
            r.notifyOnExit = false
            lm.startMonitoring(for: r)
        }
        if pass != nil, let m = laget?.maskin {
            let r = CLCircularRegion(center: .init(latitude: m.lat, longitude: m.lng), radius: Self.MASKIN_RADIE, identifier: "maskin")
            r.notifyOnEntry = true
            r.notifyOnExit = true
            lm.startMonitoring(for: r)
        }
    }

    /// Är föraren borta från maskinen? Bara när maskinen står still (annars sitter hen i den) och telefonen är långt därifrån.
    private func kontrolleraMaskinen(_ plats: CLLocation?) async {
        await uppdatera()
        guard let pass, let m = laget?.maskin, let plats else { return }
        let avstand = plats.distance(from: CLLocation(latitude: m.lat, longitude: m.lng))
        let kor = Date.now.timeIntervalSince(m.tid) < Self.MASKIN_KOR_SEK
        if pass.kontroll_orsak == nil, !kor, avstand > Self.MASKIN_RADIE {
            await svara(.borta, position: plats)
            KlockLank.delad.startaVakt(.borta)
        } else if pass.kontroll_orsak == .borta, avstand <= Self.MASKIN_RADIE || kor {
            await svara(.tillbaka, position: plats)
            KlockLank.delad.stoppaVakt()
        }
    }

    private func iBakgrunden(_ jobb: @escaping () async -> Void) {
        var id: UIBackgroundTaskIdentifier = .invalid
        id = UIApplication.shared.beginBackgroundTask { UIApplication.shared.endBackgroundTask(id) }
        Task {
            await jobb()
            UIApplication.shared.endBackgroundTask(id)
        }
    }

    // MARK: CLLocationManagerDelegate

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let s = manager.authorizationStatus
        Task { @MainActor in
            self.platsLov = s
            if s == .authorizedWhenInUse { self.lm.requestAlwaysAuthorization() }
            if s == .authorizedAlways || s == .authorizedWhenInUse { self.startaZoner() }
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didEnterRegion region: CLRegion) {
        let id = region.identifier
        let plats = manager.location
        Task { @MainActor in
            self.iBakgrunden {
                if id == "hem" {
                    await self.uppdatera()
                    guard self.pass != nil else { return }
                    await self.svara(.hemma, position: plats)
                    KlockLank.delad.stoppaVakt()
                } else if id == "maskin" {
                    await self.kontrolleraMaskinen(plats)
                }
            }
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didExitRegion region: CLRegion) {
        let plats = manager.location
        guard region.identifier == "maskin" else { return }
        Task { @MainActor in self.iBakgrunden { await self.kontrolleraMaskinen(plats) } }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        let plats = locations.last
        Task { @MainActor in self.iBakgrunden { await self.kontrolleraMaskinen(plats) } }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}
