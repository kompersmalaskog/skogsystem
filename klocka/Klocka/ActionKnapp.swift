// ACTION-KNAPPEN = FARLIGT JOBB (Martin 2026-12-22). Den orange knappen på Apple Watch Ultra: ett tryck startar Farligt jobb, utan att
// titta och med handskar. Föraren väljer en gång Inställningar › Åtgärdsknapp › Skogsystem (Apple tillåter inte att appen gör det själv).
// Apple släpper bara in träningsappar i listan, därför ett StartWorkoutIntent — vakten ÄR ett träningspass (Vakt.swift).
//  - Knappen kan bara slå PÅ larmet. Av går bara med att dra Klar: en gren som tar i knappen får aldrig stänga av vakten.
//  - Tryck igen medan vakten går: inget händer (ingen "nästa handling" registreras).
//  - Vakten startar direkt på klockan, också utan täckning; servern får veta när det går (Modell.borjaJobb köar).
// Apple ger perform() 30 sekunder att starta passet. Passet startas först, servern anropas efteråt i bakgrunden.
import AppIntents

enum SkogJobb: String, AppEnum {
    case farligtJobb

    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Jobb"
    static var caseDisplayRepresentations: [SkogJobb: DisplayRepresentation] = [
        .farligtJobb: DisplayRepresentation(title: "Farligt jobb", subtitle: "Larmet på med ett tryck"),
    ]
}

struct FarligtJobbIntent: StartWorkoutIntent {
    static var title: LocalizedStringResource = "Farligt jobb"
    static var suggestedWorkouts: [FarligtJobbIntent] = [FarligtJobbIntent()]

    @Parameter(title: "Jobb")
    var workoutStyle: SkogJobb

    init() { workoutStyle = .farligtJobb }

    var displayRepresentation: DisplayRepresentation {
        SkogJobb.caseDisplayRepresentations[workoutStyle] ?? DisplayRepresentation(title: "Farligt jobb")
    }

    @MainActor
    func perform() async throws -> some IntentResult {
        Modell.delad.actionKnapp()
        return .result()
    }
}
