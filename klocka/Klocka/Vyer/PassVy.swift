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
            VStack(spacing: 8) {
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
            Text("Inte skickat än. Ingen täckning, försöker igen.")
                .font(.footnote).foregroundStyle(.orange).multilineTextAlignment(.center)
        } else if let fel = modell.fel {
            Text(fel).font(.footnote).foregroundStyle(.orange).multilineTextAlignment(.center)
        }
        switch pass.lage {
        case .larm:
            Text("Larmet har gått. Tryck om du är ok.").font(.footnote).foregroundStyle(.red).multilineTextAlignment(.center)
        case .sen:
            Text("Svara nu. Larmet går \(Klocka.text(pass.larm_tid))").font(.footnote).foregroundStyle(.orange).multilineTextAlignment(.center)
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

    @ViewBuilder private func vaktLage(_ o: KontrollOrsak) -> some View {
        Text(namn(o)).font(.title3.bold())
        Text("Klockan är tyst så länge du rör dig.")
            .font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
        if pass.lage == .larm {
            Button { vakt.alltBra() } label: {
                Text("Jag är ok").font(.headline).frame(maxWidth: .infinity, minHeight: 52)
            }
            .buttonStyle(.borderedProminent).tint(.green)
        }
        if o != .borta {
            Button {
                Task { await modell.klar() }
            } label: {
                Text("Klar").font(.headline).frame(maxWidth: .infinity, minHeight: 52)
            }
            .buttonStyle(.borderedProminent)
            .disabled(modell.arbetar)
        }
        Button { vakt.harSallskap() } label: {
            Text("Har sällskap").frame(maxWidth: .infinity)
        }
    }

    @ViewBuilder private var vanligt: some View {
        Text(pass.kalla == "maskin" ? "Hem senast (räknas själv)" : "Hem senast").font(.footnote).foregroundStyle(.secondary)
        Text(Klocka.text(pass.hem_senast))
            .font(.system(size: 40, weight: .bold, design: .rounded))
            .monospacedDigit()
        Button {
            Task { await modell.borjaJobb(.motorsag) }
        } label: {
            Text("Motorsåg").font(.headline).frame(maxWidth: .infinity, minHeight: 52)
        }
        .buttonStyle(.borderedProminent)
        .tint(.orange)
        .disabled(modell.arbetar)
        Button {
            Task { await modell.borjaJobb(.riskjobb) }
        } label: {
            Text("Farligt jobb").frame(maxWidth: .infinity, minHeight: 44)
        }
        .disabled(modell.arbetar)
        Divider().padding(.vertical, 4)
        Button { fragaHemma = true } label: {
            Text("Jag är hemma").frame(maxWidth: .infinity)
        }
        .tint(.green)
        .disabled(modell.arbetar)
        Button { Task { await modell.svara(.forlang) } } label: {
            Text("+1 timme").frame(maxWidth: .infinity)
        }
        .disabled(modell.arbetar)
    }
}
