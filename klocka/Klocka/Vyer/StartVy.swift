// "Jag går ut": EN tid och EN knapp. Tiden ändras med kronan i kvartssteg. Klockan minns förra klockslaget.
import SwiftUI

struct StartVy: View {
    @EnvironmentObject var modell: Modell
    @AppStorage("senastMinut") private var senastMinut: Int = 17 * 60
    @State private var steg: Double = 0
    @State private var bas: Date = StartVy.forslag(minut: 17 * 60)

    private static let kvart: TimeInterval = 15 * 60

    /// Förra klockslaget i dag; har det redan passerat (eller är för nära) blir det en timme från nu, avrundat uppåt till kvart.
    static func forslag(minut: Int, nu: Date = .now) -> Date {
        let kal = Calendar.current
        let idag = kal.startOfDay(for: nu).addingTimeInterval(TimeInterval(minut * 60))
        if idag > nu.addingTimeInterval(kvart) { return idag }
        let enTimme = nu.addingTimeInterval(3600)
        return Date(timeIntervalSince1970: (enTimme.timeIntervalSince1970 / kvart).rounded(.up) * kvart)
    }

    private var hemSenast: Date { bas.addingTimeInterval(steg * Self.kvart) }

    /// Kronan går från 15 min fram till 16 h fram (samma gränser som servern, lib/hemkomst/regler.ts).
    private var minSteg: Double { ceil((Date.now.addingTimeInterval(Self.kvart).timeIntervalSince(bas)) / Self.kvart) }
    private var maxSteg: Double { floor((Date.now.addingTimeInterval(16 * 3600).timeIntervalSince(bas)) / Self.kvart) }

    var body: some View {
        VStack(spacing: 6) {
            if case .gaUt = modell.vantande {
                Text("Inte startat än. Ingen täckning, försöker igen. Larmet fungerar inte förrän det är skickat.")
                    .font(.footnote).foregroundStyle(.orange).multilineTextAlignment(.center)
            } else if let fel = modell.fel {
                Text(fel).font(.footnote).foregroundStyle(.orange).multilineTextAlignment(.center)
            }
            Text("Hem senast").font(.footnote).foregroundStyle(.secondary)
            Text(Klocka.text(hemSenast))
                .font(.system(size: 46, weight: .bold, design: .rounded))
                .monospacedDigit()
                .focusable()
                .digitalCrownRotation($steg, from: min(minSteg, maxSteg), through: maxSteg, by: 1,
                                      sensitivity: .low, isContinuous: false, isHapticFeedbackEnabled: true)
                .accessibilityLabel("Hem senast \(Klocka.text(hemSenast)). Vrid på kronan för att ändra.")
            Button {
                let kal = Calendar.current
                senastMinut = kal.component(.hour, from: hemSenast) * 60 + kal.component(.minute, from: hemSenast)
                Task { await modell.gaUt(hemSenast: hemSenast) }
            } label: {
                Text(modell.arbetar ? "Startar …" : "Jag går ut")
                    .font(.headline).frame(maxWidth: .infinity, minHeight: 44)
            }
            .buttonStyle(.borderedProminent)
            .tint(.green)
            .disabled(modell.arbetar)
            // Motorsåg utan pass (ingen maskin i dag): servern startar ett pass med Hem senast om 4 timmar.
            Button {
                Task { await modell.borjaJobb(.motorsag) }
            } label: {
                Text("Motorsåg").frame(maxWidth: .infinity)
            }
            .tint(.orange)
            .disabled(modell.arbetar)
        }
        .onAppear {
            bas = Self.forslag(minut: senastMinut)
            steg = 0
        }
    }
}
