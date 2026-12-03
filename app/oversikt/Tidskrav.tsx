'use client';
// MARKÄGARE VILL … i Översikten (Martin 2026-12-03): lägga in markägarens tidskrav under telefonsamtalet, och se alla krav i en kalender.
// All logik (fönster, ord, orange/rött, sökning) bor i lib/tidskrav/tidskrav.ts; läsning och skrivning i lib/tidskrav/data.ts.
//
//   TidskravInmatning  arket "Markägaren vill": VEM (sök trakt/markägare, eller nytt namn) · VAD · NÄR · anteckning · Spara.
//                      Fyra tryck plus sökningen: träffen, vad, månaden, Spara. Öppnat från en trakt är VEM redan ifyllt.
//   TidskravPanel      kalendern: ‹ Februari 2027 ›, dagarna med en prick där ett krav slutar/börjar, och månadens krav som rader.
//                      Ett tryck på raden öppnar trakten (okopplat krav: kravets eget ark, där det kopplas till trakten).
//   TidskravSektion    kraven på EN trakt, i objekt-arket — samma rader, samma ord.
//   TidskravKravArk    ett krav: bocka av, koppla till trakt, ta bort (bara admin).
// Selektorerna i <style> har inga citattecken (React escapar dem vid serverrendering).

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AVSTAND, FARG, INAKTIV, KNAPP, RADIE, TNUM, TRAFFYTA, TYP, VIKT } from '@/lib/design/tokens';
import Ark from '@/components/design/Ark';
import Sektion from '@/components/design/Sektion';
import Rad from '@/components/design/Rad';
import Falt from '@/components/design/Falt';
import Flikkontroll from '@/components/design/Flikkontroll';
import Manadsvaljare from '@/components/design/Manadsvaljare';
import {
  VAD, NAR, MANAD_LANG, vadForTyp, mening, vemVar, lage, manadensKrav, manadsRutor, manadsVal, saknas, tillRad, sok, varstaTon,
  type Tidskrav, type TidskravTrakt, type TidskravTon, type TidskravVad, type NarTyp, type NyttKrav, type SokObjekt, type SokTraff,
} from '@/lib/tidskrav/tidskrav';

export const TIDSKRAV_SIDOKOLUMN_FRAN_PX = 1100;
const BREDD_PX = 360;

/** Tonens färg. Tyst och klart har ingen färg — orden bär dem. */
export const tonFarg = (t: TidskravTon): string => (t === 'rod' ? FARG.rod : t === 'orange' ? FARG.orange : FARG.text2);

// ---- Raden: samma överallt ----------------------------------------------------------------------------------------------------

function KravUnder({ k, l, idag, medVem }: { k: Tidskrav; l: { ton: TidskravTon; text: string }; idag: string; medVem: string | null }) {
  return (
    <span style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
      {medVem && <span style={{ color: FARG.text2 }}>{mening(k, idag)}</span>}
      {l.text && (
        <span style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.xs, color: tonFarg(l.ton) }}>
          {(l.ton === 'rod' || l.ton === 'orange') && <span aria-hidden="true" style={{ width: AVSTAND.s, height: AVSTAND.s, borderRadius: RADIE.cirkel, background: tonFarg(l.ton), flexShrink: 0 }} />}
          {l.text}
        </span>
      )}
      {k.anteckning && <span style={{ color: FARG.text2, overflowWrap: 'anywhere' }}>”{k.anteckning}”</span>}
    </span>
  );
}

// ---- Inmatningen ---------------------------------------------------------------------------------------------------------------

type Vem = { typ: 'objekt'; id: string; namn: string } | { typ: 'ny'; namn: string; plats: string };

function Valrutor<T extends string>({ val, aktiv, onVal, kolumner, etikett }: { val: readonly (readonly [T, string])[]; aktiv: T | null; onVal: (v: T) => void; kolumner: number; etikett: string }) {
  return (
    <div role="radiogroup" aria-label={etikett} style={{ display: 'grid', gridTemplateColumns: `repeat(${kolumner}, minmax(0, 1fr))`, gap: AVSTAND.xs, background: FARG.linje, borderRadius: RADIE.rad, padding: AVSTAND.xs }}>
      {val.map(([id, text]) => {
        const vald = id === aktiv;
        return (
          <button key={id} type="button" role="radio" aria-checked={vald} onClick={() => onVal(id)}
            style={{ minHeight: TRAFFYTA.min, padding: `0 ${AVSTAND.s}px`, borderRadius: RADIE.rad, border: 'none', ...TYP.text, fontWeight: vald ? VIKT.halvfet : VIKT.normal, cursor: 'pointer', fontFamily: 'inherit', background: vald ? FARG.fyllning : 'transparent', color: vald ? FARG.text : FARG.text2, whiteSpace: 'nowrap' }}>
            {text}
          </button>
        );
      })}
    </div>
  );
}

const Etikett = ({ children }: { children: React.ReactNode }) => <div style={{ ...TYP.micro, color: FARG.text2, margin: `${AVSTAND.l}px 0 ${AVSTAND.s}px` }}>{children}</div>;

/** VAD · NÄR · anteckning — samma fält när ett krav läggs in och när det ändras (inmatningen och listan "Lovat markägarna"). */
export function KravFalt({ vad, setVad, narTyp, bytNarTyp, datum, setDatum, anteckning, setAnteckning, idag }: {
  vad: TidskravVad | null; setVad: (v: TidskravVad) => void;
  narTyp: NarTyp; bytNarTyp: (t: NarTyp) => void;
  datum: string | null; setDatum: (d: string | null) => void;
  anteckning: string; setAnteckning: (s: string) => void;
  idag: string;
}) {
  // Sex månader framåt; ett krav som ändras på en månad utanför dem har kvar sin månad som första val.
  const manader = useMemo(() => {
    const m = manadsVal(idag);
    if (narTyp === 'manad' && datum && !m.some((x) => x.datum === datum)) {
      const namn = MANAD_LANG[Number(datum.slice(5, 7)) - 1];
      m.unshift({ datum, text: `${namn[0].toUpperCase()}${namn.slice(1, 3)} ${datum.slice(0, 4)}` });
    }
    return m;
  }, [idag, narTyp, datum]);
  return (
    <>
      {/* VAD */}
      <Etikett>Vad</Etikett>
      <Valrutor etikett="Vad markägaren vill" val={VAD} aktiv={vad} onVal={setVad} kolumner={2} />

      {/* NÄR */}
      <Etikett>När</Etikett>
      <Flikkontroll flikar={NAR} aktiv={narTyp} onVal={bytNarTyp} />
      <div style={{ marginTop: AVSTAND.s }}>
        {narTyp === 'manad'
          ? <Valrutor etikett="Månad" val={manader.map((m) => [m.datum, m.text] as const)} aktiv={datum} onVal={setDatum} kolumner={3} />
          : <Falt etikett={narTyp === 'senast' ? 'Klart senast' : 'Får börja tidigast'} typ="date" value={datum ?? ''} onChange={(v) => setDatum(v || null)} />}
      </div>

      {/* ANTECKNING */}
      <Etikett>Anteckning (valfri)</Etikett>
      <textarea value={anteckning} onChange={(e) => setAnteckning(e.target.value)} rows={2} aria-label="Anteckning"
        placeholder="T.ex. ska plantera v. 14"
        style={{ width: '100%', boxSizing: 'border-box', minHeight: TRAFFYTA.min * 2, padding: `${AVSTAND.m}px ${AVSTAND.l}px`, background: FARG.fyllning, border: 'none', borderRadius: RADIE.rad, color: FARG.text, ...TYP.text, fontFamily: 'inherit', resize: 'vertical', outline: 'none' }} />
      <div style={{ ...TYP.meta, color: FARG.text2, margin: `${AVSTAND.xs}px ${AVSTAND.xs}px 0` }}>Tryck på mikrofonen på tangentbordet för att prata in den.</div>
    </>
  );
}

export function TidskravInmatning({ objekt, krav, forval, idag, onSpara, onStang }: {
  objekt: readonly SokObjekt[];
  krav: readonly Tidskrav[];
  /** Öppnat från en trakt: VEM är redan vald (och VAD ur traktens typ). */
  forval?: { id: string; namn: string; typ?: string | null } | null;
  idag: string;
  /** Sparar raden; svarar null när den landat, annars felet i klartext. */
  onSpara: (rad: ReturnType<typeof tillRad>) => Promise<string | null>;
  onStang: () => void;
}) {
  const [vem, setVem] = useState<Vem | null>(forval ? { typ: 'objekt', id: forval.id, namn: forval.namn } : null);
  const [q, setQ] = useState('');
  // VAD följer trakten (en slutavverkning är en slutavverkning) — förvalt, går att byta, och sparas först på Spara.
  const [vad, setVad] = useState<TidskravVad | null>(vadForTyp(forval?.typ));
  const [narTyp, setNarTyp] = useState<NarTyp>('manad');
  const [datum, setDatum] = useState<string | null>(null);
  const [anteckning, setAnteckning] = useState('');
  const [sparar, setSparar] = useState(false);
  const [fel, setFel] = useState<string | null>(null);

  const traffar = useMemo(() => sok(q, objekt, krav, 6), [q, objekt, krav]);
  const nytt: NyttKrav = {
    objekt_id: vem?.typ === 'objekt' ? vem.id : null,
    markagare: vem?.typ === 'ny' ? vem.namn : null,
    plats_text: vem?.typ === 'ny' ? vem.plats : null,
    vad, nar_typ: narTyp, datum, anteckning,
  };
  const kvar = saknas(nytt);

  const valjTraff = (t: SokTraff) => {
    setVem(t.typ === 'objekt' ? { typ: 'objekt', id: t.id, namn: t.titel } : { typ: 'ny', namn: t.namn, plats: t.plats ?? '' }); setQ('');
    if (t.typ === 'objekt' && t.vad) setVad(t.vad);
  };
  const bytNarTyp = (t: NarTyp) => { if (t !== narTyp) { setNarTyp(t); setDatum(null); } };

  const spara = async () => {
    if (kvar || sparar) return;
    setSparar(true); setFel(null);
    const svar = await onSpara(tillRad(nytt));
    setSparar(false);
    if (svar) setFel(svar); else onStang();
  };

  return (
    <Ark rubrik="Markägaren vill" onStang={onStang}
      fot={<>
        {fel && <div role="alert" style={{ ...TYP.meta, color: FARG.orange }}>{fel}</div>}
        <button type="button" onClick={spara} disabled={!!kvar || sparar} aria-disabled={!!kvar || sparar}
          style={{ ...KNAPP.primar, ...(kvar || sparar ? INAKTIV : null) }}>{sparar ? 'Sparar …' : 'Spara'}</button>
      </>}>
      {/* VEM */}
      <Etikett>Vem</Etikett>
      {vem ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: AVSTAND.s, minHeight: TRAFFYTA.min, padding: `0 ${AVSTAND.l}px`, background: FARG.fyllning, borderRadius: RADIE.rad }}>
          <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <span style={{ ...TYP.listtitel, overflowWrap: 'anywhere' }}>{vem.namn}</span>
            {vem.typ === 'ny' && <span style={{ ...TYP.meta, color: FARG.text2 }}>Ingen trakt än · kopplas senare</span>}
          </span>
          {!forval && <button type="button" onClick={() => { setVem(null); }} style={KNAPP.tertiar}>Ändra</button>}
        </div>
      ) : (
        <>
          <Falt etikett="Trakt eller markägare" value={q} onChange={setQ} placeholder="Skriv några bokstäver" autoFocus />
          {q.trim().length >= 2 && (
            <div data-tidskrav-traffar="" style={{ background: FARG.upphojt, borderRadius: RADIE.kort, marginTop: -AVSTAND.s, overflow: 'hidden' }}>
              {traffar.map((t) => (
                <Rad key={t.typ === 'objekt' ? t.id : `m:${t.namn}|${t.plats ?? ''}`} titel={t.typ === 'objekt' ? t.titel : t.namn} under={t.under ?? undefined}
                  onTryck={() => valjTraff(t)} pil={false} />
              ))}
              <Rad titel={<span style={{ color: FARG.bla }}>+ Ny markägare: {q.trim()}</span>} under="Ingen trakt än — kopplas senare" pil={false} sista
                onTryck={() => { setVem({ typ: 'ny', namn: q.trim(), plats: '' }); setQ(''); }} />
            </div>
          )}
        </>
      )}
      {vem?.typ === 'ny' && (
        <div style={{ marginTop: AVSTAND.m }}>
          <Falt etikett="Var? (valfritt)" value={vem.plats} onChange={(v) => setVem({ ...vem, plats: v })} placeholder="By eller fastighet" />
        </div>
      )}

      <KravFalt vad={vad} setVad={setVad} narTyp={narTyp} bytNarTyp={bytNarTyp} datum={datum} setDatum={setDatum} anteckning={anteckning} setAnteckning={setAnteckning} idag={idag} />
      {kvar && <div style={{ ...TYP.meta, color: FARG.text2, margin: `${AVSTAND.l}px ${AVSTAND.xs}px 0` }}>{kvar}</div>}
    </Ark>
  );
}

// ---- Ett krav: bocka av, koppla, ta bort ---------------------------------------------------------------------------------------

export function TidskravKravArk({ k, traktNamn, trakt, objekt, idag, kanRedigera, onBocka, onKoppla, onTaBort, onOppnaTrakt, onStang }: {
  k: Tidskrav;
  traktNamn: string | null;
  trakt: TidskravTrakt | null;
  objekt: readonly SokObjekt[];
  idag: string;
  kanRedigera: boolean;
  onBocka: (klar: boolean) => Promise<string | null>;
  onKoppla: (objektId: string) => Promise<string | null>;
  onTaBort: () => Promise<string | null>;
  onOppnaTrakt: ((id: string) => void) | null;
  onStang: () => void;
}) {
  const l = lage(k, trakt, idag);
  const [q, setQ] = useState('');
  const [koppla, setKoppla] = useState(false);
  const [taBortFraga, setTaBortFraga] = useState(false);
  const [arbetar, setArbetar] = useState(false);
  const [fel, setFel] = useState<string | null>(null);
  const traffar = useMemo(() => sok(q, objekt, [], 6).filter((t): t is Extract<SokTraff, { typ: 'objekt' }> => t.typ === 'objekt'), [q, objekt]);
  const kor = async (f: () => Promise<string | null>, stang = false) => {
    setArbetar(true); setFel(null);
    const svar = await f(); setArbetar(false);
    if (svar) setFel(svar); else if (stang) onStang();
  };
  return (
    <Ark rubrik={mening(k, idag)} onStang={onStang} stang="Klar">
      <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs, marginBottom: AVSTAND.l }}>
        <div style={{ ...TYP.listtitel }}>{vemVar(k, traktNamn)}</div>
        <div style={{ ...TYP.meta }}><KravUnder k={k} l={l} idag={idag} medVem={null} /></div>
      </div>
      {fel && <div role="alert" style={{ ...TYP.meta, color: FARG.orange, marginBottom: AVSTAND.m }}>{fel}</div>}

      {k.objekt_id && onOppnaTrakt && (
        <button type="button" onClick={() => onOppnaTrakt(k.objekt_id!)} style={{ ...KNAPP.sekundar, marginBottom: AVSTAND.s }}>Öppna trakten</button>
      )}

      {kanRedigera && !k.objekt_id && (koppla ? (
        <>
          <Falt etikett="Vilken trakt?" value={q} onChange={setQ} placeholder="Skriv några bokstäver" autoFocus />
          {traffar.length > 0 && (
            <div style={{ background: FARG.upphojt, borderRadius: RADIE.kort, marginTop: -AVSTAND.s, marginBottom: AVSTAND.l, overflow: 'hidden' }}>
              {traffar.map((t, i) => <Rad key={t.id} titel={t.titel} under={t.under ?? undefined} pil={false} sista={i === traffar.length - 1}
                onTryck={() => kor(() => onKoppla(t.id), true)} />)}
            </div>
          )}
        </>
      ) : (
        <button type="button" onClick={() => setKoppla(true)} style={{ ...KNAPP.sekundar, marginBottom: AVSTAND.s }}>Koppla till trakt</button>
      ))}

      {kanRedigera && (
        <button type="button" disabled={arbetar} onClick={() => kor(() => onBocka(!k.klar_at))} style={{ ...KNAPP.sekundar, marginBottom: AVSTAND.s, ...(arbetar ? INAKTIV : null) }}>
          {k.klar_at ? 'Öppna igen' : 'Bocka av – klart eller inte aktuellt'}
        </button>
      )}
      {kanRedigera && (taBortFraga ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s, marginTop: AVSTAND.m }}>
          <div style={{ ...TYP.text }}>Ta bort kravet? Gör det bara om det var fel inmatat.</div>
          <div style={{ display: 'flex', gap: AVSTAND.l }}>
            <button type="button" disabled={arbetar} onClick={() => kor(onTaBort, true)} style={KNAPP.destruktiv}>Ta bort</button>
            <button type="button" onClick={() => setTaBortFraga(false)} style={KNAPP.lank}>Avbryt</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setTaBortFraga(true)} style={{ ...KNAPP.destruktiv, marginTop: AVSTAND.s }}>Ta bort</button>
      ))}
    </Ark>
  );
}

// ---- Kraven på en trakt (objekt-arket) -----------------------------------------------------------------------------------------

export function TidskravSektion({ krav, trakt, idag, kanRedigera, onNytt, onOppna }: {
  krav: readonly Tidskrav[];
  trakt: TidskravTrakt;
  idag: string;
  kanRedigera: boolean;
  onNytt: () => void;
  onOppna: (k: Tidskrav) => void;
}) {
  if (!krav.length && !kanRedigera) return null;
  const rader = krav.map((k) => ({ k, l: lage(k, trakt, idag) }));
  return (
    <div data-tidskrav-trakt="" style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ ...TYP.micro, color: FARG.text2 }}>Markägaren vill</div>
        {kanRedigera && <button type="button" onClick={onNytt} style={KNAPP.tertiar}>+ Lägg till</button>}
      </div>
      {rader.length === 0 && <div style={{ ...TYP.meta, color: FARG.text2 }}>Inget inlagt.</div>}
      {rader.map(({ k, l }) => (
        <button key={k.id} type="button" onClick={() => onOppna(k)}
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: AVSTAND.s, minHeight: TRAFFYTA.min, padding: 0, border: 'none', background: 'none', color: FARG.text, fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
          <span style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs, minWidth: 0 }}>
            <span style={{ ...TYP.text, color: l.ton === 'klar' ? FARG.text2 : FARG.text }}>{mening(k, idag)}</span>
            <span style={{ ...TYP.meta }}><KravUnder k={k} l={l} idag={idag} medVem={null} /></span>
          </span>
          <span aria-hidden="true" style={{ color: FARG.text3 }}>›</span>
        </button>
      ))}
    </div>
  );
}

// ---- Kalendern ----------------------------------------------------------------------------------------------------------------

const CSS = `
.tk { position: absolute; inset: 0; z-index: 9; overflow-y: auto; background: ${FARG.bg}; color: ${FARG.text}; }
@media (min-width: ${TIDSKRAV_SIDOKOLUMN_FRAN_PX}px) {
  .tk { right: auto; width: ${BREDD_PX}px; border-right: 1px solid ${FARG.linje}; }
  .sheet-upp { left: ${BREDD_PX}px !important; }
}
`;
const VECKODAGAR = ['M', 'T', 'O', 'T', 'F', 'L', 'S'];

export function TidskravPanel({ krav, lasning, trakt, traktNamn, idag, start, kanRedigera, onNytt, onOppnaKrav, onStang, onForsok, onLista }: {
  krav: readonly Tidskrav[];
  lasning: 'ok' | 'laddar' | 'saknas' | 'fel';
  trakt: (id: string) => TidskravTrakt | null;
  traktNamn: (id: string) => string | null;
  idag: string;
  start: { ar: number; man: number };
  kanRedigera: boolean;
  onNytt: () => void;
  onOppnaKrav: (k: Tidskrav) => void;
  onStang: () => void;
  onForsok: () => void;
  /** "Lovat markägarna": alla löften som inte är klara, per kategori och månad, att läsa och ändra (./LovatSida; A4:n finns där). */
  onLista?: () => void;
}) {
  const [manad, setManad] = useState(start);
  const forraStart = useRef(start);
  useEffect(() => { // ett nytt krav sparat i en annan månad: kalendern går dit
    if (start.ar !== forraStart.current.ar || start.man !== forraStart.current.man) { forraStart.current = start; setManad(start); }
  }, [start]);
  const stega = (n: number) => setManad((m) => { const i = m.ar * 12 + (m.man - 1) + n; return { ar: Math.floor(i / 12), man: (i % 12) + 1 }; });

  const rader = useMemo(() => manadensKrav(krav, manad.ar, manad.man, trakt, idag), [krav, manad, trakt, idag]);
  const perDag = useMemo(() => {
    const m = new Map<number, TidskravTon[]>();
    for (const r of rader) if (r.dag != null) m.set(r.dag, [...(m.get(r.dag) ?? []), r.lage.ton]);
    return m;
  }, [rader]);
  const helaManaden = rader.filter((r) => r.dag == null);
  const daterade = rader.filter((r) => r.dag != null);
  const behover = useMemo(() => krav.filter((k) => { const t = lage(k, k.objekt_id ? trakt(k.objekt_id) : null, idag).ton; return t === 'rod' || t === 'orange'; }).length, [krav, trakt, idag]);
  const idagDag = Number(idag.slice(8, 10)); const idagHar = Number(idag.slice(0, 4)) === manad.ar && Number(idag.slice(5, 7)) === manad.man;
  const namn = MANAD_LANG[manad.man - 1];

  const kravRad = (r: (typeof rader)[number], sista: boolean) => (
    <Rad key={r.krav.id} titel={vemVar(r.krav, r.krav.objekt_id ? traktNamn(r.krav.objekt_id) : null)} sista={sista} dampad={r.lage.ton === 'klar'}
      under={<KravUnder k={r.krav} l={r.lage} idag={idag} medVem="ja" />}
      onTryck={() => onOppnaKrav(r.krav)} attr={{ 'data-tidskrav-rad': r.krav.id }} />
  );

  return (
    <aside className="tk" aria-label="Markägaren vill">
      <style>{CSS}</style>
      <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.l, padding: `${AVSTAND.l}px ${AVSTAND.sidmarginal}px ${AVSTAND.xxl}px` }}>
        <button type="button" onClick={onStang} style={{ ...KNAPP.lank, alignSelf: 'flex-start', padding: 0 }}>‹ Kartan</button>
        <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
          <div style={{ ...TYP.titel }}>Markägaren vill</div>
          {lasning === 'ok' && (
            <div style={{ ...TYP.meta, color: behover ? FARG.orange : FARG.text2 }}>
              {behover ? `${behover} krav behöver dig` : krav.length ? 'Inget som brådskar' : 'Inga krav inlagda'}
            </div>
          )}
        </div>
        {kanRedigera && lasning === 'ok' && <button type="button" onClick={onNytt} style={KNAPP.primar}>+ Markägare vill …</button>}
        {onLista && lasning === 'ok' && krav.some((k) => !k.klar_at) && (
          <button type="button" onClick={onLista} data-tidskrav-lista="" style={KNAPP.sekundar}>Lovat markägarna – lista och A4</button>
        )}

        {lasning === 'laddar' && <div style={{ ...TYP.meta, color: FARG.text2 }}>Läser markägarnas krav …</div>}
        {lasning === 'saknas' && <div style={{ ...TYP.text, color: FARG.text2 }}>Markägarnas krav är inte aktiverade än. De kommer när databasen uppdaterats.</div>}
        {lasning === 'fel' && (
          <div role="alert" style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
            <div style={{ ...TYP.text, color: FARG.orange }}>Kunde inte läsa markägarnas krav.</div>
            <button type="button" onClick={onForsok} style={{ ...KNAPP.tertiar, alignSelf: 'flex-start' }}>Försök igen</button>
          </div>
        )}

        {lasning === 'ok' && (<>
          <div>
            <Manadsvaljare etikett={`${namn[0].toUpperCase()}${namn.slice(1)} ${manad.ar}`} onBakat={() => stega(-1)} onFramat={() => stega(1)} />
            <div role="grid" aria-label={`${namn} ${manad.ar}`} data-tidskrav-kalender="" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', rowGap: AVSTAND.xs, marginTop: AVSTAND.s }}>
              {VECKODAGAR.map((d, i) => <div key={`h${i}`} role="columnheader" style={{ ...TYP.micro, color: FARG.text3, textAlign: 'center' }}>{d}</div>)}
              {manadsRutor(manad.ar, manad.man).flat().map((dag, i) => {
                const ton = dag ? varstaTon(perDag.get(dag) ?? []) : null;
                const arIdag = idagHar && dag === idagDag;
                return (
                  <div key={i} role="gridcell" aria-label={dag ? `${dag} ${namn}${ton ? ` · ${ton === 'rod' ? 'tiden har gått' : ton === 'orange' ? 'närmar sig' : 'krav'}` : ''}` : undefined}
                    style={{ minHeight: TRAFFYTA.min, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: AVSTAND.xs, ...TYP.meta, ...TNUM, color: dag ? FARG.text : 'transparent' }}>
                    <span style={{ width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: RADIE.cirkel, boxShadow: arIdag ? `inset 0 0 0 1.5px ${FARG.text}` : undefined, fontWeight: arIdag ? VIKT.halvfet : VIKT.normal }}>{dag ?? ''}</span>
                    <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: RADIE.cirkel, background: ton && ton !== 'klar' ? (ton === 'tyst' ? FARG.text2 : tonFarg(ton)) : 'transparent' }} />
                  </div>
                );
              })}
            </div>
          </div>

          {rader.length === 0 && (
            <div style={{ ...TYP.meta, color: FARG.text2 }}>Inga krav i {namn}. {kanRedigera ? 'Lägg in dem med + Markägare vill … när markägaren ringer.' : ''}</div>
          )}
          {helaManaden.length > 0 && (
            <Sektion rubrik={`Hela ${namn}`}>
              {helaManaden.map((r, i) => kravRad(r, i === helaManaden.length - 1))}
            </Sektion>
          )}
          {daterade.length > 0 && (
            <Sektion rubrik="Datum">
              {daterade.map((r, i) => kravRad(r, i === daterade.length - 1))}
            </Sektion>
          )}
        </>)}
      </div>
    </aside>
  );
}
