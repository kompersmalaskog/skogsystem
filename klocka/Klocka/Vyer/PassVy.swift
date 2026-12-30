// Ute. Läget kommer från servern; färgen förstärker bara ordet.
//  - Larmet har gått (servern): röd blinkande kant, "Larm skickat", Jag är ok (ett tryck).
//  - Sen (Hem senast har passerat): orange kant, "Svara nu", Jag är ok (ett tryck).
//  - Klockan av handleden under vakten: orange kant, "Sätt på klockan". Ingen knapp — det enda som hjälper är att sätta på den.
//  - En maskin inom 70 m under Farligt jobb: röd blinkande kant och "Maskinen 45 m" överst (HuggarLank).
//  - Farligt jobb / motorsåg / borta från maskinen: "Larm på" (grön prick), DRA för Klar, Har sällskap.
//  - Annars: "Ute till" + tiden, Farligt jobb (vit) och DRA för Jag är hemma.
import SwiftUI

struct PassVy: View {
    @EnvironmentObject var modell: Modell
    @EnvironmentObject var vakt: Vakt
    @EnvironmentObject var huggar: HuggarLank
    let pass: PassSvar

    private var vaktOrsak: KontrollOrsak? { vakt.orsak ?? pass.kontroll_orsak }

    var body: some View {
        Group {
            switch pass.lage {
            case .larm:
                larm.larmKant(Farg.rod, blinkar: true)
            case .sen:
                sen.larmKant(Farg.orange)
            default:
                if vakt.igang && vakt.avHandleden {
                    avHandleden.larmKant(Farg.orange)
                } else if let o = vaktOrsak, vakt.igang || pass.kontroll_orsak != nil {
                    if huggar.nara != nil {
                        vaktLage(o).larmKant(Farg.rod, blinkar: true)
                    } else {
                        vaktLage(o)
                    }
                } else {
                    vanligt
                }
            }
        }
        .nodHorn()
    }

    @ViewBuilder private var status: some View {
        if case .svar = modell.vantande {
            StatusRad(farg: Farg.orange, text: "Inte skickat än. Ingen täckning, försöker igen.")
        } else if let fel = modell.fel {
            StatusRad(farg: Farg.orange, text: fel)
        }
    }

    private var larm: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Avstand.s) {
                status
                LageRubrik(farg: Farg.rod, text: "Larm skickat", stor: false)
                Text("Arbetsledningen har fått det.").font(Typ.meta).foregroundStyle(Farg.text2)
                    .padding(.bottom, Avstand.s)
                Button { Task { await modell.svara(.allt_bra) } } label: { Text("Jag är ok") }
                    .knapp(.primar)
                    .disabled(modell.arbetar)
            }
        }
    }

    private var sen: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Avstand.s) {
                status
                LageRubrik(farg: Farg.orange, text: "Svara nu")
                Text("Larmet går \(Klocka.text(pass.larm_tid))").font(Typ.meta).foregroundStyle(Farg.text2)
                    .padding(.bottom, Avstand.s)
                Button { Task { await modell.svara(.forlang) } } label: { Text("Jag är ok") }
                    .knapp(.primar)
                    .disabled(modell.arbetar)
                DraReglage(text: "Jag är hemma", klart: "Hemma") { Task { await modell.svara(.hemma) } }
                    .disabled(modell.arbetar)
            }
        }
    }

    private var avHandleden: some View {
        VStack(spacing: Avstand.s) {
            Text("Sätt på klockan").font(Typ.titel).foregroundStyle(Farg.text)
                .multilineTextAlignment(.center).minimumScaleFactor(0.7)
            Text("Vakten ser dig inte").font(Typ.meta).foregroundStyle(Farg.text2)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .accessibilityElement(children: .combine)
    }

    private func namn(_ o: KontrollOrsak) -> String {
        switch o {
        case .motorsag: "Motorsåg"
        case .riskjobb: "Farligt jobb"
        case .borta: "Borta från maskinen"
        }
    }

    private func vaktLage(_ o: KontrollOrsak) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Avstand.s) {
                status
                if let m = huggar.nara {
                    // Huggaren i maskinen: en maskin är inom 70 m. Går före allt annat på skärmen.
                    LageRubrik(farg: Farg.rod, text: "Maskinen \(max(5, Int((Double(m.avstand_m) / 5).rounded()) * 5)) m")
                    Text(m.namn).font(Typ.meta).foregroundStyle(Farg.text2)
                        .padding(.bottom, Avstand.s)
                }
                // "Larm på" bara när servern vet om vakten — annars får ingen larmet (köat tryck, ingen täckning).
                if pass.kontroll_orsak != nil {
                    LageRubrik(farg: Farg.gron, text: "Larm på", stor: huggar.nara == nil)
                } else {
                    LageRubrik(farg: Farg.orange, text: "Startar larmet …", stor: huggar.nara == nil)
                }
                Text(vakt.paIgen ? "Vakten ser dig igen" : (vakt.startad.map { "\(namn(o)) · sedan \(Klocka.text($0))" } ?? namn(o)))
                    .font(Typ.meta).foregroundStyle(Farg.text2)
                    .padding(.bottom, Avstand.s)
                // Borta från maskinen slutar av sig självt när föraren är tillbaka, därför ingen Klar där.
                if o != .borta {
                    DraReglage(text: "Klar", klart: "Klar") { Task { await modell.klar() } }
                        .disabled(modell.arbetar)
                }
                Button { vakt.harSallskap() } label: { Text("Har sällskap") }
                    .knapp(.sekundar)
            }
        }
    }

    // Inget att trycka i vanliga fall: Ute till följer maskinen och bilen, hemma märks av telefonen.
    private var vanligt: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Avstand.s) {
                status
                Etikett(text: "Ute till")
                Text(Klocka.text(pass.hem_senast)).font(Typ.tal).foregroundStyle(Farg.text)
                    .padding(.bottom, Avstand.s)
                Button { Task { await modell.borjaJobb(.riskjobb) } } label: { Text("Farligt jobb") }
                    .knapp(.primar)
                    .disabled(modell.arbetar)
                DraReglage(text: "Jag är hemma", klart: "Hemma") { Task { await modell.svara(.hemma) } }
                    .disabled(modell.arbetar)
            }
        }
    }
}
