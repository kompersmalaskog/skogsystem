// En position i taget, bara när föraren trycker något. Ingen bevakning i bakgrunden (batteriet), och ingen väntan:
// har klockan ingen position inom några sekunder skickas trycket utan.
import CoreLocation

struct Position {
    let lat: Double
    let lng: Double
}

@MainActor
final class Platser: NSObject, CLLocationManagerDelegate {
    static let delad = Platser()
    private let lm = CLLocationManager()
    private var vantar: [CheckedContinuation<Position?, Never>] = []

    override init() {
        super.init()
        lm.delegate = self
        lm.desiredAccuracy = kCLLocationAccuracyHundredMeters
    }

    func fragaOmLov() {
        if lm.authorizationStatus == .notDetermined { lm.requestWhenInUseAuthorization() }
    }

    /// Högst `sekunder` väntan. Nil = ingen position (ingen behörighet, ingen fix).
    func nu(sekunder: Double = 6) async -> Position? {
        switch lm.authorizationStatus {
        case .authorizedAlways, .authorizedWhenInUse: break
        default: return nil
        }
        if let l = lm.location, abs(l.timestamp.timeIntervalSinceNow) < 120 {
            return Position(lat: l.coordinate.latitude, lng: l.coordinate.longitude)
        }
        return await withCheckedContinuation { (c: CheckedContinuation<Position?, Never>) in
            vantar.append(c)
            lm.requestLocation()
            Task { @MainActor in
                try? await Task.sleep(nanoseconds: UInt64(sekunder * 1_000_000_000))
                self.svara(nil)
            }
        }
    }

    private func svara(_ p: Position?) {
        let alla = vantar
        vantar.removeAll()
        alla.forEach { $0.resume(returning: p) }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let l = locations.last else { return }
        let p = Position(lat: l.coordinate.latitude, lng: l.coordinate.longitude)
        Task { @MainActor in self.svara(p) }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        Task { @MainActor in self.svara(nil) }
    }
}
