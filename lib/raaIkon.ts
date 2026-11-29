// RAÄ-MÄRKET OCH FORNLÄMNINGSRINGEN (Martin 2026-11-29): Vidas RAÄ-punkter såg ut som våra egna kultursymboler — det gick inte att se vad som är registrerat hos RAÄ.
//
//  • ALLA RAÄ-registrerade (L_RAA_*): appens kultursymbol med ett litet "R"-märke i hörnet (vit bricka, "R" i kulturfärgen). Ingen ny färg — kulturfärgen som resten av kulturen;
//    orange är "ska göras/Viktigt" och används aldrig här.
//  • FORNLÄMNING (antikva_11 = "Fornlämning"): symbolen sitter dessutom i en tjock ring i kulturfärgen — den är lagskyddad och ska läsas som mer än en vanlig lämning.
//  • LINJER (kvarnränna, stensträng …): samma R-bricka, ensam, mitt på linjen (symbol-placement line-center).
//
// Bilderna ritas på en canvas ur appens egen kulturlämningsbild (lib/marker-icons) — ingen andra glyf. Ren ritning här; page.tsx registrerar bilderna på kartan.

import { FARG_KULTUR } from './larm/grupper';

export const RAA_BILD_LAMNING = 'raa-lamning';
export const RAA_BILD_FORNLAMNING = 'raa-fornlamning';
export const RAA_BILD_R = 'raa-r';

export type RaaIkonVariant = 'lamning' | 'fornlamning' | 'r';

/** Bilderna som ska registreras på kartan: id → variant. */
export const RAA_BILDER: ReadonlyArray<readonly [string, RaaIkonVariant]> = [
  [RAA_BILD_LAMNING, 'lamning'],
  [RAA_BILD_FORNLAMNING, 'fornlamning'],
  [RAA_BILD_R, 'r'],
];

/** Punktens bildstorlek (px, pixelRatio 1) = appens markörbilder (ICON_SIZE). R-brickan ensam är mindre. */
export const RAA_IKON_PX = 64;
export const RAA_R_PX = 40;

/** Fornlämningens ring: tjocklek och radie (px i 64-bilden). Synlig som en bred kulturfärgad ring runt symbolen. */
export const FORNLAMNING_RING = { radie: 27, bredd: 6 } as const;

/** R-brickan: vit cirkel med kulturfärgad kant och ett fetstilt "R" i kulturfärgen. */
function ritaRBricka(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = Math.max(2, r * 0.22);
  ctx.strokeStyle = FARG_KULTUR;
  ctx.stroke();
  ctx.fillStyle = FARG_KULTUR;
  ctx.font = `700 ${Math.round(r * 1.35)}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('R', cx, cy + r * 0.06);
}

/**
 * Ritar en RAÄ-bild. `bas` = appens kulturlämningssymbol (en 64 px canvas/bild); null ger en enkel kulturfärgad cirkel som reserv så att märket aldrig uteblir.
 * `variant`: 'lamning' = symbolen + R-märke · 'fornlamning' = symbolen i en tjock ring + R-märke · 'r' = bara R-brickan (linjens märke).
 */
export function ritaRaaIkon(variant: RaaIkonVariant, bas: CanvasImageSource | null, dokument: Document = document): HTMLCanvasElement {
  const storlek = variant === 'r' ? RAA_R_PX : RAA_IKON_PX;
  const c = dokument.createElement('canvas');
  c.width = storlek; c.height = storlek;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const m = storlek / 2;
  if (variant === 'r') { ritaRBricka(ctx, m, m, m - 3); return c; }

  const symbol = (diam: number) => {
    if (bas) ctx.drawImage(bas, m - diam / 2, m - diam / 2, diam, diam);
    else { ctx.beginPath(); ctx.arc(m, m, diam / 2 - 2, 0, Math.PI * 2); ctx.fillStyle = FARG_KULTUR; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke(); }
  };

  if (variant === 'fornlamning') {
    // vit botten, tjock kulturfärgad ring, vit skiva inuti, symbolen i mitten
    ctx.beginPath(); ctx.arc(m, m, m - 1, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.beginPath(); ctx.arc(m, m, FORNLAMNING_RING.radie, 0, Math.PI * 2);
    ctx.lineWidth = FORNLAMNING_RING.bredd; ctx.strokeStyle = FARG_KULTUR; ctx.stroke();
    symbol(40);
  } else {
    symbol(storlek);
  }
  // R-märket i övre högra hörnet (överlappar kanten, så symbolen och märket syns var för sig)
  ritaRBricka(ctx, storlek - 15, 15, 14);
  return c;
}

/** Bildens id för en punkt: fornlämning (antikva_11 = "Fornlämning") får ringen, övriga RAÄ-lämningar bara R-märket. */
export function raaPunktBildUttryck(): any[] {
  return ['case', ['==', ['get', 'antikva_11'], 'Fornlämning'], RAA_BILD_FORNLAMNING, RAA_BILD_LAMNING];
}
