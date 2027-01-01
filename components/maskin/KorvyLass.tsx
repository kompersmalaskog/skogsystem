'use client';

// Skotarläget: lassrapporteringens UI i körvyn — målbilden vid första lasset, "Nytt avlägg här?", knappen "Lossa", lasskortet, Kvar-arket och Färdigskotad.
// STEG 3C i uppdelningen av components/planering/PlannerKarna.tsx: ordagrann flytt av JSX-blocket. Komponenten äger inget tillstånd —
// sidan äger hookarna (useSkotarLass, useInstruktioner, gps) och skickar in dem som props. Visas bara för skotare med vald maskin (skotarLassAktiv).

import { AvlaggForstaLasset } from '@/components/malbild/AvlaggForstaLasset';
import { NyttAvlaggKort } from '@/components/planering/skotar/NyttAvlaggKort';
import { AndraLassArk } from '@/components/planering/skotar/AndraLassArk';
import { KvarArk } from '@/components/planering/skotar/KvarArk';
import { LossaKnapp } from '@/components/planering/skotar/LossaKnapp';
import { FardigskotadKort } from '@/components/planering/skotar/FardigskotadKort';
import { avlaggsradLedig } from '@/lib/instruktioner/ordning';
import { arForstaLassetPaTrakten } from '@/lib/malbildSett';
import { nastaEgnaNummer } from '@/lib/skotarLass/avlagg';
import { farduskotatKontroll } from '@/lib/skotarLass/kvar';
import type { GpsLive } from '@/lib/gpsLive';
import type { useSkotarLass } from '@/lib/hooks/useSkotarLass';
import type { useInstruktioner } from '@/lib/hooks/useInstruktioner';

export interface KorvyLassProps {
  skotarLassAktiv: boolean;
  skotarLass: ReturnType<typeof useSkotarLass>;
  valtObjekt: any;
  skotarMaskinId: string | null;
  skotarKvarOppet: boolean;
  skotarFardigOppet: boolean;
  inst: ReturnType<typeof useInstruktioner>;
  gps: GpsLive;
  setSkotarKvarOppet: (v: boolean) => void;
  setSkotarFardigOppet: (v: boolean) => void;
}

export function KorvyLass(p: KorvyLassProps) {
  const { skotarLassAktiv, skotarLass, valtObjekt, skotarMaskinId, skotarKvarOppet, skotarFardigOppet, inst, gps, setSkotarKvarOppet, setSkotarFardigOppet } = p;
  return (
    <>
      {skotarLassAktiv && (() => {
        const sl = skotarLass;
        const andraLass = sl.andraLass;   // utkastet eller det sparade lass som lasskortet visar
        const dagens = sl.idag.lass;   // den egna maskinens lass i dag (kvar och Trakten: skotat X av Y gäller hela trakten)
        return (
          <>
            {/* Målbilden för avlägget: en rad BREDVID registreringen. Den visas FÖRE första lasset — när maskinen kommer in i ett avläggs zon (samma 50 m som knappen "Lossa") och trakten
                inte har något lass än — och bara när inget lasskort eller annat ark ligger nertill. Lasskortet vinner alltid platsen; första gången det öppnas förbrukar det målbilden på trakten. */}
            <AvlaggForstaLasset
              objektId={valtObjekt?.id ?? ''} roll="skotare"
              kortVisas={!!sl.andra}
              ledigt={avlaggsradLedig({ ledigtUtanInstruktion: !sl.andra && !sl.nyttAvlagg && !skotarKvarOppet && !skotarFardigOppet, instruktionVantar: inst.vantar })}
              forstaLasset={!!valtObjekt?.id && !!skotarMaskinId && arForstaLassetPaTrakten(sl.lass, '', valtObjekt.id, skotarMaskinId)}
              gps={gps}
              avlagg={sl.avlagg}
            />
            {!sl.andra && sl.nyttAvlagg && (
              <NyttAvlaggKort fraga={sl.nyttAvlagg} nummer={nastaEgnaNummer(sl.avlagg)} onSvar={sl.svaraNyttAvlagg} />
            )}
            {/* APPEN FRÅGAR ALDRIG: ett lass börjar bara med ett tryck. Knappen "Lossa · Avlägg 2" syns bara medan maskinen står i ett avläggs zon och försvinner när den kört därifrån.
                Där inget avlägg finns: + › Registrera lass. */}
            {sl.lossaKnapp && !sl.andra && !sl.nyttAvlagg && !skotarKvarOppet && !skotarFardigOppet && (
              <LossaKnapp avlagg={sl.lossaKnapp} val={sl.lossaVal} vidTryck={sl.lossaVidAvlagg} />
            )}
            {sl.andra && andraLass && (
              <AndraLassArk
                lass={andraLass} delNr={sl.andra.delNr} utkast={sl.utkast?.id === andraLass.id} avlagg={sl.avlagg} valbara={sl.valbara} alla={sl.allaSortiment} onLasOm={sl.lasOmSortiment}
                onRad={(rad, delta) => sl.andraRad(sl.andra!.delNr, rad, delta)}
                onAvlagg={(a) => sl.valjAvlagg(andraLass.id, sl.andra!.delNr, a)}
                onBreddat={(b) => sl.valjBreddat(andraLass.id, b)}
                onKlar={() => sl.stangAndra(true)}
                onAvbryt={sl.avbrytAndra}
                onTaBort={() => sl.strykLass(andraLass.id)}
              />
            )}
            {skotarKvarOppet && sl.kvar && sl.sammanfattning && (
              <KvarArk
                kvar={sl.kvar} sammanfattning={sl.sammanfattning} dagens={dagens} idagText={sl.idag.text} vantande={sl.vantande}
                onLass={(l) => { setSkotarKvarOppet(false); sl.oppnaAndra(l.id); }}
                onLaggTill={() => { setSkotarKvarOppet(false); sl.laggTillLass(); }}
                onStang={() => setSkotarKvarOppet(false)}
              />
            )}
            {skotarFardigOppet && (
              <FardigskotadKort
                kontroll={sl.kvar ? farduskotatKontroll(sl.kvar) : null}
                ingetSkordat={sl.ingetSkordat}
                klar={!!(sl.avslut || sl.skotningAvslutad)}
                onKarta={() => setSkotarFardigOppet(false)}
                onBekrafta={() => { void sl.fardigskotad(); }}
                onAvbryt={() => setSkotarFardigOppet(false)}
              />
            )}
          </>
        );
      })()}
    </>
  );
}
