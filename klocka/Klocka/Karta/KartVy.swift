// "Var är jag i trakten?" (Apple-designen, Martin 2026-12-16: hemkomst/klocka-karta-apple.png). Lyft handen och se:
//  - Du är ALLTID i mitten och kartan vrider sig med dig (Martin 2026-12-17: "kartan centrerar inte"). Kronan ändrar bara hur nära,
//    aldrig var: klockan lägger själv kameran på varje ny position, i stället för MapKits "följ mig" som släppte vid första zoomen.
//  - Dra med fingret flyttar kartan, och den går att vrida (Martin 2026-12-17). Efter FOLJ_IGEN_SEK utan tryck, eller ett tryck på
//    knappen, är du i mitten igen. Klockan har ingen nypning med två fingrar — kronan är zoomen.
//  - Eftersom dra flyttar kartan går det inte att svepa tillbaka: pricken uppe till höger är larmets läge och tar dig dit.
//  - Traktgränsen röd med gula streck som i planeringen, basvägen och stickvägarna i sina färger, hänsyn som tonade ytor, faror som prickar.
//  - Text BARA när något avviker ("8 m till gränsen", "Hänsynsyta", "GPS ±30 m"). Allt normalt = ingen text.
//  - Inget nattläge (Martin 2026-12-17: det röda efter solnedgången var inte bra).
//  - En vit + nere till höger i en trakt: Markera här (Fara, Hänsyn, Kultur, Blött → planeringen). Se MarkeraVy.
//  - Linjerna finns på klockan och syns utan täckning. Bakgrundskartan (Apple Maps) behöver nät.
import SwiftUI
import MapKit

struct KartVy: View {
    /// Larmets läge som prick uppe till höger (samma färg som larmskärmens prick).
    let lageFarg: Color
    /// Till larmskärmen.
    let tillLarm: () -> Void

    @EnvironmentObject var modell: Modell
    @StateObject private var pos = KartPosition()
    @State private var kamera: MapCameraPosition = .userLocation(fallback: .automatic)
    /// Hur nära kartan visar (meter från kameran). Kronan ändrar den; följningen behåller den.
    @State private var avstand: Double = 600
    /// När föraren senast flyttade eller vred kartan själv. Nil = kartan följer dig.
    @State private var flyttad: Date?
    /// Det klockan själv senast satte kameran till, för att skilja egna flyttar från förarens.
    @State private var satt: MapCamera?
    /// Markera här är öppet, för den trakt du stod i när du tryckte (byts inte om GPS:en hoppar under tiden).
    @State private var markeraTrakt: KartTrakt?

    /// Så länge står kartan kvar där föraren drog den, sedan är hen i mitten igen.
    static let FOLJ_IGEN_SEK = 10.0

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
    /// Åt vilket håll kartan vrids: klockans kompass, annars gångriktningen, annars norr.
    private var kurs: Double {
        if let r = pos.riktning { return r }
        if let c = pos.senaste?.course, c >= 0 { return c }
        return 0
    }

    var body: some View {
        NavigationStack {
            ZStack(alignment: .bottom) {
                Map(position: $kamera, interactionModes: [.pan, .zoom, .rotate]) {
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
                            if l.slag == "grans" {
                                // Gula streck ovanpå den röda linjen, som traktgränsen i planeringen.
                                MapPolyline(coordinates: l.punkter.koordinater)
                                    .stroke(Kartstil.gransGul, style: StrokeStyle(lineWidth: 3, lineCap: .butt, dash: [6, 6]))
                            }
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
                .mapControls { }
                .onMapCameraChange(frequency: .onEnd) { ctx in kameranAndrad(ctx.camera) }

                VStack(spacing: Avstand.s) {
                    HStack {
                        if flyttad != nil {
                            // Bara när kartan inte står på dig: ett tryck och du är i mitten igen.
                            Button { folj() } label: {
                                Image(systemName: "location.fill").font(Typ.listtitel).foregroundStyle(Farg.bla)
                                    .frame(width: 44, height: 44)
                                    .background(.ultraThinMaterial, in: Circle())
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("Visa var jag är")
                        }
                        Spacer(minLength: 0)
                        if trakt != nil {
                            // Markera här (Martin 2026-12-21): bara i en trakt. En vit knapp, inget annat nytt på kartan.
                            Button { markeraTrakt = trakt } label: {
                                Image(systemName: "plus").font(Typ.rubrik).foregroundStyle(Farg.bg)
                                    .frame(width: 48, height: 48)
                                    .background(Farg.text, in: Circle())
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("Markera här")
                        }
                    }
                    .padding(.horizontal, Avstand.s)
                    if let a = avvikelse {
                        HStack(spacing: Avstand.s) {
                            Circle().fill(a.farg).frame(width: 8, height: 8)
                            Text(a.text).font(Typ.listtitel).foregroundStyle(Farg.text).lineLimit(1).minimumScaleFactor(0.7)
                        }
                        .padding(.horizontal, Avstand.m)
                        .padding(.vertical, Avstand.s)
                        .background(.ultraThinMaterial, in: Capsule())
                        .accessibilityElement(children: .combine)
                        .transition(.opacity)
                    }
                }
                .padding(.bottom, Avstand.s)
            }
            .animation(.easeInOut(duration: 0.25), value: avvikelse?.text)
            .animation(.easeInOut(duration: 0.25), value: flyttad != nil)
            .ignoresSafeArea(edges: .bottom)
            .nodHorn()
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(action: tillLarm) {
                        Circle().fill(lageFarg).frame(width: 12, height: 12).frame(width: 44, height: 44)
                    }
                    .accessibilityLabel("Till larmet")
                }
            }
        }
        .sheet(item: $markeraTrakt) { t in
            MarkeraVy(trakt: t, pos: pos) { markeraTrakt = nil }
        }
        .onAppear { pos.starta(); Task { await modell.hamtaTrakter() } }
        .onDisappear { pos.stoppa() }
        .onReceive(pos.$senaste) { _ in folj(omFoljer: true) }
        .onReceive(pos.$riktning) { _ in folj(omFoljer: true) }
        .task {
            // Tillbaka till dig när föraren låtit kartan vara en stund.
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 1_000_000_000)
                if let f = flyttad, Date.now.timeIntervalSince(f) >= Self.FOLJ_IGEN_SEK { folj() }
            }
        }
        .accessibilityLabel(trakt.map { "Karta över \($0.namn)" } ?? "Karta")
    }

    /// Lägger kameran på dig, vriden efter kursen, på samma avstånd som nu. `omFoljer`: bara om kartan inte är flyttad för hand.
    private func folj(omFoljer: Bool = false) {
        if omFoljer, flyttad != nil { return }
        flyttad = nil
        guard let c = koordinat else { return }
        let ny = MapCamera(centerCoordinate: c, distance: avstand, heading: kurs, pitch: 0)
        satt = ny
        withAnimation(.easeInOut(duration: 0.4)) { kamera = .camera(ny) }
    }

    /// En kameraändring som klockan inte själv gjorde är förarens: kronan (bara avståndet) behåller följningen, drag och vridning pausar den.
    private func kameranAndrad(_ k: MapCamera) {
        avstand = k.distance
        guard let s = satt else { return }
        let flytt = CLLocation(latitude: k.centerCoordinate.latitude, longitude: k.centerCoordinate.longitude)
            .distance(from: CLLocation(latitude: s.centerCoordinate.latitude, longitude: s.centerCoordinate.longitude))
        let vrid = abs(((k.heading - s.heading + 540).truncatingRemainder(dividingBy: 360)) - 180)
        // Gränserna är generösa: zoom kring mitten flyttar mitten några meter, och kompassen darrar.
        if flytt > max(5, k.distance * 0.05) || vrid > 15 { flyttad = .now }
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
