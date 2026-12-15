// Fordon (/kontroller) — all text, alla tal och all gruppering i en ren vymodell. Sidorna ritar bara.
//
// Frågan vyn svarar på: "Behöver något fordon något just nu?" Bara datum: besiktning,
// brandskydd och cisternkontroll (lib/kontrolltyper FORDON_KONTROLLER). Service och försäkring visas inte här.
//
// Status visas alltid som ORD (Försenad, Snart, Datum saknas) — pricken förstärker bara.

import { berakna, laggTillManader, type Kontrollrad } from '@/lib/status';
import { KONTROLLTYPER, arFordonKontroll, type Kontrolltypnyckel, type Resurstyp } from '@/lib/kontrolltyper';
import {
  GRUPPER, fmtDatumKort, fmtDatumLang, fmtRelativDagar, fordonNamn, fordonUnder, type Resurs,
} from '@/lib/kontroller-format';

/** Fordon på hjul som går på väg: har vinterhjul och en besiktning att hålla reda på. En maskin eller tank har inga. */
export const HJUL_TYPER: readonly Resurstyp[] = ['bil', 'lastbil', 'slap'];

export function harHjul(typ: Resurstyp | null | undefined): boolean {
  return !!typ && HJUL_TYPER.includes(typ);
}

/** Fordon som läggs in med en besiktning — datumet är hela anledningen att fordonet finns i appen. */
export function kravBesiktning(typ: Resurstyp | null | undefined): boolean {
  return !!typ && KONTROLLTYPER.besiktning.galler.includes(typ);
}

const ISO_DATUM = /^\d{4}-\d{2}-\d{2}$/;

/**
 * "Besiktigas senast": ett riktigt kalenderdatum, inte före år 2000 och högst tre år fram (intervallet är
 * 12–24 månader — ett datum längre bort är en tangentbordsmiss). Ett passerat datum är OK: då är fordonet
 * försenat, och det är just det appen ska säga. Server och formulär använder samma regel.
 */
export function giltigtBesiktningsDatum(datum: string, idag: string): boolean {
  if (!ISO_DATUM.test(datum) || !ISO_DATUM.test(idag)) return false;
  const d = new Date(datum + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== datum) return false;
  return datum >= '2000-01-01' && datum <= laggTillManader(idag, 36);
}

export type Ton = 'rod' | 'orange' | 'dampad';
export type Lage = 'forsenad' | 'snart' | 'ok' | 'saknar';

export type Punkt = {
  kontrollId: string;
  resursId: string;
  typ: Kontrolltypnyckel;
  /** "Besiktning", "Brandskydd" … */
  kontroll: string;
  fordon: string;
  fordonUnder: string;
  lage: Lage;
  /** Dagar kvar (negativt = sen). Null när datum saknas. */
  dagar: number | null;
  forfall: string | null;
  /** Besiktningens datum har passerat — konsekvensen är körförbud och ska stå utskriven. */
  korforbud: boolean;
};

/**
 * Körförbud = en besiktning vars datum PASSERAT (dagar < 0). Sista giltiga dagen (dagar = 0) är "Försenad" i appen
 * men fordonet får fortfarande köras, så där står inget körförbud. Gäller bara besiktning — en försenad
 * brandkontroll är inget körförbud. Stämmer bara om datumet i appen är fordonets "besiktas senast".
 */
export function arKorforbud(typ: string, lage: Lage, dagar: number | null): boolean {
  return typ === 'besiktning' && lage === 'forsenad' && dagar != null && dagar < 0;
}

/** "Körförbud sedan i går", "Körförbud sedan 12 dagar". Bara för dagar < 0. */
export function korforbudText(dagar: number): string {
  return dagar === -1 ? 'Körförbud sedan i går' : `Körförbud sedan ${Math.abs(dagar)} dagar`;
}

/** Ordet och tonen för ett läge. Ok har inget ord — där står datumet. */
export function statusFor(lage: Lage): { ord: string; ton: Ton } | null {
  if (lage === 'forsenad') return { ord: 'Försenad', ton: 'rod' };
  if (lage === 'snart') return { ord: 'Snart', ton: 'orange' };
  if (lage === 'saknar') return { ord: 'Datum saknas', ton: 'dampad' };
  return null;
}

export function kontrollNamn(typ: string): string {
  return (KONTROLLTYPER as Record<string, { etikett: string }>)[typ]?.etikett ?? typ;
}

/** Fordonets kontroller som hör till fordonsvyn (aktiva, inte service). */
export function fordonsKontroller(r: Resurs): any[] {
  return (r.kontroll || []).filter((k: any) => k.aktiv !== false && arFordonKontroll(k.typ));
}

/**
 * Fordonets besiktning när den står som "Datum saknas" (fordon på hjul, inget datum och inget att räkna fram det ur).
 * Då frågar Ändra fordon efter datumet — annars går "Vet inte — fyll i senare" inte att infria.
 */
export function besiktningUtanDatum(r: Resurs): any | null {
  if (!kravBesiktning(r.typ)) return null;
  const k = fordonsKontroller(r).find(x => x.typ === 'besiktning');
  return k && punktFor(r, k).lage === 'saknar' ? k : null;
}

export function punktFor(r: Resurs, k: any): Punkt {
  const b = berakna(k as Kontrollrad, r.typ, r.matarstallning);
  const bas = {
    kontrollId: k.id, resursId: r.id, typ: k.typ as Kontrolltypnyckel, kontroll: kontrollNamn(k.typ),
    fordon: fordonNamn(r), fordonUnder: fordonUnder(r),
  };
  if (b.slag !== 'datum') return { ...bas, lage: 'saknar', dagar: null, forfall: null, korforbud: false };
  const lage: Lage = b.status === 'utgangen' ? 'forsenad' : b.status === 'snart' ? 'snart' : 'ok';
  return { ...bas, lage, dagar: b.dagar, forfall: b.forfall, korforbud: arKorforbud(k.typ, lage, b.dagar) };
}

/** "12 dagar sen", "om 24 dagar", "Datum saknas". */
export function tidText(p: Punkt): string {
  if (p.dagar == null) return 'Datum saknas';
  return fmtRelativDagar(p.dagar);
}

/** Raden under fordonet i listan: kontrollen och när, och för en besiktning som passerat säger den körförbud. */
export function listUnder(p: Punkt): string {
  if (p.lage === 'ok') return `${p.kontroll} · ${fmtDatumKort(p.forfall!)}`;
  if (p.lage === 'saknar') return p.kontroll;
  if (p.korforbud) return `${p.kontroll} · ${korforbudText(p.dagar!).toLowerCase()}`;
  return `${p.kontroll} · ${tidText(p)}`;
}

const LAGE_ORDNING: Record<Lage, number> = { forsenad: 0, snart: 1, saknar: 2, ok: 3 };

function sortera(punkter: Punkt[]): Punkt[] {
  return [...punkter].sort((a, b) =>
    LAGE_ORDNING[a.lage] - LAGE_ORDNING[b.lage]
    || (a.dagar ?? 1e9) - (b.dagar ?? 1e9)
    || a.fordon.localeCompare(b.fordon, 'sv'));
}

/** Det sämsta läget på ett fordon — styr raden i Alla fordon och fordonets svar. */
export function sammaLage(punkter: Punkt[]): Lage | null {
  if (punkter.length === 0) return null;
  return sortera(punkter)[0].lage;
}

// ── Listan ─────────────────────────────────────────────────────────────────

export type ListSvar =
  | { slag: 'tal'; tal: number; text: string; rad: string | null }
  | { slag: 'rad'; rubrik: string; rad: string | null };

export type FordonRad = { id: string; namn: string; under: string; status: { ord: string; ton: Ton } | null };

export type ListVy = {
  svar: ListSvar;
  forsenade: Punkt[];
  snart: Punkt[];
  saknar: Punkt[];
  senare: Punkt[];
  grupper: { key: string; label: string; fordon: FordonRad[] }[];
  antalFordon: number;
};

export function byggListVy(resurser: Resurs[]): ListVy {
  const punkter: Punkt[] = [];
  const perFordon = new Map<string, Punkt[]>();
  for (const r of resurser) {
    const egna = fordonsKontroller(r).map(k => punktFor(r, k));
    perFordon.set(r.id, egna);
    punkter.push(...egna);
  }
  const ordnade = sortera(punkter);
  const forsenade = ordnade.filter(p => p.lage === 'forsenad');
  const snart = ordnade.filter(p => p.lage === 'snart');
  const saknar = ordnade.filter(p => p.lage === 'saknar');
  const senare = ordnade.filter(p => p.lage === 'ok');

  let svar: ListSvar;
  if (forsenade.length > 0) {
    svar = { slag: 'tal', tal: forsenade.length, text: 'behöver göras nu', rad: snart.length > 0 ? `${snart.length} till snart` : null };
  } else if (snart.length > 0) {
    svar = { slag: 'tal', tal: snart.length, text: 'snart dags', rad: null };
  } else if (resurser.length === 0) {
    svar = { slag: 'rad', rubrik: 'Inga fordon än', rad: null };
  } else if (senare.length > 0) {
    const n = senare[0];
    svar = { slag: 'rad', rubrik: 'Allt är i ordning', rad: `Nästa: ${n.kontroll.toLowerCase()} ${n.fordon} ${fmtDatumKort(n.forfall!)}` };
  } else {
    svar = { slag: 'rad', rubrik: 'Inga datum inlagda', rad: 'Registrera när något senast gjordes, så räknar appen ned.' };
  }

  const grupper = GRUPPER.map(g => ({
    key: g.key,
    label: g.label,
    fordon: resurser
      .filter(r => g.typer.includes(r.typ))
      .map(r => {
        const lage = sammaLage(perFordon.get(r.id) ?? []);
        return { id: r.id, namn: fordonNamn(r), under: fordonUnder(r), status: lage && lage !== 'ok' ? statusFor(lage) : null };
      })
      .sort((a, b) => a.namn.localeCompare(b.namn, 'sv')),
  })).filter(g => g.fordon.length > 0);

  return { svar, forsenade, snart, saknar, senare, grupper, antalFordon: resurser.length };
}

// ── Ett fordon ─────────────────────────────────────────────────────────────

export type FordonSvar = { rubrik: string; rad: string | null; avvikelse: boolean };

export type KontrollRad = { kontrollId: string; titel: string; under: string; status: { ord: string; ton: Ton } | null };

export type HjulVy = { vinterhjul: string; forvaring: string | null };

/**
 * Vinterhjul och förvaring, för fordon på hjul. Ett fält man kan fylla i men aldrig läsa är värre än inget fält,
 * så det som sparas visas — och "Inte angivet" när ingen svarat (aldrig "Nej" för ett fordon ingen frågat om).
 */
export function hjulVy(r: Resurs): HjulVy | null {
  if (!harHjul(r.typ)) return null;
  const vinterhjul = r.har_vinterhjul === true ? 'Ja' : r.har_vinterhjul === false ? 'Nej' : 'Inte angivet';
  const text = (r.hjul_forvaring ?? '').trim();
  // Förvaringen visas när den är skriven, och som "Inte angivet" när hjulen finns men ingen sagt var.
  const forvaring = text || (r.har_vinterhjul === true ? 'Inte angivet' : null);
  return { vinterhjul, forvaring };
}

export function byggFordonVy(r: Resurs): { svar: FordonSvar; kontroller: KontrollRad[]; korforbud: string | null; hjul: HjulVy | null } {
  const punkter = sortera(fordonsKontroller(r).map(k => punktFor(r, k)));
  const forst = punkter[0];
  // Körförbudet står utskrivet även när något annat (en brandkontroll) är det som är mest försenat.
  const kf = punkter.find(p => p.korforbud);
  const korforbud = kf ? `${korforbudText(kf.dagar!)} – besiktningen har gått ut` : null;

  let svar: FordonSvar;
  if (!forst) {
    svar = { rubrik: 'Inga kontroller', rad: null, avvikelse: false };
  } else if (forst.lage === 'forsenad') {
    svar = { rubrik: `${forst.kontroll} är försenad`, rad: `Skulle gjorts ${fmtDatumLang(forst.forfall!)}`, avvikelse: true };
  } else if (forst.lage === 'snart') {
    svar = { rubrik: `${forst.kontroll} ${fmtRelativDagar(forst.dagar!)}`, rad: fmtDatumLang(forst.forfall!), avvikelse: false };
  } else if (forst.lage === 'saknar') {
    svar = { rubrik: 'Datum saknas', rad: 'Registrera när det senast gjordes, så räknar appen ned.', avvikelse: false };
  } else {
    svar = { rubrik: 'Allt är i ordning', rad: `Nästa: ${forst.kontroll.toLowerCase()} ${fmtDatumLang(forst.forfall!)}`, avvikelse: false };
  }

  const kontroller = punkter.map(p => ({
    kontrollId: p.kontrollId,
    titel: p.kontroll,
    under: p.forfall ? `${fmtDatumLang(p.forfall)} · ${tidText(p)}` : 'Datum saknas',
    status: p.lage === 'ok' || p.lage === 'saknar' ? null : statusFor(p.lage),
  }));

  return { svar, kontroller, korforbud, hjul: hjulVy(r) };
}

// ── Registrera ─────────────────────────────────────────────────────────────

/** Nästa datum när kontrollen görs `gjord`: + intervallet. Null = kontrollen har inget intervall, nästa datum måste skrivas. */
export function nastaDatum(k: any, gjord: string): string | null {
  if (!gjord || k?.intervall_manader == null) return null;
  return laggTillManader(gjord, k.intervall_manader);
}

/** Händelsens namn i historiken. Gamla händelser (service, reparation) visas som de heter. */
export const HANDELSE_LABEL: Record<string, string> = {
  besiktning: 'Besiktning',
  forsakring: 'Försäkring',
  brandskydd: 'Brandskydd',
  cisternkontroll: 'Cisternkontroll',
  service: 'Service',
  reparation: 'Reparation',
  byte: 'Byte',
  ovrigt: 'Övrigt',
};
