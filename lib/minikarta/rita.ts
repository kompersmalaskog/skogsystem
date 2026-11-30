// Minikarta (TESTSIDA): ritningen. EN ren funktion som ritar hela bilden på en vanlig 2D-canvas — ingen MapLibre, ingen WebGL, ingen animation, inget som
// väntar på requestAnimationFrame eller en timer. Anroparen ritar när en GPS-fix kommer (högst en gång per sekund).
// Allt ritas i lokala meter runt maskinen (x öster, y norr) och transformeras en gång; kartan vrids så att körriktningen pekar uppåt (headingUp).

import { rutaNV, rutorFor, tillLokal, valjZoom, type LatLng } from './projektion';
import type { Forenklad } from './forenkla';
import type { RutCache } from './rutor';
import type { Lage } from './rorelse';

export const FARG = { bla: '#0a84ff', fara: '#ff453a', snitsel: '#fbbf24', natur: '#30d158', bg: '#0e140e', text: '#ffffff', text2: '#8e8e93' } as const;
export const STANDARD_RADIE_M = 100;

export interface RitIndata {
  w: number; h: number; dpr: number;           // canvasens storlek i css-pixlar och skärmens täthet
  pos: LatLng; kurs: number; fartKmh: number | null;
  headingUp: boolean; radieM: number;
  geometri: Forenklad | null;
  flyg: boolean; rutor: RutCache | null;
  lage: Lage; kalla: string;
}
export interface RitUtfall { rutorVisade: number; rutorSaknas: number; zoom: number }

type Ctx = CanvasRenderingContext2D;

function banaRing(ctx: Ctx, mitt: LatLng, ring: [number, number][]): void {
  ctx.beginPath();
  ring.forEach(([lng, lat], i) => { const p = tillLokal(mitt, { lat, lng }); if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
  ctx.closePath();
}

export function ritaMinikarta(ctx: Ctx, d: RitIndata): RitUtfall {
  const { w, h, dpr } = d;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = FARG.bg; ctx.fillRect(0, 0, w, h);

  const s = Math.min(w, h) / 2 / d.radieM;       // css-px per meter: radien når kanten av den kortaste sidan
  const cx = w / 2, cy = h / 2;
  const theta = d.headingUp ? (d.kurs * Math.PI) / 180 : 0;
  let visade = 0, saknas = 0;
  const z = valjZoom(s * dpr, d.pos.lat);

  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(-theta); ctx.scale(s, -s);   // y norr uppåt; rotationen lägger körriktningen uppåt

  // 1) flygfoto (om på)
  if (d.flyg && d.rutor) {
    const radie = Math.hypot(w, h) / 2 / s;
    for (const r of rutorFor(d.pos, radie, z)) {
      const nv = tillLokal(d.pos, rutaNV(z, r.x, r.y));
      const so = tillLokal(d.pos, rutaNV(z, r.x + 1, r.y + 1));
      const img = d.rutor.hamta(r.z, r.x, r.y);
      if (!img) { saknas++; continue; }
      // Lokal y pekar norrut (uppåt på skärmen) medan bildens y pekar nedåt: vänd axeln i hörnet så bilden står rätt, utan negativa mått.
      ctx.save(); ctx.translate(nv.x, nv.y); ctx.scale(1, -1); ctx.drawImage(img, 0, 0, so.x - nv.x, nv.y - so.y); ctx.restore();
      visade++;
    }
  }

  // 2) hänsynsytor — grön fyllning, kant i samma färg
  for (const y of d.geometri?.ytor ?? []) {
    banaRing(ctx, d.pos, y.ring);
    ctx.fillStyle = 'rgba(48,209,88,0.20)'; ctx.fill();
    ctx.lineWidth = 2 / s; ctx.strokeStyle = FARG.natur; ctx.setLineDash([]); ctx.stroke();
  }
  // 3) traktgräns — röd med gula streck (snitseln)
  for (const g of d.geometri?.grans ?? []) {
    banaRing(ctx, d.pos, g);
    ctx.lineWidth = 3.5 / s; ctx.strokeStyle = FARG.fara; ctx.setLineDash([]); ctx.stroke();
    ctx.lineWidth = 3.5 / s; ctx.strokeStyle = FARG.snitsel; ctx.setLineDash([7 / s, 7 / s]); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();

  // 4) maskinen i mitten: blå prick med vit kant och en pilspets mot körriktningen (uppåt när kartan följer kursen)
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(d.headingUp ? 0 : (d.kurs * Math.PI) / 180);
  ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(8, 5); ctx.lineTo(0, 1); ctx.lineTo(-8, 5); ctx.closePath();
  ctx.fillStyle = FARG.bla; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.restore();

  // 5) norr-markering när kartan är vriden, och skala (50 m)
  if (d.headingUp) {
    ctx.save(); ctx.translate(18, 18); ctx.rotate(-theta);
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(5, 4); ctx.lineTo(-5, 4); ctx.closePath(); ctx.fillStyle = FARG.text; ctx.fill();
    ctx.restore();
    ctx.fillStyle = FARG.text; ctx.font = '600 10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('N', 18, 34);
  }
  const skalaPx = 50 * s;
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(10, h - 12); ctx.lineTo(10 + skalaPx, h - 12); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = '600 11px sans-serif'; ctx.textAlign = 'left'; ctx.fillText('50 m', 10, h - 18);
  ctx.textAlign = 'right';
  ctx.fillText(`${d.fartKmh == null ? '–' : d.fartKmh.toFixed(1).replace('.', ',')} km/h · ${d.kalla}`, w - 8, h - 8);
  return { rutorVisade: visade, rutorSaknas: saknas, zoom: z };
}

