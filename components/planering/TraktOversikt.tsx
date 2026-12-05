'use client';

// HELA TRAKTEN — det föraren läser när han börjar på en trakt (Martin 2026-11-05: "så enkelt att ett barn förstår direkt", "allt utskrivet").
// MENYN FÖLJER KARTANS FÄRGER (Martin 2026-11-12: "sjukt rörigt … lägg sakerna efter vad symbolerna betyder"). Kartan är överblicken; menyn säger
// det kartan inte kan säga och är en teckenförklaring till den:
//   Om något händer     — larmkoordinaten, stor, och hur långt dit (fågelväg).
//   Fara står direkt under larmet, före Gäller hela trakten. Målbilderna står inte på raderna — de finns under Alla symboler och färger och på kortet.
//   Gäller hela trakten — det traktanalysen hittat (vattenskydd, fossil åker …), certifieringen (EN rad, "vad gäller?"), inför jobbet (GROT …)
//                         och Vidas och planerarens texter i sin helhet.
//   Fara (rött)         — Vidas faror, farorna på kartan med samma nummer som på kartan och HELA texten, riskbedömningen, brandrisken. Alltid öppet.
//   Natur · Kultur · Blött · Att göra · Bra att veta — EN rad per sort ("Stenmur 5") med en kort rad om det som är skrivet ("1 med text · 3 foton")
//                         Ett tryck visar sorten på kartan; en ensam öppnar sitt kort. Tom färg ritas inte.
//   Högstubbar och evighetsträd räknas inte här — räknarna står i namnfältet på kartan.
//   Sist: det som är kollat som EN grå rad, Alla symboler och färger, Mer om trakten, "Börja köra" (bara tills föraren läst).
// Dubbletter som tas bort: riskraden "Varning på kartan" när varningen redan står under farorna, och avläggets namn
// (Vidas kod, "inback skbv") på larmraden — namnet står kvar i "Om något händer".
// Ren presentation — sidan räknar, sparar kvittot och öppnar korten.

import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import MarkeringFoto from '@/app/planering/MarkeringFoto';
import { AVSTAND, FARG, IKON, KNAPP, RADIE, TRAFFYTA, TYP } from '@/lib/design/tokens';
import type { SammanfattningRad } from '@/lib/klarTrakt';
import { harFoto, harViktigtMark, type KartMarkering, type OmKommentar, type TillForarenPost } from '@/lib/objektKort';
import { byggOmGrupper, objektTitel, type TypRad } from '@/lib/omTrakten';
import type { Risk } from '@/lib/riskbedomning';
import type { CertLage, SkyddRad } from '@/lib/traktOversikt';
import { faroMarkeringar } from '@/lib/faroNummer';
import { GRUPPER, gruppForLinje, gruppForSymbol, ytaDef, type FargGrupp } from '@/lib/larm/grupper';
import type { Maskinroll } from '@/lib/malbilder';
import BrandriskRad from './BrandriskRad';
import VagRiskRader, { type VagRiskProps } from './VagRiskRader';
import LarmVy from './LarmVy';
import type { LarmVisning } from '@/lib/larmpunkter';
import { Gruppkort, Huvud, Pil, RadKnapp, Rubrik } from './infoDelar';
import { KommentarVisning, ViktigtRad } from './KommentarRuta';
import { YtaRadVy } from './YtaRad';
import type { YtaRad } from '@/lib/ytaRader';
import type { OmMiljoRad } from './OmTrakten';

export interface OversiktLarm { satt: boolean; koordinat: string; beskrivning: string; onVisa: () => void; visning?: LarmVisning; onVisaPlats?: (index: number) => void }

export interface TraktOversiktProps {
  namn: string;
  /** "Slutavverkning · PEFC · 2,5 ha" (lib/traktOversikt.oversiktUnder). */
  under: string;
  /** Larmkoordinaten — ALLTID först (Martin 2026-11-05). null = sidan vet inte. */
  larm: OversiktLarm | null;
  /** Vidas farliga linjer (kraftledning) — de egna farorna räknas ur markeringarna. */
  faror: string[];
  /** Planerarens riskbedömning (lib/riskbedomning). null = inte gjord. */
  risker: Risk[] | null;
  /** Traktanalysen: vattenskydd, nyckelbiotop, fornlämning … (lib/traktOversikt.skyddadeOmraden). */
  skydd: { lage: 'inte' | 'inga' | 'finns'; rader: SkyddRad[] };
  brand: { lat: number; lng: number } | null;
  onBrand: () => void;
  /** En rad per väg nära traktgränsen ("Väg 538 · låg risk ✓"): tryck öppnar riskbedömningen. null/saknas = ingen rad. */
  vagar?: VagRiskProps | null;
  /** "PEFC: alla 26 evighetsträd och 8 högstubbar är utsatta – spara dem." (lib/traktOversikt.certRad). */
  cert: { text: string; klar: boolean } | null;
  /** Är trakten certifierad? Står ALLTID i "Vad ska sparas?" (Martin 2026-11-12: "det står ju inget om cert"). Saknas = som certifierad med `cert`. */
  certLage?: CertLage;
  onCert?: () => void;
  tillForaren: TillForarenPost[];
  /** Kommentarerna på själva trakten (traktdelar, egna områden) — de gäller hela trakten. */
  helaTrakten: OmKommentar[];
  /** Bara det som avviker (lib/traktOversikt.inforJobbet). */
  infor: SammanfattningRad[];
  markeringar: KartMarkering[];
  miljo: OmMiljoRad[];
  ikon: (m: KartMarkering) => React.ReactNode;
  objektId: string | null;
  /** Markeringar som är nya sedan föraren läste trakten (id). */
  nya: ReadonlySet<string>;
  /** Texter som är nya: 'vida' och kartkommentarernas id. */
  nyaTexter: ReadonlySet<string>;
  /** Har föraren läst exakt det här? false = knappen är "Jag har läst allt" och ✕ sparar inget. */
  last: boolean;
  /** "Jag har läst allt" → true när kvittot sparats. */
  onLast: () => Promise<boolean>;
  /** En rad på kartan: samma kort som när man trycker på symbolen. */
  onOppna: (m: KartMarkering) => void;
  onFoto: (src: string) => void;
  /** "Mer om trakten" — det vanliga kortet (dokument, kartans färger, Mer). */
  onMer?: () => void;
  /** Knappens ord (kvittot). Maskinen: "Börja köra"; egenkontrollen: "Börja rundan". */
  lastKnapp?: string;
  /** En sort med flera på kartan ("Stenmur · 3"): samma typvy som i Om trakten — alla markeras på kartan. En enda öppnas med onOppna. */
  onSort?: (nyckel: string) => void;
  /** "Alla symboler och färger" — det som finns på trakten, med symbolernas betydelse och målbilderna. */
  onKarta?: () => void;
  /** Maskinens roll: skördarens eller skotarens målbild (lib/malbilder). */
  malbildRoll?: Maskinroll | null;
  /** "Kör upp och backa" (lib/ytaRader, nyckel korupp:…): rader under Gör så här; ett tryck flyger kartan dit. */
  korUpp?: YtaRad[];
  onYta?: (nyckel: string) => void;
  onStang: () => void;
}

const kommentarerFor = (m: KartMarkering): OmKommentar[] => {
  const komm = (m.comment ?? '').trim();
  return m.kommentarer ?? (komm ? [{ id: 'aldre', text: komm, forfattare: null }] : []);
};

const Nytt = () => (
  <span data-testid="oversikt-nytt" style={{ display: 'inline-flex', alignItems: 'center', gap: AVSTAND.xs, ...TYP.meta, color: FARG.bla, flexShrink: 0 }}>
    <span aria-hidden="true" style={{ width: AVSTAND.s, height: AVSTAND.s, borderRadius: RADIE.cirkel, background: FARG.bla }} />Nytt
  </span>
);

/** En sak på kartan med text: symbolen, vad det är, HELA texten, fotot. Hela raden öppnar kortet. */
function KartRad({ m, forsta, ny, ikon, objektId, onOppna, onFoto, nr }: { m: KartMarkering; forsta: boolean; ny: boolean; ikon: (m: KartMarkering) => React.ReactNode; objektId: string | null; onOppna: (m: KartMarkering) => void; onFoto: (src: string) => void; nr?: number }) {
  const texter = kommentarerFor(m);
  return (
    <div style={{ borderTop: forsta ? 'none' : `1px solid ${FARG.linje}`, display: 'flex', alignItems: 'stretch' }}>
      <button type="button" data-testid={`oversikt-kart-${m.id}`} onClick={() => onOppna(m)} className="press-row"
        style={{ flex: 1, minWidth: 0, minHeight: TRAFFYTA.primar, padding: `${AVSTAND.m}px ${AVSTAND.l}px`, display: 'flex', alignItems: 'flex-start', gap: AVSTAND.m,
          background: 'transparent', border: 'none', color: FARG.text, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', touchAction: 'manipulation' }}>
        {nr != null ? (
          // Samma nummer som på kartan (lib/faroNummer).
          <span data-testid="oversikt-faro-nr" style={{ flexShrink: 0, width: AVSTAND.xxl, height: AVSTAND.xxl, borderRadius: RADIE.cirkel, background: FARG.rod, color: FARG.text, ...TYP.listtitel, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{nr}</span>
        ) : <span style={{ flexShrink: 0, display: 'inline-flex' }}>{ikon(m)}</span>}
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: AVSTAND.xs }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.s }}>
            <span style={{ ...TYP.meta, color: FARG.text2, flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{objektTitel(m)}</span>
            {ny && <Nytt />}
          </span>
          {texter.filter((k) => k.viktigt).map((k) => <ViktigtRad key={`v-${k.id}`} text={k.viktigt!} kompakt />)}
          {texter.filter((k) => k.text.trim()).map((k) => (
            <span key={k.id} data-testid="oversikt-kart-text" style={{ ...TYP.kommentar, color: FARG.text, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{k.text}</span>
          ))}
        </span>
        <span style={{ alignSelf: 'center', flexShrink: 0 }}><Pil /></span>
      </button>
      {harFoto(m) && (
        <span data-testid="oversikt-kart-foto" style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', padding: `${AVSTAND.s}px ${AVSTAND.m}px ${AVSTAND.s}px 0` }}>
          <MarkeringFoto lokal={m.fotoVantar && objektId ? { objektId, markerId: m.id } : null} photoPath={m.photoPath} photoData={m.photoData} photoTs={m.photoTs} alt={`Foto: ${m.namn}`} onOpen={onFoto}
            style={{ width: AVSTAND.xxl + AVSTAND.s, height: AVSTAND.xxl + AVSTAND.s, objectFit: 'cover', borderRadius: RADIE.rad, display: 'block' }} />
        </span>
      )}
    </div>
  );
}

// Var listan stod när föraren öppnade en rad ("‹ Lista" tar tillbaka hit). Nollas när överblicken stängs på riktigt.
let sparadScroll: { objektId: string | null; top: number } | null = null;

/** En sorts grupp i färgspråket (lib/larm/grupper): avgör om raden hör till Spara, Gör så här eller bara kartan. */
function sortGrupp(m: KartMarkering | undefined, r: TypRad): FargGrupp {
  if (r.miljo) return 'natur';
  if (!m) return 'info';
  if (m.slag === 'symbol') return gruppForSymbol(m.typ);
  if (m.slag === 'zon') return m.typ === 'protected' ? 'natur' : (ytaDef(m.typ)?.grupp ?? 'info');
  if (m.slag === 'linje') return gruppForLinje(m.typ) ?? 'info';
  return 'info';
}
/** Saker man ska vara rädd om fast de inte är natur eller kultur. */
const VAR_RADD_OM: Record<string, string> = { huntingtower: 'slå inte sönder' };
/** Rubriken för en färg: stor prick i kartans färg och ordet stort (Martin 2026-11-12: "mycket tydligare"). Utan grupp: bara ordet. */
function FargRubrik({ grupp, farg, children }: { grupp?: FargGrupp; /** Egen prickfärg (Viktigt: gul) när rubriken inte är en av kartans färggrupper. */ farg?: string; children: React.ReactNode }) {
  return (
    <div data-testid="oversikt-farg-rubrik" style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.s, margin: `0 ${AVSTAND.xs}px ${AVSTAND.s}px` }}>
      {(grupp || farg) && <span aria-hidden="true" style={{ width: AVSTAND.l, height: AVSTAND.l, borderRadius: RADIE.cirkel, background: grupp ? GRUPPER[grupp].farg : farg, border: grupp === 'info' ? `2px solid ${FARG.text2}` : 'none', boxSizing: 'border-box', flexShrink: 0 }} />}
      <span style={{ ...TYP.rubrik, color: FARG.text }}>{children}</span>
    </div>
  );
}

export default function TraktOversikt(p: TraktOversiktProps) {
  const [sparar, setSparar] = useState(false);
  const [fel, setFel] = useState(false);
  // Larmraden öppnar "Om något händer" i samma panel, med "‹ Hela trakten" tillbaka (Martin 2026-11-05).
  const [larmVy, setLarmVy] = useState(false);
  // VIKTIGT (Martin 2026-11-23): det som har en Viktigt-rad står överst, under Fara, med hela sin kommentar — inte en gång till längre ned. Farorna behåller sin plats (de visar Viktigt i gult överst på raden).
  const faroIdn = useMemo(() => new Set(faroMarkeringar(p.markeringar).map((m) => m.id)), [p.markeringar]);
  const viktigaMark = useMemo(() => p.markeringar.filter((m) => harViktigtMark(m) && !faroIdn.has(m.id)), [p.markeringar, faroIdn]);
  const viktigaIdn = useMemo(() => new Set(viktigaMark.map((m) => m.id)), [viktigaMark]);
  const viktigaHela = useMemo(() => p.helaTrakten.filter((k) => !!k.viktigt), [p.helaTrakten]);
  const overigaHela = useMemo(() => p.helaTrakten.filter((k) => !k.viktigt), [p.helaTrakten]);
  const grupper = useMemo(
    () => byggOmGrupper(p.markeringar.filter((m) => !viktigaIdn.has(m.id)), null, p.miljo.map((m) => ({ id: m.id as 'hogstubbar' | 'evighetstrad', namn: m.namn, antal: m.antal, krav: m.krav, uppfyllt: m.uppfyllt })), []),
    [p.markeringar, p.miljo, viktigaIdn],
  );
  // Farorna i samma ordning och med samma nummer som på kartan (lib/faroNummer).
  const faroMark = useMemo(() => faroMarkeringar(p.markeringar), [p.markeringar]);
  const ovrigaRader: TypRad[] = grupper.filter((g) => g.grupp !== 'faror' && g.grupp !== 'vida').flatMap((g) => g.rader);
  // Certifieringen som rader: "Evighetsträd 1 av 11". Utan krav: bara antalet.
  const certLage: CertLage = p.certLage ?? (p.cert ? { lage: 'cert', namn: '' } : { lage: 'okand', namn: '' });
  const certifierad = certLage.lage === 'cert';
  // VARJE SORT PÅ KARTAN, med eller utan text (Martin 2026-11-12: "symbolerna som inte har text vill man ju se, som stenmuren").
  // En rad per sort med antalet; texterna står under. En sort med EN markering som har text är bara den raden (inget "Avlägg · 1 st" ovanför).
  // Högstubbar/evighetsträd står i certifieringsraderna när trakten är certifierad; ytorna (traktdelar, egna områden) står under "Vad ska du göra?" som text.
  // TRE BLOCK (Martin 2026-11-12, skissen "enkel"): Akta dig · Spara · Gör så här. Vägar, diken och broar står bara på kartan (om de inte har text).
  // MENYN FÖLJER KARTANS FÄRGER (Martin 2026-11-12: "lägg sakerna efter vad symbolerna betyder, brunt är kultur, rött fara"): en rad per sort under sin färg.
  // Högstubbar och evighetsträd står inte här — räknarna finns redan i namnfältet på kartan.
  const sorter = ovrigaRader.filter((r) => !r.ytaTyp && !r.miljo && r.markeringar.length > 0);
  const sorterI = (g: FargGrupp) => sorter.filter((r) => sortGrupp(r.markeringar[0], r) === g);
  // "Kör upp och backa" med flera pilar: raden fälls ut på plats.
  const [korUppOppen, setKorUppOppen] = useState(false);
  // Listan står kvar där föraren var när han kommer tillbaka från en rad (Martin 2026-11-12).
  const innehallRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const el = innehallRef.current;
    if (el && sparadScroll && sparadScroll.objektId === p.objektId) el.scrollTop = sparadScroll.top;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Riskraden "Varning" säger bara att det finns en varning på kartan — den står redan under farorna.
  const risker = (p.risker ?? []).filter((r) => !(r.nyckel === 'varning' && faroMark.length > 0));
  const harFaror = p.faror.length > 0 || faroMark.length > 0 || risker.length > 0;
  const korUpp = p.onYta ? (p.korUpp ?? []) : [];
  const faraSorter = sorterI('fara');
  // Det som är kollat och i ordning: EN grå rad längst ner.
  const kollat = [
    !harFaror && (p.risker ? 'inga faror eller risker' : 'inga faror utmärkta'),
    p.skydd.lage === 'inga' && 'inga skyddade områden',
  ].filter(Boolean) as string[];

  const last = async () => {
    if (p.last) { sparadScroll = null; p.onStang(); return; }
    setSparar(true); setFel(false);
    const ok = await p.onLast();
    setSparar(false);
    if (ok) { sparadScroll = null; p.onStang(); } else setFel(true);
  };

  if (larmVy && p.larm?.satt) {
    return <LarmVy koordinat={p.larm.koordinat} beskrivning={p.larm.beskrivning} onVisa={p.larm.onVisa} visning={p.larm.visning} onVisaPlats={p.larm.onVisaPlats} onTillbaka={() => setLarmVy(false)} onStang={p.onStang} />;
  }

  const rad = (key: string, i: number, barn: React.ReactNode, testid?: string) => (
    <div key={key} data-testid={testid} style={{ padding: `${AVSTAND.m}px ${AVSTAND.l}px`, borderTop: i === 0 ? 'none' : `1px solid ${FARG.linje}` }}>{barn}</div>
  );
  // EN RAD PER SORT: symbolen, namnet och antalet, en kort rad om det som är skrivet, målbilden till höger. Texterna i sin helhet står på kortet.
  // Ett tryck visar sorten på kartan (en ensam öppnar sitt kort direkt).
  const sortUnder = (r: TypRad): string | null => {
    const medText = r.markeringar.filter((m) => kommentarerFor(m).length > 0);
    const foton = r.markeringar.filter(harFoto).length;
    if (r.markeringar.length === 1) return medText.length ? kommentarerFor(medText[0])[0].text.split('\n')[0] : foton ? '1 foto' : null;
    const delar = [medText.length ? `${medText.length} med text` : null, foton ? `${foton} ${foton === 1 ? 'foto' : 'foton'}` : null].filter(Boolean);
    return delar.length ? delar.join(' · ') : null;
  };
  const sortBlock = (r: TypRad, forsta: boolean) => {
    const m0 = r.markeringar[0];
    const radd = VAR_RADD_OM[m0?.typ ?? ''];
    const under = sortUnder(r);
    return (
      <div key={r.nyckel} data-testid={`oversikt-sort-${r.nyckel.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`} style={{ borderTop: forsta ? 'none' : `1px solid ${FARG.linje}`, display: 'flex', alignItems: 'center' }}>
        <button type="button" data-testid="oversikt-sort-rad" onClick={() => (r.markeringar.length === 1 ? p.onOppna(m0) : p.onSort?.(r.nyckel))} className="press-row"
          style={{ flex: 1, minWidth: 0, minHeight: TRAFFYTA.primar, padding: `${AVSTAND.s}px ${AVSTAND.l}px`, display: 'flex', alignItems: 'center', gap: AVSTAND.m, background: 'transparent', border: 'none',
            color: FARG.text, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', touchAction: 'manipulation' }}>
          {m0 && <span style={{ flexShrink: 0, display: 'inline-flex' }}>{p.ikon(m0)}</span>}
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', overflowWrap: 'anywhere' }}>
              <span style={{ ...TYP.listtitel }}>{r.namn}</span>
              <span style={{ ...TYP.listtitel, color: FARG.text2 }}> {r.markeringar.length}</span>
              {radd && <span style={{ ...TYP.text, color: FARG.text2 }}> – {radd}</span>}
            </span>
            {under && <span data-testid="oversikt-sort-under" style={{ display: 'block', ...TYP.text, color: FARG.text2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{under}</span>}
          </span>
          {r.markeringar.some((m) => p.nya.has(m.id)) && <Nytt />}
          <Pil />
        </button>
      </div>
    );
  };
  // En färg: rubriken med prick i kartans färg och sorterna under. Tom färg ritas inte.
  const fargBlock = (g: Exclude<FargGrupp, 'fara'>, namn: string, extra?: React.ReactNode) => {
    const rader = sorterI(g);
    if (!rader.length && !extra) return null;
    return (
      <section key={g} data-testid={`oversikt-farg-${g}`}>
        <FargRubrik grupp={g}>{namn}</FargRubrik>
        <Gruppkort>
          {rader.map((r, i) => sortBlock(r, i === 0))}
          {extra}
        </Gruppkort>
      </section>
    );
  };
  const larmUnder = !p.larm ? '' : !p.larm.satt ? 'Larmkoordinat saknas – fråga planeraren'
    : p.larm.visning?.valjSjalv ? `${p.larm.visning.platser.length} larmplatser – välj den närmaste`
    : [p.larm.visning?.narmast ?? p.larm.visning?.fagelvag, 'Tryck så visas den på kartan'].filter(Boolean).join(' · ');

  return (
    <>
      <Huvud titel={p.namn} undertitel={p.under || undefined} onStang={() => { sparadScroll = null; p.onStang(); }} />
      <div data-testid="oversikt-rulla" ref={innehallRef} onScroll={(e) => { sparadScroll = { objektId: p.objektId, top: (e.target as HTMLDivElement).scrollTop }; }} style={{ flex: 1, minHeight: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch', padding: `0 ${AVSTAND.l}px ${AVSTAND.l}px` }}>
      {/* Inre omslag som inte krymper: direkt i en scrollande flex-kolumn trycktes sista kortet ihop till 0 px. */}
      <div data-testid="oversikt-innehall" style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.l, flexShrink: 0 }}>

        {/* 1. OM NÅGOT HÄNDER — först, alltid. Koordinaten stort, avståndet i fågelväg. */}
        {p.larm && (
          <section data-testid="oversikt-larm">
            <Rubrik farg={FARG.rod}>Om något händer – ring 112</Rubrik>
            <Gruppkort>
              <RadKnapp ikon="emergency" farg={FARG.rod} forstaRad testid="oversikt-larm-rad"
                etikett={p.larm.satt && p.larm.koordinat
                  ? <span data-testid="oversikt-larm-koordinat" style={{ ...TYP.listtitel, color: FARG.text, fontVariantNumeric: 'tabular-nums' }}>{p.larm.koordinat}</span>
                  : <span style={{ color: FARG.text }}>Larmkoordinat</span>}
                under={larmUnder}
                onTryck={p.larm.satt ? () => setLarmVy(true) : () => {}} pil={p.larm.satt} />
            </Gruppkort>
          </section>
        )}

        {/* 2. RÖTT — FARA: direkt under larmet (Martin 2026-11-12: "faran ska vara längst upp"): Vidas faror, farorna på kartan (samma nummer som på kartan, hela texten), riskbedömningen, brandrisken. Alltid öppet. */}
        {(harFaror || p.brand || faraSorter.length > 0) && (
          <section data-testid="oversikt-faror">
            {(harFaror || faraSorter.length > 0) && (
              <FargRubrik grupp="fara">Fara</FargRubrik>
            )}
            {(harFaror || faraSorter.length > 0) && (
              <Gruppkort>
                {p.faror.map((f, i) => (
                  <div key={`vida-${f}`} style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.m, padding: `${AVSTAND.m}px ${AVSTAND.l}px`, borderTop: i === 0 ? 'none' : `1px solid ${FARG.linje}` }}>
                    <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: IKON.rad, color: FARG.rod }}>warning</span>
                    <span style={{ ...TYP.listtitel, color: FARG.rod, overflowWrap: 'anywhere' }}>{f}</span>
                  </div>
                ))}
                {faroMark.map((m, i) => (
                  <KartRad key={m.id} m={m} forsta={p.faror.length === 0 && i === 0} ny={p.nya.has(m.id)} ikon={p.ikon} objektId={p.objektId} onOppna={p.onOppna} onFoto={p.onFoto} nr={i + 1} />
                ))}
                {risker.length > 0 && (
                  <div data-testid="oversikt-risker" style={{ borderTop: p.faror.length + faroMark.length === 0 ? 'none' : `1px solid ${FARG.linje}` }}>
                    {risker.map((r, i) => rad(r.nyckel, i, (
                      <>
                        <div style={{ ...TYP.listtitel, overflowWrap: 'anywhere' }}>{r.risk}</div>
                        {r.atgard.trim() && <div style={{ ...TYP.text, color: FARG.text2, overflowWrap: 'anywhere' }}>{r.atgard}</div>}
                      </>
                    )))}
                  </div>
                )}
                {faraSorter.map((r, i) => sortBlock(r, !harFaror && i === 0))}
              </Gruppkort>
            )}
            {p.brand && <div style={{ marginTop: harFaror ? AVSTAND.s : 0 }}><BrandriskRad lat={p.brand.lat} lng={p.brand.lng} onOppna={p.onBrand} /></div>}
          </section>
        )}

        {/* 2a. VÄGAR NÄRA GRÄNSEN — en rad per väg med riskbedömningens läge */}
        <VagRiskRader vagar={p.vagar} luftUnder={AVSTAND.l} />

        {/* 2b. VIKTIGT — gult, en nivå under fara: det någon skrivit som "Viktigt" på en yta, symbol eller linje, och på själva trakten. Aldrig nedtonat; tryck öppnar kortet. */}
        {(viktigaMark.length > 0 || viktigaHela.length > 0) && (
          <section data-testid="oversikt-viktigt">
            <FargRubrik farg={FARG.orange}>Viktigt</FargRubrik>
            <Gruppkort>
              {viktigaMark.map((m, i) => (
                <KartRad key={m.id} m={m} forsta={i === 0} ny={p.nya.has(m.id)} ikon={p.ikon} objektId={p.objektId} onOppna={p.onOppna} onFoto={p.onFoto} />
              ))}
              {viktigaHela.map((k, i) => (
                <div key={k.id} data-testid="oversikt-viktigt-trakten" style={{ padding: `${AVSTAND.m}px ${AVSTAND.l}px`, borderTop: viktigaMark.length === 0 && i === 0 ? 'none' : `1px solid ${FARG.linje}` }}>
                  <KommentarVisning etikett={k.forfattare ? `Trakten · ${k.forfattare}` : 'Trakten'} text={k.text} viktigt={k.viktigt} meningar={false} />
                </div>
              ))}
            </Gruppkort>
          </section>
        )}

        {/* 3. GÄLLER HELA TRAKTEN (Martin 2026-11-12): det traktanalysen hittat (vattenskydd, fossil åker …), certifieringen, direktiv och önskemål. */}
        <section data-testid="oversikt-trakten" style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s }}>
          <FargRubrik>Gäller hela trakten</FargRubrik>
          <Gruppkort>
            {p.skydd.lage === 'finns' && (
              <div data-testid="oversikt-skydd">
                {p.skydd.rader.map((r, i) => rad(`${r.namn}-${i}`, i, (
                  <>
                    <div style={{ ...TYP.listtitel, overflowWrap: 'anywhere' }}>{r.namn}</div>
                    {r.text && <div style={{ ...TYP.text, color: FARG.text2, overflowWrap: 'anywhere' }}>{r.text}</div>}
                  </>
                )))}
              </div>
            )}
            {p.skydd.lage === 'inte' && (
              <div data-testid="oversikt-skydd-okant" style={{ padding: `${AVSTAND.m}px ${AVSTAND.l}px`, ...TYP.text, color: FARG.orange }}>Skyddade områden är inte kontrollerade – fråga planeraren</div>
            )}
            <div style={{ borderTop: p.skydd.lage === 'inga' ? 'none' : `1px solid ${FARG.linje}` }}>
              {certifierad ? (
                <RadKnapp ikon="park" farg={FARG.gron} forstaRad testid="oversikt-cert-rad"
                  etikett={<span style={{ color: FARG.text }}>{certLage.namn ? `${certLage.namn}-certifierad` : 'Certifierad'}</span>}
                  under={p.onCert ? 'Vad gäller?' : undefined} onTryck={p.onCert ?? (() => {})} pil={!!p.onCert} />
              ) : certLage.lage === 'ingen' ? (
                <div data-testid="oversikt-cert-ingen" style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.m, padding: `${AVSTAND.m}px ${AVSTAND.l}px` }}>
                  <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: IKON.rad, color: FARG.text2, width: AVSTAND.xxl, textAlign: 'center' }}>park</span>
                  <span style={{ ...TYP.text, color: FARG.text, overflowWrap: 'anywhere' }}>Inte certifierad – inga krav på högstubbar och evighetsträd</span>
                </div>
              ) : (
                <div data-testid="oversikt-cert-okand" style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.m, padding: `${AVSTAND.m}px ${AVSTAND.l}px` }}>
                  <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: IKON.rad, color: FARG.orange, width: AVSTAND.xxl, textAlign: 'center' }}>help</span>
                  <span style={{ ...TYP.text, color: FARG.orange, overflowWrap: 'anywhere' }}>Certifiering saknas – fråga planeraren</span>
                </div>
              )}
            </div>
            {p.infor.length > 0 && (
              <div data-testid="oversikt-infor" style={{ borderTop: `1px solid ${FARG.linje}` }}>
                {p.infor.map((r, i) => (
                  <div key={r.id} data-testid={`oversikt-infor-${r.id}`} style={{ display: 'flex', gap: AVSTAND.m, alignItems: 'baseline', padding: `${AVSTAND.m}px ${AVSTAND.l}px`, borderTop: i === 0 ? 'none' : `1px solid ${FARG.linje}` }}>
                    <span style={{ ...TYP.text, color: FARG.text2, flexShrink: 0 }}>{r.etikett}</span>
                    <span style={{ ...TYP.listtitel, flex: 1, minWidth: 0, textAlign: 'right', overflowWrap: 'anywhere' }}>{r.text}</span>
                  </div>
                ))}
              </div>
            )}
          </Gruppkort>
          {(p.tillForaren.length > 0 || overigaHela.length > 0) && (
            <div data-testid="oversikt-veta" style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s }}>
              {p.tillForaren.map((t) => {
                const vida = t.id === 'vida';
                return (
                  <div key={t.id} data-testid={`oversikt-post-${t.id}`}>
                    {p.nyaTexter.has(t.id) && <div style={{ marginBottom: AVSTAND.xs }}><Nytt /></div>}
                    <KommentarVisning vida={vida} etikett={vida ? undefined : `Hela trakten · ${t.avsandare}`} vidaEtikett="Vida" text={t.text} meningar={vida} struket={t.struket} onVaxla={t.onVaxla} strykFel={t.strykFel} />
                  </div>
                );
              })}
              {overigaHela.map((k) => (
                <div key={k.id} data-testid="oversikt-trakten-text">
                  {p.nyaTexter.has(k.id) && <div style={{ marginBottom: AVSTAND.xs }}><Nytt /></div>}
                  <KommentarVisning etikett={k.forfattare ? `Trakten · ${k.forfattare}` : 'Trakten'} text={k.text} meningar={false} />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 4. RESTEN I KARTANS FÄRGER — en rad per sort. Ett tryck visar sorten på kartan. */}
        {fargBlock('natur', 'Natur')}
        {fargBlock('kultur', 'Kultur')}
        {fargBlock('blott', 'Blött')}
        {fargBlock('att_gora', 'Att göra', korUpp.length > 0 ? (
          <div data-testid="oversikt-korupp" style={{ borderTop: sorterI('att_gora').length ? `1px solid ${FARG.linje}` : 'none' }}>
            <button type="button" data-testid="oversikt-korupp-rad" onClick={() => (korUpp.length === 1 ? p.onYta!(korUpp[0].nyckel) : setKorUppOppen((v) => !v))} className="press-row"
              style={{ width: '100%', minHeight: TRAFFYTA.primar, padding: `${AVSTAND.s}px ${AVSTAND.l}px`, display: 'flex', alignItems: 'center', gap: AVSTAND.m, background: 'transparent', border: 'none',
                color: FARG.text, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', touchAction: 'manipulation' }}>
              <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: IKON.rad, color: FARG.text, width: AVSTAND.xxl, textAlign: 'center', flexShrink: 0 }}>swap_vert</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ ...TYP.listtitel }}>Kör upp och backa</span>
                <span style={{ ...TYP.listtitel, color: FARG.text2 }}> {korUpp.length}</span>
              </span>
              {korUpp.some((r) => r.osedd) && <Nytt />}
              <span style={{ display: 'inline-flex', transform: korUpp.length > 1 && korUppOppen ? 'rotate(90deg)' : 'none' }}><Pil /></span>
            </button>
            {korUpp.length > 1 && korUppOppen && korUpp.map((r) => <YtaRadVy key={r.nyckel} rad={r} onTryck={p.onYta!} />)}
          </div>
        ) : undefined)}
        {fargBlock('info', 'Bra att veta')}

        {/* Det som är kollat och i ordning: EN grå rad. */}
        {kollat.length > 0 && (
          <div data-testid="oversikt-kollat" style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.s, ...TYP.text, color: FARG.text2 }}>
            <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: IKON.rad, color: FARG.text2 }}>check_circle</span>
            <span style={{ overflowWrap: 'anywhere' }}>Kollat: {kollat.join(' · ')}</span>
          </div>
        )}

        {(p.onKarta || p.onMer) && <Gruppkort>
          {p.onKarta && <RadKnapp ikon="map" forstaRad testid="oversikt-karta" etikett="Alla symboler och färger" onTryck={p.onKarta} />}
          {p.onMer && <RadKnapp ikon="more_horiz" forstaRad={!p.onKarta} testid="oversikt-mer" etikett="Mer om trakten" onTryck={p.onMer} />}
        </Gruppkort>}
      </div>
      </div>
      {/* "Börja köra" är kvittot: när föraren läst just det här finns bara krysset (Martin 2026-11-12). Ändras trakten kommer knappen tillbaka. */}
      {!p.last && <div style={{ flexShrink: 0, padding: `${AVSTAND.s}px ${AVSTAND.l}px ${AVSTAND.l}px` }}>
        {fel && <div data-testid="oversikt-fel" style={{ ...TYP.text, color: FARG.orange, marginBottom: AVSTAND.s }}>Kunde inte spara – försök igen</div>}
        <button type="button" data-testid="oversikt-last" onClick={() => { void last(); }} disabled={sparar} className="press-scale"
          style={{ ...KNAPP.primar, width: '100%', minHeight: TRAFFYTA.primar, cursor: 'pointer', fontFamily: 'inherit', touchAction: 'manipulation', opacity: sparar ? 0.6 : 1 }}>
          {sparar ? 'Sparar …' : (p.lastKnapp ?? 'Börja köra')}
        </button>
      </div>}
    </>
  );
}
