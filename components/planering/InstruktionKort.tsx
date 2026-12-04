'use client';

// INSTRUKTIONER TILL FÖRAREN (maskinläget): kortet som kommer när maskinen kör in i ett område med kommentarer, och listan "Instruktioner på trakten" i genomgången.
// Samma plats som larmkortet (fast, högst upp) och samma "✓ Uppfattat" som larmet — en knapp för allt på kortet, ingen ljudsignal, kortet står kvar tills Uppfattat.
// Reglerna (vad som visas, vad som är sett) ligger i lib/instruktioner; här är bara utseendet.

import React from 'react';
import { AVSTAND, FARG, KNAPP, RADIE, TYP, designCss } from '@/lib/design/tokens';
import { type Instruktion, type InstruktionKortData, type InstruktionerPaTrakten } from '@/lib/instruktioner/instruktioner';
import { Huvud, Rubrik } from './infoDelar';
import { KommentarVisning } from './KommentarRuta';
import { YtaBricka } from './YtaRad';
import { SETT_KNAPP_MIN_PX } from './LarmKort';

/** Minsta höjd på Uppfattat-knappen: tummen i en skakande hytt, ofta med handske. EN källa med larmets knapp (SETT_KNAPP_MIN_PX), så samma sak ser likadan ut överallt. */
export const INSTRUKTION_SETT_MIN_PX = SETT_KNAPP_MIN_PX;
/** Grindkortets höjd (ikonen 52 px + padding): instruktionskortet ligger under det när båda visas. */
export const GRIND_KORT_HOJD_PX = 52 + 2 * AVSTAND.m;

/**
 * En kommentar i egen ruta: SAMMA komponent som kartkortet (KommentarRuta + KommentarPunkter, 19 px, ljusare ruta, källan överst). Vidas text får blå "Vida · traktdirektiv", egna
 * "Namn · tid" eller "Äldre kommentar". `sedd` dämpar den (listan i genomgången). Vidas traktdirektiv delas vid meningsslut (`meningar`), allt annat bara på radbrytning.
 */
export function InstruktionRuta({ i, sedd = false }: { i: Instruktion; sedd?: boolean }) {
  return (
    <div data-testid="instruktion-ruta" data-kalla={i.kalla} data-sedd={sedd ? 'ja' : 'nej'} style={{ opacity: sedd ? 0.6 : 1 }}>
      <KommentarVisning vida={i.kalla === 'vida'} forfattare={i.forfattare} etikett={i.etikett} vantar={i.vantar} text={i.text} viktigt={i.viktigt} meningar={!!i.meningar} />
    </div>
  );
}

/** Den stora "✓ Uppfattat"-knappen (hette Sett till 2026-12-04) — samma form, storlek och ikon som larmets. Beteendet är oförändrat. */
export function SettKnapp({ onSett, testid = 'instruktion-sett', etikett = 'Uppfattat' }: { onSett: () => void; testid?: string; etikett?: string }) {
  return (
    <button
      type="button"
      data-testid={testid}
      onClick={() => { if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(8); onSett(); }}
      className="press-dim"
      style={{
        width: '100%', minHeight: INSTRUKTION_SETT_MIN_PX, boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: AVSTAND.s, padding: `0 ${AVSTAND.l}px`,
        border: 'none', borderRadius: RADIE.knapp, background: FARG.text, color: FARG.bg, fontFamily: 'inherit', cursor: 'pointer', touchAction: 'manipulation', ...TYP.rubrik,
      }}
    >
      <span aria-hidden="true" className="material-symbols-outlined" style={{ fontSize: TYP.titel.fontSize }}>check</span>
      <span>{etikett}</span>
    </button>
  );
}

/**
 * KORTET VID INKÖRNING. Fast högst upp, där larmkortet sitter (larmet går först — sidan visar inte det här medan ett larm visas). Ingen ljudsignal.
 * Kortet scrollar inom sig själv när det är långt; Sett-knappen står fast längst ner i kortet.
 * Rubriken är ytans namn som på kartan och i listan: brickan ("Hänsyn 1") + typen ("Kant mot vatten"). `utanSett` = påminnelsens hela instruktion (tryck på pillen/brickan): ingen Sett,
 * i stället "Stäng" — den är redan sedd.
 */
export function InstruktionKortVy({ kort, top, onSett, utanSett }: { kort: InstruktionKortData; top: string; onSett?: () => void; utanSett?: { onStang: () => void } }) {
  return (
    <div style={{ position: 'fixed', left: AVSTAND.m, right: AVSTAND.m, top, zIndex: 620, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
      <style>{designCss}</style>
      <div
        role="status"
        data-testid="instruktion-kort"
        style={{
          width: '100%', maxWidth: 560, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: AVSTAND.m, padding: `${AVSTAND.m}px ${AVSTAND.m}px ${AVSTAND.m}px ${AVSTAND.l}px`,
          maxHeight: `calc(100dvh - ${top} - ${AVSTAND.xxl * 3}px)`, background: FARG.kort, border: `1px solid ${FARG.linje}`, borderRadius: RADIE.sheet, color: FARG.text, pointerEvents: 'auto',
          boxShadow: '0 16px 50px rgba(0,0,0,0.7)',
        }}
      >
        <div style={{ flexShrink: 0, paddingRight: AVSTAND.s }}>
          {kort.bricka ? (
            <div data-testid="instruktion-rubrik" aria-label={kort.typ ? `${kort.bricka} · ${kort.typ}` : kort.bricka} style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.s, minWidth: 0 }}>
              <YtaBricka bricka={kort.bricka} grupp={kort.brickaGrupp ?? 'ovrigt'} testid="instruktion-bricka" />
              {kort.typ && <span data-testid="instruktion-typ" style={{ ...TYP.rubrik, minWidth: 0, overflowWrap: 'anywhere' }}>{kort.typ}</span>}
            </div>
          ) : <div data-testid="instruktion-rubrik" style={{ ...TYP.rubrik, overflowWrap: 'anywhere' }}>{kort.namn}</div>}
          <div data-testid="instruktion-under" style={{ ...TYP.text, color: FARG.text2 }}>{kort.avlagg ? 'Du är vid avlägget' : utanSett ? 'Du är i området' : 'Du kör in i området nu'}</div>
        </div>
        <div style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch', display: 'flex', flexDirection: 'column', gap: AVSTAND.s, paddingRight: AVSTAND.s }}>
          {kort.instruktioner.map((i) => <InstruktionRuta key={i.ref} i={i} />)}
        </div>
        <div style={{ flexShrink: 0, paddingRight: AVSTAND.s }}>
          {utanSett
            ? <button type="button" data-testid="instruktion-stang" onClick={utanSett.onStang} className="press-scale" style={{ ...KNAPP.sekundar, width: '100%', minHeight: INSTRUKTION_SETT_MIN_PX, cursor: 'pointer', fontFamily: 'inherit', touchAction: 'manipulation' }}>Stäng</button>
            : <SettKnapp onSett={onSett ?? (() => {})} />}
          {kort.fler > 0 && <div data-testid="instruktion-fler" style={{ ...TYP.meta, color: FARG.text2, textAlign: 'center', marginTop: AVSTAND.xs }}>+{kort.fler} {kort.fler === 1 ? 'område' : 'områden'} till väntar</div>}
        </div>
      </div>
    </div>
  );
}

/** Raden "Instruktioner på trakten (N) ›" i genomgången (ObjektKort): antalet, och hur många som är nya. */
export const instruktionRadText = (d: Pick<InstruktionerPaTrakten, 'antal' | 'nya'>): string => `Instruktioner på trakten (${d.antal})`;

/**
 * Listan bakom raden: alla områden med instruktioner, de med osedda överst. "✓ Uppfattat" här räknas precis som på kortet vid inkörning.
 * Ett område utan osedda visar sina kommentarer dämpade och ingen knapp.
 */
export function InstruktionLista({ data, objektNamn, onSett, onTillbaka, onStang }: {
  data: InstruktionerPaTrakten; objektNamn: string; onSett: (nycklar: string[]) => void; onTillbaka: () => void; onStang: () => void;
}) {
  const medNya = data.omraden.filter((o) => o.nya > 0);
  return (
    <>
      <Huvud titel="Instruktioner på trakten" undertitel={data.nya > 0 ? `${data.antal} · ${data.nya} nya` : `${data.antal} · alla sedda`} tillbaka={objektNamn} onTillbaka={onTillbaka} onStang={onStang} />
      <div data-testid="instruktion-lista" style={{ flex: 1, minHeight: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch', padding: `${AVSTAND.s}px ${AVSTAND.l}px ${AVSTAND.xl}px`, display: 'flex', flexDirection: 'column', gap: AVSTAND.l }}>
        {data.omraden.length === 0 && <div data-testid="instruktion-lista-tom" style={{ ...TYP.text, color: FARG.text2 }}>Inga instruktioner på den här trakten.</div>}
        {medNya.length > 1 && <SettKnapp testid="instruktion-sett-alla" etikett="Uppfattat alla" onSett={() => onSett(medNya.map((o) => o.nyckel))} />}
        {data.omraden.map((o) => (
          <section key={o.nyckel} data-testid="instruktion-omrade" data-nyckel={o.nyckel}>
            <Rubrik>{o.namn}</Rubrik>
            <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s }}>
              {o.instruktioner.map((i) => <InstruktionRuta key={i.ref} i={i} sedd={i.sedd} />)}
              {o.nya > 0 && <SettKnapp testid="instruktion-sett-omrade" onSett={() => onSett([o.nyckel])} />}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
