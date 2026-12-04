// RITA PÅ FOTOT DIREKT (2026-12-04, Martin: "som Vidas uppföljning"): pil, ring och text på bilden INNAN den sparas.
//
// Fotot finns inte på servern än när man ritar — det ligger bara i telefonen. Därför är noteringarna UTKAST i minnet medan arket är öppet, med
// samma form som en sparad notering (så fotoytan ritar dem precis likadant), och när man trycker Spara läggs de i egenkontrollens kö EFTER fotot.
// Kön skickar dem i samma "fil" som fotot (`foto:<id>`), alltså först när fotots rad finns.
//
// Samma regler som en sparad notering (lib/egenkontroll.ts skapaNotering/andraNotering): texten rensas och får inte vara tom, avsikten måste
// vara giltig, platsen måste gå att läsa, och etikettens förskjutning klämms mot bilden med samma funktion som renderar (klamEtikett) — det som
// sparas är det som visas. Tom text vid ändring = noteringen tas bort.

import type { NoteringForskjutning, NoteringInmatning } from './egenkontroll';
import type { NyPost } from './egenkontrollKo';
import { fotoAnkare, fotoKoordinaterGiltiga } from './egenkontrollFotoEtikett';
import { NOTERING_ETIKETT_MAX, arAvsikt, klamEtikett, rensaEtikett, verktygTillForm, type Notering, type NoteringAvsikt } from './egenkontrollNotering';

/** Etikettens förskjutning klämd mot bilden — samma regel som databasraden får. */
function klamd(typ: 'punkt' | 'linje', koordinater: [number, number][], f: { bildHojd: number; dx: number; dy: number; ruta: NoteringForskjutning['ruta'] }) {
  const a = fotoAnkare({ typ, punkter: koordinater }, f.bildHojd);
  if (!a) throw new Error('Platsen på bilden saknas — rita om noteringen.');
  return klamEtikett({ u: a.x, v: a.y / f.bildHojd, bildHojd: f.bildHojd, dx: f.dx, dy: f.dy, ruta: f.ruta });
}

function kravText(text: string, avsikt: NoteringAvsikt): string {
  const etikett = rensaEtikett(text);
  if (etikett === '') throw new Error('Skriv vad noteringen ska säga.');
  if (etikett.length > NOTERING_ETIKETT_MAX) throw new Error(`Texten är för lång (högst ${NOTERING_ETIKETT_MAX} tecken).`);
  if (!arAvsikt(avsikt)) throw new Error('Välj om det blev så här eller skulle ha gjorts så här.');
  return etikett;
}

/** En ny notering på fotot som ett utkast. Kastar med samma texter som en sparad notering. */
export function skapaUtkast(lista: Notering[], i: NoteringInmatning, nu: string = new Date().toISOString()): Notering[] {
  const etikett = kravText(i.etikett, i.avsikt);
  const { typ, pil } = verktygTillForm(i.verktyg);
  if (!i.foto || !(i.foto.bildHojd > 0) || !i.foto.fotoId) throw new Error('Bilden gick inte att läsa — stäng den och öppna den igen.');
  if (!fotoKoordinaterGiltiga(typ, i.koordinater)) throw new Error('Platsen på bilden saknas — rita om noteringen.');
  const k = klamd(typ, i.koordinater, i.foto);
  const ny: Notering = {
    id: i.id, egenkontroll_id: i.egenkontrollId, underlag: 'foto', foto_id: i.foto.fotoId, typ, pil, etikett, avsikt: i.avsikt,
    koordinater: i.koordinater, etikett_dx: k.dx, etikett_dy: k.dy, skapad: nu, andrad: nu,
  };
  // Samma id igen (ett andra tryck på Klar) = samma notering, aldrig två.
  return [...lista.filter((n) => n.id !== i.id), ny];
}

/** Ändrar ett utkast. Tom text = borttagen. */
export function andraUtkast(
  lista: Notering[], id: string, nytt: { etikett: string; avsikt: NoteringAvsikt; forskjutning?: NoteringForskjutning }, nu: string = new Date().toISOString(),
): Notering[] {
  if (rensaEtikett(nytt.etikett) === '') return lista.filter((n) => n.id !== id);
  const etikett = kravText(nytt.etikett, nytt.avsikt);
  return lista.map((n) => {
    if (n.id !== id) return n;
    const f = nytt.forskjutning;
    const k = f ? klamd(n.typ, n.koordinater, f) : null;
    return { ...n, etikett, avsikt: nytt.avsikt, etikett_dx: k ? k.dx : n.etikett_dx, etikett_dy: k ? k.dy : n.etikett_dy, andrad: nu };
  });
}

/** Utkasten som köposter, i den ordning de ritades. */
export function utkastTillPoster(lista: Notering[], rundaId: string, fotoId: string): NyPost[] {
  return lista.map((n) => ({
    typ: 'notering', rundaId, noteringId: n.id, fotoId, ntyp: n.typ, pil: n.pil, etikett: n.etikett, avsikt: n.avsikt,
    koordinater: n.koordinater, dx: n.etikett_dx ?? 0, dy: n.etikett_dy ?? 0,
  }));
}

/** Kort text om utkasten under bilden i arket. */
export function utkastText(antal: number): string {
  return antal === 0 ? 'Skriv på bilden' : antal === 1 ? 'Skriv på bilden · 1 notering' : `Skriv på bilden · ${antal} noteringar`;
}
