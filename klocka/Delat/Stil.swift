// Skogsystems designvärden i Swift — samma som webbappens lib/design/tokens.ts (FARG, TYP, RADIE, KNAPP), så klockan,
// iPhone-appen och webben ser ut som EN app. Ändras ett värde där ändras det här. Inga egna färger, storlekar eller radier i vyerna.
//
// Regler som följer med från webben (skogsystem-design-skillen):
//  - Ett tema: mörkt. Svart bakgrund, kort #1c1c1e.
//  - Högst EN primär knapp per skärm: fylld vit med svart text. Sekundär = vit 10 %. Tertiär = grå text. Inga konturknappar.
//  - Blått betyder bara "navigerar eller avbryter" — aldrig knappfyllning, aldrig status.
//  - Grön/orange/röd bara som prick bredvid ett ord som redan säger samma sak. Aldrig fylld knapp i statusfärg.
import SwiftUI

enum Farg {
    static let bg = Color(hex: 0x000000)
    static let kort = Color(hex: 0x1C1C1E)
    static let upphojt = Color(hex: 0x2C2C2E)
    static let linje = Color.white.opacity(0.08)
    static let fyllning = Color.white.opacity(0.10)
    static let text = Color.white
    static let text2 = Color(hex: 0x8E8E93)
    static let text3 = Color(hex: 0x636366)
    static let bla = Color(hex: 0x0A84FF)
    static let gron = Color(hex: 0x30D158)
    static let orange = Color(hex: 0xFF9F0A)
    static let rod = Color(hex: 0xFF453A)
    /// Planeringens grupp Kultur (lib/larm/grupper.ts FARG_KULTUR). Bara för kartans Kultur-markeringar, aldrig status.
    static let kultur = Color(hex: 0xB5651D)
}

/// Typstegen. Systemtypsnittet (SF) är samma som webbens stack (-apple-system). Vikter: normal, halvfet, fet — ingen 500.
enum Typ {
    /// Skärmens huvudsiffra (Hem senast). Ett per vy, fasta siffrbredder.
    static let tal = Font.system(size: 32, weight: .bold).monospacedDigit()
    static let titel = Font.system(size: 30, weight: .bold)
    static let rubrik = Font.system(size: 20, weight: .bold)
    static let text = Font.system(size: 17, weight: .regular)
    static let listtitel = Font.system(size: 17, weight: .semibold)
    static let meta = Font.system(size: 13, weight: .regular)
    static let micro = Font.system(size: 11, weight: .semibold)
}

enum Radie {
    static let rad: CGFloat = 10
    static let knapp: CGFloat = 12
    static let kort: CGFloat = 12
}

/// Avståndsskalan 4/8/12/16/24/32.
enum Avstand {
    static let xs: CGFloat = 4, s: CGFloat = 8, m: CGFloat = 12, l: CGFloat = 16, xl: CGFloat = 24, xxl: CGFloat = 32
}

extension Color {
    init(hex: UInt32) {
        self.init(red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
}

// MARK: - Knappar (KNAPP i tokens)

enum Niva { case primar, sekundar, tertiar }

/// En knappstil för alla tre nivåerna. Primär 48 hög, sekundär och tertiär 44 (minsta träffyta). Inaktiv = samma form, 40 %.
struct KnappStil: ButtonStyle {
    let niva: Niva
    @Environment(\.isEnabled) private var aktiv

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(niva == .tertiar ? Typ.text : Typ.listtitel)
            .multilineTextAlignment(.center)
            .foregroundStyle(forgrund)
            .frame(maxWidth: .infinity, minHeight: niva == .primar ? 48 : 44)
            .background(bakgrund, in: RoundedRectangle(cornerRadius: Radie.knapp, style: .continuous))
            .contentShape(Rectangle())
            .opacity(aktiv ? (configuration.isPressed ? 0.7 : 1) : 0.4)
            .animation(.timingCurve(0.2, 0, 0, 1, duration: 0.15), value: configuration.isPressed)
    }

    private var forgrund: Color {
        switch niva {
        case .primar: .black
        case .sekundar: Farg.text
        case .tertiar: Farg.text2
        }
    }

    private var bakgrund: Color {
        switch niva {
        case .primar: .white
        case .sekundar: Farg.fyllning
        case .tertiar: .clear
        }
    }
}

extension View {
    func knapp(_ niva: Niva) -> some View { buttonStyle(KnappStil(niva: niva)) }
}

// MARK: - Status

/// Status = prick + ord. Färgen förstärker bara texten (rött i solljus är brunt).
struct StatusRad: View {
    let farg: Color
    let text: String

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: Avstand.s) {
            Circle().fill(farg).frame(width: 8, height: 8).alignmentGuide(.firstTextBaseline) { $0[.bottom] - 1 }
            Text(text).font(Typ.meta).foregroundStyle(Farg.text)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Etikett ovanför ett kort (TYP.micro, versaler, text2) — sektionens rubrik står aldrig inuti kortet.
struct Etikett: View {
    let text: String
    var body: some View {
        Text(text.uppercased()).font(Typ.micro).tracking(0.66).foregroundStyle(Farg.text2)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}
