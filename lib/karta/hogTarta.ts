// Flyttad ur components/planering/PlannerKarna.tsx (uppdelningen, steg 2B) — ordagrant, ingen ändring av ritningen.
// Högarnas tårtbild: en cirkel delad per sortiment (eller hela cirkeln i trädslagsfärgen när sortiment saknas), med skugga, 3D-gradient och smal mörk kant.
import { BJORK_KANT_FARG, HOG_TRADSLAG_FARG, sortimentFarg } from '../tradslag';

export const ritaHogTarta = (sortimentData: Record<string, number>, size: number, fallbackColor = '#6b7c3a'): ImageData => {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2, cy = size / 2, r = size / 2 - 3;

  // Skugga (mörk cirkel med offset nedåt)
  ctx.beginPath();
  ctx.arc(cx, cy + 2, r, 0, 2 * Math.PI);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fill();

  // Pie slices
  const total = Object.values(sortimentData).reduce((a, b) => a + b, 0);
  if (total === 0) {
    // Ingen sortimentfördelning (stammar utan sortiment, t.ex. gamla stockar
    // utan stem_key) → rita hela cirkeln i trädslagsfärgen, aldrig en naken oliv.
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 2 * Math.PI);
    ctx.fillStyle = fallbackColor;
    ctx.fill();
    if (fallbackColor === HOG_TRADSLAG_FARG['BJÖRK']) { ctx.strokeStyle = BJORK_KANT_FARG; ctx.lineWidth = 1.5; ctx.stroke(); }
  } else {
    let startAngle = -Math.PI / 2;
    const entries = Object.entries(sortimentData).sort((a, b) => b[1] - a[1]);
    for (const [sortiment, vol] of entries) {
      const sliceAngle = (vol / total) * 2 * Math.PI;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, startAngle, startAngle + sliceAngle);
      ctx.closePath();
      ctx.fillStyle = sortimentFarg(sortiment);
      ctx.fill();
      if (sortiment.startsWith('Björk')) { ctx.strokeStyle = BJORK_KANT_FARG; ctx.lineWidth = 1.5; ctx.stroke(); }   // vit björk får mörk kant så den syns mot fotot
      startAngle += sliceAngle;
    }
  }

  // 3D-gradient overlay (ljus topp, mörk botten)
  const grad = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
  grad.addColorStop(0, 'rgba(255,255,255,0.18)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, 2 * Math.PI);
  ctx.fillStyle = grad;
  ctx.fill();

  // Highlight-glans (ljus halvmåne uppe till vänster)
  ctx.beginPath();
  ctx.arc(cx - r * 0.25, cy - r * 0.25, r * 0.5, 0, 2 * Math.PI);
  const gloss = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.25, 0, cx - r * 0.25, cy - r * 0.25, r * 0.5);
  gloss.addColorStop(0, 'rgba(255,255,255,0.22)');
  gloss.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gloss;
  ctx.fill();

  // Smal mörk kant (2026-10-28: den vita kanten gjorde varje hög till en vit ring — röran). Sortimentsfärgerna rörs inte.
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, 2 * Math.PI);
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  return ctx.getImageData(0, 0, size, size);
};
