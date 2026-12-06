'use client';
// "Ligger i skogen" — innehållet. Visas på två ställen: som egen sida (/uppfoljning/i-skogen,
// telefon och iPad stående, med "‹ Uppföljning") och i Uppföljningens högra halva på stor skärm
// innan man valt en trakt (Martin 2026-12-06: "jag vill inte att det visas något objekt där").
// Ursprungligen: /uppfoljning/i-skogen — "Ligger i skogen" som egen sida (Martin 2026-11-21: "en sammanställning på
// alla avverkningar som ligger eller skördas", "så man slipper gå in på varje trakt").
// Varje trakt visar BARA hur länge virket legat, när skördaren och skotaren körde och vädret under
// tiden — volym och läge står redan i Uppföljning. Samma innehåll som A4 via "Dela som PDF".
// Modellen (urval, rader, A4) bor i lib/iSkogenSida; sidan ritar bara.
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AVSTAND, FARG, INAKTIV, KNAPP, ROT_MIN_HOJD, TRAFFYTA, TYP, kolumnRot } from '@/lib/design/tokens';
import Sektion from '@/components/design/Sektion';
import Rad from '@/components/design/Rad';
import Ark from '@/components/design/Ark';
import PdfForhandsvisning from '@/app/helikopter/_components/PdfForhandsvisning';
import { useUppfoljningList } from '../hooks/useUppfoljningList';
import { dagOrd, KLARA_VISAS_DAGAR } from '../lib/iSkogen';
import { skogKort, skogDokument, skogenAvObjekt, vantarSvar, kortUnder, LANG_VANTAN_DAGAR, tidRader, helaCykeln, vaderPerPeriod, vaderRad, type SkogKort, type SkogGrupp } from '../lib/iSkogenSida';
import { useForstaDag } from './useForstaDag';
import { useVaderAlla } from './useVaderAlla';
import { svenskIdag } from '../lib/datum';

export default function ISkogenInnehall({ tillbaka }: { tillbaka: boolean }) {
  const router = useRouter();
  const { objekt, loading, error, forsokIgen: lasOmListan } = useUppfoljningList();
  const idag = svenskIdag();
  // Bara trakterna på sidan får sin första fällningsdag läst.
  const visade = useMemo(() => {
    const { skogen } = skogenAvObjekt(objekt, Date.now());
    return [...skogen.rader.map(r => r.o), ...skogen.klara.map(k => k.o)];
  }, [objekt]);
  const forsta = useForstaDag(visade);
  const kort = useMemo(() => skogKort(forsta ? objekt : [], Date.now(), idag, forsta ?? undefined), [objekt, idag, forsta]);
  const alla = useMemo(() => [...kort.iSkogen, ...kort.framme], [kort]);
  const { vader, forsokIgen } = useVaderAlla(alla);
  const [pdf, setPdf] = useState(false);
  // Ett tryck på en trakt öppnar tiden och vädret i ett ark här — aldrig traktens uppföljning
  // (Martin 2026-11-22: "jag vill bara se all infon om tiden och vädret").
  const [vald, setVald] = useState<SkogKort | null>(null);
  // Framme vid avlägget är historik: EN rad som fälls ut på plats.
  const [visaFramme, setVisaFramme] = useState(false);

  const nagotFel = alla.some(k => { const s = vader.get(k.nyckel); return s && !s.ok && s.orsak === 'las'; });
  const vaderKlart = alla.every(k => vader.has(k.nyckel));

  // EN rad per trakt: namnet, EN rad under och dagarna stort till höger (Martin 2026-12-06: "mindre rörigt").
  // Allt annat — stegen, tidslinjen, vädret per period — står i arket.
  const kortRad = (k: SkogKort, i: number, lista: SkogKort[]) => {
    const lang = k.grupp === 'vantar' && k.dagar != null && k.dagar >= LANG_VANTAN_DAGAR;
    return (
      <Rad
        key={k.nyckel}
        titel={k.namn}
        hoger={k.dagar == null || k.grupp === 'skordas' ? undefined : <span style={{ color: lang ? FARG.orange : FARG.text }}>{`${k.dagar} ${dagOrd(k.dagar)}`}</span>}
        under={<span data-skogen-vader>{kortUnder(k, vader.get(k.nyckel), idag)}</span>}
        onTryck={() => setVald(k)}
        sista={i === lista.length - 1}
        attr={{ 'data-skogen-trakt': k.nyckel, 'data-skogen-grupp': k.grupp }}
      />
    );
  };
  const grupp = (g: SkogGrupp) => kort.iSkogen.filter(k => k.grupp === g);
  const GRUPPER: { g: SkogGrupp; rubrik: string }[] = [
    { g: 'vantar', rubrik: 'Väntar på skotaren' },
    { g: 'skotas', rubrik: 'Skotas nu' },
    { g: 'skordas', rubrik: 'Skördas nu' },
  ];

  return (
    <div style={{ ...kolumnRot('smal'), minHeight: ROT_MIN_HOJD, padding: `0 ${AVSTAND.sidmarginal}px ${AVSTAND.xxl}px` }} data-i-skogen>
      {tillbaka && <button
        onClick={() => router.push('/uppfoljning')}
        style={{ display: 'flex', alignItems: 'center', minHeight: 44, padding: 0, background: 'none', border: 'none', color: FARG.bla, cursor: 'pointer', fontFamily: 'inherit', ...TYP.text }}
      >
        ‹ Uppföljning
      </button>}
      <h1 style={{ ...TYP.titel, margin: `${tillbaka ? AVSTAND.s : AVSTAND.l}px 0 ${AVSTAND.xs}px` }}>Ligger i skogen</h1>

      {loading || (!error && !forsta) ? (
        <div style={{ ...TYP.meta, color: FARG.text2 }}>Läser trakterna …</div>
      ) : error ? (
        <div>
          <div style={{ ...TYP.meta, color: FARG.orange }}>Kunde inte läsa trakterna.</div>
          <button onClick={lasOmListan} style={{ marginTop: AVSTAND.s, minHeight: TRAFFYTA.min, padding: 0, background: 'transparent', border: 'none', cursor: 'pointer', fontFamily: 'inherit', ...TYP.meta, color: FARG.bla }}>Försök igen</button>
        </div>
      ) : (
        <>
          <div style={{ ...TYP.text, color: FARG.text2, marginBottom: AVSTAND.xl }} data-skogen-svar>{vantarSvar(kort)}</div>

          {GRUPPER.map(({ g, rubrik }) => {
            const lista = grupp(g);
            if (lista.length === 0) return null;
            return (
              <div key={g} data-skogen-sektion={g}>
                <Sektion rubrik={rubrik}>{lista.map(kortRad)}</Sektion>
              </div>
            );
          })}

          {kort.framme.length > 0 && (
            <Sektion rubrik="Klart">
              <Rad
                titel="Framme vid avlägget"
                under={`${kort.framme.length} ${kort.framme.length === 1 ? 'trakt' : 'trakter'} senaste ${KLARA_VISAS_DAGAR} dagarna`}
                hoger={visaFramme ? 'Dölj' : undefined}
                onTryck={() => setVisaFramme(v => !v)}
                pil={!visaFramme}
                sista={!visaFramme}
                attr={{ 'data-skogen-framme': '' }}
              />
              {visaFramme && kort.framme.map(kortRad)}
            </Sektion>
          )}

          {nagotFel && (
            <button onClick={forsokIgen} style={{ display: 'block', margin: `${AVSTAND.l}px 0 0`, minHeight: 44, padding: 0, background: 'none', border: 'none', color: FARG.bla, cursor: 'pointer', fontFamily: 'inherit', ...TYP.meta }}>
              Hämta vädret igen
            </button>
          )}

          {alla.length > 0 && (
            <>
              <button
                onClick={() => setPdf(true)}
                disabled={!vaderKlart}
                style={{ ...KNAPP.primar, marginTop: AVSTAND.s, ...(vaderKlart ? {} : INAKTIV) }}
                data-skogen-pdf
              >
                Dela som PDF
              </button>
              <div style={{ ...TYP.meta, color: FARG.text3, marginTop: AVSTAND.s, textAlign: 'center' }}>
                {vaderKlart ? 'Samma innehåll som här, på en A4.' : 'Väntar på vädret …'}
              </div>
            </>
          )}
        </>
      )}

      {vald && (() => {
        const svar = vader.get(vald.nyckel);
        const perioder = vaderPerPeriod(vald.tid, svar, idag);
        const tid = tidRader(vald.tid, idag);
        const cykel = helaCykeln(vald.tid, idag);
        return (
          <Ark rubrik={vald.namn} onStang={() => setVald(null)} stang="Klar">
            <div data-skogen-ark>
              {cykel && (
                <div style={{ marginBottom: AVSTAND.xl }} data-skogen-cykel>
                  <div style={{ ...TYP.meta, color: FARG.text2 }}>{cykel.rubrik}</div>
                  <div style={{ ...TYP.tal, color: FARG.text }}>{cykel.dagar} {dagOrd(cykel.dagar)}</div>
                  <div style={{ ...TYP.meta, color: FARG.text3 }}>{cykel.under}</div>
                </div>
              )}
              <Sektion rubrik="Tidslinjen" kort={false}>
                {tid.map((r, i) => (
                  <Rad key={r.nyckel} titel={r.titel} hoger={r.hoger} under={r.under} sista={i === tid.length - 1} attr={{ 'data-skogen-tid': r.nyckel }} />
                ))}
              </Sektion>
              <Sektion rubrik="Vädret" kort={false} not="Beräknat för traktens plats (Open-Meteo).">
                {perioder && perioder.length > 0
                  ? perioder.map((r, i) => (
                    <Rad key={r.nyckel} titel={r.titel} hoger={r.hoger} under={r.under} sista={i === perioder.length - 1} attr={{ 'data-skogen-period': r.nyckel }} />
                  ))
                  : <Rad titel="Hela tiden" under={vaderRad(svar)} sista />}
              </Sektion>
            </div>
          </Ark>
        );
      })()}

      {pdf && (
        <PdfForhandsvisning
          skapa={async () => {
            const { skapaArbetsmiljoPdf } = await import('@/lib/arbetsmiljo/pdf');
            return skapaArbetsmiljoPdf(skogDokument(kort, vader, idag));
          }}
          filnamn={`ligger-i-skogen-${idag}`}
          titel="Ligger i skogen"
          onStang={() => setPdf(false)}
        />
      )}
    </div>
  );
}
