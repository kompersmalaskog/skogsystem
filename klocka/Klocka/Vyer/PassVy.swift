// Ute. Två lägen:
//  - Vakten är igång (borta från maskinen, farligt jobb, motorsåg): vad som pågår, "Tyst så länge du rör dig", Klar.
//  - Annars: Hem senast stort, Motorsåg och Farligt jobb, sist Jag är hemma (som iPhone-appen normalt sköter själv).
// Läget kommer från servern; färgen förstärker bara ordet.
import SwiftUI

struct PassVy: View {
    @EnvironmentObject var modell: Modell
    @EnvironmentObject var vakt: Vakt
    let pass: PassSvar
    @State private var fragaHemma = false

    private var vaktOrsak: KontrollOrsak? { vakt.orsak ?? pass.kontroll_orsak }

    var body: some View {
        ScrollView {
            VStack(spacing: Avstand.s) {
                status
                if let o = vaktOrsak, vakt.igang || pass.kontroll_orsak != nil {
                    vaktLage(o)
                } else {
                    vanligt
                }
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

    @ViewBuilder private var status: some View {
        if case .svar = modell.vantande {
            StatusRad(farg: Farg.orange, text: "Inte skickat än. Ingen täckning, försöker igen.")
        } else if let fel = modell.fel {
            StatusRad(farg: Farg.orange, text: fel)
        }
        switch pass.lage {
        case .larm:
            StatusRad(farg: Farg.rod, text: "Larmet har gått. Tryck om du är ok.")
        case .sen:
            StatusRad(farg: Farg.orange, text: "Svara nu. Larmet går \(Klocka.text(pass.larm_tid))")
        default:
            EmptyView()
        }
    }

    private func namn(_ o: KontrollOrsak) -> String {
        switch o {
        case .motorsag: "Motorsåg"
        case .riskjobb: "Farligt jobb"
        case .borta: "Borta från maskinen"
        }
    }

    // Högst EN primär per skärm: "Jag är ok" när larmet gått, annars "Klar".
    @ViewBuilder private func vaktLage(_ o: KontrollOrsak) -> some View {
        Text(namn(o)).font(Typ.rubrik).foregroundStyle(Farg.text)
        Text("Klockan är tyst så länge du rör dig.")
            .font(Typ.meta).foregroundStyle(Farg.text2).multilineTextAlignment(.center)
        if pass.lage == .larm {
            Button { vakt.alltBra() } label: { Text("Jag är ok") }
                .knapp(.primar)
        }
        if o != .borta {
            Button {
                Task { await modell.klar() }
            } label: {
                Text("Klar")
            }
            .knapp(pass.lage == .larm ? .sekundar : .primar)
            .disabled(modell.arbetar)
        }
        Button { vakt.harSallskap() } label: { Text("Har sällskap") }
            .knapp(.sekundar)
    }

    // Ingen primär här: inget av valen är skärmens självklara handling. Hem senast är skärmens tal.
    @ViewBuilder private var vanligt: some View {
        Text(pass.kalla == "maskin" ? "Hem senast (räknas själv)" : "Hem senast").font(Typ.meta).foregroundStyle(Farg.text2)
        Text(Klocka.text(pass.hem_senast))
            .font(Typ.tal)
            .foregroundStyle(Farg.text)
        Button {
            Task { await modell.borjaJobb(.motorsag) }
        } label: {
            Text("Motorsåg")
        }
        .knapp(.sekundar)
        .disabled(modell.arbetar)
        Button {
            Task { await modell.borjaJobb(.riskjobb) }
        } label: {
            Text("Farligt jobb")
        }
        .knapp(.sekundar)
        .disabled(modell.arbetar)
        Button { fragaHemma = true } label: { Text("Jag är hemma") }
            .knapp(.sekundar)
            .disabled(modell.arbetar)
        Button { Task { await modell.svara(.forlang) } } label: { Text("+1 timme") }
            .knapp(.tertiar)
            .disabled(modell.arbetar)
    }
}
