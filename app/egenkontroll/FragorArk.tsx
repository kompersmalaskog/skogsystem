'use client';

// FRÅGORNA (2026-12-03, Martin: "kör på det"). Brickorna står inte längre på kartan — fotot leder, och frågorna kommer när man vill.
// Två lägen i SAMMA ark:
//   - LISTAN (tryck på "N kvar" i huvudet): en rad per fråga med svarsknapparna PÅ RADEN. Inget "markera först, svara sedan".
//   - GENOMGÅNGEN ("Gå igenom", eller Avsluta när något är kvar): en fråga per skärm, tre stora knappar, går vidare av sig själv.
// Avvikelse på en planpunkt öppnar sitt eget formulär (typ, foto, position) — arket stängs då, inga ark på ark.

import { useMemo, useState } from 'react';
import Ark from '@/components/design/Ark';
import Sektion from '@/components/design/Sektion';
import Ikon from '@/components/design/Ikon';
import { AVSTAND, FARG, IKON, INAKTIV, KNAPP, RADIE, TRAFFYTA, TYP, TNUM } from '@/lib/design/tokens';
import { radKnappar, BRICKSTATUS } from '@/lib/egenkontrollBricka';
import type { EgenkontrollPunkt, PunktStatus } from '@/lib/egenkontroll';

export type Fraga = Pick<EgenkontrollPunkt, 'id' | 'del' | 'rubrik' | 'status'> & {
  namn: string;
  /** Det som skrivits på punkten — syns på raden, också på en avslutad runda (det enda stället anteckningen finns i appen). */
  kommentar?: string | null;
  /** Fotona på punkten (signerade adresser); tryck öppnar bilden. */
  fotoUrler?: readonly string[];
  /** Vid Avsluta: vad den obesvarade frågan är förvald till (lib/egenkontrollSett forval). null = inget förval. */
  forval?: PunktStatus | null;
};

/** Genomgångens kö: det som är obesvarat, i listans ordning. Frysts när genomgången börjar så räknaren inte hoppar. */
export function genomgangsKo(fragor: readonly Fraga[]): string[] {
  return fragor.filter((f) => !f.status).map((f) => f.id);
}

/** Planfrågans svar heter OK, inte Bra — men "Kan bli bättre" säger mer än "Bättre" när ordet står ensamt på en knapp. */
function knappOrd(etikett: string): string {
  return etikett === 'Bättre' ? 'Kan bli bättre' : etikett;
}

// AVSTEG 2/7 — SVARSSTATUS PÅ VARJE RAD. Planeringsvyn har inga svar alls; här bär varje fråga sitt svar i ORD
// (Bra, Godkänt, Bättre, OK, Avvikelse) och den valda knappen står intryckt. Skälet: besiktaren ska se på en gång
// vad som är gjort och vad som är kvar, utan att öppna något — och färg är aldrig ensam (solljus i skogen).
// Samma ord som rapporten till Vida (BRICKSTATUS), så det står likadant i appen och på papperet.
function SvarsKnappar({ fraga, stor, last, onSvara }: { fraga: Fraga; stor?: boolean; last: boolean; onSvara: (s: PunktStatus) => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: stor ? 'column' : 'row', gap: AVSTAND.s }}>
      {radKnappar(fraga.del).map((k) => {
        const vald = fraga.status === k.status;
        const forvald = !fraga.status && fraga.forval === k.status;
        return (
          <button
            key={k.status}
            type="button"
            disabled={last}
            aria-pressed={vald}
            data-forvald={forvald ? '1' : undefined}
            data-svar={k.status}
            onClick={() => onSvara(k.status)}
            style={{
              ...KNAPP.sekundar,
              flex: stor ? undefined : 1,
              minWidth: 0,
              minHeight: stor ? 56 : TRAFFYTA.min,
              padding: `0 ${AVSTAND.s}px`,
              ...(stor ? TYP.listtitel : TYP.meta),
              fontWeight: 600,
              ...(vald ? { background: FARG.text, color: FARG.bg } : null),
              // Förvalt (inte sparat än): en ram, så det syns vad "Resten stämmer" kommer att svara.
              ...(forvald ? { boxShadow: `inset 0 0 0 2px ${FARG.text2}`, color: FARG.text } : null),
              ...(last ? { opacity: vald ? 1 : 0.4 } : null),
            }}
          >
            {knappOrd(k.etikett)}
          </button>
        );
      })}
    </div>
  );
}

// AVSTEG 1/7 — FRÅGORNA I EN LISTA, INTE PÅ KARTAN. Planeringsvyn har bara kartan; utförandepunkterna har ingen
// plats (stickvägsbredd, risning, stubbhöjd gäller hela trakten), så de bor här, som rader med svaret på raden.
// Skälet: förut låg de som tio–elva brickor i en docka över kartan och tog halva skärmen för fotot. Nu leder fotot,
// talet i huvudet säger vad som är kvar, och Avsluta går igenom det som är kvar en fråga i taget.
// Planpunkterna med plats besvaras fortfarande på kartan; bara de UTAN plats står här.
export default function FragorArk({
  fragor, startaGenomgang, avslut = false, last, kvarPaKartan, kvarProvytor, kanAvsluta, onSvara, onAvvikelse, onFotoNot, onOppnaFoto, onAvsluta, onStang,
}: {
  fragor: readonly Fraga[];
  /**
   * AVSLUTET (lugn runda, 2026-12-05): inga frågor ute på hygget — allt tas här, en gång. Det man varit vid är förvalt
   * (Fraga.forval), det man aldrig var nära står överst utan förval, och EN knapp "Resten stämmer" sparar förvalen.
   */
  avslut?: boolean;
  /** Öppna direkt i genomgången (Avsluta med något kvar). */
  startaGenomgang?: boolean;
  last: boolean;
  /** Obesvarade planpunkter som har en plats på kartan — de besvaras där. */
  kvarPaKartan: number;
  kvarProvytor: number;
  /** Får rundan avslutas när genomgången är klar? (räknat av sidan efter svaren) */
  kanAvsluta: boolean;
  onSvara: (id: string, status: PunktStatus) => void;
  onAvvikelse: (id: string) => void;
  /** Foto och anteckning på punkten (samma formulär som förut). */
  onFotoNot: (id: string) => void;
  onOppnaFoto: (id: string, index: number) => void;
  onAvsluta: () => void;
  onStang: () => void;
}) {
  const [ko, setKo] = useState<string[] | null>(() => (startaGenomgang && !last ? genomgangsKo(fragor) : null));
  const [steg, setSteg] = useState(0);
  // Grupperna frysts när arket öppnas: en rad man just svarat på flyttar sig inte under fingret, knappen blir bara ifylld.
  const [kvarVidStart] = useState<ReadonlySet<string>>(() => new Set(genomgangsKo(fragor)));
  const kvar = useMemo(() => fragor.filter((f) => !f.status), [fragor]);
  const listaKvar = useMemo(() => fragor.filter((f) => kvarVidStart.has(f.id)), [fragor, kvarVidStart]);
  const listaBesvarade = useMemo(() => fragor.filter((f) => !kvarVidStart.has(f.id)), [fragor, kvarVidStart]);

  const svara = (f: Fraga, s: PunktStatus) => {
    if (last) return;
    if (s === 'avvikelse') { onAvvikelse(f.id); return; }
    onSvara(f.id, s);
  };

  // GENOMGÅNGEN
  if (ko) {
    const koFragor = ko.map((id) => fragor.find((x) => x.id === id)).filter((x): x is Fraga => !!x);
    const klar = steg >= koFragor.length;
    const f = klar ? null : koFragor[steg];
    return (
      <Ark
        rubrik={klar ? 'Klart' : `${steg + 1} av ${koFragor.length}`}
        stang={klar ? 'Klar' : 'Avbryt'}
        onStang={onStang}
        fot={klar ? (
          kanAvsluta
            ? <button type="button" data-testid="genomgang-avsluta" onClick={onAvsluta} style={{ ...KNAPP.primar }}>Avsluta rundan</button>
            : <button type="button" onClick={() => { setKo(null); setSteg(0); }} style={{ ...KNAPP.sekundar }}>Visa listan</button>
        ) : (
          <button type="button" data-testid="genomgang-hoppa" onClick={() => setSteg((s) => s + 1)} style={{ ...KNAPP.tertiar, alignSelf: 'center' }}>Hoppa över</button>
        )}
      >
        <div data-testid="genomgang" style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xl, paddingTop: AVSTAND.m }}>
          <div style={{ height: 4, borderRadius: RADIE.rad, background: FARG.fyllning, overflow: 'hidden' }}>
            <div style={{ width: `${(Math.min(steg, koFragor.length) / Math.max(1, koFragor.length)) * 100}%`, height: '100%', background: FARG.text2 }} />
          </div>
          {f ? (
            <>
              <h3 data-testid="genomgang-fraga" style={{ margin: 0, ...TYP.titel, color: FARG.text }}>{f.rubrik}</h3>
              <SvarsKnappar fraga={f} stor last={last} onSvara={(s) => { svara(f, s); if (s !== 'avvikelse') setSteg((x) => x + 1); }} />
            </>
          ) : (
            <p style={{ margin: 0, ...TYP.text, color: FARG.text }}>
              {kanAvsluta
                ? 'Alla frågor är besvarade.'
                : [kvar.length > 0 && `${kvar.length} ${kvar.length === 1 ? 'fråga' : 'frågor'} hoppades över.`,
                   kvarPaKartan > 0 && `${kvarPaKartan} ${kvarPaKartan === 1 ? 'punkt' : 'punkter'} på kartan kvar.`,
                   kvarProvytor > 0 && `${kvarProvytor} ${kvarProvytor === 1 ? 'provyta' : 'provytor'} kvar.`]
                    .filter(Boolean).join(' ')}
            </p>
          )}
        </div>
      </Ark>
    );
  }

  // LISTAN
  const not = [
    kvarPaKartan > 0 && `${kvarPaKartan} ${kvarPaKartan === 1 ? 'punkt' : 'punkter'} på kartan – tryck på ${kvarPaKartan === 1 ? 'den' : 'dem'} där.`,
    kvarProvytor > 0 && `${kvarProvytor} ${kvarProvytor === 1 ? 'provyta' : 'provytor'} kvar – i rundan.`,
  ].filter(Boolean).join(' ');

  const rad = (f: Fraga) => {
    const foton = f.fotoUrler ?? [];
    return (
      <div key={f.id} data-testid="fraga-rad" data-punkt-id={f.id} style={{ padding: `${AVSTAND.m}px 0`, borderBottom: `1px solid ${FARG.linje}`, display: 'flex', flexDirection: 'column', gap: AVSTAND.s }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: AVSTAND.s }}>
          <span style={{ ...TYP.listtitel, color: FARG.text, minWidth: 0 }}>{f.rubrik}</span>
          {last
            ? (f.status && <span style={{ ...TYP.meta, color: FARG.text2, flexShrink: 0 }}>{BRICKSTATUS[f.status]?.ord ?? f.status}</span>)
            : (
              <button
                type="button"
                data-testid="fraga-fotonot"
                aria-label={`Foto och anteckning: ${f.rubrik}`}
                onClick={() => onFotoNot(f.id)}
                style={{ ...KNAPP.tertiar, flexShrink: 0, minWidth: TRAFFYTA.min, minHeight: TRAFFYTA.min, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}
              >
                <Ikon namn="edit_note" storlek={IKON.rad} farg="inherit" />
              </button>
            )}
        </div>
        {(f.kommentar || foton.length > 0) && (
          <div data-testid="fraga-innehall" style={{ display: 'flex', alignItems: 'flex-start', gap: AVSTAND.s }}>
            {f.kommentar && <span style={{ flex: 1, minWidth: 0, ...TYP.meta, color: FARG.text2, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{f.kommentar}</span>}
            {foton.length > 0 && (
              <div style={{ display: 'flex', gap: AVSTAND.xs, flexShrink: 0, marginLeft: 'auto' }}>
                {foton.map((url, i) => (
                  <button
                    key={url}
                    type="button"
                    data-foto-index={i}
                    aria-label={`Visa foto ${i + 1}`}
                    onClick={() => onOppnaFoto(f.id, i)}
                    style={{ width: TRAFFYTA.min, height: TRAFFYTA.min, padding: 0, border: 'none', background: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <img src={url} alt="" style={{ width: 36, height: 36, objectFit: 'cover', borderRadius: RADIE.rad }} />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {!last && <SvarsKnappar fraga={f} last={last} onSvara={(s) => svara(f, s)} />}
      </div>
    );
  };

  // AVSLUTET
  if (avslut && !last) {
    const forvalda = fragor.filter((f) => !f.status && f.forval);
    const osedda = listaKvar.filter((f) => !f.forval);
    const forvaldaVidStart = listaKvar.filter((f) => f.forval);
    const besvaradeAntal = fragor.filter((f) => f.status && !kvarVidStart.has(f.id)).length;
    const restenStammer = () => { for (const f of forvalda) onSvara(f.id, f.forval as PunktStatus); };
    const allaSvarade = kvar.length === 0;
    return (
      <Ark
        rubrik={allaSvarade ? 'Klart' : 'Innan du avslutar'}
        stang="Avbryt"
        onStang={onStang}
        fot={forvalda.length > 0 ? (
          <button type="button" data-testid="resten-stammer" onClick={restenStammer} style={{ ...KNAPP.primar }}>
            {osedda.some((f) => !f.status) ? `Resten stämmer · ${forvalda.length}` : 'Resten stämmer'}
          </button>
        ) : allaSvarade ? (
          <button type="button" data-testid="genomgang-avsluta" onClick={onAvsluta} disabled={!kanAvsluta} style={{ ...KNAPP.primar, ...(kanAvsluta ? null : INAKTIV) }}>
            Avsluta rundan
          </button>
        ) : undefined}
      >
        <div data-testid="avslut-lista" style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xl, paddingTop: AVSTAND.s }}>
          {osedda.length > 0 && (
            <Sektion rubrik="Du var inte vid de här" kort={false} not="Svara på dem, eller gå dit först.">
              {osedda.map(rad)}
            </Sektion>
          )}
          {forvaldaVidStart.length > 0 && (
            <Sektion rubrik="Stämmer" kort={false} not="Förvalt efter rundan. Ändra bara det som inte stämmer.">
              {forvaldaVidStart.map(rad)}
            </Sektion>
          )}
          {allaSvarade && (
            <p data-testid="avslut-klart" style={{ margin: 0, ...TYP.text, color: FARG.text }}>
              {kanAvsluta ? 'Allt är besvarat.' : `${kvarProvytor} ${kvarProvytor === 1 ? 'provyta' : 'provytor'} kvar – mät ${kvarProvytor === 1 ? 'den' : 'dem'} i rundan.`}
            </p>
          )}
          {besvaradeAntal > 0 && !allaSvarade && (
            <p style={{ margin: 0, ...TYP.meta, color: FARG.text2, ...TNUM }}>{besvaradeAntal} redan besvarade under rundan.</p>
          )}
        </div>
      </Ark>
    );
  }

  return (
    <Ark
      rubrik={last ? 'Frågorna' : kvar.length > 0 ? `${kvar.length} kvar` : 'Alla besvarade'}
      stang="Klar"
      onStang={onStang}
      fot={!last && kvar.length > 0 ? (
        <button type="button" data-testid="ga-igenom" onClick={() => { setKo(genomgangsKo(fragor)); setSteg(0); }} style={{ ...KNAPP.primar }}>
          Gå igenom {kvar.length}
        </button>
      ) : undefined}
    >
      <div data-testid="fragor-lista" style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xl, paddingTop: AVSTAND.s }}>
        {listaKvar.length > 0 && <Sektion rubrik="Kvar" kort={false}>{listaKvar.map(rad)}</Sektion>}
        {listaBesvarade.length > 0 && <Sektion rubrik="Besvarade" kort={false}>{listaBesvarade.map(rad)}</Sektion>}
        {fragor.length === 0 && <p style={{ margin: 0, ...TYP.text, color: FARG.text2 }}>Rundan har inga frågor att svara på här.</p>}
        {not && <p data-testid="fragor-not" style={{ margin: 0, ...TYP.meta, color: FARG.text2, ...TNUM }}>{not}</p>}
      </div>
    </Ark>
  );
}
