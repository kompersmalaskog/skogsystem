// Positionen medan kartan syns, och bara då (batteriet). Bästa noggrannhet: i en gallring är 10 m skillnaden mellan innanför och utanför.
import CoreLocation

@MainActor
final class KartPosition: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published private(set) var senaste: CLLocation?
    /// Åt vilket håll klockan pekar (grader från norr). Nil = klockan kan inte känna det; då används gångriktningen.
    @Published private(set) var riktning: CLLocationDirection?
    private let lm = CLLocationManager()

    override init() {
        super.init()
        lm.delegate = self
        lm.desiredAccuracy = kCLLocationAccuracyBest
        lm.distanceFilter = 2
        lm.activityType = .fitness
    }

    func starta() {
        if lm.authorizationStatus == .notDetermined { lm.requestWhenInUseAuthorization() }
        lm.startUpdatingLocation()
        if CLLocationManager.headingAvailable() {
            lm.headingFilter = 5
            lm.startUpdatingHeading()
        }
    }

    func stoppa() {
        lm.stopUpdatingLocation()
        lm.stopUpdatingHeading()
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let l = locations.last else { return }
        Task { @MainActor in self.senaste = l }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateHeading h: CLHeading) {
        guard h.headingAccuracy >= 0 else { return }
        let r = h.trueHeading >= 0 ? h.trueHeading : h.magneticHeading
        Task { @MainActor in self.riktning = r }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}
