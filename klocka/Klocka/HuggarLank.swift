// HUGGAREN I MASKINEN (Martin 2026-12-21: 70 m, alla maskiner i trakten). Under Farligt jobb och Motorsåg skickar klockan sin
// position var 15:e sekund (bästa noggrannhet — 70 m kräver mer än larmets grova position) och får maskinerna i trakten tillbaka.
// Närmare än 70 m: klockan surrar en gång, får röd blinkande kant och "Maskinen 45 m". Ut igen först efter 85 m, så att den inte
// slår av och på vid gränsen. Gränserna matchar servern (lib/hemkomst/huggare.ts).
// Ingen täckning: klockan säger ingenting om maskinerna (vi vet inte var de är) — vakten och larmet fungerar som förut.
import CoreLocation
import WatchKit

@MainActor
final class HuggarLank: NSObject, ObservableObject, CLLocationManagerDelegate {
    static let SKICKA_SEK = 15.0
    static let NARA_M = 70
    static let UT_IGEN_M = 85
    /// Ett svar äldre än så här visas inte (täckningen föll bort): maskinen kan ha flyttat sig.
    static let FARSK_SEK = 45.0

    /// Närmaste maskin inom 70 m, annars nil.
    @Published private(set) var nara: MaskinNara?

    private let lm = CLLocationManager()
    private var senaste: CLLocation?
    private var igang = false
    private var svarTid: Date?

    override init() {
        super.init()
        lm.delegate = self
        lm.desiredAccuracy = kCLLocationAccuracyBest
        lm.distanceFilter = 3
        lm.activityType = .fitness
    }

    /// Anropas var 15:e sekund av modellen. `aktiv` = vakten är på för Farligt jobb eller Motorsåg.
    func tick(aktiv: Bool, token: String?) async {
        guard aktiv, let token else { stoppa(); return }
        if !igang { igang = true; lm.startUpdatingLocation() }
        if let t = svarTid, Date.now.timeIntervalSince(t) > Self.FARSK_SEK { satt(nil) }
        guard let p = senaste, abs(p.timestamp.timeIntervalSinceNow) < 60, p.horizontalAccuracy >= 0, p.horizontalAccuracy <= 50 else { return }
        let svar: [MaskinNara]?
        do { svar = try await Api.plats(token: token, lat: p.coordinate.latitude, lng: p.coordinate.longitude) } catch { return }
        svarTid = .now
        guard let maskiner = svar else { satt(nil); return }
        let forsta = maskiner.first
        let grans = nara == nil ? Self.NARA_M : Self.UT_IGEN_M
        satt(forsta.flatMap { $0.avstand_m <= grans ? $0 : nil })
    }

    func stoppa() {
        guard igang else { return }
        igang = false
        lm.stopUpdatingLocation()
        senaste = nil
        svarTid = nil
        satt(nil)
    }

    private func satt(_ m: MaskinNara?) {
        if m != nil && nara == nil { WKInterfaceDevice.current().play(.notification) }
        nara = m
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let l = locations.last else { return }
        Task { @MainActor in self.senaste = l }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}
