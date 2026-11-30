'use client';

// TESTSIDA (steg 1 av den flytande minikartan, Martin 2026-11-30): bara admin. Svarar på EN fråga: ligger ett litet flytande fönster (Chrome Document
// Picture-in-Picture) kvar överst när Dasa/Opti får fokus i skördaren — och vad kostar det? Ingen annan vy i appen berörs; ingenting här sparas utom loggen
// i enheten och några rader i den tysta fartloggen (`minikarta:…`).

import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { lasGeometriMedCache } from '@/lib/geometriCache';
import { startaGpsKalla } from '@/lib/gpsKalla';
import { laggTill } from '@/lib/fart/fartLogg';
import { Logg, radText, type LoggRad } from '@/lib/minikarta/logg';
import { MinikartaMotor, type Ogonblick, type Visning } from '@/lib/minikarta/motor';
import { sekText } from '@/lib/minikarta/matning';
import { AVSTAND, FARG, FONT, KNAPP, RADIE, TNUM, TYP } from '@/lib/design/tokens';

interface ObjektVal { id: string; namn: string; lat: number | null; lng: number | null }

const sektion: React.CSSProperties = { background: FARG.kort, borderRadius: RADIE.kort, padding: AVSTAND.l, marginBottom: AVSTAND.rad };
const rubrik: React.CSSProperties = { ...TYP.micro, color: FARG.text2, margin: `0 0 ${AVSTAND.s}px` };
const fält: React.CSSProperties = { width: '100%', minHeight: 44, borderRadius: RADIE.rad, border: 'none', background: FARG.upphojt, color: FARG.text, fontFamily: FONT, ...TYP.text, padding: `0 ${AVSTAND.m}px`, boxSizing: 'border-box' };
const rad: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: AVSTAND.s, minHeight: 44, ...TYP.text };

const VISNINGAR: { id: Visning; text: string; hjalp: string }[] = [
  { id: 'alltid', text: 'Alltid uppe', hjalp: 'Fönstret ser likadant ut hela tiden.' },
  { id: 'foljer-innehall', text: 'Följer maskinen (innehåll)', hjalp: 'Står still 20 s → bara den tunna raden. Kör 5 s → kartan tillbaka. Fönstrets storlek rörs inte.' },
  { id: 'foljer-storlek', text: 'Följer maskinen (försöker ändra storlek)', hjalp: 'Som ovan men försöker också göra fönstret lägre/högre — loggen säger om Chrome tillät det utan tryck.' },
];

export default function MinikartaTest() {
  const [logg] = useState(() => new Logg(typeof localStorage !== 'undefined' ? localStorage : null));
  const [rader, setRader] = useState<readonly LoggRad[]>([]);
  const motorRef = useRef<MinikartaMotor | null>(null);
  const [snap, setSnap] = useState<Ogonblick | null>(null);
  const [objekt, setObjekt] = useState<ObjektVal[]>([]);
  const [valt, setValt] = useState<string>('');
  const [fel, setFel] = useState<string | null>(null);
  const [initFonster, setInitFonster] = useState(false);
  const [dolj, setDolj] = useState(false);
  const [anteckning, setAnteckning] = useState('');
  const loggRef = useRef<HTMLPreElement>(null);

  // Motorn lever så länge sidan lever.
  useEffect(() => {
    const fore = logg.laddaFran();
    logg.start([...fore, { t: Date.now(), text: fore.length ? '──────── ny körning (sidan öppnades) — raderna ovan är från förra gången ────────' : '──────── första körningen ────────' }]);
    const m = new MinikartaMotor({
      logg,
      gpsStart: (cb) => startaGpsKalla((f) => cb({ lat: f.lat, lng: f.lng, kurs: f.kurs, fart: f.fart, giltig: f.giltig })),
      fartLogg: (h, ms, d) => laggTill({ slag: 'anrop', namn: `minikarta:${h}`, ms, vy: '/minikarta-test', ...(d ? { detalj: d } : {}) }),
    });
    motorRef.current = m;
    m.start();
    const a = m.prenumerera(() => setSnap(m.ogonblick()));
    const b = logg.prenumerera(() => setRader([...logg.rader()]));
    setSnap(m.ogonblick());
    return () => { a(); b(); m.stop(); motorRef.current = null; };
  }, [logg]);

  // Objektlistan.
  useEffect(() => {
    let avbruten = false;
    (async () => {
      const { data, error } = await supabase.from('objekt').select('id, namn, lat, lng').neq('status', 'avslutat').order('namn');
      if (avbruten) return;
      if (error) { setFel(`Kunde inte läsa objekten: ${error.message}`); return; }
      const lista = (data ?? []) as ObjektVal[];
      setObjekt(lista);
      if (lista[0]) setValt(lista[0].id);
    })();
    return () => { avbruten = true; };
  }, []);

  // Valt objekt → geometri till motorn.
  useEffect(() => {
    const m = motorRef.current;
    const o = objekt.find((x) => x.id === valt);
    if (!m || !o) return;
    let avbruten = false;
    (async () => {
      const r = await lasGeometriMedCache(supabase, o.id);
      if (avbruten) return;
      m.sattObjekt(r.data?.geometri ?? null, o.lat != null && o.lng != null ? { lat: o.lat, lng: o.lng } : null);
      if (r.error && !r.data) setFel(`Geometrin för ${o.namn} kunde inte läsas — cirkeln används`);
    })();
    return () => { avbruten = true; };
  }, [valt, objekt]);

  useEffect(() => { const e = loggRef.current; if (e) e.scrollTop = e.scrollHeight; }, [rader]);

  const m = motorRef.current;
  const s = snap;
  const hjalp = useMemo(() => VISNINGAR.find((v) => v.id === s?.visning)?.hjalp ?? '', [s?.visning]);

  const kopiera = async () => {
    try { await navigator.clipboard.writeText(logg.text()); logg.add('Loggen kopierad till urklipp'); } catch { logg.add('Kunde inte kopiera — markera texten och kopiera för hand'); }
  };

  return (
    <div style={{ minHeight: '100vh', background: FARG.bg, color: FARG.text, fontFamily: FONT, padding: `${AVSTAND.l}px`, boxSizing: 'border-box', maxWidth: 720, margin: '0 auto' }}>
      <h1 style={{ margin: `0 0 ${AVSTAND.xs}px`, ...TYP.titel }}>Minikarta – test</h1>
      <p style={{ margin: `0 0 ${AVSTAND.l}px`, ...TYP.meta, color: FARG.text2 }}>Ligger ett litet flytande fönster kvar överst när Dasa/Opti får fokus? Bara för admin. Ingenting i appen ändras.</p>

      <div style={sektion}>
        <p style={rubrik}>Så provar du i H8:an</p>
        <ol style={{ margin: 0, paddingLeft: AVSTAND.xl, ...TYP.text, lineHeight: 1.5 }}>
          <li>Öppna den här sidan (inloggad som admin). Maskinen låser sig efter 10 min utan tryck på sidan — börja direkt.</li>
          <li>Tryck <b>Öppna minikartan</b>. Flytta det lilla fönstret till ett hörn. Låt GPS stå på <b>Simulerad</b> om maskinen står stilla.</li>
          <li>Starta Dasa (eller Opti) i helskärm och tryck på Dasa-skärmen i 3–4 minuter. Titta: <b>ligger minikartan kvar ovanpå?</b> Tryck <b>Notera</b> i fönstret när du ser det (eller när du inte gör det).</li>
          <li>Gå tillbaka hit, tryck <b>Kopiera logg</b> och klistra in i chatten. Skriv också vad du såg med egna ord.</li>
        </ol>
      </div>

      {fel && <div style={{ ...sektion, color: FARG.orange }}>{fel}</div>}

      <div style={sektion}>
        <p style={rubrik}>Läget just nu</p>
        {s && (
          <div style={{ ...TYP.text, ...TNUM, lineHeight: 1.6 }}>
            <div>Fönster-API: <b>{s.pipStod ? 'finns' : 'SAKNAS i den här webbläsaren'}</b></div>
            <div>Minikartan: <b>{s.pipOppen ? `öppen ${sekText(s.pipOppetMs)}` : 'stängd'}</b></div>
            <div>Synlighet: huvud <b>{s.huvudSyn}</b>{s.huvudFokus ? ' (fokus)' : ''} · fönster <b>{s.pipSyn}</b>{s.pipFokus ? ' (fokus)' : ''}</div>
            <div>Ritningar/min: <b>{s.ritningarPerMin}</b> · senaste för {s.senasteRitMs < 0 ? '–' : `${Math.round(s.senasteRitMs / 1000)} s`} sedan · timerglapp {s.timerGlappMs} ms · långa uppgifter {s.langaUppgifter}</div>
            <div>Rörelse: <b>{s.lage === 'kor' ? 'kör' : 'står still'}</b> · fart {s.fartKmh == null ? '–' : s.fartKmh.toFixed(1)} km/h · fixar {s.antalFixar}{s.fixTyst && s.kalla === 'riktig' ? ' · GPS TYST' : ''}</div>
            {s.jamfor && <div>CPU-jämförelse: <b>{s.jamfor}</b></div>}
          </div>
        )}
      </div>

      <div style={sektion}>
        <p style={rubrik}>Inställningar</p>
        <label style={{ ...TYP.meta, color: FARG.text2 }}>Trakt (för gräns och hänsyn)</label>
        <select value={valt} onChange={(e) => setValt(e.target.value)} style={{ ...fält, marginBottom: AVSTAND.m }}>
          {objekt.map((o) => <option key={o.id} value={o.id}>{o.namn}</option>)}
        </select>
        <div style={rad}>
          <span style={{ minWidth: 96, color: FARG.text2 }}>GPS</span>
          <button type="button" style={{ ...KNAPP.sekundar, width: 'auto', flex: 1, ...(s?.kalla === 'sim' ? { background: FARG.text, color: FARG.bg } : {}) }} onClick={() => m?.sattKalla('sim')}>Simulerad</button>
          <button type="button" style={{ ...KNAPP.sekundar, width: 'auto', flex: 1, ...(s?.kalla === 'riktig' ? { background: FARG.text, color: FARG.bg } : {}) }} onClick={() => m?.sattKalla('riktig')}>Riktig</button>
        </div>
        <div style={rad}>
          <span style={{ minWidth: 96, color: FARG.text2 }}>Fönstret</span>
          <select value={s?.visning ?? 'alltid'} onChange={(e) => m?.sattVisning(e.target.value as Visning)} style={fält}>
            {VISNINGAR.map((v) => <option key={v.id} value={v.id}>{v.text}</option>)}
          </select>
        </div>
        <p style={{ margin: `0 0 ${AVSTAND.s}px`, ...TYP.meta, color: FARG.text2 }}>{hjalp}</p>
        <label style={rad}><input type="checkbox" checked={initFonster} onChange={(e) => setInitFonster(e.target.checked)} style={{ width: 22, height: 22 }} /> Börja på Chromes standardplats (testar att Chrome annars minns plats och storlek)</label>
        <label style={rad}><input type="checkbox" checked={dolj} onChange={(e) => setDolj(e.target.checked)} style={{ width: 22, height: 22 }} /> Dölj Chromes tillbaka-knapp i fönstret</label>
      </div>

      <div style={sektion}>
        <p style={rubrik}>Prov</p>
        <button type="button" style={{ ...KNAPP.primar, marginBottom: AVSTAND.s }} onClick={() => { void m?.oppnaPip({ preferInitialWindowPlacement: initFonster, disallowReturnToOpener: dolj }); }} disabled={!s?.pipStod}>{s?.pipOppen ? 'Fönstret är öppet' : 'Öppna minikartan'}</button>
        <div style={{ display: 'flex', gap: AVSTAND.s, marginBottom: AVSTAND.s }}>
          <button type="button" style={KNAPP.sekundar} onClick={() => m?.stangPip(true)}>Stäng fönstret</button>
          <button type="button" style={KNAPP.sekundar} onClick={() => m?.togglaKor()}>{s?.kor ? 'Simulera: står still' : 'Simulera: kör'}</button>
        </div>
        <div style={{ display: 'flex', gap: AVSTAND.s, marginBottom: AVSTAND.s }}>
          <button type="button" style={KNAPP.sekundar} onClick={() => m?.togglaFlyg()}>Flygfoto {s?.flyg ? 'på' : 'av'}</button>
          <button type="button" style={KNAPP.sekundar} onClick={() => m?.startaJamforelse()}>Jämför CPU (2 min)</button>
        </div>
        <p style={{ margin: `${AVSTAND.m}px 0 ${AVSTAND.s}px`, ...TYP.meta, color: FARG.text2 }}>Kan fönstret ändra storlek själv? Tre prov (resultatet står i loggen):</p>
        <div style={{ display: 'flex', gap: AVSTAND.s, flexWrap: 'wrap' }}>
          <button type="button" style={{ ...KNAPP.sekundar, flex: 1 }} onClick={() => m?.provaResizeUtanTryck()}>Utan tryck (efter 8 s)</button>
          <button type="button" style={{ ...KNAPP.sekundar, flex: 1 }} onClick={() => m?.provaResizeMedTryck()}>Med tryck här</button>
        </div>
        <p style={{ margin: `${AVSTAND.s}px 0 0`, ...TYP.meta, color: FARG.text2 }}>Tredje provet: knappen <b>Prova storlek</b> inne i fönstret.</p>
      </div>

      {!s?.pipOppen && (
        <div style={sektion}>
          <p style={rubrik}>Förhandsvisning (samma ritning som i fönstret)</p>
          <canvas ref={(c) => motorRef.current?.sattInline(c)} style={{ width: '100%', height: 240, display: 'block', borderRadius: RADIE.rad, background: '#000' }} />
        </div>
      )}

      <div style={sektion}>
        <p style={rubrik}>Logg</p>
        <div style={{ display: 'flex', gap: AVSTAND.s, marginBottom: AVSTAND.s }}>
          <input value={anteckning} onChange={(e) => setAnteckning(e.target.value)} placeholder="Skriv vad du ser, t.ex. “Dasa över kartan”" style={fält} />
          <button type="button" style={{ ...KNAPP.sekundar, width: 'auto' }} onClick={() => { m?.notera(anteckning); setAnteckning(''); }}>Notera</button>
        </div>
        <pre ref={loggRef} style={{ margin: 0, maxHeight: 360, overflow: 'auto', background: '#000', borderRadius: RADIE.rad, padding: AVSTAND.m, fontSize: 12, lineHeight: 1.45, whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: '#d1d1d6' }}>{rader.map(radText).join('\n')}</pre>
        <div style={{ display: 'flex', gap: AVSTAND.s, marginTop: AVSTAND.s }}>
          <button type="button" style={KNAPP.sekundar} onClick={kopiera}>Kopiera logg</button>
          <button type="button" style={KNAPP.sekundar} onClick={() => logg.rensa()}>Rensa</button>
        </div>
      </div>
    </div>
  );
}
