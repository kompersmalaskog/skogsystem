'use client';

// Ekonomiöversikten — svarar på EN fråga: "hur mycket körde vi in?"
// Total överst, per maskin därunder. Ingen kostnad, ingen vinst, ingen
// redigering — det hör hemma i andra flikar/steg.
//
// Intäkt räknas av acordmotorn (lib/ekonomi/acord.ts) med exakt samma väg
// som per-objekt-fliken: ackord löpande på volym, timpeng för gallring och
// timpeng-flaggade objekt. Vyn aggregerar bara.
//
// PRELIMINÄRT: ett ackordobjekt är avräknat enligt centrala regeln i
// lib/objekt/avrakning (båda avslutsdatumen; egen skotning avräknas på
// skördningens avslut). Preliminär intäkt ingår i summan men märks —
// dämpat, inte larmigt.

import { useEffect, useState, useCallback } from 'react';
import { type PeriodType, getPeriodDates } from '@/lib/ekonomi/period';
import { hamtaKordIn, type MaskinAgg, type ArbetstypAgg } from '@/lib/ekonomi/kordIn';
import { ANTAGEN_MEDELSTAM } from '@/lib/ekonomi/acord';
import {
  EkonomiSida, Periodvaxlare, Hero, MetaRad, Lista, ListRad,
  Laddar, FelRuta, Tomt, BARNSTEN, MAXBREDD_BRED,
} from './delade/mall';

function formatKr(n: number) { return `${Math.round(n).toLocaleString('sv-SE')} kr`; }
function formatVol(n: number) { return `${Math.round(n).toLocaleString('sv-SE')} m³fub`; }

export default function EkonomiClient() {
  const [period, setPeriod] = useState<PeriodType>('M');
  const [periodOffset, setPeriodOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [maskiner, setMaskiner] = useState<MaskinAgg[]>([]);
  const [avverkadVol, setAvverkadVol] = useState(0);     // heron: per objekt skördad, skotad som fallback
  const [skordatVol, setSkordatVol] = useState(0);
  const [skotatVol, setSkotatVol] = useState(0);
  const [prelObjektAntal, setPrelObjektAntal] = useState(0);
  const [antagenVol, setAntagenVol] = useState(0);       // skotad volym prissatt på antagen medelstam
  const [ackordUtanPrislista, setAckordUtanPrislista] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);        // (i)-sheeten med beräkningsförklaringen
  const [arbetstyper, setArbetstyper] = useState<ArbetstypAgg[]>([]);
  const [listVal, setListVal] = useState<'arbetstyp' | 'maskin'>('arbetstyp');
  const [oppenTyp, setOppenTyp] = useState<string | null>(null);   // uppfälld arbetstypsrad

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { start, end } = getPeriodDates(period, periodOffset);

      const r = await hamtaKordIn(start, end);
      setMaskiner(r.maskiner);
      setArbetstyper(r.arbetstyper);
      setAvverkadVol(r.avverkadVol);
      setSkordatVol(r.skordatVol);
      setSkotatVol(r.skotatVol);
      setPrelObjektAntal(r.prelObjektAntal);
      setAntagenVol(r.antagenVol);
      setAckordUtanPrislista(r.ackordUtanPrislista);
    } catch (err: any) {
      console.error('Ekonomi: fetch error', err);
      setError(err?.message || String(err));
      setMaskiner([]);
    }
    setLoading(false);
  }, [period, periodOffset]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const sumIntakt = maskiner.reduce((s, m) => s + m.intakt, 0);
  const sumPrel = maskiner.reduce((s, m) => s + m.prel, 0);
  const sumTimmarUtanPris = maskiner.reduce((s, m) => s + m.timmarUtanPris, 0);

  return (
    <EkonomiSida maxBredd={MAXBREDD_BRED}>
      {/* Periodväxlare — vyns översta rad; titeln bor i TopBar. (i) öppnar förklaringen. */}
      <Periodvaxlare
        perioder={['D', 'V', 'M', 'K', 'A']}
        period={period}
        offset={periodOffset}
        onPeriod={p => { setPeriod(p); setPeriodOffset(0); }}
        onOffset={setPeriodOffset}
        onInfo={() => setInfoOpen(true)}
      />

      {loading && <Laddar />}

      {!loading && error && (
        <FelRuta titel="Kunde inte läsa ekonomidata" fel={error} onRetry={fetchData} />
      )}

      {!loading && !error && maskiner.length === 0 && (
        <Tomt>Ingen data för perioden</Tomt>
      )}

      {!loading && !error && maskiner.length > 0 && (
        <div style={{ padding: '0 16px' }}>
          {/* Hero — appens hjärta: talet ensamt, centrerat, benvitt (magnitud, inte signerat) */}
          <Hero
            etikett="Vi körde in"
            varde={formatKr(sumIntakt)}
            under={
              <div style={{ fontSize: 13, color: '#bfcab9', marginTop: 10 }}>
                {formatVol(avverkadVol)}
              </div>
            }
          />
          {/* Preliminärt — metarad, ingen pill. Bärnsten-ordet bär meningen. */}
          <MetaRad delar={[
            sumPrel > 0 && { text: `${formatKr(sumPrel)} preliminärt`, barnsten: true },
            sumPrel > 0 && { text: `${prelObjektAntal} objekt ej slutavräknade` },
          ]} />

          {/* Larmrader — bara vid trasig konfiguration (förklaringar bor i (i)-sheeten) */}
          {(ackordUtanPrislista || sumTimmarUtanPris > 0) && (
            <div style={{ fontSize: 11, color: '#7a7a72', marginTop: 16, padding: '0 8px', lineHeight: 1.6, textAlign: 'center' }}>
              {ackordUtanPrislista && (
                <div>Ackordprislista saknas — ackordintäkten kan inte beräknas och visas som 0 kr. Lägg upp priser under Priser.</div>
              )}
              {sumTimmarUtanPris > 0 && (
                <div>{sumTimmarUtanPris.toFixed(1).replace('.', ',')} h timpeng saknar timpris och ingår inte i intäkten. Sätt timpris under Priser.</div>
              )}
            </div>
          )}

          {/* Listval: Per arbetstyp (standard — vad kör vi in och på vilken
              sorts jobb) eller Per maskin. Båda byggs av SAMMA intäkts-
              additioner — de kan inte visa olika total. Samma understrukna
              textstil som periodväxlaren. */}
          <div style={{ display: 'flex', gap: 14, marginTop: 32, marginBottom: 10, padding: '0 4px' }}>
            {([['arbetstyp', 'Per arbetstyp'], ['maskin', 'Per maskin']] as ['arbetstyp' | 'maskin', string][]).map(([v, label]) => {
              const aktiv = listVal === v;
              return (
                <button key={v} onClick={() => setListVal(v)} style={{
                  border: 'none', background: 'none', padding: '4px 0 3px',
                  fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                  color: aktiv ? '#e8e8e4' : '#7a7a72',
                  borderBottom: aktiv ? '1.5px solid #e8e8e4' : '1.5px solid transparent',
                }}>{label}</button>
              );
            })}
          </div>

          {listVal === 'arbetstyp' && (() => {
            const TYP_NAMN: Record<string, string> = {
              slutavverkning: 'Slutavverkning', gallring: 'Gallring', grot: 'GROT',
              energiklippning: 'Energiklippning', okant: 'Okänt',
            };
            const totalIntakt = arbetstyper.reduce((s2, t) => s2 + t.intakt, 0);
            const fmtTim2 = (n: number) => `${Math.round(n).toLocaleString('sv-SE')} G15-tim`;
            const synliga = arbetstyper.filter(t => t.intakt > 0 || t.timmar > 0);
            return (
              <Lista>
                {synliga.map((t, i) => {
                  const blandad = t.ackordKr > 0 && t.timpengKr > 0;
                  const etikett = blandad ? 'ackord · viss timpeng' : (t.ackordKr > 0 ? 'ackord' : 'timpeng');
                  const andel = totalIntakt > 0 ? t.intakt / totalIntakt : 0;
                  const okand = t.typ === 'okant';
                  const oppen = oppenTyp === t.typ;
                  return (
                    <ListRad key={t.typ}
                      rubrik={<>
                        {TYP_NAMN[t.typ] || t.typ}
                        <span style={{ color: '#7a7a72', fontWeight: 400, fontSize: 11 }}> · {etikett}</span>
                      </>}
                      rubrikFarg={okand ? '#7a7a72' : '#e8e8e4'}
                      /* Rätt enhet per typ — avverkad volym för slutavverkning,
                         G15-timmar för timpeng-typerna. Aldrig hopblandad volym. */
                      detalj={t.typ === 'slutavverkning'
                        ? `${Math.round(t.skordadVol).toLocaleString('sv-SE')} m³fub avverkat`
                        : fmtTim2(t.timmar)}
                      tal={formatKr(t.intakt)}
                      talFarg={okand ? '#7a7a72' : '#e8e8e4'}
                      stapelAndel={andel}
                      chevron={blandad}
                      oppen={oppen && blandad}
                      onClick={blandad ? () => setOppenTyp(oppen ? null : t.typ) : undefined}
                      sista={i === synliga.length - 1}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: 12 }}>
                        <span style={{ color: '#7a7a72' }}>
                          Ackord · {t.typ === 'slutavverkning'
                            ? `${Math.round(t.ackordVol).toLocaleString('sv-SE')} m³fub`
                            : fmtTim2(t.ackordTimmar)}
                        </span>
                        <span style={{ color: '#e8e8e4', fontVariantNumeric: 'tabular-nums' }}>{formatKr(t.ackordKr)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: 12 }}>
                        <span style={{ color: '#7a7a72' }}>Timpeng · {fmtTim2(t.timpengTimmar)}</span>
                        <span style={{ color: '#e8e8e4', fontVariantNumeric: 'tabular-nums' }}>{formatKr(t.timpengKr)}</span>
                      </div>
                    </ListRad>
                  );
                })}
              </Lista>
            );
          })()}

          {listVal === 'maskin' && (() => {
            // Rollparentesen ur prisnamnet ersätts av metaradens roll-text
            const rensaNamn = (namn: string) => namn.replace(/\s*\((skördare|skotare)\)\s*$/i, '');
            const namnAntal: Record<string, number> = {};
            for (const m of maskiner) {
              const n = rensaNamn(m.maskin_namn);
              namnAntal[n] = (namnAntal[n] || 0) + 1;
            }
            const maxIntakt = maskiner.reduce((mx, m) => Math.max(mx, m.intakt), 0);
            // EN lista, inte fem kort — rader med hårfin avdelare, ingen efter sista.
            // Stapeln = andel av periodens största maskin, på RADENS bredd.
            return (
              <Lista>
                {maskiner.map((m, i) => {
                  const namn = rensaNamn(m.maskin_namn);
                  const roll = m.maskin_typ === 'Forwarder' ? 'skotare' : 'skördare';
                  const andel = maxIntakt > 0 ? Math.max(0, Math.min(1, m.intakt / maxIntakt)) : 0;
                  return (
                    <ListRad key={m.maskin_id}
                      rubrik={<>
                        {namn}
                        {/* Två maskiner kan dela prisnamn (två H8E) — maskin_id är det som faktiskt skiljer dem */}
                        {namnAntal[namn] > 1 && <span style={{ color: '#7a7a72', fontWeight: 400 }}> · {m.maskin_id}</span>}
                      </>}
                      detalj={`${roll} · ${formatVol(m.volym)}`}
                      tal={formatKr(m.intakt)}
                      undertal={m.prel > 0 ? <span style={{ color: `rgba(${BARNSTEN},0.75)` }}>{formatKr(m.prel)} prel.</span> : undefined}
                      stapelAndel={andel}
                      sista={i === maskiner.length - 1}
                    />
                  );
                })}
              </Lista>
            );
          })()}

        </div>
      )}

      {/* (i)-sheet — förklaringen bor här, inte som textvägg i vyn */}
      {infoOpen && (
        <>
          <div onClick={() => setInfoOpen(false)} style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 100,
            backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)',
          }} />
          <div style={{
            position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 101,
            background: '#1a1a18', borderRadius: '20px 20px 0 0',
            padding: '12px 20px calc(28px + env(safe-area-inset-bottom))', maxHeight: '80vh', overflowY: 'auto',
            borderTop: '1px solid rgba(255,255,255,0.08)',
            boxShadow: '0 -10px 40px rgba(0,0,0,0.6)',
            fontFamily: "'Geist', system-ui, sans-serif", color: '#e8e8e4',
          }}>
            <div style={{ width: 40, height: 4, background: 'rgba(255,255,255,0.15)', borderRadius: 2, margin: '4px auto 18px' }} />
            <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em', marginBottom: 4 }}>Hur mycket körde vi in?</div>
            <div style={{ fontSize: 12, color: '#7a7a72', marginBottom: 18 }}>Intäkt per maskin för perioden — ackord löpande, timpeng där det gäller.</div>

            <div style={{ fontSize: 13, lineHeight: 1.6, color: '#bfcab9', display: 'grid', gap: 14 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.8, color: '#7a7a72', marginBottom: 4 }}>Volym i perioden</div>
                Hero-talet visar AVVERKAD volym: per objekt räknas skördad volym, eller skotad där skördardata saknas (GROT) — aldrig båda, eftersom samma virke passerar båda maskinerna. Skördat {formatVol(skordatVol)} · Skotat {formatVol(skotatVol)} — de visas var för sig här av just det skälet. Där FPR-lassen är ofullständiga och en manuell skotad volym är satt används den, fördelad över skotarens registrerade tid.
                {antagenVol > 0 && (
                  <> {formatVol(antagenVol)} av det skotade saknar skördardata i perioden och prissätts med antagen medelstam {ANTAGEN_MEDELSTAM.toString().replace('.', ',')}.</>
                )}
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.8, color: '#7a7a72', marginBottom: 4 }}>Ackord</div>
                Skördad volym × skördarpris och skotad volym × skotarpris, uppslaget per närmaste medelstam i prislistan, plus trakt-, sortiment-, skotningsavstånds-, terräng- och kvalitetssäkringstillägg. Flyttersättning ingår inte.
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.8, color: '#7a7a72', marginBottom: 4 }}>Timpeng</div>
                Gallring och timpeng-flaggade objekt räknas som G15-timmar × maskinens timpris i stället för ackord.
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.8, color: `rgba(${BARNSTEN},0.85)`, marginBottom: 4 }}>Preliminärt</div>
                Ackordobjekt där skördning och skotning inte båda är avslutade. Beloppet ingår i summan men kan ändras tills objektet är slutavräknat. Timpeng är aldrig preliminärt.
              </div>
            </div>

            <button onClick={() => setInfoOpen(false)} style={{
              marginTop: 22, width: '100%', background: '#000', color: '#fff',
              border: '1px solid rgba(255,255,255,0.15)', borderRadius: 10,
              padding: '12px 14px', fontSize: 13, fontWeight: 600,
              fontFamily: 'inherit', cursor: 'pointer',
            }}>Stäng</button>
          </div>
        </>
      )}
    </EkonomiSida>
  );
}
