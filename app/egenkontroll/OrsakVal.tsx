'use client';

// VAR UPPSTOD DET? — valen på ett Dåligt foto (skiss tavla 11). Fem rader, flera går, appens förslag är förvalda och märkta "föreslaget".
// Under: "Vad ändrar vi så det inte händer igen?", valfritt. Reglerna: lib/egenkontrollOrsak.ts.

import Ikon from '@/components/design/Ikon';
import { AVSTAND, FARG, IKON, RADIE, TRAFFYTA, TYP } from '@/lib/design/tokens';
import { ATGARD_MAX, ORSAKER, ORSAK_ETIKETT, ORSAK_UNDER, rensaAtgard, vaxlaOrsak, type Orsak } from '@/lib/egenkontrollOrsak';

export default function OrsakVal({ valda, foreslaget, atgard, onValda, onAtgard, last = false }: {
  valda: readonly Orsak[];
  foreslaget: readonly Orsak[];
  atgard: string;
  onValda: (v: Orsak[]) => void;
  onAtgard: (t: string) => void;
  last?: boolean;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.l }}>
      <div>
        <div style={{ ...TYP.micro, color: FARG.text2, marginBottom: AVSTAND.s }}>Var uppstod det? (valfritt)</div>
        <div role="group" aria-label="Var uppstod det" style={{ background: FARG.upphojt, borderRadius: RADIE.knapp, overflow: 'hidden' }}>
          {ORSAKER.map((o, i) => {
            const vald = valda.includes(o);
            return (
              <button
                key={o}
                type="button"
                aria-pressed={vald}
                data-orsak={o}
                disabled={last}
                onClick={() => onValda(vaxlaOrsak(valda, o))}
                style={{
                  display: 'flex', alignItems: 'center', gap: AVSTAND.m, width: '100%', minHeight: TRAFFYTA.primar,
                  padding: `${AVSTAND.s}px ${AVSTAND.m}px`, background: 'none', border: 'none', color: FARG.text, textAlign: 'left',
                  borderTop: i === 0 ? 'none' : `0.5px solid ${FARG.linje}`, fontFamily: 'inherit', cursor: last ? 'default' : 'pointer',
                }}
              >
                <span aria-hidden style={{
                  width: IKON.rad, height: IKON.rad, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: vald ? FARG.text : 'transparent', border: vald ? 'none' : `1.5px solid ${FARG.text3}`,
                }}>
                  {vald && <Ikon namn="check" storlek={IKON.text} farg={FARG.bg} />}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ ...TYP.listtitel, display: 'block' }}>{ORSAK_ETIKETT[o]}</span>
                  <span style={{ ...TYP.meta, color: FARG.text2, display: 'block' }}>{ORSAK_UNDER[o]}</span>
                </span>
                {foreslaget.includes(o) && <span style={{ ...TYP.meta, color: FARG.text2 }} data-foreslaget>föreslaget</span>}
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <div style={{ ...TYP.micro, color: FARG.text2, marginBottom: AVSTAND.s }}>Vad ändrar vi så det inte händer igen?</div>
        <textarea
          value={atgard}
          onChange={(e) => onAtgard(rensaAtgard(e.target.value))}
          maxLength={ATGARD_MAX}
          rows={2}
          disabled={last}
          placeholder="Valfritt"
          aria-label="Vad ändrar vi så det inte händer igen"
          style={{
            ...TYP.text, width: '100%', boxSizing: 'border-box', padding: AVSTAND.m, minHeight: TRAFFYTA.min * 2, resize: 'none',
            background: FARG.upphojt, color: FARG.text, border: 'none', borderRadius: RADIE.rad, fontFamily: 'inherit',
          }}
        />
      </div>
    </div>
  );
}
