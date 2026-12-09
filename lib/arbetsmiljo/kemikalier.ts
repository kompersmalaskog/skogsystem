// KEMIKALIEFÖRTECKNINGEN (2026-11-03): varje produkt vi har, var den finns och dess säkerhetsdatablad (PDF).
// Svarar på "Har vi säkerhetsbladet för allt vi använder?". ALLA lägger till det de köpt (foto på etiketten, namn, var); förarna öppnar
// bladet; admin och skyddsombud byter blad, ändrar och tar bort. Saknas bladet får admin en push (am_kemikalie, kemikalieNotis.ts).
// Tabellen am_kemikalie och bucketen am-sdb (migrationerna 20261103135655_am_kemikalier.sql, 20261103141033_am_kemikalier_alla_lagger_till.sql). En gång om året går man igenom
// listan — det är årshjulets punkt Kemikalierna, som bockas av härifrån (samma tabell som i årshjulet).
//
// Ren logik utom läsning och skrivning längst ner. Texterna ändras HÄR.

import type { SupabaseClient } from '@supabase/supabase-js';

export const BUCKET = 'am-sdb';
export const MAX_MB = 20;

export type Kemikalie = {
  id: string;
  namn: string;
  varFinns: string | null;
  sdbSokvag: string | null;
  sdbTid: string | null;
  /** Foto på etiketten (faromärkningen syns där). */
  etikettSokvag: string | null;
  /** Faroangivelserna ur bladet (H350 …). null = bladet är inte läst än; [] = inga. */
  hKoder?: string[] | null;
  /** Var den finns: platsnycklar (maskin:<id> | plats:<uuid> | lastbil). null/[] = inte valt. */
  platser?: string[] | null;
  /** Hygieniskt gränsvärde enligt bladets avsnitt 8. null = står inte i bladet / inte läst. */
  gransvarde?: boolean | null;
};

/** Svaret överst. */
export function svar(k: readonly Kemikalie[]): { text: string; under: string | null; ton?: 'orange' } {
  if (k.length === 0) return { text: 'Inga produkter än', under: 'Lägg till oljor, sprayer och bränsle ni använder.' };
  const saknar = k.filter(x => !x.sdbSokvag).length;
  const produkter = k.length === 1 ? '1 produkt' : `${k.length} produkter`;
  if (saknar === 0) return { text: 'Säkerhetsblad finns för allt', under: produkter };
  return { text: saknar === 1 ? '1 saknar säkerhetsblad' : `${saknar} saknar säkerhetsblad`, under: produkter, ton: 'orange' };
}

/** De som saknar blad först, sedan i bokstavsordning. */
export function ordna(k: readonly Kemikalie[]): Kemikalie[] {
  return [...k].sort((a, b) => (a.sdbSokvag ? 1 : 0) - (b.sdbSokvag ? 1 : 0) || a.namn.localeCompare(b.namn, 'sv'));
}

/** Raden under namnet (när produkten inte står under en plats). */
export function radUnder(k: Kemikalie): string {
  return k.varFinns?.trim() || 'Var den finns är inte vald';
}

/** En fil som inte är en PDF eller är för stor stoppas innan något laddas upp. null = ok. */
/** Etikettens foto: en bild, högst 20 MB (komprimeras före uppladdning). null = ok. */
export function bildFel(f: { type: string; size: number }): string | null {
  if (!f.type.startsWith('image/')) return 'Välj en bild.';
  if (f.size > MAX_MB * 1024 * 1024) return `Bilden är större än ${MAX_MB} MB.`;
  return null;
}

export function filFel(f: { type: string; size: number; name: string }): string | null {
  const pdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
  if (!pdf) return 'Säkerhetsbladet måste vara en PDF.';
  if (f.size > MAX_MB * 1024 * 1024) return `Filen är större än ${MAX_MB} MB.`;
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Läsning och skrivning
// ---------------------------------------------------------------------------------------------------------------------------

type Rad = {
  id: string; namn: string; var_finns: string | null; sdb_sokvag: string | null; sdb_tid: string | null; etikett_sokvag?: string | null; h_koder?: string[] | null;
  platser?: string[] | null; gransvarde?: boolean | null;
};
const KOLUMNER = 'id, namn, var_finns, sdb_sokvag, sdb_tid, etikett_sokvag, h_koder';

/** Alla aktiva. null = kunde inte läsas (aldrig "inga produkter"). Saknas kolumnerna platser/gransvarde (migrationen inte körd) läses resten. */
export async function hamtaKemikalier(sb: SupabaseClient): Promise<Kemikalie[] | null> {
  let svar: { data: unknown[] | null; error: { code?: string; message?: string } | null } =
    await sb.from('am_kemikalie').select(`${KOLUMNER}, platser, gransvarde`).eq('aktiv', true);
  if (svar.error && arKolumnSaknas(svar.error)) svar = await sb.from('am_kemikalie').select(KOLUMNER).eq('aktiv', true);
  const { data, error } = svar;
  if (error) return null;
  return ((data ?? []) as Rad[]).map(r => ({
    id: r.id, namn: r.namn, varFinns: r.var_finns, sdbSokvag: r.sdb_sokvag, sdbTid: r.sdb_tid, etikettSokvag: r.etikett_sokvag ?? null, hKoder: r.h_koder ?? null,
    platser: r.platser ?? null, gransvarde: r.gransvarde ?? null,
  }));
}

function arKolumnSaknas(e: { code?: string; message?: string }): boolean {
  return e.code === '42703' || e.code === 'PGRST204' || /column .* does not exist/i.test(e.message ?? '');
}

/** Ladda upp ett blad (PDF) eller etikettens foto (JPEG). Sökvägen returneras, eller null vid fel. */
async function laddaUpp(sb: SupabaseClient, id: string, fil: Blob, slag: 'blad' | 'etikett' = 'blad'): Promise<string | null> {
  const sokvag = slag === 'blad' ? `${id}/${Date.now()}.pdf` : `${id}/etikett-${Date.now()}.jpg`;
  const { error } = await sb.storage.from(BUCKET).upload(sokvag, fil, { contentType: slag === 'blad' ? 'application/pdf' : 'image/jpeg', upsert: false });
  return error ? null : sokvag;
}

/** Ny produkt. Fotot och bladet är valfria. Fel = text, annars null. */
export async function laggTill(
  sb: SupabaseClient, namn: string, platser: readonly string[], fil: Blob | null, etikett: Blob | null = null, koder: string[] | null = null,
  gransvarde: boolean | null = null,
): Promise<string | null> {
  const n = namn.trim();
  if (!n) return 'Skriv vad produkten heter.';
  const id = crypto.randomUUID();
  let sokvag: string | null = null;
  let etikettSokvag: string | null = null;
  if (etikett) {
    etikettSokvag = await laddaUpp(sb, id, etikett, 'etikett');
    if (!etikettSokvag) return 'Kunde inte ladda upp fotot. Försök igen.';
  }
  if (fil) {
    sokvag = await laddaUpp(sb, id, fil);
    if (!sokvag) return 'Kunde inte ladda upp säkerhetsbladet. Försök igen.';
  }
  const rad: Record<string, unknown> = { id, namn: n.slice(0, 120), sdb_sokvag: sokvag };
  if (platser.length) rad.platser = [...new Set(platser)];
  if (etikettSokvag) rad.etikett_sokvag = etikettSokvag;
  if (sokvag && koder) rad.h_koder = koder;
  if (sokvag && koder && gransvarde !== null) rad.gransvarde = gransvarde;
  const { error } = await sb.from('am_kemikalie').insert(rad);
  return error ? 'Kunde inte spara just nu. Försök igen.' : null;
}

/** Byt (eller lägg till) säkerhetsbladet. Det gamla ligger kvar i bucketen. */
export async function bytBlad(
  sb: SupabaseClient, id: string, fil: Blob, koder: string[] | null = null, gransvarde: boolean | null = null,
): Promise<string | null> {
  const sokvag = await laddaUpp(sb, id, fil);
  if (!sokvag) return 'Kunde inte ladda upp säkerhetsbladet. Försök igen.';
  // Nytt blad: koderna och gränsvärdet läses om (null = inte lästa, läses i efterhand).
  const { data, error } = await sb.from('am_kemikalie').update({ sdb_sokvag: sokvag, h_koder: koder, gransvarde: koder ? gransvarde : null }).eq('id', id).select('id');
  if (error || !data || data.length === 0) return 'Kunde inte spara just nu. Försök igen.';
  return null;
}

/** Ändra var den finns (admin och skyddsombud). */
export async function andraPlatser(sb: SupabaseClient, id: string, platser: readonly string[]): Promise<string | null> {
  const { data, error } = await sb.from('am_kemikalie').update({ platser: [...new Set(platser)] }).eq('id', id).select('id');
  return error || !data || data.length === 0 ? 'Kunde inte spara just nu. Försök igen.' : null;
}

/** "Används inte längre": produkten försvinner ur listan men raderas aldrig. */
export async function taBort(sb: SupabaseClient, id: string): Promise<string | null> {
  const { data, error } = await sb.from('am_kemikalie').update({ aktiv: false }).eq('id', id).select('id');
  return error || !data || data.length === 0 ? 'Kunde inte ta bort just nu. Försök igen.' : null;
}

/** Länk till bladet eller fotot (privat bucket, 10 min). null = gick inte. */
export async function bladLank(sb: SupabaseClient, sokvag: string): Promise<string | null> {
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(sokvag, 600);
  return error || !data?.signedUrl ? null : data.signedUrl;
}

// ---------------------------------------------------------------------------------------------------------------------------
// Hittar appen inget blad: ett färdigt mejl till leverantören. Mottagaren fyller man i själv (appen vet inte var produkten köptes).
// ---------------------------------------------------------------------------------------------------------------------------

export function mejlLank(namn: string, tillverkare: string | null, avsandare: string | null): string {
  const produkt = tillverkare && !namn.toLowerCase().includes(tillverkare.toLowerCase()) ? `${tillverkare} ${namn}` : namn;
  const amne = `Säkerhetsdatablad för ${produkt}`;
  const text = [
    'Hej!',
    '',
    `Kan ni skicka säkerhetsdatabladet (SDB) för ${produkt}? Vi använder den i vår skogsverksamhet och behöver bladet enligt AFS 2023:10.`,
    '',
    'Tack på förhand!',
    avsandare ? `${avsandare}, Kompersmåla Skog AB` : 'Kompersmåla Skog AB',
  ].join('\n');
  return `mailto:?subject=${encodeURIComponent(amne)}&body=${encodeURIComponent(text)}`;
}

// ---------------------------------------------------------------------------------------------------------------------------
// FAROR UR BLADET (2026-11-04). Avsnitt 2 i ett säkerhetsdatablad listar produktens faroangivelser som koder (H350, H317 …).
// Appen läser koderna ur PDF:en när bladet läggs in, så ingen behöver läsa bladet för att se om produkten kan ge cancer eller allergi
// — de produkterna ska man titta på särskilt (AFS 2023:10: byt till en ofarligare om det går). Vanliga oljor har inga av dem.
// ---------------------------------------------------------------------------------------------------------------------------

// BARA AVSNITT 2 (2026-12-09, Martin). Avsnitt 3 listar varje ÄMNE i produkten med ämnets egna koder, och avsnitt 16 skriver ut alla
// koder i bladet. Läste appen hela bladet stod en märkfärg som "giftig" och "kan ge cancer" fast produkten som helhet inte är klassad så.
// Avsnitt 2 är produktens egen klassificering. Hittas det inte (bladet är skannat eller har annan uppställning) läses hela bladet som förut
// — hellre för många faror än för få.
const AVSNITT_2 = /(?:avsnitt|section|abschnitt|rubrik)?\s*(?<![\d.,])2\s*[:.\-–]?\s*(?:farliga egenskaper|faroidentifiering|identifiering av faror|hazards? identification|identification of the hazards?|hazard identification|mögliche gefahren|gefahrenidentifizierung)/i;
const AVSNITT_3 = /(?:avsnitt|section|abschnitt|rubrik)?\s*(?<![\d.,])3\s*[:.\-–]?\s*(?:sammansättning|composition|information on ingredients|zusammensetzung)/i;

/** Texten i avsnitt 2, eller null när avsnittet inte går att hitta. */
export function avsnitt2(text: string): string | null {
  // En innehållsförteckning ("2 Farliga egenskaper … 3 Sammansättning" på samma rad) är inget avsnitt: prova nästa rubrik.
  const alla = new RegExp(AVSNITT_2.source, 'gi');
  for (const start of text.matchAll(alla)) {
    const efter = text.slice((start.index ?? 0) + start[0].length);
    const slut = AVSNITT_3.exec(efter);
    if (!slut) return null;
    if (slut.index >= AVSNITT_MIN_TECKEN) return efter.slice(0, slut.index);
  }
  return null;
}
const AVSNITT_MIN_TECKEN = 80;

/** Produktens faroangivelser: koderna i avsnitt 2 (se ovan), annars i hela texten. */
export function hKoder(text: string): string[] {
  return allaHKoder(avsnitt2(text) ?? text);
}

/** Alla H-koder i texten, utan dubbletter, i nummerordning ("H 350" och "H350i" känns igen; "H360FD" behåller bokstäverna). */
export function allaHKoder(text: string): string[] {
  const ut = new Set<string>();
  for (const m of text.matchAll(/(?<![A-Za-z0-9])(EUH|H)\s?(\d{3})(i|[FfDd]{1,2})?(?![0-9])/g)) {
    if (m[1] === 'EUH') continue;
    const nr = Number(m[2]);
    if (nr < 200 || nr > 420) continue;
    ut.add(`H${m[2]}${m[3] ?? ''}`);
  }
  return [...ut].sort((a, b) => a.localeCompare(b, 'sv', { numeric: true }));
}

export type FaraSlag = 'cancer' | 'allergi' | 'gift' | 'fratande' | 'lungor' | 'brand' | 'dasig' | 'miljo';
export type Fara = { slag: FaraSlag; titel: string; gora: string; allvarlig: boolean; koder: string[] };

const FAROR: ReadonlyArray<{ slag: FaraSlag; titel: string; gora: string; allvarlig: boolean; test: (nr: number) => boolean }> = [
  { slag: 'cancer', titel: 'Kan ge cancer eller skada arvsmassan', gora: 'Byt till en ofarligare produkt om det går. Annars: handskar och bra ventilation, aldrig på huden.', allvarlig: true,
    test: n => [340, 341, 350, 351, 360, 361, 362].includes(n) },
  { slag: 'allergi', titel: 'Kan ge allergi', gora: 'Handskar. Låt den inte komma på huden eller andas in den.', allvarlig: true,
    test: n => n === 317 || n === 334 },
  { slag: 'gift', titel: 'Giftig', gora: 'Läs säkerhetsbladet innan du använder den.', allvarlig: true,
    test: n => [300, 301, 310, 311, 330, 331, 370, 372].includes(n) },
  // FRÄTANDE, LUNGOR, DÅSIG (2026-12-09). Utan dem stod bensinen och dieseln utan något om att de är farliga att få i lungorna,
  // och sprayer utan något om ångorna. H304 och H336 är inte allvarliga i listan: nästan varje olja har H304, och en orange rad på
  // varje olja vore brus. De står i produkten och i riskbedömningen.
  { slag: 'fratande', titel: 'Frätande – skadar hud och ögon', gora: 'Skyddsglasögon och handskar. Ha vatten nära till hands att skölja med.', allvarlig: true,
    test: n => n === 314 || n === 318 },
  { slag: 'lungor', titel: 'Farlig om den sväljs och kommer ner i lungorna', gora: 'Sug aldrig upp bränsle eller olja med munnen. Har någon svalt den: framkalla inte kräkning, ring 112.', allvarlig: false,
    test: n => n === 304 },
  { slag: 'brand', titel: 'Brandfarlig', gora: 'Ingen gnista eller öppen eld i närheten.', allvarlig: false,
    test: n => n >= 220 && n <= 228 },
  { slag: 'dasig', titel: 'Ångorna kan göra dig dåsig', gora: 'Använd den utomhus eller med dörren öppen.', allvarlig: false,
    test: n => n === 336 },
  { slag: 'miljo', titel: 'Farlig för vatten och fisk', gora: 'Spill i marken ska tas upp.', allvarlig: false,
    test: n => n === 400 || n === 410 || n === 411 },
];

/** Koderna som faror i vardagsord, allvarligast först. Okända koder visas inte (de flesta är irritation, yrsel …). */
export function faror(koder: readonly string[] | null | undefined): Fara[] {
  if (!koder) return [];
  const ut: Fara[] = [];
  for (const f of FAROR) {
    const traffar = koder.filter(k => f.test(Number(k.slice(1, 4))));
    if (traffar.length) ut.push({ slag: f.slag, titel: f.titel, gora: f.gora, allvarlig: f.allvarlig, koder: traffar });
  }
  return ut;
}

/** Raden i listan: de allvarliga farorna, annars null. */
export function faraRad(k: Pick<Kemikalie, 'hKoder'>): string | null {
  const a = faror(k.hKoder).filter(f => f.allvarlig);
  return a.length ? a.map(f => f.titel).join(' · ') : null;
}

/** Spara koderna (och gränsvärdet) på en produkt (admin, när ett äldre blad lästs i efterhand). */
export async function sparaKoder(sb: SupabaseClient, id: string, koder: string[], gransvarde: boolean | null = null): Promise<boolean> {
  let svar = await sb.from('am_kemikalie').update({ h_koder: koder, gransvarde }).eq('id', id).select('id');
  if (svar.error && arKolumnSaknas(svar.error)) svar = await sb.from('am_kemikalie').update({ h_koder: koder }).eq('id', id).select('id');
  return !svar.error && !!svar.data && svar.data.length > 0;
}

// ---------------------------------------------------------------------------------------------------------------------------
// FAROSYMBOLERNA (2026-12-09). Samma röda romber som på flaskan, räknade ur faroangivelserna (CLP-förordningen bilaga V).
// Bilderna ligger i public/ghs. En kod utan symbol (H229, H412, H413 …) ger ingen.
// ---------------------------------------------------------------------------------------------------------------------------

export type Piktogram = 'GHS01' | 'GHS02' | 'GHS03' | 'GHS04' | 'GHS05' | 'GHS06' | 'GHS07' | 'GHS08' | 'GHS09';

export const PIKTOGRAM_NAMN: Record<Piktogram, string> = {
  GHS01: 'Explosivt', GHS02: 'Brandfarligt', GHS03: 'Oxiderande', GHS04: 'Gas under tryck', GHS05: 'Frätande',
  GHS06: 'Giftigt', GHS07: 'Skadligt', GHS08: 'Hälsofarligt', GHS09: 'Miljöfarligt',
};

const PIKTOGRAM_KODER: ReadonlyArray<[Piktogram, readonly number[]]> = [
  ['GHS01', [200, 201, 202, 203, 204, 205, 240, 241]],
  ['GHS02', [220, 221, 222, 223, 224, 225, 226, 228, 241, 242, 250, 251, 252, 260, 261]],
  ['GHS03', [270, 271, 272]],
  ['GHS04', [280, 281]],
  ['GHS05', [290, 314, 318]],
  ['GHS06', [300, 301, 310, 311, 330, 331]],
  ['GHS07', [302, 312, 315, 317, 319, 332, 335, 336]],
  ['GHS08', [304, 334, 340, 341, 350, 351, 360, 361, 370, 371, 372, 373]],
  ['GHS09', [400, 410, 411]],
];

/** Symbolerna för koderna, i GHS-ordning. Utropstecknet (GHS07) visas inte när en starkare symbol redan säger samma sak (CLP art. 26). */
export function piktogram(koder: readonly string[] | null | undefined): Piktogram[] {
  if (!koder || koder.length === 0) return [];
  const nr = new Set(koder.map(k => Number(k.slice(1, 4))));
  const ut = new Set<Piktogram>();
  for (const [p, lista] of PIKTOGRAM_KODER) if (lista.some(n => nr.has(n))) ut.add(p);
  if (ut.has('GHS07')) {
    const kallor = PIKTOGRAM_KODER.find(([p]) => p === 'GHS07')![1].filter(n => nr.has(n));
    const bara = (tillatna: number[]) => kallor.every(n => tillatna.includes(n));
    if (ut.has('GHS06')) ut.delete('GHS07');
    else if (ut.has('GHS05') && bara([315, 319])) ut.delete('GHS07');
    else if (nr.has(334) && bara([315, 317, 319])) ut.delete('GHS07');
  }
  return PIKTOGRAM_KODER.map(([p]) => p).filter(p => ut.has(p));
}

export function piktogramBild(p: Piktogram): string {
  return `/ghs/${p.toLowerCase()}.svg`;
}

// ---------------------------------------------------------------------------------------------------------------------------
// GRÄNSVÄRDE (AFS 2023:10 7 kap. 6 §: förteckningen ska säga om produkten har ett hygieniskt gränsvärde). Står i bladets avsnitt 8.
// Appen säger bara JA när bladet nämner ett svenskt gränsvärde (NGV, KGV, takgränsvärde, AFS-hänvisning) eller ett yrkeshygieniskt
// gränsvärde (TWA/STEL), och NEJ bara när bladet uttryckligen säger att det inte finns något. Allt annat: "står inte i bladet" — aldrig en gissning.
// ---------------------------------------------------------------------------------------------------------------------------

const AVSNITT_8 = /(?:avsnitt|section|abschnitt|rubrik)?\s*(?<![\d.,])8\s*[:.\-–]?\s*(?:begränsning av exponeringen|exposure controls|begrenzung und überwachung der exposition)/i;
const AVSNITT_9 = /(?:avsnitt|section|abschnitt|rubrik)?\s*(?<![\d.,])9\s*[:.\-–]?\s*(?:fysikaliska|physical and chemical|physikalische)/i;

/** Texten i avsnitt 8, eller null när avsnittet inte går att hitta. */
export function avsnitt8(text: string): string | null {
  const alla = new RegExp(AVSNITT_8.source, 'gi');
  for (const start of text.matchAll(alla)) {
    const efter = text.slice((start.index ?? 0) + start[0].length);
    const slut = AVSNITT_9.exec(efter);
    if (!slut) return null;
    if (slut.index >= AVSNITT_MIN_TECKEN) return efter.slice(0, slut.index);
  }
  return null;
}

const GRANS_NEJ = [
  /(?:inga|saknar|saknas|finns inte|ej fastställ\w*|inte fastställ\w*)[^.;\n]{0,80}(?:gränsvärde|exponeringsgräns)\w*/gi,
  /(?:gränsvärde|exponeringsgräns)\w*[^.;\n]{0,80}(?:saknas|finns inte|finns ej|ej fastställ\w*|inte fastställ\w*)/gi,
  /(?:no|without)[^.;\n]{0,40}(?:occupational )?exposure limits?[^.;\n]{0,40}/gi,
  /(?:occupational )?exposure limits?[^.;\n]{0,60}(?:not (?:been )?established|not available|none)/gi,
  /keine[^.;\n]{0,60}grenzwert\w*/gi,
];
const GRANS_JA = /\b(?:NGV|KGV|TGV|TWA|STEL)\b|AFS\s*20\d\d\s*:\s*\d+|nivågränsvärde|korttidsgränsvärde|takgränsvärde|hygieniskt gränsvärde|arbetsplatsgrenzwert|\bAGW\b/i;

/** Har bladet ett hygieniskt gränsvärde? true/false när bladet säger det, null när det inte går att avgöra. */
export function gransvarde(text: string): boolean | null {
  const s8 = avsnitt8(text);
  if (s8 === null) return null;
  let rest = s8;
  let nej = false;
  for (const r of GRANS_NEJ) rest = rest.replace(r, () => { nej = true; return ' '; });
  if (GRANS_JA.test(rest)) return true;
  return nej ? false : null;
}

/** Texten om gränsvärdet i produkten. */
export function gransvardeText(g: boolean | null | undefined, harBlad: boolean): string {
  if (!harBlad) return 'Säkerhetsbladet saknas';
  if (g === true) return 'Ja – se avsnitt 8 i bladet';
  if (g === false) return 'Nej';
  return 'Står inte i bladet';
}

// ---------------------------------------------------------------------------------------------------------------------------
// SÄRSKILDA REGLER. Cancerframkallande, arvsmasseskadande och reproduktionstoxiska produkter i kategori 1A/1B (H340, H350, H360)
// har egna krav i AFS 2023:10 8 kap. 13–20 §§. Bara för dem står en rad; för allt annat säger appen ingenting.
// ---------------------------------------------------------------------------------------------------------------------------

export function arCmr(koder: readonly string[] | null | undefined): boolean {
  return !!koder && koder.some(k => /^H(340|350|360)/.test(k));
}

export const CMR_REGEL = 'Cancer- eller fosterskadande. Se om den kan bytas ut. Skriftlig instruktion. Lista över vem som använt den. (AFS 2023:10 8 kap.)';

// ---------------------------------------------------------------------------------------------------------------------------
// VAR DEN FINNS (2026-12-09). Platser man trycker på i stället för fri text: maskinerna i drift, lastbilen och inventariernas platser
// (hallen m.fl. — inte bilar och verkstäder, de behövs inte i kemikalielistan). Nyckeln sparas i am_kemikalie.platser, så ett nytt namn på en maskin följer med av sig självt.
// ---------------------------------------------------------------------------------------------------------------------------

export type PlatsSlag = 'skordare' | 'skotare' | 'lastbil' | 'hall' | 'bil' | 'verkstad' | 'annan';
export type Plats = { nyckel: string; namn: string; slag: PlatsSlag; ansvarig?: string | null };

export const LASTBIL: Plats = { nyckel: 'lastbil', namn: 'Lastbilen', slag: 'lastbil' };
const SLAG_ORDNING: PlatsSlag[] = ['skordare', 'skotare', 'lastbil', 'hall', 'bil', 'verkstad', 'annan'];

/** Ordningen: den egna maskinen först, sedan skördare, skotare, lastbilen, hallen, bilarna, verkstaden. */
export function ordnaPlatser(p: readonly Plats[], egen: string | null = null): Plats[] {
  return [...p].sort((a, b) =>
    (a.nyckel === egen ? 0 : 1) - (b.nyckel === egen ? 0 : 1)
    || SLAG_ORDNING.indexOf(a.slag) - SLAG_ORDNING.indexOf(b.slag)
    || a.namn.localeCompare(b.namn, 'sv'));
}

export function maskinNyckel(maskinId: string): string { return `maskin:${maskinId}`; }

export type Grupp = { nyckel: string | null; namn: string; produkter: Kemikalie[] };

/**
 * Listan per plats. Först de utan plats ("Plats inte vald"), sedan varje plats i platsordningen. En produkt som finns på två platser står
 * under båda. En nyckel som inte finns bland platserna längre (en såld maskin) samlas under "Annan plats", så ingen produkt försvinner.
 */
export function grupperaPaPlats(k: readonly Kemikalie[], platser: readonly Plats[], egen: string | null = null): Grupp[] {
  const kanda = new Map(platser.map(p => [p.nyckel, p]));
  const utan: Kemikalie[] = [];
  const per = new Map<string, Kemikalie[]>();
  const okand: Kemikalie[] = [];
  for (const x of k) {
    const egna = (x.platser ?? []).filter(Boolean);
    if (egna.length === 0) { utan.push(x); continue; }
    let okandHar = false;
    for (const n of new Set(egna)) {
      if (kanda.has(n)) per.set(n, [...(per.get(n) ?? []), x]);
      else if (!okandHar) { okand.push(x); okandHar = true; }
    }
  }
  const ut: Grupp[] = [];
  if (utan.length) ut.push({ nyckel: null, namn: 'Plats inte vald', produkter: ordna(utan) });
  for (const p of ordnaPlatser(platser, egen)) {
    const lista = per.get(p.nyckel);
    if (lista?.length) ut.push({ nyckel: p.nyckel, namn: p.namn, produkter: ordna(lista) });
  }
  if (okand.length) ut.push({ nyckel: 'okand', namn: 'Annan plats', produkter: ordna(okand) });
  return ut;
}

/** Raden under svaret: antal produkter, och hur många som saknar plats. */
export function svarUnder(k: readonly Kemikalie[]): { text: string; orange: string | null } {
  const produkter = k.length === 1 ? '1 produkt' : `${k.length} produkter`;
  const utan = k.filter(x => !(x.platser ?? []).length).length;
  return { text: produkter, orange: utan ? `${utan} utan plats` : null };
}

/** Platsernas namn för en produkt ("Giant · Lastbilen"), i platsordning. */
export function platsText(k: Pick<Kemikalie, 'platser'>, platser: readonly Plats[]): string | null {
  const valda = new Set(k.platser ?? []);
  const namn = ordnaPlatser(platser).filter(p => valda.has(p.nyckel)).map(p => p.namn);
  const okanda = [...valda].filter(n => !platser.some(p => p.nyckel === n)).length;
  if (okanda) namn.push(okanda === 1 ? 'Annan plats' : `${okanda} andra platser`);
  return namn.length ? namn.join(' · ') : null;
}

type MaskinRad = { maskin_id: string; visningsnamn: string | null; maskin_typ: string | null; aktiv_till: string | null };
type PlatsRad = { id: string; namn: string; typ: string | null; maskin_id: string | null; aktiv: boolean | null; ansvarig_medarbetare_id?: string | null };

/** Bygger platserna ur maskinerna i drift och inventariernas platser. Ren, så den går att pröva. */
export function byggPlatser(maskiner: readonly MaskinRad[], inv: readonly PlatsRad[], idag: string): Plats[] {
  const ut: Plats[] = [];
  for (const m of maskiner) {
    if (m.aktiv_till && m.aktiv_till < idag) continue;
    const slag: PlatsSlag | null = m.maskin_typ === 'Harvester' ? 'skordare' : m.maskin_typ === 'Forwarder' ? 'skotare' : null;
    if (!slag) continue;
    ut.push({ nyckel: maskinNyckel(m.maskin_id), namn: m.visningsnamn?.trim() || m.maskin_id, slag });
  }
  ut.push(LASTBIL);
  for (const p of inv) {
    if (p.aktiv === false || p.maskin_id) continue;
    // Bilar och verkstäder finns inte i kemikalielistan (Martin 2026-12-09): de behövs inte.
    if (p.typ === 'bil' || p.typ === 'verkstad') continue;
    const slag: PlatsSlag = p.typ === 'hall' ? 'hall' : p.typ === 'bil' ? 'bil' : p.typ === 'verkstad' ? 'verkstad' : 'annan';
    ut.push({ nyckel: `plats:${p.id}`, namn: p.namn, slag, ansvarig: p.ansvarig_medarbetare_id ?? null });
  }
  return ordnaPlatser(ut);
}

/** Alla platser att välja bland. null = kunde inte läsas. */
export async function hamtaPlatser(sb: SupabaseClient, idag: string): Promise<Plats[] | null> {
  const [m, p] = await Promise.all([
    sb.from('dim_maskin').select('maskin_id, visningsnamn, maskin_typ, aktiv_till'),
    sb.from('inventarie_plats').select('id, namn, typ, maskin_id, aktiv, ansvarig_medarbetare_id'),
  ]);
  if (m.error || p.error) return null;
  return byggPlatser((m.data ?? []) as MaskinRad[], (p.data ?? []) as PlatsRad[], idag);
}

// ---------------------------------------------------------------------------------------------------------------------------
// "FINNS HOS MIG OCKSÅ" (2026-12-09, Martin). Har arbetsledningen redan lagt in en produkt ska föraren inte lägga in den igen,
// bara trycka att den finns i hens maskin eller bil också. Förare har ingen allmän ändringsrätt på am_kemikalie, så det går via
// databasfunktionen am_kemikalie_min_plats, som bara lägger till eller tar bort EN plats (ta bort: bara den egna maskinen/bilen).
// ---------------------------------------------------------------------------------------------------------------------------

/**
 * Den inloggades egna platser: de egna maskinerna (enhetens och medarbetarradens) och bilarna där hen är ansvarig.
 * Den första maskinen står först, sedan platsordningen.
 */
export function minaPlatser(platser: readonly Plats[], maskiner: readonly (string | null)[], jag: string | null): Plats[] {
  const egna = new Set(maskiner.filter((m): m is string => !!m));
  return ordnaPlatser(platser.filter(p => egna.has(p.nyckel) || (!!jag && p.ansvarig === jag)), maskiner.find(m => !!m) ?? null);
}

/** Lägger till (eller tar bort) en plats på en produkt. Svarar med produktens nya platser, eller ett fel att visa. */
export async function minPlats(
  sb: SupabaseClient, id: string, plats: string, laggTill: boolean,
): Promise<{ platser: string[] } | { fel: string }> {
  const { data, error } = await sb.rpc('am_kemikalie_min_plats', { p_id: id, p_plats: plats, p_lagg_till: laggTill });
  if (error) {
    if (error.code === '42501') return { fel: 'Du kan bara ta bort din egen maskin.' };
    if (error.code === 'P0002') return { fel: 'Produkten finns inte längre.' };
    return { fel: 'Kunde inte spara just nu. Försök igen.' };
  }
  return { platser: Array.isArray(data) ? (data as string[]) : [] };
}

function ord(s: string): string[] {
  return s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(w => w.length >= 3);
}

/**
 * "Är det den här?" när någon lägger till: produkterna vars namn delar ett ord (minst 3 tecken) med det som skrivits, flest
 * gemensamma ord först, högst `max`. Inget skrivet = inga förslag (då är listan ovanför svaret).
 */
export function liknande(lista: readonly Kemikalie[], namn: string, max = 3): Kemikalie[] {
  const fraga = ord(namn);
  if (!fraga.length) return [];
  return lista
    .map(k => {
      const egna = ord(k.namn);
      const traff = fraga.filter(f => egna.some(e => e.startsWith(f) || f.startsWith(e))).length;
      return { k, traff };
    })
    .filter(x => x.traff > 0)
    .sort((a, b) => b.traff - a.traff || a.k.namn.localeCompare(b.k.namn, 'sv'))
    .slice(0, max)
    .map(x => x.k);
}
