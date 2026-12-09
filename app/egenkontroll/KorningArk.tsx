'use client';

// "Så kördes trakten" (skiss tavla 4). Ett ark som bara läses: två rutor
// (skördaren, skotaren) och en rad per dag med körningen som staplar och
// vädret till höger. Inga slutsatser - se lib/egenkontrollKorning.ts.

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Ark from '@/components/design/Ark';
import { AVSTAND, FARG, KNAPP, KORT, RADIE, TNUM, TYP } from '@/lib/design/tokens';
import { ROLLFARG_SKORDARE, ROLLFARG_SKOTARE } from '@/lib/sparStil';
import { supabase } from '@/lib/supabase';
import { period } from '@/lib/egenkontrollForutsattningar';
import type { VaderSnapshot } from '@/lib/egenkontrollvader';
import { byggKorning, dagarText, dagEtikett, tempText, vaderText, type Korning } from '@/lib/egenkontrollKorning';
import { lasKorning } from '@/lib/egenkontrollKorningLas';

const STAPEL_BREDD = 120;
const STAPEL_HOJD = 8;

type Lage = { status: 'laser' } | { status: 'fel'; text: string } | { status: 'klar'; korning: Korning | null };

function Prick({ farg }: { farg: string }) {
  return <span aria-hidden="true" style={{ width: AVSTAND.s, height: AVSTAND.s, borderRadius: RADIE.cirkel, background: farg, flexShrink: 0 }} />;
}

export function KorningInnehall({ korning }: { korning: Korning | null }) {
  if (!korning) {
    return (
      <p style={{ margin: 0, ...TYP.text, color: FARG.text2 }}>
        Ingen maskin har skickat produktion eller lass från trakten än.
      </p>
    );
  }
  const stapel = (m3: number, farg: string, roll: string) =>
    m3 > 0 ? (
      <div
        data-testid={`korning-stapel-${roll}`}
        style={{ height: STAPEL_HOJD, width: Math.max(4, Math.round((m3 / korning.maxDag) * STAPEL_BREDD)), borderRadius: RADIE.stapel, background: farg }}
      />
    ) : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.l }}>
      <p style={{ margin: 0, ...TYP.meta, color: FARG.text2 }}>
        {period(korning.fran, korning.till)}
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: AVSTAND.s }}>
        {(['skordare', 'skotare'] as const).map((r) => {
          const roll = korning.roller.find((x) => x.roll === r);
          const farg = r === 'skordare' ? ROLLFARG_SKORDARE : ROLLFARG_SKOTARE;
          return (
            <div key={r} data-testid={`korning-ruta-${r}`} style={{ ...KORT, padding: `${AVSTAND.m}px ${AVSTAND.m}px`, display: 'flex', flexDirection: 'column', gap: AVSTAND.xs, background: FARG.upphojt }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.xs, ...TYP.meta, color: FARG.text2, minWidth: 0 }}>
                <Prick farg={farg} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {r === 'skordare' ? 'Skördaren' : 'Skotaren'}{roll?.maskiner.length ? ` · ${roll.maskiner.join(', ')}` : ''}
                </span>
              </span>
              {roll ? (
                <>
                  <span style={{ ...TYP.rubrik, ...TNUM }}>{roll.m3.toLocaleString('sv-SE')} m³</span>
                  <span style={{ ...TYP.meta, color: FARG.text2 }}>{dagarText(roll.dagar)}</span>
                </>
              ) : (
                <span style={{ ...TYP.text, color: FARG.text2 }}>Har inte kört här</span>
              )}
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
        <span style={{ ...TYP.micro, color: FARG.text2, paddingLeft: AVSTAND.m }}>
          {korning.baraKordaDagar ? 'Dagarna maskinerna körde' : 'Dag för dag'}
        </span>
        <div style={{ ...KORT, padding: 0, background: FARG.upphojt, overflow: 'hidden' }}>
          {korning.dagar.map((d, i) => {
            const kord = d.skord > 0 || d.skot > 0;
            const temp = tempText(d);
            return (
              <div
                key={d.datum}
                data-testid="korning-dag"
                style={{
                  display: 'flex', alignItems: 'center', gap: AVSTAND.s, minHeight: 52,
                  padding: `${AVSTAND.xs}px ${AVSTAND.m}px`,
                  borderTop: i === 0 ? 'none' : `0.5px solid ${FARG.linje}`,
                }}
              >
                <span style={{ width: 48, flexShrink: 0, ...TYP.meta, color: kord ? FARG.text : FARG.text3 }}>{dagEtikett(d.datum)}</span>
                <div style={{ width: STAPEL_BREDD, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
                  {stapel(d.skord, ROLLFARG_SKORDARE, 'skordare')}
                  {stapel(d.skot, ROLLFARG_SKOTARE, 'skotare')}
                </div>
                <div style={{ flex: 1, minWidth: 0, textAlign: 'right' }}>
                  <div style={{ ...TYP.meta, color: FARG.text }}>{vaderText(d)}</div>
                  {temp && <div style={{ ...TYP.meta, color: FARG.text2 }}>lägst {temp}</div>}
                </div>
              </div>
            );
          })}
        </div>
        <span style={{ ...TYP.meta, color: FARG.text3, paddingLeft: AVSTAND.m }}>
          Staplarna är m³ per dag. Vädret är regn per dygn och dygnets lägsta temperatur
          {korning.dagar.some((d) => !d.harVader) ? ' – "–" där vädret inte sparades.' : '.'}
        </span>
      </div>
    </div>
  );
}

export default function KorningArk({ objektId, vader, onStang }: { objektId: string; vader: VaderSnapshot | null; onStang: () => void }) {
  const [lage, setLage] = useState<Lage>({ status: 'laser' });
  const [forsok, setForsok] = useState(0);

  useEffect(() => {
    let aktiv = true;
    setLage({ status: 'laser' });
    lasKorning(supabase, objektId)
      .then((u) => { if (aktiv) setLage({ status: 'klar', korning: byggKorning(u.skordat, u.skotat, u.namn, vader) }); })
      .catch((e: unknown) => { if (aktiv) setLage({ status: 'fel', text: e instanceof Error ? e.message : String(e) }); });
    return () => { aktiv = false; };
  }, [objektId, vader, forsok]);

  // Portal till body: rundarket flyttas med transform, och då räknas ett
  // position:fixed inuti från arket i stället för från skärmen.
  const ark = (
    <Ark rubrik="Så kördes trakten" onStang={onStang} stang="Klar">
      {lage.status === 'laser' && <p style={{ margin: 0, ...TYP.text, color: FARG.text2 }}>Läser maskinernas dagar …</p>}
      {lage.status === 'fel' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s, alignItems: 'flex-start' }}>
          <p style={{ margin: 0, ...TYP.text, color: FARG.orange }}>Kunde inte läsa maskinernas dagar.</p>
          <button onClick={() => setForsok((f) => f + 1)} style={KNAPP.sekundar}>Försök igen</button>
        </div>
      )}
      {lage.status === 'klar' && <KorningInnehall korning={lage.korning} />}
    </Ark>
  );
  return typeof document === 'undefined' ? ark : createPortal(ark, document.body);
}
