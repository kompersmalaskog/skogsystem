'use client';

// Skriv i Info: Info eller Att göra, texten, (vem) och när. Det ska gå fortare än att ringa — därför förval överallt:
// Info, idag. Att göra frågar också vem; förvalt är den andra (det är oftast därför man skriver).
// Ingen mikrofonknapp: tangentbordets egen diktering (mikrofonen på iPhone) gör samma sak och fungerar överallt.

import { useId, useState } from 'react';
import Ark from '@/components/design/Ark';
import Falt from '@/components/design/Falt';
import Flikkontroll from '@/components/design/Flikkontroll';
import { AVSTAND, FARG, KNAPP, RADIE, TYP } from '@/lib/design/tokens';
import type { InfoTyp, Person } from '@/lib/info/vy';

type Nar = 'idag' | 'imorgon' | 'valj' | 'inget';

function plusDag(dag: string, n: number): string {
  const [a, m, d] = dag.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

function Rubrik({ children }: { children: string }) {
  return <div style={{ ...TYP.micro, color: FARG.text2, margin: `0 0 ${AVSTAND.s}px ${AVSTAND.xs}px` }}>{children}</div>;
}

export default function SkrivArk({ jagId, personer, idag, andra, startDag = null, onStang, onSkickad }: {
  jagId: string; personer: { id: string; namn: string }[]; idag: string; andra: string;
  /** Vald dag i kalendern: arket börjar på den dagen. */
  startDag?: string | null;
  onStang: () => void; onSkickad: () => void;
}) {
  const textId = useId();
  const ovriga: Person[] = personer.filter(p => p.id !== jagId);
  const [typ, setTyp] = useState<InfoTyp>('info');
  const [text, setText] = useState('');
  const [vem, setVem] = useState<string>(ovriga.length === 1 ? ovriga[0].id : 'alla');
  const [nar, setNar] = useState<Nar>(!startDag || startDag <= idag ? 'idag' : startDag === plusDag(idag, 1) ? 'imorgon' : 'valj');
  const [valdDag, setValdDag] = useState(startDag && startDag > plusDag(idag, 1) ? startDag : plusDag(idag, 2));
  const [skickar, setSkickar] = useState(false);
  const [fel, setFel] = useState<string | null>(null);

  const vemFlikar: [string, string][] = [[jagId, 'Jag'], ...ovriga.map(p => [p.id, p.namn] as [string, string]), ['alla', ovriga.length === 1 ? 'Båda' : 'Alla']];
  const narFlikar: [Nar, string][] = typ === 'info'
    ? [['idag', 'Idag'], ['imorgon', 'Imorgon'], ['valj', 'Välj dag']]
    : [['idag', 'Idag'], ['imorgon', 'Imorgon'], ['valj', 'Välj dag'], ['inget', 'Inget']];

  const dag = nar === 'idag' ? idag : nar === 'imorgon' ? plusDag(idag, 1) : nar === 'valj' ? valdDag : null;
  const kanSkicka = text.trim().length > 0 && !skickar;

  async function skicka() {
    if (!kanSkicka) return;
    setSkickar(true);
    setFel(null);
    try {
      const r = await fetch('/api/info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ typ, text, dag, ansvarig_id: typ === 'att_gora' && vem !== 'alla' ? vem : null }),
      });
      const b = await r.json().catch(() => ({}));
      if (!r.ok || !b.ok) { setFel(b.error || 'Kunde inte skicka. Kontrollera täckningen och försök igen.'); setSkickar(false); return; }
      onSkickad();
    } catch {
      setFel('Kunde inte skicka. Kontrollera täckningen och försök igen.');
      setSkickar(false);
    }
  }

  return (
    <Ark rubrik={`Skriv till ${andra}`} onStang={onStang}
      fot={<>
        <button type="button" onClick={skicka} disabled={!kanSkicka} data-testid="info-skicka"
          style={{ ...KNAPP.primar, opacity: kanSkicka ? 1 : 0.4, cursor: kanSkicka ? 'pointer' : 'default' }}>
          {skickar ? 'Skickar…' : 'Skicka'}
        </button>
        {fel
          ? <p role="alert" style={{ ...TYP.meta, color: FARG.orange, margin: 0, textAlign: 'center' }}>{fel}</p>
          : <p style={{ ...TYP.meta, color: FARG.text2, margin: 0, textAlign: 'center' }}>{andra.charAt(0).toUpperCase() + andra.slice(1)} får en notis direkt. Du ser när det är läst.</p>}
      </>}>
      <div style={{ marginBottom: AVSTAND.xl }}>
        <Flikkontroll flikar={[['info', 'Info'], ['att_gora', 'Att göra']] as const} aktiv={typ}
          onVal={t => { setTyp(t); if (t === 'info' && nar === 'inget') setNar('idag'); }} />
      </div>

      <div style={{ marginBottom: AVSTAND.xl }}>
        <label htmlFor={textId} style={{ display: 'block', ...TYP.micro, color: FARG.text2, margin: `0 0 ${AVSTAND.s}px ${AVSTAND.xs}px` }}>
          {typ === 'info' ? 'Vad ska den andra veta?' : 'Vad ska göras?'}
        </label>
        <textarea id={textId} value={text} onChange={e => setText(e.target.value)} autoFocus rows={3} maxLength={500}
          data-testid="info-text"
          style={{ width: '100%', boxSizing: 'border-box', background: FARG.fyllning, border: 'none', outline: 'none', borderRadius: RADIE.rad, color: FARG.text, ...TYP.text, fontFamily: 'inherit', padding: `${AVSTAND.m}px ${AVSTAND.l}px`, resize: 'none', colorScheme: 'dark' }} />
      </div>

      {typ === 'att_gora' && (
        <div style={{ marginBottom: AVSTAND.xl }}>
          <Rubrik>Vem ska göra det?</Rubrik>
          <Flikkontroll flikar={vemFlikar} aktiv={vem} onVal={setVem} />
        </div>
      )}

      <div style={{ marginBottom: AVSTAND.l }}>
        <Rubrik>När?</Rubrik>
        <Flikkontroll flikar={narFlikar} aktiv={nar} onVal={setNar} />
      </div>
      {nar === 'valj' && (
        <Falt etikett="Dag" typ="date" value={valdDag} onChange={v => setValdDag(v && v >= idag ? v : idag)} name="dag" />
      )}
    </Ark>
  );
}
