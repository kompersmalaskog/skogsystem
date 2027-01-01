'use client';

// Kartans lager i körvyn och planeringen, samlade: förarens val av skyddslager och av klara symboler, och kartans lagersynlighet
// (flyttat ordagrant ur components/planering/PlannerKarna.tsx, steg 4N-1 del 2 — bara flytt).
// Anropen ligger i SAMMA ordning som i sidan: skyddslagren, Klar-symbolerna, dampaPa/hogarPa (inga hooks), lagersynligheten.
// Ingen effekt byter plats — de tre hooksen stod redan efter varandra. Det som kommer in är sådant sidan äger (maskin, objekt, körvy, karta).
import { useKorvySkyddslager } from './useKorvySkyddslager';
import { useKorvyKlar } from './useKorvyKlar';
import { useKartLagerVisning } from './useKartLagerVisning';
import { hogarSynliga } from '../skotarHogar';

type Ref = { current: any };

export function useKartLagerVal(p: {
  mapInstanceRef: Ref; mapLibreReady: boolean; overlays: Record<string, any>; lagerTick: number; korvyActive: boolean; skotarKorvy: boolean;
  maskinId: string | null | undefined; objektId: string | null | undefined;
}) {
  const { mapInstanceRef, mapLibreReady, overlays, lagerTick, korvyActive, skotarKorvy, maskinId, objektId } = p;
  // === Körvyns skyddslager: tända från start, förarens knapp fungerar (lib/korvySkyddslager) ===
  // Valet hänger på maskin + objekt + lager och sparas lokalt i maskinen. Värdet läses SYNKRONT när objektet byts, så lagret aldrig
  // hinner ritas tänt för ett objekt där föraren släckt det. Planeringsvyn läser inget av detta (den använder `overlays`).
  const { slackta: skyddSlackta, slacktaRef: skyddSlacktaRef, vaxla: vaxlaSkyddslager } = useKorvySkyddslager(maskinId, objektId);

  // === Lugnare körvy (lib/korvyKlar, lib/korvyText): föraren dämpar det han är klar med, och texten visas bara nära maskinen ===
  // Dämpningen gäller bara en SKÖRDARES körvy (skotaren och planeringsvyn ser symbolerna fulla) och sparas lokalt per maskin + objekt + symbol.
  const { klara: klaraSymboler, vaxla: vaxlaKlarSymbol } = useKorvyKlar(maskinId, objektId);
  const dampaPa = korvyActive && !skotarKorvy;

  // Skotarläget: PÅ från början (lib/skotarHogar.ts). Alla andra vyer: lagret `produktionshogar` som förut.
  const hogarPa = hogarSynliga(overlays, skotarKorvy);
  // === Kartans lagersynlighet: WMS-överlägg, produktionshögar, GROT-högar → lib/hooks/useKartLagerVisning (steg 4F-1) ===
  useKartLagerVisning({ mapInstanceRef, mapLibreReady, overlays, lagerTick, korvyActive, skyddSlackta: skyddSlackta, hogarPa, skotarKorvy });

  return { skyddSlackta, skyddSlacktaRef, vaxlaSkyddslager, klaraSymboler, vaxlaKlarSymbol, dampaPa, hogarPa };
}
