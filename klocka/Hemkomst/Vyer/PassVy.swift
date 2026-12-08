// Ute: tiden stort, läget i ord, och Jag är hemma. Läget kommer från servern; färgen förstärker bara ordet.
import SwiftUI

struct PassVy: View {
    @EnvironmentObject var modell: Modell
    let pass: PassSvar
    @State private var fragaHemma = false

    private var rubrik: (text: String, farg: Color) {
        switch pass.lage {
        case .ute: ("Hem senast", .secondary)
        case .sen: ("Svara nu. Larmet går \(Klocka.text(pass.larm_tid))", .orange)
        case .larm: ("Larmet har gått. Tryck om du är ok.", .red)
        case .hemma: ("Hemma", .secondary)
        }
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                Text(rubrik.text).font(.footnote).foregroundStyle(rubrik.farg).multilineTextAlignment(.center)
                Text(Klocka.text(pass.hem_senast))
                    .font(.system(size: 46, weight: .bold, design: .rounded))
                    .monospacedDigit()
                if case .svar = modell.vantande {
                    Text("Inte skickat än. Ingen täckning, försöker igen.")
                        .font(.footnote).foregroundStyle(.orange).multilineTextAlignment(.center)
                } else if let fel = modell.fel {
                    Text(fel).font(.footnote).foregroundStyle(.orange).multilineTextAlignment(.center)
                }
                Button {
                    fragaHemma = true
                } label: {
                    Text("Jag är hemma").font(.headline).frame(maxWidth: .infinity, minHeight: 44)
                }
                .buttonStyle(.borderedProminent)
                .tint(.green)
                .disabled(modell.arbetar)
                Button {
                    Task { await modell.svara(.forlang) }
                } label: {
                    Text("+1 timme").frame(maxWidth: .infinity)
                }
                .disabled(modell.arbetar)
            }
        }
        // Att avsluta stänger av larmet. Ett snett tryck får aldrig göra det, därför en fråga.
        .confirmationDialog("Är du hemma?", isPresented: $fragaHemma) {
            Button("Ja, jag är hemma") { Task { await modell.svara(.hemma) } }
            Button("Nej", role: .cancel) {}
        } message: {
            Text("Larmet stängs av.")
        }
    }
}
