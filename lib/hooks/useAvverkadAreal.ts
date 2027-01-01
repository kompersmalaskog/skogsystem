// AVVERKAD AREAL (steg 3E-4, ur components/planering/PlannerKarna.tsx — bara flytt, ingen beteendeändring).
// Räknas inkrementellt (lib/avverkadYta) ur skördarens spår: databasens alla dagar + de egna live-punkterna när den här maskinen ÄR skördaren.
// Hooken anropas där blocket stod i sidan; sidan äger hyttspårs-refarna och traktRingar och skickar in dem.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { MutableRefObject } from 'react'
import { supabase } from '@/lib/supabase'
import { lokaltDatumStockholm } from '@/lib/hyttspar'
import { serverNu } from '@/lib/serverKlocka'
import { avverkadAndel, avverkatHa } from '@/lib/avverkadAreal'
import { tolkaAreal } from '@/lib/miljokrav'
import { AvverkadYta, AVVERKAT_SKIVA_MS, dagNummer, datumFranDag, type YtaKalla, type SparPunkt } from '@/lib/avverkadYta'
import { SkivKorare } from '@/lib/avverkadSchema'
import { beraknaFramsteg, giltigaOmraden, type Framsteg, type Omrade, type MiljoMarkering, type YtaResultat } from '@/lib/omradeFramsteg'
import { rakna, tid } from '@/lib/fart/matt'

export interface UseAvverkadArealIn {
  korvyActive: boolean
  valtObjekt: any
  infoAreal: any
  traktRingar: [number, number][][]
  hyttRoll: 'skordare' | 'skotare' | null | undefined
  traktOversiktOpen: boolean
  hyttsparPointsRef: MutableRefObject<{ lat: number; lng: number; tid: string }[]>
}

export function useAvverkadAreal(inp: UseAvverkadArealIn) {
  const { korvyActive, valtObjekt, infoAreal, traktRingar, hyttRoll, traktOversiktOpen, hyttsparPointsRef } = inp
  // Avverkat (skördarens hyttspår, 10 m buffert, klippt mot traktgränsen) — pillens "efter" och objektinfons "Avverkat X av Y ha"
  const [avverkat, setAvverkat] = useState<{ m2: number; ha: number; andel: number | null; harSpar: boolean } | null>(null);
  // Skördarens spår per dag ur databasen (RÅDATA, ingen utjämning) — lib/avverkadYta lägger bara till det som är nytt (H8-mätningen 2026-12-03).
  const skordarSparDagRef = useRef<{ id: string; datum: string; punkter: SparPunkt[] }[]>([]);
  const avverkatMotorRef = useRef<AvverkadYta | null>(null);
  const avverkatKorRef = useRef<SkivKorare | null>(null);
  const avverkatPubRef = useRef<{ a: string; f: string }>({ a: '', f: '' });
  const [framsteg, setFramsteg] = useState<Framsteg | null>(null);
  const framstegIndataRef = useRef<{ omraden: Omrade[]; markeringar: MiljoMarkering[]; certifierat: boolean }>({ omraden: [], markeringar: [], certifierat: false });
  const [skordarSparVersion, setSkordarSparVersion] = useState(0);
  const avverkatIndataRef = useRef<{ areal: number | null; ringar: [number, number][][]; roll: string | null }>({ areal: null, ringar: [], roll: null });
  avverkatIndataRef.current = { areal: tolkaAreal(infoAreal) ?? tolkaAreal(valtObjekt?.areal), ringar: traktRingar, roll: hyttRoll ?? null };

  // Avverkat: räknas INKREMENTELLT (lib/avverkadYta) från skördarens spår (DB för alla dagar + egna live-punkter när den här maskinen ÄR skördaren).
  // Förut rastrerades ALLA dagars spår om 1 + (områden) + (dagar) gånger vid varje anrop: 7,6 s per anrop på H8 (fart_logg 2026-12-03, ~9 000 punkter, 11 områden,
  // 20 dagar). Nu läggs bara nya punkter till i ett fast rutnät, i skivor på några ms; resultatet publiceras när allt är målat och bara när något ändrats.
  const publiceraAvverkat = useCallback(() => {
    const motor = avverkatMotorRef.current;
    if (!motor || !motor.klar()) return;
    const { areal, roll } = avverkatIndataRef.current;
    const pub = avverkatPubRef.current;
    const harSpar = motor.harSpar();
    const m2 = motor.totalM2();
    const nyttAvverkat = { m2, ha: avverkatHa(m2, areal), andel: harSpar ? avverkadAndel(m2, areal) : null, harSpar };
    const aKey = `${Math.round(m2)}|${nyttAvverkat.ha}|${nyttAvverkat.andel}|${harSpar}`;
    if (aKey !== pub.a) { pub.a = aKey; setAvverkat(nyttAvverkat); }
    // Per område (bara skördaren; samma rådata). Inga områden = ingen grupp i kortet.
    const fi = framstegIndataRef.current;
    let fKey = 'null', nyttFramsteg: Framsteg | null = null;
    if (roll === 'skordare' && fi.omraden.length > 0) {
      try {
        const yta: YtaResultat = { harSpar, omradeM2: (id) => motor.omradeM2(id), perDag: motor.perDagHa().map((d) => ({ datum: datumFranDag(d.dag), m3: d.ha })) };
        const f = beraknaFramsteg({ omraden: fi.omraden, spar: [], idag: lokaltDatumStockholm(serverNu()), markeringar: fi.markeringar, certifierat: fi.certifierat, yta });
        nyttFramsteg = f;
        fKey = JSON.stringify([f.arealHa, f.gallratHa, f.tempoHaPerDag, f.klarDatum, f.harSpar, f.omraden.map((o) => [o.id, o.namn, o.arealHa, o.gallratHa, o.klart, o.ring.length, o.ring.reduce((t, q) => t + q[0] + q[1], 0).toFixed(7), o.hogstubbar, o.evighetstrad])]);
      } catch (e) { console.error('[Framsteg] räknefel:', e); }
    }
    if (fKey !== pub.f) { pub.f = fKey; setFramsteg(nyttFramsteg); }
  }, []);
  // `orsak` säger VARFÖR räkningen begärdes — räknas i minutraden (avverkatFran_<orsak>) så att det syns vad som startar den (H8: tre anrop per minut, två borde det vara).
  const raknaAvverkat = useCallback((orsak: string = 'okand') => tid('avverkat', () => {
    rakna(`avverkatFran_${orsak}`);
    const { ringar, roll } = avverkatIndataRef.current;
    const fi = framstegIndataRef.current;
    const idag = lokaltDatumStockholm(serverNu());
    if (!avverkatMotorRef.current) avverkatMotorRef.current = new AvverkadYta({ ringar: [], omraden: [] });
    if (!avverkatKorRef.current) avverkatKorRef.current = new SkivKorare(() => tid('avverkat', () => avverkatMotorRef.current ? avverkatMotorRef.current.arbeta(AVVERKAT_SKIVA_MS) : true), publiceraAvverkat);
    const motor = avverkatMotorRef.current;
    const omraden = roll === 'skordare' ? giltigaOmraden(fi.omraden) : [];
    const kallor: YtaKalla[] = skordarSparDagRef.current.map((d) => ({ id: d.id, dag: dagNummer(d.datum), framsteg: d.datum <= idag, punkter: d.punkter }));
    if (roll === 'skordare') kallor.push({ id: 'live', dag: dagNummer(idag), framsteg: true, punkter: hyttsparPointsRef.current as SparPunkt[] });
    motor.mata(kallor, { ringar, omraden: omraden.map((o) => ({ id: o.id, ring: o.ring })) });
    if (motor.klar() && !avverkatKorRef.current.kaor) publiceraAvverkat();   // inget nytt att måla: bara publicera (billigt, och bara om något ändrats)
    else avverkatKorRef.current.starta();
  }), [publiceraAvverkat]);
  useEffect(() => {
    skordarSparDagRef.current = [];
    avverkatKorRef.current?.stoppa(); avverkatKorRef.current = null; avverkatMotorRef.current = null;
    avverkatPubRef.current = { a: '', f: '' };
    setAvverkat(null);
    setFramsteg(null);
  }, [korvyActive, valtObjekt?.id]);
  useEffect(() => {
    if (!(korvyActive && valtObjekt?.id)) return;
    let avbruten = false;
    const objektId = valtObjekt.id;
    const hamta = async () => {
      try {
        const { data, error } = await supabase.from('hyttspar').select('points, datum, maskin_id').eq('objekt_id', objektId).eq('roll', 'skordare');
        if (avbruten) return;
        if (error) { console.error('[Avverkat] spår-hämtning:', error.message); return; }
        tid('avverkatParse', () => {   // H8-mätningen: spåren sparas som de är (rådata); lib/avverkadYta lägger bara till det som är nytt
          const sett = new Map<string, number>();
          skordarSparDagRef.current = (data || []).map((r: any) => {
            const datum = String(r.datum ?? '');
            const bas = `db:${datum}:${r.maskin_id ?? ''}`;
            const n = sett.get(bas) ?? 0; sett.set(bas, n + 1);   // två rader samma dag och maskin (borde inte finnas) får var sitt id
            return { id: n === 0 ? bas : `${bas}#${n}`, datum, punkter: (Array.isArray(r.points) ? r.points : []) as SparPunkt[] };
          }).filter((d) => d.datum);
        });
        raknaAvverkat('hamtad');
      } catch (e) { console.error('[Avverkat] undantag:', e); }
    };
    hamta();
    const hamtaIv = setInterval(hamta, 3 * 60 * 1000);
    const raknaIv = setInterval(() => raknaAvverkat('intervall'), 30 * 1000);
    return () => { avbruten = true; clearInterval(hamtaIv); clearInterval(raknaIv); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [korvyActive, valtObjekt?.id, skordarSparVersion]);
  useEffect(() => { if (korvyActive) raknaAvverkat('indata'); }, [korvyActive, infoAreal, traktRingar, valtObjekt?.id, raknaAvverkat]);
  useEffect(() => { if (traktOversiktOpen && korvyActive) setSkordarSparVersion((v) => v + 1); }, [traktOversiktOpen, korvyActive]);   // färska siffror när objektinfon öppnas
  return { avverkat, framsteg, framstegIndataRef, raknaAvverkat }
}
