'use client';

// ⓘ-KORTET (tavla 26/26b). Info och verktyg är skilda: kortet säger VAD trakten är och vad föraren ska veta; menyvalen bor i Mer.
//
//   Uppifrån: namn · Faror (röd rad, säkerhet står alltid överst) · TILL FÖRAREN (Vidas traktdirektiv i sin helhet, samma ruta som instruktionskortet) · Brandrisk · knapprad efter
//   roll (utan Mer) · faktabrickor · uppdraget: Instruktioner på trakten · På trakten · Vad betyder kartan · Dokument · Larmkoordinat · Mer (en rad, längst ner).
//   PLANERAREN (`planerare`): inga knappar eller brickor, svaret "Klar med trakten?" överst och EN lista: Risker · Markägaren · På trakten · … · Mer.
//
// Ren presentation: sidan bygger texterna (lib/objektKort) och bestämmer vad ett tryck gör.

import React, { useState } from 'react';
import { AVSTAND, FARG, IKON, KNAPP, RADIE, TNUM, TRAFFYTA, TYP } from '@/lib/design/tokens';
import type { SammanfattningRad } from '@/lib/klarTrakt';
import { type Bricka, type KortKnapp, type KortKnappId, type TillForarenPost } from '@/lib/objektKort';
import BrandriskRad from './BrandriskRad';
import VagRiskRader, { type VagRiskProps } from './VagRiskRader';
import { Gruppkort, Huvud, Pil, RadKnapp, Rubrik } from './infoDelar';
import { KommentarVisning } from './KommentarRuta';
import { SettKnapp } from './InstruktionKort';
import BesokPlanerare, { type BesokPlanerareProps } from '../besok/BesokPlanerare';
import LarmPlatser, { LarmValjSjalv } from './LarmPlatser';
import type { LarmVisning } from '@/lib/larmpunkter';
import SkotarLankPlanerare, { type SkotarLankPlanerareProps } from '../skotarlank/SkotarLankPlanerare';

export interface KortLarm {
  satt: boolean;
  koordinat: string;
  bekraftad: boolean;
  /** "Larmplats kontrollerad / inte kontrollerad" — planerarens uppgift, så den visas bara i planeringsläget. Föraren ser koordinaten, inte kontrollstatusen. */
  visaKontroll: boolean;
  beskrivning: string;
  onVisa: () => void;
  /** Planeraren: raden öppnar larmplatsen för att sätta eller ändra den. Saknas = föraren (raden visar platsen på kartan). */
  onAndra?: () => void;
  /** Flera larmplatser (lib/larmpunkter.larmVisning). Saknas = bara den ena. */
  visning?: LarmVisning;
  onVisaPlats?: (index: number) => void;
}

export interface ObjektKortProps {
  namn: string;
  rad: string;
  knappar: KortKnapp[];
  onKnapp: (id: KortKnappId) => void;
  onStang: () => void;
  faror: string[];
  /** Vidas traktdirektiv och planerarens texter, ALLTID i sin helhet (inget "Läs allt"). */
  tillForaren: TillForarenPost[];
  /** MASKINLÄGET: Vidas direktiv är instruktion nr 1 — "✓ Uppfattat" under rutan medan det inte setts. Null/saknas = ingen knapp (planeringsvyn). */
  direktivSett?: { sedd: boolean; onSett: () => void } | null;
  /** "Mer" är en rad längst ner i uppdraget (inte en stor knapp högst upp): menyn med Körvy, Föraren, Planeraren, Övrigt och Avsluta objekt. */
  /** Saknas = ingen Mer-rad (planeringen: Mer hade inget kvar — Avsluta objekt står på kortet, 2026-11-10). */
  onMer?: () => void;
  /** "Avsluta objekt" (rött, bara när objektet pågår) — på kortet när Mer inte finns. */
  avsluta?: (() => void) | null;
  /** "Inte klar – fortsätt" när appen avslutade objektet — på kortet när Mer inte finns. */
  fortsatt?: { skal: string; onTryck: () => void; sparar?: boolean; fel?: string | null } | null;
  brickor: Bricka[];
  extraBrickor: Bricka[];
  /** "N markeringar · M med text" — null = inga markeringar (raden visas inte) */
  paTrakten: string | null;
  onPaTrakten: () => void;
  /** MASKINLÄGET: "Instruktioner på trakten (N) ›" — alla kommentarer per område, med förarens "✓ Uppfattat". Saknas/null = ingen rad (planeringsvyn och trakter utan instruktioner). */
  instruktioner?: { antal: number; nya: number; onOppna: () => void } | null;
  /** PLANERAREN: "Kommentarer utan symbol · N" — kommentarer vars symbol raderats; öppnar listan med Återställ symbolen / Ta bort kommentaren. null/saknas = ingen rad. */
  foraldralosa?: { antal: number; onOppna: () => void } | null;
  /** "Vad betyder kartan ›" — öppnar teckenförklaringen. Saknas = ingen rad. */
  onKarta?: () => void;
  /** "PEFC – vad gäller?" — kraven för traktens certifiering. Saknas = ingen rad. */
  onCert?: { etikett: string; onTryck: () => void };
  /** "Ladda ner trakten": en dämpad rad ovanför Mer. null/saknas = ingen rad. */
  kartaSparad?: string | null;
  /** Vägdata (planeringen): "3 vägar" / "Kunde inte hämtas". onTryck null = bara att läsa. null/saknas = ingen rad. */
  vagdata?: { varde: string; misslyckad: boolean; onTryck: (() => void) | null } | null;
  /** Vidas egenkontroll: "Egenkontroll · 2 av 6 frågor". Saknas = ingen rad. */
  onEgenkontroll?: { under: string; onTryck: () => void };
  brand: { lat: number; lng: number } | null;
  onBrand: () => void;
  dokument: { antal: number; chips: React.ReactNode } | null;
  larm: KortLarm;
  /** "Klar med trakten?" — raden överst på planerarens kort medan trakten planeras. */
  /** FÖRARENS sammanfattning av planeringen: det planeraren fyllt i, utan Klar-knapp och utan redigering. null/saknas = visas inte (planerare ser kortet "Klar med trakten?" i stället). */
  planering?: { rader: SammanfattningRad[]; oplanerad: boolean; gamla: string } | null;
  klarRad?: { chip: { text: string; ton: 'orange' | 'gron' | 'neutral' } | null } | null;
  /** PLANERAREN: "Risker på trakten" direkt under Faror — öppnar steget Risker i "Klar med trakten?". null/saknas = ingen rad. */
  riskRad?: { text: string; ton: 'orange' | 'gron' } | null;
  /** En rad per väg nära traktgränsen: "Väg 538 · låg risk ✓" — tryck öppnar riskbedömningen. null/saknas = ingen rad. */
  vagar?: VagRiskProps | null;
  onRisker?: () => void;
  onKlar?: () => void;
  /** Besök på trakten (planerarens kort): SMS till markägaren, besökslänken och loggen. null/saknas = visas inte (förare, maskinläget). */
  besok?: BesokPlanerareProps | null;
  /** Skotare utifrån (planerarens kort): länken till skotarsidan för en extern skotare. null/saknas = visas inte. */
  skotarLank?: SkotarLankPlanerareProps | null;
  /** PLANERAREN i planeringsläget (Martin 2026-11-05: "så enkel att ett barn förstår den direkt"): inga faktabrickor (ha och m³ står i raden under namnet),
   *  "Klar med trakten?" som svaret överst, och allt annat i EN lista — Risker · Markägaren · På trakten · Dokument · Vad betyder kartan · Mer. Föraren och maskinläget rörs inte. */
  planerare?: boolean;
  /** Skotarläget: vädret de närmaste dagarna (bara här — inget väder på kartan). Sist på kortet. */
  vader?: React.ReactNode;
}

export default function ObjektKort(p: ObjektKortProps) {
  const [dokOppen, setDokOppen] = useState(false);
  // Markägaren: EN rad på kortet; SMS, besökssidan, länken och loggen ligger bakom den (kommer man från en påminnelse om SMS:et öppnas den direkt).
  const [markagareOppen, setMarkagareOppen] = useState(!!p.besok?.fokusSms);
  const [skotarLankOppen, setSkotarLankOppen] = useState(false);
  const n = p.knappar.length;
  // Alla knappar på EN rad. Fyra (förare) kräver tätare: 4 px mellanrum och ingen sidopadding ger 79 px per knapp på en 360 px bred telefon — "Skotning" är 73 px.
  const kolumner = Math.max(1, n);
  const tat = n >= 4;
  const alla = p.planerare ? [] : [...p.brickor, ...p.extraBrickor];
  const undertitel = p.planerare ? planerarRad(p.rad, p.brickor) : p.rad;
  const paTrakten = p.paTrakten && p.planerare ? p.paTrakten.split(' · ')[0] : p.paTrakten;   // "17 markeringar" — "med text" säger inget för planeraren

  if (skotarLankOppen && p.skotarLank) {
    return (
      <>
        <Huvud titel="Skotare utifrån" tillbaka={p.namn} onTillbaka={() => setSkotarLankOppen(false)} onStang={p.onStang} />
        <div data-testid="kort-skotarlank-vy" style={{ flex: 1, minHeight: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch', padding: `0 ${AVSTAND.l}px ${AVSTAND.l}px` }}>
          <SkotarLankPlanerare {...p.skotarLank} />
        </div>
      </>
    );
  }

  if (markagareOppen && p.besok) {
    return (
      <>
        <Huvud titel="Markägaren" undertitel={p.besok.markagare || undefined} tillbaka={p.namn} onTillbaka={() => setMarkagareOppen(false)} onStang={p.onStang} />
        <div data-testid="kort-markagare-vy" style={{ flex: 1, minHeight: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch', padding: `0 ${AVSTAND.l}px ${AVSTAND.l}px` }}>
          <BesokPlanerare {...p.besok} />
        </div>
      </>
    );
  }

  return (
    <>
      <Huvud titel={p.namn} undertitel={undertitel || undefined} onStang={p.onStang} />
      <div data-testid="kort-innehall" style={{ flex: 1, minHeight: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch', padding: `0 ${AVSTAND.l}px ${AVSTAND.l}px` }}>
        {/* FAROR — röd rad med ord (färg är aldrig ensam bärare) */}
        {p.faror.length > 0 && (
          <div data-testid="kort-faror" role="note" style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.m, marginBottom: AVSTAND.m, padding: `${AVSTAND.m}px ${AVSTAND.l}px`, borderRadius: RADIE.kort, background: FARG.upphojt }}>
            <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: IKON.rad, color: FARG.rod, flexShrink: 0 }}>warning</span>
            <span style={{ ...TYP.listtitel, color: FARG.rod, overflowWrap: 'anywhere' }}>Faror: {p.faror.join(', ')}</span>
          </div>
        )}

        {/* OM NÅGOT HÄNDER — larmplatsen HÖGST UPP, direkt under Faror (Martin 2026-11-10: "man ska inte behöva leta"). På trakten den närmaste. */}
        <div data-testid="kort-larm-grupp" style={{ marginBottom: AVSTAND.m }}>
          <Gruppkort><LarmKort larm={p.larm} /></Gruppkort>
        </div>

        {/* KLAR MED TRAKTEN? — SVARET för planeraren, direkt under Faror: "Klar för maskin ✓" eller "N kvar" i orange. Ett tryck öppnar checklistan. */}
        {p.klarRad && p.onKlar && <KlarSvar chip={p.klarRad.chip} onKlar={p.onKlar} />}

        {/* TILL FÖRAREN — Vidas traktdirektiv och planerarens texter, HÖGST UPP (efter Faror-raden: säkerhet står alltid överst) och ALLTID i sin helhet: aldrig avklippt, inget "Läs allt".
            SAMMA ruta som instruktionskortet och kartkortet (KommentarRuta): ljusare ruta, 19 px text, blå "Vida · traktdirektiv". Vidas direktiv är löptext utan radbrytningar och delas
            i numrerade punkter vid meningsslut; planerarens text delas bara på radbrytning. I maskinläget är Vidas direktiv instruktion nr 1: "✓ Uppfattat" under rutan tills det setts. */}
        {p.tillForaren.length > 0 && (
          <div data-testid="kort-till-foraren" style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s, marginBottom: AVSTAND.l }}>
            {p.tillForaren.map((t) => {
              const vida = t.id === 'vida';
              return (
                <div key={t.id} data-testid={`kort-post-${t.id}`}>
                  <KommentarVisning vida={vida} etikett={t.avsandare} text={t.text} meningar={vida} struket={t.struket} onVaxla={t.onVaxla} strykFel={t.strykFel} />
                  {vida && p.direktivSett && !p.direktivSett.sedd && (
                    <div style={{ marginTop: AVSTAND.s }}><SettKnapp testid="kort-direktiv-sett" onSett={p.direktivSett.onSett} /></div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* BRANDRISK — bara när någon av de fem dagarna är 3 eller högre; direkt under Faror */}
        {p.brand && <BrandriskRad lat={p.brand.lat} lng={p.brand.lng} onOppna={p.onBrand} luftUnder={AVSTAND.m} />}

        {/* VÄGAR NÄRA GRÄNSEN — en rad per väg med riskbedömningens läge (låg risk syns bara här, inte på kartan) */}
        <VagRiskRader vagar={p.vagar} />

        {/* KNAPPRAD efter roll — högst EN primär: den första. "Mer" ligger inte här: den är en rad längst ner i uppdraget. Inga knappar = ingen rad. */}
        {n > 0 && <div data-testid="kort-knappar" style={{ display: 'grid', gridTemplateColumns: `repeat(${kolumner}, minmax(0, 1fr))`, gap: tat ? AVSTAND.xs : AVSTAND.s, marginBottom: AVSTAND.l }}>
          {p.knappar.map((k, i) => (
            <button key={k.id} type="button" data-testid={`kort-knapp-${k.id}`} onClick={() => p.onKnapp(k.id)} className="press-scale"
              style={{ ...(i === 0 ? KNAPP.primar : KNAPP.sekundar), minHeight: TRAFFYTA.primar, ...(tat ? { padding: 0, whiteSpace: 'nowrap', overflow: 'hidden' } : null), cursor: 'pointer', fontFamily: 'inherit', touchAction: 'manipulation' }}>
              {k.etikett}
            </button>
          ))}
        </div>}

        {/* PLANERING — det planeraren fyllt i. Bara läsning: ingen Klar-knapp, inget att ändra. Vidas direktiv står ovanför. */}
        {p.planering && (p.planering.rader.length > 0 || p.planering.oplanerad || p.planering.gamla.trim()) && (
          <div data-testid="kort-planering" style={{ marginBottom: AVSTAND.l }}>
            <Rubrik>Planering</Rubrik>
            <Gruppkort>
              {p.planering.oplanerad && (
                <div data-testid="kort-planering-oplanerad" style={{ padding: `${AVSTAND.m}px ${AVSTAND.l}px`, ...TYP.listtitel, color: FARG.orange }}>Inte klarplanerad än — uppgifterna kan saknas eller ändras</div>
              )}
              {p.planering.rader.map((r, i) => (
                <div key={r.id} data-testid={`kort-planering-${r.id}`} style={{ display: 'flex', gap: AVSTAND.m, padding: `${AVSTAND.m}px ${AVSTAND.l}px`, borderTop: i === 0 && !p.planering!.oplanerad ? 'none' : `1px solid ${FARG.linje}` }}>
                  <span style={{ ...TYP.text, color: FARG.text2, flexShrink: 0, width: '42%' }}>{r.etikett}</span>
                  <span style={{ ...TYP.text, color: FARG.text, flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{r.text}</span>
                </div>
              ))}
              {p.planering.gamla.trim() && (
                <div data-testid="kort-planering-gamla" style={{ padding: `${AVSTAND.m}px ${AVSTAND.l}px`, borderTop: p.planering.rader.length > 0 || p.planering.oplanerad ? `1px solid ${FARG.linje}` : 'none' }}>
                  <div style={{ ...TYP.meta, color: FARG.text3 }}>Gamla anteckningar</div>
                  <div style={{ ...TYP.text, color: FARG.text2, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{p.planering.gamla.trim()}</div>
                </div>
              )}
            </Gruppkort>
          </div>
        )}

        {/* FAKTABRICKOR — bara det som har värde */}
        {alla.length > 0 && (
          <div data-testid="kort-brickor" style={{ display: 'flex', flexWrap: 'wrap', gap: AVSTAND.s, marginBottom: AVSTAND.l }}>
            {alla.map((b) => (
              <div key={b.id} data-testid={`kort-bricka-${b.id}`} style={{ padding: `${AVSTAND.s}px ${AVSTAND.m}px`, borderRadius: RADIE.rad, background: FARG.fyllning }}>
                <span style={{ ...TYP.listtitel, color: FARG.text, ...TNUM }}>{b.varde}</span>
                {b.etikett && <span style={{ ...TYP.meta, color: FARG.text2 }}> {b.etikett}</span>}
              </div>
            ))}
          </div>
        )}

        {/* UPPDRAGET — EN lista: (planeraren: Risker · Markägaren) · På trakten · Vad betyder kartan · Dokument · Vägdata · Mer (larmplatsen står överst) */}
        <Gruppkort testid="kort-uppdrag">
          {p.riskRad && p.onRisker && (
            <RadKnapp forstaRad testid="kort-planerare-risker-rad" ikon="health_and_safety" etikett="Risker på trakten" onTryck={p.onRisker}
              under={<span data-testid="kort-planerare-risker-under" data-ton={p.riskRad.ton} style={{ color: p.riskRad.ton === 'orange' ? FARG.orange : FARG.gron }}>{p.riskRad.text}</span>} />
          )}
          {p.besok && (
            <RadKnapp forstaRad={!(p.riskRad && p.onRisker)} testid="kort-markagare" ikon="person" etikett="Markägaren" onTryck={() => setMarkagareOppen(true)}
              under={p.besok.markagare || 'Namn saknas'} />
          )}
          {p.skotarLank && (
            <RadKnapp forstaRad={!(p.riskRad && p.onRisker) && !p.besok} testid="kort-skotarlank-rad" ikon="share" etikett="Skotare utifrån"
              under="Länk som visar körspår och högar" onTryck={() => setSkotarLankOppen(true)} />
          )}
          {p.instruktioner && p.instruktioner.antal > 0 && (
            <RadKnapp forstaRad testid="kort-instruktioner" etikett={`Instruktioner på trakten (${p.instruktioner.antal})`} onTryck={p.instruktioner.onOppna}
              hoger={p.instruktioner.nya > 0 ? <span data-testid="kort-instruktioner-nya" style={{ ...TYP.listtitel, color: FARG.text }}>{p.instruktioner.nya} {p.instruktioner.nya === 1 ? 'ny' : 'nya'}</span> : undefined} />
          )}
          {paTrakten && (
            <RadKnapp forstaRad={!(p.instruktioner && p.instruktioner.antal > 0) && !(p.riskRad && p.onRisker) && !p.besok} testid="kort-pa-trakten" etikett={`På trakten · ${paTrakten}`} onTryck={p.onPaTrakten} />
          )}
          {p.foraldralosa && (
            <RadKnapp testid="kort-foraldralosa" ikon="comments_disabled" farg={FARG.orange} etikett={`Kommentarer utan symbol · ${p.foraldralosa.antal}`} onTryck={p.foraldralosa.onOppna} under="Symbolen har raderats — återställ den eller ta bort kommentaren" />
          )}
          {p.onKarta && (
            <RadKnapp forstaRad={!paTrakten && !(p.instruktioner && p.instruktioner.antal > 0) && !(p.riskRad && p.onRisker) && !p.besok} testid="kort-vad-betyder-kartan" etikett="Vad betyder kartan" onTryck={p.onKarta} />
          )}
          {p.onEgenkontroll && <RadKnapp testid="kort-egenkontroll" ikon="checklist" etikett="Egenkontroll till Vida" under={p.onEgenkontroll.under} onTryck={p.onEgenkontroll.onTryck} />}
          {p.onCert && <RadKnapp testid="kort-cert" etikett={p.onCert.etikett} onTryck={p.onCert.onTryck} />}
          {p.dokument && (
            <>
              <RadKnapp testid="kort-dokument" ikon="description" etikett={`Dokument (${p.dokument.antal})`} onTryck={() => setDokOppen((v) => !v)}
                pil={false} hoger={<span style={{ display: 'inline-flex', transform: dokOppen ? 'rotate(90deg)' : 'none' }}><Pil /></span>} />
              {dokOppen && <div data-testid="kort-dokument-lista" style={{ padding: `0 ${AVSTAND.l}px ${AVSTAND.m}px` }}>{p.dokument.chips}</div>}
            </>
          )}
          {p.vagdata && (p.vagdata.onTryck
            ? <RadKnapp testid="kort-vagdata" ikon={p.vagdata.misslyckad ? 'error' : 'route'} farg={p.vagdata.misslyckad ? FARG.orange : undefined} etikett="Vägdata" under={p.vagdata.varde} onTryck={p.vagdata.onTryck} />
            : <RadKnapp testid="kort-vagdata" ikon={p.vagdata.misslyckad ? 'error' : 'route'} farg={p.vagdata.misslyckad ? FARG.orange : undefined} etikett="Vägdata" under={p.vagdata.varde} onTryck={() => {}} pil={false} />)}
          {p.kartaSparad && <div data-testid="kort-karta-sparad" style={{ padding: `${AVSTAND.s}px ${AVSTAND.l}px`, borderTop: `1px solid ${FARG.linje}`, ...TYP.meta, color: FARG.text2 }}>{p.kartaSparad}</div>}
          {p.onMer && <RadKnapp testid="kort-mer" etikett="Mer" under="Fler val och inställningar" onTryck={p.onMer} />}
        </Gruppkort>
        {p.fortsatt && (
          <div style={{ marginTop: AVSTAND.l }}>
            <Gruppkort testid="kort-fortsatt">
              <RadKnapp forstaRad testid="kort-fortsatt-rad" ikon="replay" etikett={p.fortsatt.sparar ? 'Sparar …' : 'Inte klar – fortsätt'}
                under={p.fortsatt.fel ?? p.fortsatt.skal} farg={p.fortsatt.fel ? FARG.orange : undefined} onTryck={p.fortsatt.sparar ? () => {} : p.fortsatt.onTryck} pil={false} />
            </Gruppkort>
          </div>
        )}
        {p.avsluta && (
          <div style={{ marginTop: AVSTAND.l }}>
            <Gruppkort testid="kort-avsluta">
              <RadKnapp forstaRad testid="kort-avsluta-objekt" ikon="check_circle" farg={FARG.rod} etikett="Avsluta objekt" onTryck={p.avsluta} pil={false} />
            </Gruppkort>
          </div>
        )}
        {p.vader && <div data-testid="kort-vader" style={{ marginTop: AVSTAND.l }}>{p.vader}</div>}
      </div>
    </>
  );
}

/** Raden under namnet för planeraren: "Slutavverkning · Au · PEFC · 2,5 ha · 610 m³" (areal och volym ur faktabrickorna, som inte visas). */
export function planerarRad(rad: string, brickor: Bricka[]): string {
  const fakta = brickor.filter((b) => b.id === 'areal' || b.id === 'volym').map((b) => b.varde);
  return [rad, ...fakta].filter(Boolean).join(' · ');
}

/** Svaret överst på planerarens kort. Grön chip = "Klar för maskin ✓"; annars "Klar med trakten?" med det som är kvar i orange. */
function KlarSvar({ chip, onKlar }: { chip: { text: string; ton: 'orange' | 'gron' | 'neutral' } | null; onKlar: () => void }) {
  const klar = chip?.ton === 'gron';
  return (
    <div style={{ marginBottom: AVSTAND.m }}>
      <Gruppkort testid="kort-klar">
        <RadKnapp forstaRad testid="kort-klar-rad" etikett={klar ? 'Klar för maskin' : 'Klar med trakten?'} onTryck={onKlar}
          hoger={chip && !klar ? <span data-testid="kort-klar-chip" data-ton={chip.ton} style={{ ...TYP.listtitel, color: chip.ton === 'orange' ? FARG.orange : FARG.text }}>{chip.text}</span>
            : klar ? <span data-testid="kort-klar-chip" data-ton="gron" style={{ ...TYP.listtitel, color: FARG.gron }}>✓</span> : undefined} />
      </Gruppkort>
    </div>
  );
}

/** Larmkoordinaten är säkerhet: alltid synlig. Satt = tryck flyger kartan dit; ej satt = ärlig varning (farligare att dölja än att visa). */
function LarmKort({ larm }: { larm: KortLarm }) {
  const [alla, setAlla] = useState(false);
  const v = larm.visning;
  const lista = v && larm.onVisaPlats && v.platser.length > 1 ? (
    <LarmPlatser larm={v} onVisa={larm.onVisaPlats} />
  ) : null;
  // Föraren utan färsk position bland flera larmplatser: alla, och hen väljer själv. Planeraren (onAndra) utan position ser sin egen överst.
  if (!larm.onAndra && v?.valjSjalv && lista) {
    return (
      <div data-testid="kort-larm" data-satt="1" data-valj-sjalv="1">
        <div style={{ padding: `${AVSTAND.m}px ${AVSTAND.l}px 0`, ...TYP.listtitel }}>Om något händer – ring 112</div>
        <LarmValjSjalv />
        {lista}
      </div>
    );
  }
  const allaRad = lista ? (
    <>
      <RadKnapp testid="kort-larm-alla" etikett={`Alla larmplatser (${v!.platser.length})`} onTryck={() => setAlla((x) => !x)}
        pil={false} hoger={<span style={{ display: 'inline-flex', transform: alla ? 'rotate(90deg)' : 'none' }}><Pil /></span>} />
      {alla && lista}
    </>
  ) : null;
  // Planeraren PÅ trakten (färsk position, flera larmplatser): den närmaste överst som för föraren — något kan hända när man planerar
  // också (Martin 2026-11-10). Den egna larmplatsen ändras från raden under.
  if (larm.onAndra && v?.narmast && lista) {
    return (
      <>
        {/* Den närmaste är först i listan när den valts på positionen (lib/larmpunkter.valjLarmpunkt). */}
        {larmHuvud({ ...larm, satt: true, koordinat: v.koordinat, visaKontroll: false, beskrivning: '', onAndra: undefined, onVisa: () => larm.onVisaPlats!(0) }, v)}
        <RadKnapp testid="kort-larm-andra" etikett="Ändra din larmplats"
          under={larm.satt ? `${larm.koordinat} · ${larm.bekraftad ? 'kontrollerad' : 'inte kontrollerad'}` : 'Ingen satt'} onTryck={larm.onAndra} />
        {allaRad}
      </>
    );
  }
  return <>{larmHuvud(larm, larm.onAndra ? null : v ?? null)}{allaRad}</>;
}

function larmHuvud(larm: KortLarm, v: LarmVisning | null) {
  if (!larm.satt && larm.onAndra) {
    return (
      <RadKnapp forstaRad testid="kort-larm" ikon="warning" farg={FARG.orange} etikett="Larmkoordinat ej satt" under="Tryck för att sätta mötesplatsen för räddningstjänsten" onTryck={larm.onAndra} />
    );
  }
  if (!larm.satt) {
    return (
      <div data-testid="kort-larm" data-satt="0" style={{ padding: `${AVSTAND.m}px ${AVSTAND.l}px` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.m, ...TYP.listtitel, color: FARG.orange }}>
          <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: IKON.rad }}>warning</span>Larmkoordinat ej satt
        </div>
        <div style={{ ...TYP.meta, color: FARG.text2, marginTop: AVSTAND.xs }}>Ingen mötesplats för räddningstjänsten är angiven.</div>
        {larm.beskrivning && <div style={{ ...TYP.text, marginTop: AVSTAND.s, whiteSpace: 'pre-wrap' }}>{larm.beskrivning}</div>}
      </div>
    );
  }
  return (
    <button type="button" data-testid="kort-larm" data-satt="1" onClick={larm.onAndra ?? larm.onVisa} className="press-row" aria-label={larm.onAndra ? 'Ändra larmkoordinaten' : 'Visa larmkoordinaten på kartan'}
      style={{ width: '100%', display: 'block', padding: `${AVSTAND.m}px ${AVSTAND.l}px`, background: 'transparent', border: 'none', color: FARG.text, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', touchAction: 'manipulation' }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.m }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', ...TYP.meta, color: FARG.text2 }}>Larmkoordinat</span>
          {v && (v.narmast || v.namn) && <span data-testid="kort-larm-namn" style={{ display: 'block', ...TYP.meta, color: FARG.text2 }}>{[v.narmast, v.namn].filter(Boolean).join(' · ')}</span>}
          {v?.kontroll && <span data-testid="kort-larm-kontroll" style={{ display: 'block', ...TYP.meta, color: v.kontroll.ton === 'gron' ? FARG.gron : FARG.orange }}>{v.kontroll.text}</span>}
          <span style={{ display: 'block', ...TYP.listtitel, ...TNUM, overflowWrap: 'anywhere' }}>{larm.koordinat}</span>
          {larm.visaKontroll && <span data-testid="kort-larm-status" style={{ display: 'block', ...TYP.meta, color: larm.bekraftad ? FARG.gron : FARG.orange }}>{larm.bekraftad ? 'Larmplats kontrollerad' : 'Larmplats inte kontrollerad'}</span>}
        </span>
        <Pil />
      </span>
      {larm.beskrivning && <span style={{ display: 'block', marginTop: AVSTAND.s, ...TYP.text, whiteSpace: 'pre-wrap' }}>{larm.beskrivning}</span>}
    </button>
  );
}
