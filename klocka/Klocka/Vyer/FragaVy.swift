// "Allt bra?" — kommer bara när föraren varit helt stilla i 3 minuter under vakten. En stor knapp. Rör sig föraren 10 s räknas det som Allt bra. Efter 1 minut utan tryck eller rörelse: larmet.
import SwiftUI

struct FragaVy: View {
    @EnvironmentObject var vakt: Vakt

    var body: some View {
        ScrollView {
            VStack(spacing: Avstand.s) {
                if vakt.tillstand == .larmat {
                    StatusRad(farg: Farg.rod, text: "Larmet är skickat")
                    Text("Arbetsledningen ringer dig.").font(Typ.text).foregroundStyle(Farg.text)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Button {
                        vakt.alltBra()
                    } label: {
                        Text("Jag är ok")
                    }
                    .knapp(.primar)
                    NodLank()
                } else {
                    Text("Allt bra?").font(Typ.titel).foregroundStyle(Farg.text)
                    // Skärmens enda primära knapp, extra hög: den ska träffas utan att titta.
                    Button {
                        vakt.alltBra()
                    } label: {
                        Text("Allt bra").frame(minHeight: 64)
                    }
                    .knapp(.primar)
                    Button {
                        vakt.harSallskap()
                    } label: {
                        Text("Har sällskap")
                    }
                    .knapp(.sekundar)
                    Text("Svarar du inte går larmet om en minut.")
                        .font(Typ.meta).foregroundStyle(Farg.text2).multilineTextAlignment(.center)
                }
            }
        }
    }
}
