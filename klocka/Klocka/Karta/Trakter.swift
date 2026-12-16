// Klockans karta "Var är jag i trakten?" — datan och reglerna. Servern (lib/hemkomst/trakter.ts) skickar färdiga lat/lng i appens
// färger; klockan räknar bara ut var du står i förhållande till dem. Inga egna färger: de kommer från servern.
//
// Text visas BARA när något avviker (Apple-designen, Martin 2026-12-16). Allt normalt = bara kartan.
import Foundation
import CoreLocation
import SwiftUI

struct KartLinje: Decodable {
    /// grans, basvag, stickvag, fara, kultur
    let slag: String
    let farg: String
    let punkter: [[Double]]
}

struct KartYta: Decodable {
    let namn: String
    let farg: String
    let ring: [[Double]]
}

struct KartPunkt: Decodable, Identifiable {
    let namn: String
    let farg: String
    let lat: Double
    let lng: Double
    var id: String { "\(namn)\(lat),\(lng)" }
}

struct KartTrakt: Decodable, Identifiable {
    let id: String
    let namn: String
    let mitt: [Double]
    let linjer: [KartLinje]
    let ytor: [KartYta]
    let punkter: [KartPunkt]
}

struct TrakterSvar: Decodable {
    let ok: Bool
    let hamtad: String?
    let trakter: [KartTrakt]?

    static func avkoda(_ data: Data) -> TrakterSvar? {
        guard let s = try? JSONDecoder().decode(TrakterSvar.self, from: data), s.ok, s.trakter != nil else { return nil }
        return s
    }
}

extension Array where Element == [Double] {
    var koordinater: [CLLocationCoordinate2D] {
        compactMap { $0.count >= 2 ? CLLocationCoordinate2D(latitude: $0[0], longitude: $0[1]) : nil }
    }
}

extension Color {
    /// "#RRGGBB" från servern. Okänd text blir grå, aldrig en gissad statusfärg.
    init(serverHex s: String) {
        let t = s.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: "#", with: "")
        if t.count == 6, let v = UInt32(t, radix: 16) { self.init(hex: v) } else { self = Farg.text2 }
    }
}

// MARK: - Var står jag?

/// Lokalt plan i meter runt en punkt. Inom en trakt (någon km) är felet försumbart.
private struct Plan {
    let lat0: Double, lng0: Double, kx: Double
    static let ky = 110_540.0
    init(_ c: CLLocationCoordinate2D) {
        lat0 = c.latitude; lng0 = c.longitude
        kx = 111_320.0 * cos(c.latitude * .pi / 180)
    }
    func xy(_ p: [Double]) -> (Double, Double) { ((p[1] - lng0) * kx, (p[0] - lat0) * Plan.ky) }
}

private func avstandTillStracka(_ a: (Double, Double), _ b: (Double, Double)) -> Double {
    // Avstånd från origo (= positionen) till sträckan a–b.
    let dx = b.0 - a.0, dy = b.1 - a.1
    let l2 = dx * dx + dy * dy
    let t = l2 == 0 ? 0 : max(0, min(1, -(a.0 * dx + a.1 * dy) / l2))
    let x = a.0 + t * dx, y = a.1 + t * dy
    return (x * x + y * y).squareRoot()
}

private func avstandTillLinje(_ pkt: [[Double]], _ plan: Plan) -> Double {
    let p = pkt.filter { $0.count >= 2 }.map(plan.xy)
    guard p.count >= 2 else { return p.first.map { ($0.0 * $0.0 + $0.1 * $0.1).squareRoot() } ?? .infinity }
    var m = Double.infinity
    for i in 1..<p.count { m = min(m, avstandTillStracka(p[i - 1], p[i])) }
    return m
}

/// Ligger positionen (origo i planet) innanför ringen? En öppen ring stängs mellan sista och första punkten.
private func innanfor(_ ring: [[Double]], _ plan: Plan) -> Bool {
    let p = ring.filter { $0.count >= 2 }.map(plan.xy)
    guard p.count >= 3 else { return false }
    var inne = false
    var j = p.count - 1
    for i in 0..<p.count {
        let (xi, yi) = p[i], (xj, yj) = p[j]
        if (yi > 0) != (yj > 0), 0 < (xj - xi) * (0 - yi) / (yj - yi) + xi { inne.toggle() }
        j = i
    }
    return inne
}

/// Det enda kartan säger med ord. Nil = allt normalt, visa bara kartan.
struct Avvikelse: Equatable {
    let text: String
    let farg: Color
}

enum Kartregler {
    /// Sämre GPS än så här: linjerna kan ligga fel, säg det.
    static let GPS_OSAKER_M = 25.0
    /// Närmare gränsen än så här (innanför): "8 m till gränsen".
    static let GRANS_NARA_M = 15.0
    /// Utanför gränsen men närmare än så här: "Utanför trakten". Längre bort är du inte i trakten alls.
    static let UTANFOR_MAX_M = 300.0
    /// En farlig punkt (rött) närmare än så här sägs.
    static let FARA_NARA_M = 30.0
    /// Annan punkt eller hänsynsyta närmare än så här sägs.
    static let HANSYN_NARA_M = 15.0
    /// Ingen trakt inom så här långt: kartan visar bara var du är.
    static let TRAKT_NARA_M = 2_000.0

    /// Trakten du står i, annars den närmaste inom TRAKT_NARA_M.
    static func aktuellTrakt(_ trakter: [KartTrakt], _ pos: CLLocationCoordinate2D) -> KartTrakt? {
        let plan = Plan(pos)
        var bast: (KartTrakt, Double)?
        for t in trakter {
            let granser = t.linjer.filter { $0.slag == "grans" }
            if granser.contains(where: { innanfor($0.punkter, plan) }) { return t }
            let d = granser.isEmpty
                ? (t.mitt.count >= 2 ? { let (x, y) = plan.xy(t.mitt); return (x * x + y * y).squareRoot() }() : .infinity)
                : granser.map { avstandTillLinje($0.punkter, plan) }.min() ?? .infinity
            if d <= TRAKT_NARA_M, d < (bast?.1 ?? .infinity) { bast = (t, d) }
        }
        return bast?.0
    }

    /// Ordningen är viktigast först: osäker GPS (då stämmer inget annat) > fara > hänsyn > gränsen.
    static func avvikelse(trakt: KartTrakt?, pos: CLLocationCoordinate2D, noggrannhet: Double) -> Avvikelse? {
        if noggrannhet < 0 || noggrannhet > GPS_OSAKER_M {
            return Avvikelse(text: noggrannhet < 0 ? "Söker GPS" : "GPS ±\(Int(noggrannhet.rounded())) m", farg: Farg.text2)
        }
        guard let t = trakt else { return nil }
        let plan = Plan(pos)
        func meter(_ d: Double) -> Int { max(1, Int(d.rounded())) }

        // Punkter: närmast först. Fara (rött) hörs längre bort.
        // Servern färgar faror med appens röda (GRUPPER.fara = FARG.rod = #FF453A, samma som Farg.rod).
        func arFara(_ hex: String) -> Bool { hex.uppercased().replacingOccurrences(of: "#", with: "") == "FF453A" }
        let punkter = t.punkter
            .map { p -> (KartPunkt, Double) in let (x, y) = plan.xy([p.lat, p.lng]); return (p, (x * x + y * y).squareRoot()) }
            .sorted { $0.1 < $1.1 }
        if let (p, d) = punkter.first(where: { arFara($0.0.farg) && $0.1 <= FARA_NARA_M }) {
            return Avvikelse(text: "\(p.namn) \(meter(d)) m", farg: Color(serverHex: p.farg))
        }
        // Farliga linjer (kraftledning).
        if let l = t.linjer.filter({ $0.slag == "fara" }).map({ ($0, avstandTillLinje($0.punkter, plan)) }).min(by: { $0.1 < $1.1 }), l.1 <= FARA_NARA_M {
            return Avvikelse(text: "Kraftledning \(meter(l.1)) m", farg: Color(serverHex: l.0.farg))
        }
        // Hänsynsytor: står du i en sägs namnet, är du nära sägs avståndet.
        if let y = t.ytor.first(where: { innanfor($0.ring, plan) }) {
            return Avvikelse(text: y.namn, farg: Color(serverHex: y.farg))
        }
        if let y = t.ytor.map({ ($0, avstandTillLinje($0.ring + ($0.ring.first.map { [$0] } ?? []), plan)) }).min(by: { $0.1 < $1.1 }), y.1 <= HANSYN_NARA_M {
            return Avvikelse(text: "\(y.0.namn) \(meter(y.1)) m", farg: Color(serverHex: y.0.farg))
        }
        if let (p, d) = punkter.first, d <= HANSYN_NARA_M {
            return Avvikelse(text: "\(p.namn) \(meter(d)) m", farg: Color(serverHex: p.farg))
        }
        // Gränsen.
        let granser = t.linjer.filter { $0.slag == "grans" }
        guard !granser.isEmpty else { return nil }
        let inne = granser.contains { innanfor($0.punkter, plan) }
        let d = granser.map { avstandTillLinje($0.punkter, plan) }.min() ?? .infinity
        if !inne, d <= UTANFOR_MAX_M { return Avvikelse(text: "Utanför trakten", farg: Farg.orange) }
        if inne, d <= GRANS_NARA_M { return Avvikelse(text: "\(meter(d)) m till gränsen", farg: Farg.orange) }
        return nil
    }

    /// Avstånd till gränsen för urtavlan ("Gränsen 32 m"); nil utanför trakten eller utan gräns.
    static func tillGransen(trakt: KartTrakt?, pos: CLLocationCoordinate2D) -> Int? {
        guard let t = trakt else { return nil }
        let plan = Plan(pos)
        let granser = t.linjer.filter { $0.slag == "grans" }
        guard granser.contains(where: { innanfor($0.punkter, plan) }) else { return nil }
        return granser.map { avstandTillLinje($0.punkter, plan) }.min().map { Int($0.rounded()) }
    }
}

// MARK: - Nattläge

enum Sol {
    /// Är solen nere (under −0,833°, vanlig solnedgång) just nu på platsen? Enkel solposition (NOAA), minutnoggrann — räcker för ett nattläge.
    static func arNere(_ pos: CLLocationCoordinate2D, _ tid: Date = .now) -> Bool {
        hojd(pos, tid) < -0.833
    }

    static func hojd(_ pos: CLLocationCoordinate2D, _ tid: Date) -> Double {
        let r = Double.pi / 180
        let jd = tid.timeIntervalSince1970 / 86_400 + 2_440_587.5
        let n = jd - 2_451_545.0
        let L = (280.460 + 0.9856474 * n).truncatingRemainder(dividingBy: 360)
        let g = (357.528 + 0.9856003 * n).truncatingRemainder(dividingBy: 360) * r
        let lambda = (L + 1.915 * sin(g) + 0.020 * sin(2 * g)) * r
        let eps = (23.439 - 0.0000004 * n) * r
        let dek = asin(sin(eps) * sin(lambda))
        let ra = atan2(cos(eps) * sin(lambda), cos(lambda))
        let gmst = (280.46061837 + 360.98564736629 * n).truncatingRemainder(dividingBy: 360) * r
        let h = gmst + pos.longitude * r - ra
        let lat = pos.latitude * r
        return asin(sin(lat) * sin(dek) + cos(lat) * cos(dek) * cos(h)) / r
    }
}
