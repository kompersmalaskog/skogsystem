// Klockans hela tillstånd. Servern bestämmer läget; klockan visar det och säger ärligt när något inte kommit fram.
import Foundation
import SwiftUI
import WatchKit

/// Ett tryck som inte kom fram (ingen täckning). Sparas, och skickas igen var 15:e sekund och när appen öppnas.
enum Vantande: Codable, Equatable {
    case gaUt(Date)
    case svar(Handling)
}

@MainActor
final class Modell: ObservableObject {
    /// EN modell för hela appen: Action-knappen (ActionKnapp.swift) kan starta appen och behöver samma vakt som skärmen.
    static let delad = Modell()

    @Published private(set) var kopplad: Bool
    @Published private(set) var laget: Laget?
    @Published private(set) var vantande: Vantande?
    @Published private(set) var arbetar = false
    @Published var fel: String?
    /// Har vi någon gång fått svar från servern sedan appen startade? Innan dess visas inget läge (aldrig en gissning).
    @Published private(set) var last = false
    /// "Om något händer": senast hämtade larmplatser. Sparas på klockan, så skärmen fungerar utan täckning.
    @Published private(set) var nod: Nod?
    private static let nodNyckel = "nod"
    /// Larmplatserna byts sällan: hämtas högst så här ofta i bakgrunden (alltid när skärmen öppnas).
    private static let NOD_MELLAN_SEK = 15 * 60.0

    /// Kartan: trakterna som inte är avslutade, närmast först. Sparas som fil på klockan, så linjerna syns utan täckning.
    @Published private(set) var trakter: [KartTrakt] = []
    /// Trakterna ändras sällan under en dag: hämtas högst så här ofta i bakgrunden.
    private static let TRAKTER_MELLAN_SEK = 30 * 60.0
    private var trakterHamtade: Date?
    private static var trakterFil: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("trakter.json")
    }

    let vakt = Vakt()
    /// Markera här: markeringar som inte kommit fram än (ingen täckning). Skickas igen var 15:e sekund.
    @Published private(set) var markeringarKo: [VantandeMarkering] = []
    private static let markeringNyckel = "markeringarKo"
    /// Huggaren i maskinen: position var 15:e sekund under Farligt jobb / Motorsåg, och maskinerna i trakten tillbaka.
    let huggar = HuggarLank()
    /// Farligt väder: hård vind och åska där klockan står, var 10:e minut medan du är ute.
    let vader = VaderLank()
    private var huggarSlinga: Task<Void, Never>?
    var pass: PassSvar? { laget?.pass }

    private var token: String?
    private var forsok: Task<Void, Never>?
    private static let vantandeNyckel = "vantande"
    private static let telefonNyckel = "harTelefon"
    /// Klockan fick sin koppling från iPhone-appen: då lägger telefonen påminnelserna om Hem senast (de syns på klockan ändå).
    private var harTelefon: Bool { UserDefaults.standard.bool(forKey: Self.telefonNyckel) }

    init() {
        token = Nyckelring.las()
        kopplad = token != nil
        if let d = UserDefaults.standard.data(forKey: Self.vantandeNyckel) {
            vantande = try? JSONDecoder().decode(Vantande.self, from: d)
        }
        vakt.skicka = { [weak self] h in await self?.skickaFranVakt(h) }
        if let d = UserDefaults.standard.data(forKey: Self.nodNyckel) { nod = try? Api.avkodaNod(d) }
        if let d = try? Data(contentsOf: Self.trakterFil), let t = TrakterSvar.avkoda(d) { trakter = t.trakter ?? [] }
        if let d = UserDefaults.standard.data(forKey: Self.markeringNyckel), let k = try? JSONDecoder().decode([VantandeMarkering].self, from: d) {
            markeringarKo = k
        }
        huggarSlinga = Task { [weak self] in
            while !Task.isCancelled {
                guard let self else { return }
                await self.skickaMarkeringar()
                // Inget svar från servern än (appen startade utan täckning, eller svaret kom aldrig): fråga igen varje varv.
                // Knappen Farligt jobb syns ändå hela tiden (StartVy) — den väntar aldrig på servern.
                if !self.last, self.vantande == nil { await self.uppdatera() }
                let o = self.vakt.igang ? self.vakt.orsak : nil
                await self.huggar.tick(aktiv: o == .riskjobb || o == .motorsag, token: self.token)
                let ute = self.vakt.igang || (self.pass != nil && self.pass?.lage != .hemma)
                await self.vader.tick(ute: ute, farligtJobb: o == .riskjobb || o == .motorsag, token: self.token)
                try? await Task.sleep(nanoseconds: UInt64(HuggarLank.SKICKA_SEK * 1_000_000_000))
            }
        }
    }

    /// Hämtar trakterna runt klockan. Ingen täckning eller läsfel: det sparade står kvar (aldrig en tom karta för att nätet föll bort).
    func hamtaTrakter(tvinga: Bool = false) async {
        guard let token else { return }
        if !tvinga, let h = trakterHamtade, Date.now.timeIntervalSince(h) < Self.TRAKTER_MELLAN_SEK { return }
        let pos = await Platser.delad.nu(sekunder: 4)
        guard let data = try? await Api.trakter(token: token, position: pos), let svar = TrakterSvar.avkoda(data) else { return }
        trakter = svar.trakter ?? []
        trakterHamtade = .now
        let fil = Self.trakterFil
        try? FileManager.default.createDirectory(at: fil.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? data.write(to: fil, options: .atomic)
    }

    /// Hämtar larmplatserna närmast där klockan (eller maskinen) är. Ingen täckning: det sparade står kvar.
    func hamtaNod(tvinga: Bool = false) async {
        guard let token else { return }
        if !tvinga, let n = nod, Date.now.timeIntervalSince(n.hamtad) < Self.NOD_MELLAN_SEK { return }
        let pos = await Platser.delad.nu(sekunder: 4)
        guard let (ny, data) = try? await Api.nod(token: token, position: pos) else { return }
        nod = ny
        UserDefaults.standard.set(data, forKey: Self.nodNyckel)
    }

    // MARK: Koppla

    func koppla(kod: String) async {
        arbetar = true
        defer { arbetar = false }
        do {
            let (t, _) = try await Api.koppla(kod: kod, enhet: .klocka)
            Nyckelring.spara(t)
            token = t
            kopplad = true
            fel = nil
            await uppdatera()
        } catch ApiFel.nej(let text) {
            fel = text
        } catch {
            fel = "Ingen täckning. Försök igen när du har nät."
        }
    }

    func tokenFranTelefon(_ t: String) {
        guard t != token else { return }
        Nyckelring.spara(t)
        UserDefaults.standard.set(true, forKey: Self.telefonNyckel)
        token = t
        kopplad = true
        fel = nil
    }

    // MARK: Markera här

    /// Lägger markeringen i kön och skickar direkt: klar, väntar på nät, eller serverns nej (med texten).
    enum MarkeraSvar: Equatable { case klar, vantar, nej(String) }

    func markera(_ m: VantandeMarkering) async -> MarkeraSvar {
        sparaMarkeringar(markeringarKo + [m])
        guard let token else { return .vantar }
        do {
            try await Api.markera(token: token, m)
            sparaMarkeringar(markeringarKo.filter { $0.id != m.id })
            await hamtaTrakter(tvinga: true)
            return .klar
        } catch ApiFel.nej(let text) {
            sparaMarkeringar(markeringarKo.filter { $0.id != m.id })
            return .nej(text)
        } catch {
            return .vantar
        }
    }

    /// Ångra: ligger den kvar i kön tas den bara bort; annars ber vi servern ta bort den.
    func angra(_ m: VantandeMarkering) async {
        if markeringarKo.contains(where: { $0.id == m.id }) {
            sparaMarkeringar(markeringarKo.filter { $0.id != m.id })
            return
        }
        guard let token else { return }
        try? await Api.angraMarkering(token: token, objektId: m.objektId, id: m.id)
        await hamtaTrakter(tvinga: true)
    }

    private func skickaMarkeringar() async {
        guard let token, !markeringarKo.isEmpty else { return }
        for m in markeringarKo {
            do {
                try await Api.markera(token: token, m)
                sparaMarkeringar(markeringarKo.filter { $0.id != m.id })
            } catch ApiFel.nej {
                sparaMarkeringar(markeringarKo.filter { $0.id != m.id })
            } catch {
                return   // fortfarande inget nät: försök igen nästa varv
            }
        }
    }

    private func sparaMarkeringar(_ k: [VantandeMarkering]) {
        markeringarKo = k
        if let d = try? JSONEncoder().encode(k) { UserDefaults.standard.set(d, forKey: Self.markeringNyckel) }
    }

    // MARK: Läsa

    func uppdatera() async {
        guard let token else { return }
        if vantande != nil { await skickaVantande(); return }
        do {
            satt(try await Api.hamta(token: token))
        } catch ApiFel.inteKopplad {
            avkoppla()
        } catch {
            // Ingen täckning: behåll det vi visade senast.
        }
        await hamtaNod()
        await hamtaTrakter()
    }

    // MARK: Tryck

    func gaUt(hemSenast: Date) async {
        await skicka(.gaUt(hemSenast))
    }

    func svara(_ h: Handling) async {
        await skicka(.svar(h))
    }

    /// Motorsåg / Farligt jobb: vakten startar direkt på klockan, också utan täckning (servern får veta när det går).
    func borjaJobb(_ h: Handling) async {
        if h == .motorsag { vakt.starta(.motorsag) } else if h == .riskjobb { vakt.starta(.riskjobb) }
        await skicka(.svar(h))
    }

    /// Action-knappen: slår bara PÅ. Går vakten redan för Farligt jobb eller Motorsåg händer ingenting (aldrig av med knappen).
    func actionKnapp() {
        if vakt.igang, vakt.orsak == .riskjobb || vakt.orsak == .motorsag { return }
        vakt.starta(.riskjobb)
        WKInterfaceDevice.current().play(.start)
        Task { await skicka(.svar(.riskjobb)) }
    }

    func klar() async {
        vakt.stoppa()
        await skicka(.svar(.tillbaka))
    }

    /// Vaktens handlingar. Larmet köas och skickas om tills det kommit fram; livstecken och "frågat" är bara information.
    private func skickaFranVakt(_ h: Handling) async {
        switch h {
        case .larm, .allt_bra, .sallskap: await skicka(.svar(h))
        default:
            guard let token else { return }
            if let l = try? await Api.svara(token: token, h, position: nil) { satt(l) }
        }
    }

    private func skicka(_ v: Vantande) async {
        guard let token else { return }
        arbetar = true
        defer { arbetar = false }
        let pos = await Platser.delad.nu()
        do {
            switch v {
            case .gaUt(let hem): satt(try await Api.gaUt(token: token, hemSenast: hem, position: pos))
            case .svar(let h): satt(try await Api.svara(token: token, h, position: pos))
            }
            spara(nil)
            fel = nil
        } catch ApiFel.nej(let text) {
            spara(nil)
            fel = text
        } catch ApiFel.inteKopplad {
            avkoppla()
        } catch {
            // Ett larm går alltid före annat som väntar.
            if case .svar(.larm) = vantande { } else { spara(v) }
            borjaForsok()
        }
    }

    private func skickaVantande() async {
        guard let v = vantande else { return }
        await skicka(v)
    }

    private func borjaForsok() {
        guard forsok == nil else { return }
        forsok = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 15_000_000_000)
                guard let self, self.vantande != nil else { break }
                await self.skickaVantande()
            }
            self?.forsok = nil
        }
    }

    // MARK: Internt

    private func satt(_ l: Laget) {
        laget = l
        last = true
        if !harTelefon { Notiser.planera(l.pass) }
        // Vakten följer servern: vaktar servern men inte klockan (telefonen sa "borta" medan appen var stängd) → starta.
        // Inget pass, eller ingen vakt på servern → stoppa. Ett larm som väntar på att komma fram stoppar aldrig vakten.
        if let o = l.pass?.kontroll_orsak {
            if !vakt.igang { vakt.starta(o) }
        } else if vakt.igang, vakt.tillstand != .larmat, !nyssStartad {
            vakt.stoppa()
        }
    }

    /// Vakten startades på klockan för mindre än 60 s sedan: ett svar som skickades innan trycket kom fram får inte stänga av den.
    private var nyssStartad: Bool {
        guard let t = vakt.startad else { return false }
        return Date.now.timeIntervalSince(t) < 60
    }

    private func spara(_ v: Vantande?) {
        vantande = v
        if let v, let d = try? JSONEncoder().encode(v) {
            UserDefaults.standard.set(d, forKey: Self.vantandeNyckel)
        } else {
            UserDefaults.standard.removeObject(forKey: Self.vantandeNyckel)
        }
    }

    private func avkoppla() {
        Nyckelring.taBort()
        UserDefaults.standard.removeObject(forKey: Self.telefonNyckel)
        token = nil
        kopplad = false
        laget = nil
        spara(nil)
        vakt.stoppa()
        Notiser.planera(nil)
        fel = "Klockan är inte kopplad längre. Koppla den igen."
    }
}
