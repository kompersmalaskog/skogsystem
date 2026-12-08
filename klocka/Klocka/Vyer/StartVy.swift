// Inget pass: säger att det startar själv. Reserv: "Jag går ut" (EN tid, liten grå knapp). Tiden ändras med kronan i kvartssteg. Klockan minns förra klockslaget.
import SwiftUI

struct StartVy: View {
    @EnvironmentObject var modell: Modell
    @AppStorage("senastMinut") private var senastMinut: Int = 17 * 60
    @State private var steg: Double = 0
    @State private var bas: Date = StartVy.forslag(minut: 17 * 60)

    private static let kvart: TimeInterval = 15 * 60

    /// Förra klockslaget i dag; har det redan passerat (eller är för nära) blir det en timme från nu, avrundat uppåt till kvart.
    static func forslag(minut: Int, nu: Date = .now) -> Date {
        let kal = Calendar.current
        let idag = kal.startOfDay(for: nu).addingTimeInterval(TimeInterval(minut * 60))
        if idag > nu.addingTimeInterval(kvart) { return idag }
        let enTimme = nu.addingTimeInterval(3600)
        return Date(timeIntervalSince1970: (enTimme.timeIntervalSince1970 / kvart).rounded(.up) * kvart)
    }

    private var hemSenast: Date { bas.addingTimeInterval(steg * Self.kvart) }

    /// Kronan går från 15 min fram till 16 h fram (samma gränser som servern, lib/hemkomst/regler.ts).
    private var minSteg: Double { ceil((Date.now.addingTimeInterval(Self.kvart).timeIntervalSince(bas)) / Self.kvart) }
    private var maxSteg: Double { floor((Date.now.addingTimeInterval(16 * 3600).timeIntervalSince(bas)) / Self.kvart) }

    var body: some View {
        VStack(spacing: Avstand.s) {
            if case .gaUt = modell.vantande {
                StatusRad(farg: Farg.orange, text: "Inte startat än. Ingen täckning, försöker igen. Larmet fungerar inte förrän det är skickat.")
            } else if let fel = modell.fel {
                StatusRad(farg: Farg.orange, text: fel)
            }
            // Normalt trycker ingen här: passet startar av sig självt när maskinen kör (Martin 2026-12-08: "trycka så lite som möjligt").
            Text("Startar själv när maskinen kör").font(Typ.listtitel).foregroundStyle(Farg.text).multilineTextAlignment(.center)
            Text("Annars: välj Hem senast").font(Typ.meta).foregroundStyle(Farg.text2)
            Text(Klocka.text(hemSenast))
                .font(Typ.tal)
                .foregroundStyle(Farg.text)
                .focusable()
                .digitalCrownRotation($steg, from: min(minSteg, maxSteg), through: maxSteg, by: 1,
                                      sensitivity: .low, isContinuous: false, isHapticFeedbackEnabled: true)
                .accessibilityLabel("Hem senast \(Klocka.text(hemSenast)). Vrid på kronan för att ändra.")
            Button {
                let kal = Calendar.current
                senastMinut = kal.component(.hour, from: hemSenast) * 60 + kal.component(.minute, from: hemSenast)
                Task { await modell.gaUt(hemSenast: hemSenast) }
            } label: {
                Text(modell.arbetar ? "Startar …" : "Jag går ut")
            }
            .knapp(.tertiar)
            .disabled(modell.arbetar)
            // Motorsåg utan pass (ingen maskin i dag): servern startar ett pass med Hem senast om 4 timmar.
            Button {
                Task { await modell.borjaJobb(.motorsag) }
            } label: {
                Text("Motorsåg")
            }
            .knapp(.sekundar)
            .disabled(modell.arbetar)
        }
        .onAppear {
            bas = Self.forslag(minut: senastMinut)
            steg = 0
        }
    }
}
