// Klockans hela tillstånd. Servern bestämmer läget; klockan visar det och säger ärligt när något inte kommit fram.
import Foundation
import SwiftUI

/// Ett tryck som inte kom fram (ingen täckning). Sparas, och skickas igen var 30:e sekund och när appen öppnas.
enum Vantande: Codable, Equatable {
    case gaUt(Date)
    case svar(String)
}

@MainActor
final class Modell: ObservableObject {
    @Published private(set) var kopplad: Bool
    @Published private(set) var pass: PassSvar?
    @Published private(set) var vantande: Vantande?
    @Published private(set) var arbetar = false
    @Published var fel: String?
    /// Har vi någon gång fått svar från servern sedan appen startade? Innan dess visas inget läge (aldrig en gissning).
    @Published private(set) var last = false

    private var token: String?
    private var forsok: Task<Void, Never>?
    private static let vantandeNyckel = "vantande"

    init() {
        token = Nyckelring.las()
        kopplad = token != nil
        if let d = UserDefaults.standard.data(forKey: Self.vantandeNyckel) {
            vantande = try? JSONDecoder().decode(Vantande.self, from: d)
        }
    }

    // MARK: Koppla

    func koppla(kod: String) async {
        arbetar = true
        defer { arbetar = false }
        do {
            let (t, _) = try await Api.koppla(kod: kod)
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
    }

    // MARK: Tryck

    func gaUt(hemSenast: Date) async {
        await skicka(.gaUt(hemSenast))
    }

    func svara(_ h: Handling) async {
        await skicka(.svar(h.rawValue))
    }

    private func skicka(_ v: Vantande) async {
        guard let token else { return }
        arbetar = true
        defer { arbetar = false }
        let pos = await Platser.delad.nu()
        do {
            switch v {
            case .gaUt(let hem): satt(try await Api.gaUt(token: token, hemSenast: hem, position: pos))
            case .svar(let h): satt(try await Api.svara(token: token, Handling(rawValue: h) ?? .allt_bra, position: pos))
            }
            spara(nil)
            fel = nil
        } catch ApiFel.nej(let text) {
            spara(nil)
            fel = text
        } catch ApiFel.inteKopplad {
            avkoppla()
        } catch {
            spara(v)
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
            while let self, self.vantande != nil, !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 30_000_000_000)
                await self.skickaVantande()
            }
            self?.forsok = nil
        }
    }

    // MARK: Internt

    private func satt(_ p: PassSvar?) {
        pass = p
        last = true
        Notiser.planera(p)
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
        token = nil
        kopplad = false
        pass = nil
        spara(nil)
        Notiser.planera(nil)
        fel = "Klockan är inte kopplad längre. Koppla den igen."
    }
}
