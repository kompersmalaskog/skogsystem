'use client';
// ÖVERBLICK — vad som är inlagt, vad vi kör på och hur långt vi kommit, utan karta (Martin 2026-12-05). Helskärm under toppfältet
// (z 30), som Lovat markägarna. All text och alla tal kommer ur lib/overblick/vy (ren); här ritas bara. Ett tryck på en trakt öppnar
// den på kartan. Två vinklar av samma trakter: Per månad (kategori → Pågår nu, månaderna, Ingen månad) och Per maskin (kön i ordning).
// Container query: korten står i två kolumner från 760 px av sidans bredd. Selektorer utan citattecken (React escapar dem i <style>).

import React, { useState } from 'react';
import { AVSTAND, FARG, KNAPP, KOLUMN, RADIE, TRAFFYTA, TYP, underTopbar } from '@/lib/design/tokens';
import Sektion from '@/components/design/Sektion';
import Flikkontroll from '@/components/design/Flikkontroll';
import type { Overblick, Rad } from '@/lib/overblick/vy';

const CSS = `
.overblick { position: fixed; top: ${underTopbar()}; left: 0; right: 0; bottom: 0; z-index: 30; overflow-y: auto; background: ${FARG.bg}; color: ${FARG.text}; container-type: inline-size; }
.ob-rutnat { display: grid; grid-template-columns: 1fr; gap: ${AVSTAND.l}px; align-items: start; }
@container (min-width: 760px) { .ob-rutnat { grid-template-columns: 1fr 1fr; } }
`;

type Vinkel = 'manad' | 'maskin';

function TraktRad({ r, nr, nu, sista, onTryck }: { r: Rad; nr?: number; nu?: boolean; sista: boolean; onTryck: (id: string) => void }) {
  return (
    <button type="button" data-ob-rad={r.id} onClick={() => onTryck(r.id)}
      style={{ display: 'flex', width: '100%', gap: AVSTAND.m, alignItems: 'flex-start', minHeight: TRAFFYTA.min, padding: `${AVSTAND.m}px 0`, border: 'none', borderBottom: sista ? 'none' : `1px solid ${FARG.linje}`, background: 'none', color: FARG.text, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
      {nr != null && <span style={{ ...TYP.meta, color: FARG.text2, width: AVSTAND.l, flexShrink: 0, paddingTop: 2 }}>{nr}</span>}
      <span style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs, minWidth: 0, flex: 1 }}>
        <span style={{ ...TYP.listtitel, overflowWrap: 'anywhere' }}>{r.namn}</span>
        <span style={{ ...TYP.meta, color: r.lageOrange ? FARG.orange : FARG.text2 }}>
          {nu ? 'Står här nu · ' : ''}{r.lage}{nr != null ? ` · ${r.kategoriText}` : ''}
        </span>
        {r.andel != null && (
          <span aria-hidden="true" style={{ display: 'block', height: AVSTAND.xs, borderRadius: RADIE.cirkel, background: FARG.linje, overflow: 'hidden' }}>
            <span style={{ display: 'block', height: '100%', width: `${Math.round(r.andel * 100)}%`, background: FARG.text2 }} />
          </span>
        )}
        {r.extra && <span style={{ ...TYP.meta, color: FARG.text2 }}>{r.extra}</span>}
        {nr == null && <span style={{ ...TYP.meta, color: r.ingenMaskin ? FARG.orange : FARG.text2 }}>{r.maskiner}</span>}
        {r.lofte && <span style={{ ...TYP.meta, color: r.lofteOrange ? FARG.orange : FARG.text2 }}>{r.lofte}</span>}
      </span>
      <span style={{ ...TYP.meta, color: r.volymText === 'volym saknas' ? FARG.text3 : FARG.text, flexShrink: 0, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.volymText}</span>
    </button>
  );
}

export function OverblickSida({ vy, onOppnaTrakt, onStang }: { vy: Overblick | null; onOppnaTrakt: (id: string) => void; onStang: () => void }) {
  const [vinkel, setVinkel] = useState<Vinkel>('manad');
  return (
    <div className="overblick" role="dialog" aria-label="Överblick">
      <style>{CSS}</style>
      <div style={{ maxWidth: KOLUMN.bred, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: AVSTAND.l, padding: `${AVSTAND.l}px ${AVSTAND.sidmarginal}px ${AVSTAND.xxl}px` }}>
        <button type="button" onClick={onStang} style={{ ...KNAPP.lank, alignSelf: 'flex-start', padding: 0 }}>‹ Kartan</button>
        <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
          <h1 style={{ margin: 0, ...TYP.titel }}>Överblick</h1>
          {vy ? (
            <>
              <div data-ob-svar="" style={{ ...TYP.text }}>{vy.svar}</div>
              {vy.summa && <div style={{ ...TYP.meta, color: FARG.text2 }}>{vy.summa}</div>}
              {vy.framstegFel && <div role="alert" style={{ ...TYP.meta, color: FARG.orange }}>Skördat och skotat kunde inte läsas – hur långt trakterna kommit visas inte.</div>}
            </>
          ) : <div style={{ ...TYP.text, color: FARG.text2 }}>Läser trakterna …</div>}
        </div>
        {vy && (
          <>
            <Flikkontroll flikar={[['manad', 'Per månad'], ['maskin', 'Per maskin']] as const} aktiv={vinkel} onVal={setVinkel} />
            {vinkel === 'manad' ? (
              <div className="ob-rutnat">
                {vy.perManad.map((k) => (
                  <div key={k.kategori} data-ob-kategori={k.kategori} style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s }}>
                    <div>
                      <h2 style={{ margin: 0, ...TYP.rubrik }}>{k.rubrik}</h2>
                      {k.summa && <div style={{ ...TYP.meta, color: FARG.text2 }}>{k.summa}</div>}
                    </div>
                    {k.grupper.map((g) => (
                      <Sektion key={g.nyckel} rubrik={g.rubrik} not={g.summa || undefined}>
                        {g.rader.map((r, i) => <TraktRad key={r.id} r={r} sista={i === g.rader.length - 1} onTryck={onOppnaTrakt} />)}
                      </Sektion>
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <div className="ob-rutnat">
                {vy.perMaskin.flatMap((s) => s.maskiner.map((m) => (
                  <Sektion key={m.id} rubrik={`${s.rubrik} · ${m.namn}`} not={m.under}>
                    {m.rader.map((r, i) => <TraktRad key={r.id} r={r} nr={r.nr} nu={r.nu} sista={i === m.rader.length - 1} onTryck={onOppnaTrakt} />)}
                  </Sektion>
                )))}
                {vy.perMaskin.length === 0 && <div style={{ ...TYP.text, color: FARG.text2 }}>Ingen maskin har något i kön.</div>}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
