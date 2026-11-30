// Minikarta (TESTSIDA, steg 1): ren geometri. Lokala meter runt en mittpunkt (x = öster, y = norr) och kartruteräkning (Web Mercator).
// Inga beroenden på DOM — allt här går att testa utan webbläsare. Jämförelsen mellan rutor och ringar använder SAMMA lokala plan, så en ruta hamnar
// exakt där ringen säger (felet över ett 300 m-fönster är centimeter).

/** Meter per grad (båda axlarna; lng skalas med cos(lat)). 0,2 % fel mot verklig latitud — samma för ruta och ring, så de ligger rätt mot varandra. */
export const M_PER_GRAD = 111_200;

export interface LatLng { lat: number; lng: number }
export interface Lokal { x: number; y: number }

export function tillLokal(mitt: LatLng, p: LatLng): Lokal {
  return { x: (p.lng - mitt.lng) * Math.cos((mitt.lat * Math.PI) / 180) * M_PER_GRAD, y: (p.lat - mitt.lat) * M_PER_GRAD };
}
export function franLokal(mitt: LatLng, p: Lokal): LatLng {
  return { lat: mitt.lat + p.y / M_PER_GRAD, lng: mitt.lng + p.x / (Math.cos((mitt.lat * Math.PI) / 180) * M_PER_GRAD) };
}

/** Kompassriktning (grader, 0 = norr, medsols) från a till b. */
export function riktning(a: LatLng, b: LatLng): number {
  const d = tillLokal(a, b);
  return (((Math.atan2(d.x, d.y) * 180) / Math.PI) % 360 + 360) % 360;
}

export const ZOOM_MIN = 15;
export const ZOOM_MAX = 18;   // flygfotot har inga rutor över 18 (maxzoom i kartans källa)

/** Rutans nordvästra hörn. */
export function rutaNV(z: number, x: number, y: number): LatLng {
  const n = 2 ** z;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  return { lat, lng: (x / n) * 360 - 180 };
}
export function rutaFor(z: number, p: LatLng): { x: number; y: number } {
  const n = 2 ** z;
  const x = Math.floor(((p.lng + 180) / 360) * n);
  const latR = (p.lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2) * n);
  return { x, y };
}

/** Lägsta zoom där en rutpixel (256 px per ruta) inte är större än en skärmpixel: pxPerM = enhetspixlar per meter. */
export function valjZoom(pxPerM: number, lat: number): number {
  const z = Math.ceil(Math.log2(156_543.03 * Math.cos((lat * Math.PI) / 180) * Math.max(pxPerM, 1e-6)));
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
}

/** Alla rutor som behövs för en cirkel med radien `radieM` runt `mitt`. Begränsat antal (en dålig indata ger aldrig hundratals rutor). */
export function rutorFor(mitt: LatLng, radieM: number, z: number, max = 36): { z: number; x: number; y: number }[] {
  const nv = franLokal(mitt, { x: -radieM, y: radieM });
  const so = franLokal(mitt, { x: radieM, y: -radieM });
  const a = rutaFor(z, nv), b = rutaFor(z, so);
  const ut: { z: number; x: number; y: number }[] = [];
  for (let y = a.y; y <= b.y; y++) for (let x = a.x; x <= b.x; x++) { ut.push({ z, x, y }); if (ut.length >= max) return ut; }
  return ut;
}
