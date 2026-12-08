// iPhone-appen har EN skärm: svaret på "Sköter appen sig själv?" — läget överst, sedan de tre saker som måste stämma för att
// det ska gå automatiskt (plats Alltid, klockan, hembasen), var och en med vad man gör om den inte stämmer.
import SwiftUI
import CoreLocation
import WatchConnectivity

struct TelefonVy: View {
    @EnvironmentObject var modell: TelefonModell

    var body: some View {
        if modell.kopplad { HemVy() } else { KopplaTelefonVy() }
    }
}

struct KopplaTelefonVy: View {
    @EnvironmentObject var modell: TelefonModell
    @State private var kod = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Koppla telefonen").font(.largeTitle.bold())
            Text("Öppna Säker hemkomst i Skogsystem och tryck Koppla klockan. Skriv siffrorna här. Klockan kopplas samtidigt.")
                .foregroundStyle(.secondary)
            TextField("Sex siffror", text: $kod)
                .keyboardType(.numberPad)
                .textContentType(.oneTimeCode)
                .font(.title.monospacedDigit())
                .padding(12)
                .background(.quaternary, in: RoundedRectangle(cornerRadius: 12))
                .onChange(of: kod) { _, ny in kod = String(ny.filter(\.isNumber).prefix(6)) }
            if let fel = modell.fel { Text(fel).foregroundStyle(.orange) }
            Button {
                Task { await modell.koppla(kod: kod) }
            } label: {
                Text(modell.arbetar ? "Kopplar …" : "Koppla").font(.headline).frame(maxWidth: .infinity, minHeight: 50)
            }
            .buttonStyle(.borderedProminent)
            .disabled(kod.count != 6 || modell.arbetar)
            Spacer()
        }
        .padding(24)
    }
}

struct HemVy: View {
    @EnvironmentObject var modell: TelefonModell
    @State private var fragaHemma = false

    private var rubrik: String {
        guard let p = modell.pass else { return "Inget pass i dag" }
        switch p.lage {
        case .larm: return "Larmet har gått"
        case .sen: return "Du skulle vara hemma"
        case .hemma: return "Hemma"
        case .ute:
            switch p.kontroll_orsak {
            case .motorsag: return "Motorsåg"
            case .riskjobb: return "Farligt jobb"
            case .borta: return "Borta från maskinen"
            case nil: return p.kalla == "maskin" ? "I maskinen" : "Ute"
            }
        }
    }

    private var under: String {
        guard let p = modell.pass else { return "Passet startar av sig självt när maskinen börjar köra." }
        if p.lage == .larm { return "Tryck Jag är ok om du mår bra." }
        if p.kontroll_orsak != nil { return "Klockan är tyst så länge du rör dig." }
        return "Hem senast \(Klocka.text(p.hem_senast))"
    }

    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 6) {
                    Text(rubrik).font(.largeTitle.bold())
                        .foregroundStyle(modell.pass?.lage == .larm ? .red : .primary)
                    Text(under).foregroundStyle(.secondary)
                    if let fel = modell.fel { Text(fel).foregroundStyle(.orange) }
                }
                .padding(.vertical, 8)
                if let p = modell.pass {
                    if p.lage == .larm {
                        Button("Jag är ok") { Task { await modell.svara(.allt_bra) } }.font(.headline)
                    }
                    Button("Jag är hemma") { fragaHemma = true }
                    Button("+1 timme") { Task { await modell.svara(.forlang) } }
                }
            }
            Section("Sköter sig själv") {
                rad("Plats: Alltid", ok: modell.platsLov == .authorizedAlways,
                    annars: "Behövs för att märka när du kommer hem. Tryck här och välj Plats → Alltid.") {
                    if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                }
                rad("Klockan", ok: WCSession.isSupported() && WCSession.default.isPaired && WCSession.default.isWatchAppInstalled,
                    annars: "Installera Hemkomst på klockan (appen Watch → Tillgängliga appar).", tryck: nil)
                rad("Hembasen", ok: modell.laget?.hem != nil,
                    annars: "Din hemadress saknas i Skogsystem. Be arbetsledningen lägga in den.", tryck: nil)
            }
        }
        .confirmationDialog("Är du hemma?", isPresented: $fragaHemma, titleVisibility: .visible) {
            Button("Ja, jag är hemma") { Task { await modell.svara(.hemma); KlockLank.delad.stoppaVakt() } }
            Button("Nej", role: .cancel) {}
        } message: {
            Text("Larmet stängs av.")
        }
        .refreshable { await modell.uppdatera() }
    }

    @ViewBuilder
    private func rad(_ titel: String, ok: Bool, annars: String, tryck: (() -> Void)?) -> some View {
        let innehall = HStack(alignment: .top, spacing: 12) {
            Image(systemName: ok ? "checkmark.circle.fill" : "exclamationmark.circle.fill")
                .foregroundStyle(ok ? .green : .orange)
            VStack(alignment: .leading, spacing: 2) {
                Text(titel)
                if !ok { Text(annars).font(.footnote).foregroundStyle(.secondary) }
            }
        }
        if let tryck, !ok { Button(action: tryck) { innehall }.buttonStyle(.plain) } else { innehall }
    }
}
