// Flyttad ur components/planering/PlannerKarna.tsx (uppdelningen, steg 2A) — ordagrant, ingen ändring av innehållet.
import type { BasvagFarg } from '../basvag';

// iOS 13+: DeviceOrientationEvent.requestPermission finns bara i Safari och ingår inte i lib.dom.
export type DeviceOrientationMedTillstand = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

export interface Point {
  x: number;
  y: number;
}

// Händelse från mus (clientX/clientY) eller pekskärm (touches[0]) — de äldre canvas-hanterarna läser det som finns.
export type PekarEv = { stopPropagation: () => void; preventDefault: () => void } & (
  | { touches: ArrayLike<{ clientX: number; clientY: number }> }
  | { touches?: undefined; clientX: number; clientY: number }
);

export interface RoadCheckResult {
  status: 'loading' | 'ok' | 'warning' | 'error';
  nearestRoad?: {
    name: string;
    type: string;
    maxspeed?: number;
    ref?: string;
  };
  roadCategory?: 'allman' | 'kan_vara_allman' | 'enskild';
  requiresSpecialPermit?: boolean;
  generelltTillstandApplied?: boolean;
  tillstand: 'ej_sokt' | 'sokt' | 'beviljat';
  checklist?: boolean[];
  nearbyIntersection?: { distance: number };
  message?: string;
}

export interface Marker {
  id: number | string;   // nya markeringar får Date.now() (ett tal), de som lästs ur databasen kan ha text
  x?: number;           // symboler och pilar; linjer och zoner har path i stället
  y?: number;
  type?: string;
  avlaggNummer?: string;   // ett eget avläggs löpnummer (skotarläget, lib/skotarLass/avlagg): sätts en gång och behålls
  isMarker?: boolean;
  isArrow?: boolean;
  isZone?: boolean;
  isLine?: boolean;
  fromVidaTd?: string;  // "Justera gräns": denna boundary-markör kopierades från Vidas L_TRAKTDEL med denna nyckel → Vida-biten döljs (ärver bitens nummer)
  arrowType?: string;
  zoneType?: string;
  tradslag?: string; // gallringszon: valt huvudträdslag (tall/gran/lov) — färgar zonen, väljs i pickern före ritning
  lineType?: string;
  rotation?: number;
  // Pilar sparar numera geo direkt (lng/lat + angle) så de aldrig hänger på svgToLatLon/origo;
  // gamla pilar har bara x/y + rotation → renderas via svgToLatLon (dual-format, ingen försvinner).
  lng?: number;
  lat?: number;
  angle?: number;
  lng2?: number;         // kör upp och backa (vit dubbelpil): slutpunkten (startpunkten är lng/lat)
  lat2?: number;
  skal?: string;         // kör upp och backa: inget | blott | brant | stenigt | annat
  vagId?: string | number;   // kör upp och backa: vägen pilen börjar på
  path?: Point[];
  nummer?: number;      // basväg (mainRoad): automatiskt löpnummer — stabilt, återanvänds aldrig
  farg?: BasvagFarg;     // basväg (mainRoad): röd/gul/blå — heldragen i färgen. Saknas = ritas som förut (blå med gula streck)
  ordning?: number;      // väg (basväg/stickväg): plats i KÖRORDNINGEN (1, 2, 3 …). Saknas = vägen ingår inte (lib/korordning)
  riktningBak?: boolean; // väg i körordningen: körs från ritningens slut mot början. Saknas = ritriktningen
  korKlar?: string;      // väg i körordningen: ISO-tid då maskinen körde vägen. Saknas = inte körd
  risaPath?: Point[];   // basväg: delsträcka (SVG-punkter) som ska risas — ritas blå + geofence i körvy
  comment?: string;
  antal?: number; // miljöhänsyn: bara eternitytree/highstump — hur många träd/stubbar punkten representerar
  kod?: string;   // Grind: hänglåskoden (bara siffror). Visas i körvyn inom ~50 m. Aldrig i A4-rapporten.
  photoData?: string;   // GAMMALT: inbäddat base64-foto — nya foton går till Storage (photoPath)
  photoPath?: string;   // Storage-sökväg i bucketen markering-foton ({objekt_id}/{marker_id}.jpg)
  photoTs?: number;     // sätts vid varje uppladdning — tvingar ny signerad URL vid omtag
  photoAv?: string;     // fotografens medarbetar-id (nya foton). Bara fotografen eller admin byter fotot. Saknas = äldre foto utan fotograf
  photoAvNamn?: string; // fotografens namn, för visningen
  photoTaget?: string;  // när fotot togs (ISO)
  audioData?: string;  // base64-kodat ljud (audio/webm eller audio/mp4)
  notes?: { id: string; date: string; text?: string; audioData?: string }[];
  roadCheck?: RoadCheckResult;
}

// En symbol eller pil på kartan har SVG-läget x/y; linjer och zoner har path i stället (därför är x/y valfria på Marker).
export type MedXY = Marker & { x: number; y: number };
export const harXY = (m: Marker): m is MedXY => typeof m.x === 'number' && typeof m.y === 'number';
