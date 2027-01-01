'use client';

// Maskinlådan över kartan i maskinläge (flyttad ordagrant ur components/planering/PlannerKarna.tsx, steg 3D — bara flytt).
// Ren komponent: inget eget tillstånd, inga hooks, ingen databas. Sidan äger tillståndet (lib/hooks/useMaskinLada) och minikartan
// (useMinikarta) och skickar in dem som props; själva menyn är components/startsida/MaskinMeny.

import MaskinMeny from '@/components/startsida/MaskinMeny';
import type { useMinikarta } from '@/lib/hooks/useMinikarta';

export default function MaskinLada({ maskinlage, maskinMenyOppen, maskinMenyBegard, startMaskinNamn, valtObjekt, tillObjektlistan, setMaskinMenyOppen, setActiveCategory, setMenuOpen, mini, korvyActive }: {
  maskinlage: boolean;
  maskinMenyOppen: boolean;
  maskinMenyBegard: boolean;
  startMaskinNamn: string;
  valtObjekt: { namn?: string | null } | null | undefined;
  tillObjektlistan: () => void;
  setMaskinMenyOppen: (v: boolean) => void;
  setActiveCategory: (v: any) => void;
  setMenuOpen: (v: boolean) => void;
  mini: ReturnType<typeof useMinikarta>;
  korvyActive: boolean;
}) {
  return (
    <>
      {/* Maskinlådan: hem-knappen i maskinläge. Länkar till /planering stänger bara lådan (Inställningar öppnar arket). */}
      {maskinlage && (maskinMenyOppen || maskinMenyBegard) && (
        <MaskinMeny
          maskinNamn={startMaskinNamn}
          objektNamn={valtObjekt?.namn ?? null}
          onBytObjekt={tillObjektlistan}
          onStang={() => setMaskinMenyOppen(false)}
          onSammaSida={(href) => { if (href.includes('installningar=1')) { setActiveCategory('settings'); setMenuOpen(true); } }}
          minikarta={mini.mojlig && korvyActive && valtObjekt ? {
            oppen: mini.oppen, lage: mini.lage,
            onOppna: () => { void mini.oppna(); setMaskinMenyOppen(false); },   // oppna() anropas direkt ur trycket (Chrome kräver det)
            onStang: () => { mini.stang(); },
            onLage: mini.sattLage,
          } : undefined}
        />
      )}
    </>
  );
}
