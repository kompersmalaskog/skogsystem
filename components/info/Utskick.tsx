'use client';

// Info › Till förarna — admins sida. Skriv ett besked till alla (eller skördare/skotare), och se vem som tryckt
// Uppfattat. "5 av 7 har sett" på raden; ett tryck öppnar vilka som inte sett, med Ring och Påminn.

import { useId, useState } from 'react';
import Ark from '@/components/design/Ark';
import Flikkontroll from '@/components/design/Flikkontroll';
import { AVSTAND, FARG, KNAPP, RAD, RADIE, TRAFFYTA, TYP } from '@/lib/design/tokens';
import { GRUPPER, gruppText, type Grupp, type UtskickVy } from '@/lib/info/utskick';

export function UtskickSkrivArk({ antal, onStang, onSkickad }: {
  antal: Record<Grupp, number>; onStang: () => void; onSkickad: () => void;
}) {
  const textId = useId();
  const [grupp, setGrupp] = useState<Grupp>('alla');
  const [text, setText] = useState('');
  const [skickar, setSkickar] = useState(false);
  const [fel, setFel] = useState<string | null>(null);
  const kanSkicka = text.trim().length > 0 && antal[grupp] > 0 && !skickar;

  async function skicka() {
    if (!kanSkicka) return;
    setSkickar(true);
    setFel(null);
    try {
      const r = await fetch('/api/info/utskick', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, grupp }) });
      const b = await r.json().catch(() => ({}));
      if (!r.ok || !b.ok) { setFel(b.error || 'Kunde inte skicka. Försök igen.'); setSkickar(false); return; }
      onSkickad();
    } catch {
      setFel('Ingen kontakt. Kontrollera täckningen och försök igen.');
      setSkickar(false);
    }
  }

  return (
    <Ark rubrik="Till förarna" onStang={onStang}
      fot={<>
        <button type="button" onClick={skicka} disabled={!kanSkicka} data-testid="utskick-skicka"
          style={{ ...KNAPP.primar, opacity: kanSkicka ? 1 : 0.4, cursor: kanSkicka ? 'pointer' : 'default' }}>
          {skickar ? 'Skickar…' : 'Skicka'}
        </button>
        {fel
          ? <p role="alert" style={{ ...TYP.meta, color: FARG.orange, margin: 0, textAlign: 'center' }}>{fel}</p>
          : <p data-testid="utskick-antal" style={{ ...TYP.meta, color: FARG.text2, margin: 0, textAlign: 'center' }}>{gruppText(grupp, antal[grupp])}</p>}
      </>}>
      <div style={{ marginBottom: AVSTAND.xl }}>
        <Flikkontroll flikar={GRUPPER} aktiv={grupp} onVal={setGrupp} />
      </div>
      <label htmlFor={textId} style={{ display: 'block', ...TYP.micro, color: FARG.text2, margin: `0 0 ${AVSTAND.s}px ${AVSTAND.xs}px` }}>
        Vad ska alla veta?
      </label>
      <textarea id={textId} value={text} onChange={e => setText(e.target.value)} autoFocus rows={4} maxLength={500} data-testid="utskick-text"
        style={{ width: '100%', boxSizing: 'border-box', background: FARG.fyllning, border: 'none', outline: 'none', borderRadius: RADIE.rad, color: FARG.text, ...TYP.text, fontFamily: 'inherit', padding: `${AVSTAND.m}px ${AVSTAND.l}px`, resize: 'none', colorScheme: 'dark', marginBottom: AVSTAND.l }} />
      <p style={{ ...TYP.meta, color: FARG.text2, margin: 0 }}>Det ligger överst i appen hos var och en tills de tryckt Uppfattat.</p>
    </Ark>
  );
}

export function UtskickDetaljArk({ u, onStang, onAndrad }: { u: UtskickVy; onStang: () => void; onAndrad: () => void }) {
  const [paminda, setPaminda] = useState<Set<string>>(new Set());
  const [fraga, setFraga] = useState(false);

  async function paminn(id: string) {
    setPaminda(s => new Set(s).add(id));
    await fetch(`/api/info/utskick/${u.id}/paminn`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ medarbetare_id: id }) }).catch(() => undefined);
    onAndrad();
  }

  async function taBort() {
    await fetch(`/api/info/utskick/${u.id}`, { method: 'DELETE' }).catch(() => undefined);
    onStang();
    onAndrad();
  }

  const lista = { background: FARG.upphojt, borderRadius: RADIE.kort, padding: `0 ${AVSTAND.l}px`, marginBottom: AVSTAND.xl } as const;

  return (
    <Ark rubrik="Till förarna" stang="Klar" onStang={onStang}>
      <p style={{ ...TYP.text, margin: `${AVSTAND.s}px 0 ${AVSTAND.xs}px`, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{u.titel}</p>
      <p style={{ ...TYP.meta, color: u.alla ? FARG.gron : FARG.orange, margin: `0 0 ${AVSTAND.xl}px` }}>{u.under}</p>

      {u.inteSett.length > 0 && (
        <>
          <div style={{ ...TYP.micro, color: FARG.text2, margin: `0 0 ${AVSTAND.s}px ${AVSTAND.xs}px` }}>Har inte sett</div>
          <div style={lista} data-testid="utskick-inte-sett">
            {u.inteSett.map((p, i) => {
              const pamind = paminda.has(p.id);
              return (
                <div key={p.id} style={{ ...RAD, borderBottom: i === u.inteSett.length - 1 ? 'none' : RAD.borderBottom, padding: `${AVSTAND.s}px 0`, gap: AVSTAND.s }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', ...TYP.listtitel }}>{p.namn}</span>
                    {p.ingenNotis
                      ? <span style={{ display: 'block', ...TYP.meta, color: FARG.orange }} data-testid={`utskick-ingen-notis-${p.id}`}>Får ingen notis{p.telefon ? ' – ring' : ''}</span>
                      : (pamind || p.paminnd) && <span style={{ display: 'block', ...TYP.meta, color: FARG.text2 }}>Påmind {pamind ? 'nu' : p.paminnd}</span>}
                  </span>
                  {p.telefon && (
                    <a href={`tel:${p.telefon.replace(/\s/g, '')}`} style={{ ...KNAPP.lank, minHeight: TRAFFYTA.min, display: 'flex', alignItems: 'center', textDecoration: 'none' }}>Ring</a>
                  )}
                  {!p.ingenNotis && (
                    <button type="button" onClick={() => paminn(p.id)} disabled={pamind} data-testid={`utskick-paminn-${p.id}`}
                      style={{ ...KNAPP.lank, minHeight: TRAFFYTA.min, opacity: pamind ? 0.4 : 1 }}>Påminn</button>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {u.sett.length > 0 && (
        <>
          <div style={{ ...TYP.micro, color: FARG.text2, margin: `0 0 ${AVSTAND.s}px ${AVSTAND.xs}px` }}>Har sett</div>
          <div style={lista}>
            {u.sett.map((p, i) => (
              <div key={p.id} style={{ ...RAD, borderBottom: i === u.sett.length - 1 ? 'none' : RAD.borderBottom, padding: `${AVSTAND.m}px 0` }}>
                <span style={{ flex: 1, ...TYP.listtitel }}>{p.namn}</span>
                <span style={{ ...TYP.meta, color: FARG.text2 }}>{p.tid}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {u.kanTaBort && (fraga ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s }}>
          <p style={{ ...TYP.meta, color: FARG.text2, margin: 0 }}>Beskedet försvinner hos alla.</p>
          <button type="button" onClick={taBort} style={{ ...KNAPP.sekundar, color: FARG.rod }}>Ta bort</button>
          <button type="button" onClick={() => setFraga(false)} style={KNAPP.sekundar}>Behåll</button>
        </div>
      ) : (
        <button type="button" onClick={() => setFraga(true)} style={{ ...KNAPP.sekundar, color: FARG.rod }}>Ta bort</button>
      ))}
    </Ark>
  );
}
