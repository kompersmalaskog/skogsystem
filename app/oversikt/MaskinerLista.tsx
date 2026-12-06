'use client';
// Översiktskartan, enklare (Martin 2026-12-06). Två delar, texten ur maskinLage.ts:
//  • MaskinerRad — EN hopfälld rad längst ner: "Maskiner · 2 kör nu · 1 har inte hörts av". Tryck eller dra upp → listan;
//    dra ned eller tryck på kartan → hopfälld igen. Startar hopfälld.
//  • MaskinKort — ETT kort för trakten maskinen står på, med maskinen överst. Ett tryck på en maskin (raden eller skylten).

import React, { useRef } from 'react';
import { FARG, TYP, AVSTAND, RADIE } from '@/lib/design/tokens';
import { KNAPP, SheetBas, Grabber, VarningLista, SvgRing } from './ark-delar';
import type { MaskinRad as Rad, MaskinKortVy } from './maskinLage';
import type { VarningsSvar } from './markeringar-las';

const DRAG_PX = 24;
/** Menyknappen nere till höger är 52 px; raden slutar före den. */
export const MENYKNAPP_PLATS = 52 + AVSTAND.l + AVSTAND.s;

export function MaskinerRad({ rader, text, orange, oppen, onOppna, onStang, onValj, trakter, utanPlats }: {
  rader: Rad[]; text: string; orange: string | null; oppen: boolean;
  onOppna: () => void; onStang: () => void; onValj: (id: string) => void;
  trakter: { antal: number; onOppna: () => void } | null; utanPlats: number;
}) {
  const start = useRef<number | null>(null);
  const ned = (e: React.PointerEvent) => { start.current = e.clientY; };
  const upp = (e: React.PointerEvent) => {
    const s = start.current; start.current = null; if (s == null) return;
    const dy = e.clientY - s;
    if (dy < -DRAG_PX) onOppna();
    else if (dy > DRAG_PX) onStang();
    else if (oppen) onStang(); else onOppna();
  };
  const greppProps = { onPointerDown: ned, onPointerUp: upp, onPointerCancel: () => { start.current = null; }, style: { touchAction: 'none' as const } };

  if (!oppen) {
    return (
      <button type="button" data-testid="maskiner-rad" aria-expanded={false} aria-label={`${text}${orange ? ` · ${orange}` : ''}. Visa maskinerna`}
        {...greppProps}
        style={{ ...greppProps.style, position: 'absolute', left: AVSTAND.l, right: MENYKNAPP_PLATS, bottom: `calc(${AVSTAND.l}px + env(safe-area-inset-bottom))`, zIndex: 6,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: AVSTAND.s, minHeight: 52, padding: `0 ${AVSTAND.l}px`,
          border: 'none', borderRadius: RADIE.kort, background: FARG.kort, color: FARG.text, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer', boxShadow: '0 4px 16px rgba(0,0,0,0.35)', userSelect: 'none' }}>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, padding: `${AVSTAND.s}px 0` }}>
          <span style={{ ...TYP.listtitel }}>{text}</span>
          {orange && <span style={{ ...TYP.meta, color: FARG.orange }}>{orange}</span>}
        </span>
        <span aria-hidden="true" style={{ color: FARG.text2 }}>⌃</span>
      </button>
    );
  }
  return (
    <div role="dialog" aria-label="Maskiner" data-testid="maskiner-lista" className="sheet-upp" style={{ ...SheetBas, gap: AVSTAND.s, maxHeight: '70%' }}>
      <div {...greppProps} style={{ ...greppProps.style, display: 'flex', justifyContent: 'center' }}><Grabber onClose={() => {}} /></div>
      <div {...greppProps} style={{ ...greppProps.style, ...TYP.listtitel, padding: `0 0 ${AVSTAND.xs}px` }}>
        {text}{orange && <span style={{ color: FARG.orange }}> · {orange}</span>}
      </div>
      <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
        {rader.map((r, i) => (
          <button key={r.id} type="button" data-testid="maskiner-lista-rad" onClick={() => onValj(r.id)}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: AVSTAND.s, minHeight: 56, padding: `${AVSTAND.s}px 0`, border: 'none', borderTop: i === 0 ? 'none' : `1px solid ${FARG.linje}`, background: 'none', color: FARG.text, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
              <span style={{ ...TYP.listtitel }}>{r.namn}</span>
              <span style={{ ...TYP.meta, color: r.orange ? FARG.orange : FARG.text2 }}>{r.under}</span>
            </span>
            <span aria-hidden="true" style={{ color: FARG.text2 }}>›</span>
          </button>
        ))}
        {trakter && (
          <button type="button" data-testid="maskiner-lista-trakter" onClick={trakter.onOppna}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 52, padding: `${AVSTAND.s}px 0`, border: 'none', borderTop: `1px solid ${FARG.linje}`, background: 'none', color: FARG.text, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer', ...TYP.listtitel }}>
            <span>Trakter · {trakter.antal}</span><span aria-hidden="true" style={{ color: FARG.text2 }}>›</span>
          </button>
        )}
        {utanPlats > 0 && <div style={{ ...TYP.meta, color: FARG.text2, paddingTop: AVSTAND.s }}>{utanPlats} trakter utan plats syns inte på kartan</div>}
      </div>
    </div>
  );
}

export function MaskinKort({ vy, faror, telefon, forarNamn, korDit, onPlanering, onKo, onStang }: {
  vy: MaskinKortVy; faror: VarningsSvar | null; telefon: string | null; forarNamn: string | null;
  korDit: React.ReactNode; onPlanering: (() => void) | null; onKo: (() => void) | null; onStang: () => void;
}) {
  const farLista = faror && faror !== 'laddar' && faror !== 'fel' ? faror.faror : [];
  return (
    <div role="dialog" aria-label={vy.titel} data-testid="maskin-kort" className="sheet-upp" style={{ ...SheetBas }}>
      <Grabber onClose={onStang} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
        <div style={{ ...TYP.rubrik }}>{vy.titel}</div>
        <div data-testid="maskin-kort-maskin" style={{ ...TYP.listtitel, color: vy.maskinOrange ? FARG.orange : FARG.text }}>{vy.maskinRad}</div>
        {vy.framsteg && <div style={{ ...TYP.meta, color: FARG.text2 }}>{vy.framsteg}</div>}
        {vy.nasta && <div style={{ ...TYP.meta, color: FARG.text2 }}>{vy.nasta}</div>}
      </div>
      <div style={{ display: 'flex', gap: AVSTAND.s }}>
        {telefon && <a href={`tel:${telefon.replace(/\s/g, '')}`} style={{ ...KNAPP }}><SvgRing />{forarNamn ? `Ring ${forarNamn}` : 'Ring'}</a>}
        {korDit}
      </div>
      {faror === 'fel' && <div role="alert" style={{ ...TYP.meta, color: FARG.orange }}>Faror kunde inte läsas – kolla Planering</div>}
      {farLista.length > 0 && (
        <div data-testid="maskin-kort-faror"><div style={{ ...TYP.meta, color: FARG.text2, marginBottom: AVSTAND.xs }}>Faror</div><VarningLista items={farLista} farg={FARG.rod} /></div>
      )}
      {(onPlanering || onKo) && (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {onPlanering && <RadLank text="Öppna i Planering" onClick={onPlanering} />}
          {onKo && <RadLank text="Kön och planen" onClick={onKo} />}
        </div>
      )}
    </div>
  );
}

function RadLank({ text, onClick }: { text: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, padding: 0, border: 'none', borderTop: `1px solid ${FARG.linje}`, background: 'none', color: FARG.text, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer', ...TYP.listtitel }}>
      <span>{text}</span><span aria-hidden="true" style={{ color: FARG.text2 }}>›</span>
    </button>
  );
}
