// "Var är jag i trakten?" (Apple-designen, Martin 2026-12-16: hemkomst/klocka-karta-apple.png). Lyft handen och se:
//  - Kartan vrider sig med dig (näsan uppåt), kronan zoomar. Ingen panorering: svep går till nästa skärm, och du är alltid i mitten.
//  - Traktgränsen, basvägen och stickvägarna i planeringens färger, hänsyn som tonade ytor, faror som prickar.
//  - Text BARA när något avviker ("8 m till gränsen", "Hänsynsyta", "GPS ±30 m"). Allt normalt = ingen text.
//  - Efter solnedgången blir hela kartan röd (nattläge), så ögonen behåller mörkerseendet.
//  - Linjerna finns på klockan och syns utan täckning. Bakgrundskartan (Apple Maps) behöver nät.
import SwiftUI
import MapKit

struct KartVy: View {
    @EnvironmentObject var modell: Modell
    @StateObject private var pos = KartPosition()
    @State private var kamera: MapCameraPosition = .userLocation(followsHeading: true, fallback: .automatic)
    @State private var natt = false

    private var koordinat: CLLocationCoordinate2D? { pos.senaste?.coordinate }
    private var trakt: KartTrakt? { koordinat.flatMap { Kartregler.aktuellTrakt(modell.trakter, $0) } }
    /// Kartan ritar bara trakterna nära dig (som mest de tre närmaste), så klockan orkar.
    private var synliga: [KartTrakt] {
        guard let c = koordinat else { return Array(modell.trakter.prefix(3)) }
        let nara = modell.trakter.filter { t in
            guard t.mitt.count >= 2 else { return false }
            return CLLocation(latitude: t.mitt[0], longitude: t.mitt[1]).distance(from: CLLocation(latitude: c.latitude, longitude: c.longitude)) < 5_000
        }
        return Array(nara.prefix(3))
    }
    private var avvikelse: Avvikelse? {
        guard let l = pos.senaste else { return Avvikelse(text: "Söker GPS", farg: Farg.text2) }
        return Kartregler.avvikelse(trakt: trakt, pos: l.coordinate, noggrannhet: l.horizontalAccuracy)
    }

    var body: some View {
        NavigationStack {
            ZStack(alignment: .bottom) {
                Map(position: $kamera, interactionModes: [.zoom]) {
                    UserAnnotation()
                    ForEach(synliga) { t in
                        ForEach(Array(t.ytor.enumerated()), id: \.offset) { _, y in
                            MapPolygon(coordinates: y.ring.koordinater)
                                .foregroundStyle(Color(serverHex: y.farg).opacity(0.25))
                                .stroke(Color(serverHex: y.farg), lineWidth: 1.5)
                        }
                        ForEach(Array(t.linjer.enumerated()), id: \.offset) { _, l in
                            MapPolyline(coordinates: l.punkter.koordinater)
                                .stroke(Color(serverHex: l.farg), style: Self.streck(l.slag))
                        }
                        ForEach(t.punkter) { p in
                            Annotation("", coordinate: CLLocationCoordinate2D(latitude: p.lat, longitude: p.lng)) {
                                Circle().fill(Color(serverHex: p.farg)).frame(width: 10, height: 10)
                                    .overlay(Circle().stroke(Farg.bg, lineWidth: 1.5))
                            }
                            .annotationTitles(.hidden)
                        }
                    }
                }
                .mapStyle(.standard(emphasis: .muted, pointsOfInterest: .excludingAll))

                if let a = avvikelse {
                    HStack(spacing: Avstand.s) {
                        Circle().fill(a.farg).frame(width: 8, height: 8)
                        Text(a.text).font(Typ.listtitel).foregroundStyle(Farg.text).lineLimit(1).minimumScaleFactor(0.7)
                    }
                    .padding(.horizontal, Avstand.m)
                    .padding(.vertical, Avstand.s)
                    .background(.ultraThinMaterial, in: Capsule())
                    .padding(.bottom, Avstand.s)
                    .accessibilityElement(children: .combine)
                    .transition(.opacity)
                }
            }
            .animation(.easeInOut(duration: 0.25), value: avvikelse?.text)
            // Nattläge: allt i rött (gråskala × röd), som en röd pannlampa.
            .grayscale(natt ? 1 : 0)
            .colorMultiply(natt ? Farg.rod : .white)
            .ignoresSafeArea(edges: .bottom)
            .nodHorn()
        }
        .onAppear { pos.starta(); Task { await modell.hamtaTrakter() } }
        .onDisappear { pos.stoppa() }
        .onReceive(pos.$senaste) { l in
            guard let l else { return }
            natt = Sol.arNere(l.coordinate)
        }
        .accessibilityLabel(trakt.map { "Karta över \($0.namn)" } ?? "Karta")
    }

    /// Gränsen och basvägen heldragna och tjocka, stickvägarna streckade som snitslarna, faror streckade.
    static func streck(_ slag: String) -> StrokeStyle {
        switch slag {
        case "grans": StrokeStyle(lineWidth: 3, lineCap: .round, lineJoin: .round)
        case "basvag": StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round)
        case "stickvag": StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round, dash: [6, 4])
        case "fara": StrokeStyle(lineWidth: 2, lineCap: .round, dash: [3, 3])
        default: StrokeStyle(lineWidth: 1.5, lineCap: .round)
        }
    }
}
