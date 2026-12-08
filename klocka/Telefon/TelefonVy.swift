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
        VStack(alignment: .leading, spacing: Avstand.l) {
            Text("Koppla telefonen").font(Typ.titel).foregroundStyle(Farg.text)
            Text("Öppna Säker hemkomst i Skogsystem och tryck Koppla klockan. Skriv siffrorna här. Klockan kopplas samtidigt.")
                .font(Typ.text).foregroundStyle(Farg.text2)
            TextField("Sex siffror", text: $kod)
                .keyboardType(.numberPad)
                .textContentType(.oneTimeCode)
                .font(Typ.tal)
                .foregroundStyle(Farg.text)
                .padding(Avstand.m)
                .background(Farg.kort, in: RoundedRectangle(cornerRadius: Radie.rad, style: .continuous))
                .onChange(of: kod) { _, ny in kod = String(ny.filter(\.isNumber).prefix(6)) }
            if let fel = modell.fel { StatusRad(farg: Farg.orange, text: fel) }
            Button {
                Task { await modell.koppla(kod: kod) }
            } label: {
                Text(modell.arbetar ? "Kopplar …" : "Koppla")
            }
            .knapp(.primar)
            .disabled(kod.count != 6 || modell.arbetar)
            Spacer()
        }
        .padding(.horizontal, Avstand.l)
        .padding(.top, Avstand.xl)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(Farg.bg)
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

    /// Färgen på pricken bredvid läget. Prick + ord, aldrig färgad rubrik.
    private var lageFarg: Color? {
        guard let p = modell.pass else { return nil }
        switch p.lage {
        case .larm: return Farg.rod
        case .sen: return Farg.orange
        case .hemma: return Farg.gron
        case .ute: return p.kontroll_orsak != nil ? Farg.orange : Farg.gron
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Avstand.xl) {
                // Svaret överst: läget i ord, sedan en rad under. Som Arbetsrapportens svarsrad.
                VStack(alignment: .leading, spacing: Avstand.s) {
                    HStack(alignment: .center, spacing: Avstand.m) {
                        if let f = lageFarg { Circle().fill(f).frame(width: 12, height: 12) }
                        Text(rubrik).font(Typ.titel).foregroundStyle(Farg.text)
                    }
                    Text(under).font(Typ.text).foregroundStyle(Farg.text2)
                    if let fel = modell.fel { StatusRad(farg: Farg.orange, text: fel) }
                }
                if let p = modell.pass {
                    // Högst EN primär: "Jag är ok" när larmet gått. Annars sekundär + tertiär.
                    VStack(spacing: Avstand.s) {
                        if p.lage == .larm {
                            Button("Jag är ok") { Task { await modell.svara(.allt_bra) } }.knapp(.primar)
                        }
                        Button("Jag är hemma") { fragaHemma = true }.knapp(.sekundar)
                        Button("+1 timme") { Task { await modell.svara(.forlang) } }.knapp(.tertiar)
                    }
                    .disabled(modell.arbetar)
                }
                VStack(alignment: .leading, spacing: Avstand.s) {
                    Etikett(text: "Sköter sig själv")
                        .padding(.horizontal, Avstand.l)
                    VStack(spacing: 0) {
                        rad("Plats: Alltid", ok: modell.platsLov == .authorizedAlways,
                            annars: "Behövs för att märka när du kommer hem. Tryck här och välj Plats → Alltid.") {
                            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                        }
                        Divider().overlay(Farg.linje).padding(.leading, Avstand.l)
                        rad("Klockan", ok: WCSession.isSupported() && WCSession.default.isPaired && WCSession.default.isWatchAppInstalled,
                            annars: "Installera Skogsystem på klockan (appen Watch → Tillgängliga appar).", tryck: nil)
                        Divider().overlay(Farg.linje).padding(.leading, Avstand.l)
                        rad("Hembasen", ok: modell.laget?.hem != nil,
                            annars: "Din hemadress saknas i Skogsystem. Be arbetsledningen lägga in den.", tryck: nil)
                    }
                    .background(Farg.kort, in: RoundedRectangle(cornerRadius: Radie.kort, style: .continuous))
                }
            }
            .padding(.horizontal, Avstand.l)
            .padding(.top, Avstand.xl)
            .padding(.bottom, Avstand.xxl)
        }
        .background(Farg.bg)
        .confirmationDialog("Är du hemma?", isPresented: $fragaHemma, titleVisibility: .visible) {
            Button("Ja, jag är hemma") { Task { await modell.svara(.hemma); KlockLank.delad.stoppaVakt() } }
            Button("Nej", role: .cancel) {}
        } message: {
            Text("Larmet stängs av.")
        }
        .refreshable { await modell.uppdatera() }
    }

    /// En rad i kortet: ord först, status som ikon bredvid. 44 pt minst, 16 in från kanten, 12 upp/ner.
    @ViewBuilder
    private func rad(_ titel: String, ok: Bool, annars: String, tryck: (() -> Void)?) -> some View {
        let innehall = HStack(alignment: .top, spacing: Avstand.m) {
            Image(systemName: ok ? "checkmark.circle.fill" : "exclamationmark.circle.fill")
                .font(Typ.text)
                .foregroundStyle(ok ? Farg.gron : Farg.orange)
            VStack(alignment: .leading, spacing: Avstand.xs) {
                Text(titel).font(Typ.listtitel).foregroundStyle(Farg.text)
                Text(ok ? "Klart" : annars).font(Typ.meta).foregroundStyle(Farg.text2)
            }
            Spacer(minLength: 0)
            if tryck != nil && !ok {
                Image(systemName: "chevron.right").font(Typ.meta).foregroundStyle(Farg.text3)
            }
        }
        .padding(.horizontal, Avstand.l)
        .padding(.vertical, Avstand.m)
        .frame(minHeight: 44)
        .contentShape(Rectangle())
        if let tryck, !ok { Button(action: tryck) { innehall }.buttonStyle(.plain) } else { innehall }
    }
}
