'use client';

// /notiser — det man själv fått de senaste 30 dagarna. EN fråga: "Vad har jag fått?"
// Ett tryck: till rätt ställe i appen, eller (ett besked) hela texten i ett ark. Att trycka = läst.
// Ett besked till förarna är oläst tills man tryckt Uppfattat — samma som kortet på startsidan.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Ark from '@/components/design/Ark';
import Ikon from '@/components/design/Ikon';
import Sektion from '@/components/design/Sektion';
import { AVSTAND, FARG, FONT, IKON, KNAPP, KOLUMN_CSS, RAD, RADIE, ROT_MIN_HOJD, TRAFFYTA, TYP, VIKT, designCss, kolumnRot } from '@/lib/design/tokens';
import { byggNotisVy, leder, olastaText, type Notis, type NotisRad } from '@/lib/notiser/vy';

type State = { lage: 'laddar' } | { lage: 'fel' } | { lage: 'klar'; notiser: Notis[] };

function NotisRadKomp({ r, sista, onTryck }: { r: NotisRad; sista: boolean; onTryck: () => void }) {
  return (
    <button type="button" onClick={onTryck} data-notis={r.id} data-olast={r.olast ? '1' : '0'}
      style={{ ...RAD, border: 'none', borderBottom: sista ? 'none' : RAD.borderBottom, width: '100%', boxSizing: 'border-box', alignItems: 'flex-start', gap: AVSTAND.s, minHeight: TRAFFYTA.min, padding: `${AVSTAND.m}px 0`, background: 'none', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', color: FARG.text }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', ...TYP.listtitel, color: r.olast ? FARG.text : FARG.text2, fontWeight: r.olast ? VIKT.halvfet : VIKT.normal, overflowWrap: 'anywhere' }}>{r.titel}</span>
        {r.text && (
          <span style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', ...TYP.meta, color: FARG.text2, marginTop: AVSTAND.xs, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{r.text}</span>
        )}
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: AVSTAND.xs, flexShrink: 0 }}>
        <span style={{ ...TYP.meta, color: FARG.text2, fontVariantNumeric: 'tabular-nums' }}>{r.tid}</span>
        {r.olast && (
          <span data-testid="notis-ny" style={{ ...TYP.meta, fontWeight: VIKT.halvfet, background: FARG.text, color: FARG.bg, borderRadius: RADIE.rad, padding: `0 ${AVSTAND.s}px` }}>Ny</span>
        )}
      </span>
    </button>
  );
}

export default function Notiser({ arAdmin }: { arAdmin: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<State>({ lage: 'laddar' });
  const [oppen, setOppen] = useState<NotisRad | null>(null);
  const [sparar, setSparar] = useState(false);

  const hamta = useCallback(async () => {
    try {
      const r = await fetch('/api/notiser', { cache: 'no-store' });
      const b = await r.json();
      if (r.ok && b.ok && Array.isArray(b.notiser)) setState({ lage: 'klar', notiser: b.notiser });
      else setState(s => (s.lage === 'klar' ? s : { lage: 'fel' }));
    } catch {
      setState(s => (s.lage === 'klar' ? s : { lage: 'fel' }));
    }
  }, []);

  useEffect(() => {
    hamta();
    const vid = () => { if (document.visibilityState === 'visible') hamta(); };
    document.addEventListener('visibilitychange', vid);
    return () => document.removeEventListener('visibilitychange', vid);
  }, [hamta]);

  const vy = useMemo(() => (state.lage === 'klar' ? byggNotisVy(state.notiser) : null), [state]);

  function satt(id: string, oppnad: string) {
    setState(s => (s.lage === 'klar' ? { lage: 'klar', notiser: s.notiser.map(n => (n.id === id ? { ...n, oppnad_at: n.oppnad_at ?? oppnad } : n)) } : s));
  }

  function tryck(r: NotisRad) {
    if (r.id.startsWith('inkorg:')) {
      if (r.olast) {
        satt(r.id, new Date().toISOString());
        // Läst-markeringen får aldrig hindra trycket: går den inte fram är notisen bara kvar som ny.
        fetch(`/api/notiser/${r.id.slice('inkorg:'.length)}`, { method: 'POST' }).catch(() => {});
      }
      if (leder(r) === 'sida' && r.url) { router.push(r.url); return; }
    }
    setOppen(r);
  }

  async function uppfattat(r: NotisRad) {
    setSparar(true);
    try {
      const res = await fetch(`/api/info/mina/${r.id.slice('utskick:'.length)}`, { method: 'POST' });
      if (!res.ok) throw new Error();
      satt(r.id, new Date().toISOString());
      setOppen(null);
    } catch {
      // Ligger kvar öppet — föraren kan trycka igen.
    } finally {
      setSparar(false);
    }
  }

  async function allaLasta() {
    if (state.lage !== 'klar') return;
    const nu = new Date().toISOString();
    setState({ lage: 'klar', notiser: state.notiser.map(n => (n.id.startsWith('inkorg:') && !n.oppnad_at ? { ...n, oppnad_at: nu } : n)) });
    try { await fetch('/api/notiser/lasta', { method: 'POST' }); } catch { hamta(); }
  }

  const harOlastaInkorg = state.lage === 'klar' && state.notiser.some(n => n.id.startsWith('inkorg:') && !n.oppnad_at);
  const arBesked = oppen?.id.startsWith('utskick:') ?? false;

  return (
    <div style={{ minHeight: ROT_MIN_HOJD, ...kolumnRot('smal'), background: FARG.bg, color: FARG.text, fontFamily: FONT, WebkitFontSmoothing: 'antialiased', padding: `${AVSTAND.l}px ${AVSTAND.sidmarginal}px ${AVSTAND.xxl}px`, boxSizing: 'border-box' }}>
      <style>{designCss + KOLUMN_CSS}</style>

      {state.lage === 'laddar' && <p style={{ ...TYP.text, color: FARG.text2 }}>Hämtar notiserna …</p>}
      {state.lage === 'fel' && (
        <div>
          <p style={{ ...TYP.text, color: FARG.text2, margin: `0 0 ${AVSTAND.m}px` }}>Kunde inte läsa notiserna.</p>
          <button type="button" onClick={() => { setState({ lage: 'laddar' }); hamta(); }} style={KNAPP.sekundar}>Försök igen</button>
        </div>
      )}

      {vy && (
        <>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: AVSTAND.m, marginBottom: AVSTAND.xl }}>
            <div>
              <h1 data-testid="notiser-rubrik" style={{ ...TYP.titel, margin: 0 }}>{vy.olasta > 0 ? olastaText(vy.olasta) : 'Inga nya notiser'}</h1>
              <p style={{ ...TYP.meta, color: FARG.text2, margin: `${AVSTAND.xs}px 0 0` }}>Det du fått de senaste 30 dagarna</p>
            </div>
            {harOlastaInkorg && (
              <button type="button" onClick={allaLasta} data-testid="notiser-alla-lasta"
                style={{ ...KNAPP.lank, ...TYP.text, minHeight: TRAFFYTA.min, padding: 0, flexShrink: 0 }}>Alla lästa</button>
            )}
          </div>

          {vy.tom && <p style={{ ...TYP.text, color: FARG.text2 }}>Du har inte fått några notiser de senaste 30 dagarna.</p>}

          {vy.grupper.map(g => (
            <Sektion key={g.nyckel} rubrik={g.rubrik}>
              {g.rader.map((r, i) => <NotisRadKomp key={r.id} r={r} sista={i === g.rader.length - 1} onTryck={() => tryck(r)} />)}
            </Sektion>
          ))}

          {arAdmin && (
            <Link href="/notiser/katalog" data-testid="notiser-katalog-lank"
              style={{ ...RAD, background: FARG.kort, borderRadius: RADIE.kort, padding: `0 ${AVSTAND.l}px`, borderBottom: 'none', color: FARG.text, textDecoration: 'none', minHeight: TRAFFYTA.min + AVSTAND.s }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', ...TYP.listtitel }}>Alla sorters notiser</span>
                <span style={{ display: 'block', ...TYP.meta, color: FARG.text2, marginTop: AVSTAND.xs }}>Vilka notiser appen skickar, till vem och när</span>
              </span>
              <Ikon namn="chevron_right" storlek={IKON.text} farg={FARG.text3} />
            </Link>
          )}
        </>
      )}

      {oppen && (
        <Ark rubrik={oppen.titel} onStang={() => setOppen(null)} stang="Klar"
          fot={arBesked && !oppen.oppnad_at
            ? <button type="button" onClick={() => uppfattat(oppen)} disabled={sparar} data-testid="notis-uppfattat" style={KNAPP.primar}>Uppfattat</button>
            : leder(oppen) === 'sida' && oppen.url
              ? <button type="button" onClick={() => router.push(oppen.url!)} style={KNAPP.primar}>Öppna</button>
              : undefined}>
          <p style={{ ...TYP.meta, color: FARG.text2, margin: `0 0 ${AVSTAND.s}px` }}>{oppen.tid}{arBesked && oppen.oppnad_at ? ' · Uppfattat' : ''}</p>
          <p data-testid="notis-text" style={{ ...TYP.rubrik, margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{oppen.text || oppen.titel}</p>
        </Ark>
      )}
    </div>
  );
}
