// Positionen medan kartan syns, och bara då (batteriet). Bästa noggrannhet: i en gallring är 10 m skillnaden mellan innanför och utanför.
import CoreLocation

@MainActor
final class KartPosition: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published private(set) var senaste: CLLocation?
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
    }

    func stoppa() {
        lm.stopUpdatingLocation()
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let l = locations.last else { return }
        Task { @MainActor in self.senaste = l }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}
