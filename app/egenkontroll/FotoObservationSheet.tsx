'use client';

// FOTO FÖRST: arket som kommer upp när man tagit en bild med Foto-knappen på kartan.
// Bilden, Bra eller Dåligt, vad det gäller, en rad text, Spara. Allt läggs i egenkontrollens kö i telefonen (observationen först,
// fotot efter) och skickas när nätet finns — arket stängs så fort telefonen sparat. Reglerna: lib/egenkontrollFotoObs.ts.
//
// Telefon: bilden överst, valen under. Från 900 px (iPad liggande, dator): bilden till vänster, valen till höger.
//
// SKRIV PÅ BILDEN (2026-12-04, som Vidas uppföljning): under bilden en knapp som öppnar fotoytan med Punkt · Linje · Pil och text. Fotot finns
// inte på servern än, så det man ritar är UTKAST i minnet (lib/egenkontrollFotoUtkast.ts) och följer med fotot in i kön när man trycker Spara.
// Stängs arket utan Spara försvinner utkasten med bilden.

import { useEffect, useMemo, useRef, useState } from 'react';
import Ark from '@/components/design/Ark';
import { AVSTAND, FARG, IKON, KNAPP, RADIE, TRAFFYTA, TYP, INAKTIV } from '@/lib/design/tokens';
import { OBSERVATION_TYPER, OBSERVATION_TYP_ETIKETT, nyttPunktId, type ObservationTyp } from '@/lib/egenkontrollObservation';
import { FOTO_OMDOMEN, FOTO_TEXT_MAX, fotoSparKrav, rensaFotoText, type FotoOmdome } from '@/lib/egenkontrollFotoObs';
import { byggSokvag } from '@/lib/egenkontrollfoto';
import { laggIEgenkontrollKo } from '@/lib/egenkontrollKoKopplad';
import { andraUtkast, skapaUtkast, utkastText, utkastTillPoster } from '@/lib/egenkontrollFotoUtkast';
import type { Notering } from '@/lib/egenkontrollNotering';
import FotoNoteringYta from './FotoNoteringYta';
import Ikon from '@/components/design/Ikon';
import type { NoteringLagring } from './NoteringSheet';
import OrsakVal from './OrsakVal';
import { foreslaOrsaker, kontextRader, type Orsak, type OrsakKontext } from '@/lib/egenkontrollOrsak';
import { hamtaOrsakKontext } from '@/lib/egenkontroll';

type Position = { lat: number; lng: number };

/** Så länge väntar arket på en GPS-fix innan kartans mitt får duga. */
export const RESERV_EFTER_MS = 6000;

const CSS = `
.fobs-ram{display:flex;flex-direction:column;gap:${AVSTAND.l}px}
@media (min-width:900px){.fobs-ram{flex-direction:row;align-items:flex-start}.fobs-bild{flex:1 1 55%;min-width:0}.fobs-val{flex:1 1 45%;min-width:0}}
`;

export default function FotoObservationSheet({
  bild, egenkontrollId, position, reservPosition = null, onStang, onSparad,
}: {
  bild: Blob;
  egenkontrollId: string;
  /** Positionen just nu (följer GPS:en). Den första som finns frysas — det är där bilden togs. */
  position: Position | null;
  /** Traktens mitt. Kommer ingen GPS-fix inom RESERV_EFTER_MS sparas fotot här i stället — Spara ska aldrig vara grå för alltid. */
  reservPosition?: Position | null;
  onStang: () => void;
  /** Kallas när fotot ligger i kön. Omdömet och kategorin följer med, så sidan kan svara på frågan med samma ämne (fotoBesvarar). */
  onSparad: (ton: FotoOmdome, typ: ObservationTyp) => void;
}) {
  const [ton, setTon] = useState<FotoOmdome | null>(null);
  const [typ, setTyp] = useState<ObservationTyp | null>(null);
  const [text, setText] = useState('');
  const [plats, setPlats] = useState<Position | null>(position);
  const [sparar, setSparar] = useState(false);
  const [fel, setFel] = useState<string | null>(null);

  // Ingen fix inom några sekunder (tät skog, iOS utan platsfråga): kartans mitt får duga — och arket säger det. Kommer en fix senare gäller den.
  const [reserv, setReserv] = useState(false);
  useEffect(() => { if (position && (!plats || reserv)) { setPlats(position); setReserv(false); } }, [plats, position, reserv]);
  useEffect(() => {
    if (plats || !reservPosition) return;
    const t = setTimeout(() => { setPlats(reservPosition); setReserv(true); }, RESERV_EFTER_MS);
    return () => clearTimeout(t);
  }, [plats, reservPosition]);

  // Fotots id bestäms när arket öppnas: utkasten pekar på det, och samma id används när fotot läggs i kön.
  const fotoIdRef = useRef<string>(nyttPunktId());
  const [utkast, setUtkast] = useState<Notering[]>([]);
  const [rita, setRita] = useState(false);
  const lagring: NoteringLagring = useMemo(() => ({
    skapa: (i) => setUtkast((l) => skapaUtkast(l, i)),
    andra: (id, nytt) => setUtkast((l) => andraUtkast(l, id, nytt)),
  }), []);

  const url = useMemo(() => URL.createObjectURL(bild), [bild]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  // VAR UPPSTOD DET? (tavla 11) — bara på ett Dåligt foto. Serverns fakta om platsen hämtas en gång när platsen finns; utan nät: inga fakta.
  const dalig = ton === 'avvikelse';
  const [kontext, setKontext] = useState<OrsakKontext | null>(null);
  const kontextFor = useRef<string | null>(null);
  useEffect(() => {
    if (!dalig || !plats) return;
    const nyckel = `${plats.lat.toFixed(5)},${plats.lng.toFixed(5)}`;
    if (kontextFor.current === nyckel) return;
    kontextFor.current = nyckel;
    let aktiv = true;
    hamtaOrsakKontext(egenkontrollId, plats.lat, plats.lng).then((k) => { if (aktiv) setKontext(k); });
    return () => { aktiv = false; };
  }, [dalig, plats, egenkontrollId]);
  const foreslaget = useMemo(() => foreslaOrsaker(typ, kontext), [typ, kontext]);
  const [orsaker, setOrsaker] = useState<Orsak[]>([]);
  const [orsakRord, setOrsakRord] = useState(false);
  // Systemet föreslår, användaren godkänner: förslaget är förvalt tills man själv trycker på ett val.
  const visadeOrsaker = orsakRord ? orsaker : foreslaget;
  const [atgard, setAtgard] = useState('');
  const fakta = dalig ? kontextRader(kontext) : [];

  const grundKrav = fotoSparKrav({ ton, typ, position: plats });
  // LUGN RUNDA (2026-12-05): orsaken är frivillig — ute på hygget ska ingen fråga stå i vägen för fotot.
  // Förslaget är förvalt som förut; väljer man bort allt sparas fotot utan orsak.
  const krav = grundKrav;

  const spara = async () => {
    if (!krav.kan || !plats || !ton || !typ) return;
    setSparar(true);
    setFel(null);
    try {
      const punktId = nyttPunktId();
      const tid = new Date().toISOString();
      // Observationen först, fotot efter: kön skickar i den ordningen, och fotot väntar (23503) tills raden finns.
      await laggIEgenkontrollKo({
        typ: 'observation', rundaId: egenkontrollId, punktId, ton, obsTyp: typ,
        kommentar: text.trim() === '' ? null : text.trim(), lat: plats.lat, lng: plats.lng, tid,
      });
      const fotoId = fotoIdRef.current;
      await laggIEgenkontrollKo({
        typ: 'foto', rundaId: egenkontrollId, punktId, fotoId, sokvag: byggSokvag(egenkontrollId, punktId),
        buf: await bild.arrayBuffer(), mime: bild.type || 'image/jpeg', lat: plats.lat, lng: plats.lng, tagen: tid, uppladdad: false,
      });
      // Det man skrivit på bilden: efter fotot, i fotots fil — skickas när fotots rad finns.
      for (const post of utkastTillPoster(utkast, egenkontrollId, fotoId)) await laggIEgenkontrollKo(post);
      // Orsaken: i observationens fil, efter raden. Förslaget följer med, så det går att se hur ofta det stämde.
      if (ton === 'avvikelse' && visadeOrsaker.length > 0) {
        await laggIEgenkontrollKo({
          typ: 'orsak', rundaId: egenkontrollId, punktId, orsaker: [...visadeOrsaker], foreslaget: [...foreslaget],
          atgard: atgard.trim() === '' ? null : atgard.trim(),
        });
      }
      onSparad(ton, typ);
    } catch (e) {
      setFel(`Kunde inte spara i telefonen. ${e instanceof Error ? e.message : ''}`.trim());
      setSparar(false);
    }
  };

  const valKnapp = (vald: boolean) => ({
    ...KNAPP.sekundar, width: 'auto', flex: '1 1 0', minHeight: TRAFFYTA.min,
    background: vald ? FARG.text : FARG.fyllning, color: vald ? FARG.bg : FARG.text,
  });

  // Skriv på bilden: fotoytan tar hela skärmen i stället för arket (arket ligger annars ovanpå den). Valen ligger kvar i det här arkets minne.
  if (rita) {
    return (
      <FotoNoteringYta
        egenkontrollId={egenkontrollId}
        foton={[{ id: fotoIdRef.current, url }]}
        start={0}
        rubrik={typ ? OBSERVATION_TYP_ETIKETT[typ] : 'Foto'}
        startText={typ ? OBSERVATION_TYP_ETIKETT[typ] : ''}
        noteringar={utkast}
        last={false}
        lagring={lagring}
        klarText="Klar"
        onStang={() => setRita(false)}
        onAndrad={() => {}}
      />
    );
  }

  return (
    <Ark
      rubrik="Foto"
      bred
      onStang={() => { if (!sparar) onStang(); }}
      fot={
        <>
          {!krav.kan && krav.saknas && <div style={{ ...TYP.meta, color: FARG.text2 }} data-testid="fobs-saknas">{krav.saknas}</div>}
          {fel && <div style={{ ...TYP.meta, color: FARG.rod }} role="alert">{fel}</div>}
          <button onClick={spara} disabled={!krav.kan || sparar} style={{ ...KNAPP.primar, ...(!krav.kan || sparar ? INAKTIV : null) }}>
            {sparar ? 'Sparar…' : 'Spara'}
          </button>
        </>
      }
    >
      <style>{CSS}</style>
      <div className="fobs-ram">
        <div className="fobs-bild">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="Fotot du tog" style={{ width: '100%', borderRadius: RADIE.knapp, display: 'block', maxHeight: '60vh', objectFit: 'contain', background: FARG.bg }} />
          <button
            type="button"
            data-testid="fobs-skriv"
            onClick={() => setRita(true)}
            disabled={sparar}
            style={{ ...KNAPP.sekundar, marginTop: AVSTAND.s, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: AVSTAND.s }}
          >
            <Ikon namn="edit" storlek={IKON.text} farg="inherit" />
            {utkastText(utkast.length)}
          </button>
          {fakta.length > 0 && (
            <div data-testid="fobs-fakta" style={{ marginTop: AVSTAND.s, padding: `${AVSTAND.s}px ${AVSTAND.m}px`, background: FARG.upphojt, borderRadius: RADIE.rad }}>
              {fakta.map((r, i) => (
                <div key={i} style={{ ...TYP.meta, color: FARG.text2, display: 'flex', alignItems: 'center', gap: AVSTAND.s, minHeight: AVSTAND.xl }}>
                  <Ikon namn={i === 0 && kontext?.regn ? 'rainy' : 'agriculture'} storlek={IKON.text} farg={FARG.text2} />
                  {r}
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="fobs-val" style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.l }}>
          <div role="group" aria-label="Omdöme" style={{ display: 'flex', gap: AVSTAND.s }}>
            {FOTO_OMDOMEN.map((o) => {
              const vald = ton === o.ton;
              return (
                <button key={o.ton} aria-pressed={vald} onClick={() => setTon(o.ton)} style={valKnapp(vald)}>
                  <span aria-hidden style={{ width: 10, height: 10, borderRadius: '50%', background: o.ton === 'bra' ? FARG.gron : FARG.rod, marginRight: AVSTAND.s, flexShrink: 0 }} />
                  {o.etikett}
                </button>
              );
            })}
          </div>
          <div>
            <div style={{ ...TYP.micro, color: FARG.text2, marginBottom: AVSTAND.s }}>Vad gäller det?</div>
            <div role="group" aria-label="Vad gäller det" style={{ display: 'flex', flexWrap: 'wrap', gap: AVSTAND.s }}>
              {OBSERVATION_TYPER.map((t) => {
                const vald = typ === t;
                return (
                  <button key={t} aria-pressed={vald} onClick={() => setTyp(t)}
                    style={{ ...valKnapp(vald), flex: '0 0 auto', padding: `0 ${AVSTAND.l}px` }}>
                    {OBSERVATION_TYP_ETIKETT[t]}
                  </button>
                );
              })}
            </div>
          </div>
          <input
            value={text}
            onChange={(e) => setText(rensaFotoText(e.target.value))}
            maxLength={FOTO_TEXT_MAX}
            placeholder="En rad om bilden (valfritt)"
            aria-label="En rad om bilden"
            style={{
              ...TYP.text, width: '100%', minHeight: TRAFFYTA.min, boxSizing: 'border-box', padding: `0 ${AVSTAND.m}px`,
              background: FARG.upphojt, color: FARG.text, border: 'none', borderRadius: RADIE.rad, fontFamily: 'inherit',
            }}
          />
          {dalig && (
            <OrsakVal
              valda={visadeOrsaker}
              foreslaget={foreslaget}
              atgard={atgard}
              onValda={(v) => { setOrsakRord(true); setOrsaker(v); }}
              onAtgard={setAtgard}
              last={sparar}
            />
          )}
          <div style={{ ...TYP.meta, color: plats ? FARG.text2 : FARG.orange }}>
            {reserv ? 'Ingen GPS – sparas mitt på trakten' : plats ? 'Platsen är sparad där du står' : 'Hämtar din position …'}
            {dalig && plats && ' · Vädret och vem som körde läggs till av sig själv.'}
          </div>
        </div>
      </div>
    </Ark>
  );
}
