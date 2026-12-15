// Skogsystem på iPhone: hela webbappen (WebbVy) + säker hemkomst i bakgrunden, så att ingen behöver trycka:
//   • märker när föraren kommer hem (zon runt hembasen) → passet stängs
//   • märker när föraren går mer än 100 m från maskinen → klockans vakt startar (tillbaka → den slutar)
//   • lägger påminnelserna om Hem senast (de syns på klockan när telefonen är låst)
//   • kopplar sig själv när föraren är inloggad, och skickar vidare till klockan (ingen kod att skriva)
import SwiftUI
import UserNotifications

@main
struct TelefonApp: App {
    @UIApplicationDelegateAdaptor(TelefonDelegat.self) private var delegat
    @Environment(\.scenePhase) private var fas

    var body: some Scene {
        WindowGroup {
            TelefonVy()
                .environmentObject(TelefonModell.delad)
                // Ett tema, som webbappen: mörkt.
                .preferredColorScheme(.dark)
                .task { await TelefonModell.delad.uppdatera() }
                .onChange(of: fas) { _, ny in
                    if ny == .active { Task { await TelefonModell.delad.uppdatera() } }
                }
        }
    }
}

final class TelefonDelegat: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        Notiser.registrera()
        KlockLank.delad.starta()
        // Appen kan startas i bakgrunden av en zon (kommit hem, gått från maskinen): zonerna måste lyssna direkt.
        Task { @MainActor in TelefonModell.delad.startaZoner() }
        return true
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let handling: Handling? = switch response.actionIdentifier {
        case Notiser.hemma: .hemma
        case Notiser.forlang: .forlang
        default: nil
        }
        guard let handling else { return }
        await TelefonModell.delad.svara(handling)
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .sound]
    }
}
