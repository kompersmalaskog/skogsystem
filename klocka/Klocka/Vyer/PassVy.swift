// Ute. Två lägen:
//  - Vakten är igång (borta från maskinen, farligt jobb, motorsåg): vad som pågår, "Tyst så länge du rör dig", Klar.
//  - Annars: Hem senast stort och EN knapp, Farligt jobb (motorsåg ingår). Hemma och +1 timme finns i påminnelsen.
// Läget kommer från servern; färgen förstärker bara ordet.
import SwiftUI

struct PassVy: View {
    @EnvironmentObject var modell: Modell
    @EnvironmentObject var vakt: Vakt
    let pass: PassSvar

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
                NodLank()
            }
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

    // Inget att trycka i vanliga fall: Hem senast följer maskinen och bilen, hemma märks av telefonen.
    // Påminnelsen före Hem senast har Jag är hemma och +1 timme, så de behövs inte här.
    @ViewBuilder private var vanligt: some View {
        // Sen eller larm: skärmens enda primära knapp. Ett svar avblåser larmet (servern meddelar dem som fick det).
        if pass.lage == .larm || pass.lage == .sen {
            Button {
                Task { await modell.svara(pass.lage == .larm ? .allt_bra : .forlang) }
            } label: {
                Text("Jag är ok")
            }
            .knapp(.primar)
            .disabled(modell.arbetar)
        }
        Text("Hem senast").font(Typ.meta).foregroundStyle(Farg.text2)
        Text(Klocka.text(pass.hem_senast))
            .font(Typ.tal)
            .foregroundStyle(Farg.text)
        Text("Flyttas själv").font(Typ.meta).foregroundStyle(Farg.text2)
            .padding(.bottom, Avstand.s)
        // Motorsåg och andra farliga moment: EN knapp. Klockan frågar bara om du blir helt stilla.
        Button {
            Task { await modell.borjaJobb(.riskjobb) }
        } label: {
            Text("Farligt jobb")
        }
        .knapp(.sekundar)
        .disabled(modell.arbetar)
    }
}
