'use client';

// Egenkontrollens Lager — SAMMA ark/panel som planeringsvyns Lager (components/planering/PlusArk, läget `bara="lager"`).
// Martin 2026-12-05: "lager sidan ska vara samma som planeringsvyn". Förut var det en egen helskärmsmeny (KartLagerMeny, en kopia av
// planeringsvyns gamla meny) som täckte hela kartan. Nu: ark nerifrån under 900 px, panel från höger från 900 px, kartan syns bakom,
// grupperade kort med förhandsbild, iOS-brytare för lager och en blå bock för bakgrunden — en komponent, ett utseende.
//
// Raderna byggs av `byggLagerGrupper` (ren, testad). Vad rundans egna rader heter och när de går att tända avgör lib/egenkontrollLager
// som förut — den här filen ritar bara.

import { useState } from 'react';
import { PlusArk, type LagerGrupp, type LagerRad } from '@/components/planering/PlusArk';
import { useSkarmLage } from '@/lib/hooks/useSkarmLage';
import { BASKARTOR, lagerUtanDubbletter, wmsLayerGroups, type BaskartaId } from '@/lib/mapLayers';
import type { MapLayers } from '@/lib/hooks/useMapLayers';
import { lagerBild, linjeYta, sparYta, tonadYta } from '@/lib/lagerForhandsbild';
import { FARG } from '@/lib/design/tokens';

/** Ett av rundans egna lager (lib/egenkontrollLager.LagerRad har samma form). */
export type EgetLager = { id: string; namn: string; beskrivning: string; grupp?: string; avstangd?: boolean; farg?: string };

/** Overlay-raderna: samma lager och samma ord som i den gamla menyn (de som egenkontrollens karta ritar). */
const OVERLAY = [
  { id: 'vidaKartbild', namn: 'VIDA-kartbild', under: 'Traktdirektivets kartbild' },
  { id: 'wetlands', namn: 'Sumpskog', under: 'Blöta skogsområden' },
  { id: 'sks_markfuktighet', namn: 'Markfuktighet', under: 'SLU via Skogsstyrelsen' },
  { id: 'fastighetsgranser', namn: 'Fastighetsgränser', under: 'Lantmäteriet fastighetsindelning' },
  { id: 'hydrografi', namn: 'Vattenvägar (beräknade)', under: 'Var vatten rinner enligt terrängen — inte uppmätta diken (SKS)' },
] as const;

/** Förhandsbild för rundans egna lager. Spåren får sin rollfärg (som i planeringsvyn); övriga en färg som liknar det som ritas. */
function egenBild(l: EgetLager): string {
  if (l.farg) return sparYta(l.farg);
  switch (l.id) {
    case 'ekPunkter': return tonadYta(FARG.gron);
    case 'ekProvytor': return tonadYta(FARG.bla);
    case 'ekObservationer': return tonadYta(FARG.orange);
    case 'ekNoteringar': return tonadYta(FARG.text2);
    case 'ekPlanVagar': return linjeYta(FARG.bla, FARG.text);
    case 'ekVidaGrans': return linjeYta(FARG.text, FARG.upphojt);
    case 'ekStammar': return lagerBild('produktionshogar');
    default: return lagerBild(l.id);
  }
}

export type LagerIndata = {
  mapType: BaskartaId;
  setMapType: (id: BaskartaId) => void;
  overlays: MapLayers;
  setOverlays: (f: (prev: MapLayers) => MapLayers) => void;
  egna: EgetLager[];
  egnaVarden: Record<string, boolean>;
  setEgnaVarden: (f: (prev: Record<string, boolean>) => Record<string, boolean>) => void;
};

/**
 * Grupperna i den ordning de visas: rundans egna lager först (det man tänder och släcker ute på rundan), sedan bakgrunden,
 * Overlay och myndigheternas lager — som i planeringsvyn. Ett lager står EN gång (lagerUtanDubbletter, samma regel som planeringsvyn).
 */
export function byggLagerGrupper(i: LagerIndata): LagerGrupp[] {
  const g: LagerGrupp[] = [];
  const egnaGrupper = [...new Set(i.egna.map((l) => l.grupp ?? 'Egenkontrollen'))];
  for (const namn of egnaGrupper) {
    g.push({
      id: `egna-${namn}`, rubrik: namn,
      rader: i.egna.filter((l) => (l.grupp ?? 'Egenkontrollen') === namn).map((l): LagerRad => ({
        id: l.id, namn: l.namn, under: l.beskrivning, typ: 'vaxel', avstangd: l.avstangd,
        pa: !l.avstangd && !!i.egnaVarden[l.id], bild: egenBild(l),
        onTryck: () => { if (!l.avstangd) i.setEgnaVarden((prev) => ({ ...prev, [l.id]: !prev[l.id] })); },
      })),
    });
  }
  g.push({
    id: 'bakgrundskarta', rubrik: 'Bakgrundskarta',
    rader: BASKARTOR.map((b): LagerRad => ({ id: b.id, namn: b.name, under: b.desc, typ: 'val', pa: i.mapType === b.id, bild: lagerBild(b.id), onTryck: () => i.setMapType(b.id) })),
  });
  const sla = (id: string) => () => i.setOverlays((prev) => ({ ...prev, [id]: !(prev as Record<string, boolean>)[id] }));
  const pa = (id: string) => !!(i.overlays as unknown as Record<string, boolean>)[id];
  g.push({ id: 'overlay', rubrik: 'Overlay', rader: OVERLAY.map((o): LagerRad => ({ id: o.id, namn: o.namn, under: o.under, typ: 'vaxel', pa: pa(o.id), bild: lagerBild(o.id), onTryck: sla(o.id) })) });
  for (const grp of wmsLayerGroups) {
    const rader = lagerUtanDubbletter(grp.layers, OVERLAY.map((o) => o.id));
    if (rader.length === 0) continue;
    g.push({ id: `wms-${grp.group}`, rubrik: grp.group, rader: rader.map((l): LagerRad => ({ id: l.id, namn: l.name, under: l.desc, typ: 'vaxel', pa: pa(l.id), bild: lagerBild(l.id, l.color), onTryck: sla(l.id) })) });
  }
  return g;
}

/**
 * Arket/panelen. Under 900 px tas arket bort när det stängs (som planeringsvyn); panelen ligger kvar efter första öppningen så den hinner
 * glida ut. `zIndex` måste ligga över vyns karta (egenkontrollens karta ligger på 1150).
 */
export default function LagerArk({ oppen, onStang, zIndex, ...indata }: LagerIndata & { oppen: boolean; onStang: () => void; zIndex: number }) {
  const lage = useSkarmLage(oppen);
  const [harOppnats, setHarOppnats] = useState(false);
  if (oppen && !harOppnats) setHarOppnats(true);
  if (!oppen && (lage === 'ark' || !harOppnats)) return null;
  return (
    <PlusArk bara="lager" flik="lager" data={{ symboler: [], rita: [], lager: byggLagerGrupper(indata) }}
      bred={false} lage={lage} oppen={oppen} onStang={onStang} zIndex={zIndex} />
  );
}
