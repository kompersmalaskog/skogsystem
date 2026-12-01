'use client';

// /info — Info: det delade blocket mellan admin (Martin och Joacim). EN fråga: "Vad behöver jag veta, och vad ska göras?"
// Svaret först (det nya från den andra, eller det jag ska göra idag), sedan en knapp att skriva, sedan dag för dag.
// Varje rad säger vem som skrev den och — på mina egna — om den andra har sett den. Att öppna vyn ÄR att se.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Ark from '@/components/design/Ark';
import Ikon from '@/components/design/Ikon';
import Sektion from '@/components/design/Sektion';
import { AVSTAND, FARG, FONT, IKON, KNAPP, KOLUMN_CSS, RAD, RADIE, ROT_MIN_HOJD, TRAFFYTA, TYP, VIKT, designCss, kolumnRot } from '@/lib/design/tokens';
import { byggInfoVy, type InfoRad, type Person, type RadVy, type Ton } from '@/lib/info/vy';
import SkrivArk from './SkrivArk';
import Kalender from './Kalender';
import { arManad, prickDagar, stegaManad } from '@/lib/info/kalender';
import { UtskickDetaljArk, UtskickSkrivArk } from './Utskick';
import { utskickVy, type Grupp, type Utskick, type UtskickVy } from '@/lib/info/utskick';

type Data = { jagId: string; idag: string; personer: Person[]; rader: InfoRad[] };
type State = { lage: 'laddar' } | { lage: 'fel'; natfel: boolean } | { lage: 'klar'; data: Data };

const TON_FARG: Record<Exclude<Ton, null>, string> = { orange: FARG.orange, gron: FARG.gron };

function InfoRadKomp({ r, sista, onBocka, onOppna }: { r: RadVy; sista: boolean; onBocka: () => void; onOppna: () => void }) {
  return (
    <div data-info-rad={r.id} data-typ={r.typ}
      style={{ ...RAD, alignItems: 'flex-start', borderBottom: sista ? 'none' : RAD.borderBottom, padding: 0 }}>
      {r.typ === 'att_gora' ? (
        <button type="button" onClick={onBocka} aria-label={r.klar ? `Ångra: ${r.titel}` : `Bocka av: ${r.titel}`} aria-pressed={r.klar}
          style={{ width: TRAFFYTA.min, minHeight: TRAFFYTA.min, marginLeft: -AVSTAND.s, padding: 0, border: 'none', background: 'none', cursor: 'pointer', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: AVSTAND.m, flexShrink: 0 }}>
          {r.klar
            ? <Ikon namn="check_circle" storlek={26} farg={FARG.gron} fylld />
            : <span style={{ width: 22, height: 22, borderRadius: RADIE.cirkel, border: `2px solid ${FARG.text3}`, boxSizing: 'border-box', display: 'block', marginTop: 2 }} />}
        </button>
      ) : r.datum ? null : (
        <span style={{ width: TRAFFYTA.min, marginLeft: -AVSTAND.s, display: 'flex', justifyContent: 'center', paddingTop: AVSTAND.m + 2, flexShrink: 0 }}>
          <Ikon namn="info" storlek={IKON.rad} farg={FARG.text2} />
        </span>
      )}
      {r.datum && (
        <span data-info-datum style={{ ...TYP.meta, color: FARG.text2, width: 72, flexShrink: 0, paddingTop: AVSTAND.m + 3, fontVariantNumeric: 'tabular-nums' }}>{r.datum}</span>
      )}
      <button type="button" onClick={onOppna}
        style={{ flex: 1, minWidth: 0, minHeight: TRAFFYTA.min, display: 'flex', alignItems: 'flex-start', gap: AVSTAND.s, padding: `${AVSTAND.m}px 0`, border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', color: FARG.text }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', ...TYP.listtitel, color: r.klar ? FARG.text2 : FARG.text, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{r.titel}</span>
          <span style={{ display: 'block', ...TYP.meta, color: r.ton ? TON_FARG[r.ton] : FARG.text2, marginTop: AVSTAND.xs }}>{r.under}</span>
        </span>
        {r.ny && (
          <span data-testid="info-ny" style={{ ...TYP.meta, fontWeight: VIKT.halvfet, background: FARG.text, color: FARG.bg, borderRadius: RADIE.rad, padding: `2px ${AVSTAND.s}px`, flexShrink: 0, marginTop: 2 }}>Ny</span>
        )}
      </button>
    </div>
  );
}

export default function Info() {
  const [state, setState] = useState<State>({ lage: 'laddar' });
  const [skriv, setSkriv] = useState(false);
  const [oppen, setOppen] = useState<RadVy | null>(null);
  const [fraga, setFraga] = useState(false);
  // Det som var nytt när vyn öppnades förblir "Ny" tills man lämnar vyn — även om servern redan kvitterat det.
  const nya = useRef<Set<string>>(new Set());
  // Till förarna läses för sig: går den inte att läsa står resten av Info kvar.
  const [utskick, setUtskick] = useState<{ lista: Utskick[]; antal: Record<Grupp, number> } | null>(null);
  const [skrivAlla, setSkrivAlla] = useState(false);
  const [oppetUtskick, setOppetUtskick] = useState<string | null>(null);
  const [valdDag, setValdDag] = useState<string | null>(null);
  const [utfalld, setUtfalld] = useState(false);
  const [visadManad, setVisadManad] = useState<[number, number] | null>(null);

  const hamtaUtskick = useCallback(async () => {
    try {
      const r = await fetch('/api/info/utskick', { cache: 'no-store' });
      const b = await r.json();
      if (r.ok && b.ok && Array.isArray(b.utskick) && b.antal) setUtskick({ lista: b.utskick, antal: b.antal });
    } catch { /* behåll det som visas */ }
  }, []);

  const hamta = useCallback(async () => {
    try {
      const r = await fetch('/api/info', { cache: 'no-store' });
      const b = await r.json();
      if (!r.ok || !b.ok) { setState(s => (s.lage === 'klar' ? s : { lage: 'fel', natfel: false })); return; }
      for (const id of b.nya as string[]) nya.current.add(id);
      setState({ lage: 'klar', data: { jagId: b.jagId, idag: b.idag, personer: b.personer, rader: b.rader } });
    } catch {
      setState(s => (s.lage === 'klar' ? s : { lage: 'fel', natfel: true }));
    }
  }, []);

  useEffect(() => {
    hamta();
    hamtaUtskick();
    // Tillbaka till appen (t.ex. från en notis) → läs om, så det nya syns direkt.
    const vid = () => { if (document.visibilityState === 'visible') { hamta(); hamtaUtskick(); } };
    document.addEventListener('visibilitychange', vid);
    return () => document.removeEventListener('visibilitychange', vid);
  }, [hamta, hamtaUtskick]);

  const data = state.lage === 'klar' ? state.data : null;
  const vy = useMemo(
    () => (data ? byggInfoVy({ rader: data.rader, jagId: data.jagId, personer: data.personer, idag: data.idag, nya: nya.current, valdDag }) : null),
    [data, valdDag],
  );
  const utskickRader: UtskickVy[] = useMemo(() => {
    if (!utskick || !data) return [];
    const namnPa = (id: string) => data.personer.find(p => p.id === id)?.namn ?? 'Okänd';
    return utskick.lista.map(u => utskickVy(u, data.jagId, namnPa, data.idag));
  }, [utskick, data]);
  const prickar = useMemo(() => (data ? prickDagar(data.rader, data.idag) : new Set<string>()), [data]);
  const manadNu: [number, number] = visadManad ?? (data ? arManad(valdDag ?? data.idag) : [2026, 0]);
  const valj = (dag: string) => setValdDag(v => (v === dag ? null : dag));
  const oppetU = utskickRader.find(u => u.id === oppetUtskick) ?? null;

  async function bocka(r: RadVy) {
    if (!data) return;
    const klar = !r.klar;
    // Direkt i listan; servern sätter vem och när.
    setState({ lage: 'klar', data: { ...data, rader: data.rader.map(x => x.id === r.id ? { ...x, klar_at: klar ? new Date().toISOString() : null, klar_av: klar ? data.jagId : null } : x) } });
    await fetch(`/api/info/${r.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ klar }) }).catch(() => undefined);
    hamta();
  }

  async function taBort(r: RadVy) {
    await fetch(`/api/info/${r.id}`, { method: 'DELETE' }).catch(() => undefined);
    setFraga(false);
    setOppen(null);
    hamta();
  }

  return (
    <div style={{ minHeight: ROT_MIN_HOJD, ...kolumnRot('smal'), background: FARG.bg, color: FARG.text, fontFamily: FONT, WebkitFontSmoothing: 'antialiased', padding: `${AVSTAND.l}px ${AVSTAND.sidmarginal}px ${AVSTAND.xxl}px`, boxSizing: 'border-box' }}>
      <style>{designCss}{KOLUMN_CSS}</style>

      {state.lage === 'laddar' && <p role="status" style={{ ...TYP.text, color: FARG.text2, margin: `${AVSTAND.xl}px 0` }}>Läser Info…</p>}
      {state.lage === 'fel' && (
        <div style={{ margin: `${AVSTAND.xl}px 0` }}>
          <p role="alert" style={{ ...TYP.text, margin: 0 }}>Kunde inte läsa Info.</p>
          <p style={{ ...TYP.meta, color: FARG.text2, margin: `${AVSTAND.xs}px 0 ${AVSTAND.l}px` }}>{state.natfel ? 'Ingen kontakt. Kontrollera täckningen och försök igen.' : 'Något gick fel hos oss. Försök igen om en stund.'}</p>
          <button type="button" onClick={hamta} style={KNAPP.sekundar}>Försök igen</button>
        </div>
      )}

      {vy && data && (
        <>
          <div style={{ margin: `${AVSTAND.s}px 0 ${AVSTAND.l}px` }} data-testid="info-svar">
            <h1 style={{ ...TYP.titel, margin: 0 }}>{vy.svar.rubrik}</h1>
            {vy.svar.rad && <p style={{ ...TYP.text, color: FARG.text2, margin: `${AVSTAND.xs}px 0 0` }}>{vy.svar.rad}</p>}
          </div>

          <button type="button" onClick={() => setSkriv(true)} style={{ ...KNAPP.primar, marginBottom: AVSTAND.xl, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: AVSTAND.s }} data-testid="info-skriv">
            <Ikon namn="edit" storlek={IKON.rad} farg={FARG.bg} />
            Skriv till {vy.andra}
          </button>
          <button type="button" onClick={() => setSkrivAlla(true)} disabled={!utskick} data-testid="utskick-oppna"
            style={{ ...KNAPP.sekundar, marginTop: -AVSTAND.l, marginBottom: AVSTAND.xl, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: AVSTAND.s, opacity: utskick ? 1 : 0.4 }}>
            <Ikon namn="campaign" storlek={IKON.rad} farg={FARG.text} />
            Skicka till förarna
          </button>

          <Kalender idag={data.idag} prickar={prickar} vald={valdDag} visadManad={manadNu} utfalld={utfalld}
            onValj={valj}
            onVaxla={() => { setUtfalld(u => !u); setVisadManad(null); }}
            onStega={steg => setVisadManad(stegaManad(manadNu[0], manadNu[1], steg))} />

          {valdDag && (
            <button type="button" onClick={() => setValdDag(null)} data-testid="info-visa-allt"
              style={{ ...KNAPP.tertiar, marginBottom: AVSTAND.s }}>Visa allt</button>
          )}
          {valdDag && vy.grupper[0]?.rader.length === 0 && (
            <Sektion rubrik={vy.grupper[0].rubrik}>
              <p style={{ ...TYP.text, color: FARG.text2, margin: `${AVSTAND.m}px 0` }} data-testid="info-tom-dag">Inget den här dagen.</p>
            </Sektion>
          )}
          {vy.grupper.filter(g => g.rader.length > 0).map(g => (
            <Sektion key={g.nyckel} rubrik={g.rubrik}>
              {g.rader.map((r, i) => (
                <InfoRadKomp key={r.id} r={r} sista={i === g.rader.length - 1} onBocka={() => bocka(r)} onOppna={() => setOppen(r)} />
              ))}
            </Sektion>
          ))}

          {utskickRader.length > 0 && (
            <Sektion rubrik="Till förarna">
              {utskickRader.map((u, i) => (
                <button key={u.id} type="button" onClick={() => setOppetUtskick(u.id)} data-utskick-rad={u.id}
                  style={{ ...RAD, width: '100%', alignItems: 'flex-start', gap: AVSTAND.s, padding: `${AVSTAND.m}px 0`, background: 'none', border: 'none', borderBottom: i === utskickRader.length - 1 ? 'none' : RAD.borderBottom, cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', color: FARG.text, minHeight: TRAFFYTA.min }}>
                  <Ikon namn="campaign" storlek={IKON.rad} farg={FARG.text2} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', ...TYP.listtitel, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{u.titel}</span>
                    <span style={{ display: 'block', ...TYP.meta, color: TON_FARG[u.ton], marginTop: AVSTAND.xs }}>{u.under}</span>
                  </span>
                  <Ikon namn="chevron_right" storlek={IKON.text} farg={FARG.text3} />
                </button>
              ))}
            </Sektion>
          )}

        </>
      )}

      {skriv && data && vy && (
        <SkrivArk jagId={data.jagId} personer={data.personer} idag={data.idag} andra={vy.andra} startDag={valdDag}
          onStang={() => setSkriv(false)} onSkickad={() => { setSkriv(false); hamta(); }} />
      )}

      {skrivAlla && utskick && (
        <UtskickSkrivArk antal={utskick.antal} onStang={() => setSkrivAlla(false)} onSkickad={() => { setSkrivAlla(false); hamtaUtskick(); }} />
      )}
      {oppetU && <UtskickDetaljArk u={oppetU} onStang={() => setOppetUtskick(null)} onAndrad={hamtaUtskick} />}

      {oppen && (
        <Ark rubrik={oppen.typ === 'info' ? 'Info' : 'Att göra'} stang="Klar" onStang={() => { setOppen(null); setFraga(false); }}>
          <p style={{ ...TYP.text, margin: `${AVSTAND.s}px 0 ${AVSTAND.xs}px`, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{oppen.titel}</p>
          <p style={{ ...TYP.meta, color: oppen.ton ? TON_FARG[oppen.ton] : FARG.text2, margin: `0 0 ${AVSTAND.xl}px` }}>{oppen.under}</p>
          {oppen.kanTaBort && (fraga ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s }}>
              <p style={{ ...TYP.meta, color: FARG.text2, margin: 0 }}>Raden försvinner för er båda.</p>
              <button type="button" onClick={() => taBort(oppen)} style={{ ...KNAPP.sekundar, color: FARG.rod }} data-testid="info-ta-bort-ja">Ta bort</button>
              <button type="button" onClick={() => setFraga(false)} style={KNAPP.sekundar}>Behåll</button>
            </div>
          ) : (
            <button type="button" onClick={() => setFraga(true)} style={{ ...KNAPP.sekundar, color: FARG.rod }} data-testid="info-ta-bort">Ta bort</button>
          ))}
        </Ark>
      )}
    </div>
  );
}
