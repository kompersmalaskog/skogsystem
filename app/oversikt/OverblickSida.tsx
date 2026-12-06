'use client';
// ÖVERBLICK — vad som är inlagt, vad vi kör på och hur långt vi kommit, utan karta (Martin 2026-12-05). Helskärm under toppfältet
// (z 30), som Lovat markägarna. All text och alla tal kommer ur lib/overblick/vy (ren); här ritas bara. Ett tryck på en trakt öppnar
// den på kartan. Två vinklar av samma trakter: Per månad (kategori → Pågår nu, månaderna, Ingen månad) och Per maskin (kön i ordning).
// Container query: korten står i två kolumner från 760 px av sidans bredd. Selektorer utan citattecken (React escapar dem i <style>).

import React, { useState } from 'react';
import { AVSTAND, FARG, KNAPP, KOLUMN, RADIE, TRAFFYTA, TYP, underTopbar } from '@/lib/design/tokens';
import Sektion from '@/components/design/Sektion';
import Flikkontroll from '@/components/design/Flikkontroll';
import type { Del, Overblick, Rad } from '@/lib/overblick/vy';

const CSS = `
.overblick { position: fixed; top: ${underTopbar()}; left: 0; right: 0; bottom: 0; z-index: 30; overflow-y: auto; background: ${FARG.bg}; color: ${FARG.text}; container-type: inline-size; }
.ob-rutnat { display: grid; grid-template-columns: 1fr; gap: ${AVSTAND.xl}px; align-items: start; }
@container (min-width: 760px) { .ob-rutnat { grid-template-columns: 1fr 1fr; } }
`;

type Vinkel = 'manad' | 'maskin';

/** En rad text: delarna med " · " emellan, orange bara på det som kräver något. */
function Delar({ delar }: { delar: Del[] }) {
  if (!delar.length) return null;
  return (
    <span style={{ ...TYP.meta, color: FARG.text2 }}>
      {delar.map((d, i) => (
        <React.Fragment key={i}>{i > 0 && ' · '}<span style={d.orange ? { color: FARG.orange } : undefined}>{d.text}</span></React.Fragment>
      ))}
    </span>
  );
}

function TraktRad({ r, under, nr, sista, onTryck }: { r: Rad; under: Del[]; nr?: number; sista: boolean; onTryck: (id: string) => void }) {
  return (
    <button type="button" data-ob-rad={r.id} onClick={() => onTryck(r.id)}
      style={{ display: 'flex', width: '100%', gap: AVSTAND.m, alignItems: 'flex-start', minHeight: TRAFFYTA.min, padding: `${AVSTAND.m}px 0`, border: 'none', borderBottom: sista ? 'none' : `1px solid ${FARG.linje}`, background: 'none', color: FARG.text, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
      {nr != null && <span style={{ ...TYP.listtitel, color: FARG.text2, width: AVSTAND.l, flexShrink: 0 }}>{nr}</span>}
      <span style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs, minWidth: 0, flex: 1 }}>
        <span style={{ display: 'flex', gap: AVSTAND.m, alignItems: 'baseline' }}>
          <span style={{ ...TYP.listtitel, flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{r.namn}</span>
          <span style={{ ...TYP.meta, color: r.volymSaknas ? FARG.text3 : FARG.text, flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{r.volymText}</span>
        </span>
        {r.andel != null && (
          <span aria-hidden="true" style={{ display: 'block', height: AVSTAND.xs, borderRadius: RADIE.cirkel, background: FARG.linje, overflow: 'hidden' }}>
            <span style={{ display: 'block', height: '100%', width: `${Math.round(r.andel * 100)}%`, background: FARG.text2 }} />
          </span>
        )}
        <Delar delar={under} />
      </span>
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
        <div data-ob-svar="" style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
          <div style={{ ...TYP.meta, color: FARG.text2 }}>Kvar att köra</div>
          {vy ? (
            <>
              <div style={{ ...TYP.tal }}>{vy.tal ?? 'Inga trakter'}</div>
              <Delar delar={vy.under} />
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
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: AVSTAND.m }}>
                        <h2 style={{ margin: 0, ...TYP.rubrik, flex: 1 }}>{k.rubrik}</h2>
                        <span style={{ ...TYP.rubrik, fontVariantNumeric: 'tabular-nums' }}>{k.tal}</span>
                      </div>
                      <Delar delar={k.under} />
                    </div>
                    {k.grupper.map((g) => (
                      <Sektion key={g.nyckel} rubrik={g.rubrik}>
                        {g.rader.map((r, i) => <TraktRad key={r.id} r={r} under={r.underManad} sista={i === g.rader.length - 1} onTryck={onOppnaTrakt} />)}
                      </Sektion>
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <div className="ob-rutnat">
                {vy.perMaskin.map((m) => (
                  <Sektion key={m.id} rubrik={m.namn} not={m.under}>
                    {m.rader.map((r, i) => <TraktRad key={r.id} r={r} under={r.underMaskin} nr={r.nr} sista={i === m.rader.length - 1} onTryck={onOppnaTrakt} />)}
                    {m.tomKo && <div data-ob-tom-ko="" style={{ padding: `${AVSTAND.m}px ${AVSTAND.l}px`, ...TYP.text, color: FARG.orange }}>Inget i kön</div>}
                  </Sektion>
                ))}
                {vy.perMaskin.length === 0 && <div style={{ ...TYP.text, color: FARG.text2 }}>Ingen maskin har något i kön.</div>}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
