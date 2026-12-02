'use client';

// H8-mätningen (2026-12-02): registrerar "hur stor är den nu"-räknare som minikartans minutrad (lib/minikarta/pipKarta `minutRad`) läser en gång per minut.
// Går något uppåt timme efter timme (Giant: 2,7 → 4,9 s/min under en dag) är det här man ser VAD. Bara läsning, inget ändras, och inget läses förrän mätningen är på (lib/fart/matt).
// Getters hålls i en ref så att registreringen görs en gång och alltid läser senaste värdet.

import { useEffect, useRef } from 'react';
import { registreraVaxer, registreraVaxerGrupp } from '../fart/matt';
import { kartaStorlek, lagringsStorlek } from '../fart/mattVaxer';
import { koLangd } from '../fart/fartLogg';
import { antalVantande as antalKommentarer } from '../kartkommentarKo';
import { antalVantandeMarkeringar } from '../markeringSynkKo';
import { vantandeFotoNycklar } from '../markeringFotoKo';
import { antalVantandeLass } from '../skotarLass/koKopplad';
import { LOGG_NYCKEL } from '../minikarta/logg';
import { VISAT_KO_NYCKEL } from '../larm/visatKo';

/** Köer och loggar som sparas i localStorage och som kan växa: deras storlek i tecken loggas var för sig. */
export const KANDA_LAGRINGSNYCKLAR = [VISAT_KO_NYCKEL, 'kartkommentar_ko_v1', 'skotar_hog_markering_ko_v1', LOGG_NYCKEL, 'markering_synk_logg_v1', 'fart_matare_v1'] as const;

export interface MattVaxerKallor {
  /** Punkter i dagens körspår i minnet (rådata). */
  sparPunkter: () => number;
  /** Punkter i tidigare dagars egna spår. */
  histPunkter: () => number;
  /** Punkter i den andra maskinens spår. */
  andrasPunkter: () => number;
  markeringar: () => number;
  /** MapLibre-kartan (för att räkna källornas data). */
  karta: () => unknown;
}

export function useMattVaxer(k: MattVaxerKallor): void {
  const ref = useRef(k);
  ref.current = k;
  useEffect(() => {
    const av: Array<() => void> = [
      registreraVaxer('spar_pkt', () => ref.current.sparPunkter()),
      registreraVaxer('spar_hist_pkt', () => ref.current.histPunkter()),
      registreraVaxer('spar_andras_pkt', () => ref.current.andrasPunkter()),
      registreraVaxer('markeringar', () => ref.current.markeringar()),
      registreraVaxer('ko_fart', () => koLangd()),
      registreraVaxer('ko_kommentar', () => antalKommentarer()),
      registreraVaxer('ko_markering', () => antalVantandeMarkeringar()),
      registreraVaxer('ko_lass', () => antalVantandeLass()),
      registreraVaxer('ko_foto', async () => (await vantandeFotoNycklar()).size),
      registreraVaxerGrupp('karta', () => kartaStorlek(ref.current.karta())),
      registreraVaxerGrupp('ls', () => lagringsStorlek(undefined, KANDA_LAGRINGSNYCKLAR)),
    ];
    return () => { for (const f of av) f(); };
  }, []);
}
