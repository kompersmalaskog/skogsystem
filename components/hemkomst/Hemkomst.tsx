'use client';

// Säker hemkomst (2026-12-08): EN fråga — "Är alla hemma?". Klockappen (klocka/) startar och avslutar passen; den här sidan
// visar dem och kopplar klockan. Reglerna: lib/hemkomst/regler.ts. Larmet skickas av servern (lib/hemkomst/larm.ts).
//
// Överst det som brinner: ett pass som larmat, med Ring som enda knapp. Sedan "Ute nu". Sist "Din klocka" (koppla).
// Läser om var 30:e sekund medan sidan är öppen.

import { useCallback, useEffect, useState } from 'react';
import { AVSTAND, FARG, KNAPP, KORT, TNUM, TYP, VY_ROT, designCss, kolumnRot } from '@/lib/design/tokens';
import Sektion from '@/components/design/Sektion';
import Rad from '@/components/design/Rad';
import { fornamnAv, kartLank, klockslag, type Lage } from '@/lib/hemkomst/regler';

type PassVy = {
  id: string; namn: string | null; telefon: string | null; ar_jag: boolean; lage: Lage;
  kalla: 'manuell' | 'maskin'; kontroll_orsak: 'borta' | 'riskjobb' | 'motorsag' | null; kontroll_start: string | null; antal_fragor: number;
  startad_tid: string; hem_senast: string; avslutad_tid: string | null;
  senaste_lat: number | null; senaste_lng: number | null; senaste_pos_tid: string | null; senast_hord_tid: string;
};

type Las = { typ: 'laser' } | { typ: 'fel' } | { typ: 'klar'; serAlla: boolean; pass: PassVy[] };

const LAS_OM_MS = 30_000;

/** Läget i ord. Färgen förstärker bara ordet. */
function lageOrd(p: PassVy): { text: string; farg: string } {
  if (p.lage === 'hemma') return { text: `Hemma ${klockslag(p.avslutad_tid ?? p.hem_senast)}`, farg: FARG.text2 };
  if (p.lage === 'larm') return { text: 'Larm', farg: FARG.rod };
  if (p.lage === 'sen') return { text: 'Sen', farg: FARG.orange };
  if (p.kontroll_orsak === 'motorsag') return { text: 'Motorsåg', farg: FARG.text };
  if (p.kontroll_orsak === 'riskjobb') return { text: 'Farligt jobb', farg: FARG.text };
  if (p.kontroll_orsak === 'borta') return { text: 'Från maskinen', farg: FARG.text };
  return { text: p.kalla === 'maskin' ? 'I maskinen' : 'Ute', farg: FARG.text };
}

/** Raden under namnet: sedan när det som pågår pågått, annars Hem senast. */
function underText(p: PassVy): string {
  const bas = p.kontroll_orsak && p.kontroll_start ? `Sedan ${klockslag(p.kontroll_start)}` : `Hem senast ${klockslag(p.hem_senast)}`;
  // Antalet frågor syns, så att det märks om klockan blir tjatig (Martin 2026-12-08).
  return p.antal_fragor > 0 ? `${bas} · ${p.antal_fragor} ${p.antal_fragor === 1 ? 'fråga' : 'frågor'}` : bas;
}

const telLank = (nr: string) => `tel:${nr.replace(/[^\d+]/g, '')}`;

export default function Hemkomst() {
  const [las, setLas] = useState<Las>({ typ: 'laser' });
  const [kod, setKod] = useState<{ kod: string; giltig_till: string } | { fel: string } | null>(null);

  const hamta = useCallback(async () => {
    try {
      const pass = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('pass') : null;
      const r = await fetch(`/api/hemkomst/oversikt${pass ? `?pass=${encodeURIComponent(pass)}` : ''}`, { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok || !j.ok) { setLas(l => (l.typ === 'klar' ? l : { typ: 'fel' })); return; }
      setLas({ typ: 'klar', serAlla: !!j.ser_alla, pass: j.pass as PassVy[] });
    } catch {
      setLas(l => (l.typ === 'klar' ? l : { typ: 'fel' }));
    }
  }, []);

  useEffect(() => {
    hamta();
    const t = setInterval(hamta, LAS_OM_MS);
    return () => clearInterval(t);
  }, [hamta]);

  const kopplaKlockan = async () => {
    setKod(null);
    try {
      const r = await fetch('/api/hemkomst/kod', { method: 'POST' });
      const j = await r.json();
      setKod(r.ok && j.ok ? { kod: j.kod, giltig_till: j.giltig_till } : { fel: j.error ?? 'Det gick inte att ta fram en kod. Försök igen.' });
    } catch {
      setKod({ fel: 'Ingen täckning. Försök igen när du har nät.' });
    }
  };

  const pass = las.typ === 'klar' ? las.pass : [];
  const larm = pass.filter(p => p.lage === 'larm');
  const ovriga = pass.filter(p => p.lage !== 'larm');

  return (
    <main style={{ ...VY_ROT, paddingTop: AVSTAND.xl, paddingBottom: AVSTAND.xxl }}>
      <style>{designCss}</style>
      <div style={kolumnRot('smal')}>
        <h1 style={{ ...TYP.titel, margin: `0 0 ${AVSTAND.xl}px` }}>
          {las.typ === 'klar' && larm.length > 0 ? `${larm.length === 1 ? fornamnAv(larm[0].namn) + ' har' : larm.length + ' har'} inte kommit hem` : 'Säker hemkomst'}
        </h1>

        {larm.map(p => (
          <section key={p.id} aria-label="Larm" style={{ ...KORT, border: `2px solid ${FARG.rod}`, marginBottom: AVSTAND.xl }}>
            <div style={{ ...TYP.rubrik, color: FARG.rod, marginBottom: AVSTAND.s }}>Larm · {fornamnAv(p.namn)}</div>
            <p style={{ ...TYP.text, margin: `0 0 ${AVSTAND.l}px` }}>
              {p.kontroll_orsak && p.kontroll_start
                ? <>{p.kontroll_orsak === 'motorsag' ? 'Började köra motorsåg' : p.kontroll_orsak === 'riskjobb' ? 'Började ett farligt jobb' : 'Gick från maskinen'} <span style={TNUM}>{klockslag(p.kontroll_start)}</span> och svarar inte.{' '}</>
                : <>Skulle vara hemma <span style={TNUM}>{klockslag(p.hem_senast)}</span> och har inte svarat.{' '}</>}
              {p.senaste_pos_tid ? <>Senast sedd <span style={TNUM}>{klockslag(p.senaste_pos_tid)}</span>.</> : 'Klockan har inte skickat någon position.'}
            </p>
            {p.telefon
              ? <a href={telLank(p.telefon)} style={{ ...KNAPP.primar, textDecoration: 'none' }}>Ring {fornamnAv(p.namn)}</a>
              : <p style={{ ...TYP.meta, color: FARG.text2, margin: 0 }}>Inget telefonnummer i Skogsystem. Lägg in det under Medarbetare.</p>}
            {p.senaste_lat != null && p.senaste_lng != null && (
              <a href={kartLank(p.senaste_lat, p.senaste_lng)} style={{ ...KNAPP.lank, marginTop: AVSTAND.s, textDecoration: 'none' }}>Visa var {fornamnAv(p.namn)} senast var</a>
            )}
          </section>
        ))}

        <Sektion rubrik={las.typ === 'klar' && !las.serAlla ? 'Ditt pass' : 'Ute nu'}
          not={las.typ === 'klar' && las.serAlla ? 'Larmet går till alla admin och de extra mottagarna när någon inte svarar på Allt bra? eller inte är hemma 15 minuter efter Hem senast.' : undefined}>
          {las.typ === 'laser' && <Rad titel="Läser vilka som är ute …" sista />}
          {las.typ === 'fel' && <Rad titel="Kunde inte läsas" under="Kontrollera täckningen. Sidan försöker igen av sig själv." sista />}
          {las.typ === 'klar' && ovriga.length === 0 && (
            <Rad titel={larm.length ? 'Inga andra är ute' : 'Ingen är ute just nu'}
              under="När en maskin börjar köra, eller någon trycker Jag går ut på klockan, syns föraren här." sista />
          )}
          {ovriga.map((p, i) => {
            const o = lageOrd(p);
            return (
              <Rad key={p.id} sista={i === ovriga.length - 1} dampad={p.lage === 'hemma'}
                titel={p.ar_jag ? 'Du' : (p.namn ?? 'Okänd')}
                under={<span style={TNUM}>{underText(p)}</span>}
                hoger={<span style={{ color: o.farg }}>{o.text}</span>}
                href={p.telefon && !p.ar_jag ? telLank(p.telefon) : undefined} />
            );
          })}
        </Sektion>

        <Sektion rubrik="Din klocka">
          {kod && 'kod' in kod ? (
            <div style={{ padding: `${AVSTAND.l}px 0` }}>
              <div style={{ ...TYP.tal, letterSpacing: '0.2em', textAlign: 'center' }}>{kod.kod.slice(0, 3)} {kod.kod.slice(3)}</div>
              <p style={{ ...TYP.meta, color: FARG.text2, textAlign: 'center', margin: `${AVSTAND.s}px 0 0` }}>
                Skriv siffrorna på klockan. Gäller till <span style={TNUM}>{klockslag(kod.giltig_till)}</span>.
              </p>
            </div>
          ) : (
            <div style={{ padding: `${AVSTAND.m}px 0` }}>
              {kod && 'fel' in kod && <p style={{ ...TYP.meta, color: FARG.orange, margin: `0 0 ${AVSTAND.s}px` }}>{kod.fel}</p>}
              <button type="button" onClick={kopplaKlockan} style={KNAPP.sekundar}>Koppla klockan</button>
            </div>
          )}
        </Sektion>
      </div>
    </main>
  );
}
