// Servern: app/api/hemkomst/koppla och app/api/hemkomst/pass i Skogsystem. Delad av klockan och iPhone-appen.
// Servern larmar när det är tyst; klockans vakt kan dessutom larma direkt ('larm'). Därför är varje svar från servern sanningen om passet, och klockan ritar bara det.
import Foundation

enum Lage: String, Decodable {
    case ute, sen, larm, hemma
}

enum KontrollOrsak: String, Decodable {
    case borta, riskjobb, motorsag
}

struct PassSvar: Decodable, Equatable {
    let id: String
    let kalla: String
    let hem_senast: Date
    let larm_tid: Date
    let lage: Lage
    let larm_har_gatt: Bool
    /// Null = klockan vaktar inte. Annars: varför den vaktar (borta från maskinen, farligt jobb, motorsåg).
    let kontroll_orsak: KontrollOrsak?
}

struct Plats: Decodable, Equatable {
    let lat: Double
    let lng: Double
}

struct MaskinPlats: Decodable, Equatable {
    let lat: Double
    let lng: Double
    /// Maskinens senaste hyttspårspunkt. Står maskinen still kommer inga nya punkter.
    let tid: Date
}

/// Allt servern vet som appen behöver: passet, hembasen och var maskinen står.
struct Laget: Equatable {
    let pass: PassSvar?
    let hem: Plats?
    let maskin: MaskinPlats?
}

private struct Svar: Decodable {
    let ok: Bool
    let pass: PassSvar?
    let hem: Plats?
    let maskin: MaskinPlats?
    let error: String?
}

private struct KopplaSvar: Decodable {
    let ok: Bool
    let token: String?
    let namn: String?
    let error: String?
}

enum ApiFel: Error {
    /// Inget nät eller servern svarade inte. Klockan försöker igen av sig själv.
    case ingenTackning
    /// Servern sa nej, med en text som går att visa.
    case nej(String)
    /// Klockans koppling gäller inte längre (borttagen i Skogsystem).
    case inteKopplad
}

enum Handling: String, Codable {
    case hemma, forlang, allt_bra, sallskap, vakt, fragat, larm, borta, riskjobb, motorsag, tillbaka, kor
}

enum Enhet: String {
    case klocka, iphone
}

struct Api {
    static let bas = URL(string: "https://skogsystem.vercel.app")!

    private static let avkodare: JSONDecoder = {
        let d = JSONDecoder()
        d.dateDecodingStrategy = .custom { dec in
            let s = try dec.singleValueContainer().decode(String.self)
            let f = ISO8601DateFormatter()
            f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            if let t = f.date(from: s) { return t }
            f.formatOptions = [.withInternetDateTime]
            if let t = f.date(from: s) { return t }
            throw DecodingError.dataCorrupted(.init(codingPath: dec.codingPath, debugDescription: "Okänd tid \(s)"))
        }
        return d
    }()

    private static let iso: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    private static func anrop(_ metod: String, _ sokvag: String, token: String?, kropp: [String: Any]?) async throws -> Data {
        var r = URLRequest(url: bas.appendingPathComponent(sokvag))
        r.httpMethod = metod
        r.timeoutInterval = 20
        r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let token { r.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let kropp { r.httpBody = try JSONSerialization.data(withJSONObject: kropp) }
        do {
            let (data, svar) = try await URLSession.shared.data(for: r)
            let status = (svar as? HTTPURLResponse)?.statusCode ?? 0
            if status == 401 { throw ApiFel.inteKopplad }
            if status >= 500 || status == 0 { throw ApiFel.ingenTackning }
            return data
        } catch let fel as ApiFel {
            throw fel
        } catch {
            throw ApiFel.ingenTackning
        }
    }

    private static func laget(_ data: Data) throws -> Laget {
        guard let s = try? avkodare.decode(Svar.self, from: data) else { throw ApiFel.ingenTackning }
        if !s.ok { throw ApiFel.nej(s.error ?? "Det gick inte. Försök igen.") }
        return Laget(pass: s.pass, hem: s.hem, maskin: s.maskin)
    }

    private static func position(_ p: Position?) -> [String: Any] {
        guard let p else { return [:] }
        return ["lat": p.lat, "lng": p.lng]
    }

    static func koppla(kod: String, enhet: Enhet) async throws -> (token: String, namn: String?) {
        let data = try await anrop("POST", "api/hemkomst/koppla", token: nil, kropp: ["kod": kod, "enhet": enhet.rawValue])
        guard let s = try? avkodare.decode(KopplaSvar.self, from: data) else { throw ApiFel.ingenTackning }
        guard s.ok, let token = s.token else { throw ApiFel.nej(s.error ?? "Koden stämmer inte.") }
        return (token, s.namn)
    }

    static func hamta(token: String) async throws -> Laget {
        try laget(try await anrop("GET", "api/hemkomst/pass", token: token, kropp: nil))
    }

    static func gaUt(token: String, hemSenast: Date, position p: Position?) async throws -> Laget {
        var kropp = position(p)
        kropp["hem_senast"] = iso.string(from: hemSenast)
        return try laget(try await anrop("POST", "api/hemkomst/pass", token: token, kropp: kropp))
    }

    static func svara(token: String, _ handling: Handling, position p: Position?) async throws -> Laget {
        var kropp = position(p)
        kropp["handling"] = handling.rawValue
        return try laget(try await anrop("PATCH", "api/hemkomst/pass", token: token, kropp: kropp))
    }

    /// Huggaren under Farligt jobb / Motorsåg: skickar positionen och får maskinerna i trakten tillbaka, närmast först
    /// (app/api/hemkomst/plats). Nil maskiner = servern kunde inte läsa dem (då säger klockan ingenting, aldrig "inga maskiner").
    static func plats(token: String, lat: Double, lng: Double) async throws -> [MaskinNara]? {
        let data = try await anrop("POST", "api/hemkomst/plats", token: token, kropp: ["lat": lat, "lng": lng])
        guard let s = try? avkodare.decode(PlatsSvar.self, from: data), s.ok else { throw ApiFel.ingenTackning }
        return s.maskiner
    }

    /// Farligt väder där klockan står (app/api/hemkomst/vader). Nil = servern kunde inte läsa prognosen.
    static func vader(token: String, lat: Double, lng: Double) async throws -> FarligtVaderSvar? {
        var u = URLComponents(url: bas.appendingPathComponent("api/hemkomst/vader"), resolvingAgainstBaseURL: false)!
        u.queryItems = [URLQueryItem(name: "lat", value: String(format: "%.4f", lat)), URLQueryItem(name: "lng", value: String(format: "%.4f", lng))]
        var r = URLRequest(url: u.url!)
        r.timeoutInterval = 20
        r.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        guard let (data, svar) = try? await URLSession.shared.data(for: r) else { throw ApiFel.ingenTackning }
        let status = (svar as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401 { throw ApiFel.inteKopplad }
        guard status == 200, let s = try? avkodare.decode(VaderSvarApi.self, from: data), s.ok else { throw ApiFel.ingenTackning }
        return s.vader
    }

    /// Markera här: en symbol i planeringen där klockan står (app/api/hemkomst/markera). `id` sätts av klockan, så ett nytt försök
    /// skriver samma markering igen i stället för en till.
    static func markera(token: String, _ m: VantandeMarkering) async throws {
        var kropp: [String: Any] = ["objekt_id": m.objektId, "slag": m.slag.rawValue, "lat": m.lat, "lng": m.lng, "id": m.id]
        if let n = m.noggrannhet { kropp["noggrannhet"] = n }
        try svarOk(try await anrop("POST", "api/hemkomst/markera", token: token, kropp: kropp))
    }

    /// Ångra en markering från klockan (bara nyss satt, av samma person).
    static func angraMarkering(token: String, objektId: String, id: Int64) async throws {
        try svarOk(try await anrop("DELETE", "api/hemkomst/markera", token: token, kropp: ["objekt_id": objektId, "id": id]))
    }

    private static func svarOk(_ data: Data) throws {
        struct S: Decodable { let ok: Bool; let fel: String? }
        guard let s = try? avkodare.decode(S.self, from: data) else { throw ApiFel.ingenTackning }
        if !s.ok { throw ApiFel.nej(s.fel ?? "Gick inte") }
    }

    /// "Om något händer": de närmaste larmplatserna. Svaret sparas av anroparen, så skärmen fungerar utan täckning.
    static func nod(token: String, position p: Position?) async throws -> (nod: Nod, data: Data) {
        var u = URLComponents(url: bas.appendingPathComponent("api/hemkomst/nod"), resolvingAgainstBaseURL: false)!
        if let p { u.queryItems = [URLQueryItem(name: "lat", value: String(p.lat)), URLQueryItem(name: "lng", value: String(p.lng))] }
        var r = URLRequest(url: u.url!)
        r.timeoutInterval = 20
        r.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        guard let (data, svar) = try? await URLSession.shared.data(for: r) else { throw ApiFel.ingenTackning }
        if (svar as? HTTPURLResponse)?.statusCode == 401 { throw ApiFel.inteKopplad }
        return (try avkodaNod(data), data)
    }

    /// Klockans karta: trakterna som inte är avslutade, närmast först, som färdiga koordinater (app/api/hemkomst/trakter).
    /// Rå data tillbaka: anroparen avkodar och sparar, så kartan fungerar utan täckning.
    static func trakter(token: String, position p: Position?) async throws -> Data {
        var u = URLComponents(url: bas.appendingPathComponent("api/hemkomst/trakter"), resolvingAgainstBaseURL: false)!
        if let p { u.queryItems = [URLQueryItem(name: "lat", value: String(p.lat)), URLQueryItem(name: "lng", value: String(p.lng))] }
        var r = URLRequest(url: u.url!)
        r.timeoutInterval = 30
        r.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        guard let (data, svar) = try? await URLSession.shared.data(for: r) else { throw ApiFel.ingenTackning }
        let status = (svar as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401 { throw ApiFel.inteKopplad }
        if status != 200 { throw ApiFel.ingenTackning }
        return data
    }

    static func avkodaNod(_ data: Data) throws -> Nod {
        guard let n = try? avkodare.decode(Nod.self, from: data), n.ok else { throw ApiFel.ingenTackning }
        return n
    }
}

struct Larmplats: Decodable, Equatable, Identifiable {
    let namn: String
    let avlagg: String?
    let lat: Double
    let lng: Double
    let avstand_m: Int?
    var id: String { "\(lat),\(lng)" }
    /// Som den läses upp för 112: fem decimaler, samma som i resten av Skogsystem.
    var koordinat: String { String(format: "%.5f, %.5f", lat, lng) }
}

struct Nod: Decodable, Equatable {
    let ok: Bool
    let hamtad: Date
    let larmplatser: [Larmplats]
}

/// En maskin i trakten, sedd från huggarens klocka.
struct MaskinNara: Decodable, Equatable {
    let maskin_id: String
    let namn: String
    let avstand_m: Int
}

/// Farligt väder (lib/hemkomst/vader.ts): lugnt, blåsigt senare idag, hård vind nu, risk för åska.
enum VaderLage: String, Decodable { case lugnt, blasigt, hard_vind, aska }

struct FarligtVaderSvar: Decodable, Equatable {
    let lage: VaderLage
    let byarNu: Int?
    let byarMax: Int?
    let fran: String?
    let till: String?

    var niva: Int {
        switch lage { case .lugnt: 0; case .blasigt: 1; case .hard_vind: 2; case .aska: 3 }
    }
}

private struct VaderSvarApi: Decodable {
    let ok: Bool
    let vader: FarligtVaderSvar?
}

private struct PlatsSvar: Decodable {
    let ok: Bool
    let maskiner: [MaskinNara]?
}

/// Klockans fyra val i Markera här. Samma ord och färger som planeringens grupper (lib/larm/grupper.ts).
enum MarkeraSlag: String, Codable, CaseIterable, Identifiable {
    case fara, hansyn, kultur, blott
    var id: String { rawValue }
    var namn: String {
        switch self { case .fara: "Fara"; case .hansyn: "Hänsyn"; case .kultur: "Kultur"; case .blott: "Blött" }
    }
}

/// En markering som ska till servern. Sparas på klockan tills den kommit fram.
struct VantandeMarkering: Codable, Equatable {
    let id: Int64
    let objektId: String
    let slag: MarkeraSlag
    let lat: Double
    let lng: Double
    let noggrannhet: Int?
}
