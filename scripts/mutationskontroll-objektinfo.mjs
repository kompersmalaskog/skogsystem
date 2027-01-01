// Mutationskontroll för ⓘ-kortets propvägg (steg 4M, components/planering/PlaneringObjektInfo.tsx): varje koppling ska bli RÖD när EN sak ändras.
// Beteendet i det flyttade blocket är bevisat av golden (scripts/golden); här vaktas att flytten är komplett och att kopplingen i sidan är den gamla.
// Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-objektinfo.mjs   (EN tung körning åt gången: inte tillsammans med tsc/build/dev-server)
import { kor } from "./mutationsmotor.mjs";

const NY = "components/planering/PlaneringObjektInfo.tsx";
const SIDA = "components/planering/PlannerKarna.tsx";
const TESTER = [
  "components/planering/planeringObjektInfo.vakter.test.ts", "lib/objektKort.test.ts", "lib/klarMedTrakten.vakter.test.ts", "lib/objektVal.vakter.test.ts",
  "lib/omTrakten.test.ts", "lib/omTraktenFramhav.test.ts", "components/planering/Risker.render.test.tsx", "lib/infoEnkel.vakter.test.ts", "lib/infoPanel.vakter.test.ts",
];

const M = [
  // slutet av funktionen
  ["ObjektInfo ritas alltid", "return op ? <ObjektInfo oppen", "return true ? <ObjektInfo oppen", NY],
  ["ObjektInfo ritas aldrig", "return op ? <ObjektInfo oppen", "return false ? <ObjektInfo oppen", NY],
  ["certifieringen skickas inte", "cert={certTyper(valtObjekt?.cert)} egenkontroll={egenkontrollInfo} />", "egenkontroll={egenkontrollInfo} />", NY],
  ["egenkontrollen skickas inte", " cert={certTyper(valtObjekt?.cert)} egenkontroll={egenkontrollInfo} />", " cert={certTyper(valtObjekt?.cert)} />", NY],
  ["startvyn skickas inte", "oppen={infoOppen} startVy={infoStartVy} {...op}", "oppen={infoOppen} {...op}", NY],
  ["oppen skickas inte", "oppen={infoOppen} startVy={infoStartVy} {...op}", "startVy={infoStartVy} {...op}", NY],
  ["senaste innehållet sparas inte", "objektInfoSenasteRef.current = {", "objektInfoSenasteRefX.current = {", NY],
  ["senaste innehållet läses inte", "const op = objektInfoSenasteRef.current;", "const op = null as any;", NY],
  // kopplingar i propväggen
  ["Vidas yta öppnas inte i ytkortet", "vidaOppna: (id: any) => vidaOppnaPerId.get(id),", "vidaOppna: (id: any) => undefined,", NY],
  ["framhävningen släpps inte", "onSlapp: (orsak: any) => slappFramhavningRef.current(orsak),", "onSlapp: (orsak: any) => {},", NY],
  ["allvaret sparas inte", "onAllvarlig: (n: any, ja: any) => { void klarHook.spara({ riskbedomning: sattAllvarlig(klarFalt.riskbedomning, n, ja) }); },", "onAllvarlig: (n: any, ja: any) => {},", NY],
  ["Klar för maskin skickas inte", "onKlarForMaskin: klarForMaskin,", "onKlarForMaskin: undefined as any,", NY],
  ["Klar för maskin skriver inte till databasen", "const res = await uppdateraVerifierat(supabase, 'objekt', { status: STATUS_PLANERAD", "const res = await Promise.resolve({ ok: true } as any); void ({ status: STATUS_PLANERAD", NY],
  ["Inte klar – fortsätt anropar inte databasen", "const { error } = await supabase.rpc('objekt_fortsatt', { p_objekt: valtObjekt.id });", "const error: any = null;", NY],
  ["förarens larmrad går till annan plats", "larm: forarLarm(false),", "larm: forarLarm(true),", NY],
  ["larmplatsen väljs utan färsk position", "valjLarmpunkt(larmPunkterAlla, gpsNu({ korvyAktiv: korvyActive, korvyPos: gps.pos(), position: gps.pos() }), larmPosFarsk)", "valjLarmpunkt(larmPunkterAlla, gpsNu({ korvyAktiv: korvyActive, korvyPos: gps.pos(), position: gps.pos() }), true)", NY],
  ["kontrollen av larmplatsen utelämnas", "larmVisning(larmVal, larmKontroll.rader)", "larmVisning(larmVal, [])", NY],
  // namnen som skickas in
  ["en prop utelämnas i sidan", "      {renderPlaneringObjektInfo({\n        acquireGpsWithFallback,\n", "      {renderPlaneringObjektInfo({\n", SIDA],
  ["en prop döps om i sidan", "        andrasRoll,\n        anteckningar,\n        avverkat,", "        andrasRoll,\n        anteckningar,\n        avverkat: avverkat,", SIDA],
  ["en extra prop skickas", "        ytaPulsTimerRef,\n        zoneTypes,\n      })}", "        ytaPulsTimerRef,\n        zoneTypes,\n        extraProp: 1,\n      })}", SIDA],
  ["sidan renderar inte kortet", "{renderPlaneringObjektInfo({", "{false && renderPlaneringObjektInfo({", SIDA],
  ["sidan lägger tillbaka IIFE:n", "{renderPlaneringObjektInfo({", "{(() => { return null; })() || renderPlaneringObjektInfo({", SIDA],
  ["kortet flyttas före frågan om radering", "      {raderaKommentarFraga && (", "      {renderPlaneringObjektInfo({} as any)}\n      {raderaKommentarFraga && (", SIDA],
  ["sidan importerar inte funktionen", "import { renderPlaneringObjektInfo } from '@/components/planering/PlaneringObjektInfo'", "import { renderPlaneringObjektInfo as renderPlaneringObjektInfoX } from '@/components/planering/PlaneringObjektInfo'", SIDA],
  ["tillståndet flyttar in i funktionen", "  const [infoStartVy, setInfoStartVy] = useState<'kort' | 'om' | 'klar' | 'oversikt'>('kort');", "  const [infoStartVyX, setInfoStartVy] = useState<'kort' | 'om' | 'klar' | 'oversikt'>('kort');", SIDA],
  ["funktionen får en hook", "export function renderPlaneringObjektInfo(p: any) {", "export function renderPlaneringObjektInfo(p: any) {\n  useState(0);", NY],
  ["funktionen läser localStorage", "export function renderPlaneringObjektInfo(p: any) {", "export function renderPlaneringObjektInfo(p: any) {\n  localStorage.getItem('x');", NY],
];

kor({ filer: [NY, SIDA], tester: TESTER, standardFil: NY, mutationer: M });
