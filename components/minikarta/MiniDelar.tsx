'use client';

// MINIKARTANS delar som ritas i det lilla fönstret (React-portaler in i fönstrets dokument, se lib/minikarta/pipKarta):
//   • MiniRad       — det enda som inte är karta: Högstubbar och Evighetsträd med räknare. Tryck sätter ut en på maskinens position; kort "Ångra".
//   • MiniVarning   — fönstrets kant blinkar i färgen för vad det är (fara, kultur, hänsyn, gräns). Inget ljud, ingen ruta över kartan. EN gång per närmande.
//   • MiniViktigt   — orange Viktigt-kommentar som lyfts när maskinen kommer nära (en rad längst ner, försvinner av sig själv).
// Knappen längst till höger på raden växlar var kartan ligger: "Stora kartan" (kartan till stora fönstret, fönstret krymper till raden) och "Visa karta" (tillbaka). Ingen text, bara en ikon.
// All text och alla färger kommer ur tokens; inget objektnamn, ingen titelrad, inga lagerknappar (det görs i stora kartan).

import React, { useEffect, useState } from 'react';
import { AVSTAND, FARG, KNAPP, RADIE, TNUM, TYP } from '@/lib/design/tokens';
import type { RaknareVy } from '@/components/planering/KorvyObjektPill';
import { VARN_FARG, type VarnHandelse } from '@/lib/minikarta/varning';
import type { LarmKort, LarmNasta } from '@/lib/larm/larm';
import type { Maskinroll } from '@/lib/malbilder';
import { LarmIkon } from '@/components/SymbolIkon';
import { LarmKortInre, KameraIkon, forstaMening, type LarmFoto } from '@/components/planering/LarmKort';

export const MINI_RAD_HOJD = 48;

function Raknare({ ikon, vy, onTryck, testid, namn }: { ikon: React.ReactNode; vy: RaknareVy; onTryck: () => void; testid: string; namn: string }) {
  const { antal, krav, status } = vy;
  const nu = vy.nu ?? 0;
  const farg = nu > 0 || status === 'efter' ? FARG.orange : status === 'uppfyllt' ? FARG.gron : FARG.text;
  const text = krav != null ? `${antal}/${krav}` : `${antal}`;
  return (
    <button type="button" data-testid={testid} data-status={status} aria-label={`${namn} ${antal}${krav != null ? ` av ${krav}` : ''}. Sätt ut en vid maskinen.`} onClick={onTryck}
      style={{ flex: 1, minWidth: 0, height: MINI_RAD_HOJD, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: AVSTAND.s, border: 'none', background: 'transparent', color: FARG.text2, cursor: 'pointer', fontFamily: 'inherit', touchAction: 'manipulation' }}>
      <span aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'center' }}>{ikon}</span>
      <b style={{ color: farg, ...TYP.rubrik, ...TNUM }}>{text}</b>
      {nu > 0 && <span style={{ color: FARG.orange, ...TYP.meta, fontWeight: 600 }}>· {nu} nu</span>}
      {status === 'uppfyllt' && <span aria-hidden="true" style={{ color: FARG.gron, ...TYP.rubrik }}>✓</span>}
    </button>
  );
}

/** Knappens träffyta: minst 44 px (Martin 2026-12-01), fast bredd så raden inte hoppar när ikonen byts. */
export const MINI_KARTA_KNAPP_BREDD = 56;
/** Luft mellan Evighetsträd-knappen och kartknappen: ett tryck som missar hamnar i tomrummet, inte på ett träd. */
export const MINI_KARTA_LUFT = AVSTAND.l;

const IKON_STORA = 'M21 11V3h-8l3.29 3.29-10 10L3 13v8h8l-3.29-3.29 10-10z';   // Material "open_in_full": kartan växer ut ur fönstret
const IKON_KARTA = 'M20.5 3l-.16.03L15 5.1 9 3 3.36 4.9c-.21.07-.36.25-.36.48V20.5c0 .28.22.5.5.5l.16-.03L9 18.9l6 2.1 5.64-1.9c.21-.07.36-.25.36-.48V3.5c0-.28-.22-.5-.5-.5zM15 19l-6-2.11V5l6 2.11V19z';   // Material "map"

function KartKnapp({ stora, onTryck }: { stora: boolean; onTryck: () => void }) {
  const namn = stora ? 'Visa karta' : 'Stora kartan';
  // På den krympta raden (kartan i stora fönstret) är knappen HELA fönstret: hela ytan går att trycka på, hur litet Chrome än låter fönstret bli.
  const fyll: React.CSSProperties = stora ? { flex: 1, width: '100%', height: '100%', minWidth: 0 } : { flex: `0 0 ${MINI_KARTA_KNAPP_BREDD}px`, width: MINI_KARTA_KNAPP_BREDD, height: MINI_RAD_HOJD };
  return (
    <button type="button" data-testid="mini-karta-knapp" data-lage={stora ? 'stora' : 'mini'} aria-label={namn} title={namn} onClick={onTryck} className="press-dim"
      style={{ ...fyll, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 'none', background: stora ? FARG.kort : 'transparent', color: FARG.text, cursor: 'pointer', touchAction: 'manipulation', padding: 0 }}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width={26} height={26} fill="currentColor"><path d={stora ? IKON_KARTA : IKON_STORA} /></svg>
    </button>
  );
}

export function MiniRad({ hogstubbar, evighetstrad, ikonHogstubbe, ikonEvighetstrad, onHogstubbe, onEvighetstrad, angra, kartaStora, onVaxlaKarta }: {
  hogstubbar: RaknareVy; evighetstrad: RaknareVy; ikonHogstubbe: React.ReactNode; ikonEvighetstrad: React.ReactNode;
  onHogstubbe: () => void; onEvighetstrad: () => void;
  /** Kartan ligger i stora fönstret: minifönstret visar då BARA knappen "Visa karta" (ingen räknare, inget kvitto). */
  kartaStora: boolean; onVaxlaKarta: () => void;
  /** Kvittot efter att något satts ut: texten och Ångra (i några sekunder). null = inget kvitto. */
  angra: { text: string; ton: 'ok' | 'fel'; onAngra?: () => void } | null;
}) {
  // Kartan ligger i stora fönstret: minifönstret är bara knappen "Visa karta". Inga räknare (de står i stora kartans rad), inget kvitto.
  if (kartaStora) {
    return (
      <div data-testid="mini-rad" data-bara-knapp="1" style={{ background: FARG.kort, height: '100vh', display: 'flex' }}>
        <KartKnapp stora onTryck={onVaxlaKarta} />
      </div>
    );
  }
  return (
    <div data-testid="mini-rad" style={{ background: FARG.kort, borderBottom: `1px solid ${FARG.linje}`, position: 'relative' }}>
      <div style={{ display: 'flex', alignItems: 'stretch', height: MINI_RAD_HOJD }}>
        <Raknare testid="mini-hogstubbe" namn="Högstubbar" ikon={ikonHogstubbe} vy={hogstubbar} onTryck={onHogstubbe} />
        <span aria-hidden="true" style={{ width: 1, alignSelf: 'center', height: AVSTAND.xl, background: FARG.linje }} />
        <Raknare testid="mini-evighetstrad" namn="Evighetsträd" ikon={ikonEvighetstrad} vy={evighetstrad} onTryck={onEvighetstrad} />
        <span aria-hidden="true" data-testid="mini-karta-luft" style={{ flex: `0 0 ${MINI_KARTA_LUFT}px`, width: MINI_KARTA_LUFT }} />
        <span aria-hidden="true" data-testid="mini-karta-avskiljare" style={{ flex: '0 0 2px', width: 2, alignSelf: 'center', height: AVSTAND.xl + AVSTAND.s, background: FARG.text3 }} />
        <KartKnapp stora={kartaStora} onTryck={onVaxlaKarta} />
      </div>
      {angra && (
        <div data-testid="mini-kvitto" role="status" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: MINI_RAD_HOJD, display: 'flex', alignItems: 'center', gap: AVSTAND.m, padding: `0 ${AVSTAND.m}px`, background: FARG.upphojt, ...TYP.text }}>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: angra.ton === 'fel' ? FARG.orange : FARG.text }}>{angra.text}</span>
          {angra.onAngra && (
            <button type="button" data-testid="mini-angra" onClick={angra.onAngra}
              style={{ height: MINI_RAD_HOJD, minWidth: 64, border: 'none', background: 'transparent', color: FARG.bla, cursor: 'pointer', fontFamily: 'inherit', ...TYP.listtitel, touchAction: 'manipulation' }}>
              Ångra
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Faran: tydlig puls i ca 10 s, därefter en fast röd kant (så länge den är nära). */
export const FARA_PULS_S = 1.4;
export const FARA_PULS_ANTAL = 7;
const FARA_PULS_PX = 7;
const FARA_KANT_PX = 4;

/** Pulsens utseende efter vikt (Martin 2026-12-01): bara faran tar plats, resten är en mjuk påminnelse. Färgen kommer alltid ur VARN_FARG (= symbolens färg på kartan). */
const PULS_STIL: Record<VarnHandelse['typ'], { tjock: number; namn: string; tid: number; gange: number; glod?: boolean }> = {
  fara: { tjock: 3, namn: 'miniPulsDiskret', tid: 3.6, gange: 1 },        // nivå 1 (50 m); nivå 2 är den fortsatta pulsen nedan
  kultur: { tjock: 4, namn: 'miniPulsTva', tid: 1.8, gange: 2 },          // två pulser
  hansyn: { tjock: 3, namn: 'miniPulsMjuk', tid: 3.2, gange: 1 },         // en mjuk
  grans: { tjock: 2, namn: 'miniPulsSvag', tid: 3.2, gange: 1 },          // en svag
  viktigt: { tjock: 3, namn: 'miniPulsDiskret', tid: 3.6, gange: 1 },
};

/**
 * Kanten som pulserar. `nyckel` startar om animationen för en ny varning; engångspulserna tar bort sig själva när de är klara (ingen timer).
 * `faraPagar`: en fara inom 20 m — en tydlig röd puls i ca 10 s som sedan lugnar sig till en fast röd kant, kvar tills maskinen passerat.
 */
export function MiniVarning({ handelse, nyckel, onSlut, faraPagar = false }: { handelse: VarnHandelse | null; nyckel: number; onSlut: () => void; faraPagar?: boolean }) {
  const st = handelse ? PULS_STIL[handelse.typ] : null;
  return (
    <>
      <style>{`
        @keyframes miniPulsDiskret { 0%,100% { opacity: 0; } 25%,75% { opacity: 0.55; } 50% { opacity: 0.15; } }
        @keyframes miniPulsTva { 0%,100% { opacity: 0; } 50% { opacity: 0.85; } }
        @keyframes miniPulsMjuk { 0%,100% { opacity: 0; } 50% { opacity: 0.5; } }
        @keyframes miniPulsSvag { 0%,100% { opacity: 0; } 50% { opacity: 0.3; } }
        @keyframes miniPulsFara { 0%,100% { opacity: 0; } 40% { opacity: 1; } }
        @keyframes miniStillaKant { 0%,85% { opacity: 0.85; } 100% { opacity: 0; } }
        @media (prefers-reduced-motion: reduce) { [data-mini-varning] { animation: miniStillaKant 3s linear 1 forwards !important; } [data-mini-varning-puls] { display: none !important; } }
      `}</style>
      {handelse && st && (
        <div key={nyckel} data-mini-varning data-typ={handelse.typ} data-niva={handelse.niva} aria-hidden="true" onAnimationEnd={onSlut}
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none', boxSizing: 'border-box', border: `${st.tjock}px solid ${handelse.farg}`, borderRadius: 0,
            animation: `${st.namn} ${st.tid}s ease-in-out ${st.gange} forwards`, opacity: 0 }} />
      )}
      {faraPagar && (
        <>
          {/* Först en tydlig puls i ca 10 s (7 × 1,4 s) som sedan tonar ut, under den en FAST röd kant som ligger kvar så länge maskinen är inom 20 m (Martin 2026-12-01: ingen evig blinkning). */}
          <div data-mini-varning-pagar data-typ="fara" data-niva={2} aria-hidden="true"
            style={{ position: 'absolute', inset: 0, pointerEvents: 'none', boxSizing: 'border-box', border: `${FARA_KANT_PX}px solid ${VARN_FARG.fara}`, borderRadius: 0, opacity: 0.9 }} />
          <div data-mini-varning-puls aria-hidden="true"
            style={{ position: 'absolute', inset: 0, pointerEvents: 'none', boxSizing: 'border-box', border: `${FARA_PULS_PX}px solid ${VARN_FARG.fara}`, boxShadow: `inset 0 0 26px ${VARN_FARG.fara}`, borderRadius: 0, opacity: 0,
              animation: `miniPulsFara ${FARA_PULS_S}s ease-in-out ${FARA_PULS_ANTAL} forwards` }} />
        </>
      )}
    </>
  );
}

/** Orange Viktigt-rad som lyfts när maskinen kommer nära. Tonar bort av sig själv. */
export function MiniViktigt({ text, nyckel, lyft = 0 }: { text: string | null; nyckel: number; lyft?: number }) {
  if (!text) return null;
  return (
    <>
      <style>{`@keyframes miniViktigtUt { 0%,86% { opacity: 1; } 100% { opacity: 0; visibility: hidden; } }`}</style>
      <div key={nyckel} data-testid="mini-viktigt" role="status"
        style={{ position: 'absolute', left: AVSTAND.s, right: AVSTAND.s, bottom: AVSTAND.s + lyft, padding: `${AVSTAND.s}px ${AVSTAND.m}px`, borderRadius: RADIE.knapp, background: FARG.orange, color: FARG.bg, ...TYP.listtitel,
          display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', pointerEvents: 'none', animation: 'miniViktigtUt 9s linear 1 forwards' }}>
        {text}
      </div>
    </>
  );
}

/** Stora vyn medan kartan ligger i minifönstret: ett lugnt besked i stället för en svart yta, och ett tryck flyttar kartan hit (samma som knappen Stora kartan i minifönstret). */
export function MiniStorVy({ onTillbaka }: { onTillbaka: () => void }) {
  return (
    <div data-testid="mini-stor-vy" role="status"
      style={{ position: 'absolute', inset: 0, zIndex: 2, background: FARG.bg, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: AVSTAND.l, padding: AVSTAND.xl, textAlign: 'center' }}>
      <div style={{ color: FARG.text, ...TYP.rubrik }}>Kartan visas i minifönstret</div>
      <button type="button" data-testid="mini-ta-tillbaka" onClick={onTillbaka} className="press-dim"
        style={{ ...KNAPP.primar, width: 'auto', minWidth: 220, padding: `0 ${AVSTAND.xl}px`, cursor: 'pointer', fontFamily: 'inherit' }}>
        Ta tillbaka kartan
      </button>
    </div>
  );
}

/** Saknas position syns inte maskinens pil: en diskret rad säger det i stället för att kartan bara tiger. */
export function MiniIngenPosition() {
  return (
    <div data-testid="mini-ingen-position" role="status"
      style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', padding: `${AVSTAND.xs}px ${AVSTAND.m}px`, borderRadius: RADIE.rad, background: 'rgba(0,0,0,0.55)', color: FARG.text2, ...TYP.meta, pointerEvents: 'none', whiteSpace: 'nowrap' }}>
      Ingen position
    </div>
  );
}


/** Höjden på den smala larmraden: Viktigt-raden lyfts över den. */
export const MINI_LARM_RAD_HOJD = 64;

/**
 * NÄRHETSLARMET i minifönstret (Martin 2026-11-30: stora fönstret ligger bakom Dasa/Opti, så föraren såg bara kantpulsen — inte vad det var eller hur långt).
 * EN smal rad längst ner (täcker bara en remsa): symbol, namn, avstånd, första meningen av kommentaren, "+N till" och Sett. Samma larm och samma logik som stora
 * kartan (`larm` från useKorvyLarm) — inget eget. Tryck på raden = hela larmkortet (kommentarer + målbild + all text) i minifönstret. Sett stänger raden.
 */
export function MiniLarm({ kort, fler, riktning, roll, kanSett, onSett, onVisaMalbild, foton }: {
  kort: LarmKort | null; fler: readonly LarmNasta[]; riktning: string | null; roll: Maskinroll | null;
  /** Fotona på objektet: raden visar bara en liten kameraikon (raden ska vara smal), bilden syns i det uppfällda kortet. */
  foton?: readonly LarmFoto[];
  /** Larmet som väntar på kvittering är det som visas på raden (annars finns ingen Sett-knapp). */
  kanSett: boolean; onSett: () => void; onVisaMalbild: (nyckel: string) => void;
}) {
  const [oppen, setOppen] = useState(false);
  const [dolt, setDolt] = useState<string | null>(null);
  const id = kort?.id ?? null;
  // Larmet är borta, eller ett annat larm har tagit över: stäng kortet och börja om (ett nytt larm visas alltid, också efter Sett på ett tidigare).
  useEffect(() => { setOppen(false); }, [id]);
  useEffect(() => { if (dolt && dolt !== id) setDolt(null); }, [id, dolt]);
  if (!kort || dolt === kort.id) return null;
  const sett = () => { onSett(); setOppen(false); setDolt(kort.id); };
  const mening = forstaMening(kort.kommentar);
  return (
    <>
      {!oppen && <div data-testid="mini-larm-rad" data-grupp={kort.grupp} role="alert" onClick={() => setOppen(true)}
        style={{ position: 'absolute', left: AVSTAND.xs, right: AVSTAND.xs, bottom: AVSTAND.xs, minHeight: MINI_LARM_RAD_HOJD, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: AVSTAND.s,
          padding: `${AVSTAND.xs}px ${AVSTAND.xs}px ${AVSTAND.xs}px ${AVSTAND.s}px`, background: FARG.kort, border: `3px solid ${kort.farg}`, borderRadius: RADIE.knapp, color: FARG.text, pointerEvents: 'auto', cursor: 'pointer', touchAction: 'manipulation', overflow: 'hidden' }}>
        <span aria-hidden="true" style={{ flexShrink: 0, display: 'flex' }}><LarmIkon kalla={kort.kalla} typ={kort.typ} grupp={kort.grupp} storlek={36} /></span>
        <span style={{ flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <span style={{ display: 'flex', alignItems: 'baseline', gap: AVSTAND.s, minWidth: 0 }}>
            <b data-testid="mini-larm-namn" style={{ ...TYP.listtitel, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{kort.namn}</b>
            {kort.avstandM != null && <b data-testid="mini-larm-meter" style={{ flexShrink: 0, ...TYP.listtitel, ...TNUM }}>{kort.avstandM} m</b>}
            {fler.length > 0 && <span data-testid="mini-larm-fler" style={{ flexShrink: 0, color: FARG.text2, ...TYP.meta }}>+{fler.length} till</span>}
            {foton && foton.length > 0 && <span data-testid="mini-larm-foto-ikon" style={{ flexShrink: 0, display: 'inline-flex' }}><KameraIkon storlek={18} /></span>}
          </span>
          {mening && <span data-testid="mini-larm-kommentar" style={{ color: FARG.text2, ...TYP.meta, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{mening}</span>}
        </span>
        {kanSett && (
          <button type="button" data-testid="mini-larm-sett" aria-label={`Sett ${kort.namn}`} onClick={(e) => { e.stopPropagation(); sett(); }} className="press-dim"
            style={{ flexShrink: 0, minWidth: 76, minHeight: 48, border: 'none', borderRadius: RADIE.knapp, background: FARG.text, color: FARG.bg, cursor: 'pointer', fontFamily: 'inherit', touchAction: 'manipulation', ...TYP.listtitel }}>
            ✓ Sett
          </button>
        )}
      </div>}
      {oppen && (
        <div data-testid="mini-larm-oppen" onClick={() => setOppen(false)}
          style={{ position: 'absolute', inset: 0, zIndex: 700, overflowY: 'auto', background: 'rgba(0,0,0,0.78)', padding: AVSTAND.s, boxSizing: 'border-box', pointerEvents: 'auto', touchAction: 'pan-y' }}>
          <div onClick={(e) => e.stopPropagation()} style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s }}>
            <LarmKortInre kort={kort} riktning={riktning} fler={fler} roll={roll} onVisaMalbild={onVisaMalbild} utanPuls fullKommentar foton={foton} />
            <div style={{ display: 'flex', gap: AVSTAND.s }}>
              {kanSett && (
                <button type="button" data-testid="mini-larm-oppen-sett" onClick={sett} className="press-dim"
                  style={{ flex: 1, minHeight: 48, border: 'none', borderRadius: RADIE.knapp, background: FARG.text, color: FARG.bg, cursor: 'pointer', fontFamily: 'inherit', touchAction: 'manipulation', ...TYP.listtitel }}>✓ Sett</button>
              )}
              <button type="button" data-testid="mini-larm-stang" onClick={() => setOppen(false)} className="press-dim"
                style={{ flex: 1, minHeight: 48, border: 'none', borderRadius: RADIE.knapp, background: 'rgba(255,255,255,0.10)', color: FARG.text, cursor: 'pointer', fontFamily: 'inherit', touchAction: 'manipulation', ...TYP.listtitel }}>Stäng</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
