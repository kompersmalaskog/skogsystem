'use client';

// Info — kalendern överst. Veckoraden syns alltid; ett tryck på månadsnamnet fäller ut hela månaden med veckonummer
// (som iPhones Kalender). En prick under en dag = det finns något den dagen. Tryck på en dag = bara den dagen i listan,
// tryck igen = allt. Reglerna bor i lib/info/kalender.ts; här ritas de bara.

import Ikon from '@/components/design/Ikon';
import { AVSTAND, FARG, IKON, RADIE, TRAFFYTA, TYP, VIKT } from '@/lib/design/tokens';
import { VECKODAG_KORT, arManad, manad, manadRubrik, veckaFor, veckonummer, type KalenderDag } from '@/lib/info/kalender';

const CELL = TRAFFYTA.min; // 44 — fingret träffar i en skakande hytt
const RING = 36;

function Dag({ d, onValj }: { d: KalenderDag | null; onValj: (dag: string) => void }) {
  if (!d) return <span style={{ height: CELL + 8 }} />;
  const fylld = d.vald;
  const farg = fylld ? FARG.bg : d.passerad ? FARG.text3 : d.idag ? FARG.text : d.helg ? FARG.text2 : FARG.text;
  return (
    <button type="button" disabled={d.passerad} onClick={() => onValj(d.dag)} data-kal-dag={d.dag} data-vald={d.vald || undefined} data-idag={d.idag || undefined}
      aria-label={`${d.dag}${d.prick ? ', har något' : ''}`} aria-pressed={d.vald}
      style={{ height: CELL + 8, minWidth: 0, padding: 0, border: 'none', background: 'none', cursor: d.passerad ? 'default' : 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontFamily: 'inherit' }}>
      <span style={{
        width: RING, height: RING, borderRadius: RADIE.cirkel, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: fylld ? FARG.text : 'none', boxShadow: d.idag && !fylld ? `inset 0 0 0 1.5px ${FARG.text2}` : 'none',
        ...TYP.text, fontWeight: d.idag || fylld ? VIKT.fet : VIKT.normal, color: farg, fontVariantNumeric: 'tabular-nums',
      }}>{d.nummer}</span>
      <span style={{ width: 5, height: 5, marginTop: 3, borderRadius: RADIE.cirkel, background: d.prick ? FARG.text2 : 'transparent' }} data-prick={d.prick || undefined} />
    </button>
  );
}

export default function Kalender({ idag, prickar, vald, visadManad, utfalld, onValj, onVaxla, onStega }: {
  idag: string;
  prickar: ReadonlySet<string>;
  vald: string | null;
  /** [år, månadsindex] som visas när månaden är utfälld. */
  visadManad: [number, number];
  utfalld: boolean;
  onValj: (dag: string) => void;
  onVaxla: () => void;
  onStega: (steg: number) => void;
}) {
  const [ar, m] = visadManad;
  const vecka = veckaFor(vald ?? idag, idag, prickar, vald);
  const veckor = utfalld ? manad(ar, m, idag, prickar, vald) : [];
  const rubrik = utfalld ? manadRubrik(ar, m) : `${manadRubrik(...arManad(vald ?? idag))} · vecka ${veckonummer(vald ?? idag)}`;
  const kolumner = utfalld ? `${CELL - 12}px repeat(7, minmax(0, 1fr))` : 'repeat(7, minmax(0, 1fr))';

  return (
    <div data-testid="info-kalender" data-utfalld={utfalld || undefined} style={{ marginBottom: AVSTAND.l }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.xs }}>
        <button type="button" onClick={onVaxla} data-testid="kal-manad" aria-expanded={utfalld}
          style={{ flex: 1, minWidth: 0, minHeight: TRAFFYTA.min, display: 'flex', alignItems: 'center', gap: AVSTAND.xs, padding: 0, border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'inherit', color: FARG.text, textAlign: 'left' }}>
          <span style={{ ...TYP.listtitel }}>{rubrik}</span>
          <Ikon namn={utfalld ? 'expand_less' : 'expand_more'} storlek={IKON.text} farg={FARG.text2} />
        </button>
        {utfalld && (
          <>
            <button type="button" onClick={() => onStega(-1)} aria-label="Månaden före" data-testid="kal-fore"
              style={{ width: TRAFFYTA.min, height: TRAFFYTA.min, border: 'none', background: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Ikon namn="chevron_left" storlek={IKON.rad} farg={FARG.text} />
            </button>
            <button type="button" onClick={() => onStega(1)} aria-label="Månaden efter" data-testid="kal-efter"
              style={{ width: TRAFFYTA.min, height: TRAFFYTA.min, border: 'none', background: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Ikon namn="chevron_right" storlek={IKON.rad} farg={FARG.text} />
            </button>
          </>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: kolumner, textAlign: 'center', marginTop: AVSTAND.xs }}>
        {utfalld && <span style={{ ...TYP.meta, color: FARG.text3 }}>v</span>}
        {VECKODAG_KORT.map((v, i) => <span key={i} style={{ ...TYP.meta, color: FARG.text2 }}>{v}</span>)}
      </div>

      {utfalld ? (
        veckor.map(v => (
          <div key={v.vecka} data-kal-vecka={v.vecka} style={{ display: 'grid', gridTemplateColumns: kolumner, alignItems: 'center' }}>
            <span style={{ ...TYP.meta, color: FARG.text3, fontVariantNumeric: 'tabular-nums', paddingBottom: AVSTAND.s }}>{v.vecka}</span>
            {v.dagar.map((d, i) => <Dag key={i} d={d} onValj={onValj} />)}
          </div>
        ))
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: kolumner }} data-testid="kal-veckorad">
          {vecka.dagar.map((d, i) => <Dag key={i} d={d} onValj={onValj} />)}
        </div>
      )}
    </div>
  );
}

