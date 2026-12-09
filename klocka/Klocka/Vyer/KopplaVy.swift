// Görs en gång: sex siffror från Säker hemkomst i Skogsystem.
import SwiftUI

struct KopplaVy: View {
    @EnvironmentObject var modell: Modell
    @State private var kod = ""

    private var giltig: Bool { kod.count == 6 && kod.allSatisfy(\.isNumber) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Avstand.m) {
                Text("Koppla klockan").font(Typ.rubrik).foregroundStyle(Farg.text)
                Text("Öppna Säker hemkomst i Skogsystem och tryck Koppla klockan.")
                    .font(Typ.meta).foregroundStyle(Farg.text2)
                TextField("Sex siffror", text: $kod)
                    .onChange(of: kod) { ny in kod = String(ny.filter(\.isNumber).prefix(6)) }
                if let fel = modell.fel {
                    StatusRad(farg: Farg.orange, text: fel)
                }
                Button {
                    Task { await modell.koppla(kod: kod) }
                } label: {
                    Text(modell.arbetar ? "Kopplar …" : "Koppla")
                }
                .knapp(.primar)
                .disabled(!giltig || modell.arbetar)
            }
        }
    }
}
