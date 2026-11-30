'use client';

// MINIKARTANS delar som ritas i det lilla fönstret (React-portaler in i fönstrets dokument, se lib/minikarta/pipKarta):
//   • MiniRad       — det enda som inte är karta: Högstubbar och Evighetsträd med räknare. Tryck sätter ut en på maskinens position; kort "Ångra".
//   • MiniVarning   — fönstrets kant blinkar i färgen för vad det är (fara, kultur, hänsyn, gräns). Inget ljud, ingen ruta över kartan. EN gång per närmande.
//   • MiniViktigt   — orange Viktigt-kommentar som lyfts när maskinen kommer nära (en rad längst ner, försvinner av sig själv).
// All text och alla färger kommer ur tokens; inget objektnamn, ingen titelrad, inga lagerknappar (det görs i stora kartan).

import React from 'react';
import { AVSTAND, FARG, KNAPP, RADIE, TNUM, TYP } from '@/lib/design/tokens';
import type { RaknareVy } from '@/components/planering/KorvyObjektPill';
import type { VarnHandelse } from '@/lib/minikarta/varning';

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

export function MiniRad({ hogstubbar, evighetstrad, ikonHogstubbe, ikonEvighetstrad, onHogstubbe, onEvighetstrad, angra }: {
  hogstubbar: RaknareVy; evighetstrad: RaknareVy; ikonHogstubbe: React.ReactNode; ikonEvighetstrad: React.ReactNode;
  onHogstubbe: () => void; onEvighetstrad: () => void;
  /** Kvittot efter att något satts ut: texten och Ångra (i några sekunder). null = inget kvitto. */
  angra: { text: string; ton: 'ok' | 'fel'; onAngra?: () => void } | null;
}) {
  return (
    <div data-testid="mini-rad" style={{ background: FARG.kort, borderBottom: `1px solid ${FARG.linje}`, position: 'relative' }}>
      <div style={{ display: 'flex', alignItems: 'stretch', height: MINI_RAD_HOJD }}>
        <Raknare testid="mini-hogstubbe" namn="Högstubbar" ikon={ikonHogstubbe} vy={hogstubbar} onTryck={onHogstubbe} />
        <span aria-hidden="true" style={{ width: 1, alignSelf: 'center', height: AVSTAND.xl, background: FARG.linje }} />
        <Raknare testid="mini-evighetstrad" namn="Evighetsträd" ikon={ikonEvighetstrad} vy={evighetstrad} onTryck={onEvighetstrad} />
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

/** Kanten som blinkar. `nyckel` startar om animationen för en ny varning; den tar bort sig själv när den är klar (ingen timer). */
export function MiniVarning({ handelse, nyckel, onSlut }: { handelse: VarnHandelse | null; nyckel: number; onSlut: () => void }) {
  if (!handelse) return null;
  const tydlig = handelse.niva === 2;
  const tjock = tydlig ? 7 : 3;
  const namn = tydlig ? 'miniPulsTydlig' : 'miniPulsDiskret';
  const tid = tydlig ? 4.2 : 3.6;
  return (
    <>
      <style>{`
        @keyframes miniPulsDiskret { 0%,100% { opacity: 0; } 25%,75% { opacity: 0.55; } 50% { opacity: 0.15; } }
        @keyframes miniPulsTydlig { 0%,100% { opacity: 0; } 12%,62% { opacity: 1; } 37% { opacity: 0.35; } 87% { opacity: 0.6; } }
        @keyframes miniStillaKant { 0%,85% { opacity: 0.85; } 100% { opacity: 0; } }
        @media (prefers-reduced-motion: reduce) { [data-mini-varning] { animation: miniStillaKant 3s linear 1 forwards !important; } }
      `}</style>
      <div key={nyckel} data-mini-varning data-typ={handelse.typ} data-niva={handelse.niva} aria-hidden="true" onAnimationEnd={onSlut}
        style={{
          position: 'absolute', inset: 0, pointerEvents: 'none', boxSizing: 'border-box', border: `${tjock}px solid ${handelse.farg}`,
          boxShadow: tydlig ? `inset 0 0 26px ${handelse.farg}` : undefined, borderRadius: 0,
          animation: `${namn} ${tid}s ease-in-out ${tydlig ? 1 : 1} forwards`, opacity: 0,
        }} />
    </>
  );
}

/** Orange Viktigt-rad som lyfts när maskinen kommer nära. Tonar bort av sig själv. */
export function MiniViktigt({ text, nyckel }: { text: string | null; nyckel: number }) {
  if (!text) return null;
  return (
    <>
      <style>{`@keyframes miniViktigtUt { 0%,86% { opacity: 1; } 100% { opacity: 0; visibility: hidden; } }`}</style>
      <div key={nyckel} data-testid="mini-viktigt" role="status"
        style={{ position: 'absolute', left: AVSTAND.s, right: AVSTAND.s, bottom: AVSTAND.s, padding: `${AVSTAND.s}px ${AVSTAND.m}px`, borderRadius: RADIE.knapp, background: FARG.orange, color: FARG.bg, ...TYP.listtitel,
          display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', pointerEvents: 'none', animation: 'miniViktigtUt 9s linear 1 forwards' }}>
        {text}
      </div>
    </>
  );
}

/** Stora vyn medan kartan ligger i minifönstret: ett lugnt besked i stället för en svart yta, och ett tryck tar tillbaka kartan (samma som dubbeltryck i minifönstret). */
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
