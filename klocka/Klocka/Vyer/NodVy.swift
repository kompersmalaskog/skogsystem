// "Om något händer" (Martin 2026-12-08). Det enda man behöver i ett nödläge: 112 med ett tryck, och larmplatsen att läsa upp.
// Larmplatserna är sparade på klockan och syns utan täckning. 112 kräver nät, men vilken operatör som helst duger (ingen satellit i Sverige).
import SwiftUI

struct NodVy: View {
    @EnvironmentObject var modell: Modell

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Avstand.m) {
                // Skärmens enda primära knapp.
                Link(destination: URL(string: "tel:112")!) {
                    Text("Ring 112")
                }
                .knapp(.primar)

                if let nod = modell.nod, let forsta = nod.larmplatser.first {
                    Etikett(text: "Nödkoordinater")
                    VStack(alignment: .leading, spacing: Avstand.xs) {
                        Text(forsta.namn).font(Typ.listtitel).foregroundStyle(Farg.text)
                        if let a = forsta.avlagg { Text(a).font(Typ.meta).foregroundStyle(Farg.text2) }
                        // Stort och med fasta siffror: det här läses upp för 112.
                        Text(forsta.koordinat).font(Typ.text.monospacedDigit()).foregroundStyle(Farg.text)
                            .padding(.top, Avstand.xs)
                        if let m = forsta.avstand_m { Text(avstand(m)).font(Typ.meta).foregroundStyle(Farg.text2) }
                    }
                    if nod.larmplatser.count > 1 {
                        Etikett(text: "Fler nödkoordinater")
                        ForEach(nod.larmplatser.dropFirst()) { p in
                            VStack(alignment: .leading, spacing: Avstand.xs) {
                                Text(p.avlagg ?? p.namn).font(Typ.meta).foregroundStyle(Farg.text)
                                Text(p.koordinat).font(Typ.meta.monospacedDigit()).foregroundStyle(Farg.text2)
                            }
                        }
                    }
                    Text("Hämtad \(Klocka.text(nod.hamtad))").font(Typ.meta).foregroundStyle(Farg.text3)
                } else {
                    // Tomt tillstånd: säg varför och vad som fyller det.
                    Text(modell.nod == nil
                         ? "Nödkoordinaterna hämtas när klockan har täckning."
                         : "Inga nödkoordinater inom 5 km. Säg var du är till 112.")
                        .font(Typ.meta).foregroundStyle(Farg.text2)
                }
            }
        }
        .navigationTitle("Om något händer")
        .task { await modell.hamtaNod(tvinga: true) }
    }

    private func avstand(_ m: Int) -> String {
        m < 1000 ? "\(max(10, (m / 10) * 10)) m bort" : String(format: "%.1f km bort", Double(m) / 1000).replacingOccurrences(of: ".", with: ",")
    }
}

/// Länken längst ner på varje skärm. Grå och liten: den ska finnas, inte ta plats.
struct NodLank: View {
    var body: some View {
        NavigationLink { NodVy() } label: { Text("Om något händer") }
            .knapp(.tertiar)
    }
}
