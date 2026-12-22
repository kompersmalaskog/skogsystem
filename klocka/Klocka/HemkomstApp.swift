// Säker hemkomst på Apple Watch. En sak per skärm:
//   Koppla (en gång, eller automatiskt från iPhone-appen) → Jag går ut / Motorsåg → Ute → (bara om något verkar fel) Allt bra?
// Fallavkänning och SOS byggs INTE här: Apple Watch har dem redan och de ringer 112 själva.
import SwiftUI
import UserNotifications
import HealthKit
import CoreLocation

@main
struct HemkomstApp: App {
    @WKApplicationDelegateAdaptor(AppDelegat.self) private var delegat
    @StateObject private var modell = Modell.delad
    @Environment(\.scenePhase) private var fas

    var body: some Scene {
        WindowGroup {
            RotVy()
                .environmentObject(modell)
                .environmentObject(modell.vakt)
                .environmentObject(modell.huggar)
                .environmentObject(modell.vader)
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
    @EnvironmentObject var vader: VaderLank
    @Environment(\.scenePhase) private var fas

    enum Sida: Hashable { case larm, karta }
    @State private var sida: Sida = .larm

    var body: some View {
        Group {
            switch vakt.tillstand {
            case .fragar, .larmat:
                // "Allt bra?" och larmet tar hela klockan. Ingen karta att svepa till.
                NavigationStack { FragaVy() }
            default:
                if !modell.kopplad {
                    NavigationStack { KopplaVy() }
                } else if let v = vader.visa {
                    // Farligt väder: en skärm tills man trycker OK. "Allt bra?" och larmet går före (ovan).
                    NavigationStack { VaderVy(v: v).nodHorn() }
                } else {
                    // Svep åt vänster: kartan. Kommer också själv när du står i en trakt (inte i maskinen).
                    TabView(selection: $sida) {
                        NavigationStack { larmSkarm }.tag(Sida.larm)
                        KartVy(lageFarg: lageFarg, tillLarm: { withAnimation { sida = .larm } }).tag(Sida.karta)
                    }
                    .tabViewStyle(.page)
                }
            }
        }
        .animation(.timingCurve(0.2, 0, 0, 1, duration: 0.25), value: modell.pass)
        .onChange(of: fas) { ny in
            if ny == .active { Task { await valjSida() } }
        }
        .task { await valjSida() }
    }

    /// Larmets läge som prick på kartan: samma färg som larmskärmens prick (rött larm, orange svara nu, grönt larm på, grått larm av).
    private var lageFarg: Color {
        switch modell.pass?.lage {
        case .larm: return Farg.rod
        case .sen: return Farg.orange
        default: return vakt.igang ? (vakt.avHandleden ? Farg.orange : Farg.gron) : Farg.text3
        }
    }

    @ViewBuilder private var larmSkarm: some View {
        if let pass = modell.pass {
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

    /// När appen öppnas: står du i en trakt och inte vid maskinen → kartan. "Svara nu" och larm går alltid före.
    private func valjSida() async {
        if let l = modell.pass?.lage, l == .sen || l == .larm { sida = .larm; return }
        guard !modell.trakter.isEmpty, let p = await Platser.delad.nu(sekunder: 3) else { return }
        let c = CLLocationCoordinate2D(latitude: p.lat, longitude: p.lng)
        guard Kartregler.tillGransen(trakt: Kartregler.aktuellTrakt(modell.trakter, c), pos: c) != nil else { return }
        if let m = modell.laget?.maskin, Date.now.timeIntervalSince(m.tid) < 10 * 60,
           CLLocation(latitude: m.lat, longitude: m.lng).distance(from: CLLocation(latitude: p.lat, longitude: p.lng)) < 30 { return }
        sida = .karta
    }
}
