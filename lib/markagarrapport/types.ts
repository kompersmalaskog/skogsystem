// Algoritmen är specifik för slutavverkning. Bmav-detektion fungerar inte
// i gallring där Bmav är default-sortiment för klent virke. Bygg inte ihop dem.

export type RotTyp = 'bmav' | 'avkap' | 'grade9' | null;
export type AvkapUtfall = 'lyckad' | 'misslyckad' | 'avkap-igen' | 'övrigt';

export interface MarkagarRapport {
  objekt: {
    objekt_id: string;
    namn: string | null;
    skogsagare: string | null;
    atgard: string | null;
    forsta_datum: string | null;
    operator: string;
    maskin: string;
  };
  oversikt: {
    yta_ha: number | null;
    yta_kalla: 'objekt.areal' | 'dim_objekt.areal_ha' | null;
    stammar: number;
    volym_m3sub: number;
    virkesvarde_kr: number;
  };
  karta: {
    stammar: Array<{
      lat: number;
      lng: number;
      dbh_mm: number | null;
      rot_typ: RotTyp;
      tradslag: string;       // normaliserad: 'GRAN' | 'TALL' | 'BJÖRK' | 'ÖVR LÖV' | ''
    }>;
  };
  tradslag: Array<{
    namn: string;
    volym_m3sub: number;
    andel_pct: number;
    stammar: number;
    medeldiameter_cm: number | null;
  }>;
  rotrota: {
    stammar_med_rot: number;
    bmav_count: number;
    avkap_count: number;
    grade9_count: number;
    /** Antal granar på objektet (nämnaren i pct_av_gran). */
    gran_stammar: number;
    /** Granar med röta (Bmav + avkap; täljaren i pct_av_gran). */
    gran_med_rot: number;
    pct_av_gran: number;
    rotpaverkad_volym_m3: number;
    rotpaverkad_pct: number;
    vardeforlust_kr: number;
    vardeforlust_pct: number;
    rotandel_pct: number;
  };
  avkap_skicklighet: {
    totalt: number;
    lyckade: number;
    raddat_kr: number;
    raddad_volym_m3: number;        // SUM(stock2.volym) för de lyckade avkap
    utfall: { lyckad: number; misslyckad: number; avkap_igen: number; ovrigt: number };
  };
  fordelning: Array<{
    grupp: string;                  // 'Timmer' | 'Klentimmer' | 'Kubb' | 'Massa' | 'Energi' | 'Övrigt'
    volym_m3sub: number;
    volym_andel_pct: number;
    varde_kr: number;
    varde_andel_pct: number;
  }>;
  timmer_top2: Array<{
    sortiment_namn: string;
    total_volym_m3sub: number;
    dimensioner: Array<{
      dia_klass: string;
      dia_min_mm: number;
      dia_max_mm: number;
      volym_m3sub: number;
      pris_per_m3: number | null;
    }>;
  }>;
  stubbar: { behandlade: number; totalt: number };
  sortiment: Array<{
    sortiment_id: string;
    namn: string;
    tradslag: string;
    klass: string | null;
    stockar: number;
    volym_m3sub: number;
    varde_kr: number;
  }>;
  /**
   * Slutrapporten (Martin 2026-12-01): när, hur grovt, mättes det rätt, vad sparades, var ligger virket, vem man frågar.
   * Valfri — äldre fixturer och tester saknar den; vyn utelämnar då delarna. null i ett fält = gick inte att läsa eller
   * finns inte, och då står ingen rad (aldrig en gissning).
   */
  slut?: Slutdata;
  debug?: {
    massa_pris_per_maskin: Record<string, number>;
    timmer_pris_per_maskin: Record<string, number>;
  };
}

export type AggregateResult =
  | { status: 'ok'; data: MarkagarRapport }
  | { status: 'objekt_saknas' }
  | { status: 'ej_implementerad'; atgard: string | null }
  | { status: 'ingen_data'; reason: 'inga_hpr_filer' | 'ingen_detalj_stock' };

export interface Slutdata {
  /** Avverkningen i omgångar: ett uppehåll på mer än 7 dagar mellan fällningsdagar delar (svensk dag). */
  omgangar: Array<{ fran: string; till: string; stammar: number; lat: number | null; lng: number | null }>;
  /** Antal träd per grovleksklass (diameter i brösthöjd, cm). till = null: "och grövre". */
  grovlek: Array<{ fran_cm: number; till_cm: number | null; stammar: number }>;
  /** Gran och tall från 30 cm: hur många av dem gav minst en timmerstock. */
  grova_barr: { totalt: number; timmer: number };
  /** Björkens virke per grupp (Timmer/Kubb/Massa/Energi/Övrigt), m³ — bara för andelen. */
  bjork: Record<string, number>;
  /** Kontrollmätningar av skördarens mätning på objektet (kalibrering_kontroller). null = kunde inte läsas. */
  kontroller: number | null;
  /** Stockarnas längd mot apteringsfönstret (objektets tillåtna min/max per sortiment). null = inget fönster. */
  langder: { bedomda: number; utanfor: number } | null;
  grot: { anpassad: boolean; hamtad: string | null };
  /** Hänsyn som sattes ut på trakten, per sort. */
  hansyn: Array<{ typ: string; antal: number }>;
  /** Foton på hänsynen (signerade, kortlivade adresser). */
  foton: Array<{ url: string; typ: string; kommentar: string | null }>;
  /** Avlägg: egna + Vidas. */
  avlagg: number;
  /** Dag då allt virke var framkört. null = inte färdigskotat (eller okänt). */
  skotning_klar: string | null;
  /** Skördningen klar (dim_objekt), annars null. */
  skordning_klar: string | null;
  bolag: string | null;
  inkopare: { namn: string; tel: string | null } | null;
  kontakt: { namn: string; tel: string | null } | null;
  egenkontroll: 'klar' | 'pagaende' | 'saknas' | null;
}
