// Görs en gång: sex siffror från Säker hemkomst i Skogsystem.
import SwiftUI

struct KopplaVy: View {
    @EnvironmentObject var modell: Modell
    @State private var kod = ""

    private var giltig: Bool { kod.count == 6 && kod.allSatisfy(\.isNumber) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                Text("Koppla klockan").font(.headline)
                Text("Öppna Säker hemkomst i Skogsystem och tryck Koppla klockan.")
                    .font(.footnote).foregroundStyle(.secondary)
                TextField("Sex siffror", text: $kod)
                    .onChange(of: kod) { ny in kod = String(ny.filter(\.isNumber).prefix(6)) }
                if let fel = modell.fel {
                    Text(fel).font(.footnote).foregroundStyle(.orange)
                }
                Button {
                    Task { await modell.koppla(kod: kod) }
                } label: {
                    Text(modell.arbetar ? "Kopplar …" : "Koppla").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .disabled(!giltig || modell.arbetar)
            }
        }
    }
}
