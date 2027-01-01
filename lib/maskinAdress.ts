// Maskinvyn har en egen adress: /maskin. Planeringsvyn (/planering) är för den som planerar.
//
// Båda sidorna renderar SAMMA PlannerPage (steg 1 av uppdelningen flyttar ingen kod). Det som skiljer är vilken adress
// en enhet hamnar på, så att maskinen och planeraren kan skiljas åt och delas upp i senare steg:
//
//   enhet med vald maskin (enhet_maskin_id)   → /maskin   (en gammal /planering-adress, t.ex. från en push, ett bokmärke eller PWA:ns
//                                                           start, skickas hit med sin query)
//   enhet utan vald maskin, /maskin utan ?som → /planering (telefon, planerare, vanlig dator)
//   /maskin?som=<maskin>                      → orört (admins testläge, skriver ingenting)
//
// Beslutet är rent och testbart. Sidoeffekten (omdirigeringen) ligger i components/planering/PlaneringsVy.tsx och components/maskin/MaskinVy.tsx.

export const MASKIN_SIDA = '/maskin';
export const PLANERING_SIDA = '/planering';

/** Adressen en maskinenhet ska ha: /maskin med query och hash som de var (objekt, maskinmeny, installningar …). */
export function maskinAdress(search: string = '', hash: string = ''): string {
  return `${MASKIN_SIDA}${search}${hash}`;
}

/** Adressen en icke-maskin ska ha när den av misstag hamnat på /maskin (utan ?som=). */
export function planeringAdress(search: string = '', hash: string = ''): string {
  return `${PLANERING_SIDA}${search}${hash}`;
}

export type SidaBeslut = { typ: 'stanna' } | { typ: 'till'; sokvag: string };

/** Ska enheten byta sida? `sokvag` = nuvarande path ('/planering' eller '/maskin'), `som` = ?som= (testläget). */
export function beslutaSida(a: {
  sokvag: string;
  enhetMaskinId: string | null | undefined;
  som: string | null | undefined;
}): SidaBeslut {
  if (a.som && a.som.trim()) return { typ: 'stanna' };              // testläget rörs aldrig
  const arMaskin = !!(a.enhetMaskinId && a.enhetMaskinId.trim());
  if (a.sokvag === PLANERING_SIDA && arMaskin) return { typ: 'till', sokvag: MASKIN_SIDA };
  if (a.sokvag === MASKIN_SIDA && !arMaskin) return { typ: 'till', sokvag: PLANERING_SIDA };
  return { typ: 'stanna' };
}

/** Är det här adressen till kartvyn (planering eller maskin)? */
export const arKartSida = (path: string): boolean =>
  path === PLANERING_SIDA || path.startsWith(`${PLANERING_SIDA}/`) || path === MASKIN_SIDA || path.startsWith(`${MASKIN_SIDA}/`);
