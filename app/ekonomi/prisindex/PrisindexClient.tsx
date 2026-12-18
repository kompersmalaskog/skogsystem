'use client';

// Prisindex (Martin 2026-12-14): priset mot kund följer Skogsmaskinindex, och
// inköparen får samma uträkning som PDF — "så ingen känner sig lurad".
// En skärm, två kort: avtalen (med nytt pris) och indexvärdena (en rad per serie).
// Ett tryck öppnar ETT ark. Inget räknas på ett värde som inte är inskrivet.

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { EkonomiSida, Laddar } from '../delade/mall';
import Sektion from '@/components/design/Sektion';
import Rad from '@/components/design/Rad';
import Ark from '@/components/design/Ark';
import Falt from '@/components/design/Falt';
import Flikkontroll from '@/components/design/Flikkontroll';
import PdfForhandsvisning from '@/app/helikopter/_components/PdfForhandsvisning';
import { ackordDokument, ackordKvot, basmanadFor, nyAckordslista, type AckordPris, type AckordTillagg } from '@/lib/ekonomi/ackordIndex';
import {
  SERIER, serieNamn, manadText, justering, justeringText, prisjusteringAllaDokument,
  type IndexAvtal, type IndexVarde, type IndexDel,
} from '@/lib/ekonomi/prisindex';
import { AVSTAND, FARG, KNAPP, TYP, TNUM, INAKTIV } from '@/lib/design/tokens';

const tal = (s: string) => { const x = s.replace(/\s/g, '').replace(',', '.'); return x === '' ? null : Number(x); };
const forstaIManad = (s: string) => (/^\d{4}-\d{2}/.test(s) ? `${s.slice(0, 7)}-01` : null);
const visaTal = (n: number) => n.toLocaleString('sv-SE', { maximumFractionDigits: 2 });

type AvtalUtkast = { id?: string; namn: string; kund: string; serie: string; enhet: string; baspris: string; basmanad: string; tillagg: string };
const NYTT_AVTAL: AvtalUtkast = { namn: '', kund: 'Vida Skog AB', serie: 'T23_skordare', enhet: 'kr per timme', baspris: '', basmanad: '', tillagg: '10' };

export default function PrisindexClient() {
  const [avtal, setAvtal] = useState<IndexAvtal[] | null>(null);
  const [varden, setVarden] = useState<IndexVarde[]>([]);
  const [fel, setFel] = useState<string | null>(null);
  const [avtalArk, setAvtalArk] = useState<AvtalUtkast | null>(null);
  const [serieArk, setSerieArk] = useState<string | null>(null);
  const [nyttVarde, setNyttVarde] = useState({ manad: '', varde: '' });
  const [sparar, setSparar] = useState(false);
  const [arkFel, setArkFel] = useState<string | null>(null);
  const [delar, setDelar] = useState<IndexDel[]>([]);
  const [visaPdf, setVisaPdf] = useState(false);
  const [ackord, setAckord] = useState<{ priser: AckordPris[]; tillagg: AckordTillagg } | null>(null);
  const [visaAckordPdf, setVisaAckordPdf] = useState(false);

  const ladda = useCallback(async () => {
    const [a, v, d] = await Promise.all([
      supabase.from('index_avtal').select('id, namn, kund, serie, enhet, baspris, basmanad, tillagg').eq('aktiv', true).order('namn'),
      supabase.from('index_varde').select('serie, manad, varde').order('manad', { ascending: false }),
      supabase.from('index_del').select('serie, manad, del, varde, andel'),
    ]);
    if (a.error || v.error) { setFel('Prisindex kunde inte läsas. Ladda om sidan.'); setAvtal([]); return; }
    setFel(null);
    setAvtal((a.data || []) as IndexAvtal[]);
    setVarden(((v.data || []) as IndexVarde[]).map(x => ({ ...x, varde: Number(x.varde) })));
    // Uppdelningen är ett tillägg: går den inte att läsa står prisjusteringen ändå, med en rad som säger det.
    setDelar(d.error ? [] : ((d.data || []) as IndexDel[]).map(x => ({ ...x, varde: Number(x.varde), andel: Number(x.andel) })));
  }, []);
  useEffect(() => { ladda(); }, [ladda]);

  // Ackordslistan (slutavverkning) som den gäller nu. Går den inte att läsa visas ingen ackordsdel — timpengen påverkas inte.
  useEffect(() => {
    (async () => {
      const [p, a, t, te, so, ov] = await Promise.all([
        supabase.from('acord_priser').select('medelstam, pris_skordare, pris_skotare, giltig_fran').is('giltig_till', null).order('medelstam'),
        supabase.from('acord_skotningsavstand').select('grundavstand_m, kr_per_100m').is('giltig_till', null).not('grundavstand_m', 'is', null).order('giltig_fran', { ascending: false }).limit(1),
        supabase.from('acord_traktstorlek').select('fran_m3fub, till_m3fub, tillagg_kr_per_m3fub').is('giltig_till', null).order('fran_m3fub'),
        supabase.from('acord_terrang').select('namn, tillagg_kr_per_m3fub').is('giltig_till', null).order('namn'),
        supabase.from('acord_sortiment_tillagg').select('grundantal, kr_per_extra_sortiment').is('giltig_till', null).not('grundantal', 'is', null).order('giltig_fran', { ascending: false }).limit(1),
        supabase.from('acord_ovrigt').select('nyckel, varde').is('giltig_till', null).eq('nyckel', 'massa_3m_tillagg'),
      ]);
      if (p.error || !p.data?.length) { setAckord(null); return; }
      const n = (x: unknown) => (x == null ? null : Number(x));
      setAckord({
        priser: (p.data as AckordPris[]).map(r => ({ ...r, medelstam: Number(r.medelstam), pris_skordare: Number(r.pris_skordare), pris_skotare: Number(r.pris_skotare) })),
        tillagg: {
          avstand: a.data?.[0] ? { grundavstand_m: Number(a.data[0].grundavstand_m), kr_per_100m: Number(a.data[0].kr_per_100m) } : null,
          traktstorlek: (t.data || []).map(r => ({ fran_m3fub: Number(r.fran_m3fub), till_m3fub: n(r.till_m3fub), tillagg_kr_per_m3fub: Number(r.tillagg_kr_per_m3fub) })),
          terrang: (te.data || []).map(r => ({ namn: r.namn as string, tillagg_kr_per_m3fub: Number(r.tillagg_kr_per_m3fub) })),
          sortiment: so.data?.[0] ? { grundantal: Number(so.data[0].grundantal), kr_per_extra_sortiment: Number(so.data[0].kr_per_extra_sortiment) } : null,
          massa3m: n(ov.data?.[0]?.varde),
        },
      });
    })();
  }, []);

  const sparaAvtal = async () => {
    if (!avtalArk) return;
    const baspris = tal(avtalArk.baspris), basmanad = forstaIManad(avtalArk.basmanad), tillagg = tal(avtalArk.tillagg) ?? 0;
    if (!avtalArk.namn.trim() || !(baspris && baspris > 0) || !basmanad || !(tillagg >= 0)) { setArkFel('Fyll i namn, grundpris och basmånad.'); return; }
    setSparar(true); setArkFel(null);
    const rad = { namn: avtalArk.namn.trim(), kund: avtalArk.kund.trim() || null, serie: avtalArk.serie, enhet: avtalArk.enhet, baspris, basmanad, tillagg };
    const { error } = avtalArk.id
      ? await supabase.from('index_avtal').update(rad).eq('id', avtalArk.id)
      : await supabase.from('index_avtal').insert(rad);
    setSparar(false);
    if (error) { setArkFel('Avtalet sparades inte. Försök igen.'); return; }
    setAvtalArk(null); ladda();
  };

  const taBortAvtal = async (id: string) => {
    const { error } = await supabase.from('index_avtal').update({ aktiv: false }).eq('id', id);
    if (error) { setArkFel('Avtalet kunde inte tas bort. Försök igen.'); return; }
    setAvtalArk(null); ladda();
  };

  const sparaVarde = async () => {
    if (!serieArk) return;
    const manad = forstaIManad(nyttVarde.manad), varde = tal(nyttVarde.varde);
    if (!manad || !(varde && varde > 0)) { setArkFel('Fyll i månad och värde.'); return; }
    setSparar(true); setArkFel(null);
    const { error } = await supabase.from('index_varde').upsert({ serie: serieArk, manad, varde }, { onConflict: 'serie,manad' });
    setSparar(false);
    if (error) { setArkFel('Värdet sparades inte. Försök igen.'); return; }
    setNyttVarde({ manad: '', varde: '' }); ladda();
  };

  const stangArk = () => { setAvtalArk(null); setSerieArk(null); setArkFel(null); setNyttVarde({ manad: '', varde: '' }); };
  const knapp = (stil: React.CSSProperties) => (sparar ? { ...stil, ...INAKTIV } : stil);

  return (
    <EkonomiSida>
      <div style={{ padding: `0 ${AVSTAND.sidmarginal}px` }}>
        <h1 style={{ margin: `${AVSTAND.l}px 0 0`, ...TYP.titel, color: FARG.text }}>Prisindex</h1>
        <p style={{ margin: `${AVSTAND.xs}px 0 ${AVSTAND.xl}px`, ...TYP.meta, color: FARG.text2 }}>
          Priset följer Skogsmaskinindex. Skriv in månadens värde, så räknar appen fram det nya priset.
        </p>
        {fel && <p style={{ ...TYP.meta, color: FARG.orange }}>{fel}</p>}
        {avtal === null ? <Laddar /> : (<>
          <Sektion rubrik="Avtal" not="Nytt pris = baspris × (index nu ÷ index basmånaden). Gäller åt båda hållen.">
            {avtal.map(a => {
              const j = justering(a, varden);
              return (
                <Rad key={a.id} titel={a.namn}
                  under={<span style={{ color: j.status === 'ok' ? FARG.text2 : FARG.orange }}>{justeringText(a, j)}</span>}
                  onTryck={() => setAvtalArk({ id: a.id, namn: a.namn, kund: a.kund || '', serie: a.serie, enhet: a.enhet, baspris: String(a.baspris).replace('.', ','), basmanad: a.basmanad, tillagg: String(a.tillagg ?? 0).replace('.', ',') })} />
              );
            })}
            <Rad titel="Lägg till avtal" onTryck={() => setAvtalArk(NYTT_AVTAL)} sista />
          </Sektion>
          {(() => {
            const kanDela = avtal.some(a => justering(a, varden).status === 'ok');
            return (<>
              <button type="button" style={{ ...KNAPP.primar, marginTop: AVSTAND.l, ...(kanDela ? {} : INAKTIV) }} disabled={!kanDela} onClick={() => setVisaPdf(true)}>
                Dela prisjustering
              </button>
              <p style={{ margin: `${AVSTAND.xs}px 0 0`, ...TYP.meta, color: FARG.text2 }}>
                {kanDela ? 'Alla maskiner i ett dokument, med vad som blivit dyrare.' : 'Skriv in indexvärden först.'}
              </p>
            </>);
          })()}

          {ackord && (() => {
            const bas = basmanadFor(ackord.priser);
            const sk = bas ? ackordKvot('T23_skordare', bas, varden) : null, so = bas ? ackordKvot('T23_skotare', bas, varden) : null;
            const lista = sk && so ? nyAckordslista(ackord.priser, sk, so) : null;
            const forsta = lista?.[0], sista = lista?.[lista.length - 1];
            return (<>
              <div style={{ height: AVSTAND.xl }} />
              <Sektion rubrik="Ackord slutavverkning" not="Skördarens och skotarens del följer sitt index. Dieseln ingår i indexet, ingen dieselklausul ovanpå.">
                <Rad titel={forsta && sista ? `${visaTal(forsta.total)} → ${visaTal(forsta.nyTotal)} kr per m³fub` : 'Inget nytt indexvärde än'}
                  under={forsta && sista ? `Medelstam ${visaTal(forsta.medelstam)} · vid ${visaTal(sista.medelstam)}: ${visaTal(sista.total)} → ${visaTal(sista.nyTotal)} kr` : bas ? `Prislistan gäller från ${manadText(bas)}` : undefined}
                  sista />
              </Sektion>
              <button type="button" style={{ ...KNAPP.sekundar, marginTop: AVSTAND.m, ...(lista ? {} : INAKTIV) }} disabled={!lista} onClick={() => setVisaAckordPdf(true)}>
                Dela ackordslista
              </button>
            </>);
          })()}

          <div style={{ height: AVSTAND.xl }} />
          <Sektion rubrik="Indexvärden" not="Ur prenumerationen på transportindex.se. Nytt värde kommer senast den 5:e varje månad.">
            {SERIER.map((s, i) => {
              const senast = varden.find(v => v.serie === s.id);
              return (
                <Rad key={s.id} titel={s.namn} sista={i === SERIER.length - 1}
                  under={senast ? `Senast ${manadText(senast.manad)}` : <span style={{ color: FARG.text3 }}>Inga värden än</span>}
                  hoger={senast ? visaTal(senast.varde) : undefined}
                  onTryck={() => setSerieArk(s.id)} />
              );
            })}
          </Sektion>
        </>)}
      </div>

      {avtalArk && (() => {
        const sparat = avtal?.find(a => a.id === avtalArk.id);
        const j = sparat ? justering(sparat, varden) : null;
        return (
          <Ark rubrik={avtalArk.id ? avtalArk.namn : 'Nytt avtal'} onStang={stangArk}
            fot={<button type="button" style={knapp(KNAPP.primar)} disabled={sparar} onClick={sparaAvtal}>{sparar ? 'Sparar …' : 'Spara'}</button>}>
            {sparat && j?.status === 'ok' && (<>
              <p style={{ margin: `0 0 ${AVSTAND.xs}px`, ...TYP.meta, color: FARG.text2 }}>Nytt pris från {manadText(j.nuManad)}s index</p>
              <p style={{ margin: `0 0 ${AVSTAND.l}px`, ...TYP.tal, ...TNUM, color: FARG.text }}>{visaTal(j.nyttPris)} <span style={{ ...TYP.text, color: FARG.text2 }}>{sparat.enhet}</span></p>
            </>)}
            <Falt etikett="Namn" value={avtalArk.namn} placeholder="t.ex. H8E timpeng" onChange={v => setAvtalArk({ ...avtalArk, namn: v })} autoFocus={!avtalArk.id} />
            <Falt etikett="Kund" value={avtalArk.kund} onChange={v => setAvtalArk({ ...avtalArk, kund: v })} />
            <div style={{ ...TYP.meta, color: FARG.text2, marginBottom: AVSTAND.xs }}>Indexserie</div>
            <div style={{ marginBottom: AVSTAND.l }}>
              <Flikkontroll flikar={[['T23_skordare', 'Skördare'], ['T23_skotare', 'Skotare']] as const}
                aktiv={avtalArk.serie === 'T23_skordare' || avtalArk.serie === 'T23_skotare' ? avtalArk.serie as 'T23_skordare' | 'T23_skotare' : null}
                onVal={id => setAvtalArk({ ...avtalArk, serie: id })} />
              <div style={{ ...TYP.meta, color: FARG.text2, marginTop: AVSTAND.xs }}>{serieNamn(avtalArk.serie)} – med lön, som hela timpriset.</div>
            </div>
            <div style={{ ...TYP.meta, color: FARG.text2, marginBottom: AVSTAND.xs }}>Prisets enhet</div>
            <div style={{ marginBottom: AVSTAND.l }}>
              <Flikkontroll flikar={[['kr per timme', 'Per timme'], ['kr per m³fub', 'Per m³fub']] as const}
                aktiv={avtalArk.enhet === 'kr per timme' || avtalArk.enhet === 'kr per m³fub' ? avtalArk.enhet as 'kr per timme' | 'kr per m³fub' : null}
                onVal={id => setAvtalArk({ ...avtalArk, enhet: id })} />
            </div>
            <Falt etikett="Grundpris" inputMode="decimal" enhet={avtalArk.enhet} value={avtalArk.baspris} onChange={v => setAvtalArk({ ...avtalArk, baspris: v })}
              stod="Priset utan tillägg i basmånaden. Det är det här som räknas upp med indexet." />
            <Falt etikett="Fast tillägg" inputMode="decimal" enhet={avtalArk.enhet} value={avtalArk.tillagg} onChange={v => setAvtalArk({ ...avtalArk, tillagg: v })}
              stod="ForestLink, 10 kr per timme. Räknas inte upp. 0 om maskinen inte har det." />
            <Falt etikett="Basmånad" typ="date" value={avtalArk.basmanad} onChange={v => setAvtalArk({ ...avtalArk, basmanad: v })}
              stod="Månaden då baspriset gällde. Välj vilken dag som helst i månaden." />
            {arkFel && <p style={{ margin: `0 0 ${AVSTAND.m}px`, ...TYP.meta, color: FARG.orange }}>{arkFel}</p>}
            {avtalArk.id && <button type="button" style={KNAPP.destruktiv} onClick={() => taBortAvtal(avtalArk.id!)}>Ta bort avtalet</button>}
          </Ark>
        );
      })()}

      {serieArk && (
        <Ark rubrik={serieNamn(serieArk)} onStang={stangArk}
          fot={<button type="button" style={knapp(KNAPP.primar)} disabled={sparar} onClick={sparaVarde}>{sparar ? 'Sparar …' : 'Spara värdet'}</button>}>
          <Falt etikett="Månad" typ="date" value={nyttVarde.manad} onChange={v => setNyttVarde({ ...nyttVarde, manad: v })} stod="Vilken dag som helst i månaden." />
          <Falt etikett="Indexvärde" inputMode="decimal" value={nyttVarde.varde} onChange={v => setNyttVarde({ ...nyttVarde, varde: v })} />
          {arkFel && <p style={{ margin: `0 0 ${AVSTAND.m}px`, ...TYP.meta, color: FARG.orange }}>{arkFel}</p>}
          <Sektion rubrik="Inskrivna värden">
            {varden.filter(v => v.serie === serieArk).length === 0
              ? <Rad titel="Inga värden än" under="Skriv in basmånaden först, sedan varje ny månad." sista />
              : varden.filter(v => v.serie === serieArk).map((v, i, arr) => (
                <Rad key={v.manad} titel={manadText(v.manad)} hoger={visaTal(v.varde)} sista={i === arr.length - 1}
                  onTryck={() => setNyttVarde({ manad: v.manad, varde: String(v.varde).replace('.', ',') })} />
              ))}
          </Sektion>
        </Ark>
      )}

      {visaAckordPdf && ackord && (() => {
        const bas = basmanadFor(ackord.priser);
        const nu = ['T23_skordare', 'T23_skotare'].map(s => bas ? ackordKvot(s, bas, varden)?.nuManad : undefined).filter(Boolean).sort().pop();
        if (!nu) return null;
        const [ar, m] = nu.split('-').map(Number);
        const giltigFran = `1 ${manadText(`${m === 12 ? ar + 1 : ar}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`)}`;
        const dok = ackordDokument(ackord.priser, ackord.tillagg, varden, delar, giltigFran);
        if (!dok) return null;
        return (
          <PdfForhandsvisning
            skapa={async () => { const { skapaArbetsmiljoPdf } = await import('@/lib/arbetsmiljo/pdf'); return skapaArbetsmiljoPdf(dok); }}
            filnamn={dok.filnamn} titel={dok.titel} onStang={() => setVisaAckordPdf(false)} />
        );
      })()}

      {visaPdf && avtal && (() => {
        const nu = avtal.map(a => justering(a, varden)).filter(j => j.status === 'ok').map(j => (j as { nuManad: string }).nuManad).sort().pop();
        if (!nu) return null;
        const [ar, m] = nu.split('-').map(Number);
        const giltigFran = `1 ${manadText(`${m === 12 ? ar + 1 : ar}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`)}`;
        const dok = prisjusteringAllaDokument(avtal, varden, delar, giltigFran);
        return (
          <PdfForhandsvisning
            skapa={async () => { const { skapaArbetsmiljoPdf } = await import('@/lib/arbetsmiljo/pdf'); return skapaArbetsmiljoPdf(dok); }}
            filnamn={dok.filnamn} titel={dok.titel} onStang={() => setVisaPdf(false)} />
        );
      })()}
    </EkonomiSida>
  );
}
