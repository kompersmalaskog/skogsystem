// "Allt bra?" — kommer bara när föraren varit helt stilla i 3 minuter under vakten. Orange kant (står still), nedräkning, EN stor knapp.
// Rör sig föraren 10 s räknas det som Allt bra. Efter 1 minut utan tryck eller rörelse: larmet → röd blinkande kant.
import SwiftUI

struct FragaVy: View {
    @EnvironmentObject var vakt: Vakt
    @EnvironmentObject var modell: Modell

    var body: some View {
        switch vakt.tillstand {
        case .larmat:
            larmat.larmKant(Farg.rod, blinkar: true)
        case .fragar(let sedan):
            fraga(sedan).larmKant(Farg.orange)
        default:
            EmptyView()
        }
    }

    /// Ett larm som väntar på täckning sägs ärligt: det är inte skickat förrän det kommit fram.
    private var skickas: Bool {
        if case .svar(.larm) = modell.vantande { return true }
        return false
    }

    private var larmat: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Avstand.s) {
                LageRubrik(farg: Farg.rod, text: skickas ? "Skickar larmet …" : "Larm skickat", stor: false)
                Text(skickas ? "Ingen täckning. Försöker igen." : "Arbetsledningen har fått det.")
                    .font(Typ.meta).foregroundStyle(Farg.text2)
                    .padding(.bottom, Avstand.s)
                Button { vakt.alltBra() } label: { Text("Jag är ok") }
                    .knapp(.primar)
                Link(destination: URL(string: "tel:112")!) {
                    Text("Ring 112").font(Typ.listtitel).foregroundStyle(Farg.rod)
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
                .buttonStyle(.plain)
            }
        }
    }

    private func fraga(_ sedan: Date) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Avstand.s) {
                LageRubrik(farg: Farg.orange, text: "Allt bra?")
                TimelineView(.periodic(from: .now, by: 1)) { ctx in
                    let kvar = max(0, Int((Vakt.SVAR_SEK - ctx.date.timeIntervalSince(sedan)).rounded(.up)))
                    Text(String(format: "%d:%02d", kvar / 60, kvar % 60))
                        .font(Typ.tal).foregroundStyle(Farg.text)
                        .accessibilityLabel("Larmet går om \(kvar) sekunder")
                }
                .padding(.bottom, Avstand.s)
                // Skärmens enda knapp, extra hög: den ska träffas utan att titta.
                Button { vakt.alltBra() } label: { Text("Allt bra").frame(minHeight: 64) }
                    .knapp(.primar)
            }
        }
        .nodHorn()
    }
}
