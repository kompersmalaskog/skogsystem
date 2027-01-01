'use client'

// MaskinVy — maskindatorns start- och GPS-delar (steg 4N-3b/c, bara flytt ur components/planering/PlannerKarna.tsx).
// Varje del var grindad av maskinläget i sin egen text (maskinlage, enhetMaskinId, testlageAktivRef, instruktionerAktiv, skotarKorvy …) och körs bara i en maskin:
//  useMaskindatorJa — "Ja" på bekräftelsekortet · useMaskindatorStart — maskindator-starten (position → objekt → körvy) · useMaskindatorAvstamning — löpande avstämning mot riktig fix ·
//  useIngetObjektFraga — "Inget objekt här — Starta jobb?" · useMaskinVader — vädret i hytten · useMaskinGpsLang — GPS saknas länge (Windows-notis).
// Koden är ordagrant den gamla; sidan äger allt tillstånd och skickar in det som props. Varje hook anropas där enheten stod, så hook-ordningen i PlannerPage är oförändrad.
import { useCallback, useEffect } from 'react'
import { hamtaEnGpsFix, senasteGiltigaGpsFix, sattFastGpsPosition } from '../gpsKalla'
import type { GpsFix } from '../gpsKalla'
import { useVaderHytt } from './useVaderHytt'
import { lokaltDatumStockholm } from '../hyttspar'
import { haversineM } from '../karta/hjalpare'
import { tolkaSparadPosition, MASKINPOS_NYCKEL, sparObjektGiltigt, valjPosObjekt, valjTilldelatObjekt, valjFlygPos } from '../maskinPosition'
import { hamtaSenasteSparStart, taForladdadSparStart, forladdaTraktGeo } from '../maskinPositionDb'
import { avgorMaskindatorStart, rollAvMaskintyp, implicitJa } from '../maskindatorStart'
import { markeraStart } from '../maskinstartMatning'
import { stegaAvstamning, NYTT_AVSTAMNINGSMINNE } from '../objektAvstamning'
import { hamtaKandidatSvar, startaKandidatLaddning } from '../objektKandidater'
import { valjObjektForPosition, objektTraffPunkt } from '../objektPlats'
import type { ObjektForVal } from '../objektPlats'
import { hamtaSenasteObjekt, sattSenasteObjekt, rensaSenasteObjekt } from '../senasteObjekt'
import { useGpsEffekt } from './useGpsLive'
import { useGpsSaknasLang } from './useGpsSaknasLang'
import { supabase } from '@/lib/supabase'
import type { GpsLive } from '../gpsLive'

export interface UseMaskindatorJaIn {
  enhetMaskinId: string | null
  maskindatorKort: any
  maskindatorObjektRef: { current: any }
  maskindatorSparar: boolean
  setMaskindatorKort: (...a: any[]) => any
  setMaskindatorSparar: (...a: any[]) => any
  setValtObjekt: (...a: any[]) => any
  testlageAktivRef: { current: boolean }
  visaBesked: (...a: any[]) => any
}
export function useMaskindatorJa({ enhetMaskinId, maskindatorKort, maskindatorObjektRef, maskindatorSparar, setMaskindatorKort, setMaskindatorSparar, setValtObjekt, testlageAktivRef, visaBesked }: UseMaskindatorJaIn) {
  // "Ja" på bekräftelsekortet (eller implicit ja vid >200 m): tilldela maskinen, status pågående,
  // durabel logg-rad (förman-visning i följd-PR), stäng kortet. Körvyn är redan öppen och loggar.
  return useCallback(async () => {
    const kort = maskindatorKort;
    if (!kort || maskindatorSparar || !enhetMaskinId) return;
    setMaskindatorSparar(true);
    const col = kort.roll === 'skordare' ? 'skordare_maskin_id' : 'skotare_maskin_id';
    const nowIso = new Date().toISOString();
    try {
      if (!testlageAktivRef.current) {   // TESTLÄGE: simulera starten, skriv INGET i DB
        const { error } = await supabase.from('objekt')
          .update({ [col]: enhetMaskinId, status: 'pagaende', pagaende_startad_timestamp: nowIso })
          .eq('id', kort.objektId);
        if (error) { visaBesked('Kunde inte starta: ' + error.message); return; }
        // Durabel notis-logg (best-effort — får ALDRIG stoppa starten). Förman-visningen byggs i följd-PR.
        try {
          const tid = new Date().toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });
          await supabase.from('maskin_logg').insert({ maskin_id: enhetMaskinId, datum: lokaltDatumStockholm(Date.now()), atgard: `Började på ${kort.namn} ${tid}` });
        } catch { /* notis-loggen är icke-kritisk */ }
      }
      setValtObjekt((prev: any) => (prev && prev.id === kort.objektId ? { ...prev, [col]: enhetMaskinId, status: 'pagaende', pagaende_startad_timestamp: nowIso } : prev));
      if (!testlageAktivRef.current) sattSenasteObjekt(enhetMaskinId, kort.objektId);   // föraren bekräftade → startobjekt nästa gång
      // håll ref:en i synk så 200 m-kollen inte triggar igen
      const idx = maskindatorObjektRef.current.findIndex((o: any) => o.id === kort.objektId);
      if (idx >= 0) maskindatorObjektRef.current[idx] = { ...maskindatorObjektRef.current[idx], [col]: enhetMaskinId, status: 'pagaende' };
      if (navigator.vibrate) navigator.vibrate([20, 40, 20]);
      setMaskindatorKort(null);
    } finally {
      setMaskindatorSparar(false);
    }
  }, [maskindatorKort, maskindatorSparar, enhetMaskinId]);
}

export interface UseMaskindatorStartIn {
  autoValjGjordRef: { current: any }
  dimMaskiner: any[]
  enhetMaskinId: string | null
  gps: GpsLive
  kandidatStoppRef: { current: any }
  maskindatorFragatRef: { current: any }
  maskindatorKmInneRef: { current: any }
  maskindatorObjektRef: { current: any }
  maskindatorStartGjordRef: { current: any }
  maskinlage: boolean
  oppnaKorvyPa: (...a: any[]) => any
  setMaskindatorGeoKlar: (...a: any[]) => any
  setStartIngenKarta: (...a: any[]) => any
  setStartPosMs: (...a: any[]) => any
  startPosRef: { current: any }
  testlageAktivRef: { current: boolean }
  valtObjekt: any
  visaMaskindatorKort: (...a: any[]) => any
}
export function useMaskindatorStart({ autoValjGjordRef, dimMaskiner, enhetMaskinId, gps, kandidatStoppRef, maskindatorFragatRef, maskindatorKmInneRef, maskindatorObjektRef, maskindatorStartGjordRef, maskinlage, oppnaKorvyPa, setMaskindatorGeoKlar, setStartIngenKarta, setStartPosMs, startPosRef, testlageAktivRef, valtObjekt, visaMaskindatorKort }: UseMaskindatorStartIn) {
  // === Maskindator-start (sektion A) ===
  // Maskinläge (serial-GPS eller admin "öppna som maskin") öppnar rätt objekt utan tryck. Ett skott per app-laddning.
  // STARTPOSITION = maskinens SENAST KÄNDA position — vi väntar INTE på en GPS-fix (en testdator hemma får aldrig en
  // inne i ett objekt; en maskindator som just startat får den först efter en stund). Ordning:
  //   1. färsk riktig fix som redan finns i hubben (bara riktig maskindator)
  //   2. maskinPos i localStorage (bara riktig maskindator)
  //   3. maskinens senaste hyttspår-punkt ur DB (roll + objekt; i testfliken ENDA källan — datorns GPS används aldrig)
  // Hyttspåret bär sitt objekt: sista punkten ligger ofta strax UTANFÖR traktgränsen och objektet kan vara avslutat, så
  // objektet väljs ur spåret, inte med träff-i-polygon. Övriga positioner väljs mot planerade/pågående objekts traktgräns.
  // En riktig fix som kommer efteråt stäms av EN gång mot valet (effekten "löpande position", A4).
  useEffect(() => {
    if (maskindatorStartGjordRef.current) return;
    if (!maskinlage || !enhetMaskinId) return;        // maskinläge: serial-GPS eller admin "öppna som maskin"
    if (valtObjekt) return;                           // ett objekt är redan valt (explicit) → rör inte
    if (dimMaskiner.length === 0) return;             // vänta tills maskinregistret laddats (roll/klarar_typ)
    maskindatorStartGjordRef.current = true;
    autoValjGjordRef.current = true;                  // maskindator-starten äger valet → tysta förar-auto-select
    // INGEN `cancelled`-flagga: ref:en ovan äger "en gång per laddning", och effektens deps (valtObjekt, dimMaskiner …)
    // ändras mitt i arbetet — en cleanup-flagga skulle tyst döda start-flödet utan att något kunde starta om det.
    (async () => {
      const dm = dimMaskiner.find((m) => m.maskin_id === enhetMaskinId);
      const enhetRoll = rollAvMaskintyp(dm?.maskin_typ);
      const klararTyp = dm?.klarar_typ ?? null;
      const arTestflik = testlageAktivRef.current;    // /maskin?som=: datorns GPS och lokala maskinPos används ALDRIG

      // Förarens senast valda objekt (enhetens minne, lib/senasteObjekt) — kontrolleras mot DB: finns det och är det inte
      // avslutat? Avslutat/borttaget → glöms. Läsfel → minnet lämnas orört och starten faller tillbaka på dagens val.
      // Testfliken (en annan maskins identitet) läser aldrig datorns minne. Startas direkt, parallellt med allt annat.
      const senasteP: Promise<any | null> = (async () => {
        if (arTestflik) return null;
        const id = hamtaSenasteObjekt(enhetMaskinId);
        if (!id) return null;
        try {
          const { data, error } = await supabase.from('objekt').select('*').eq('id', id).maybeSingle();
          if (error) return null;
          if (!data || (data as any).status === 'avslutat') { rensaSenasteObjekt({ maskinId: enhetMaskinId, objektId: id }); return null; }
          return data;
        } catch { return null; }
      })();

      // Kandidater (planerad/pågående + traktgräns) för positionsval, tilldelat-fallback och avstämningen. Startas direkt
      // och parallellt med allt annat — när spåret bär objektet ligger de INTE på kritiska vägen.
      // Starten väntar bara på FÖRSTA försöket (lyckat eller inte); laddaren fortsätter därefter tills det lyckas och laddar om var 5:e minut.
      // Ett fel, ett tomt geometri-svar (utgången session → RLS ger tomt UTAN fel) eller ett hängande anrop räknas aldrig som 'laddat'
      // (Oskar, Rottne 2026-10-07: det gjorde att avstämningen utvärderades mot tomma kandidater och aldrig mer).
      if (kandidatStoppRef.current) kandidatStoppRef.current();
      const kandidaterP: Promise<(ObjektForVal & any)[]> = new Promise((klart) => {
        let forsta = true;
        kandidatStoppRef.current = startaKandidatLaddning({
          hamta: () => hamtaKandidatSvar(supabase),
          vid: (r) => {
            if (r.ok) { maskindatorObjektRef.current = r.kandidater; setMaskindatorGeoKlar(true); }
            else console.warn('[maskindator-start] kandidatladdning misslyckades (' + r.orsak + ') — försöker igen');
            if (forsta) { forsta = false; klart(r.ok ? r.kandidater : []); }
          },
        });
      });

      // --- Startposition ---
      let pos: { lat: number; lon: number } | null = null;
      let kalla: 'fix' | 'lokal' | 'hyttspar' | null = null;
      let sparObjektId: string | null = null;
      let sparObjekt: any | null = null;
      let startKurs: number | null = null;      // körriktning ur spårets sista rörelse (kartan ska stå med den uppåt)
      const liveFix = arTestflik ? null : senasteGiltigaGpsFix();
      if (liveFix) { pos = { lat: liveFix.lat as number, lon: liveFix.lng as number }; kalla = 'fix'; }
      if (!pos && !arTestflik) {
        try { const p = tolkaSparadPosition(localStorage.getItem(MASKINPOS_NYCKEL(enhetMaskinId))); if (p) { pos = p; kalla = 'lokal'; } } catch { /* */ }
      }
      if (!pos) {
        try {
          // Förladdad av /maskin-sidan (parallellt med inloggning/maskinregister) om den hann; annars egen hämtning. Båda
          // förladdar spårets trakt-geometri så fort objektet är känt.
          const spar = await (taForladdadSparStart(enhetMaskinId) ?? hamtaSenasteSparStart(supabase, enhetMaskinId, (objektId) => { forladdaTraktGeo(supabase, objektId); }));
          if (spar) { pos = { lat: spar.start.lat, lon: spar.start.lon }; kalla = 'hyttspar'; startKurs = spar.start.kurs; sparObjektId = spar.start.objektId; sparObjekt = spar.objekt; }
        } catch (e) { console.warn('[maskindator-start] hyttspårs-position misslyckades:', e); }
      }
      if (!pos && !arTestflik) {
        // Ingen känd position alls (ny maskindator) → vänta på en riktig fix, 30 s (sektion A4).
        let fix: GpsFix | null = null;
        try { fix = await hamtaEnGpsFix(30000); } catch { fix = null; }
        if (fix && fix.giltig && fix.lat != null && fix.lng != null) { pos = { lat: fix.lat, lon: fix.lng }; kalla = 'fix'; }
      }
      // Testfliken: maskinens position ut i den delade GPS-kedjan (prick, körvy, kamera ser EN källa). Aldrig riktig maskin —
      // där hade en gammal position loggats som nya hyttspår-punkter.
      if (arTestflik && pos && kalla === 'hyttspar') sattFastGpsPosition(pos.lat, pos.lon, startKurs);
      // Riktig maskin: körriktningen ur spåret ger kartan "körriktning upp" redan vid start (ingen live-kurs finns stillastående).
      const kurs0 = startKurs;
      if (!arTestflik && kalla === 'hyttspar' && kurs0 != null) { if (gps.kurs() == null) gps.satt({ kurs: kurs0 }); }

      // --- Objektval (rena delar i lib/maskinPosition, testade mot riktig prod-fixtur) ---
      // Spårets objekt styr när det är giltigt: i testfliken även avslutat (visa vad maskinen senast gjorde), på en riktig
      // maskin aldrig avslutat. Annars träff-i-traktgräns bland planerade/pågående; ingen fråga på en gammal position.
      // Startobjektet: har föraren valt ett objekt (och det finns kvar) startar vi där. Då behövs positionsvalet bara om en
      // RIKTIG fix kan säga emot (maskinen står inne i ett annat objekt) — en gammal position (lokal/hyttspår) kan inte det.
      const senasteRad = await senasteP;
      const behovPosVal = !senasteRad || kalla === 'fix';
      let posObjektId: string | null = null;
      let posTilldelad = false;
      let kandidater: (ObjektForVal & any)[] | null = null;
      if (behovPosVal && sparObjektGiltigt({ kalla, sparObjektId, sparObjekt, arTestflik })) {
        posObjektId = sparObjektId;
        posTilldelad = true;            // spåret loggades av maskinen på objektet → hör hit
      } else if (behovPosVal && pos && kalla) {
        kandidater = await kandidaterP;
        ({ posObjektId, posTilldelad } = valjPosObjekt({ pos, kalla, maskinId: enhetMaskinId, klararTyp, kandidater }));
      }
      let tilldelatObjektId: string | null = null;
      if (!posObjektId && !senasteRad) {
        kandidater = kandidater ?? await kandidaterP;
        tilldelatObjektId = valjTilldelatObjekt(kandidater, enhetMaskinId);   // A4-fallback
      }
      const atgard = avgorMaskindatorStart({
        enhetRoll,
        harFix: pos != null,
        posObjektId,
        posTilldelad,
        tilldelatObjektId,
        redanFragat: posObjektId ? maskindatorFragatRef.current.has(posObjektId) : false,
        senasteObjektId: senasteRad?.id ?? null,
        riktigFix: kalla === 'fix',
      });
      // HELA objekt-raden (valtObjekt förväntas ha alla kolumner — kandidaternas smala select räcker inte).
      let objektRad: any = null;
      if (atgard.typ !== 'lista') {
        objektRad = (atgard.typ === 'senaste' && senasteRad && senasteRad.id === atgard.objektId)
          ? senasteRad
          : (sparObjekt && sparObjekt.id === atgard.objektId)
            ? sparObjekt
            : (await supabase.from('objekt').select('*').eq('id', atgard.objektId).maybeSingle()).data ?? null;
      }
      // Blev beslutet förarlista (eller finns objektet inte) kommer ingen karta → släpp svart direkt och visa listan.
      if (atgard.typ === 'lista' || !objektRad) { setStartIngenKarta(true); return; }

      // Flygmål: maskinens position — utom för tilldelat objekt utan riktig fix, där objektet självt (en riktig fix som
      // kommer under tiden tar över via gps.pos()).
      const flygPos = valjFlygPos({ atgardTyp: atgard.typ, kalla, pos, objekt: objektRad });
      if (flygPos) { startPosRef.current = flygPos; setStartPosMs(Date.now()); markeraStart('positionKand'); }

      // Avstämningen mot positionen sköts LÖPANDE av effekten "löpande position" (lib/objektAvstamning) — på varje fix, oavsett hur starten gick.
      if (atgard.typ === 'korvy') {
        oppnaKorvyPa(objektRad, atgard.roll);
        // Maskinen står (riktig fix) i ett objekt den är tilldelad → det är där föraren arbetar nu: kom ihåg det som startobjekt.
        if (!arTestflik && kalla === 'fix') sattSenasteObjekt(enhetMaskinId, objektRad.id);
      } else if (atgard.typ === 'senaste') {
        oppnaKorvyPa(objektRad, atgard.roll);
      } else if (atgard.typ === 'fraga') {
        oppnaKorvyPa(objektRad, atgard.roll);
        maskindatorKmInneRef.current = { km: 0, last: pos ? { lat: pos.lat, lng: pos.lon } : null };
        visaMaskindatorKort(objektRad, atgard.roll);
      } else if (atgard.typ === 'tilldelat') {
        oppnaKorvyPa(objektRad, atgard.roll);
      }
      markeraStart('objektValt');
    })().catch((e) => {
      // Kastar något mitt i starten ska svart släppas och listan visas — aldrig en sekvens som väntar 30 s på en karta som inte kommer.
      console.warn('[maskindator-start] avbröts:', e);
      setStartIngenKarta(true);
    });
  }, [maskinlage, enhetMaskinId, valtObjekt, dimMaskiner, oppnaKorvyPa, visaMaskindatorKort]);
}

export interface UseMaskindatorAvstamningIn {
  avstamningPagarRef: { current: any }
  avstamningsMinneRef: { current: any }
  enhetMaskinId: string | null
  enhetRollRef: { current: any }
  gps: GpsLive
  maskindatorFragatRef: { current: any }
  maskindatorGeoKlar: boolean
  maskindatorJa: any
  maskindatorKmInneRef: { current: any }
  maskindatorKort: any
  maskindatorObjektRef: { current: any }
  oppnaKorvyPa: (...a: any[]) => any
  setMaskindatorBesked: (...a: any[]) => any
  testlageAktivRef: { current: boolean }
  valtObjekt: any
  visaMaskindatorKort: (...a: any[]) => any
}
export function useMaskindatorAvstamning({ avstamningPagarRef, avstamningsMinneRef, enhetMaskinId, enhetRollRef, gps, maskindatorFragatRef, maskindatorGeoKlar, maskindatorJa, maskindatorKmInneRef, maskindatorKort, maskindatorObjektRef, oppnaKorvyPa, setMaskindatorBesked, testlageAktivRef, valtObjekt, visaMaskindatorKort }: UseMaskindatorAvstamningIn) {
  // Maskindator-start, löpande position: (a) >200 m körda INNE i kort-objektet = implicit ja;
  // (b) LÖPANDE avstämning mot RIKTIG fix, på varje fix (lib/objektAvstamning): står maskinen i ett annat objekts traktgräns än det öppna ska det
  // leda till byte (tilldelat) eller bekräftelsekortet (ej tilldelat) inom ~10 s — oavsett vad enheten minns och hur starten gick.
  useGpsEffekt(gps, () => {
    const pos = gps.pos();
    if (!pos || !enhetMaskinId) return;
    // (a) 200 m-regeln (bara medan kortet visas)
    const kort = maskindatorKort;
    if (kort) {
      const o = maskindatorObjektRef.current.find((x: any) => x.id === kort.objektId);
      if (o && objektTraffPunkt(o, pos.lat, pos.lon)) {
        const acc = maskindatorKmInneRef.current;
        if (acc.last) acc.km += haversineM(acc.last.lat, acc.last.lng, pos.lat, pos.lon);
        acc.last = { lat: pos.lat, lng: pos.lon };
        if (implicitJa(acc.km)) { maskindatorJa(); }
      }
      return;   // medan kortet visas gör vi inte A4-bytet
    }
    // (b) LÖPANDE avstämning. Förut EN utvärdering mot första fixen (A4), sedan avstängd: en tom/felande kandidatladdning eller en olycklig första
    // utvärdering låste maskinen på fel objekt resten av dagen (Oskar, Rottne 2026-10-07: 377 punkter på Älmehult medan maskinen stod i Trestensdal).
    // Testfliken har aldrig en riktig fix. Kandidaterna måste ha laddats OK (maskindatorGeoKlar) — annars väntar vi, laddaren försöker igen.
    if (testlageAktivRef.current || !valtObjekt?.id || !maskindatorGeoKlar || avstamningPagarRef.current) return;
    // Rollen ur MASKINREGISTRET — aldrig ur vilket tilldelningsfält maskinen råkar stå i på objektet (en skotare som felaktigt
    // ligger i skördarplatsen skulle annars få skördarens körvy och hyttspår), och aldrig en tyst reserv ("skotare").
    const roll = enhetRollRef.current;
    if (!roll) return;
    const r = stegaAvstamning({
      minne: avstamningsMinneRef.current, nu: Date.now(), pos: { lat: pos.lat, lng: pos.lon },
      oppetObjektId: valtObjekt.id, maskinId: enhetMaskinId, kandidater: maskindatorObjektRef.current,
      redanFragat: (id) => maskindatorFragatRef.current.has(id),
    });
    avstamningsMinneRef.current = r.minne;
    if (r.atgard === 'inget' || !r.traff) return;
    avstamningsMinneRef.current = NYTT_AVSTAMNINGSMINNE;
    avstamningPagarRef.current = true;
    const traff = r.traff as any;
    const atg = r.atgard;
    void (async () => {
      try {
        // Kandidaternas rad har smala kolumner — valtObjekt ska ha HELA raden.
        const { data: full } = await supabase.from('objekt').select('*').eq('id', traff.id).maybeSingle();
        const rad = full ?? traff;
        if (atg === 'fraga') {
          // Ej tilldelat: bekräftelsekortet (systemet föreslår, föraren godkänner). Körvyn öppnas på objektet maskinen står i.
          maskindatorKmInneRef.current = { km: 0, last: { lat: pos.lat, lng: pos.lon } };
          oppnaKorvyPa(rad, roll);
          visaMaskindatorKort(rad, roll);
        } else {
          // Tilldelat maskinen (planerarens instruktion): byt, med notis.
          oppnaKorvyPa(rad, roll);
          setMaskindatorBesked(`Bytte till ${traff.namn ?? 'objektet'}`);
          if (!testlageAktivRef.current) sattSenasteObjekt(enhetMaskinId, traff.id);   // avstämningen sker bara mot en RIKTIG fix
        }
      } finally { avstamningPagarRef.current = false; }
    })();
  }, [maskindatorKort, enhetMaskinId, valtObjekt, maskindatorJa, oppnaKorvyPa, visaMaskindatorKort, maskindatorGeoKlar]);
}

export interface UseIngetObjektFragaIn {
  enhetMaskinId: string | null
  enhetRollRef: { current: any }
  gps: GpsLive
  gpsFixFarsk: boolean
  ingetObjektFragatRef: { current: any }
  ingetObjektKort: any
  maskindatorGeoKlar: boolean
  maskindatorObjektRef: { current: any }
  maskinlage: boolean
  setIngetObjektKort: (...a: any[]) => any
  setUtanObjektLogg: (...a: any[]) => any
  startIngenKarta: boolean
  testlageAktivRef: { current: boolean }
  valtObjekt: any
}
export function useIngetObjektFraga({ enhetMaskinId, enhetRollRef, gps, gpsFixFarsk, ingetObjektFragatRef, ingetObjektKort, maskindatorGeoKlar, maskindatorObjektRef, maskinlage, setIngetObjektKort, setUtanObjektLogg, startIngenKarta, testlageAktivRef, valtObjekt }: UseIngetObjektFragaIn) {
  // "Inget objekt här — Starta jobb?" (se state ovan). Förarlistan visas (startens beslut blev lista), en RIKTIG färsk fix finns och inget kandidatobjekt
  // träffar den (valjObjektForPosition: traktgräns, eller punkt inom 300 m). Kandidaterna ska ha laddats OK (maskindatorGeoKlar) — ett tomt/felande
  // svar är inte "inget objekt här". Testfliken (aldrig en riktig fix) och en maskin utan roll i registret frågas aldrig.
  useGpsEffekt(gps, () => {
    if (ingetObjektFragatRef.current || ingetObjektKort || valtObjekt || !startIngenKarta) return;
    if (testlageAktivRef.current || !maskinlage || !enhetMaskinId || !maskindatorGeoKlar || !gpsFixFarsk) return;
    const pos = gps.pos();
    const roll = enhetRollRef.current;
    if (!pos || !roll) return;
    const traff = valjObjektForPosition({ lat: pos.lat, lng: pos.lon, maskinId: enhetMaskinId, objekt: maskindatorObjektRef.current }).traff;
    if (traff) return;   // något ligger här → listan visar det som HÄR; ingen fråga
    ingetObjektFragatRef.current = true;
    setIngetObjektKort({ lat: pos.lat, lng: pos.lon, roll });
    setUtanObjektLogg({ roll });   // skyddsnätet: spåret loggas redan nu, med objekt_id NULL, tills någon svarar
  }, [ingetObjektKort, valtObjekt, startIngenKarta, maskinlage, enhetMaskinId, maskindatorGeoKlar, gpsFixFarsk]);
}


export interface MaskinVaderIn { instruktionerAktiv: boolean; skotarKorvy: boolean; besokMaskinId: any; testlage: any }
export function useMaskinVader({ instruktionerAktiv, skotarKorvy, besokMaskinId, testlage }: MaskinVaderIn) {
  // VÄDRET I HYTTEN (Martin 2026-11-19): skördaren, på morgonen, när vädret slagit om sedan maskinen slutade förra arbetsdagen — tills "Sett" eller en kontroll (lib/kalibrering/vaderHytt).
  return useVaderHytt({ aktiv: instruktionerAktiv && !skotarKorvy, maskinId: besokMaskinId, torr: !!testlage });
}


export interface MaskinGpsLangIn { instruktionerAktiv: boolean; hyttNotiserPa: boolean; testlage: any }
export function useMaskinGpsLang({ instruktionerAktiv, hyttNotiserPa, testlage }: MaskinGpsLangIn) {
  // NOTISER I HYTTEN: fara, besök och område som Windows-notis när fönstret inte är framme (synligt OCH valt). Ett tillägg — korten i appen fungerar som förut. Passiv när brytaren är av.
  return useGpsSaknasLang(instruktionerAktiv && hyttNotiserPa && !testlage);
}
