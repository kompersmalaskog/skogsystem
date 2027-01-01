'use client';

// Arken som öppnas från namnfältet i maskinläget: PRODUKTION (namnet i pillen) och MASSAVEDENS LÄNGD ("Massa idag 4,5 m").
// STEG 3B i uppdelningen av components/planering/PlannerKarna.tsx: ordagrann flytt av de två JSX-blocken. Komponenterna äger inget tillstånd —
// sidan äger hookarna (useSkotarLass, useProduktionSiffror, useMassaLangd, omradeNu) och skickar in dem som props.
// DOM-ordningen är densamma som förut: KorvyKortOverst, KorvyProduktionArk, KorvyMassaArk, KorvyKortStapel.

import Produktion from '@/components/planering/Produktion';
import MassaArk from '@/components/massaved/MassaArk';
import { skordareVy, skotareVy, omradeRader, raknareText } from '@/lib/produktionVy';
import { siffraRader, farskText, skotarSiffror, veckansMandag, summera as summeraProduktion } from '@/lib/produktionSiffror';
import { skotatTillAvlagg } from '@/lib/skotarLass/avlaggStat';
import { objektHuvudtyp } from '@/lib/objektPlats';
import { typLabel } from '@/lib/objekt/typ';
import { lokaltDatumStockholm } from '@/lib/hyttspar';
import { serverNu } from '@/lib/serverKlocka';
import type { Framsteg, OmradeRad } from '@/lib/omradeFramsteg';
import type { useSkotarLass } from '@/lib/hooks/useSkotarLass';
import type { useProduktionSiffror } from '@/lib/hooks/useProduktionSiffror';
import type { useMassaLangd } from '@/lib/hooks/useMassaLangd';
import type { valjJag } from '@/lib/massaLangd';

export interface KorvyProduktionArkProps {
  produktionOppen: boolean;
  produktionKan: boolean;
  valtObjekt: any;
  besokMaskinId: string | null;
  massaMaskinNamn: Record<string, string>;
  skotarLassAktiv: boolean;
  skotarLass: ReturnType<typeof useSkotarLass>;
  skotarMaskinId: string | null;
  framsteg: Framsteg | null;
  omradeNu: OmradeRad | null;
  produktionSiffror: ReturnType<typeof useProduktionSiffror>;
  setProduktionOppen: (v: boolean) => void;
  setSkotarKvarOppet: (v: boolean) => void;
}

export function KorvyProduktionArk({
  produktionOppen, produktionKan, valtObjekt, besokMaskinId, massaMaskinNamn, skotarLassAktiv, skotarLass, skotarMaskinId,
  framsteg, omradeNu, produktionSiffror, setProduktionOppen, setSkotarKvarOppet,
}: KorvyProduktionArkProps) {
  return (
    <>
    {/* PRODUKTION — namnet i pillen (maskinläget): ringen, klar-dagen, bara det som avviker, Detaljer. */}
    {produktionOppen && produktionKan && valtObjekt && (() => {
      const typ = valtObjekt.typ === 'gallring' ? 'Gallring' : valtObjekt.typ === 'slutavverkning' ? 'Slutavverkning' : (objektHuvudtyp(valtObjekt) ? typLabel(objektHuvudtyp(valtObjekt)) : (valtObjekt.typ || ''));
      const maskin = besokMaskinId ? (massaMaskinNamn[besokMaskinId] || '') : '';
      const undertitel = [valtObjekt.namn, maskin].filter(Boolean).join(' · ');
      const stang = () => setProduktionOppen(false);
      if (skotarLassAktiv && skotarLass.kvar && skotarLass.sammanfattning) {
        const dag = lokaltDatumStockholm(serverNu());
        const mid = skotarMaskinId ?? '';
        const avlaggRader = skotarLass.avlagg
          .map((a) => ({ a, s: skotatTillAvlagg(skotarLass.lass, a.id) }))
          .filter((x) => x.s.m3 > 0)
          .sort((x, y) => y.s.m3 - x.s.m3)
          .map((x) => ({ id: x.a.id, titel: `Avlägg ${x.a.nummer}`, under: `${x.s.antalLass} lass`, hoger: `${Math.round(x.s.m3).toLocaleString('sv-SE')} m³`, dampad: false }));
        return <Produktion undertitel={undertitel} vy={skotareVy(skotarLass.kvar, skotarLass.sammanfattning)} onStang={stang}
          detaljer={{
            typ: 'skotare',
            onOppna: () => { setProduktionOppen(false); setSkotarKvarOppet(true); },
            hurGarDet: { lage: 'ok', idag: skotarSiffror(skotarLass.lass, mid, dag, dag), vecka: skotarSiffror(skotarLass.lass, mid, veckansMandag(dag), dag), not: 'Lassen du registrerat i appen' },
            avlagg: avlaggRader,
          }} />;
      }
      if (!framsteg) return null;
      return <Produktion undertitel={undertitel} vy={skordareVy(framsteg, { typ, idag: lokaltDatumStockholm(serverNu()) })} onStang={stang}
        detaljer={{
          typ: 'skordare',
          harNu: omradeNu ? {
            namn: omradeNu.namn,
            under: `${omradeNu.gallratHa.toLocaleString('sv-SE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} av ${omradeNu.arealHa.toLocaleString('sv-SE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ha ${typ.toLowerCase() === 'gallring' ? 'gallrat' : 'avverkat'}`,
            hogstubbar: raknareText(omradeNu.hogstubbar),
            evighetstrad: raknareText(omradeNu.evighetstrad),
          } : null,
          omraden: omradeRader(framsteg, omradeNu?.id ?? null),
          hurGarDet: (() => {
            const sv = produktionSiffror.svar;
            if (sv.lage === 'laser') return { lage: 'laser' as const };
            if (sv.lage === 'fel') return { lage: 'fel' as const, onForsok: produktionSiffror.forsok };
            const { idag: dag, prod, tid } = sv.data;
            const prodIdag = prod.filter((r) => r.datum === dag);
            return {
              lage: 'ok' as const,
              idag: siffraRader(summeraProduktion(prodIdag, tid ? tid.filter((r) => r.datum === dag) : null)),
              vecka: siffraRader(summeraProduktion(prod, tid)),
              not: farskText(prod),
            };
          })(),
        }} />;
    })()}
    </>
  );
}

export interface KorvyMassaArkProps {
  massaAktiv: boolean;
  massaArkOppet: boolean;
  massaLangd: ReturnType<typeof useMassaLangd>;
  massaJag: ReturnType<typeof valjJag> | null;
  massaMaskinNamn: Record<string, string>;
  setMassaArkOppet: (v: boolean) => void;
}

export function KorvyMassaArk({ massaAktiv, massaArkOppet, massaLangd, massaJag, massaMaskinNamn, setMassaArkOppet }: KorvyMassaArkProps) {
  return (
    <>
    {/* MASSAVEDENS LÄNGD — arket bakom "Massa idag 4,5 m" i namnfältet (bara gallringsskördare i maskinläget). */}
    {massaAktiv && massaArkOppet && (
      <MassaArk rader={massaLangd.rader} fel={massaLangd.fel} idag={massaLangd.idag} jag={massaJag} maskinNamn={massaMaskinNamn}
        onForsok={massaLangd.forsokIgen} onStang={() => setMassaArkOppet(false)} />
    )}
    </>
  );
}
