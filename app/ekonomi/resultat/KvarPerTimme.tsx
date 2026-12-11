'use client';

// Kvar per körd timme — "var tjänar vi pengar?" i Resultat (Martin
// 2026-12-11). EN siffra per maskin: kronor kvar per G15-timme efter
// maskinens egna kostnader och värdeminskning. Bäst först. Ett tryck fäller
// upp en timme i maskinen, rad för rad, och skälet till att den ligger under
// typens bästa. All räkning i lib/ekonomi/kvarPerTimme.ts — vyn ritar bara.

import { useState } from 'react';
import { SektionsTitel, Lista, ListRad, EnhetsFot } from '../delade/mall';
import { byggKvarPerTimme, manadSpann, type KvarIn, type KvarRad, type Del } from '@/lib/ekonomi/kvarPerTimme';
import { FARG, TYP, TNUM, VIKT, AVSTAND } from '@/lib/design/tokens';

const kr = (n: number) => `${n < 0 ? '−' : ''}${Math.abs(Math.round(n)).toLocaleString('sv-SE')} kr`;
const tim = (h: number) => `${Math.round(h).toLocaleString('sv-SE')} h`;

const KOSTNADER: [Exclude<Del, 'intakt'>, string][] = [
  ['lon', 'Förarlön'],
  ['diesel', 'Diesel'],
  ['drift', 'Reparationer och service'],
  ['ovrigt', 'Övrigt'],
  ['vardeminskning', 'Värdeminskning'],
];

function Uppdelning({ r }: { r: KvarRad }) {
  const p = r.perTimme!;
  const rad = (namn: React.ReactNode, varde: string, fet = false) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: AVSTAND.m, ...TYP.text, color: FARG.text }}>
      <span style={{ fontWeight: fet ? VIKT.halvfet : undefined }}>{namn}</span>
      <span style={{ ...TNUM, fontWeight: fet ? VIKT.fet : undefined }}>{varde}</span>
    </div>
  );
  return (
    <>
      {rad('Intäkt', kr(p.intakt))}
      {KOSTNADER.filter(([k]) => p[k] !== 0 || k === 'vardeminskning').map(([k, namn]) => (
        <div key={k}>
          {rad(
            <>
              {namn}
              {k === 'vardeminskning' && (
                <span style={{ ...TYP.meta, color: FARG.orange }}>
                  {r.utanVardeminskning === 'sald' ? ' · såld, räknas inte' : r.utanVardeminskning === 'saknas' ? ' · saknar kr/tim' : ' · kalkyl'}
                </span>
              )}
            </>,
            kr(-p[k]),
          )}
        </div>
      ))}
      {rad('Kvar', kr(r.kvar!), true)}
      {r.skal && <div style={{ ...TYP.meta, color: FARG.text2, marginTop: AVSTAND.xs }}>{r.skal}</div>}
    </>
  );
}

export default function KvarPerTimme({ maskiner, ar }: { maskiner: KvarIn[]; ar: number }) {
  const [oppen, setOppen] = useState<string | null>(null);
  const { rader, snitt } = byggKvarPerTimme(maskiner, ar);
  if (rader.length === 0) return null;

  return (
    <section aria-label="Kvar per körd timme">
      <SektionsTitel>Kvar per körd timme</SektionsTitel>
      <Lista>
        {snitt && (
          <ListRad
            rubrik="Alla maskiner"
            detalj={`${tim(snitt.timmar)} · före gemensamma kostnader`}
            tal={kr(snitt.kvar)}
            enhet="/h"
            talFarg={snitt.kvar < 0 ? FARG.rod : FARG.text}
          />
        )}
        {rader.map((r, i) => {
          const sista = i === rader.length - 1;
          if (r.status !== 'ok') {
            return (
              <ListRad
                key={r.maskin_id}
                rubrik={r.namn}
                detalj={r.status === 'inga_timmar'
                  ? 'Inga körda timmar i appen — kan inte räknas'
                  : 'Ingen månad med både faktura och lön bokförd än'}
                tal="–"
                talFarg={FARG.text3}
                sista={sista}
              />
            );
          }
          return (
            <ListRad
              key={r.maskin_id}
              rubrik={r.namn}
              detalj={`${manadSpann(r.manader)} · ${tim(r.timmar)}`}
              tal={kr(r.kvar!)}
              enhet="/h"
              talFarg={r.kvar! < 0 ? FARG.rod : FARG.text}
              chevron
              oppen={oppen === r.maskin_id}
              onClick={() => setOppen(oppen === r.maskin_id ? null : r.maskin_id)}
              sista={sista}
            >
              <Uppdelning r={r} />
            </ListRad>
          );
        })}
      </Lista>
      <EnhetsFot>
        Räknat bara på månader där både fakturor och lön är bokförda. Gemensamma kostnader (ledning, kontor, försäkring) ingår inte.
      </EnhetsFot>
    </section>
  );
}
