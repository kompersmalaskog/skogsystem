// Farligt väder: EN skärm, ett ord, en knapp. Färgen förstärker bara ordet (rött i solljus är brunt).
//  - Risk för åska: röd kant (står still — det är en prognos, inte ett larm; blinkande rött är för fara här och nu).
//  - Hård vind: orange kant.  - Blåsigt idag: ingen kant, bara en upplysning när Farligt jobb startar.
// Inga råd ("gå till bilen"): appens regel för väder är att säga läget, inte vad man ska göra (VaderKortHytt).
import SwiftUI

struct VaderVy: View {
    @EnvironmentObject var vader: VaderLank
    let v: FarligtVaderSvar

    var body: some View {
        switch v.lage {
        case .aska: innehall.larmKant(Farg.rod)
        case .hard_vind: innehall.larmKant(Farg.orange)
        default: innehall
        }
    }

    private var titel: String {
        switch v.lage { case .aska: "Risk för åska"; case .hard_vind: "Hård vind"; default: "Blåsigt idag" }
    }

    private var rad1: String {
        switch v.lage {
        case .aska: return "Enligt prognosen · från \(v.fran ?? "nu")"
        case .hard_vind: return "Byar \(v.byarNu ?? 0) m/s nu"
        default: return "Byar \(v.byarMax ?? 0) m/s"
        }
    }

    private var rad2: String? {
        switch v.lage {
        case .aska: return nil
        case .hard_vind:
            if let m = v.byarMax, let n = v.byarNu, m > n { return "Upp till \(m) m/s · till \(v.till ?? "")" }
            return v.till.map { "Till \($0)" }
        default: return v.fran.flatMap { f in v.till.map { "kl \(f)–\($0)" } }
        }
    }

    private var prick: Color {
        switch v.lage { case .aska: Farg.rod; case .hard_vind: Farg.orange; default: Farg.text3 }
    }

    private var innehall: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Avstand.s) {
                LageRubrik(farg: prick, text: titel)
                Text(rad1).font(Typ.text).foregroundStyle(Farg.text)
                if let r = rad2 { Text(r).font(Typ.meta).foregroundStyle(Farg.text2) }
                Button { vader.ok() } label: { Text("OK") }
                    .knapp(.primar)
                    .padding(.top, Avstand.s)
            }
        }
    }
}
