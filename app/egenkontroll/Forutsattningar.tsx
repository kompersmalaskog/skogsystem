'use client';

// Forutsattningsraden: vad som radde nar trakten kordes.
//
// VADRET HOR HEMMA I HEADERN, INTE I AVVIKELSEFORMULARET. Bredvid knappen dar
// man kryssar korspar som avvikelse laser hjarnan ursakten innan den har
// tittat pa sparet, och egenkontrollen blir en forklaringsmaskin i stallet
// for en kontroll. Har uppe ramar samma siffra in hela rundan utan att styra
// ett enskilt svar.
//
// RADEN BAR BADA NEDERBORDSTALEN, inte bara det fore. Hossjomala visar varfor:
// 11 mm foll de fjorton dygnen fore, men 43 mm foll MEDAN skotaren korde,
// varav 18,8 mm pa ett enda dygn. En rad med bara fore-talet hade beskrivit
// trakten som torr, vilket ar precis fel.
//
// Delas av rundvyn och dokumentet pa objektet sa de tva aldrig kan saga olika
// saker om samma runda - samma skal som ProvyteSammanstallning.

import { useEffect, useState } from 'react';
import { T } from '@/lib/listTema';
import { DAGAR_FORE, type VaderSnapshot } from '@/lib/egenkontrollvader';
import type { MaskinSnapshot } from '@/lib/egenkontroll';

import KorningArk from './KorningArk';
import { AVSTAND, TRAFFYTA, TYP } from '@/lib/design/tokens';
import { bandText, grader, kallaText, mm, period, saknasKort, saknasLangt } from '@/lib/egenkontrollForutsattningar';

function Rubrik({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: 0.6, color: T.t2, textTransform: 'uppercase', marginBottom: 4 }}>
      {children}
    </div>
  );
}

/** Dygnsserien. Fore-fonstret och skotningsfonstret ar visuellt atskilda —
 *  och namngivna under, sa fargen aldrig ar ensam informationsbarare. */
function Dygnsdiagram({ vader }: { vader: VaderSnapshot }) {
  const fore = vader.dygn.filter((d) => vader.skot_start != null && d.datum < vader.skot_start);
  const under = vader.dygn.filter((d) => vader.skot_start != null && d.datum >= vader.skot_start);
  if (fore.length === 0 && under.length === 0) return null;

  const topp = Math.max(1, ...vader.dygn.map((d) => d.nederbord_mm ?? 0));
  const HOJD = 56;

  const grupp = (dygn: typeof fore, farg: string) => (
    <div style={{ flex: dygn.length, display: 'flex', alignItems: 'flex-end', gap: 1, height: HOJD }}>
      {dygn.map((d) => (
        <div
          key={d.datum}
          title={`${d.datum}: ${d.nederbord_mm ?? 0} mm`}
          style={{
            flex: 1,
            // Minst 1 px sa ett torrt dygn syns som ett dygn, inte som en lucka.
            height: Math.max(1, Math.round(((d.nederbord_mm ?? 0) / topp) * HOJD)),
            background: farg,
            borderRadius: 1,
          }}
        />
      ))}
    </div>
  );

  return (
    <div style={{ margin: '10px 0 8px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10 }}>
        {grupp(fore, T.t2)}
        {grupp(under, T.blue)}
      </div>
      <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
        <div style={{ flex: fore.length, fontSize: 11.5, color: T.t2 }}>
          {fore.length} dygn före
        </div>
        <div style={{ flex: under.length, fontSize: 11.5, color: T.blue }}>
          {under.length} dygn skotning
        </div>
      </div>
      <div style={{ fontSize: 11.5, color: T.t2, marginTop: 2 }}>
        Högsta dygn {mm(topp)}
      </div>
    </div>
  );
}

type KordRad = { id: string; etikett: string; text: string };

function Innehall({ vader, maskiner, korda = [] }: { vader: VaderSnapshot | null; maskiner: MaskinSnapshot | null; korda?: KordRad[] }) {
  // Maskinen som KÖRDE här (appens körspår) går före det planeraren skrev; finns ingen av dem står "uppgift saknas".
  const kord = (id: string) => korda.find((k) => k.id === id)?.text ?? null;
  const ok = vader?.status === 'ok';
  return (
    <div style={{ paddingTop: 10 }}>
      {ok && vader ? (
        <>
          <Rubrik>Nederbörd</Rubrik>
          <div style={{ fontSize: 40, fontWeight: 700, letterSpacing: -1, lineHeight: 1.1 }}>
            {mm(vader.mm_fore)}
          </div>
          <div style={{ fontSize: 13.5, color: T.t2, lineHeight: 1.45 }}>
            de {DAGAR_FORE} dygnen före skotningen började
          </div>

          <Dygnsdiagram vader={vader} />

          <div style={{ fontSize: 14.5, lineHeight: 1.6 }}>
            <div>
              <span style={{ fontWeight: 600 }}>{mm(vader.mm_under)}</span>
              <span style={{ color: T.t2 }}> under skotningen{period(vader.skot_start, vader.skot_slut) ? ` (${period(vader.skot_start, vader.skot_slut)})` : ''}</span>
            </div>
            {/* Ingen tjale-flagga. Tjale ar ett MARKtillstand - en luftgrad
                under noll ar inte samma sak, och Hossjomalas enda minusgrad
                lag tio dygn fore fonstret. Vyn skriver ut det den vet. */}
            <div style={{ color: T.t2 }}>
              {vader.frostnatter == null
                ? 'Temperatur saknas'
                : `${vader.frostnatter} frostnätter under skotningen, lägsta ${grader(vader.min_temp)}`}
            </div>
            {period(vader.skord_start, vader.skord_slut) && (
              <div style={{ color: T.t2 }}>
                Skördat {period(vader.skord_start, vader.skord_slut)}
                {kallaText(vader.skord_kalla) ? ` (${kallaText(vader.skord_kalla)})` : ''}
              </div>
            )}
            {/* KALLAN SAGS UT nar datumen kommer ur korsparet. Den sammanfallda
                raden ovan haller sig kort (tre fakta pa en telefon ryms inte med
                ett tillagg till); har, och i A4-rapporten, star det i sin helhet.
                Maskindatan ar normalfallet och far inget tillagg. */}
            {kallaText(vader.skot_kalla) && (
              <div style={{ color: T.t2 }}>
                Skotningsdatumen kommer ur appens körspår — vilka dagar appen såg
                skotaren på trakten, inte vilka dagar maskinens filer visar.
              </div>
            )}
          </div>
        </>
      ) : (
        <div style={{ fontSize: 14, color: T.orange, lineHeight: 1.5 }}>
          {saknasLangt(vader)}
        </div>
      )}

      {maskiner && (
        <div style={{ marginTop: 14 }}>
          <Rubrik>Maskiner</Rubrik>
          <div style={{ fontSize: 14.5, lineHeight: 1.6 }}>
            <div>
              <span style={{ color: T.t2 }}>Skördare </span>
              {kord('maskin-skordare') ?? maskiner.skordare_maskin ?? 'uppgift saknas'}
              <span style={{ color: T.t2 }}> · {bandText(maskiner.skordare_band, maskiner.skordare_band_par)}</span>
            </div>
            <div>
              <span style={{ color: T.t2 }}>Skotare </span>
              {kord('maskin-skotare') ?? maskiner.skotare_maskin ?? 'uppgift saknas'}
              <span style={{ color: T.t2 }}> · {bandText(maskiner.skotare_band, maskiner.skotare_band_par)}</span>
              {/* Breddat lastreder och extra vagn visas BARA nar de ar sanna.
                  Ett falskt varde kommer fran samma formularsdefault som
                  bandfaltet (components/planering/PlannerKarna.tsx) och duger inte som
                  underlag for att pasta motsatsen. */}
              {maskiner.skotare_lastreder_breddat === true && (
                <span style={{ color: T.t2 }}> · breddat lastreder</span>
              )}
              {maskiner.skotare_extra_vagn === true && (
                <span style={{ color: T.t2 }}> · extra vagn</span>
              )}
            </div>
            {(maskiner.barighet || maskiner.terrang) && (
              <div style={{ color: T.t2 }}>
                {maskiner.barighet && `Bärighet ${maskiner.barighet}`}
                {maskiner.barighet && maskiner.terrang && ' · '}
                {maskiner.terrang && `terräng ${maskiner.terrang}`}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Forutsattningar({
  vader,
  maskiner,
  rundaId,
  /** true = dokumentet: alltid utfallt, ingen knapp, ingen ihagkomst. */
  kompakt,
  kordaMaskiner,
  objektId,
}: {
  /** Ger raden "Så kördes trakten" (skiss tavla 4). Bara i rundvyn, aldrig i dokumentet. */
  objektId?: string;
  /** Maskinerna som körde här enligt körspåret ("Giant 19–20 nov"). */
  kordaMaskiner?: KordRad[];
  vader: VaderSnapshot | null;
  maskiner: MaskinSnapshot | null;
  rundaId: string;
  kompakt?: boolean;
}) {
  // UTFALLD FORSTA GANGEN, sedan som man valde. Man ska se forutsattningarna
  // en gang och slippa dem resten av rundan. Nyckeln ar per RUNDA, sa en ny
  // runda pa samma objekt borjar utfalld igen.
  const nyckel = `egenkontroll_forutsattningar_${rundaId}`;
  const [oppen, setOppen] = useState(true);
  const [visaKorning, setVisaKorning] = useState(false);

  // Lases i en effekt, inte i useState-initieraren: servern har ingen
  // localStorage och ett annat startvarde dar ger hydreringsvarning.
  useEffect(() => {
    if (kompakt) return;
    try {
      const sparat = localStorage.getItem(nyckel);
      if (sparat === '0') setOppen(false);
    } catch { /* privat lage - da far den vara utfalld */ }
  }, [nyckel, kompakt]);

  const vaxla = () => {
    setOppen((f) => {
      const nytt = !f;
      try { localStorage.setItem(nyckel, nytt ? '1' : '0'); } catch { /* ignore */ }
      return nytt;
    });
  };

  if (!vader && !maskiner) return null;

  const ok = vader?.status === 'ok';
  const nar = ok ? period(vader!.skot_start, vader!.skot_slut) : null;
  const delar = [
    nar ? `Skotat ${nar}` : saknasKort(vader),
    // Bada talen. Se filhuvudet.
    ok ? `${mm(vader!.mm_fore)} före, ${mm(vader!.mm_under)} under` : null,
    // Skotarens band - raden handlar om skotningen, och det ar skotaren som
    // gjort sparen man star och tittar pa.
    maskiner ? bandText(maskiner.skotare_band, maskiner.skotare_band_par) : null,
  ].filter(Boolean);

  if (kompakt) {
    return (
      <div style={{ fontFamily: T.ff }}>
        <Innehall vader={vader} maskiner={maskiner} korda={kordaMaskiner} />
      </div>
    );
  }

  return (
    <div style={{ background: T.group, borderRadius: 12, padding: '2px 14px 12px', marginBottom: 10, fontFamily: T.ff }}>
      <button
        onClick={vaxla}
        aria-expanded={oppen}
        style={{
          display: 'flex', alignItems: 'center', gap: 10, width: '100%',
          minHeight: 44, padding: 0, border: 'none', background: 'transparent',
          color: T.t1, fontFamily: T.ff, textAlign: 'left',
        }}
      >
        <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, lineHeight: 1.45, color: ok ? T.t1 : T.orange }}>
          {delar.join(' · ')}
        </span>
        <span
          className="material-symbols-outlined"
          aria-hidden="true"
          style={{ fontSize: 22, color: T.t2, transform: oppen ? 'rotate(180deg)' : 'none' }}
        >
          expand_more
        </span>
      </button>

      {oppen && <Innehall vader={vader} maskiner={maskiner} korda={kordaMaskiner} />}
      {oppen && objektId && (
        <button
          onClick={() => setVisaKorning(true)}
          data-testid="sa-kordes-trakten"
          style={{
            display: 'flex', alignItems: 'center', gap: AVSTAND.s, width: '100%', minHeight: TRAFFYTA.min,
            marginTop: AVSTAND.s, padding: 0, border: 'none', borderTop: `0.5px solid ${T.sep}`,
            background: 'transparent', color: T.t1, fontFamily: T.ff, ...TYP.text, textAlign: 'left',
          }}
        >
          <span style={{ flex: 1 }}>Så kördes trakten</span>
          <span style={{ ...TYP.meta, color: T.t2 }}>dag för dag</span>
          <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: 22, color: T.t2 }}>chevron_right</span>
        </button>
      )}
      {visaKorning && objektId && <KorningArk objektId={objektId} vader={vader} onStang={() => setVisaKorning(false)} />}
    </div>
  );
}
