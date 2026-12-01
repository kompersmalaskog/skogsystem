// Admin › Larm visade: vilka larmkort som visats i körvyn, per trakt och förare — med eller utan Sett. Bara admin (sidan och databasen).
// Allt är länkar (adressen bär trakt och förare), så sidan renderas på servern utan egen state. Ren presentation: all text kommer ur lib/larm/larmVisade.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AVSTAND, FARG, KOLUMN, TNUM, TYP, VY_ROT, FONT, TRAFFYTA } from '@/lib/design/tokens';
import Rad from '@/components/design/Rad';
import Sektion from '@/components/design/Sektion';
import Svarsrad from '@/components/design/Svarsrad';
import { byggLarmVisade, raderForForare, tidText, type LarmTrakt, type LarmVisadRad, type LarmVisadVy } from '@/lib/larm/larmVisade';

export const SIDA_MAX = 100;

export interface LarmVisadeIn {
  trakter: LarmTrakt[];
  /** Vald trakt (med sina rader) — utan: listan över trakter. */
  trakt?: { objekt_id: string; namn: string; rader: LarmVisadRad[]; personer: ReadonlyMap<string, string>; maskiner: Readonly<Record<string, string>> } | null;
  forare: string | null;
  alla: boolean;
  fel: string | null;
}

export const lankTill = (p: { objekt?: string | null; forare?: string | null; alla?: boolean }): string => {
  const q = new URLSearchParams();
  if (p.objekt) q.set('objekt', p.objekt);
  if (p.objekt && p.forare) q.set('forare', p.forare);
  if (p.objekt && p.alla) q.set('alla', '1');
  const s = q.toString();
  return `/admin/larm-visade${s ? `?${s}` : ''}`;
};

const Tillbaka = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} style={{ display: 'inline-flex', alignItems: 'center', minHeight: TRAFFYTA.min, color: FARG.bla, ...TYP.text, textDecoration: 'none' }}>{children}</Link>
);

function Rot({ children }: { children: ReactNode }) {
  return (
    <div style={{ ...VY_ROT, fontFamily: FONT }}>
      <div style={{ width: '100%', maxWidth: KOLUMN.smal, margin: '0 auto', boxSizing: 'border-box', paddingBottom: AVSTAND.xxl }}>{children}</div>
    </div>
  );
}

export default function LarmVisadeSida({ trakter, trakt, forare, alla, fel }: LarmVisadeIn) {
  if (fel) {
    return <Rot><Tillbaka href="/admin">‹ Admin</Tillbaka><Svarsrad rubrik="Larm visade" varning={`${fel}. Ladda om sidan för att försöka igen.`} /></Rot>;
  }
  if (!trakt) {
    return (
      <Rot>
        <Tillbaka href="/admin">‹ Admin</Tillbaka>
        <Svarsrad stor rubrik="Larm visade" rad={trakter.length ? `${trakter.length} ${trakter.length === 1 ? 'trakt' : 'trakter'} med larm i körvyn. Välj trakt.` : 'Inga larm har visats i körvyn än.'} />
        {trakter.length > 0 && (
          <Sektion rubrik="Trakter">
            {trakter.map((t, i) => (
              <Rad key={t.objekt_id} titel={t.namn} under={`Senast ${tidText(t.senast)}`} hoger={`visade ${t.visade}`} hogerUnder={`kvitterade ${t.kvitterade}`}
                href={lankTill({ objekt: t.objekt_id })} sista={i === trakter.length - 1} attr={{ 'data-trakt': t.objekt_id }} />
            ))}
          </Sektion>
        )}
      </Rot>
    );
  }
  const vyAlla: LarmVisadVy = byggLarmVisade(trakt.rader, trakt.personer, trakt.maskiner);
  const valdaRader = raderForForare(trakt.rader, forare);
  const vy: LarmVisadVy = forare ? byggLarmVisade(valdaRader, trakt.personer, trakt.maskiner) : vyAlla;
  const valdNamn = forare ? vyAlla.forare.find((f) => f.nyckel === forare)?.namn ?? 'Okänd förare' : null;
  // Listan över alla poster, nyast först, med förarens namn när flera förare ingår.
  const poster = vy.forare.flatMap((f) => f.poster.map((p) => ({ ...p, forare: f.namn, maskin: f.maskin, ts: valdaRader.find((r) => r.id === p.id)?.visad_at ?? '' })))
    .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));
  const visa = alla ? poster : poster.slice(0, SIDA_MAX);
  return (
    <Rot>
      <Tillbaka href={lankTill({})}>‹ Alla trakter</Tillbaka>
      <Svarsrad stor rubrik={trakt.namn} rad={valdNamn ? `${valdNamn}: ${vy.text}` : vy.text} />
      <Sektion rubrik="Förare">
        <Rad titel="Alla" under={!forare ? 'Vald' : undefined} hoger={`visade ${vyAlla.visade}`} hogerUnder={`kvitterade ${vyAlla.kvitterade}`}
          href={lankTill({ objekt: trakt.objekt_id })} sista={vyAlla.forare.length === 0} dampad={!!forare} attr={{ 'data-forare': 'alla' }} />
        {vyAlla.forare.map((f, i) => (
          <Rad key={f.nyckel} titel={f.namn} under={[f.maskin, forare === f.nyckel ? 'Vald' : null].filter(Boolean).join(' · ') || undefined}
            hoger={`visade ${f.visade}`} hogerUnder={`kvitterade ${f.kvitterade}`}
            href={lankTill({ objekt: trakt.objekt_id, forare: f.nyckel })} sista={i === vyAlla.forare.length - 1} dampad={!!forare && forare !== f.nyckel} attr={{ 'data-forare': f.nyckel }} />
        ))}
      </Sektion>
      {poster.length > 0 && (
        <Sektion rubrik="Larm">
          {visa.map((p, i) => (
            <Rad key={p.id} titel={`${p.vad}${p.avstand ? ` · ${p.avstand}` : ''}`}
              under={<span style={TNUM}>{p.tid}{!forare ? ` · ${p.forare}` : ''}{p.maskin ? ` · ${p.maskin}` : ''}</span>}
              hoger={p.sett} sista={i === visa.length - 1} attr={{ 'data-larm': p.id }} />
          ))}
        </Sektion>
      )}
      {!alla && poster.length > SIDA_MAX && (
        <Tillbaka href={lankTill({ objekt: trakt.objekt_id, forare, alla: true })}>Visa alla {poster.length}</Tillbaka>
      )}
      {poster.length === 0 && <p style={{ ...TYP.text, color: FARG.text2 }}>Inga larm för det här valet.</p>}
    </Rot>
  );
}
