// FARLIGT VÄDER (Martin 2026-12-21: vind 15 m/s och åska). Medan du är ute frågar klockan servern var 10:e minut om vädret där
// den står (app/api/hemkomst/vader, Open-Meteos prognos — en modell, ingen mätning, därför "Risk för åska" och aldrig "Blixt nära").
//  - Hård vind (byarna når 15 m/s nu): en vibration och skärmen "Hård vind".
//  - Risk för åska (nu eller nästa timme): en vibration och skärmen "Risk för åska".
//  - Blåsigt idag (det blåser upp senare): bara när Farligt jobb eller Motorsåg startar, en gång om dagen.
// Aldrig tjat: en varning sägs EN gång om dagen och igen bara om det blivit värre (åska efter vind, eller byarna +3 m/s).
// Ingen täckning eller läsfel: klockan säger ingenting om vädret — vakten och larmet fungerar som förut.
import Foundation
import WatchKit

@MainActor
final class VaderLank: ObservableObject {
    static let FRAGA_SEK = 10 * 60.0
    static let VARRE_MS = 3

    /// Varningen som står på skärmen tills man trycker OK. Nil = ingenting att säga.
    @Published private(set) var visa: FarligtVaderSvar?

    private var fragad: Date?
    private var senaste: FarligtVaderSvar?
    private var vaktVarIgang = false
    private static let sagtNyckel = "vaderSagt"   // { dag, niva, byar } — det som redan sagts idag

    private struct Sagt: Codable { let dag: String; let niva: Int; let byar: Int }

    /// Anropas var 15:e sekund av modellen. `ute` = ett pass pågår eller vakten är på. `farligtJobb` = vakten för Farligt jobb / Motorsåg.
    func tick(ute: Bool, farligtJobb: Bool, token: String?) async {
        let nyStart = farligtJobb && !vaktVarIgang
        vaktVarIgang = farligtJobb
        guard ute, let token else { senaste = nil; fragad = nil; return }
        if nyStart || fragad == nil || Date.now.timeIntervalSince(fragad!) >= Self.FRAGA_SEK {
            guard let pos = await Platser.delad.nu(sekunder: 4) else { return }
            fragad = .now
            guard let v = try? await Api.vader(token: token, lat: pos.lat, lng: pos.lng) else { return }
            senaste = v
        }
        guard let v = senaste else { return }
        switch v.lage {
        case .lugnt: return
        case .blasigt: if nyStart { sag(v) }
        case .hard_vind, .aska: sag(v)
        }
    }

    func ok() { visa = nil }

    /// Säger varningen om den inte redan är sagd idag på samma eller värre nivå.
    private func sag(_ v: FarligtVaderSvar) {
        let dag = Self.dagNu()
        let byar = v.byarNu ?? v.byarMax ?? 0
        if let d = UserDefaults.standard.data(forKey: Self.sagtNyckel), let s = try? JSONDecoder().decode(Sagt.self, from: d), s.dag == dag {
            let varre = v.niva > s.niva || (v.niva == s.niva && v.lage != .aska && byar >= s.byar + Self.VARRE_MS)
            guard varre else { return }
        }
        if let d = try? JSONEncoder().encode(Sagt(dag: dag, niva: v.niva, byar: byar)) { UserDefaults.standard.set(d, forKey: Self.sagtNyckel) }
        WKInterfaceDevice.current().play(.notification)
        visa = v
    }

    private static func dagNu() -> String {
        let f = DateFormatter()
        f.timeZone = TimeZone(identifier: "Europe/Stockholm")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: .now)
    }
}
