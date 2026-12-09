// Inget pass. Normalt trycker ingen här: passet startar av sig självt när maskinen kör (Martin 2026-12-08: "trycka så lite som möjligt").
// Reserv för dagar utan maskin: Farligt jobb (vakten direkt) och Jag går ut (Hem senast om 4 timmar; bilen och hemmet sköter resten).
import SwiftUI

struct StartVy: View {
    @EnvironmentObject var modell: Modell

    static let UTAN_MASKIN_TIM = 4.0

    var body: some View {
        ScrollView {
            VStack(spacing: Avstand.s) {
                if case .gaUt = modell.vantande {
                    StatusRad(farg: Farg.orange, text: "Inte startat än. Ingen täckning, försöker igen.")
                } else if let fel = modell.fel {
                    StatusRad(farg: Farg.orange, text: fel)
                }
                Text("Startar själv när maskinen kör")
                    .font(Typ.listtitel).foregroundStyle(Farg.text).multilineTextAlignment(.center)
                    .padding(.vertical, Avstand.s)
                Button { Task { await modell.borjaJobb(.riskjobb) } } label: { Text("Farligt jobb") }
                    .knapp(.sekundar)
                    .disabled(modell.arbetar)
                Button {
                    Task { await modell.gaUt(hemSenast: .now.addingTimeInterval(Self.UTAN_MASKIN_TIM * 3600)) }
                } label: {
                    Text(modell.arbetar ? "Startar …" : "Jag går ut utan maskin")
                }
                .knapp(.tertiar)
                .disabled(modell.arbetar)
                NodLank()
            }
        }
    }
}
