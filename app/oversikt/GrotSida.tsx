'use client';
// RIS KVAR ATT SKOTA som digitalt A4 (Martin 2026-12-06: "jag vill ha det på en digital A4 också samma som objekten", förenklad samma
// kväll: "så enkel att ett barn förstår direkt"). Helskärm under toppfältet (z 30), som Överblick och Lovat markägarna.
// Ett tal överst (riset, ca), två grupper, EN rad per trakt — samma rader som PDF:en (lib/grotvy/a4). Ett tryck öppnar trakten
// i GROT-arket; "Dela som PDF" ger papperet.

import React from 'react';
import { AVSTAND, FARG, KNAPP, KOLUMN, TRAFFYTA, TYP, underTopbar } from '@/lib/design/tokens';
import Sektion from '@/components/design/Sektion';
import { GRUPP_RUBRIK, RIS_TITEL, grotRadDelar, grotUnder, risM3, risSumma, risText } from '@/lib/grotvy/a4';
import type { GrotLista, GrotRad } from '@/lib/grotvy/lista';

const CSS = `
.grotsida { position: fixed; top: ${underTopbar()}; left: 0; right: 0; bottom: 0; z-index: 30; overflow-y: auto; background: ${FARG.bg}; color: ${FARG.text}; container-type: inline-size; }
.gs-rutnat { display: grid; grid-template-columns: 1fr; gap: ${AVSTAND.xl}px; align-items: start; }
@container (min-width: 760px) { .gs-rutnat { grid-template-columns: 1fr 1fr; } }
`;

function Rad({ r, idag, sista, onTryck }: { r: GrotRad; idag: string; sista: boolean; onTryck: (r: GrotRad) => void }) {
  const delar = grotRadDelar(r, idag);
  return (
    <button type="button" data-gs-rad={r.id} onClick={() => onTryck(r)}
      style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs, width: '100%', minHeight: TRAFFYTA.min, padding: `${AVSTAND.m}px 0`, border: 'none', borderBottom: sista ? 'none' : `1px solid ${FARG.linje}`, background: 'none', color: FARG.text, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
      <span style={{ display: 'flex', gap: AVSTAND.m, alignItems: 'baseline', width: '100%' }}>
        <span style={{ ...TYP.listtitel, flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{r.namn}</span>
        <span style={{ ...TYP.meta, color: FARG.text2, flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{risText(risM3(r))}</span>
      </span>
      <span data-gs-under="" style={{ ...TYP.meta, color: FARG.text2 }}>
        {delar.map((d, i) => (
          <React.Fragment key={i}>
            {i > 0 && ' · '}
            <span style={d.orange ? { color: FARG.orange } : undefined}>{d.text}</span>
          </React.Fragment>
        ))}
      </span>
    </button>
  );
}

export function GrotSida({ lista, idag, onOppna, onPdf, onStang }: {
  lista: GrotLista; idag: string; onOppna: (r: GrotRad) => void; onPdf: () => void; onStang: () => void;
}) {
  const grupper = [
    { nyckel: 'markagaren', rubrik: GRUPP_RUBRIK.markagaren, rader: lista.markagaren },
    { nyckel: 'passar', rubrik: GRUPP_RUBRIK.passar, rader: lista.passar },
  ].filter((g) => g.rader.length > 0);
  const tom = lista.alla.length === 0;
  const under = grotUnder(lista);
  return (
    <div className="grotsida" role="dialog" aria-label={RIS_TITEL}>
      <style>{CSS}</style>
      <div style={{ maxWidth: KOLUMN.bred, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: AVSTAND.l, padding: `${AVSTAND.l}px ${AVSTAND.sidmarginal}px ${AVSTAND.xxl}px` }}>
        <button type="button" onClick={onStang} style={{ ...KNAPP.lank, alignSelf: 'flex-start', padding: 0 }}>‹ Kartan</button>
        <div data-gs-svar="" style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
          <div style={{ ...TYP.meta, color: FARG.text2 }}>{RIS_TITEL}</div>
          {tom ? (
            <div style={{ ...TYP.rubrik }}>Inget ris ligger kvar</div>
          ) : (
            <>
              <div data-gs-tal="" style={{ ...TYP.tal }}>{risText(risSumma(lista))}</div>
              <div style={{ ...TYP.meta, color: FARG.text2 }}>
                {under.text}
                {under.forsenad && <> · <span style={{ color: FARG.orange }}>{under.forsenad}</span></>}
              </div>
            </>
          )}
        </div>
        <div className="gs-rutnat">
          {grupper.map((g) => (
            <Sektion key={g.nyckel} rubrik={g.rubrik}>
              {g.rader.map((r, i) => <Rad key={r.id} r={r} idag={idag} sista={i === g.rader.length - 1} onTryck={onOppna} />)}
            </Sektion>
          ))}
        </div>
        {!tom && <button type="button" data-gs-pdf="" onClick={onPdf} style={{ ...KNAPP.sekundar }}>Dela som PDF</button>}
      </div>
    </div>
  );
}
