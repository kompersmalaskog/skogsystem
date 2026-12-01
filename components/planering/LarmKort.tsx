'use client';

// LARMKORTET i körvyn och skotarläget: ETT kort högst upp med namn och meter som räknas ner live. Ingen knapp — det försvinner av sig självt
// när man passerat eller lämnat ytan. Inom 15 m (bara Röd) pulserar det. Färgen kommer från larmmodulen (lib/larm/grupper), aldrig härifrån.
// Kvitteringen ("Sett <Namn>") är en smal rad längst ner (SettRad) — inte en knapp i kortet.

import React, { useState } from 'react';
import type { LarmKort as Kort, LarmNasta } from '@/lib/larm/larm';
import { LarmIkon } from '@/components/SymbolIkon';
import { MalbildLiten } from '@/components/malbild/Malbild';
import { malbildNyckel, type Maskinroll } from '@/lib/malbilder';
import { AVSTAND, FARG, RADIE, TYP, designCss, medSafeBotten } from '@/lib/design/tokens';

/** Ikonens storlek i kortet: som en träffyta, tydlig på håll. */
const LARM_IKON_PX = 56;

/** Målbildens nyckel för larmet, om kortet ska visa den lilla bilden: bara första gången (okvitterat) och bara för sorter som har en målbild. */
export const larmMalbild = (kort: Kort | null): string | null => (kort && kort.okvitterad ? malbildNyckel(kort.kalla, kort.typ) : null);

/** Extra höjd (px) som kommentarrutan ger kortet (3 rader text + luft): korten under (grind, passage) räknar med den. */
export const LARM_KOMMENTAR_RAD_PX = 96;

/** Första meningen av en kommentar, på en rad (för den smala larmraden i minifönstret). "Daniel: Stolpe lutar. Se upp!" → "Daniel: Stolpe lutar." */
export function forstaMening(text: string | null | undefined, max = 90): string {
  const t = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const m = t.match(/^.*?[.!?](?=\s|$)/);
  const s = m ? m[0] : t;
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

/** Larmets kommentar, överst i kortet före målbilden: den senaste i en egen ruta (hela texten, tryck fäller ut om den är lång), "N fler kommentarer" trycks fram. */
export function LarmKommentar({ kommentarer, fullText = false }: { kommentarer: readonly string[]; /** Hela texten direkt (minifönstret: föraren ska se allt utan att trycka). */ fullText?: boolean }) {
  const [alla, setAlla] = useState(false);
  const [lang, setLang] = useState(fullText);
  if (!kommentarer.length) return null;
  const [senaste, ...aldre] = kommentarer;
  return (
    <div data-testid="larm-kommentar-block" style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s }}>
      <div data-testid="larm-kommentar" onClick={() => setLang((v) => !v)}
        style={{ padding: `${AVSTAND.s}px ${AVSTAND.m}px`, borderRadius: RADIE.knapp, background: FARG.upphojt, color: FARG.text, ...TYP.text, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
          ...(lang ? {} : { display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical' as const, overflow: 'hidden' }) }}>
        {senaste}
      </div>
      {aldre.length > 0 && (
        <button type="button" data-testid="larm-fler-kommentarer" onClick={() => setAlla((v) => !v)} className="press-dim"
          style={{ alignSelf: 'flex-start', minHeight: 44, padding: `0 ${AVSTAND.s}px`, border: 'none', background: 'transparent', color: FARG.bla, cursor: 'pointer', fontFamily: 'inherit', touchAction: 'manipulation', ...TYP.text }}>
          {alla ? 'Dölj äldre kommentarer' : aldre.length === 1 ? '1 fler kommentar ›' : `${aldre.length} fler kommentarer ›`}
        </button>
      )}
      {alla && aldre.map((k, i) => (
        <div key={i} data-testid="larm-kommentar-aldre" style={{ padding: `${AVSTAND.s}px ${AVSTAND.m}px`, borderRadius: RADIE.knapp, background: FARG.upphojt, color: FARG.text2, ...TYP.text, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{k}</div>
      ))}
    </div>
  );
}

export function LarmKortVy({ kort, riktning, top, fler = [], roll = null, onVisaMalbild }: {
  kort: Kort; riktning: string | null; top: string; fler?: readonly LarmNasta[];
  /** Maskintypen (skördare/skotare): målbilden kan skilja per roll. */
  roll?: Maskinroll | null;
  /** "Visa" på den lilla målbilden. Utan den visas ingen bild. */
  onVisaMalbild?: (nyckel: string) => void;
}) {
  return (
    <div style={{ position: 'fixed', left: AVSTAND.m, right: AVSTAND.m, top, zIndex: 620, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
      <style>{designCss}</style>
      <LarmKortInre kort={kort} riktning={riktning} fler={fler} roll={roll} onVisaMalbild={onVisaMalbild} />
    </div>
  );
}

/** Själva kortet (utan placering): används av stora kartans fasta kort och av minifönstrets uppfällda larm. EN komponent = samma larm, samma text. */
export function LarmKortInre({ kort, riktning, fler = [], roll = null, onVisaMalbild, utanPuls = false, fullKommentar = false }: {
  kort: Kort; riktning: string | null; fler?: readonly LarmNasta[]; roll?: Maskinroll | null; onVisaMalbild?: (nyckel: string) => void; utanPuls?: boolean; fullKommentar?: boolean;
}) {
  const malbild = onVisaMalbild ? larmMalbild(kort) : null;
  // Kommentaren har egen ruta (före målbilden). På en symbol/linje står den därför inte också som underrad; en yta behåller "Du är inne i ytan".
  const rad2 = kort.kommentar && kort.kalla !== 'yta' ? (riktning && kort.avstandM != null ? riktning : null) : (kort.text ?? (riktning && kort.avstandM != null ? riktning : null));
  return (
      <div
        role="alert"
        aria-live="assertive"
        data-testid="larm-kort"
        data-grupp={kort.grupp}
        data-pulserar={kort.pulserar ? 'ja' : 'nej'}
        data-forbjuden={kort.forbjuden ? 'ja' : 'nej'}
        style={{
          position: 'relative', width: '100%', maxWidth: 560, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: AVSTAND.s, padding: `${AVSTAND.m}px ${AVSTAND.m}px ${AVSTAND.m}px ${AVSTAND.l}px`,
          background: FARG.kort, border: `3px solid ${kort.farg}`, borderRadius: RADIE.sheet, color: FARG.text, pointerEvents: 'auto',
          boxShadow: '0 16px 50px rgba(0,0,0,0.7)',
        }}
      >
        {/* Inom 15 m (bara Röd): en ram runt kortet pulserar (designCss .puls — opacity, texten i kortet står still och går att läsa). */}
        {kort.pulserar && !utanPuls && (
          <span aria-hidden="true" data-testid="larm-puls" className="puls" style={{ position: 'absolute', inset: -AVSTAND.s, border: `${AVSTAND.s}px solid ${kort.farg}`, borderRadius: RADIE.sheet + AVSTAND.s, pointerEvents: 'none' }} />
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.l }}>
        {/* Ikonen = kartans symbol (form, glyf och färg ur lib/symboler + lib/larm/grupper): triangel med blixt för El-ledning, cirkel för resten. */}
        <span data-testid="larm-ikon" style={{ flexShrink: 0, display: 'flex' }}><LarmIkon kalla={kort.kalla} typ={kort.typ} grupp={kort.grupp} storlek={LARM_IKON_PX} /></span>
        <span style={{ flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
          <span style={{ ...TYP.rubrik, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{kort.namn}</span>
          {rad2 && <span style={{ ...TYP.text, color: FARG.text2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{rad2}</span>}
        </span>
        {kort.avstandM != null && (
          <span data-testid="larm-meter" style={{ flexShrink: 0, display: 'flex', alignItems: 'baseline', gap: 4, paddingRight: AVSTAND.s }}>
            <span style={{ ...TYP.tal }}>{kort.avstandM}</span>
            <span style={{ ...TYP.listtitel, color: FARG.text2 }}>m</span>
          </span>
        )}
        </div>
        {(kort.kommentarer?.length ?? 0) > 0 && <LarmKommentar kommentarer={kort.kommentarer} fullText={fullKommentar} />}
        {malbild && <MalbildLiten nyckel={malbild} roll={roll} onVisa={onVisaMalbild!} />}
        {fler.length > 0 && <FlerRad fler={fler} />}
      </div>
  );
}

/**
 * Den lilla raden under det stora kortet: ETT till larm = "+ <Namn> · <kommentar>  <meter> m", två eller fler = "+N till". Aldrig flera stora kort.
 * Raden ligger i SAMMA kort, under en tunn linje — den är information, ingen knapp.
 */
function FlerRad({ fler }: { fler: readonly LarmNasta[] }) {
  const en = fler.length === 1 ? fler[0] : null;
  return (
    <div
      data-testid="larm-fler"
      style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.s, paddingTop: AVSTAND.s, paddingRight: AVSTAND.s, borderTop: `1px solid ${FARG.linje}`, ...TYP.text }}
    >
      {en ? (
        <>
          <span aria-hidden="true" data-testid="larm-fler-prick" style={{ width: AVSTAND.m, height: AVSTAND.m, borderRadius: RADIE.cirkel, background: en.farg, flexShrink: 0 }} />
          <span data-testid="larm-fler-namn" style={{ flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            + {en.namn}{en.text ? <span style={{ color: FARG.text2 }}> · {en.text}</span> : null}
          </span>
          {en.avstandM != null && <span data-testid="larm-fler-meter" style={{ flexShrink: 0, ...TYP.listtitel }}>{en.avstandM} m</span>}
        </>
      ) : (
        <span data-testid="larm-fler-antal" style={{ flex: '1 1 auto', color: FARG.text2 }}>+{fler.length} till</span>
      )}
    </div>
  );
}

const PLUS_ZON_PX = 72;
const PLUS_OVER_PX = 20 + 44 + AVSTAND.s;

/** Minsta höjd på Sett-knappen: tummen i en skakande hytt, ofta med handske. */
export const SETT_KNAPP_MIN_PX = 56;

/**
 * Raden längst ner: namnet på det som larmar och en STOR knapp "✓ Sett". Samma plats som kvittot (KorvyKvitto): bredvid plus-knappen, på telefon
 * ovanför den. Knappen är den enda träffytan (raden är bara text), så en trasig tumträff på namnet kvitterar aldrig något.
 */
export function SettRad({ namn, farg, smal, onSett }: { namn: string; farg: string; smal: boolean; onSett: () => void }) {
  return (
    <div
      style={{
        position: 'fixed', left: AVSTAND.s, right: smal ? AVSTAND.s : PLUS_ZON_PX, zIndex: 590, display: 'flex', justifyContent: 'center', pointerEvents: 'none',
        bottom: smal ? `calc(${PLUS_OVER_PX}px + env(safe-area-inset-bottom, 0px))` : medSafeBotten(AVSTAND.l + AVSTAND.xs),
      }}
    >
      <div
        data-testid="larm-sett-rad"
        style={{
          pointerEvents: 'auto', display: 'flex', alignItems: 'center', gap: AVSTAND.m, width: '100%', maxWidth: 520, boxSizing: 'border-box', padding: AVSTAND.xs, paddingLeft: AVSTAND.l,
          border: `1px solid ${FARG.linje}`, borderRadius: RADIE.sheet, background: FARG.kort, color: FARG.text,
        }}
      >
        <span aria-hidden="true" style={{ width: AVSTAND.m, height: AVSTAND.m, borderRadius: RADIE.cirkel, background: farg, flexShrink: 0 }} />
        <span style={{ flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', ...TYP.listtitel }}>{namn}</span>
        <button
          type="button"
          data-testid="larm-sett"
          aria-label={`Sett ${namn}`}
          onClick={() => { if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(8); onSett(); }}
          className="press-dim"
          style={{
            flexShrink: 0, minWidth: 124, minHeight: SETT_KNAPP_MIN_PX, boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: AVSTAND.s, padding: `0 ${AVSTAND.l}px`,
            border: 'none', borderRadius: RADIE.knapp, background: FARG.text, color: FARG.bg, fontFamily: 'inherit', cursor: 'pointer', touchAction: 'manipulation', ...TYP.rubrik,
          }}
        >
          <span aria-hidden="true" className="material-symbols-outlined" style={{ fontSize: 26 }}>check</span>
          <span>Sett</span>
        </button>
      </div>
    </div>
  );
}

/**
 * GRINDKORTET (Info, ingen varning): "Grind · Stäng efter dig" med hänglåskoden stort till höger. Samma plats och form som larmkortet men utan färgad ram,
 * utan puls och utan ljud. Ligger under larmkortet när båda visas (`under`). Koden syns bara här — aldrig i A4-rapporten.
 */
export function GrindKortVy({ kod, top, symbol }: { kod: string; top: string; symbol: React.ReactNode }) {
  return (
    <div style={{ position: 'fixed', left: AVSTAND.m, right: AVSTAND.m, top, zIndex: 610, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
      <div
        role="status"
        data-testid="grind-kort"
        style={{
          width: '100%', maxWidth: 560, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: AVSTAND.l, padding: `${AVSTAND.m}px ${AVSTAND.l}px`,
          background: FARG.kort, borderRadius: RADIE.sheet, color: FARG.text, pointerEvents: 'auto', boxShadow: '0 16px 50px rgba(0,0,0,0.7)',
        }}
      >
        <span aria-hidden="true" style={{ flexShrink: 0, display: 'flex' }}>{symbol}</span>
        <span style={{ flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
          <span style={{ ...TYP.rubrik }}>Grind</span>
          <span style={{ ...TYP.text, color: FARG.text2, whiteSpace: 'nowrap' }}>Stäng efter dig</span>
        </span>
        <span style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
          <span style={{ ...TYP.micro, color: FARG.text2 }}>Kod</span>
          <span data-testid="grind-kod" style={{ ...TYP.tal, fontSize: 32, letterSpacing: 2, whiteSpace: 'nowrap' }}>{kod}</span>
        </span>
      </div>
    </div>
  );
}
