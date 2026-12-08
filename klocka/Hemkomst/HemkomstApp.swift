// Säker hemkomst på Apple Watch. Tre skärmar, en sak per skärm:
//   Koppla (en gång) → Jag går ut (välj Hem senast) → Ute (Jag är hemma / +1 timme)
// Fallavkänning och SOS byggs INTE här: Apple Watch har dem redan och de ringer 112 själva.
import SwiftUI
import UserNotifications

@main
struct HemkomstApp: App {
    @WKApplicationDelegateAdaptor(AppDelegat.self) private var delegat
    @StateObject private var modell = Modell()
    @Environment(\.scenePhase) private var fas

    var body: some Scene {
        WindowGroup {
            RotVy()
                .environmentObject(modell)
                .onAppear {
                    delegat.modell = modell
                    Notiser.registrera()
                    Platser.delad.fragaOmLov()
                }
                .task { await modell.uppdatera() }
                .onChange(of: fas) { ny in
                    if ny == .active { Task { await modell.uppdatera() } }
                }
        }
    }
}

/// Svaren på påminnelsen ("Jag är hemma" / "+1 timme") direkt från notisen, utan att öppna appen.
final class AppDelegat: NSObject, WKApplicationDelegate, UNUserNotificationCenterDelegate {
    weak var modell: Modell?

    func applicationDidFinishLaunching() {
        UNUserNotificationCenter.current().delegate = self
    }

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

    var body: some View {
        Group {
            if !modell.kopplad {
                KopplaVy()
            } else if let pass = modell.pass {
                PassVy(pass: pass)
            } else if !modell.last && modell.vantande == nil {
                VStack(spacing: 8) {
                    ProgressView()
                    Text("Hämtar ditt pass …").font(.footnote).foregroundStyle(.secondary)
                }
            } else {
                StartVy()
            }
        }
        .animation(.easeInOut(duration: 0.25), value: modell.pass)
    }
}
