// Inget pass från servern: knappen Farligt jobb syns ALLTID, också innan servern svarat (bugg 2026-12-30: klockan snurrade på
// "Hämtar ditt pass …" och knappen kom aldrig fram — Martin kunde inte starta larmet i skogen). Vakten startar på klockan direkt;
// servern får veta när nätet kommer.
//  - Vakten går på klockan men servern har inte bekräftat: ALDRIG "Larm på" — utan servern får ingen larmet. Orange prick
//    "Startar larmet …" och en rak rad om att ingen får larmet förrän nätet kommer. Klockan känner ändå efter rörelse och frågar
//    "Allt bra?"; ett larm köas och skickas så fort det finns nät. DRA för Klar.
//  - Annars: "Larm av" med grå prick (ärligt: inget vaktar dig nu), EN vit knapp Farligt jobb, "Ute utan maskin" som reserv.
//  - Har servern inte svarat än står det i en orange rad, aldrig som en snurra i stället för knappen.
import SwiftUI

struct StartVy: View {
    @EnvironmentObject var modell: Modell
    @EnvironmentObject var vakt: Vakt

    static let UTAN_MASKIN_TIM = 4.0

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Avstand.s) {
                status
                if vakt.igang {
                    LageRubrik(farg: Farg.orange, text: "Startar larmet …")
                    Text("Ingen får larmet förrän klockan når servern").font(Typ.meta).foregroundStyle(Farg.text2)
                        .padding(.bottom, Avstand.m)
                    DraReglage(text: "Klar", klart: "Klar") { Task { await modell.klar() } }
                } else {
                    LageRubrik(farg: Farg.text3, text: "Larm av")
                    Text("Startar när maskinen kör").font(Typ.meta).foregroundStyle(Farg.text2)
                        .padding(.bottom, Avstand.m)
                    // Aldrig inaktiv: vakten startar på klockan direkt, oavsett om servern svarat.
                    Button { Task { await modell.borjaJobb(.riskjobb) } } label: { Text("Farligt jobb") }
                        .knapp(.primar)
                    Button {
                        Task { await modell.gaUt(hemSenast: .now.addingTimeInterval(Self.UTAN_MASKIN_TIM * 3600)) }
                    } label: {
                        Text(modell.arbetar ? "Startar …" : "Ute utan maskin")
                    }
                    .knapp(.tertiar)
                    .disabled(modell.arbetar)
                }
            }
        }
        .nodHorn()
    }

    @ViewBuilder private var status: some View {
        if case .gaUt = modell.vantande {
            StatusRad(farg: Farg.orange, text: "Inte startat än. Ingen täckning, försöker igen.")
        } else if case .svar = modell.vantande {
            StatusRad(farg: Farg.orange, text: "Inte skickat än. Ingen täckning, försöker igen.")
        } else if let fel = modell.fel {
            StatusRad(farg: Farg.orange, text: fel)
        } else if !modell.last {
            StatusRad(farg: Farg.orange, text: "Ingen kontakt med servern än. Försöker igen.")
        }
    }
}
