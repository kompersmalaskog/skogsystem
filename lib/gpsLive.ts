// GPS-positionen UTANFÖR React (2026-12-02): varje fix (~1 Hz) fick förut hela planeringssidan (21 000 rader, ~170 useState) att rendera om, eftersom positionen var `useState` i
// toppkomponenten. Nu ligger den här, och bara det som faktiskt beror på positionen prenumererar på den: effekter (`useGpsEffekt`), härledda värden som sidan visar (`useGpsAvledd`)
// och hooks som får butiken som indata. En fix ändrar sidans state först när ett härlett RESULTAT ändras (ett larmkort dyker upp, fällningscirkelns färg byter) — aldrig av fixen själv.
//
// Butiken är en liten fabrik, inte en global: sidan skapar EN per montering (`skapaGpsLive`), så ett test eller en andra montering aldrig delar position.
//
// REGLER
//   • `satt(...)` kallas av GPS-källorna (en gång per fix, med allt som hör ihop: position, noggrannhet, kurs, tid) och meddelar prenumeranterna EN gång, synkront.
//   • Läs alltid ur butiken vid anrop (`pos()`), aldrig från en kopia sparad vid en rendering — en kopia är gammal så fort sidan inte renderas om.
//   • En prenumerant som kastar får aldrig stoppa de andra eller GPS-källan.

export type GpsLL = { lat: number; lon: number };

export interface GpsUppdatering {
  /** `undefined` = oförändrad; `null` = ingen position. */
  pos?: GpsLL | null;
  noggrannhet?: number | null;
  kurs?: number | null;
  /** Klockan (ms) när senaste giltiga fixen kom in. */
  fixAt?: number | null;
}

export interface GpsLive {
  /** Senaste giltiga position som {lat, lon}, annars null. */
  pos(): GpsLL | null;
  /** GPS-noggrannhet i meter (telefonens egen uppgift, serial: hdop × 5). */
  noggrannhet(): number | null;
  /** GPS-kursen (lugn kurs, lib/korvyKurs) i grader, annars null. */
  kurs(): number | null;
  /** När senaste giltiga fixen kom in (ms), annars null. */
  fixAt(): number | null;
  /** Sätt det som ändrats i en fix och meddela prenumeranterna en gång. */
  satt(u: GpsUppdatering): void;
  /** Anropas efter varje `satt`. Returnerar avprenumerationen. */
  prenumerera(cb: () => void): () => void;
  /** Antal `satt`-anrop (för tester och mätning). */
  antalFixar(): number;
}

export function skapaGpsLive(): GpsLive {
  let pos: GpsLL | null = null;
  let noggrannhet: number | null = null;
  let kurs: number | null = null;
  let fixAt: number | null = null;
  let antal = 0;
  const lyssnare = new Set<() => void>();
  return {
    pos: () => pos,
    noggrannhet: () => noggrannhet,
    kurs: () => kurs,
    fixAt: () => fixAt,
    satt(u) {
      if (u.pos !== undefined) pos = u.pos;
      if (u.noggrannhet !== undefined) noggrannhet = u.noggrannhet;
      if (u.kurs !== undefined) kurs = u.kurs;
      if (u.fixAt !== undefined) fixAt = u.fixAt;
      antal++;
      for (const cb of Array.from(lyssnare)) { try { cb(); } catch (e) { console.error('[gpsLive] prenumerant kastade:', e); } }
    },
    prenumerera(cb) { lyssnare.add(cb); return () => { lyssnare.delete(cb); }; },
    antalFixar: () => antal,
  };
}
