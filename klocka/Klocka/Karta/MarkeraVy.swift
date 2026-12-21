// MARKERA HÄR (Martin 2026-12-21, ritning hemkomst/markera-har.png): + på kartan → fyra val → klart. Två tryck.
//  - Fyra val i appens färger: Fara, Hänsyn, Kultur, Blött. Ett tryck sätter markeringen där du står.
//  - GPS sämre än 15 m: klockan väntar upp till 5 s på en bättre position. Blir den inte bättre sätts den ändå, och
//    planeringen får "Osäker plats ±30 m" i kommentaren (servern skriver det).
//  - Klart: ett surr, "Fara markerad · Här · ±4 m" och Ångra i 5 sekunder; sedan tillbaka till kartan.
//  - Ingen täckning: markeringen sparas på klockan och skickas när nätet kommer ("Skickas när nätet kommer").
// En Fara från klockan larmar i körvyn direkt (Martin 2026-12-21).
import SwiftUI
import CoreLocation
import WatchKit

struct MarkeraVy: View {
    let trakt: KartTrakt
    let pos: KartPosition
    let klar: () -> Void

    @EnvironmentObject var modell: Modell
    @State private var lage: Lage = .valj

    enum Lage: Equatable { case valj, satter(MarkeraSlag), klar(VantandeMarkering, Modell.MarkeraSvar) }

    static let BRA_M = 15.0
    static let VANTA_SEK = 5.0
    static let ANGRA_SEK = 5.0

    var body: some View {
        switch lage {
        case .valj: valj
        case .satter(let s):
            VStack(spacing: Avstand.s) {
                ProgressView()
                Text("Markerar \(s.namn.lowercased()) …").font(Typ.meta).foregroundStyle(Farg.text2)
            }
        case .klar(let m, let svar): klart(m, svar)
        }
    }

    private var valj: some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: Avstand.s), GridItem(.flexible(), spacing: Avstand.s)], spacing: Avstand.s) {
            ForEach(MarkeraSlag.allCases) { s in
                Button { Task { await satt(s) } } label: {
                    VStack(spacing: Avstand.s) {
                        Circle().fill(Self.farg(s)).frame(width: 20, height: 20)
                        Text(s.namn).font(Typ.listtitel).foregroundStyle(Farg.text).lineLimit(1).minimumScaleFactor(0.7)
                    }
                    .frame(maxWidth: .infinity, minHeight: 72)
                    .background(Farg.kort, in: RoundedRectangle(cornerRadius: Radie.kort))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Markera \(s.namn) här")
            }
        }
        .padding(.horizontal, Avstand.xs)
    }

    @ViewBuilder private func klart(_ m: VantandeMarkering, _ svar: Modell.MarkeraSvar) -> some View {
        VStack(spacing: Avstand.s) {
            switch svar {
            case .nej(let text):
                Text("Kunde inte markera").font(Typ.rubrik).foregroundStyle(Farg.text).multilineTextAlignment(.center)
                Text(text).font(Typ.meta).foregroundStyle(Farg.text2).multilineTextAlignment(.center)
                Button("OK", action: klar).knapp(.primar)
            default:
                Text("\(m.slag.namn)\nmarkerad").font(Typ.titel).foregroundStyle(Farg.text).multilineTextAlignment(.center).minimumScaleFactor(0.7)
                Text(underText(m, svar)).font(Typ.meta).foregroundStyle(Farg.text2).multilineTextAlignment(.center)
                Button { Task { await modell.angra(m); klar() } } label: { Text("Ångra") }.knapp(.sekundar)
            }
        }
        .task(id: m.id) {
            if case .nej = svar { return }
            try? await Task.sleep(nanoseconds: UInt64(Self.ANGRA_SEK * 1_000_000_000))
            if case .klar = lage { klar() }
        }
    }

    private func underText(_ m: VantandeMarkering, _ svar: Modell.MarkeraSvar) -> String {
        let plats = m.noggrannhet.map { "Här · ±\($0) m" } ?? "Här"
        return svar == .vantar ? "\(plats)\nSkickas när nätet kommer" : plats
    }

    private func satt(_ s: MarkeraSlag) async {
        lage = .satter(s)
        // Vänta en stund på en bra position om den är dålig nu.
        let start = Date.now
        while (pos.senaste.map { $0.horizontalAccuracy < 0 || $0.horizontalAccuracy > Self.BRA_M } ?? true),
              Date.now.timeIntervalSince(start) < Self.VANTA_SEK {
            try? await Task.sleep(nanoseconds: 500_000_000)
        }
        guard let l = pos.senaste, l.horizontalAccuracy >= 0 else {
            lage = .klar(VantandeMarkering(id: 0, objektId: trakt.id, slag: s, lat: 0, lng: 0, noggrannhet: nil), .nej("Klockan har ingen GPS just nu. Försök igen om en stund."))
            return
        }
        let m = VantandeMarkering(
            id: Int64(Date.now.timeIntervalSince1970 * 1000), objektId: trakt.id, slag: s,
            lat: l.coordinate.latitude, lng: l.coordinate.longitude, noggrannhet: Int(l.horizontalAccuracy.rounded()))
        let svar = await modell.markera(m)
        if case .nej = svar { WKInterfaceDevice.current().play(.failure) } else { WKInterfaceDevice.current().play(.success) }
        lage = .klar(m, svar)
    }

    /// Samma färger som planeringens grupper (lib/larm/grupper.ts: FARG_FARA, FARG_NATUR, FARG_KULTUR, FARG_BLOTT).
    static func farg(_ s: MarkeraSlag) -> Color {
        switch s {
        case .fara: Farg.rod
        case .hansyn: Farg.gron
        case .kultur: Color(hex: 0xB5651D)
        case .blott: Farg.bla
        }
    }
}
