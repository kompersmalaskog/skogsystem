// Säker hemkomst på Apple Watch. En sak per skärm:
//   Koppla (en gång, eller automatiskt från iPhone-appen) → Jag går ut / Motorsåg → Ute → (bara om något verkar fel) Allt bra?
// Fallavkänning och SOS byggs INTE här: Apple Watch har dem redan och de ringer 112 själva.
import SwiftUI
import UserNotifications
import HealthKit

@main
struct HemkomstApp: App {
    @WKApplicationDelegateAdaptor(AppDelegat.self) private var delegat
    @StateObject private var modell = Modell()
    @Environment(\.scenePhase) private var fas

    var body: some Scene {
        WindowGroup {
            RotVy()
                .environmentObject(modell)
                .environmentObject(modell.vakt)
                .onAppear {
                    delegat.modell = modell
                    TelefonLank.delad.modell = modell
                    TelefonLank.delad.starta()
                    Notiser.registrera()
                    Platser.delad.fragaOmLov()
                    modell.vakt.begarLov()
                }
                .task { await modell.uppdatera() }
                .onChange(of: fas) { ny in
                    if ny == .active { Task { await modell.uppdatera() } }
                }
        }
    }
}

final class AppDelegat: NSObject, WKApplicationDelegate, UNUserNotificationCenterDelegate {
    weak var modell: Modell?

    func applicationDidFinishLaunching() {
        UNUserNotificationCenter.current().delegate = self
    }

    /// iPhone-appen startar vakten när föraren gått från maskinen (HKHealthStore.startWatchApp) — klockappen öppnas här.
    func handle(_ workoutConfiguration: HKWorkoutConfiguration) {
        Task { @MainActor in
            guard let modell = self.modell else { return }
            modell.vakt.starta(.borta)
            await modell.uppdatera()
        }
    }

    /// Svaren på påminnelsen ("Jag är hemma" / "+1 timme") direkt från notisen, utan att öppna appen.
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let handling: Handling? = switch response.actionIdentifier {
        case Notiser.hemma: .hemma
        case Notiser.forlang: .forlang
        default: nil
        }
        guard let handling, let modell else { return }
        await modell.svara(handling)
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .sound]
    }
}

struct RotVy: View {
    @EnvironmentObject var modell: Modell
    @EnvironmentObject var vakt: Vakt

    var body: some View {
        NavigationStack {
          Group {
            switch vakt.tillstand {
            case .fragar, .larmat:
                FragaVy()
            default:
                if !modell.kopplad {
                    KopplaVy()
                } else if let pass = modell.pass {
                    PassVy(pass: pass)
                } else if !modell.last && modell.vantande == nil {
                    VStack(spacing: Avstand.s) {
                        ProgressView()
                        Text("Hämtar ditt pass …").font(Typ.meta).foregroundStyle(Farg.text2)
                    }
                } else {
                    StartVy()
                }
            }
          }
        }
        .animation(.timingCurve(0.2, 0, 0, 1, duration: 0.25), value: modell.pass)
    }
}
