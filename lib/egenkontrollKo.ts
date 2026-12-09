// KÖN FÖR EGENKONTROLLEN: svar, avvikelser, kommentarer och foton sparas LOKALT först och skickas när nätet finns — samma sätt som resten av appen
// (markeringskön, fotokön, kartkommentarerna). En sak räknas som sparad när den ligger i kön, inte när servern svarat.
//
// Varför (Martin 2026-12-02, egenkontroll på Edestad och Bågskyttebanan): 19 svar kom fram men inget av fotona och ingen kommentar. Databasen tog
// emot allt när det provades i efterhand — det var täckningen. Svaren är små och hann fram mellan svackorna; ett foto är 0,3–2 MB och behöver nät
// hela vägen, och egenkontrollen skickade direkt utan kö: gick det inte, sparades ingenting och inget försökte igen.
//
// Den här filen är REN logik: lagret och skrivningarna kommer in utifrån (lib/egenkontrollKoKopplad.ts kopplar Supabase och IndexedDB), så allt
// går att testa utan webbläsare.
//
// REGLER:
//  - Kön körs i ordning (seq). En sak som inte kom fram BLOCKERAR senare saker på samma punkt (så en gammal kommentar aldrig skriver över en ny),
//    men aldrig andra punkter: ett stort foto som väntar stoppar inte svaren.
//  - Senaste vinner LOKALT: ett nytt svar ersätter ett väntande svar på samma punkt, ett Ångra på ett svar som inte nått servern tar bara bort
//    det, en ny kommentar ersätter en väntande. Det som just nu skickas rörs aldrig (det kan redan ha kommit fram).
//  - Ett fel som inte blir bättre av ett nytt försök (rundan är avslutad, punkten finns inte) ger upp posten och SÄGS — det ligger kvar med sitt
//    fel tills någon tar bort det. Allt annat (inget nät, utgången session, serverfel) försöks igen: 5 s, 10 s … högst 2 min.
//  - Allt är idempotent: fotot har ett id från appen och laddas upp utan överskrivning (finns redan = kom fram förra gången), raden skrivs med
//    samma id (23505 = finns redan). Uppdateringar sätter samma värden igen.

export type KoTyp =
  | 'svar' | 'angra' | 'avvikelse' | 'kommentar' | 'foto' | 'rundkommentar' | 'observation' | 'notering' | 'orsak'
  | 'obsandra' | 'obsbort' | 'provyta' | 'provytahopp' | 'stubbe' | 'noteringandra' | 'noteringbort';

/** Provytans mätvärden som de skrivs (samma fält som sparaProvyta i lib/egenkontroll.ts). */
export type KoProvytaMatning = {
  antalFrisk: number; antalSkadad: number; stickvagsbreddM: number | null; stickvagsavstandM: number | null;
  grundytaM2Ha: number | null; markessnitslad: boolean; noggrannhetM: number | null; kommentar: string | null;
};

interface KoBas {
  /** Postens id (också nyckeln i lagret). */
  nyckel: string;
  /** Ordning i kön — bara en växande räknare per enhet. */
  seq: number;
  rundaId: string;
  skapad: number;
  forsok: number;
  /** Tidigast nästa försök (ms). */
  nastaForsok: number;
  /** Satt = gav upp (ett fel som inte blir bättre). Visas, försöks inte igen. */
  fel: string | null;
}

export type KoPost =
  | (KoBas & { typ: 'svar'; punktId: string; del: 'plan' | 'utforande'; status: string; tid: string })
  | (KoBas & { typ: 'angra'; punktId: string; del: 'plan' | 'utforande'; svar: string })
  | (KoBas & { typ: 'avvikelse'; punktId: string; avvikelseTyp: string; kommentar: string | null; lat: number | null; lng: number | null; tid: string })
  | (KoBas & { typ: 'kommentar'; punktId: string; kommentar: string | null })
  /** Ett foto på en punkt (punktId) eller, sedan 2026-12-09, på en provyta (provytaId, punktId null). Aldrig båda. */
  | (KoBas & {
      typ: 'foto'; fotoId: string; punktId: string | null; provytaId?: string | null; sokvag: string; buf: ArrayBuffer; mime: string;
      lat: number | null; lng: number | null; tagen: string; uppladdad: boolean;
    })
  | (KoBas & { typ: 'rundkommentar'; kommentar: string | null })
  /**
   * En NY observation (fotoflödet, 2026-12-03). Raden skapas med appens id, så ett omförsök är ofarligt (23505 = kom fram förra gången).
   * Den ligger i samma "fil" som punkten (`punkt:id`), och fotona som hör till den väntar på raden: ett foto vars punkt inte finns än får
   * 23503 och försöker igen i stället för att ge upp.
   */
  | (KoBas & { typ: 'observation'; punktId: string; ton: string; obsTyp: string; kommentar: string | null; lat: number; lng: number; tid: string })
  /**
   * En NY notering. På ett foto (fotoId satt; också ritad INNAN fotot sparades, 2026-12-04) ligger den i fotots fil (`foto:<id>`) så den
   * skickas efter fotot; på kartan (fotoId null, 2026-12-09) i sin egen fil. Appens id (23505 = kom fram förra gången). Fotot: [u, v] i
   * bildens koordinater och förskjutningen redan klämd (klamEtikett). Kartan: [lng, lat] och ingen förskjutning (dx/dy null).
   */
  | (KoBas & {
      typ: 'notering'; noteringId: string; fotoId: string | null; ntyp: 'punkt' | 'linje'; pil: boolean; etikett: string; avsikt: string;
      koordinater: [number, number][]; dx: number | null; dy: number | null;
    })
  /**
   * Orsaken till ett Dåligt foto (2026-12-04, lib/egenkontrollOrsak.ts). Samma fil som observationen (`punkt:id`), så den skickas efter
   * raden. En upsert på punkten: ändras valet ersätter den nya posten den gamla i telefonen, och servern behåller sin kontext.
   */
  | (KoBas & { typ: 'orsak'; punktId: string; orsaker: string[]; foreslaget: string[]; atgard: string | null })
  // ── 2026-12-09: det sista som skrevs direkt mot servern går också via kön ─────────────────────────────────────────
  /** Ändrad ton, typ och kommentar på en observation ("Notera här" öppnad igen). Väntar observationen själv skrivs ändringen in i den. */
  | (KoBas & { typ: 'obsandra'; punktId: string; ton: string; obsTyp: string; kommentar: string | null })
  /** Borttagen observation. Väntar den själv försvinner den och allt som hör till den ur telefonen — inget skickas. */
  | (KoBas & { typ: 'obsbort'; punktId: string })
  /** Provytans mätning (`yta:<id>`). Senaste vinner: en ny mätning eller överhoppning ersätter en som väntar. */
  | (KoBas & { typ: 'provyta'; provytaId: string; matning: KoProvytaMatning; tid: string })
  /** Provytan hoppas över med ett skäl. */
  | (KoBas & { typ: 'provytahopp'; provytaId: string; skal: string; tid: string })
  /**
   * En stubbe: bilden, täckningsgraden och punktens nya medelvärde. Ligger i punktens fil så medelvärdena räknas i ordning. Fotot har
   * appens id: ett omförsök efter att raden skrivits räknar bara om medelvärdet (23505 = fotot finns redan).
   */
  | (KoBas & {
      typ: 'stubbe'; punktId: string; fotoId: string; sokvag: string; buf: ArrayBuffer; mime: string; tackningsgrad: number;
      lat: number | null; lng: number | null; tagen: string; uppladdad: boolean;
    })
  /** Ändrad text, avsikt och (på ett foto) förskjutning. Väntar noteringen själv skrivs ändringen in i den. dx/dy null = rör inte. */
  | (KoBas & { typ: 'noteringandra'; noteringId: string; fotoId: string | null; etikett: string; avsikt: string; dx: number | null; dy: number | null })
  /** Borttagen notering. Väntar den själv försvinner den ur telefonen och inget skickas. */
  | (KoBas & { typ: 'noteringbort'; noteringId: string; fotoId: string | null });

/** Det anroparen ger — resten fylls i av kön. */
export type NyPost = KoPost extends infer P ? (P extends KoPost ? Omit<P, keyof KoBas> & { rundaId: string } : never) : never;

export interface KoLager {
  put(p: KoPost): Promise<void>;
  alla(): Promise<KoPost[]>;
  ta(nyckel: string): Promise<void>;
}

/** Svaret från en skrivning. `rad` är det servern sparade (en punkt eller en runda) — sidan lägger in det i sitt minne. */
export type Utfall =
  | { typ: 'ok'; rad?: unknown }
  | { typ: 'igen'; orsak?: string; /** Fotot hann upp men raden skrevs inte — ladda inte upp det igen. */ uppladdad?: boolean }
  | { typ: 'ge_upp'; fel: string };

export interface KoDeps {
  lager: KoLager;
  /** Skickar EN post. Kastar aldrig för nätfel — klassar själv (se lib/egenkontrollKoKopplad.ts). */
  skicka: (p: KoPost) => Promise<Utfall>;
  /** false = ingen session just nu: vänta, försök inte (annars ger behörighetsfelen upp riktiga saker). */
  kanSkicka?: () => Promise<boolean>;
  nu?: () => number;
  id?: () => string;
  /** Något i kön ändrades. */
  paForandring?: () => void;
  /** En post kom fram — anropas INNAN den tas ur kön, så sidan hinner lägga in serverns rad. */
  paSkickad?: (p: KoPost, rad: unknown) => void;
}

/** 5 s, 10 s, 20 s … högst 2 min. Kort: i skogen kommer nätet och går, och en kö som sover i 15 min när det finns täckning är värdelös. */
/** Tom text eller bara mellanslag = null, annars texten utan mellanslag i ändarna (samma regel som lib/egenkontroll.ts). */
export function tomtEllerNull(varde: unknown): string | null {
  if (typeof varde !== 'string') return null;
  const text = varde.trim();
  return text === '' ? null : text;
}

export const backoffMs = (forsok: number) => Math.min(120_000, 5_000 * 2 ** Math.max(0, forsok - 1));

/** Vilken "fil" en post skriver i: posterna i samma fil skickas i ordning, olika filer oberoende av varandra. */
export function koFil(
  p: Pick<KoPost, 'typ' | 'rundaId'> & { punktId?: string | null; fotoId?: string | null; provytaId?: string | null; noteringId?: string },
): string {
  if (p.typ === 'foto') return `foto:${p.fotoId}`;
  // En notering och dess ändringar i SAMMA fil: på ett foto fotots (den skickas efter fotot), på kartan sin egen.
  if (p.typ === 'notering' || p.typ === 'noteringandra' || p.typ === 'noteringbort') return p.fotoId ? `foto:${p.fotoId}` : `notering:${p.noteringId}`;
  if (p.typ === 'provyta' || p.typ === 'provytahopp') return `yta:${p.provytaId}`;
  if (p.typ === 'rundkommentar') return `runda:${p.rundaId}`;
  return `punkt:${p.punktId}`;
}

export function skapaEgenkontrollKo(d: KoDeps) {
  const nu = d.nu ?? (() => Date.now());
  const nyttId = d.id ?? (() => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`));
  const andrad = () => { try { d.paForandring?.(); } catch { /* */ } };
  /** Posten som skickas just nu — den ersätts eller tas aldrig bort lokalt (den kan redan ha kommit fram). */
  let skickas: string | null = null;
  let pagar: Promise<void> | null = null;
  /** Ett varv till efter det som pågår ('tvinga' hoppar över väntetiden). */
  let igen: null | 'ja' | 'tvinga' = null;
  let seqRaknare = 0;

  async function nastaSeq(): Promise<number> {
    const alla = await d.lager.alla();
    const hogst = alla.reduce((m, p) => Math.max(m, p.seq), 0);
    seqRaknare = Math.max(seqRaknare, hogst) + 1;
    return seqRaknare;
  }

  /**
   * Lägger till en post. SENASTE VINNER LOKALT: väntande poster som den nya gör överflödig tas bort (aldrig den som skickas just nu).
   * Returnerar false när posten inte behövs (Ångra på ett svar som aldrig lämnade telefonen — båda är borta).
   */
  async function laggTill(ny0: NyPost): Promise<boolean> {
    // Kommentarer sparas som i databasen: tom text eller bara mellanslag = ingen kommentar.
    const ny = ('kommentar' in ny0 ? { ...ny0, kommentar: tomtEllerNull(ny0.kommentar) } : ny0) as NyPost;
    const alla = (await d.lager.alla()).filter((p) => p.nyckel !== skickas && !p.fel);
    const sammaPunkt = (p: KoPost) =>
      'punktId' in p && 'punktId' in ny && p.typ !== 'foto' && p.typ !== 'stubbe' && p.punktId === (ny as { punktId: string }).punktId;
    // Allt i telefonen som hör till en punkt: dess egna poster, dess foton och orsak. (Används när en observation tas bort.)
    const horTillPunkt = (p: KoPost, punktId: string) => 'punktId' in p && p.punktId === punktId;
    const bort: KoPost[] = [];

    if (ny.typ === 'angra') {
      // Svaret som ångras har inte lämnat telefonen: ta bara bort det. Inget Ångra behöver skickas.
      const ej = alla.filter((p) => sammaPunkt(p) && p.typ === 'svar' && p.status === ny.svar);
      if (ej.length > 0) {
        for (const p of ej) await d.lager.ta(p.nyckel);
        andrad();
        return false;
      }
    }
    if (ny.typ === 'svar' || ny.typ === 'angra' || ny.typ === 'avvikelse') {
      bort.push(...alla.filter((p) => sammaPunkt(p) && (p.typ === 'svar' || p.typ === 'angra' || p.typ === 'avvikelse')));
    }
    if (ny.typ === 'kommentar') bort.push(...alla.filter((p) => sammaPunkt(p) && p.typ === 'kommentar'));
    if (ny.typ === 'avvikelse') bort.push(...alla.filter((p) => sammaPunkt(p) && p.typ === 'kommentar'));
    // En kommentar på en observation som inte lämnat telefonen: skriv in den i observationsposten i stället (raden finns inte än).
    if (ny.typ === 'kommentar') {
      const obs = alla.find((p) => p.typ === 'observation' && p.punktId === ny.punktId);
      if (obs) { await d.lager.put({ ...obs, kommentar: ny.kommentar } as KoPost); andrad(); return true; }
    }
    if (ny.typ === 'orsak') bort.push(...alla.filter((p) => p.typ === 'orsak' && p.punktId === ny.punktId));

    // OBSERVATIONEN: väntar den själv i telefonen skrivs ändringen in i den, och en borttagning tar bort den och allt som hör till
    // den — då behöver servern aldrig höra talas om den.
    if (ny.typ === 'obsandra' || ny.typ === 'obsbort') {
      const obs = alla.find((p) => p.typ === 'observation' && p.punktId === ny.punktId);
      if (obs && ny.typ === 'obsandra') {
        await d.lager.put({ ...obs, ton: ny.ton, obsTyp: ny.obsTyp, kommentar: ny.kommentar } as KoPost);
        for (const p of alla.filter((q) => q.typ === 'kommentar' && q.punktId === ny.punktId)) await d.lager.ta(p.nyckel);
        andrad();
        return true;
      }
      if (obs && ny.typ === 'obsbort') {
        for (const p of alla.filter((q) => horTillPunkt(q, ny.punktId))) await d.lager.ta(p.nyckel);
        andrad();
        return false;
      }
      bort.push(...alla.filter((p) => p.typ === 'obsandra' && p.punktId === ny.punktId));
      bort.push(...alla.filter((p) => p.typ === 'kommentar' && p.punktId === ny.punktId));
      // Borttagen på servern: foton och orsaken som väntar skulle aldrig få någon rad att hänga på.
      if (ny.typ === 'obsbort') bort.push(...alla.filter((p) => (p.typ === 'foto' || p.typ === 'orsak') && p.punktId === ny.punktId));
    }
    if (ny.typ === 'provyta' || ny.typ === 'provytahopp') {
      bort.push(...alla.filter((p) => (p.typ === 'provyta' || p.typ === 'provytahopp') && p.provytaId === ny.provytaId));
    }
    // NOTERINGEN: samma sak som observationen.
    if (ny.typ === 'noteringandra' || ny.typ === 'noteringbort') {
      const not = alla.find((p) => p.typ === 'notering' && p.noteringId === ny.noteringId);
      const andringar = alla.filter((p) => p.typ === 'noteringandra' && p.noteringId === ny.noteringId);
      if (not && ny.typ === 'noteringandra') {
        await d.lager.put({ ...not, etikett: ny.etikett, avsikt: ny.avsikt, ...(ny.dx != null && ny.dy != null ? { dx: ny.dx, dy: ny.dy } : null) } as KoPost);
        andrad();
        return true;
      }
      if (not && ny.typ === 'noteringbort') {
        await d.lager.ta(not.nyckel);
        for (const p of andringar) await d.lager.ta(p.nyckel);
        andrad();
        return false;
      }
      // Förra ändringen bar en förskjutning (etiketten flyttad) och den nya bara texten: förskjutningen följer med.
      const forra = andringar.filter((p) => p.typ === 'noteringandra' && p.dx != null).pop() as Extract<KoPost, { typ: 'noteringandra' }> | undefined;
      if (ny.typ === 'noteringandra' && ny.dx == null && forra) { (ny as { dx: number | null }).dx = forra.dx; (ny as { dy: number | null }).dy = forra.dy; }
      bort.push(...andringar);
    }
    if (ny.typ === 'rundkommentar') bort.push(...alla.filter((p) => p.typ === 'rundkommentar' && p.rundaId === ny.rundaId));

    for (const p of bort) await d.lager.ta(p.nyckel);
    const post = { ...ny, nyckel: nyttId(), seq: await nastaSeq(), skapad: nu(), forsok: 0, nastaForsok: 0, fel: null } as KoPost;
    await d.lager.put(post);
    andrad();
    return true;
  }

  /** Tar bort en post som gett upp (knappen "Släng" i rundan). */
  async function slang(nyckel: string): Promise<void> {
    if (nyckel === skickas) return;
    await d.lager.ta(nyckel);
    andrad();
  }

  async function poster(rundaId?: string): Promise<KoPost[]> {
    const alla = (await d.lager.alla()).sort((a, b) => a.seq - b.seq);
    return rundaId ? alla.filter((p) => p.rundaId === rundaId) : alla;
  }

  /** Ett varv över kön. `tvinga` hoppar över väntetiden (nätet kom tillbaka, appen öppnades, man trycker Avsluta). Ett varv i taget. */
  function kor(tvinga = false): Promise<void> {
    // Pågår ett varv: be om ett till efteråt, så en post som lades till under varvet skickas direkt och inte först vid nästa trigger.
    if (pagar) { igen = tvinga || igen === 'tvinga' ? 'tvinga' : 'ja'; return pagar; }
    pagar = (async () => {
      do {
        const tv = tvinga || igen === 'tvinga';
        igen = null;
        if (d.kanSkicka && !(await d.kanSkicka())) return;
        const lista = (await d.lager.alla()).filter((p) => !p.fel).sort((a, b) => a.seq - b.seq);
        const blockerade = new Set<string>();
        for (const p0 of lista) {
          const fil = koFil(p0 as KoPost & { punktId?: string; fotoId?: string });
          if (blockerade.has(fil)) continue;
          // Kan ha ersatts eller tagits bort medan vi skickade något annat.
          const p = (await d.lager.alla()).find((x) => x.nyckel === p0.nyckel);
          if (!p || p.fel) continue;
          if (!tv && p.nastaForsok > nu()) { blockerade.add(fil); continue; }
          skickas = p.nyckel;
          let utfall: Utfall;
          try {
            utfall = await d.skicka(p);
          } catch (e) {
            utfall = { typ: 'igen', orsak: e instanceof Error ? e.message : String(e) };
          } finally {
            skickas = null;
          }
          if (utfall.typ === 'ok') {
            try { d.paSkickad?.(p, utfall.rad); } catch { /* */ }
            await d.lager.ta(p.nyckel);
            andrad();
          } else if (utfall.typ === 'ge_upp') {
            await d.lager.put({ ...p, fel: utfall.fel });
            blockerade.add(fil);
            andrad();
          } else {
            // Fotot kan ha hunnit upp utan att raden skrevs: spara det, så laddas det inte upp igen.
            const uppe = (p.typ === 'foto' || p.typ === 'stubbe') && utfall.uppladdad === true;
            await d.lager.put({ ...p, ...(uppe ? { uppladdad: true } : null), forsok: p.forsok + 1, nastaForsok: nu() + backoffMs(p.forsok + 1) } as KoPost);
            blockerade.add(fil);
            andrad();
          }
        }
      } while (igen);
    })().finally(() => { pagar = null; igen = null; });
    return pagar;
  }

  return { laggTill, slang, poster, kor };
}

export type EgenkontrollKo = ReturnType<typeof skapaEgenkontrollKo>;

// ── Det sidan ritar: serverns rader + det som väntar ──────────────────────────────────────────────────────────────

type PunktFalt = { id: string; status: string | null; avvikelse_typ: string | null; kommentar: string | null; lat: number | null; lng: number | null; besvarad: string | null };

/**
 * Lägger de väntande posterna ovanpå punkterna ur databasen, i köns ordning — så skärmen visar det man gjort även innan det nått servern, och en
 * omläsning från servern aldrig "tar tillbaka" ett svar som väntar. Poster som gett upp läggs INTE på (de är inte sparade och ska inte se ut så).
 */
export function medVantande<T extends PunktFalt>(punkter: T[], poster: KoPost[]): T[] {
  const aktiva = poster.filter((p) => !p.fel && (p.typ === 'svar' || p.typ === 'angra' || p.typ === 'avvikelse' || p.typ === 'kommentar')).sort((a, b) => a.seq - b.seq);
  if (aktiva.length === 0) return punkter;
  const perId = new Map<string, KoPost[]>();
  for (const p of aktiva) { const id = (p as { punktId: string }).punktId; (perId.get(id) ?? perId.set(id, []).get(id)!).push(p); }
  return punkter.map((punkt) => {
    const lista = perId.get(punkt.id);
    if (!lista) return punkt;
    let r: T = { ...punkt };
    for (const p of lista) {
      if (p.typ === 'svar') r = { ...r, status: p.status, avvikelse_typ: p.status === 'avvikelse' ? r.avvikelse_typ : null, besvarad: p.tid };
      else if (p.typ === 'angra') { if (r.status === p.svar) r = { ...r, status: null, avvikelse_typ: null, besvarad: null }; }
      else if (p.typ === 'avvikelse') r = { ...r, status: 'avvikelse', avvikelse_typ: p.avvikelseTyp, kommentar: p.kommentar, lat: p.lat, lng: p.lng, besvarad: p.tid };
      else if (p.typ === 'kommentar') r = { ...r, kommentar: p.kommentar };
    }
    return r;
  });
}

/**
 * Observationer som väntar i kön och inte finns bland serverns rader än — så skärmen visar en observation man just sparat utan täckning.
 * Formen är en punktrad (samma fält som serverns), så listan och kartan ritar den som vilken observation som helst.
 */
export function vantandeObservationer(poster: KoPost[], finns: Set<string>): {
  id: string; egenkontroll_id: string; kalla: 'observation'; del: 'observation'; rubrik: string; ordning: number;
  status: string; avvikelse_typ: string; kommentar: string | null; lat: number; lng: number; besvarad: string; vantar: true;
}[] {
  return poster
    .filter((p): p is Extract<KoPost, { typ: 'observation' }> => p.typ === 'observation' && !p.fel && !finns.has(p.punktId))
    .sort((a, b) => a.seq - b.seq)
    .map((p) => ({
      id: p.punktId, egenkontroll_id: p.rundaId, kalla: 'observation', del: 'observation', rubrik: 'Observation', ordning: 0,
      status: p.ton, avvikelse_typ: p.obsTyp, kommentar: p.kommentar, lat: p.lat, lng: p.lng, besvarad: p.tid, vantar: true,
    }));
}

/**
 * Observationerna som de ser ut med det som väntar: ändringar (obsandra) läggs på, borttagna (obsbort) visas inte.
 * Används efter att de väntande NYA observationerna lagts till (vantandeObservationer).
 */
export function medVantandeObservationer<T extends { id: string; status: string | null; avvikelse_typ: string | null; kommentar: string | null }>(
  obs: T[], poster: KoPost[],
): T[] {
  const aktiva = poster.filter((p) => !p.fel && (p.typ === 'obsandra' || p.typ === 'obsbort')).sort((a, b) => a.seq - b.seq);
  if (aktiva.length === 0) return obs;
  const bort = new Set<string>();
  const andra = new Map<string, Extract<KoPost, { typ: 'obsandra' }>>();
  for (const p of aktiva) {
    if (p.typ === 'obsbort') bort.add(p.punktId);
    else if (p.typ === 'obsandra') andra.set(p.punktId, p);
  }
  return obs
    .filter((o) => !bort.has(o.id))
    .map((o) => {
      const a = andra.get(o.id);
      return a ? { ...o, status: a.ton, avvikelse_typ: a.obsTyp, kommentar: a.kommentar } : o;
    });
}

type ProvytaFalt = {
  id: string; antal_frisk: number | null; antal_skadad: number | null; stickvagsbredd_m: number | null; stickvagsavstand_m: number | null;
  grundyta_m2_ha: number | null; markt_i_falt: boolean; noggrannhet_m: number | null; kommentar: string | null; overhoppad: boolean; matt: string | null;
};

/** Provytorna med mätningar och överhoppningar som väntar — samma fält som servern skriver (sparaProvyta, hoppaOverProvyta). */
export function medVantandeProvytor<T extends ProvytaFalt>(ytor: T[], poster: KoPost[]): T[] {
  const aktiva = poster.filter((p) => !p.fel && (p.typ === 'provyta' || p.typ === 'provytahopp')).sort((a, b) => a.seq - b.seq);
  if (aktiva.length === 0) return ytor;
  return ytor.map((y) => {
    let r: T = y;
    for (const p of aktiva) {
      if (p.typ === 'provyta' && p.provytaId === y.id) {
        const m = p.matning;
        r = {
          ...r, antal_frisk: m.antalFrisk, antal_skadad: m.antalSkadad, stickvagsbredd_m: m.stickvagsbreddM, stickvagsavstand_m: m.stickvagsavstandM,
          grundyta_m2_ha: m.grundytaM2Ha, markt_i_falt: m.markessnitslad, noggrannhet_m: m.noggrannhetM, kommentar: tomtEllerNull(m.kommentar),
          overhoppad: false, matt: p.tid,
        };
      } else if (p.typ === 'provytahopp' && p.provytaId === y.id) {
        r = { ...r, overhoppad: true, kommentar: p.skal, matt: p.tid };
      }
    }
    return r;
  });
}

type NoteringFalt = {
  id: string; egenkontroll_id: string; underlag: string; foto_id: string | null; typ: string; pil: boolean; etikett: string; avsikt: string;
  koordinater: [number, number][]; etikett_dx: number | null; etikett_dy: number | null; skapad: string;
};

/**
 * Noteringarna med det som väntar: nya (inte på servern än) läggs till sist, ändringar läggs på, borttagna visas inte. En ny notering
 * får formen av en serverrad så kartan och fotoytan ritar den som vilken notering som helst.
 */
export function medVantandeNoteringar<T extends NoteringFalt>(nt: T[], poster: KoPost[], rundaId: string): T[] {
  const aktiva = poster.filter((p) => !p.fel && p.rundaId === rundaId && (p.typ === 'notering' || p.typ === 'noteringandra' || p.typ === 'noteringbort'))
    .sort((a, b) => a.seq - b.seq);
  if (aktiva.length === 0) return nt;
  const finns = new Set(nt.map((n) => n.id));
  const nya: T[] = aktiva
    .filter((p): p is Extract<KoPost, { typ: 'notering' }> => p.typ === 'notering' && !finns.has(p.noteringId))
    .map((p) => ({
      id: p.noteringId, egenkontroll_id: p.rundaId, underlag: p.fotoId ? 'foto' : 'karta', foto_id: p.fotoId, typ: p.ntyp, pil: p.pil,
      etikett: p.etikett, avsikt: p.avsikt, koordinater: p.koordinater, etikett_dx: p.dx, etikett_dy: p.dy, skapad: new Date(p.skapad).toISOString(),
      vantar: true,
    }) as unknown as T);
  const bort = new Set(aktiva.filter((p) => p.typ === 'noteringbort').map((p) => (p as { noteringId: string }).noteringId));
  return [...nt, ...nya]
    .filter((n) => !bort.has(n.id))
    .map((n) => {
      let r = n;
      for (const p of aktiva) {
        if (p.typ === 'noteringandra' && p.noteringId === n.id) {
          r = { ...r, etikett: p.etikett, avsikt: p.avsikt, ...(p.dx != null && p.dy != null ? { etikett_dx: p.dx, etikett_dy: p.dy } : null) };
        }
      }
      return r;
    });
}

/** Täckningsgraderna för stubbar som väntar, per punkt i köns ordning. Sidan räknar medelvärdet med sina serverrader. */
export function vantandeStubbar(poster: KoPost[]): Record<string, number[]> {
  const m: Record<string, number[]> = {};
  for (const p of poster.filter((q) => !q.fel && q.typ === 'stubbe').sort((a, b) => a.seq - b.seq)) {
    const s = p as Extract<KoPost, { typ: 'stubbe' }>;
    (m[s.punktId] ??= []).push(s.tackningsgrad);
  }
  return m;
}

/** Rundans egen kommentar som den står i kön (den senaste), eller undefined när ingen väntar. */
export function vantandeRundKommentar(poster: KoPost[]): string | null | undefined {
  const k = poster.filter((p) => p.typ === 'rundkommentar' && !p.fel).sort((a, b) => a.seq - b.seq).pop();
  return k ? (k as { kommentar: string | null }).kommentar : undefined;
}

/** Det rundan säger om kön: hur många som väntar och vilka som gett upp (med texten). */
export function koLage(poster: KoPost[]): { vantar: number; fotoVantar: number; fel: { nyckel: string; text: string }[] } {
  const v = poster.filter((p) => !p.fel);
  return {
    vantar: v.length,
    fotoVantar: v.filter((p) => p.typ === 'foto' || p.typ === 'stubbe').length,
    fel: poster.filter((p) => p.fel).map((p) => ({ nyckel: p.nyckel, text: `${KO_ETIKETT[p.typ]}: ${p.fel}` })),
  };
}

export const KO_ETIKETT: Record<KoTyp, string> = {
  svar: 'Ett svar', angra: 'Ett ångrat svar', avvikelse: 'En avvikelse', kommentar: 'En kommentar', foto: 'Ett foto', rundkommentar: 'Rundans kommentar',
  observation: 'En observation', notering: 'En notering', orsak: 'En orsak',
  obsandra: 'En ändrad observation', obsbort: 'En borttagen observation', provyta: 'En provyta', provytahopp: 'En överhoppad provyta',
  stubbe: 'En stubbe', noteringandra: 'En ändrad notering', noteringbort: 'En borttagen notering',
};

/** Raden i rundan när något väntar. null = inget väntar. */
export function vantarText(vantar: number, fotoVantar: number): string | null {
  if (vantar === 0) return null;
  // Bara foton: säg foton. Annars ändringar, och fotona i parentes.
  const sak = fotoVantar === vantar
    ? (vantar === 1 ? '1 foto' : `${vantar} foton`)
    : `${vantar === 1 ? '1 ändring' : `${vantar} ändringar`}${fotoVantar === 0 ? '' : fotoVantar === 1 ? ' (varav 1 foto)' : ` (varav ${fotoVantar} foton)`}`;
  return `Sparat i telefonen · ${sak} väntar på nät`;
}

// ── Lager ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Minneslager: tester, och reserv när IndexedDB inte går att öppna. Överlever inte att appen stängs. */
export function skapaMinnesKoLager(): KoLager {
  const m = new Map<string, KoPost>();
  return {
    async put(p) { m.set(p.nyckel, { ...p }); },
    async alla() { return Array.from(m.values()).map((p) => ({ ...p })); },
    async ta(n) { m.delete(n); },
  };
}

/** IndexedDB-lager (egen databas). null = IndexedDB saknas eller går inte att öppna. Fotot ligger som ArrayBuffer (Safari är opålitligt med Blob). */
export async function skapaIndexedDbKoLager(
  idb: IDBFactory | undefined = typeof indexedDB === 'undefined' ? undefined : indexedDB,
): Promise<KoLager | null> {
  if (!idb) return null;
  const STORE = 'ko';
  let db: IDBDatabase;
  try {
    db = await new Promise<IDBDatabase>((klar, fel) => {
      const r = idb.open('skogsystem-egenkontroll', 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'nyckel' }); };
      r.onsuccess = () => klar(r.result);
      r.onerror = () => fel(r.error);
      r.onblocked = () => fel(new Error('blockerad'));
    });
  } catch { return null; }
  const tx = <T,>(lage: IDBTransactionMode, g: (s: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((klar, fel) => {
    const t = db.transaction(STORE, lage);
    const r = g(t.objectStore(STORE));
    t.oncomplete = () => klar(r.result);
    t.onerror = () => fel(t.error);
    t.onabort = () => fel(t.error);
  });
  return {
    put: async (p) => { await tx('readwrite', (s) => s.put(p)); },
    alla: async () => (await tx('readonly', (s) => s.getAll())) as KoPost[],
    ta: async (n) => { await tx('readwrite', (s) => s.delete(n)); },
  };
}
