// Flyttad ur components/planering/PlannerKarna.tsx (uppdelningen, steg 2B) — ordagrant, ingen ändring av innehållet.
export interface ChecklistItem {
  id: string;
  text: string;
  answer: boolean | null;
  fixed: boolean;
}

export interface TmaRoadHit {
  name: string;
  type: string;       // OSM highway tag
  maxspeed?: number;
  ref?: string;        // Vägnummer (E22, Rv 25, etc.)
  distance: number;    // Meter från traktgräns till väg
  category: 'allman' | 'kan_vara_allman' | 'enskild';
  skyddsklassad: boolean; // Kräver TMA klass 2+ (hög ÅDT-proxy)
  nearbyGeom?: { lat: number; lon: number }[]; // Vägsegment inom 50m
  closestPoint?: { lat: number; lon: number };  // Närmaste punkt på vägen
  wayId?: number;                                // OSM-väg: så att flera delars träffar på samma väg kan slås ihop (lib/tmaVagar)
  nearbyIdx?: number[];                          // vilka av vägens noder som ligger inom 50 m från den här delen
  wayGeom?: { lat: number; lon: number }[];      // vägens hela geometri
}

export interface TmaCheckResult {
  status: 'loading' | 'done' | 'error';
  roads: TmaRoadHit[];
  message?: string;
}

export interface SmhiWeather {
  status: 'loading' | 'done' | 'error';
  temp?: number;        // °C
  windSpeed?: number;   // m/s
  windDir?: number;     // grader (0=N, 90=E, 180=S, 270=W)
  windDirLabel?: string; // "N", "NE", "SV" etc.
  windArrow?: string;   // Unicode-pil
  precip?: number;      // nederbördskategori (0=ingen, 1=snö, 2=snö+regn, 3=regn, 4=duggregn, 5=hagel, 6=regn+åska)
  precipLabel?: string;
}

export interface TraktAnalysisHit {
  type: string;
  name: string;
  details?: string;
  warning?: string;
  url?: string;
  id?: string;
}

export interface TraktAnalysisResult {
  status: 'loading' | 'done' | 'error';
  hits: TraktAnalysisHit[];
  errors: string[];
  timestamp?: number;
}

export interface TraktData {
  volym: number;
  areal: number;
  // Beräknade data (auto-sparas vid volymberäkning)
  beraknad?: {
    volymHa?: number;
    totalVolym?: number;
    areal?: number;
    medeldiameter?: number;
    medelhojd?: number;
    grundyta?: number;
    tradslag?: { namn: string; volymHa: number; totalVolym: number; andel: number }[];
    skanningsAr?: number;
    sluAr?: number;
    // Körbarhet
    jordart?: string;
    jordartFordelning?: { namn: string; andel: number }[];
    medelLutning?: number;
    // Traktanalys
    restriktioner?: { type: string; name: string; details?: string; warning?: string }[];
    // Per-traktdel-cache för Vidas L_TRAKTDEL (körs EN gång per traktdel, sedan läses härifrån).
    // Nyckel = traktdelNyckel (TRDEL_ID). Överlever omöppning via trakt_data.
    vidaAnalys?: Record<string, { hits: TraktAnalysisHit[]; errors: string[]; at: number }>;
    // Tidsstämpel
    beraknadAt?: number;
    restriktionerAnalyseradAt?: number; // när tractanalysen (restriktioner) senast kördes — null = aldrig
  };
}

export interface PrognosSettings {
  terpipirangSvar: number;
  barighetDalig: number;
}

export interface ManuellPrognos {
  skordare: string;
  skotare: string;
}

export interface DimMaskin {
  maskin_id: string;
  modell: string | null;
  visningsnamn?: string | null; // admin-satt namn, visas före modell
  tillverkare: string | null;
  maskin_typ: string | null;   // 'Harvester' | 'Forwarder'
  klarar_typ: string | null;   // 'slutavverkning' | 'gallring' | 'bada' | null (null = okänt)
  extramaskin: boolean | null;
  aktiv_till: string | null;   // ISO-datum; satt = såld/utfasad
}
