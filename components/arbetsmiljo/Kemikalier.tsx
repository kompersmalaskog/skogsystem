'use client';

// Kemikalier — svarar på EN fråga: "Har vi säkerhetsbladet för allt vi använder?".
// Överst svaret, sedan produkterna PER PLATS (den egna maskinen först): namn, farosymbolerna som på flaskan, och "Saknas" i orange när
// bladet saknas. En produkt på två platser står under båda. Ett tryck öppnar produkten med EN knapp: Öppna säkerhetsbladet.
// Produkten säger symbolerna med namn, farorna, var den finns, om bladet har ett gränsvärde och — bara för cancer- och fosterskadande —
// de särskilda reglerna (AFS 2023:10). Admin byter blad, väljer platser och tar bort.
// ALLA lägger till det de köpt: foto på etiketten, namn, platserna med ett tryck (bladet om de har det). Saknas bladet får admin en push.
// Längst ner: riskbedömningen för kemikalier och (admin) årets genomgång som bockar av årshjulets punkt Kemikalierna.
// Texterna: lib/arbetsmiljo/kemikalier.ts. ?id=<produkt> öppnar produkten (pushen).

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import { useCurrentMedarbetare } from '@/lib/CurrentMedarbetareContext';
import Ark from '@/components/design/Ark';
import Rad from '@/components/design/Rad';
import Sektion from '@/components/design/Sektion';
import Falt from '@/components/design/Falt';
import { AVSTAND, FARG, INAKTIV, KNAPP, RADIE, ROT_MIN_HOJD, TYP, VY_ROT, designCss, kolumnRot } from '@/lib/design/tokens';
import { komprimeraMarkeringFoto } from '@/lib/markeringFoto';
import {
  CMR_REGEL, PIKTOGRAM_NAMN, andraPlatser, arCmr, bildFel, bladLank, bytBlad, faraRad, faror, filFel, gransvardeText, grupperaPaPlats,
  hamtaKemikalier, hamtaPlatser, laggTill, liknande, maskinNyckel, mejlLank, minPlats, minaPlatser, ordna, piktogram, piktogramBild, platsText, radUnder, sparaKoder, svar,
  svarUnder, taBort, type Kemikalie, type Piktogram, type Plats,
} from '@/lib/arbetsmiljo/kemikalier';
import { lasEtikettApi, lasKoderApi, sokBladApi, type Blad, type SokSvar } from '@/lib/arbetsmiljo/hittaBlad';
import { hamtaEnhetMaskin } from '@/lib/enhetMaskin';
import { hamtaGjorda, markeraGjord, svenskArManad } from '@/lib/arbetsmiljo/arshjul';
import { datumText } from '@/lib/arbetsmiljo/introduktion';

type Data = { lista: Kemikalie[]; genomgang: string | null | undefined };

/** Var appen är med bladet: läser etiketten, letar, hittade ett (väntar på svar), hittade inget, eller kunde inte. */
type Sok = null | 'laser' | 'soker' | Extract<SokSvar, { status: 'hittad' }> | 'inget' | 'fel' | 'olaslig';

/** Svensk dag (YYYY-MM-DD) för att avgöra vilka maskiner som är i drift. */
function idagSv(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(new Date());
}

/** Farosymbolerna som på flaskan. I listan små utan text (namnet står i bildens alt); i produkten stora med namnet under. */
function Symboler({ koder, stor = false }: { koder: readonly string[] | null | undefined; stor?: boolean }) {
  const p = piktogram(koder);
  if (!p.length) return null;
  const sida = stor ? 56 : 26;
  return (
    <span data-kem-symboler={p.join(' ')} style={{ display: 'flex', flexWrap: 'wrap', gap: stor ? AVSTAND.m : AVSTAND.xs, alignItems: 'flex-start' }}>
      {p.map((x: Piktogram) => (
        <span key={x} style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', width: stor ? 72 : sida }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={piktogramBild(x)} alt={PIKTOGRAM_NAMN[x]} title={PIKTOGRAM_NAMN[x]} width={sida} height={sida} style={{ display: 'block' }} />
          {stor && <span style={{ ...TYP.meta, color: FARG.text, textAlign: 'center', marginTop: AVSTAND.xs }}>{PIKTOGRAM_NAMN[x]}</span>}
        </span>
      ))}
    </span>
  );
}

/** Platserna att trycka på. Vald = fylld med en bock (färgen är aldrig ensam). Flera går att välja. */
function PlatsVal({ platser, valda, onChange }: { platser: readonly Plats[]; valda: readonly string[]; onChange: (v: string[]) => void }) {
  return (
    <div role="group" aria-label="Var finns den?" style={{ display: 'flex', flexWrap: 'wrap', gap: AVSTAND.s }}>
      {platser.map(p => {
        const pa = valda.includes(p.nyckel);
        return (
          <button key={p.nyckel} type="button" aria-pressed={pa} data-kem-plats={p.nyckel}
            onClick={() => onChange(pa ? valda.filter(v => v !== p.nyckel) : [...valda, p.nyckel])}
            style={{ ...KNAPP.sekundar, width: 'auto', minHeight: 44, padding: `0 ${AVSTAND.m}px`,
              ...(pa ? { background: FARG.text, color: FARG.bg } : {}) }}>
            {pa ? '✓ ' : ''}{p.namn}
          </button>
        );
      })}
    </div>
  );
}

function lika(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every(x => b.includes(x));
}

function oppnaFil(f: Blob) {
  const u = URL.createObjectURL(f);
  const w = window.open(u, '_blank');
  if (!w) window.location.href = u;
  setTimeout(() => URL.revokeObjectURL(u), 60_000);
}

/** Säkerhetsbladet i ett ark: appen letar själv; hittar den ett frågar den "rätt blad?"; annars mejl till leverantören eller en fil. */
function BladSok({ sok, fil, kalla, namn, tillverkare, avsandare, onLeta, onRatt, onFel, onValjFil }: {
  sok: Sok; fil: File | null; kalla: string | null; namn: string; tillverkare: string | null; avsandare: string | null;
  onLeta: () => void; onRatt: () => void; onFel: () => void; onValjFil: () => void;
}) {
  const n = namn.trim();
  const mejl = n ? <Rad titel="Be leverantören om bladet" under="Ett färdigt mejl – skriv bara vem det går till" pil
    attr={{ 'data-kem-mejl': '1' }} onTryck={() => { window.location.href = mejlLank(n, tillverkare, avsandare); }} /> : null;
  const valjFil = (sista = true) => <Rad titel="Välj fil" under="Har du bladet som PDF?" sista={sista}
    hoger={<span style={{ color: FARG.bla }}>Välj fil</span>} onTryck={onValjFil} />;
  let innehall: ReactNode;
  if (fil) {
    innehall = <Rad titel="Säkerhetsblad" sista attr={{ 'data-kem-bladet': '1' }}
      under={kalla ? <span style={{ color: FARG.gron }}>✓ Från {kalla}</span> : fil.name}
      hoger={<span style={{ color: FARG.bla }}>Byt</span>} onTryck={onValjFil} />;
  } else if (sok === 'laser') {
    innehall = <Rad titel="Läser etiketten …" under="Namnet fylls i av sig självt" sista attr={{ 'data-kem-sok': 'laser' }} />;
  } else if (sok === 'soker') {
    innehall = <Rad titel="Letar efter säkerhetsbladet …" under="Det kan ta en minut" sista attr={{ 'data-kem-sok': 'soker' }} />;
  } else if (sok && typeof sok === 'object') {
    innehall = (
      <>
        <Rad titel="Hittade säkerhetsbladet" attr={{ 'data-kem-sok': 'hittad' }}
          under={<>{sok.kalla}{!sok.namnStammer && <span style={{ color: FARG.orange }}> · kolla att det är rätt produkt</span>}</>}
          hoger={<span style={{ color: FARG.bla }}>Visa</span>} onTryck={() => oppnaFil(sok.fil)} sista />
        <p style={{ ...TYP.text, color: FARG.text, margin: `${AVSTAND.m}px 0 ${AVSTAND.s}px` }}>Är det här rätt blad?</p>
        <div style={{ display: 'flex', gap: AVSTAND.s }}>
          <button type="button" data-kem-ratt onClick={onRatt} style={{ ...KNAPP.sekundar, flex: 1 }}>Rätt blad</button>
          <button type="button" data-kem-fel onClick={onFel} style={{ ...KNAPP.sekundar, flex: 1 }}>Fel blad</button>
        </div>
      </>
    );
  } else if (sok) {
    const text = sok === 'inget' ? 'Hittade inget säkerhetsblad på nätet' : sok === 'olaslig' ? 'Kunde inte läsa namnet på etiketten – skriv det ovanför' : 'Kunde inte leta just nu';
    innehall = (
      <>
        <p data-kem-sok={sok} style={{ ...TYP.text, color: FARG.orange, margin: `0 0 ${AVSTAND.s}px` }}>{text}</p>
        {sok !== 'inget' && n && <Rad titel="Leta igen" pil onTryck={onLeta} attr={{ 'data-kem-leta': '1' }} />}
        {mejl}
        {valjFil()}
      </>
    );
  } else {
    innehall = (
      <>
        {n && <Rad titel="Leta upp säkerhetsbladet" under="Appen letar på nätet" pil onTryck={onLeta} attr={{ 'data-kem-leta': '1' }} />}
        <Rad titel="Säkerhetsblad (PDF)" sista under={n ? 'Eller välj en fil du har' : 'Ta en bild på etiketten så letar appen upp bladet'}
          hoger={<span style={{ color: FARG.bla }}>Välj fil</span>} onTryck={onValjFil} />
      </>
    );
  }
  return <Sektion rubrik="Säkerhetsblad" kort={false}>{innehall}</Sektion>;
}

export default function Kemikalier() {
  const { medarbetare } = useCurrentMedarbetare();
  const arAdmin = medarbetare?.roll === 'admin';
  const ar = svenskArManad(new Date()).ar;
  const [data, setData] = useState<Data | null | 'fel'>(null);
  const [valdId, setValdId] = useState<string | null>(null);
  const [ny, setNy] = useState(false);
  const [namn, setNamn] = useState('');
  const [platser, setPlatser] = useState<Plats[] | null | 'fel'>(null);
  const [valdaPlatser, setValdaPlatser] = useState<string[]>([]);
  const [andraVal, setAndraVal] = useState<string[] | null>(null);
  const [fil, setFil] = useState<File | null>(null);
  const [foto, setFoto] = useState<File | null>(null);
  const [fotoUrl, setFotoUrl] = useState<string | null>(null);
  const [kvitto, setKvitto] = useState<string | null>(null);
  const fotoRef = useRef<HTMLInputElement>(null);
  const djuplankKlar = useRef(false);
  const [bekraftaBort, setBekraftaBort] = useState(false);
  const [sparar, setSparar] = useState(false);
  const [fel, setFel] = useState<string | null>(null);
  const filRef = useRef<HTMLInputElement>(null);
  const [sok, setSok] = useState<Sok>(null);
  const [tillverkare, setTillverkare] = useState<string | null>(null);
  const [bladKalla, setBladKalla] = useState<string | null>(null);
  const [filBlad, setFilBlad] = useState<Blad | null>(null);
  const lastAldre = useRef(false);
  const namnRef = useRef('');
  namnRef.current = namn;
  // Ett svar som kommer efter att arket stängts eller en ny sökning startats gäller inte.
  const sokNr = useRef(0);

  const hamta = useCallback(async () => {
    if (!medarbetare) return;
    const [lista, gjorda] = await Promise.all([
      hamtaKemikalier(supabase),
      arAdmin ? hamtaGjorda(supabase, ar) : Promise.resolve(null),
    ]);
    if (!lista) { setData('fel'); return; }
    // undefined = förare (visas inte); null = inte gjord i år.
    const genomgang = !arAdmin ? undefined : gjorda?.find(g => g.punkt === 'kemikalier')?.gjordTid ?? null;
    setData({ lista, genomgang });
  }, [medarbetare, arAdmin, ar]);

  useEffect(() => { void hamta(); }, [hamta]);

  const hamtaP = useCallback(async () => {
    setPlatser(null);
    setPlatser((await hamtaPlatser(supabase, idagSv())) ?? 'fel');
  }, []);
  const harMedarbetare = !!medarbetare;
  useEffect(() => { if (harMedarbetare) void hamtaP(); }, [harMedarbetare, hamtaP]);

  // Den egna maskinen: enhetens maskin (maskindatorn), annars förarens. Den står först och är förvald när man lägger till.
  const egenMaskin = (() => {
    const id = hamtaEnhetMaskin() ?? medarbetare?.maskin_id ?? null;
    return id ? maskinNyckel(id) : null;
  })();
  const platsLista = Array.isArray(platser) ? platser : [];
  // Förarens egna platser (maskinen och bilen). Ta bort får man bara det databasen räknar som ens eget:
  // medarbetarradens maskin eller en bil där man är ansvarig.
  const serverMaskin = medarbetare?.maskin_id ? maskinNyckel(medarbetare.maskin_id) : null;
  const mina = minaPlatser(platsLista, [egenMaskin, serverMaskin], medarbetare?.id ?? null);
  const kanTaBort = (p: Plats) => p.nyckel === serverMaskin || (!!medarbetare?.id && p.ansvarig === medarbetare.id);
  const [visaAndra, setVisaAndra] = useState(false);

  const vaxlaMin = async (id: string, plats: string, laggTill: boolean) => {
    setSparar(true); setFel(null);
    const r = await minPlats(supabase, id, plats, laggTill);
    setSparar(false);
    if ('fel' in r) { setFel(r.fel); return; }
    setData(d => d && d !== 'fel' ? { ...d, lista: d.lista.map(k => k.id === id ? { ...k, platser: r.platser } : k) } : d);
    setVisaAndra(false);
  };

  const vald = data && data !== 'fel' && valdId ? data.lista.find(k => k.id === valdId) ?? null : null;

  // Pushen länkar till /kemikalier?id=<produkt>: öppna den en gång när listan är läst.
  useEffect(() => {
    if (djuplankKlar.current || !data || data === 'fel') return;
    djuplankKlar.current = true;
    const id = new URLSearchParams(window.location.search).get('id');
    if (id && data.lista.some(k => k.id === id)) setValdId(id);
  }, [data]);

  // Äldre blad (innan appen läste faroangivelserna): admin läser dem en gång i bakgrunden, ett i taget.
  useEffect(() => {
    if (!arAdmin || lastAldre.current || !data || data === 'fel') return;
    const olasta = data.lista.filter(k => k.sdbSokvag && k.hKoder == null);
    if (!olasta.length) return;
    lastAldre.current = true;
    void (async () => {
      let sparat = false;
      for (const k of olasta) {
        try {
          const url = await bladLank(supabase, k.sdbSokvag!);
          if (!url) continue;
          const r = await fetch(url);
          if (!r.ok) continue;
          const b = await lasKoderApi(await r.blob());
          if (b && await sparaKoder(supabase, k.id, b.koder, b.gransvarde)) sparat = true;
        } catch { /* nästa gång */ }
      }
      if (sparat) void hamta();
    })();
  }, [data, arAdmin, hamta]);

  // Etikettens foto i den öppna produkten.
  const etikett = vald?.etikettSokvag ?? null;
  useEffect(() => {
    setFotoUrl(null);
    if (!etikett) return;
    let aktiv = true;
    void bladLank(supabase, etikett).then(u => { if (aktiv) setFotoUrl(u); });
    return () => { aktiv = false; };
  }, [etikett]);

  const stang = () => {
    sokNr.current++;
    setValdId(null); setNy(false); setAndraVal(null); setVisaAndra(false); setBekraftaBort(false); setFel(null); setFil(null); setFoto(null); setNamn(''); setValdaPlatser([]);
    setSok(null); setTillverkare(null); setBladKalla(null); setFilBlad(null);
  };

  const leta = async (n: string, t: string | null) => {
    if (!n.trim()) return;
    const nr = ++sokNr.current;
    setSok('soker');
    const r = await sokBladApi(n.trim(), t);
    if (nr !== sokNr.current) return;
    setSok(r.status === 'hittad' ? r : r.status);
  };

  // Fotot på etiketten: appen läser namnet och letar upp bladet. Föraren gör ingenting mer.
  const lasOchLeta = async (bild: Blob) => {
    const nr = ++sokNr.current;
    setSok('laser');
    const r = await lasEtikettApi(bild);
    if (nr !== sokNr.current) return;
    if (!r.ok) { setSok(r.olaslig ? 'olaslig' : 'fel'); return; }
    const egetNamn = namnRef.current.trim();
    if (!egetNamn) setNamn(r.etikett.namn);
    setTillverkare(r.etikett.tillverkare);
    await leta(egetNamn || r.etikett.namn, r.etikett.tillverkare);
  };


  const kor = async (f: () => Promise<string | null>, efter: () => void = stang) => {
    setSparar(true); setFel(null);
    const e = await f();
    setSparar(false);
    if (e) { setFel(e); return; }
    efter();
    void hamta();
  };

  const oppna = async (k: Kemikalie) => {
    if (!k.sdbSokvag) return;
    setFel(null);
    // Fliken öppnas direkt i trycket (annars stoppar Safari den), länken fylls i efteråt.
    const w = window.open('', '_blank');
    const url = await bladLank(supabase, k.sdbSokvag);
    if (!url) { w?.close(); setFel('Kunde inte öppna säkerhetsbladet. Försök igen.'); return; }
    if (w) w.location.href = url; else window.location.href = url;
  };

  const valjFil = (f: File | null, sedan?: (f: File) => void) => {
    setFel(null);
    if (!f) return;
    const e = filFel(f);
    if (e) { setFel(e); return; }
    sokNr.current++; setSok(null); setBladKalla(null);
    if (sedan) { sedan(f); return; }
    setFil(f); setFilBlad(null);
    void lasKoderApi(f).then(b => setFilBlad(b));
  };

  const valjFoto = (f: File | null) => {
    setFel(null);
    if (!f) return;
    const e = bildFel(f);
    if (e) { setFel(e); return; }
    setFoto(f);
    if (!fil) void (async () => {
      const bild = await komprimeraMarkeringFoto(f).catch(() => f);
      await lasOchLeta(bild);
    })();
  };

  const spara = () => void kor(async () => {
    const bild = foto ? await komprimeraMarkeringFoto(foto).catch(() => foto) : null;
    return laggTill(supabase, namn, valdaPlatser, fil, bild, filBlad?.koder ?? null, filBlad?.gransvarde ?? null);
  }, () => {
    const utanBlad = !fil;
    const n = namn.trim();
    stang();
    setKvitto(utanBlad && !arAdmin ? `${n} är tillagd. Arbetsledningen ordnar säkerhetsbladet.` : `${n} är tillagd.`);
  });

  const s = data && data !== 'fel' ? svar(data.lista) : null;
  const su = data && data !== 'fel' && data.lista.length > 0 ? svarUnder(data.lista) : null;
  // Platserna krävs när man lägger till — men bara om de gick att läsa (annars stoppar ett nätfel ingen).
  const kravPlats = platsLista.length > 0;
  const kanSpara = !!namn.trim() && (!kravPlats || valdaPlatser.length > 0);

  const rad = (k: Kemikalie, sista: boolean, gruppNyckel: string | null) => {
    const fara = faraRad(k);
    const symboler = piktogram(k.hKoder).length > 0;
    const under = symboler || fara ? (
      <span style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.xs, marginTop: AVSTAND.xs }}>
        {symboler && <Symboler koder={k.hKoder} />}
        {fara && <span style={{ color: FARG.orange }}>{fara}</span>}
      </span>
    ) : (!Array.isArray(platser) && !gruppNyckel ? radUnder(k) : undefined);
    return (
      <Rad key={`${gruppNyckel ?? 'x'}-${k.id}`} titel={k.namn} sista={sista} pil under={under}
        hoger={k.sdbSokvag ? undefined : <span style={{ color: FARG.orange }}>Saknas</span>}
        attr={{ 'data-kem': k.id }}
        onTryck={() => { setFel(null); setValdId(k.id); }} />
    );
  };

  return (
    <div style={{ ...VY_ROT, minHeight: ROT_MIN_HOJD }}>
      <style>{designCss}</style>
      <div style={{ ...kolumnRot('smal'), paddingTop: AVSTAND.l, paddingBottom: `calc(${AVSTAND.xxl}px + env(safe-area-inset-bottom))` }}>
        <header style={{ margin: `${AVSTAND.s}px 0 ${AVSTAND.xl}px` }}>
          <h1 data-testid="kem-svar" style={{ margin: 0, ...TYP.titel, color: s?.ton ? FARG.orange : FARG.text }}>
            {data === null ? 'Läser …' : data === 'fel' ? 'Kunde inte läsa kemikalierna' : s!.text}
          </h1>
          {su ? (
            <p data-kem-svar-under style={{ ...TYP.meta, color: FARG.text2, margin: `${AVSTAND.xs}px 0 0` }}>
              {su.text}{su.orange && kravPlats && <> · <span style={{ color: FARG.orange }}>{su.orange}</span></>}
            </p>
          ) : s?.under && <p style={{ ...TYP.meta, color: FARG.text2, margin: `${AVSTAND.xs}px 0 0` }}>{s.under}</p>}
          {data === 'fel' && (
            <button type="button" onClick={() => { setData(null); void hamta(); }} style={{ ...KNAPP.sekundar, marginTop: AVSTAND.m }}>Försök igen</button>
          )}
        </header>

        {data && data !== 'fel' && data.lista.length > 0 && Array.isArray(platser) && (
          grupperaPaPlats(data.lista, platser, egenMaskin).map(g => (
            <div key={g.nyckel ?? 'utan'} data-kem-grupp={g.nyckel ?? 'utan'}>
              <Sektion rubrik={g.nyckel === egenMaskin && egenMaskin ? `${g.namn} · din maskin` : g.namn}
                not={g.nyckel === null ? (arAdmin ? 'Tryck på produkten och välj var den finns.' : 'Arbetsledningen väljer var de finns.') : undefined}>
                {g.produkter.map((k, i, alla) => rad(k, i === alla.length - 1, g.nyckel))}
              </Sektion>
            </div>
          ))
        )}
        {data && data !== 'fel' && data.lista.length > 0 && !Array.isArray(platser) && (
          <>
            {platser === 'fel' && (
              <p data-kem-platsfel style={{ ...TYP.text, color: FARG.orange, margin: `0 0 ${AVSTAND.m}px` }}>
                Kunde inte läsa platserna.{' '}
                <button type="button" onClick={() => void hamtaP()} style={{ ...KNAPP.lank, display: 'inline', minHeight: 44 }}>Försök igen</button>
              </p>
            )}
            <Sektion rubrik="Produkter">
              {ordna(data.lista).map((k, i, alla) => rad(k, i === alla.length - 1, null))}
            </Sektion>
          </>
        )}

        {data && data !== 'fel' && (
          <>
            {kvitto && <p role="status" data-kem-kvitto style={{ ...TYP.text, color: FARG.gron, margin: `${AVSTAND.l}px 0 0` }}>✓ {kvitto}</p>}
            <button type="button" data-kem-ny onClick={() => {
              setFel(null); setKvitto(null); setNy(true);
              setValdaPlatser(egenMaskin && platsLista.some(p => p.nyckel === egenMaskin) ? [egenMaskin] : []);
            }}
              style={{ ...KNAPP.sekundar, width: '100%', marginTop: AVSTAND.l, marginBottom: AVSTAND.xl }}>Lägg till något du köpt</button>
            <Sektion rubrik="Riskerna">
              <Rad titel="Riskbedömning för kemikalier" under="Tanka, byta olja, spraya, avgaser" href="/riskbedomning?typ=kemikalier" sista
                attr={{ 'data-kem-risk': '1' }} />
            </Sektion>
          </>
        )}
        {data && data !== 'fel' && arAdmin && (
          <>
            <Sektion rubrik={`Genomgången ${ar}`}>
              {data.genomgang ? (
                <Rad titel={<span style={{ color: FARG.gron }}>✓ Genomgången är gjord</span>} under={datumText(data.genomgang)} sista />
              ) : (
                <Rad titel="Listan stämmer" sista attr={{ 'data-kem-genomgang': '1' }}
                  under="Tryck när ni gått igenom allt en gång i år"
                  onTryck={sparar ? undefined : () => void kor(() => markeraGjord(supabase, ar, 'kemikalier', 'Kemikalielistan genomgången i appen'), () => {})} />
              )}
            </Sektion>
          </>
        )}
        {fel && !vald && !ny && <p role="alert" style={{ ...TYP.text, color: FARG.orange, marginTop: AVSTAND.m }}>{fel}</p>}
      </div>

      {/* En produkt: EN knapp, Öppna säkerhetsbladet. Admin ser mer under. */}
      {vald && (
        <Ark rubrik={vald.namn} stang="Klar" onStang={stang}
          fot={vald.sdbSokvag ? (
            <button type="button" data-kem-oppna onClick={() => void oppna(vald)} style={KNAPP.primar}>Öppna säkerhetsbladet</button>
          ) : undefined}>
          {fotoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fotoUrl} alt={`Etiketten på ${vald.namn}`} data-kem-foto
              style={{ display: 'block', width: '100%', maxHeight: 320, objectFit: 'contain', borderRadius: RADIE.kort, background: FARG.upphojt, marginBottom: AVSTAND.l }} />
          )}
          {piktogram(vald.hKoder).length > 0 && (
            <div style={{ marginBottom: AVSTAND.l }}><Symboler koder={vald.hKoder} stor /></div>
          )}
          {!arAdmin && kravPlats && (() => {
            const har = new Set(vald.platser ?? []);
            const andra = platsLista.filter(p => !har.has(p.nyckel) && !mina.some(m => m.nyckel === p.nyckel));
            return (
              <Sektion rubrik="Har du den också?" kort={false} not={mina.length ? undefined : 'Tryck där du har den.'}>
                <div data-kem-min style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s }}>
                  {mina.map(p => har.has(p.nyckel) ? (
                    <div key={p.nyckel} data-kem-min-har={p.nyckel}
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
                      <span style={{ ...TYP.text, color: FARG.gron }}>✓ Finns i {p.namn}</span>
                      {kanTaBort(p) && (
                        <button type="button" data-kem-min-bort={p.nyckel} disabled={sparar}
                          onClick={() => void vaxlaMin(vald.id, p.nyckel, false)}
                          style={{ ...KNAPP.tertiar, width: 'auto' }}>Ta bort</button>
                      )}
                    </div>
                  ) : (
                    <button key={p.nyckel} type="button" data-kem-min-lagg={p.nyckel} disabled={sparar}
                      onClick={() => void vaxlaMin(vald.id, p.nyckel, true)}
                      style={{ ...KNAPP.sekundar, width: '100%', ...(sparar ? INAKTIV : {}) }}>Finns i {p.namn} också</button>
                  ))}
                  {andra.length > 0 && (mina.length && !visaAndra ? (
                    <button type="button" data-kem-min-annan onClick={() => setVisaAndra(true)}
                      style={{ ...KNAPP.tertiar, width: 'auto', alignSelf: 'flex-start' }}>Någon annanstans</button>
                  ) : (
                    <div data-kem-min-andra style={{ display: 'flex', flexWrap: 'wrap', gap: AVSTAND.s }}>
                      {andra.map(p => (
                        <button key={p.nyckel} type="button" data-kem-min-lagg={p.nyckel} disabled={sparar}
                          onClick={() => void vaxlaMin(vald.id, p.nyckel, true)}
                          style={{ ...KNAPP.sekundar, width: 'auto', minHeight: 44, padding: `0 ${AVSTAND.m}px`, ...(sparar ? INAKTIV : {}) }}>
                          {p.namn}
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              </Sektion>
            );
          })()}
          {faror(vald.hKoder).length > 0 && (
            <Sektion rubrik="Det här är farligt" kort={false}>
              {faror(vald.hKoder).map((f, i, alla) => (
                <Rad key={f.slag} titel={<span style={{ color: f.allvarlig ? FARG.orange : FARG.text }}>{f.titel}</span>} under={f.gora}
                  sista={i === alla.length - 1} attr={{ 'data-kem-fara': f.slag }} />
              ))}
            </Sektion>
          )}
          <Sektion rubrik="Om produkten" kort={false}>
            <Rad titel="Var den finns" attr={{ 'data-kem-var': '1' }}
              under={platsText(vald, platsLista) ?? (vald.varFinns?.trim() || <span style={{ color: FARG.orange }}>Inte vald</span>)}
              onTryck={arAdmin && kravPlats ? () => setAndraVal(andraVal ? null : [...(vald.platser ?? [])]) : undefined} pil={arAdmin && kravPlats} />
            {arAdmin && andraVal && (
              <div data-kem-andra-platser style={{ padding: `${AVSTAND.s}px 0 ${AVSTAND.m}px` }}>
                <PlatsVal platser={platsLista} valda={andraVal} onChange={setAndraVal} />
                {(() => {
                  const andrat = !lika(andraVal, vald.platser ?? []);
                  return (
                    <button type="button" data-kem-spara-platser disabled={sparar || !andrat}
                      onClick={() => void kor(() => andraPlatser(supabase, vald.id, andraVal), () => setAndraVal(null))}
                      style={{ ...KNAPP.sekundar, width: '100%', marginTop: AVSTAND.m, ...(sparar || !andrat ? INAKTIV : {}) }}>Spara</button>
                  );
                })()}
              </div>
            )}
            <Rad titel="Gränsvärde" attr={{ 'data-kem-grans': '1' }} sista={!arCmr(vald.hKoder) && (!arAdmin || !vald.sdbSokvag)}
              under={gransvardeText(vald.gransvarde, !!vald.sdbSokvag)} />
            {arCmr(vald.hKoder) && (
              <Rad titel="Särskilda regler" attr={{ 'data-kem-cmr': '1' }} sista={!arAdmin || !vald.sdbSokvag}
                under={<span style={{ color: FARG.orange }}>{CMR_REGEL}</span>} />
            )}
            {arAdmin && vald.sdbSokvag && (
              <Rad titel="Säkerhetsblad" sista
                under={vald.sdbSokvag ? (vald.sdbTid ? `Uppladdat ${datumText(vald.sdbTid)}` : 'Finns') : <span style={{ color: FARG.orange }}>Saknas</span>}
                hoger={<span style={{ color: FARG.bla }}>{vald.sdbSokvag ? 'Byt' : 'Ladda upp'}</span>}
                onTryck={sparar ? undefined : () => filRef.current?.click()} />
            )}
          </Sektion>
          {arAdmin && !vald.sdbSokvag && (
            <BladSok sok={sok} fil={null} kalla={null} namn={vald.namn} tillverkare={null} avsandare={medarbetare?.namn ?? null}
              onLeta={() => void leta(vald.namn, null)}
              onRatt={() => { if (sok && typeof sok === 'object') { const f = sok.fil; const k = sok.koder; const g = sok.gransvarde; setSok(null); void kor(() => bytBlad(supabase, vald.id, f, k, g), () => {}); } }}
              onFel={() => setSok('inget')}
              onValjFil={() => filRef.current?.click()} />
          )}
          {!vald.sdbSokvag && !arAdmin && (
            <p style={{ ...TYP.text, color: FARG.orange, margin: `${AVSTAND.m}px 0 0` }}>Säkerhetsbladet saknas. Arbetsledningen ordnar det.</p>
          )}
          {sparar && <p style={{ ...TYP.meta, color: FARG.text2 }}>Sparar …</p>}
          {fel && <p role="alert" style={{ ...TYP.text, color: FARG.orange, margin: `${AVSTAND.m}px 0 0` }}>{fel}</p>}
          {arAdmin && (bekraftaBort ? (
            <div style={{ marginTop: AVSTAND.xl }}>
              <p style={{ ...TYP.text, color: FARG.text, margin: `0 0 ${AVSTAND.s}px` }}>Används den inte längre? Den försvinner ur listan.</p>
              <button type="button" data-kem-bort-ja disabled={sparar} onClick={() => void kor(() => taBort(supabase, vald.id))}
                style={{ ...KNAPP.sekundar, width: '100%', color: FARG.rod }}>Ta bort</button>
            </div>
          ) : (
            <button type="button" data-kem-bort onClick={() => setBekraftaBort(true)}
              style={{ ...KNAPP.tertiar, color: FARG.rod, marginTop: AVSTAND.xl }}>Används inte längre</button>
          ))}
          <input ref={filRef} type="file" accept="application/pdf,.pdf" hidden aria-hidden="true"
            onChange={e => { const f = e.target.files?.[0] ?? null; e.target.value = ''; valjFil(f, ff => void kor(async () => { const b = await lasKoderApi(ff); return bytBlad(supabase, vald.id, ff, b?.koder ?? null, b?.gransvarde ?? null); }, () => {})); }} />
        </Ark>
      )}

      {/* Ny produkt: namn, platserna med ett tryck, blad (valfritt). EN knapp: Lägg till. */}
      {ny && (
        <Ark rubrik="Lägg till" onStang={stang}
          fot={<button type="button" data-kem-spara disabled={sparar || !kanSpara}
            onClick={spara}
            style={{ ...KNAPP.primar, ...(sparar || !kanSpara ? INAKTIV : {}) }}>{sparar ? 'Sparar …' : 'Lägg till'}</button>}>
          <Sektion rubrik="Etiketten" kort={false}>
            <Rad titel="Foto på etiketten" sista attr={{ 'data-kem-fotorad': '1' }}
              under={foto ? foto.name : 'Appen läser namnet och letar upp säkerhetsbladet'}
              hoger={<span style={{ color: FARG.bla }}>{foto ? 'Ta ny' : 'Ta bild'}</span>}
              onTryck={() => fotoRef.current?.click()} />
          </Sektion>
          <Falt etikett="Vad heter den?" value={namn} onChange={setNamn} placeholder="T.ex. Hydraulolja Biohyd 46" />
          {data && data !== 'fel' && (() => {
            const forslag = liknande(data.lista, namn);
            if (!forslag.length) return null;
            return (
              <div data-kem-forslag>
                <Sektion rubrik="Är det den här?" not="Finns den redan räcker det att trycka på den och säga var du har den.">
                  {forslag.map((k, i) => (
                    <Rad key={k.id} titel={k.namn} pil sista={i === forslag.length - 1} attr={{ 'data-kem-forslag-rad': k.id }}
                      under={platsText(k, platsLista) ?? undefined}
                      onTryck={() => { const id = k.id; stang(); setValdId(id); }} />
                  ))}
                </Sektion>
              </div>
            );
          })()}
          <Sektion rubrik="Var finns den?" kort={false} not={kravPlats ? 'Tryck på alla ställen där den finns.' : undefined}>
            {kravPlats ? <PlatsVal platser={platsLista} valda={valdaPlatser} onChange={setValdaPlatser} />
              : platser === 'fel' ? (
                <p data-kem-platsfel style={{ ...TYP.text, color: FARG.orange, margin: 0 }}>
                  Kunde inte läsa platserna.{' '}
                  <button type="button" onClick={() => void hamtaP()} style={{ ...KNAPP.lank, display: 'inline', minHeight: 44 }}>Försök igen</button>
                </p>
              ) : <p style={{ ...TYP.meta, color: FARG.text2, margin: 0 }}>Läser platserna …</p>}
          </Sektion>
          <BladSok sok={sok} fil={fil} kalla={bladKalla} namn={namn} tillverkare={tillverkare} avsandare={medarbetare?.namn ?? null}
            onLeta={() => void leta(namn, tillverkare)}
            onRatt={() => { if (sok && typeof sok === 'object') { setFil(sok.fil); setBladKalla(sok.kalla); setFilBlad({ koder: sok.koder, gransvarde: sok.gransvarde }); setSok(null); } }}
            onFel={() => setSok('inget')}
            onValjFil={() => filRef.current?.click()} />
          {fil && piktogram(filBlad?.koder).length > 0 && (
            <div style={{ margin: `${AVSTAND.m}px 0 0` }}><Symboler koder={filBlad?.koder} /></div>
          )}
          {fil && faraRad({ hKoder: filBlad?.koder ?? null }) && (
            <p data-kem-ny-fara style={{ ...TYP.text, color: FARG.orange, margin: `${AVSTAND.m}px 0 0` }}>
              {faraRad({ hKoder: filBlad?.koder ?? null })}. Den ska ni titta på särskilt i riskbedömningen.
            </p>
          )}
          <input ref={fotoRef} type="file" accept="image/*" capture="environment" hidden aria-hidden="true"
            onChange={e => { const f = e.target.files?.[0] ?? null; e.target.value = ''; valjFoto(f); }} />
          {fel && <p role="alert" style={{ ...TYP.text, color: FARG.orange, margin: `${AVSTAND.m}px 0 0` }}>{fel}</p>}
          <input ref={filRef} type="file" accept="application/pdf,.pdf" hidden aria-hidden="true"
            onChange={e => { const f = e.target.files?.[0] ?? null; e.target.value = ''; valjFil(f); }} />
        </Ark>
      )}
    </div>
  );
}
