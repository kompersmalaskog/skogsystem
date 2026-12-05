// TESTSTÖD: egenkontrollens kö i sidans render-tester.
//
// Sidan skriver via kön (lib/egenkontrollKoKopplad.ts) som går rakt mot Supabase. I render-testerna är lib/egenkontroll redan utbytt
// mot låtsasfunktioner (svaraPaPunkt, svaraMedAvvikelse …) som testerna läser av. Den här modulen ger testerna SAMMA kö-logik
// (lib/egenkontrollKo.ts, riktig) men låter varje post skickas med de funktionerna, i minnet, direkt efter att den lagts till.
// Ett kast från låtsasfunktionen = posten ger upp med felets text (raden "kunde inte sparas" + Släng), precis som ett beständigt fel —
// utom när texten säger nät/network/fetch: då väntar posten och försöker igen, precis som utan täckning.
//
// Användning i en testfil:
//   vi.mock('@/lib/egenkontrollKoKopplad', async () => (await import('@/lib/testStod/egenkontrollKoTest')).egenkontrollKoMock());

import * as ek from '@/lib/egenkontroll';
import { laddaUppFoto } from '@/lib/egenkontrollfoto';
import { skapaEgenkontrollKo, skapaMinnesKoLager, type EgenkontrollKo, type KoPost, type NyPost, type Utfall } from '@/lib/egenkontrollKo';

export const EGENKONTROLL_KO_SKICKAD = 'egenkontroll-ko-skickad';
export type SkickadDetalj = { post: KoPost; rad: unknown };

async function skicka(p: KoPost): Promise<Utfall> {
  try {
    switch (p.typ) {
      case 'svar': return { typ: 'ok', rad: await ek.svaraPaPunkt(p.punktId, p.status as any, p.del as any) };
      case 'angra': await ek.angraForstaSvaret(p.punktId, p.del as any, p.svar as any); return { typ: 'ok' };
      case 'avvikelse':
        return { typ: 'ok', rad: await ek.svaraMedAvvikelse(p.punktId, { typ: p.avvikelseTyp as any, kommentar: p.kommentar ?? '', lat: p.lat, lng: p.lng }) };
      case 'kommentar': return { typ: 'ok', rad: await ek.sparaPunktKommentar(p.punktId, p.kommentar) };
      case 'rundkommentar': return { typ: 'ok', rad: await ek.sparaRundKommentar(p.rundaId, p.kommentar) };
      case 'observation':
        return { typ: 'ok', rad: await ek.skapaObservation({
          id: p.punktId, egenkontrollId: p.rundaId, ton: p.ton as any, typ: p.obsTyp as any, kommentar: p.kommentar, lat: p.lat, lng: p.lng,
          harFoto: true,
        } as any) };
      case 'foto':
        await laddaUppFoto(p.sokvag, new Blob([p.buf], { type: p.mime }));
        await ek.laggTillFoto({ egenkontrollId: p.rundaId, punktId: p.punktId, sokvag: p.sokvag, lat: p.lat, lng: p.lng });
        return { typ: 'ok' };
      case 'notering':
        await ek.skapaNotering({
          id: p.noteringId, egenkontrollId: p.rundaId, verktyg: p.ntyp === 'punkt' ? 'punkt' : p.pil ? 'pil' : 'linje', etikett: p.etikett,
          avsikt: p.avsikt as any, koordinater: p.koordinater,
          foto: { fotoId: p.fotoId, bildHojd: 1, dx: p.dx, dy: p.dy, ruta: { bredd: 0, hojd: 0 } },
        });
        return { typ: 'ok' };
      case 'orsak':
        // Orsaken skrivs direkt mot tabellen i den riktiga kön; i testerna finns ingen tabell — den räknas som skickad.
        return { typ: 'ok' };
    }
  } catch (e) {
    const fel = e instanceof Error ? e.message : String(e);
    // "nät"/"network"/"fetch" i texten = täckningen saknas: posten väntar och försöker igen. Allt annat ger upp.
    if (/\bnat\b|nät|network|fetch/i.test(fel)) return { typ: 'igen', orsak: fel };
    return { typ: 'ge_upp', fel };
  }
}

export function egenkontrollKoMock() {
  const lyssnare = new Set<() => void>();
  let ko: EgenkontrollKo | null = null;
  // Ny tom kö efter varje test (vitest.setup.ts anropar den), så ett test aldrig ärver ett annat tests poster.
  (globalThis as any).__egenkontrollKoNollstall = () => { ko = null; lyssnare.clear(); };
  const hamta = () => (ko ??= skapaEgenkontrollKo({
    lager: skapaMinnesKoLager(),
    skicka,
    paForandring: () => lyssnare.forEach((f) => f()),
    paSkickad: (post, rad) => window.dispatchEvent(new CustomEvent<SkickadDetalj>(EGENKONTROLL_KO_SKICKAD, { detail: { post, rad } })),
  }));
  return {
    EGENKONTROLL_KO_SKICKAD,
    prenumereraEgenkontrollKo: (fn: () => void) => { lyssnare.add(fn); return () => { lyssnare.delete(fn); }; },
    laggIEgenkontrollKo: async (post: NyPost) => { await hamta().laggTill(post); await hamta().kor(true); },
    egenkontrollKoPoster: (rundaId?: string) => hamta().poster(rundaId),
    slangEgenkontrollPost: (nyckel: string) => hamta().slang(nyckel),
    korEgenkontrollKo: async (tvinga = false) => { await hamta().kor(tvinga); },
    startaEgenkontrollKoTriggers: () => () => {},
  };
}
