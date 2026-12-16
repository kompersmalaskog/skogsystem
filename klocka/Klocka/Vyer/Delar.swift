// Delar som klockans skärmar har gemensamt (förslag 3, Martin 2026-12-15). Följer appens designfil:
//  - Läget = en prick + ett ord ("Larm på", "Larm av"). Färgen förstärker bara ordet.
//  - Larm = färgad kant runt skärmen, som körvyns larmkort. Rött blinkar (som larmkortet inom 15 m), orange står still.
//  - Dra för det som stänger av vakten (Jag är hemma, Klar): ett tryck av misstag ute i skogen får aldrig stänga av larmet.
//    Ett tryck för det som säger att du mår bra (Allt bra, Jag är ok): det ska gå med handskar och utan att titta.
//  - 112 i hörnet på varje skärm (systemets runda knapp uppe till vänster, glas i watchOS 26).
import SwiftUI
import WatchKit

/// Skärmens läge: prick + titel. Grön = larm på, grå = larm av, orange = svara nu, röd = larmet har gått.
struct LageRubrik: View {
    let farg: Color
    let text: String
    var stor = true

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: Avstand.s) {
            Circle().fill(farg).frame(width: 10, height: 10).alignmentGuide(.firstTextBaseline) { $0[.bottom] - 2 }
            Text(text).font(stor ? Typ.titel : Typ.rubrik).foregroundStyle(Farg.text)
                .lineLimit(1).minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// Färgad kant runt hela skärmen. Blinkar när `blinkar` (bara rött); står still om "Minska rörelse" är på.
struct LarmKant: ViewModifier {
    let farg: Color
    var blinkar = false
    @Environment(\.accessibilityReduceMotion) private var lugn
    @State private var tonad = false

    func body(content: Content) -> some View {
        content.overlay {
            RoundedRectangle(cornerRadius: 44, style: .continuous)
                .strokeBorder(farg, lineWidth: 4)
                .opacity(blinkar && !lugn && tonad ? 0.25 : 1)
                .ignoresSafeArea()
                .allowsHitTesting(false)
                .onAppear {
                    guard blinkar else { return }
                    withAnimation(.easeInOut(duration: 0.6).repeatForever(autoreverses: true)) { tonad = true }
                }
        }
    }
}

extension View {
    func larmKant(_ farg: Color, blinkar: Bool = false) -> some View { modifier(LarmKant(farg: farg, blinkar: blinkar)) }

    /// 112 uppe till vänster. Öppnar "Om något händer" (Ring 112 + larmplatsen), samma skärm från alla lägen.
    func nodHorn() -> some View {
        toolbar {
            ToolbarItem(placement: .topBarLeading) {
                NavigationLink { NodVy() } label: {
                    Text("112").font(Typ.meta.weight(.bold)).foregroundStyle(Farg.rod)
                }
                .accessibilityLabel("Om något händer. Ring 112.")
            }
        }
    }
}

/// Dra hela vägen för att göra något. Fyllningen blir grön medan man drar; släpper man innan slutet glider knoppen tillbaka.
/// Hela vägen: helgrönt, en kort vibration, sedan händer det.
struct DraReglage: View {
    let text: String
    let klart: String
    let gor: () -> Void

    @State private var x: CGFloat = 0
    @State private var fardig = false
    @Environment(\.isEnabled) private var aktiv

    private let hojd: CGFloat = 48
    private let knopp: CGFloat = 40
    private let luft: CGFloat = 4
    /// Hur långt man måste dra (andel av vägen) för att det ska räknas.
    private static let RAKNAS = 0.9

    var body: some View {
        GeometryReader { g in
            let vag = max(1, g.size.width - knopp - 2 * luft)
            let andel = min(1, x / vag)
            ZStack(alignment: .leading) {
                RoundedRectangle(cornerRadius: Radie.knapp, style: .continuous)
                    .fill(fardig ? Farg.gron : Farg.fyllning)
                RoundedRectangle(cornerRadius: Radie.knapp, style: .continuous)
                    .fill(Farg.gron.opacity(0.55))
                    .frame(width: fardig ? g.size.width : x + knopp + 2 * luft)
                Text(fardig ? klart : text)
                    .font(Typ.listtitel)
                    .foregroundStyle(fardig ? Color.black : Farg.text.opacity(0.75 * (1 - andel)))
                    .lineLimit(1).minimumScaleFactor(0.7)
                    .frame(maxWidth: .infinity)
                    .padding(.leading, fardig ? 0 : knopp + luft)
                    .padding(.trailing, fardig ? knopp + luft : 0)
                RoundedRectangle(cornerRadius: Radie.rad, style: .continuous)
                    .fill(.white)
                    .frame(width: knopp, height: knopp)
                    .overlay {
                        Image(systemName: fardig ? "checkmark" : "chevron.right")
                            .font(Typ.listtitel)
                            .foregroundStyle(fardig ? Farg.gron : Color.black)
                    }
                    .offset(x: luft + (fardig ? vag : x))
            }
            .contentShape(Rectangle())
            .highPriorityGesture(
                DragGesture(minimumDistance: 2)
                    .onChanged { v in
                        guard !fardig else { return }
                        x = min(vag, max(0, v.translation.width))
                    }
                    .onEnded { _ in
                        guard !fardig else { return }
                        if x >= vag * Self.RAKNAS { klar() } else {
                            withAnimation(.timingCurve(0.2, 0, 0, 1, duration: 0.25)) { x = 0 }
                        }
                    }
            )
        }
        .frame(height: hojd)
        .opacity(aktiv ? 1 : 0.4)
        .allowsHitTesting(aktiv)
        .accessibilityElement()
        .accessibilityLabel(text)
        .accessibilityHint("Dra åt höger")
        .accessibilityAddTraits(.isButton)
        .accessibilityAction { klar() }
    }

    private func klar() {
        withAnimation(.timingCurve(0.2, 0, 0, 1, duration: 0.15)) { fardig = true }
        WKInterfaceDevice.current().play(.success)
        gor()
        // Står skärmen kvar (ingen täckning, svaret köas) blir reglaget som vanligt igen.
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            fardig = false
            x = 0
        }
    }
}
