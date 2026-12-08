// "Allt bra?" — kommer bara när föraren varit helt stilla i 3 minuter under vakten. En stor knapp. Efter 1 minut utan svar: larmet.
import SwiftUI

struct FragaVy: View {
    @EnvironmentObject var vakt: Vakt

    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                if vakt.tillstand == .larmat {
                    Text("Larmet är skickat").font(.headline).foregroundStyle(.red)
                    Text("Arbetsledningen ringer dig.").font(.footnote).multilineTextAlignment(.center)
                    Button {
                        vakt.alltBra()
                    } label: {
                        Text("Jag är ok").font(.headline).frame(maxWidth: .infinity, minHeight: 52)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.green)
                } else {
                    Text("Allt bra?").font(.system(size: 30, weight: .bold, design: .rounded))
                    Button {
                        vakt.alltBra()
                    } label: {
                        Text("Allt bra").font(.title3.bold()).frame(maxWidth: .infinity, minHeight: 64)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.green)
                    Button {
                        vakt.harSallskap()
                    } label: {
                        Text("Har sällskap").frame(maxWidth: .infinity)
                    }
                    Text("Svarar du inte går larmet om en minut.")
                        .font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }
            }
        }
    }
}
