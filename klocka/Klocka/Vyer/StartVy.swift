// Inget pass: "Larm av" med grå prick (ärligt: inget vaktar dig nu). Passet startar av sig självt när maskinen kör.
// EN vit knapp, Farligt jobb (startar vakten direkt). "Ute utan maskin" är reserven för dagar utan maskin (Hem senast om 4 timmar).
import SwiftUI

struct StartVy: View {
    @EnvironmentObject var modell: Modell

    static let UTAN_MASKIN_TIM = 4.0

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Avstand.s) {
                if case .gaUt = modell.vantande {
                    StatusRad(farg: Farg.orange, text: "Inte startat än. Ingen täckning, försöker igen.")
                } else if let fel = modell.fel {
                    StatusRad(farg: Farg.orange, text: fel)
                }
                LageRubrik(farg: Farg.text3, text: "Larm av")
                Text("Startar när maskinen kör").font(Typ.meta).foregroundStyle(Farg.text2)
                    .padding(.bottom, Avstand.m)
                Button { Task { await modell.borjaJobb(.riskjobb) } } label: { Text("Farligt jobb") }
                    .knapp(.primar)
                    .disabled(modell.arbetar)
                Button {
                    Task { await modell.gaUt(hemSenast: .now.addingTimeInterval(Self.UTAN_MASKIN_TIM * 3600)) }
                } label: {
                    Text(modell.arbetar ? "Startar …" : "Ute utan maskin")
                }
                .knapp(.tertiar)
                .disabled(modell.arbetar)
            }
        }
        .nodHorn()
    }
}
