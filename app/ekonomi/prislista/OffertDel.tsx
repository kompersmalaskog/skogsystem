'use client';

// Offerter vid maskinbyte, i maskinens ark i Prislistan (Martin 2026-12-13).
// Varje offert räknar fram värdeminskningen: (nypris − inbyte) / inbytets
// timmar. Appen FÖRESLÅR — "Använd 313 kr" fyller bara i fältet ovanför,
// och arkets vanliga Spara skriver till dim_maskin. Offerten själv (siffror +
// PDF) sparas direkt när man trycker Spara offerten. Bara admin (RLS).

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import Falt from '@/components/design/Falt';
import { vardeminskningUrOffert, offertGrund, type MaskinOffert } from '@/lib/ekonomi/offertVardeminskning';
import { FARG, TYP, TNUM, AVSTAND, KNAPP, TRAFFYTA, VIKT, INAKTIV } from '@/lib/design/tokens';

const BUCKET = 'maskin-offert';
const datum = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Utan datum');
const tal = (s: string) => { const x = s.replace(/\s/g, '').replace(',', '.'); return x === '' ? null : Number(x); };

type Utkast = { offert_datum: string; leverantor: string; nypris: string; inbyte_namn: string; inbytespris: string; inbyte_timmar: string; fil: File | null };
const TOMT: Utkast = { offert_datum: '', leverantor: '', nypris: '', inbyte_namn: '', inbytespris: '', inbyte_timmar: '', fil: null };

export default function OffertDel({ maskinId, vardeNu, onAnvand }: { maskinId: string; vardeNu: number | ''; onAnvand: (v: number) => void }) {
  const [offerter, setOfferter] = useState<MaskinOffert[] | null>(null);
  const [fel, setFel] = useState<string | null>(null);
  const [utkast, setUtkast] = useState<Utkast | null>(null);
  const [sparar, setSparar] = useState(false);

  const ladda = useCallback(async () => {
    const { data, error } = await supabase.from('maskin_offert')
      .select('id, maskin_id, offert_datum, leverantor, nypris, inbyte_namn, inbytespris, inbyte_timmar, pdf_path, kommentar')
      .eq('maskin_id', maskinId).order('offert_datum', { ascending: false, nullsFirst: false });
    if (error) { setFel('Offerterna kunde inte läsas.'); setOfferter([]); return; }
    setFel(null); setOfferter((data || []) as MaskinOffert[]);
  }, [maskinId]);
  useEffect(() => { ladda(); }, [ladda]);

  const laddaUppPdf = async (id: string, fil: File): Promise<boolean> => {
    const path = `${maskinId}/${id}.pdf`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, fil, { contentType: 'application/pdf', upsert: false });
    if (error) return false;
    const { error: e2 } = await supabase.from('maskin_offert').update({ pdf_path: path }).eq('id', id);
    return !e2;
  };

  const visaPdf = async (path: string) => {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 300);
    if (error || !data?.signedUrl) { setFel('Offerten kunde inte öppnas. Försök igen.'); return; }
    window.open(data.signedUrl, '_blank', 'noopener');
  };

  const sparaUtkast = async () => {
    if (!utkast) return;
    const nypris = tal(utkast.nypris);
    if (!(nypris && nypris > 0)) { setFel('Fyll i nypriset.'); return; }
    setSparar(true); setFel(null);
    const { data, error } = await supabase.from('maskin_offert').insert({
      maskin_id: maskinId,
      offert_datum: utkast.offert_datum || null,
      leverantor: utkast.leverantor.trim() || null,
      nypris,
      inbyte_namn: utkast.inbyte_namn.trim() || null,
      inbytespris: tal(utkast.inbytespris) ?? 0,
      inbyte_timmar: tal(utkast.inbyte_timmar),
    }).select('id').single();
    if (error || !data) { setSparar(false); setFel('Offerten sparades inte. Försök igen.'); return; }
    if (utkast.fil && !(await laddaUppPdf(data.id, utkast.fil))) setFel('Siffrorna sparades, men PDF:en kom inte upp. Ladda upp den igen på offerten.');
    setSparar(false); setUtkast(null); ladda();
  };

  const utkastVarde = utkast ? vardeminskningUrOffert({ nypris: tal(utkast.nypris), inbytespris: tal(utkast.inbytespris), inbyte_timmar: tal(utkast.inbyte_timmar) }) : null;

  return (
    <div style={{ marginBottom: AVSTAND.l }}>
      <div style={{ ...TYP.micro, color: FARG.text2, marginBottom: AVSTAND.s }}>Räkna från offert</div>
      {offerter === null && <p style={{ margin: 0, ...TYP.meta, color: FARG.text2 }}>Läser offerterna …</p>}
      {offerter?.length === 0 && !utkast && (
        <p style={{ margin: `0 0 ${AVSTAND.s}px`, ...TYP.meta, color: FARG.text2 }}>Ingen offert än. Lägg in den när ni byter maskin, så räknar appen fram värdeminskningen.</p>
      )}
      {offerter?.map(o => {
        const v = vardeminskningUrOffert(o);
        return (
          <div key={o.id} style={{ padding: `${AVSTAND.m}px 0`, borderTop: `1px solid ${FARG.linje}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: AVSTAND.m, ...TYP.text, color: FARG.text }}>
              <span>{o.leverantor || 'Offert'} · {datum(o.offert_datum)}</span>
              <span style={{ ...TNUM, fontWeight: VIKT.halvfet }}>{v == null ? '–' : `${v} kr`}</span>
            </div>
            <div style={{ ...TYP.meta, color: FARG.text2 }}>{offertGrund(o)}{o.inbyte_namn ? ` · inbyte ${o.inbyte_namn}` : ''}</div>
            {v == null && <div style={{ ...TYP.meta, color: FARG.orange }}>Inbytets timmar saknas – inget tal att räkna fram.</div>}
            <div style={{ display: 'flex', gap: AVSTAND.s, flexWrap: 'wrap', marginTop: AVSTAND.s }}>
              {v != null && v !== vardeNu && (
                <button type="button" style={KNAPP.sekundar} onClick={() => onAnvand(v)}>Använd {v} kr</button>
              )}
              {v != null && v === vardeNu && <span style={{ ...TYP.meta, color: FARG.text2, alignSelf: 'center' }}>Används nu</span>}
              {o.pdf_path
                ? <button type="button" style={KNAPP.lank} onClick={() => visaPdf(o.pdf_path!)}>Visa offerten</button>
                : (
                  <label style={{ ...KNAPP.lank, display: 'inline-flex', alignItems: 'center', minHeight: TRAFFYTA.min, cursor: 'pointer' }}>
                    Ladda upp offerten (PDF)
                    <input type="file" accept="application/pdf" style={{ display: 'none' }}
                      onChange={async e => { const f = e.target.files?.[0]; if (!f) return; if (!(await laddaUppPdf(o.id, f))) setFel('PDF:en kom inte upp. Försök igen.'); ladda(); }} />
                  </label>
                )}
            </div>
          </div>
        );
      })}

      {utkast ? (
        <div style={{ paddingTop: AVSTAND.m, borderTop: `1px solid ${FARG.linje}` }}>
          <Falt etikett="Nypris" inputMode="decimal" enhet="kr" value={utkast.nypris} onChange={v => setUtkast({ ...utkast, nypris: v })} autoFocus />
          <Falt etikett="Inbytespris" inputMode="decimal" enhet="kr" value={utkast.inbytespris} onChange={v => setUtkast({ ...utkast, inbytespris: v })} />
          <Falt etikett="Inbytets timmar" inputMode="decimal" enhet="timmar" value={utkast.inbyte_timmar} onChange={v => setUtkast({ ...utkast, inbyte_timmar: v })}
            stod={utkastVarde != null ? `Blir ${utkastVarde} kr per G15-timme.` : 'Timmarna på maskinen ni byter in.'} />
          <Falt etikett="Inbytet (valfritt)" value={utkast.inbyte_namn} placeholder="t.ex. Rottne H8-E 2023" onChange={v => setUtkast({ ...utkast, inbyte_namn: v })} />
          <Falt etikett="Säljare (valfritt)" value={utkast.leverantor} onChange={v => setUtkast({ ...utkast, leverantor: v })} />
          <Falt etikett="Offertens datum (valfritt)" typ="date" value={utkast.offert_datum} onChange={v => setUtkast({ ...utkast, offert_datum: v })} />
          <label style={{ ...KNAPP.lank, display: 'inline-flex', alignItems: 'center', minHeight: TRAFFYTA.min, cursor: 'pointer', marginBottom: AVSTAND.m }}>
            {utkast.fil ? utkast.fil.name : 'Bifoga offerten (PDF)'}
            <input type="file" accept="application/pdf" style={{ display: 'none' }} onChange={e => setUtkast({ ...utkast, fil: e.target.files?.[0] || null })} />
          </label>
          <div style={{ display: 'flex', gap: AVSTAND.s }}>
            <button type="button" style={sparar ? { ...KNAPP.sekundar, ...INAKTIV } : KNAPP.sekundar} disabled={sparar} onClick={sparaUtkast}>{sparar ? 'Sparar …' : 'Spara offerten'}</button>
            <button type="button" style={KNAPP.lank} onClick={() => setUtkast(null)}>Avbryt</button>
          </div>
        </div>
      ) : (
        <button type="button" style={{ ...KNAPP.lank, marginTop: AVSTAND.xs }} onClick={() => setUtkast(TOMT)}>Lägg till offert</button>
      )}
      {fel && <p style={{ margin: `${AVSTAND.s}px 0 0`, ...TYP.meta, color: FARG.orange }}>{fel}</p>}
    </div>
  );
}
