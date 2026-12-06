'use client';
// LOVAT MARKÄGARNA på skärmen (Martin 2026-12-03: "så här i datan som ett A4 utan att jag skriver ut det, kan redigera i det").
// Samma innehåll och ordning som A4:n — EN gruppering, `lovat()` i lib/tidskrav/a4 — per kategori och månad, det som gått över tiden först.
// Ett tryck på en rad fäller ut den: VAD · NÄR · anteckning (samma fält som när kravet lades in, `KravFalt`), Spara, och under det
// Koppla till trakt (okopplat krav), Öppna trakten, Bocka av och Ta bort. Sparat → raden flyttar sig själv till sin nya kategori/månad.
// En rad är utfälld åt gången. Bara admin redigerar; alla andra läser samma sida (raden fälls inte ut).
// Selektorerna i <style> har inga citattecken (React escapar dem vid serverrendering). Helskärm under toppfältet (z 30): A4:ns
// förhandsvisning (z 40) och arket för ett nytt krav (z 1600) lägger sig ovanpå.

import React, { useMemo, useState } from 'react';
import { AVSTAND, FARG, INAKTIV, KNAPP, KOLUMN, RADIE, TRAFFYTA, TYP, underTopbar } from '@/lib/design/tokens';
import Sektion from '@/components/design/Sektion';
import Rad from '@/components/design/Rad';
import Falt from '@/components/design/Falt';
import { lovat, lovatSvar, type LovatRad, type LovatUnderlag } from '@/lib/tidskrav/a4';
import { saknas, sok, type NarTyp, type SokObjekt, type SokTraff, type Tidskrav, type TidskravVad } from '@/lib/tidskrav/tidskrav';
import { KravFalt, tonFarg } from './Tidskrav';

const CSS = `
.lovat { position: fixed; top: ${underTopbar()}; left: 0; right: 0; bottom: 0; z-index: 30; overflow-y: auto; background: ${FARG.bg}; color: ${FARG.text}; }
`;

type Andring = { vad: string; nar_typ: string; datum: string; anteckning: string | null };

function Utfalld({ r, objekt, idag, onSpara, onKoppla, onBocka, onTaBort, onOppnaTrakt, onKlar }: {
  r: LovatRad; objekt: readonly SokObjekt[]; idag: string;
  onSpara: (p: Andring) => Promise<string | null>;
  onKoppla: (objektId: string) => Promise<string | null>;
  onBocka: () => Promise<string | null>;
  onTaBort: () => Promise<string | null>;
  onOppnaTrakt: ((id: string) => void) | null;
  onKlar: () => void;
}) {
  const k = r.krav;
  const [vad, setVad] = useState<TidskravVad | null>(k.vad);
  const [narTyp, setNarTyp] = useState<NarTyp>(k.nar_typ);
  const [datum, setDatum] = useState<string | null>(k.datum);
  const [anteckning, setAnteckning] = useState(k.anteckning ?? '');
  const [q, setQ] = useState('');
  const [koppla, setKoppla] = useState(false);
  const [taBortFraga, setTaBortFraga] = useState(false);
  const [arbetar, setArbetar] = useState(false);
  const [fel, setFel] = useState<string | null>(null);
  const andrat = vad !== k.vad || narTyp !== k.nar_typ || datum !== k.datum || (anteckning.trim() || null) !== (k.anteckning ?? null);
  const kvar = saknas({ objekt_id: k.objekt_id, markagare: k.markagare, plats_text: k.plats_text, vad, nar_typ: narTyp, datum, anteckning });
  const traffar = useMemo(() => sok(q, objekt, [], 6).filter((t): t is Extract<SokTraff, { typ: 'objekt' }> => t.typ === 'objekt'), [q, objekt]);
  const kor = async (f: () => Promise<string | null>, stang: boolean) => {
    setArbetar(true); setFel(null);
    const svar = await f(); setArbetar(false);
    if (svar) setFel(svar); else if (stang) onKlar();
  };
  const bytNarTyp = (t: NarTyp) => { if (t !== narTyp) { setNarTyp(t); setDatum(null); } };

  return (
    <div data-lovat-utfalld={k.id} style={{ padding: `0 0 ${AVSTAND.l}px`, borderBottom: `1px solid ${FARG.linje}` }}>
      <KravFalt vad={vad} setVad={setVad} narTyp={narTyp} bytNarTyp={bytNarTyp} datum={datum} setDatum={setDatum} anteckning={anteckning} setAnteckning={setAnteckning} idag={idag} />
      {fel && <div role="alert" style={{ ...TYP.meta, color: FARG.orange, marginTop: AVSTAND.m }}>{fel}</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s, marginTop: AVSTAND.l }}>
        {/* Spara är grå tills något är ändrat och allt som krävs finns (designregeln: dirty-state hör hemma på knappen). */}
        <button type="button" disabled={!andrat || !!kvar || arbetar} onClick={() => kor(() => onSpara({ vad: vad!, nar_typ: narTyp, datum: datum!, anteckning: anteckning.trim() || null }), true)}
          style={{ ...KNAPP.primar, ...(!andrat || kvar || arbetar ? INAKTIV : null) }}>{arbetar ? 'Sparar …' : 'Spara'}</button>
        {!k.objekt_id && (koppla ? (
          <>
            <Falt etikett="Vilken trakt?" value={q} onChange={setQ} placeholder="Skriv några bokstäver" autoFocus />
            {traffar.length > 0 && (
              <div style={{ background: FARG.upphojt, borderRadius: RADIE.kort, marginTop: -AVSTAND.s, overflow: 'hidden' }}>
                {traffar.map((t, i) => <Rad key={t.id} titel={t.titel} under={t.under ?? undefined} pil={false} sista={i === traffar.length - 1}
                  onTryck={() => kor(() => onKoppla(t.id), true)} />)}
              </div>
            )}
          </>
        ) : <button type="button" onClick={() => setKoppla(true)} style={KNAPP.sekundar}>Koppla till trakt</button>)}
        {k.objekt_id && onOppnaTrakt && <button type="button" onClick={() => onOppnaTrakt(k.objekt_id!)} style={KNAPP.sekundar}>Öppna trakten på kartan</button>}
        <button type="button" disabled={arbetar} onClick={() => kor(onBocka, true)} style={{ ...KNAPP.sekundar, ...(arbetar ? INAKTIV : null) }}>Bocka av – klart eller inte aktuellt</button>
        {taBortFraga ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.l, flexWrap: 'wrap' }}>
            <span style={{ ...TYP.text }}>Ta bort kravet?</span>
            <button type="button" disabled={arbetar} onClick={() => kor(onTaBort, true)} style={KNAPP.destruktiv}>Ta bort</button>
            <button type="button" onClick={() => setTaBortFraga(false)} style={KNAPP.lank}>Avbryt</button>
          </div>
        ) : <button type="button" onClick={() => setTaBortFraga(true)} style={{ ...KNAPP.destruktiv, alignSelf: 'flex-start' }}>Ta bort</button>}
      </div>
    </div>
  );
}

export function LovatSida({ underlag, objekt, kanRedigera, startOppen, onAndra, onKoppla, onBocka, onTaBort, onOppnaTrakt, onMaskin, onA4, onNytt, onStang }: {
  underlag: LovatUnderlag;
  objekt: readonly SokObjekt[];
  kanRedigera: boolean;
  /** Krav att fälla ut direkt (t.ex. från kalendern). */
  startOppen?: string | null;
  onAndra: (k: Tidskrav, p: Andring) => Promise<string | null>;
  onKoppla: (k: Tidskrav, objektId: string) => Promise<string | null>;
  onBocka: (k: Tidskrav) => Promise<string | null>;
  onTaBort: (k: Tidskrav) => Promise<string | null>;
  onOppnaTrakt: (id: string) => void;
  /** Välj eller byt maskin: traktens ark öppnas på Kön (kön skrivs bara där — ett ställe som skriver i förarens kö). */
  onMaskin?: (objektId: string) => void;
  onA4: () => void;
  onNytt: (() => void) | null;
  onStang: () => void;
}) {
  const l = useMemo(() => lovat(underlag), [underlag]);
  const [oppen, setOppen] = useState<string | null>(startOppen ?? null);
  const { idag } = underlag;

  return (
    <div className="lovat" role="dialog" aria-label="Lovat markägarna">
      <style>{CSS}</style>
      <div style={{ maxWidth: KOLUMN.smal, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: AVSTAND.l, padding: `${AVSTAND.l}px ${AVSTAND.sidmarginal}px ${AVSTAND.xxl}px` }}>
        <button type="button" onClick={onStang} style={{ ...KNAPP.lank, alignSelf: 'flex-start', padding: 0 }}>‹ Kalendern</button>
        <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
          <h1 style={{ margin: 0, ...TYP.titel }}>Lovat markägarna</h1>
          <div data-lovat-svar="" style={{ ...TYP.text, color: l.rod || l.orange ? FARG.orange : FARG.text2 }}>{lovatSvar(l)}</div>
        </div>
        <div style={{ display: 'flex', gap: AVSTAND.s }}>
          {onNytt && <button type="button" onClick={onNytt} style={{ ...KNAPP.sekundar, flex: 1 }}>+ Markägare vill …</button>}
          {l.antal > 0 && <button type="button" onClick={onA4} style={{ ...KNAPP.sekundar, flex: 1 }}>A4</button>}
        </div>

        {l.antal === 0 && <div style={{ ...TYP.text, color: FARG.text2 }}>Inget som är lovat och inte klart. Nya krav läggs in med + Markägare vill … när markägaren ringer.</div>}

        {l.sektioner.map((s) => (
          <Sektion key={s.nyckel} rubrik={s.rubrik}>
            {s.rader.map((r, i) => {
              const ar = oppen === r.krav.id;
              const sista = i === s.rader.length - 1;
              return (
                <React.Fragment key={r.krav.id}>
                  <div style={{ borderBottom: sista && !ar ? 'none' : `1px solid ${FARG.linje}` }}>
                    <button type="button" data-lovat-rad={r.krav.id} aria-expanded={kanRedigera ? ar : undefined}
                      onClick={kanRedigera ? () => setOppen(ar ? null : r.krav.id) : undefined}
                      style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'flex-start', gap: AVSTAND.m, minHeight: TRAFFYTA.min, padding: `${AVSTAND.m}px 0 ${AVSTAND.xs}px`, border: 'none', background: 'none', color: FARG.text, fontFamily: 'inherit', textAlign: 'left', cursor: kanRedigera ? 'pointer' : 'default' }}>
                      <span style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs, minWidth: 0 }}>
                        <span style={{ ...TYP.listtitel, overflowWrap: 'anywhere' }}>{r.namn}</span>
                        <span style={{ ...TYP.meta, color: FARG.text2 }}>{r.nar}</span>
                        {r.krav.anteckning && <span style={{ ...TYP.meta, color: FARG.text2, overflowWrap: 'anywhere' }}>”{r.krav.anteckning}”</span>}
                      </span>
                      {r.lage.text && (
                        <span style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.xs, ...TYP.meta, color: tonFarg(r.lage.ton), textAlign: 'right', flexShrink: 0, maxWidth: '45%' }}>
                          {(r.lage.ton === 'rod' || r.lage.ton === 'orange') && <span aria-hidden="true" style={{ width: AVSTAND.s, height: AVSTAND.s, borderRadius: RADIE.cirkel, background: tonFarg(r.lage.ton), flexShrink: 0 }} />}
                          {r.lage.text}
                        </span>
                      )}
                    </button>
                    {/* MASKINEN: vem som har trakten. Admin trycker → traktens ark öppnas på Kön (Martin 2026-12-04: "ska jag kunna välja maskin här"). */}
                    {kanRedigera && onMaskin && r.krav.objekt_id ? (
                      <button type="button" data-lovat-maskin={r.krav.id} onClick={() => onMaskin(r.krav.objekt_id!)}
                        style={{ display: 'flex', alignItems: 'center', minHeight: TRAFFYTA.min, padding: `0 0 ${AVSTAND.xs}px`, border: 'none', background: 'none', fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer', ...TYP.meta, color: r.maskin === 'Ingen maskin' ? FARG.orange : FARG.bla }}>
                        {r.maskin === 'Ingen maskin' ? 'Ingen maskin – lägg i kö ›' : `${r.maskin} ›`}
                      </button>
                    ) : (
                      <div style={{ ...TYP.meta, color: r.maskin === 'Ingen maskin' ? FARG.orange : FARG.text2, padding: `0 0 ${AVSTAND.m}px` }}>{r.maskin}</div>
                    )}
                  </div>
                  {ar && kanRedigera && (
                    <Utfalld key={`u${r.krav.id}`} r={r} objekt={objekt} idag={idag}
                      onSpara={(p) => onAndra(r.krav, p)} onKoppla={(id) => onKoppla(r.krav, id)} onBocka={() => onBocka(r.krav)} onTaBort={() => onTaBort(r.krav)}
                      onOppnaTrakt={onOppnaTrakt} onKlar={() => setOppen(null)} />
                  )}
                </React.Fragment>
              );
            })}
          </Sektion>
        ))}
        <div style={{ ...TYP.meta, color: FARG.text3 }}>Per kategori och månad. Klara och avbockade är inte med.</div>
      </div>
    </div>
  );
}
