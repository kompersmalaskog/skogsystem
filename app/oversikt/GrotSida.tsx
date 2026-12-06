'use client';
// GROT SOM DIGITALT A4 (Martin 2026-12-06: "jag vill ha det på en digital A4 också samma som objekten"). Helskärm under toppfältet
// (z 30), som Överblick och Lovat markägarna. Varje rad är EXAKT A4:ns rad (grotDokRad i lib/grotvy/a4) — skärmen och papperet säger
// aldrig olika saker. Ett tryck på en trakt öppnar den i GROT-arket; "Dela som PDF" ger papperet.

import React from 'react';
import { AVSTAND, FARG, KNAPP, KOLUMN, TRAFFYTA, TYP, underTopbar } from '@/lib/design/tokens';
import Sektion from '@/components/design/Sektion';
import { grotDokRad, grotSvar } from '@/lib/grotvy/a4';
import { arForsenad, type GrotLista, type GrotRad } from '@/lib/grotvy/lista';

const CSS = `
.grotsida { position: fixed; top: ${underTopbar()}; left: 0; right: 0; bottom: 0; z-index: 30; overflow-y: auto; background: ${FARG.bg}; color: ${FARG.text}; container-type: inline-size; }
.gs-rutnat { display: grid; grid-template-columns: 1fr; gap: ${AVSTAND.xl}px; align-items: start; }
@container (min-width: 760px) { .gs-rutnat { grid-template-columns: 1fr 1fr; } }
`;

function Rad({ r, idag, hoger, sista, onTryck }: { r: GrotRad; idag: string; hoger: string | null; sista: boolean; onTryck: (r: GrotRad) => void }) {
  const d = grotDokRad(r, idag, hoger);
  const rader = (d.text ?? '').split('\n').filter(Boolean);
  return (
    <button type="button" data-gs-rad={r.id} onClick={() => onTryck(r)}
      style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs, width: '100%', minHeight: TRAFFYTA.min, padding: `${AVSTAND.m}px 0`, border: 'none', borderBottom: sista ? 'none' : `1px solid ${FARG.linje}`, background: 'none', color: FARG.text, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
      <span style={{ display: 'flex', gap: AVSTAND.m, alignItems: 'baseline', width: '100%' }}>
        <span style={{ ...TYP.listtitel, flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{d.titel}</span>
        <span style={{ ...TYP.meta, flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{d.status}</span>
      </span>
      {rader.map((t, i) => {
        // Orange bara på det som kräver något: markägarens datum när det passerat, och dålig bärighet.
        const orange = (i === 0 && r.senast != null && arForsenad(r)) || t === 'dålig bärighet';
        return <span key={i} style={{ ...TYP.meta, color: orange ? FARG.orange : FARG.text2 }}>{t}</span>;
      })}
    </button>
  );
}

export function GrotSida({ lista, idag, hoger, onOppna, onPdf, onStang }: {
  lista: GrotLista; idag: string; hoger: (r: GrotRad) => string | null;
  onOppna: (r: GrotRad) => void; onPdf: () => void; onStang: () => void;
}) {
  const grupper = [
    { nyckel: 'markagaren', rubrik: 'Markägaren vill ha det bort', rader: lista.markagaren },
    { nyckel: 'passar', rubrik: 'När det passar · äldst först', rader: lista.passar },
  ].filter((g) => g.rader.length > 0);
  const sena = lista.alla.some(arForsenad);
  return (
    <div className="grotsida" role="dialog" aria-label="GROT kvar att skota">
      <style>{CSS}</style>
      <div style={{ maxWidth: KOLUMN.bred, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: AVSTAND.l, padding: `${AVSTAND.l}px ${AVSTAND.sidmarginal}px ${AVSTAND.xxl}px` }}>
        <button type="button" onClick={onStang} style={{ ...KNAPP.lank, alignSelf: 'flex-start', padding: 0 }}>‹ Kartan</button>
        <div data-gs-svar="" style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
          <div style={{ ...TYP.meta, color: FARG.text2 }}>GROT kvar att skota</div>
          <div style={{ ...TYP.rubrik, color: sena ? FARG.orange : FARG.text }}>{grotSvar(lista)}</div>
        </div>
        <div className="gs-rutnat">
          {grupper.map((g) => (
            <Sektion key={g.nyckel} rubrik={g.rubrik}>
              {g.rader.map((r, i) => <Rad key={r.id} r={r} idag={idag} hoger={hoger(r)} sista={i === g.rader.length - 1} onTryck={onOppna} />)}
            </Sektion>
          ))}
        </div>
        <div style={{ ...TYP.meta, color: FARG.text3 }}>Trakter där skördningen är klar och riset inte är hämtat. Volymen är skördat virke, inte ris.</div>
        {lista.alla.length > 0 && <button type="button" data-gs-pdf="" onClick={onPdf} style={{ ...KNAPP.sekundar }}>Dela som PDF</button>}
      </div>
    </div>
  );
}
