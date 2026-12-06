'use client';

// Kommentarerna på kartan för ett objekt (tabellen kartkommentar): serverns rader med den lokala kön (lib/kartkommentarKo) lagd OVANPÅ, så en kommentar syns
// direkt och märks "väntar" tills den nått servern. En hook så att sidan och testerna kör exakt samma kod.

import { kompletteraNamn } from '@/lib/medarbetarNamn';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import {
  arViktigtKolumnSaknas, harInnehall, kanRaderaKommentar, laggKoOvanpa, rensaViktigt, larmKommentarLista, senasteLarmKommentarer, sorteraKommentarer,
  type KommentarRad, type KommentarVy,
} from '@/lib/kartkommentar';
import { LIVE_RESERV_MASKIN_MIN } from '@/lib/markeringLive';
import { laggIKo, prenumereraKartkommentarKo, vantandePosterFor, type KoDb } from '@/lib/kartkommentarKo';

/** Standardväntan mellan försök när markeringen ännu finns kvar på servern. */
export const FLYTTA_VANTA_MS: readonly number[] = [1500, 4000, 10000];

export interface KartkommentarerIn {
  /** Objektet som skrivs till (kommentarer läggs alltid här). */
  objektId: string | undefined;
  /** Objekt vars kommentarer visas (ett GROT-jobb visar även virkesobjektets). Default [objektId]. */
  lasObjektIds?: readonly string[];
  /** Inloggad medarbetares id och namn (författaren). Null = ingen kan skriva. */
  minId: string | null;
  minNamn: string | null;
  /** Väntetider (ms) mellan nya försök när databasen säger att markeringen ännu finns kvar (raderingen ligger kvar i den lokala kön). Default 1,5 s / 4 s / 10 s. */
  flyttaVantaMs?: readonly number[];
  /** Admin får radera andras kommentarer (aldrig ändra deras text). */
  arAdmin?: boolean;
  db?: KoDb;
  /** Körvyn/maskinen (Martin 2026-11-24): nya och ändrade kommentarer från andra kommer fram på sekunder — realtime på objektets rader, och en omläsning var `reservMs` som reserv när realtime tappar anslutningen. Av = som förut. */
  live?: boolean;
  /** Reserven (ms). Default LIVE_RESERV_MASKIN_MIN minuter. */
  reservMs?: number;
}

/** Så länge samlas en skur av händelser till EN omläsning. */
export const KOMMENTAR_LIVE_SAMLA_MS = 400;

export interface KartkommentarerUt {
  /** Alla kommentarer för objektet (server + väntande), äldst först. */
  rader: KommentarVy[];
  /** false tills första läsningen är klar; `lasFel` = läsningen gick inte att göra (då visas bara det som väntar). */
  laddad: boolean;
  lasFel: boolean;
  /** Kolumnen `viktigt` finns och gick att läsa: först då visas Viktigt-fältet (före migrationen går en Viktigt-rad inte att spara). */
  viktigtStod: boolean;
  /** `text` = Övrigt, `viktigt` = Viktigt-raden. Minst ett av dem krävs. */
  lagg: (nyckel: string, text: string, viktigt?: string | null) => void;
  andra: (id: string, text: string, viktigt?: string | null) => void;
  radera: (id: string) => void;
  /** Flyttar ALLA kommentarer på `fran` till `till` (en raderad markerings kommentarer till en ny) via databasfunktionen kartkommentar_flytta, och läser om. Resolvar antalet flyttade, eller null om det inte gick. */
  flytta: (fran: string, till: string) => Promise<number | null>;
  /** Larmkortets rad per nyckel: den senaste kommentaren med namn ("Daniel: Stolpe lutar"). */
  larmKommentarer: Record<string, string>;
  /** Alla kommentarer per nyckel, den senaste först (larmkortets "fler kommentarer"). */
  larmKommentarListor: Record<string, string[]>;
}

export function useKartkommentarer(i: KartkommentarerIn): KartkommentarerUt {
  const db = (i.db ?? (supabase as unknown as KoDb));
  const dbRef = useRef(db); dbRef.current = db;
  const [server, setServer] = useState<KommentarRad[]>([]);
  const [laddad, setLaddad] = useState(false);
  const [lasFel, setLasFel] = useState(false);
  const [viktigtStod, setViktigtStod] = useState(false);
  const [koVersion, setKoVersion] = useState(0);
  const idn = (i.lasObjektIds && i.lasObjektIds.length ? [...i.lasObjektIds] : i.objektId ? [i.objektId] : []);
  const idNyckel = idn.join(',');

  const las = useCallback(async () => {
    if (!idNyckel) { setServer([]); setLaddad(true); setLasFel(false); return; }
    try {
      const fraga = (kolumner: string) => dbRef.current.from('kartkommentar')
        .select(kolumner)
        .in('objekt_id', idNyckel.split(','))
        .order('skapad_at', { ascending: true });
      let { data, error } = await fraga('id, objekt_id, yta_nyckel, text, viktigt, skapad_av, skapad_at, andrad_at, medarbetare:skapad_av(namn)');
      let stod = !error;
      // Migrationen (kolumnen viktigt) ej körd: läs som förut och dölj Viktigt-fältet — kommentarerna får aldrig försvinna för att en kolumn saknas.
      if (error && arViktigtKolumnSaknas(error)) { ({ data, error } = await fraga('id, objekt_id, yta_nyckel, text, skapad_av, skapad_at, andrad_at, medarbetare:skapad_av(namn)')); stod = false; }
      if (error || !Array.isArray(data)) { setLasFel(true); setLaddad(true); return; }
      setViktigtStod(stod);
      const rader = data.map((r: any) => ({
        id: r.id, objekt_id: r.objekt_id, yta_nyckel: r.yta_nyckel, text: r.text, viktigt: rensaViktigt(r.viktigt), skapad_av: r.skapad_av ?? null,
        namn: r.medarbetare?.namn ?? null, skapad_at: r.skapad_at, andrad_at: r.andrad_at,
      }));
      // En förare och maskinen ser bara sin egen medarbetarrad: namnet på andras kommentarer hämtas som namn och inget mer (medarbetare_visning).
      setServer(await kompletteraNamn(rader, (r) => r.skapad_av, (r) => r.namn, (r, n) => ({ ...r, namn: n }), dbRef.current as any));
      setLasFel(false); setLaddad(true);
    } catch { setLasFel(true); setLaddad(true); }
  }, [idNyckel]);

  // Läs när objektet byts, och igen när kön skickat något (då finns raden på servern med serverns tid) och när appen blir synlig.
  useEffect(() => {
    setLaddad(false); setServer([]);
    void las();
    const av = prenumereraKartkommentarKo(() => { setKoVersion((v) => v + 1); void las(); });
    const synlig = () => { if (document.visibilityState === 'visible') void las(); };
    document.addEventListener('visibilitychange', synlig);
    return () => { av(); document.removeEventListener('visibilitychange', synlig); };
  }, [las]);

  // Realtime: INSERT/UPDATE på objektets kommentarer (filtrerat på objekt_id hos servern, som markeringarna) → en samlad omläsning. Reserv: omläsning var minut medan sidan syns.
  const live = !!i.live;
  const reservMs = i.reservMs ?? LIVE_RESERV_MASKIN_MIN * 60_000;
  useEffect(() => {
    if (!live || !idNyckel) return;
    let samla: ReturnType<typeof setTimeout> | null = null;
    const snart = () => { if (samla) clearTimeout(samla); samla = setTimeout(() => { samla = null; void las(); }, KOMMENTAR_LIVE_SAMLA_MS); };
    const klient = dbRef.current as any;
    let kanal: any = null;
    try {
      if (typeof klient?.channel === 'function') {
        kanal = klient.channel('kartkommentar-' + idNyckel);
        for (const id of idNyckel.split(',')) {
          for (const event of ['INSERT', 'UPDATE'] as const) kanal = kanal.on('postgres_changes', { event, schema: 'public', table: 'kartkommentar', filter: 'objekt_id=eq.' + id }, snart);
        }
        kanal = kanal.subscribe();
      }
    } catch { kanal = null; }
    const iv = reservMs > 0 ? setInterval(() => { if (typeof document === 'undefined' || document.visibilityState === 'visible') void las(); }, reservMs) : null;
    return () => {
      if (samla) clearTimeout(samla);
      if (iv) clearInterval(iv);
      try { if (kanal) klient.removeChannel(kanal); } catch { /* */ }
    };
  }, [live, idNyckel, las, reservMs]);

  const rader = useMemo(() => {
    void koVersion;
    const ko = idn.flatMap((id) => vantandePosterFor(id));
    const vy = idn.flatMap((id) => laggKoOvanpa(server.filter((r) => r.objekt_id === id), ko, id));
    return sorteraKommentarer(vy);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server, koVersion, idNyckel]);

  const larmKommentarer = useMemo(() => senasteLarmKommentarer(rader), [rader]);
  const larmKommentarListor = useMemo(() => larmKommentarLista(rader), [rader]);

  const lagg = useCallback((nyckel: string, text: string, viktigt?: string | null) => {
    const t = text.trim();
    const v = rensaViktigt(viktigt);
    if (!i.objektId || !i.minId || !harInnehall(t, v)) return;
    const id = (typeof crypto !== 'undefined' && 'randomUUID' in crypto) ? crypto.randomUUID() : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
    laggIKo({ id, objekt_id: i.objektId, yta_nyckel: nyckel, op: 'ny', text: t, ...(v ? { viktigt: v } : {}), skapad_av: i.minId, namn: i.minNamn, skapad_lokalt: new Date().toISOString() });
    setKoVersion((v) => v + 1);
  }, [i.objektId, i.minId, i.minNamn]);

  const andra = useCallback((id: string, text: string, viktigt?: string | null) => {
    const rad = rader.find((r) => r.id === id);
    const t = text.trim();
    const v = rensaViktigt(viktigt);
    if (!rad || !i.minId || rad.skapad_av !== i.minId || !harInnehall(t, v)) return;
    // `viktigt` skickas bara när kolumnen finns (viktigtStod) eller när det faktiskt ändras: en vanlig ändring av Övrigt rör aldrig kolumnen.
    const ändrasViktigt = viktigt !== undefined && (v ?? null) !== (rad.viktigt ?? null);
    laggIKo({ id, objekt_id: rad.objekt_id, yta_nyckel: rad.yta_nyckel, op: 'andra', text: t, ...(ändrasViktigt ? { viktigt: v } : {}), skapad_av: rad.skapad_av, namn: rad.namn, skapad_lokalt: rad.skapad_at || new Date().toISOString() });
    setKoVersion((v) => v + 1);
  }, [rader, i.minId]);

  const radera = useCallback((id: string) => {
    const rad = rader.find((r) => r.id === id);
    if (!rad || !kanRaderaKommentar(rad, i.minId, !!i.arAdmin)) return;
    laggIKo({ id, objekt_id: rad.objekt_id, yta_nyckel: rad.yta_nyckel, op: 'radera', text: rad.text, skapad_av: rad.skapad_av, namn: rad.namn, skapad_lokalt: rad.skapad_at || new Date().toISOString() });
    setKoVersion((v) => v + 1);
  }, [rader, i.minId, i.arAdmin]);

  // Databasen flyttar bara från en markering som INTE finns kvar (SQLSTATE 55000). Raderingen kan ligga i den lokala kön en stund: försök igen några gånger.
  const flyttaVanta = i.flyttaVantaMs ?? FLYTTA_VANTA_MS;
  const flytta = useCallback(async (fran: string, till: string): Promise<number | null> => {
    if (!i.objektId) return null;
    for (let forsok = 0; ; forsok++) {
      try {
        const { data, error } = await (dbRef.current as any).rpc('kartkommentar_flytta', { p_objekt: i.objektId, p_fran: fran, p_till: till });
        if (error) {
          if (error.code === '55000') {
            if (forsok < flyttaVanta.length) { await new Promise((r) => setTimeout(r, flyttaVanta[forsok])); continue; }
          }
          try { console.error('[Kommentarer] flytt fel:', error); } catch { /* */ }
          return null;
        }
        void las();
        return typeof data === 'number' ? data : 0;
      } catch { return null; }
    }
  }, [i.objektId, las, flyttaVanta]);

  return { rader, laddad, lasFel, viktigtStod, lagg, andra, radera, flytta, larmKommentarer, larmKommentarListor };
}
