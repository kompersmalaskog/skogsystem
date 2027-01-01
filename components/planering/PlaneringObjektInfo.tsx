// Steg 4M: ⓘ-kortets indata (props-väggen till ObjektInfo) ur components/planering/PlannerKarna.tsx. Bara flytt: funktionen är den gamla IIFE:n ordagrant, sidan äger allt
// tillstånd och skickar in det i `p` (samma namn som i sidan). Inga hooks här — funktionen anropas i JSX där IIFE:n stod.
import { ARK_HOJD_ANDEL } from '@/lib/objektKarta'
import { AVSTAND, FARG } from '@/lib/design/tokens'
import type { BesokPlanerareProps } from '@/components/besok/BesokPlanerare'
import DokumentChips, { harDokument } from '@/components/DokumentChips'
import { STATUS_PLANERAD, berakna, forarSammanfattning, harDuVarningar, prognosUnderlag, sattHarDu, utforareLage, vedSammanfattning } from '@/lib/klarTrakt'
import type { HarDuId, HarDuSvarVarde, VedDetaljer } from '@/lib/klarTrakt'
import { fårStartaKorvy } from '@/lib/korvyStart'
import { INFO_PANEL_MASKIN_BREDD_PX, PANEL_BREDD_PX, oversiktPanelBredd } from '@/lib/plusArk'
import type { PlusLage } from '@/lib/plusArk'
import { arBasvag as arBasvagMark, byggMerGrupper, extraBrickor, faktaBrickor, framstegRad, gpsNu, grotRad, kortKnappar, markeringsRad, objektRad, svTal, tillForaren } from '@/lib/objektKort'
import type { KartMarkering, KortRoll, MarkeringsSlag, OmKommentar } from '@/lib/objektKort'
import type { KlarPatch, KlarVy, MaskinPrognos } from '@/components/planering/KlarMedTrakten'
import { LISTA_ZOOM, friYtaPadding, listaPunkt } from '@/lib/kortFriYta'
import { POS_FARSK_MS, larmVisning, valjLarmpunkt } from '@/lib/larmpunkter'
import type { Larmpunkt } from '@/lib/larmpunkter'
import ObjektInfo from '@/components/planering/ObjektInfo'
import { SymbolIkon } from '@/components/SymbolIkon'
import { VaderLista } from '@/components/planering/skotar/VaderMorgon'
import { YTA_MAX_ZOOM, YTA_PULS_MS, ytaGeo, ytaKameraPadding } from '@/lib/ytaFlyg'
import { arBasvagFarg, basvagFargHex, basvagLangdM, basvagSammanfattning, basvagText, lasSenasteBasvagFarg, valTillFarg } from '@/lib/basvag'
import { arHansynsyta } from '@/lib/vidaYtaTyp'
import { arInstruktionsText } from '@/lib/instruktioner/instruktioner'
import { aterstallForslag, borttagnaForslag, godkann as godkannRisker, laggTillEgen, riskUnderlag, sattAllvarlig, taBortEgen, taBortForslag } from '@/lib/riskbedomning'
import { brickaFarg, rensaVidaNamn } from '@/lib/ytaNamn'
import { byggTraktKort, klassaTraktFeature, ytaNyckel } from '@/lib/traktGeometri'
import { certLage, certRad, inforJobbet, nyaKommentarer, nyaMarkeringar, oversiktUnder, skyddadeOmraden, textNy } from '@/lib/traktOversikt'
import { certTyper } from '@/lib/certKrav'
import { dagManad } from '@/lib/klarFormat'
import { faroPunkter } from '@/lib/faroNummer'
import { forslagKalla, prestation, prestationVarning, snittTypOrd } from '@/lib/g15Forslag'
import { framhavBounds, framhavdFran } from '@/lib/omTraktenFramhav'
import { harKoordinat } from '@/lib/navigera'
import { kommentarSigText, kortKommentarer, markerNyckel } from '@/lib/kartkommentar'
import { lokaltDatumStockholm } from '@/lib/hyttspar'
import { maskinAktiv, maskinKlararTyp, maskinModell } from '@/lib/karta/maskinHjalp'
import { mittAvPunkter, omSammanfattning, punkterUrGeometri } from '@/lib/omTrakten'
import { objektHuvudtyp } from '@/lib/objektPlats'
import { planerarRiskRad } from '@/components/planering/Risker'
import { serverNu } from '@/lib/serverKlocka'
import { supabase } from '@/lib/supabase'
import { tolkaAreal } from '@/lib/miljokrav'
import { traktGrans } from '@/lib/objektFlyg'
import { typLabel } from '@/lib/objekt/typ'
import { uppdateraVerifierat } from '@/lib/supabase-save'
import { vidaSlagIFeatures } from '@/lib/teckenforklaring'
import { ytaRader } from '@/lib/ytaRader'

export function renderPlaneringObjektInfo(p: any) {
  const {
    acquireGpsWithFallback,
    andrasRoll,
    anteckningar,
    avverkat,
    besokFokus,
    currentMedarbetare,
    deleteMarkerFromDb,
    dimMaskiner,
    egenkontrollInfo,
    enhetMaskinId,
    enhetRoll,
    evighetstradVy,
    faroPunkterRef,
    foraldralosa,
    forarRiskNu,
    fortsattFel,
    fortsattSparar,
    framhavdLageRef,
    framhavdMarkering,
    g15Forslag,
    g15Tim,
    gps,
    hamtaAndrasSpar,
    hogarFeaturesRef,
    hogstubbarVy,
    infoAnteckningar,
    infoAreal,
    infoBarighet,
    infoBasvagKravs,
    infoBasvagTimmar,
    infoLarmBekraftad,
    infoLarmBeskrivning,
    infoLarmLat,
    infoLarmLng,
    infoMarkagareVed,
    infoSkordareBand,
    infoSkordareBandPar,
    infoSkordareManFall,
    infoSkordareManFallText,
    infoSkordareMaskinId,
    infoSkotareBand,
    infoSkotareBandPar,
    infoSkotareExtraVagn,
    infoSkotareKonfig,
    infoSkotareLastreder,
    infoSkotareMaskinId,
    infoSkotareRisDirekt,
    infoSkotningsavstand,
    infoStartVy,
    infoTerrang,
    infoTrailerIn,
    infoTransportKommentar,
    infoVolym,
    inst,
    instruktionerAktiv,
    isAdminRiktig,
    isForare,
    kk,
    klarAvlaggAntal,
    klarChip,
    klarDataKlart,
    klarEfterRef,
    klarFalt,
    klarFel,
    klarGaller,
    klarHook,
    klarIn,
    klarLarmBekraftat,
    klarLarmNycklar,
    klarPrognosIn,
    klarSkordare,
    klarSkotare,
    klarSparar,
    klarStartMedVed,
    klarTal,
    klarVidaAvlagg,
    klarVidaBekraftat,
    klarVidaPunkter,
    klarVyRef,
    korOmVagdata,
    korvyActive,
    korvyStatus,
    larmKontroll,
    larmPunkterAlla,
    lasAlltOversikt,
    lineTypes,
    lokalFotoFor,
    malbildRoll,
    manuellPrognos,
    mapInstanceRef,
    markerTypes,
    markers,
    maskinSomParam,
    maskinerForRoll,
    maskinlage,
    medarbetareLista,
    minRoll,
    objektInfoSenasteRef,
    objektListaVal,
    objektNumrering,
    omNavRef,
    oppnaGranskort,
    oppnaYtaKort,
    oversiktLast,
    oversiktSett,
    prognosUtfall,
    refetchMarkers,
    riskForslag,
    riskGodkand,
    riskLast,
    riskLista,
    senasteGiltigFixRef,
    setActiveCategory,
    setDrawFarg,
    setDrawType,
    setFaroVald,
    setForaldralosOppen,
    setFortsattFel,
    setFortsattSparar,
    setFramhavdMarkering,
    setFramhavdTyp,
    setFullscreenPhoto,
    setInfoAreal,
    setInfoBarighet,
    setInfoBasvagKravs,
    setInfoBasvagTimmar,
    setInfoMarkagareVed,
    setInfoSkordareBand,
    setInfoSkordareBandPar,
    setInfoSkordareManFall,
    setInfoSkordareManFallText,
    setInfoSkordareMaskinId,
    setInfoSkordareUtforare,
    setInfoSkordareUtforareNamn,
    setInfoSkotareBand,
    setInfoSkotareBandPar,
    setInfoSkotareExtraVagn,
    setInfoSkotareKonfig,
    setInfoSkotareLastreder,
    setInfoSkotareMaskinId,
    setInfoSkotareRisDirekt,
    setInfoSkotareUtforare,
    setInfoSkotareUtforareNamn,
    setInfoSkotningsavstand,
    setInfoTerrang,
    setInfoTrailerIn,
    setInfoTransportKommentar,
    setInfoVolym,
    setIsDrawMode,
    setKlarAterAvlagg,
    setKlarAterBasvag,
    setKlarFel,
    setKlarGranskaAvlagg,
    setKlarGranskaLarm,
    setKlarSparar,
    setKlarStartMedVed,
    setKorvyActive,
    setKorvyFollowPaused,
    setKorvyForceRoll,
    setLarmPaKartan,
    setManuellPrognos,
    setMarkerMenuOpen,
    setMarkers,
    setMenuOpen,
    setOversiktAter,
    setPdfDok,
    setSelectedSymbol,
    setTmaOpen,
    setTraktOpen,
    setTraktOversiktOpen,
    setValtObjekt,
    setVisarAvslutaConfirmation,
    setYtaPuls,
    skotarKorvy,
    skotarLassAktiv,
    skotarVader,
    slappFramhavningRef,
    startaKorvy,
    startaMarkeraUtkort,
    svgToLatLon,
    testlage,
    testlageAktivRef,
    traktData,
    traktGeo,
    traktOversiktOpen,
    traktdelDelar,
    unlockKorvyLjud,
    vagVy,
    vagdataStatusKod,
    vagdataVarde,
    valtObjekt,
    vaxlaVidaDel,
    vedVisning,
    vidaDirektiv,
    vidaGiltig,
    vidaStruket,
    vidaStrykFel,
    webSerialStott,
    ytaMedia,
    ytaPulsTimerRef,
    zoneTypes
  } = p
        const infoOppen = traktOversiktOpen && !!valtObjekt;
        if (infoOppen && valtObjekt) {
        const vida = (vidaDirektiv || '').trim();
        const vidaGaller = vidaGiltig;   // talen ur texten räknas bara på det som gäller (det strukna räknas inte)
        const egna = (infoAnteckningar || '').trim();
        const restr = (traktData as any)?.beraknad?.restriktioner as Array<{ name?: string; type?: string; details?: string; warning?: string }> | undefined;
        const arealNum = parseFloat(String(infoAreal ?? '').replace(',', '.'));
        const harAreal = Number.isFinite(arealNum) && arealNum > 0;
        const volymTxt = (infoVolym ?? '').toString().trim();

        // N träd/ha ur texten — aldrig gissa. Tabellen visas ENDAST när ett faktiskt tal matchar
        // (siffra + träd/tall-ord + per ha), aldrig bara för att ordet "tall" råkar finnas. Läses ur
        // BÅDA fälten: Vidas direktiv (anteckningar) OCH egen anteckning (info_anteckningar). Vida
        // VINNER. Skiljer sig fälten åt döljs det aldrig tyst — en notis visas (cert-krav).
        const avstand = (n: number) => Math.round(Math.sqrt(10000 / n));
        const extractTal = (text: string): { lo: number; hi: number; txt: string } | null => {
          if (!text) return null;
          const range = text.match(/(\d{1,3})\s*[-–]\s*(\d{1,3})\s*(?:tallar?|tr[aä]d|stammar?|granar?|l[oö]vtr[aä]d)\b[^.\n]{0,15}?(?:per|\/)\s*(?:ha\b|hektar)/i);
          if (range) {
            const a = Math.min(+range[1], +range[2]), b = Math.max(+range[1], +range[2]);
            return { lo: a, hi: b, txt: `ca ${avstand(b)}–${avstand(a)} m mellan träden` + (harAreal ? ` · ca ${Math.round(arealNum * a)}–${Math.round(arealNum * b)} st totalt` : '') };
          }
          const single = text.match(/(\d{1,3})\s*(?:tallar?|tr[aä]d|stammar?|granar?|l[oö]vtr[aä]d)\b[^.\n]{0,15}?(?:per|\/)\s*(?:ha\b|hektar)/i);
          if (single) {
            const n = +single[1];
            return { lo: n, hi: n, txt: `ca ${avstand(n)} m mellan träden` + (harAreal ? ` · ca ${Math.round(arealNum * n)} st totalt` : '') };
          }
          return null;
        };
        const vidaTal = extractTal(vidaGaller);
        const egnaTal = extractTal(egna);
        const tal = vidaTal || egnaTal;                    // Vida vinner
        const loN: number | null = tal ? tal.lo : null;
        const hiN: number | null = tal ? tal.hi : null;
        const planttext: string | null = tal ? tal.txt : null;
        const talKonflikt = !!(vidaTal && egnaTal && (vidaTal.lo !== egnaTal.lo || vidaTal.hi !== egnaTal.hi));
        const egnaTalStr = egnaTal ? (egnaTal.lo === egnaTal.hi ? `${egnaTal.lo}` : `${egnaTal.lo}–${egnaTal.hi}`) : '';

        // Linje-ikon: liten swatch (randig/streckad/färgad som ritad). Symbolens ikon byggs i ikonFor ur getIconDef (kartans egen färg).
        const linjeSwatch = (t: string) => {
          const lt: any = lineTypes.find((l: any) => l.id === t);
          const col = lt?.color || '#fff', col2 = lt?.color2 || col;
          const bg = lt?.striped ? `repeating-linear-gradient(90deg, ${col} 0, ${col} 3px, ${col2} 3px, ${col2} 6px)`
            : lt?.dashed ? `repeating-linear-gradient(90deg, ${col} 0, ${col} 4px, transparent 4px, transparent 7px)` : col;
          return <span style={{ width: 20, height: 4, borderRadius: 2, background: bg, flexShrink: 0 }} />;
        };

        // Larmkoordinat / mötesplats — samma fält som Larm-fliken (manuellt satt vid rekning, aldrig auto).
        // Räddningstjänstens mötesplats: det första föraren behöver om något händer på trakten.
        const larmLat = parseFloat((infoLarmLat || '').replace(',', '.'));
        const larmLng = parseFloat((infoLarmLng || '').replace(',', '.'));
        const larmSatt = Number.isFinite(larmLat) && Number.isFinite(larmLng);
        const larmBeskr = (infoLarmBeskrivning || '').trim();
        const larmFlyTill = () => {
          if (!larmSatt) return;
          setTraktOversiktOpen(false);
          const map = mapInstanceRef.current; if (!map) return;
          map.flyTo({ center: [larmLng, larmLat], zoom: Math.max(map.getZoom(), 17), duration: 700 });
        };
        // Flera larmplatser (Vida: en vid varje avlägg): den närmaste maskinen/telefonen med FÄRSK position, annars alla och föraren väljer.
        const larmPosFarsk = !!testlage || (senasteGiltigFixRef.current != null && Date.now() - senasteGiltigFixRef.current < POS_FARSK_MS);
        const larmVal = valjLarmpunkt(larmPunkterAlla, gpsNu({ korvyAktiv: korvyActive, korvyPos: gps.pos(), position: gps.pos() }), larmPosFarsk);
        const larmVis = larmVisning(larmVal, larmKontroll.rader);
        const larmVisaPunkt = (p: Larmpunkt | null | undefined, medList: boolean) => {
          if (!p) return;
          setTraktOversiktOpen(false);
          const map = mapInstanceRef.current;
          if (map) map.flyTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 17), duration: 700 });
          if (medList) setLarmPaKartan({ lat: p.lat, lng: p.lng, namn: p.namn });
        };
        // Förarens larmrad: den valda (eller den enda). Utan vald finns bara listan.
        const forarLarm = (medList: boolean) => ({
          ...larmVis, beskrivning: larmBeskr,
          onVisa: () => larmVisaPunkt(larmVal.vald, medList),
          onVisaPlats: (i: number) => larmVisaPunkt(larmVal.alla[i], medList),
        });
        const stang = () => { setTraktOversiktOpen(false); };
        // Kontorets dokument (TD + stämplingslängd) ligger i privat bucket → signeras vid klick och
        // renderas i in-app PDF-läsvyn (PdfLasare), aldrig window.open/nedladdning som slänger ut
        // föraren ur den installerade appen. Rad visas bara om url finns.
        const harDok = harDokument({ traktdirektivUrl: valtObjekt.traktdirektiv_url, traktkartaUrl: valtObjekt.traktkarta_url, traktkartor: Array.isArray(valtObjekt.traktkartor) ? valtObjekt.traktkartor : null, oversiktskartaUrl: valtObjekt.oversiktskarta_url, stamplingslangdUrl: valtObjekt.stamplingslangd_url, valtlappUrl: valtObjekt.valtlapp_url, ovrigaDokument: Array.isArray(valtObjekt.ovriga_dokument) ? valtObjekt.ovriga_dokument : null });
        // Faror — farolinjer ur geometrin. Basväg är körning (ej fara); allt ANNAT på linje-
        // lagret listas som fara automatiskt (VIDA kan skicka nya faror där — visa hellre än tyst).
        const faroLinjer = (() => {
          const namn = new Set<string>();
          for (const f of (traktGeo?.features || [])) {
            if (f?.properties?._typ === 'linje') {
              const b = String(f.properties.FLBESKR || '').trim();
              if (b && !/basväg/i.test(b)) namn.add(b);
            }
          }
          return Array.from(namn);
        })();
        // På trakten — hänsynsandel + basvägslängd ur geometrin (SHAPE.STAr/STLe).
        const paTrakten = (() => {
          const antal = (v: any) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
          const svN = (n: number, d: number) => n.toLocaleString('sv-SE', { minimumFractionDigits: d, maximumFractionDigits: d });
          let hansynA = 0, traktA = 0, basvag = 0, hAntal = 0; const hBeskr = new Set<string>();
          for (const f of (traktGeo?.features || [])) {
            const p = f?.properties || {};
            const aK = Object.keys(p).find((k) => /star/i.test(k));
            const lK = Object.keys(p).find((k) => /stle/i.test(k));
            if (arHansynsyta(p) && aK) { hansynA += antal(p[aK]); hAntal++; if (p.FLBESKR) hBeskr.add(rensaVidaNamn(p.FLBESKR)); }
            else if (p._typ === 'traktgräns' && aK) traktA += antal(p[aK]);
            else if (p._typ === 'linje' && lK && /basväg/i.test(String(p.FLBESKR || ''))) basvag += antal(p[lK]);
          }
          const hansyn = hansynA > 0 && traktA > 0
            ? `${svN(hansynA / traktA * 100, 1)} % (${svN(hansynA / 10000, 2)} ha) · ${hAntal} ${hAntal === 1 ? 'yta' : 'ytor'}${hBeskr.size === 1 ? ' · ' + Array.from(hBeskr)[0] : ''}`
            : null;
          // Basväglängd som liten fakta-rad: km (sv-decimal, 1 dec) från 1 km, annars meter.
          const basvagKm = basvag <= 0 ? null : (basvag >= 1000 ? `${svN(basvag / 1000, 1)} km` : `${Math.round(basvag)} m`);
          return { hansyn, basvag: basvag > 0 ? `${Math.round(basvag)} m` : null, basvagKm };
        })();
        const certTxt = (valtObjekt.cert || '').trim() || null;

        // === YTOR — en rad per NUMRERAD yta (Vidas hänsynsytor + traktdel-bitar + egna områden), i
        // nummerordning. Nummer/typ/nyckel ur SAMMA numrering (numreraObjekt) som kartan. Radtext =
        // Vidas text först, annars Kompersmålas anteckning; tryck → samma ytkort som på kartan. ===
        const foersta = (s: any) => { const t = String(s ?? '').trim(); return t ? t.split(/\r?\n/)[0].trim() : ''; };
        const ytor: { nr: number; typ: string; typLabel: string; nyckel: string; vidaText: string | null; open: () => void; ring?: { lat: number; lng: number }[] | null }[] = [];
        for (const f of (traktGeo?.features || [])) {
          const p = f?.properties || {};
          const ytKat = klassaTraktFeature(p).kategori;
          if (ytKat !== 'hansyn' && ytKat !== 'ovrigt') continue;
          const arOvrigt = ytKat === 'ovrigt';   // Vidas TYP 71: egen rad ("Övrigt"), aldrig en hänsynsyta
          const lopnrRaw = p.LOPNR;
          const nr = typeof lopnrRaw === 'number' ? lopnrRaw : parseInt(String(lopnrRaw), 10);
          if (!Number.isFinite(nr)) continue;
          const nyckel = ytaNyckel(p) || `hansyn:${lopnrRaw}`;
          const vidaText = foersta(rensaVidaNamn(p.FLBESKR)) || foersta(p.ATGARD) || null;
          ytor.push({ nr, typ: arOvrigt ? 'ovrigt' : 'hansyn', typLabel: arOvrigt ? 'Övrigt' : 'Hänsynsyta', nyckel, vidaText, ring: punkterUrGeometri(f.geometry), open: () => {
            setTraktOversiktOpen(false);
            const rader: { etikett?: string; text: string }[] = [];
            if (rensaVidaNamn(p.FLBESKR)) rader.push({ text: rensaVidaNamn(p.FLBESKR) });
            if (String(p.ATGARD || '').trim()) rader.push({ text: String(p.ATGARD).trim() });
            oppnaYtaKort({ ...byggTraktKort(p), kalla: 'Vida', rader, nr: '' }, nyckel, null);
          } });
        }
        if (objektNumrering.visaBitNummer) {
          for (const d of traktdelDelar) {
            const nr = objektNumrering.bitNr.get(d.partKey);
            if (nr == null) continue;
            const nyckel = `traktdel:${d.partKey}`;
            const trdel = String((d.props as any)?.TRDEL_NR_K ?? '').trim();
            const vidaText = foersta((d.props as any)?.FLBESKR) || null;
            ytor.push({ nr, typ: 'traktdel', typLabel: 'Traktdel', nyckel, vidaText, open: () => {
              setTraktOversiktOpen(false);
              oppnaYtaKort({ kategori: 'traktdel', arealHa: null, rader: [], rubrik: `Område ${nr}`, kalla: trdel ? `Traktdel ${trdel}` : 'Vida', nr: '' }, nyckel, { key: d.partKey, synthId: 'vida-td:' + d.partKey, ringLatLon: d.ringLatLon });
            } });
          }
        }
        if (objektNumrering.visaGransNummer) {
          for (const m of markers as any[]) {
            if (!(m.isLine && m.lineType === 'boundary')) continue;
            const nr = objektNumrering.gransNr.get(String(m.id));
            if (nr == null) continue;
            ytor.push({ nr, typ: 'omrade', typLabel: 'Eget område', nyckel: `omrade:${m.id}`, vidaText: null, open: () => { setTraktOversiktOpen(false); oppnaGranskort(m); } });
          }
        }
        ytor.sort((a, b) => a.nr - b.nr);
        // Vidas hänsynsytor och avlägg är objekt av SAMMA typ som våra egna: de listas i Om trakten på samma rad som våra ("Hänsynsytor · 3 st"), källan syns först när man öppnar dem.
        // Kommentarerna som rutor i Om trakten — SAMMA uppgifter som kartkortets rader (kartkommentar med författare och tid, markeringens äldre fält) och Vidas text som blå "Vida · traktdirektiv"
        // (bara om den säger något, lib/instruktioner/arInstruktionsText).
        const omKommentarer = (nyckel: string, aldreText?: string | null, vidaText?: string | null): OmKommentar[] => [
          ...(valtObjekt && arInstruktionsText(vidaText) ? [{ id: `vida:${nyckel}`, text: String(vidaText).trim(), forfattare: null, vida: true }] : []),
          ...(valtObjekt ? kortKommentarer({ rader: kk.rader, nyckel, objektId: valtObjekt.id, aldreText, minId: currentMedarbetare?.id, arAdmin: isAdminRiktig }) : []).map((k) => ({ id: k.id, text: k.text, viktigt: k.viktigt ?? null, forfattare: k.forfattare, vantar: k.vantar })),
        ];
        const vidaHansynMark: KartMarkering[] = ytor.filter((y) => y.typ === 'hansyn').map((y, i) => {
          const mitt = y.ring ? mittAvPunkter(y.ring) : null;
          return { id: `vida-yta:${y.nyckel}`, slag: 'zon' as const, typ: 'protected', namn: 'Hänsynsyta', comment: y.vidaText ?? '', kommentarer: omKommentarer(y.nyckel, null, y.vidaText), lat: mitt?.lat ?? null, lng: mitt?.lng ?? null, geometri: y.ring ?? undefined, kalla: 'vida' as const, skapad: null, ordning: 100000 + i };
        });
        const vidaAvlaggMark: KartMarkering[] = klarVidaPunkter.filter((a: any) => a.lat != null && a.lng != null).map((a: any, i: any) => (
          { id: `vida-avlagg:${a.nummer}`, slag: 'symbol' as const, typ: 'landing', namn: 'Avlägg', comment: '', lat: a.lat, lng: a.lng, kalla: 'vida' as const, skapad: null, ordning: 100500 + i }));
        const vidaOppnaPerId = new Map<string, () => void>(ytor.filter((y) => y.typ === 'hansyn').map((y) => [`vida-yta:${y.nyckel}`, y.open] as [string, () => void]));

        // Dokument-antal (samma chips som DokumentChips renderar) → "Dokument (N)".
        const dokBlad = (Array.isArray(valtObjekt.traktkartor) && valtObjekt.traktkartor.length > 0) ? valtObjekt.traktkartor.length : (valtObjekt.traktkarta_url ? 1 : 0);
        const dokAntal = (valtObjekt.traktdirektiv_url ? 1 : 0) + dokBlad + (valtObjekt.oversiktskarta_url ? 1 : 0) + (valtObjekt.stamplingslangd_url ? 1 : 0) + (valtObjekt.valtlapp_url ? 1 : 0) + (Array.isArray(valtObjekt.ovriga_dokument) ? valtObjekt.ovriga_dokument.length : 0);

        // Körvyn: Lager, Inställningar och GPS-källa har flyttat hit från plusmenyn. Inställningar/GPS-källa öppnar samma sheet som förut.
        const oppnaInst = (tillGps: boolean) => {
          stang();
          setActiveCategory('settings'); setMenuOpen(true);
          if (tillGps) setTimeout(() => document.getElementById('gps-kalla-kort')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 150);
        };

        // ── Markeringarna som lib/objektKort räknar och listar: symboler, linjer (utom traktgränsen) och zoner. ──
        const kartMarkeringar: KartMarkering[] = [];
        (markers as any[]).forEach((m, i) => {
          let slag: MarkeringsSlag | null = null; let typ = ''; let namn = ''; let pos: { lat: number; lon: number } | null = null;
          const mitt = (path: any[]) => { const pt = path[Math.floor(path.length / 2)]; return svgToLatLon(pt.x, pt.y); };
          let geometri: { lat: number; lng: number }[] | undefined;
          const heltSpar = (path: any[]) => path.map((pt: any) => { const ll = svgToLatLon(pt.x, pt.y); return { lat: ll.lat, lng: ll.lon }; });
          if (m.isMarker) { slag = 'symbol'; typ = m.type || 'default'; namn = markerTypes.find((t: any) => t.id === m.type)?.name || typ; pos = svgToLatLon(m.x, m.y); }
          else if (m.isLine && m.lineType && m.lineType !== 'boundary') { slag = 'linje'; typ = m.lineType; namn = lineTypes.find((l: any) => l.id === typ)?.name || typ; if (Array.isArray(m.path) && m.path.length) { pos = mitt(m.path); geometri = heltSpar(m.path); } }
          else if (m.isZone) { slag = 'zon'; typ = m.zoneType || 'zone'; namn = zoneTypes.find((z: any) => z.id === m.zoneType)?.name || typ; if (Array.isArray(m.path) && m.path.length) { pos = mitt(m.path); geometri = heltSpar(m.path); } }
          if (!slag) return;
          const tid = Number(m.id);
          kartMarkeringar.push({ id: String(m.id), slag, typ, namn, comment: String(m.comment ?? '').trim(), kommentarer: omKommentarer(markerNyckel(m.id), m.comment), photoPath: m.photoPath ?? null, photoData: m.photoData ?? null, photoTs: m.photoTs ?? null, fotoVantar: lokalFotoFor(m) != null,
            lat: pos?.lat ?? null, lng: pos?.lon ?? null, geometri, antal: slag === 'symbol' && typeof m.antal === 'number' ? m.antal : null, ...(slag === 'linje' && typ === 'mainRoad' ? { farg: arBasvagFarg(m.farg) ? m.farg : null, langdM: geometri ? basvagLangdM(geometri) : null } : {}), skapad: Number.isFinite(tid) && tid > 1e11 ? tid : null, ordning: i });
        });
        // Listans ikon = kartans: symbolen i sin RIKTIGA färg och vita ring (getIconDef — samma källa som kartlagret och dockan), linjen i sin kartfärg
        // (randig/streckad som ritad), ytan i sin zonfärg.
        const ikonPx = AVSTAND.xl + AVSTAND.xs;
        const ikonFor = (m: KartMarkering) => {
          if (m.slag === 'symbol') {
            return <span style={{ width: ikonPx, height: ikonPx, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><SymbolIkon typ={m.typ} storlek={ikonPx} /></span>;
          }
          return (
            <span style={{ width: ikonPx, height: ikonPx, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
              {m.slag === 'linje' ? (m.typ === 'mainRoad' && arBasvagFarg(m.farg) ? <span style={{ width: AVSTAND.l + AVSTAND.xs, height: AVSTAND.xs, borderRadius: AVSTAND.xs / 2, background: basvagFargHex(m.farg), flexShrink: 0 }} /> : linjeSwatch(m.typ)) : <span style={{ width: AVSTAND.l + AVSTAND.xs, height: AVSTAND.m, borderRadius: AVSTAND.xs, background: (zoneTypes.find((z: any) => z.id === m.typ) as any)?.color || FARG.text3 }} />}
            </span>
          );
        };

        // ── Kortet ──
        const typTxt = valtObjekt.typ === 'slutavverkning' ? 'Slutavverkning' : valtObjekt.typ === 'gallring' ? 'Gallring' : (objektHuvudtyp(valtObjekt) ? typLabel(objektHuvudtyp(valtObjekt)) : (valtObjekt.typ || ''));
        const kortRoll: KortRoll = (isForare || (maskinlage && !isAdminRiktig)) ? 'forare' : 'planerare';
        const maskinSlag = (enhetRoll ?? minRoll) as 'skordare' | 'skotare' | null;
        // TILL FÖRAREN = bara Vidas direktiv (läsning). Planerarens egna texter (förardirektiv och det gamla fältet Anteckningar) är inte längre något man skriver:
        // finns sådan text kvar står den som en grå rad "Gamla anteckningar" — i planerarens kort och i förarens sammanfattning. Inget raderas.
        const forareTexter = tillForaren({ vida, vidaStruket: vidaStruket ?? [], onVaxla: isAdminRiktig && !maskinlage && vidaStruket != null ? (d: string) => { void vaxlaVidaDel(d); } : undefined, strykFel: vidaStrykFel });
        const gamlaTexter = [valtObjekt.forardirektiv, egna].map((t) => String(t ?? '').trim()).filter(Boolean).join('\n\n');
        const forarRader = forarSammanfattning({
            avlaggAntal: klarAvlaggAntal, vidaAvlagg: klarVidaAvlagg, basvagTexter: kartMarkeringar.filter(arBasvagMark).map((m) => basvagText(m.farg, m.langdM)), basvagKravs: infoBasvagKravs,
            barighet: infoBarighet, terrang: infoTerrang, skotningsavstand: infoSkotningsavstand,
            bandSkordare: infoSkordareBand, bandSkotare: infoSkotareBand, bandParSkordare: infoSkordareBandPar, bandParSkotare: infoSkotareBandPar,
            breddat: infoSkotareLastreder, konfiguration: infoSkotareMaskinId === 'A110148' ? infoSkotareKonfig : null, risDirekt: infoSkotareRisDirekt, extraVagn: infoSkotareExtraVagn,
            trailerIn: infoTrailerIn, trailerKommentar: infoTransportKommentar, manuellFallning: infoSkordareManFall, manuellFallningText: infoSkordareManFallText,
            ved: infoMarkagareVed, vedDetaljer: vedVisning, vedText: vedSammanfattning(vedVisning), harDu: klarFalt.harDu,
          });
        const forarPlanering = kortRoll === 'forare' ? {
          oplanerad: valtObjekt.status === 'oplanerad',
          gamla: gamlaTexter,
          rader: forarRader,
        } : null;
        const arealHaKort = tolkaAreal(infoAreal) ?? tolkaAreal(valtObjekt.areal);
        const avverkatText = !korvyActive ? null
          : arealHaKort == null ? 'areal saknas'
          : !avverkat ? 'beräknas …'
          : !avverkat.harSpar ? 'inget skördarspår loggat än'
          : `${avverkat.ha.toFixed(2).replace('.', ',')} av ${arealHaKort.toFixed(2).replace('.', ',')} ha`;
        const gpsNuPos = gpsNu({ korvyAktiv: korvyActive, korvyPos: gps.pos(), position: gps.pos() });
        const efter = (f: () => void) => () => { if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(8); f(); stang(); };
        // Kortets "På trakten N markeringar" räknar SAMMA objekt som Om trakten-listan: våra + Vidas hänsynsytor/avlägg + traktdelar/egna områden.
        const omMarkeringar = [...kartMarkeringar, ...vidaHansynMark, ...vidaAvlaggMark];
        faroPunkterRef.current = faroPunkter(omMarkeringar);
        const ovrigaYtor = ytor.filter((y) => y.typ !== 'hansyn');
        const sammanf = omSammanfattning(omMarkeringar, ovrigaYtor.map((y) => ({ harText: !!(y.vidaText || foersta(anteckningar[y.nyckel]?.text)) })));
        const merIn = byggMerGrupper({
          roll: kortRoll, arAdmin: isAdminRiktig, korvyAktiv: korvyActive, maskinlage: maskinlage || !!maskinSomParam,
          skotningFinnsSomKnapp: kortRoll === 'forare' && maskinSlag !== 'skordare', utanSkotning: skotarLassAktiv, status: valtObjekt.status ?? null,
          korvy: korvyActive ? {
            gpsText: korvyStatus.gpsText, gpsProblem: korvyStatus.harProblem, dataText: korvyStatus.dataText,
            andrasSparText: andrasRoll ? (andrasRoll === 'skordare' ? 'Uppdatera skördarens spår' : 'Uppdatera skotarens spår') : null,
          } : undefined,
          go: {
            avslutaKorvy: efter(() => { setKorvyActive(false); setKorvyForceRoll(null); }),
            gps: efter(() => { acquireGpsWithFallback(); }),
            data: efter(() => { refetchMarkers(true); }),
            andrasSpar: efter(() => { hamtaAndrasSpar(); }),
            skotning: efter(() => { setActiveCategory('skotning'); setMenuOpen(true); }),
            markeraUtkort: efter(startaMarkeraUtkort),
            installningar: efter(() => oppnaInst(false)),
            gpsKalla: webSerialStott ? efter(() => oppnaInst(true)) : null,
            forslag: efter(() => { window.location.href = '/forbattringsforslag'; }),
            brandrisk: efter(() => { setActiveCategory('brandrisk'); setMenuOpen(true); }),
          },
        });
        // ── Klar med trakten? ── (bara planerare, bara medan trakten planeras)
        const klarBasvagTexter = kartMarkeringar.filter(arBasvagMark).map((m) => basvagText(m.farg, m.langdM));
        const klarStatusKort = berakna({ ...klarIn, basvagTexter: klarBasvagTexter });
        const klarVarningar = harDuVarningar({
          markeringar: kartMarkeringar.map((m) => ({ slag: m.slag, typ: m.typ, namn: m.namn })),
          restriktioner: restr ?? [],
          hansynsytor: (traktGeo?.features || []).filter((f: any) => klassaTraktFeature(f?.properties || {}).kategori === 'hansyn').length,
        });
        const namnForId = (id: string | null) => { const n = id ? medarbetareLista.find((m: any) => m.id === id)?.namn : null; return n ? n.split(' ')[0] : null; };
        const maskinAlt = (roll: 'skordare' | 'skotare') => {
          const lista: { id: string; namn: string; varning?: string }[] = maskinerForRoll(roll).map((m: any) => ({ id: m.maskin_id, namn: maskinModell(m) || m.maskin_id }));
          // Redan vald maskin som inte längre passar (såld, eller klarar inte trakttypen) visas ändå, med skälet — den får aldrig försvinna tyst ur valet.
          const vald = roll === 'skordare' ? infoSkordareMaskinId : infoSkotareMaskinId;
          if (vald && !lista.some((m) => m.id === vald)) {
            const m = dimMaskiner.find((d: any) => d.maskin_id === vald);
            const typ = valtObjekt.typ as string | undefined;
            const idag = new Date().toISOString().slice(0, 10);
            lista.push({ id: vald, namn: m ? (maskinModell(m) || vald) : vald, varning: m && !maskinAktiv(m, idag) ? 'såld' : m && typ && !maskinKlararTyp(m.klarar_typ, typ) ? `klarar inte ${typ === 'gallring' ? 'gallring' : typ === 'slutavverkning' ? 'slutavverkning' : typ}` : 'okänd maskin' });
          }
          return lista;
        };
        // En maskins del av prognosen till kortet: fältets värde (skrivet, annars förslaget), källan, om det är ändrat, och prestationen m³fub/G15 (volym ÷ tim — uträknad).
        const maskinPrognos = (roll: 'skordare' | 'skotare'): MaskinPrognos => {
          const skrivet = (manuellPrognos?.[roll] ?? '').toString().trim();
          const res = g15Forslag[roll];
          const forslagTim = res.ok ? res.forslag.g15 : null;
          const tim = skrivet !== '' ? skrivet : (forslagTim != null ? String(forslagTim) : '');
          const timTal = klarTal(tim);
          const utfallText = prognosUtfall.lage === 'fel' ? 'Utfallet bakom förslaget gick inte att läsa — skriv G15-tim själv' : prognosUtfall.lage === 'laddar' ? 'Räknar förslag …' : res.ok ? null : `${res.text} — skriv G15-tim själv`;
          return {
            tim,
            forslag: res.ok ? { g15: res.forslag.g15, kalla: forslagKalla(res.forslag), snittOver: snittTypOrd(res.forslag) ?? undefined } : null,
            saknas: res.ok ? null : utfallText,
            andrad: forslagTim != null && timTal != null && timTal !== forslagTim,
            prestation: prestation(klarTal(infoVolym), timTal),
            varning: res.ok ? prestationVarning(klarTal(infoVolym), timTal, res.forslag.intervall) : null,
          };
        };
        const klarPatch = (a: KlarPatch) => {
          if (a.barighet !== undefined) setInfoBarighet(a.barighet);
          if (a.terrang !== undefined) setInfoTerrang(a.terrang);
          if (a.skotningsavstand !== undefined) setInfoSkotningsavstand(a.skotningsavstand);
          if (a.skordare) { setInfoSkordareMaskinId(a.skordare.maskinId); setInfoSkordareUtforare(a.skordare.utforare); setInfoSkordareUtforareNamn(a.skordare.externNamn); }
          if (a.skotare) { setInfoSkotareMaskinId(a.skotare.maskinId); setInfoSkotareUtforare(a.skotare.utforare); setInfoSkotareUtforareNamn(a.skotare.externNamn); }
          if (a.skordareTimmar !== undefined) setManuellPrognos((prev: any) => ({ ...prev, skordare: a.skordareTimmar! }));
          if (a.skotareTimmar !== undefined) setManuellPrognos((prev: any) => ({ ...prev, skotare: a.skotareTimmar! }));
          if (a.volym !== undefined) setInfoVolym(a.volym);
          if (a.areal !== undefined) setInfoAreal(a.areal);
          if (a.medelstam !== undefined) klarHook.sparaSenare({ medelstam: a.medelstam });
          if (a.basvagKravs !== undefined) setInfoBasvagKravs(a.basvagKravs);
          if (a.basvagTimmar !== undefined) setInfoBasvagTimmar(a.basvagTimmar);
          if (a.bandSkordare !== undefined) setInfoSkordareBand(a.bandSkordare);
          if (a.bandParSkordare !== undefined) setInfoSkordareBandPar(a.bandParSkordare);
          if (a.bandSkotare !== undefined) setInfoSkotareBand(a.bandSkotare);
          if (a.bandParSkotare !== undefined) setInfoSkotareBandPar(a.bandParSkotare);
          if (a.breddat !== undefined) setInfoSkotareLastreder(a.breddat);
          if (a.konfiguration !== undefined) setInfoSkotareKonfig(a.konfiguration);
          if (a.risDirekt !== undefined) setInfoSkotareRisDirekt(a.risDirekt);
          if (a.extraVagn !== undefined) setInfoSkotareExtraVagn(a.extraVagn);
          if (a.trailerIn !== undefined) setInfoTrailerIn(a.trailerIn);
          if (a.trailerKommentar !== undefined) setInfoTransportKommentar(a.trailerKommentar);
          if (a.manuellFallning !== undefined) setInfoSkordareManFall(a.manuellFallning);
          if (a.manuellFallningText !== undefined) setInfoSkordareManFallText(a.manuellFallningText);
          if (a.ved !== undefined) setInfoMarkagareVed(a.ved);
        };
        const klarHarDu = (id: HarDuId, varde: HarDuSvarVarde) => {
          void klarHook.spara({ harDu: sattHarDu(klarFalt.harDu, id, varde, currentMedarbetare?.id ?? null, new Date().toISOString()) });
        };
        const klarStammer = () => {
          if (!(klarStatusKort.prognos.lage === 'ogodkand' && klarStatusKort.prognos.saknas.length === 0)) return;
          // Förslaget är bara förifyllt; vid Stämmer blir G15-timmarna planerarens svar och skrivs till objektet (manuell_prognos). Ett skrivet värde rörs inte. Bara egna maskiner har timmar.
          const tillSkrivning = (roll: 'skordare' | 'skotare', egen: boolean) => {
            const tim = g15Tim(roll);
            return egen && (manuellPrognos?.[roll] ?? '').toString().trim() === '' && tim != null ? { [roll]: String(tim) } : {};
          };
          const skriv = { ...tillSkrivning('skordare', utforareLage(klarSkordare) === 'egen'), ...tillSkrivning('skotare', utforareLage(klarSkotare) === 'egen') };
          if (Object.keys(skriv).length > 0) setManuellPrognos((prev: any) => ({ ...prev, ...skriv }));
          void klarHook.spara({ prognosGodkand: { av: currentMedarbetare?.id ?? null, at: new Date().toISOString(), underlag: prognosUnderlag(klarPrognosIn) } });
        };
        const klarVed = (v: VedDetaljer) => {
          // Byter man från kartan tillbaka till "vid avlägget" ska ved-symbolen försvinna från kartan — föraren får inte se en gammal plats.
          if (v.plats === 'avlagg' && klarFalt.ved.markeringId) {
            const gammal = klarFalt.ved.markeringId;
            setMarkers((prev: any[]) => prev.filter((m) => String(m.id) !== gammal));
            deleteMarkerFromDb(gammal);
            klarHook.sparaSenare({ ved: { ...v, markeringId: null, lat: null, lng: null } }, 400);
            return;
          }
          klarHook.sparaSenare({ ved: v }, 500);
        };
        const klarForMaskin = async () => {
          if (!valtObjekt?.id || klarSparar) return;
          setKlarSparar(true); setKlarFel(null);
          // Förvalet blir sparat svar nu: trakten går till föraren med de maskiner kortet visade (autosparet av objektinfon skriver dem).
          if (!infoSkordareMaskinId && klarSkordare.maskinId) { setInfoSkordareMaskinId(klarSkordare.maskinId); setInfoSkordareUtforare(null); }
          if (!infoSkotareMaskinId && klarSkotare.maskinId) { setInfoSkotareMaskinId(klarSkotare.maskinId); setInfoSkotareUtforare(null); }
          const nowIso = new Date().toISOString();
          if (testlageAktivRef.current) {   // TESTLÄGE: simulera, skriv inget
            setValtObjekt({ ...valtObjekt, status: STATUS_PLANERAD, klar_skickad_timestamp: nowIso });
            setKlarSparar(false); return;
          }
          const res = await uppdateraVerifierat(supabase, 'objekt', { status: STATUS_PLANERAD, klar_skickad_timestamp: nowIso }, { id: valtObjekt.id }, 'status,klar_skickad_timestamp');
          setKlarSparar(false);
          if (!res.ok) { setKlarFel('Kunde inte skicka till maskin — försök igen.'); return; }
          setValtObjekt({ ...valtObjekt, status: STATUS_PLANERAD, klar_skickad_timestamp: nowIso });
          if (navigator.vibrate) navigator.vibrate([20, 40, 20]);
          stang();
        };
        // ⓘ-panelen är bredare i maskinläget (som korten); på telefon är det ett ark i full bredd.
        // Maskinläget: EN bredd för alla vyer i ⓘ (Martin 2026-11-12: "menyn ska vara stor hela tiden") — samma som Hela trakten.
        const infoPanelBredd = (maskinlage || !!maskinSomParam) ? (typeof window !== 'undefined' ? oversiktPanelBredd(window.innerWidth) : INFO_PANEL_MASKIN_BREDD_PX) : PANEL_BREDD_PX;
        // Vägarna nära traktgränsen: en rad per väg i objektinfon ("Väg 538 · låg risk ✓"). Tryck stänger infon och öppnar riskbedömningen för vägens ägare (panelen på kartan).
        const vagarInfo = vagVy.rader.length ? { rader: vagVy.rader, onOppna: (agare: string) => { stang(); setTmaOpen(agare); } } : null;
        objektInfoSenasteRef.current = {
          bredd: infoPanelBredd,
          objektNamn: valtObjekt.namn,
          objektId: String(valtObjekt.id),
          onStang: stang,
          onKnapp: (id: any) => {
            if (id === 'korvy') { if (startaKorvy()) { unlockKorvyLjud(); setKorvyForceRoll(null); stang(); } }
            else if (id === 'skotning') { setActiveCategory('skotning'); setMenuOpen(true); stang(); }
            else if (id === 'utkort') { startaMarkeraUtkort(); stang(); }
          },
          kort: {
            vagar: vagarInfo,
            vader: skotarKorvy ? <VaderLista dagar={skotarVader.dagar} laddar={skotarVader.laddar} idag={lokaltDatumStockholm(serverNu())} /> : undefined,
            rad: objektRad({ typ: typTxt, avtalsform: valtObjekt.avtalsform, cert: certTxt, arSlutavverkning: objektHuvudtyp(valtObjekt) === 'slutavverkning' }),
            knappar: kortKnappar({ roll: kortRoll, harKoordinat: objektListaVal && harKoordinat(valtObjekt), korvyAktiv: korvyActive, maskinSlag, utanSkotning: skotarLassAktiv, maskinlage: fårStartaKorvy({ maskinlage, maskinSom: maskinSomParam }) }),
            faror: faroLinjer,
            tillForaren: forareTexter,
            planering: forarPlanering,
            brickor: faktaBrickor({ areal: infoAreal || valtObjekt.areal, volym: volymTxt, grot: valtObjekt.grot ?? null }),
            extraBrickor: extraBrickor({ barighet: infoBarighet, terrang: infoTerrang, basvag: basvagSammanfattning(kartMarkeringar.filter(arBasvagMark).map((m) => m.langdM)) ?? paTrakten.basvagKm, avverkat: avverkatText }),
            paTrakten: sammanf.antal > 0 ? markeringsRad(sammanf) : null,
            // Kommentarer vars symbol raderats (bara planeraren, bara när något finns): lista med Återställ symbolen / Ta bort kommentaren.
            foraldralosa: foraldralosa.length > 0 && kortRoll === 'planerare' && !maskinlage && !maskinSomParam ? { antal: foraldralosa.reduce((n: any, g: any) => n + g.kommentarer.length, 0), onOppna: efter(() => setForaldralosOppen(true)) } : null,
            brand: Number.isFinite(Number(valtObjekt.lat)) && Number.isFinite(Number(valtObjekt.lng)) && valtObjekt.lat != null && valtObjekt.lng != null ? { lat: Number(valtObjekt.lat), lng: Number(valtObjekt.lng) } : null,
            onBrand: efter(() => { setActiveCategory('brandrisk'); setMenuOpen(true); }),
            planerare: kortRoll === 'planerare' && !maskinlage && !maskinSomParam,
            klarRad: klarGaller ? { chip: klarChip } : null,
            // Risker på trakten — egen rad direkt under Faror för planeraren (Martin 2026-11-01: letade efter risken i ⓘ efter att ha satt en ledning).
            riskRad: klarGaller && klarDataKlart ? planerarRiskRad(riskLista.length, riskGodkand) : null,
            // Besök på trakten: bara planeraren (riktig admin) i planeringsläget — aldrig i maskinen eller för en förare.
            besok: kortRoll === 'planerare' && isAdminRiktig && !maskinlage && !maskinSomParam && valtObjekt.id ? {
              objektId: String(valtObjekt.id), status: valtObjekt.status ?? null,
              markagare: valtObjekt.markagare ?? null, markagareTel: valtObjekt.markagare_tel ?? null, fastighet: valtObjekt.fastighetsbeteckning ?? null,
              inkopare: valtObjekt.inkopare ?? null, inkopareTel: valtObjekt.inkopare_tel ?? null,
              planeradStart: valtObjekt.planerad_start ?? null, faktiskStart: valtObjekt.faktisk_start ?? null, pagaendeStartad: valtObjekt.pagaende_startad_timestamp ?? null,
              avslutad: valtObjekt.avslutad_timestamp ?? null,
              fokusSms: besokFokus,
            } satisfies BesokPlanerareProps : null,
            // Skotare utifrån: samma villkor som besöket — bara planeraren (riktig admin) i planeringsläget.
            skotarLank: kortRoll === 'planerare' && isAdminRiktig && !maskinlage && !maskinSomParam && valtObjekt.id ? { objektId: String(valtObjekt.id), status: valtObjekt.status ?? null } : null,
            dokument: harDok ? {
              antal: dokAntal,
              chips: (
                <DokumentChips
                  traktdirektivUrl={valtObjekt.traktdirektiv_url} traktkartaUrl={valtObjekt.traktkarta_url}
                  traktkartor={Array.isArray(valtObjekt.traktkartor) ? valtObjekt.traktkartor : null}
                  oversiktskartaUrl={valtObjekt.oversiktskarta_url}
                  stamplingslangdUrl={valtObjekt.stamplingslangd_url} valtlappUrl={valtObjekt.valtlapp_url}
                  ovrigaDokument={Array.isArray(valtObjekt.ovriga_dokument) ? valtObjekt.ovriga_dokument : null}
                  typ={valtObjekt.typ}
                  onOppna={(s, titel) => setPdfDok({ url: s, titel })}
                />
              ),
            } : null,
            larm: kortRoll === 'planerare' && !maskinlage && !maskinSomParam ? {
              // Planeraren ser och ändrar objektets egen larmplats härifrån (raden Trakt i Mer är borttagen 2026-11-10); på trakten står den närmaste överst och den egna ändras från raden under (ObjektKort.LarmKort).
              satt: larmSatt, koordinat: larmSatt ? `${larmLat.toFixed(5)}, ${larmLng.toFixed(5)}` : '',
              bekraftad: !!infoLarmBekraftad, visaKontroll: true, beskrivning: larmBeskr, onVisa: larmFlyTill,
              visning: larmVis, onVisaPlats: (i: number) => larmVisaPunkt(larmVal.alla[i], false),
              onAndra: efter(() => { setTraktOpen(true); }),
            } : {
              // Föraren (telefon/körvy): den närmaste larmplatsen, eller alla när positionen saknas.
              satt: larmVis.satt, koordinat: larmVis.koordinat,
              bekraftad: !!infoLarmBekraftad, visaKontroll: false, beskrivning: larmBeskr, onVisa: () => larmVisaPunkt(larmVal.vald, false),
              visning: larmVis, onVisaPlats: (i: number) => larmVisaPunkt(larmVal.alla[i], false),
            },
            vagdata: !maskinlage && !maskinSomParam && vagdataStatusKod ? {
              varde: vagdataVarde, misslyckad: vagdataStatusKod === 'misslyckad', onTryck: isAdminRiktig ? efter(() => { korOmVagdata(); }) : null,
            } : null,
          },
          om: {
            hela: forareTexter,
            planttext: [planttext, talKonflikt ? `Egen anteckning anger ${egnaTalStr}/ha — Vidas direktiv gäller` : null].filter(Boolean).join(' · ') || null,
            restriktioner: restr ?? [],
            markeringar: omMarkeringar,
            vidaOppna: (id: any) => vidaOppnaPerId.get(id),
            pos: gpsNuPos,
            miljo: [
              { id: 'hogstubbar', namn: 'Högstubbar', antal: hogstubbarVy.antal, krav: hogstubbarVy.krav, uppfyllt: hogstubbarVy.status === 'uppfyllt' },
              { id: 'evighetstrad', namn: 'Evighetsträd', antal: evighetstradVy.antal, krav: evighetstradVy.krav, uppfyllt: evighetstradVy.status === 'uppfyllt' },
            ],
            ytor: ovrigaYtor.map((y) => ({ nr: y.nr, typLabel: y.typLabel, text: y.vidaText || foersta(anteckningar[y.nyckel]?.text) || null,
              harLjud: (ytaMedia[y.nyckel] || []).some((mm: any) => mm.typ === 'audio'), harFoto: (ytaMedia[y.nyckel] || []).some((mm: any) => mm.typ === 'foto'), onOppna: y.open })),
            ikon: ikonFor,
            // Telefon: arket stängs och kartan flyger dit. Bred skärm: panelen ligger kvar och markeringen framhävs på kartan.
            onVisa: (m: any, lage: any) => {
              framhavdLageRef.current = lage;
              setFramhavdMarkering(framhavdFran(m));
              if (lage === 'ark') stang();
              const map = mapInstanceRef.current;
              if (!map) return;
              // Bred skärm: panelen täcker höger sida — kameran siktar på den synliga delen. Telefon: arket är stängt, hela kartan syns.
              const panelPx = lage === 'panel' ? infoPanelBredd + AVSTAND.s * 2 : 0;
              const bounds = framhavBounds(framhavdFran(m));
              if (bounds) {
                // Linje/yta: kameran rymmer HELA figuren.
                map.fitBounds(bounds, { padding: { top: AVSTAND.xxl * 3, bottom: AVSTAND.xxl * 3, left: AVSTAND.xxl * 2, right: AVSTAND.xxl * 2 + panelPx }, maxZoom: 18, duration: 800 });
              } else if (m.lat != null && m.lng != null) {
                map.flyTo({ center: [m.lng, m.lat], zoom: Math.max(map.getZoom(), 18), duration: 700, offset: [-panelPx / 2, 0] });
              }
            },
            onSlapp: (orsak: any) => slappFramhavningRef.current(orsak),
            onFoto: (src: any) => setFullscreenPhoto(src),
            framhavdId: framhavdMarkering?.id ?? null,
            brand: Number.isFinite(Number(valtObjekt.lat)) && Number.isFinite(Number(valtObjekt.lng)) && valtObjekt.lat != null && valtObjekt.lng != null ? { lat: Number(valtObjekt.lat), lng: Number(valtObjekt.lng) } : null,
            onBrand: efter(() => { setActiveCategory('brandrisk'); setMenuOpen(true); }),
            // "‹ Lista": Om trakten öppnas i samma typvy och på samma plats i listan som när objektet valdes.
            start: infoStartVy === 'om' ? omNavRef.current ?? undefined : undefined,
            onNav: (n: any) => { omNavRef.current = n; },
            // Typvyn öppen: alla av typen markeras och kameran rymmer dem — ovanför arket (telefon: halva höjden) eller vänster om panelen (bred skärm). null = typvyn stängd.
            onTyp: (ms: any, lage: any) => {
              if (!ms || ms.length === 0) { setFramhavdTyp(null); return; }
              const alla = ms.map((m: any) => framhavdFran(m));
              setFramhavdTyp(alla);
              const map = mapInstanceRef.current;
              if (!map) return;
              const arkPx = lage === 'ark' && typeof window !== 'undefined' ? Math.round(window.innerHeight * ARK_HOJD_ANDEL) : 0;
              const panelPx = lage === 'panel' ? infoPanelBredd + AVSTAND.s * 2 : 0;
              const bounds = framhavBounds(alla);
              if (bounds) map.fitBounds(bounds, { padding: { top: AVSTAND.xxl * 3, bottom: AVSTAND.xxl * 2 + arkPx, left: AVSTAND.xxl * 2, right: AVSTAND.xxl * 2 + panelPx }, maxZoom: 18, duration: 800 });
              else if (ms[0].lat != null && ms[0].lng != null) map.flyTo({ center: [ms[0].lng, ms[0].lat], zoom: Math.max(map.getZoom(), 18), duration: 700, offset: [-panelPx / 2, -arkPx / 2] });
            },
          },
          mer: {
            grupper: merIn.grupper,
            avsluta: merIn.avslutaObjekt ? () => { setVisarAvslutaConfirmation(true); stang(); } : null,
            // Avslutad av appen (objekt_status_ur_maskindata): planeraren kan säga "Inte klar – fortsätt" (RPC objekt_fortsatt).
            fortsatt: isAdminRiktig && objektListaVal && valtObjekt?.status === 'avslutat' && valtObjekt?.status_auto_skal ? {
              skal: String(valtObjekt.status_auto_skal),
              sparar: fortsattSparar,
              fel: fortsattFel,
              onTryck: async () => {
                setFortsattSparar(true); setFortsattFel(null);
                const { error } = await supabase.rpc('objekt_fortsatt', { p_objekt: valtObjekt.id });
                setFortsattSparar(false);
                if (error) { setFortsattFel('Kunde inte spara – försök igen'); return; }
                setValtObjekt((o: any) => (o && o.id === valtObjekt.id ? { ...o, status: 'pagaende', status_auto_skal: null, avslutad_timestamp: null } : o));
              },
            } : null,
            planerare: null,
          },
          karta: { markeringar: markers, vida: vidaSlagIFeatures(traktGeo?.features), roll: malbildRoll, hogar: (hogarFeaturesRef.current?.length ?? 0) > 0 },
          instruktioner: instruktionerAktiv ? { data: inst.paTrakten, onSett: inst.settOmraden } : null,
          // Riskbedömningen för föraren (maskinläget): raden "Risker på trakten" och listan med "Jag har läst".
          onRiskerForbered: () => { klarVyRef.current = { v: 'steg', flode: { typ: 'ett', steg: 'risker', till: 'kort' } }; },
          forarRisker: instruktionerAktiv && klarHook.lage === 'ok' ? {
            lista: forarRiskNu.risker, last: forarRiskNu.last,
            onLast: () => (forarRiskNu.underlag ? riskLast.kvittera(forarRiskNu.underlag, testlage?.maskinId ?? enhetMaskinId ?? null) : Promise.resolve(false)),
          } : null,
          // FÖRARENS ENKLA KORT (maskinläget): bara tre delar — namn och framsteg, "Det här gäller här" och en grupp rader längst ner (komponenten ObjektKortEnkel). Planeringsläget har det vanliga kortet.
          // ÖVERBLICKEN (maskinläget): "Hela trakten" — visas av sig själv första gången och via "Visa hela trakten" på kortet.
          oversikt: instruktionerAktiv ? (() => {
            // Kommentarerna på själva trakten (Vidas traktdelar, egna områden) gäller hela trakten — de står i "Det här ska du veta".
            const traktNycklar = [...new Set<string>(kk.rader.map((r: any) => r.yta_nyckel).filter((n: any) => n.startsWith('traktdel:') || n.startsWith('omrade:')))];
            const helaTrakten = traktNycklar.flatMap((n) => omKommentarer(n));
            const miljoRader = [
              { id: 'hogstubbar', antal: hogstubbarVy.antal, krav: hogstubbarVy.krav },
              { id: 'evighetstrad', antal: evighetstradVy.antal, krav: evighetstradVy.krav },
            ];
            const grot = grotRad(valtObjekt.grot ?? null, maskinSlag);
            const infor = [...inforJobbet(forarRader), ...(grot ? [{ id: 'grot', etikett: 'GROT', text: grot }] : [])];
            const nyaK = nyaKommentarer(oversiktSett, kk.rader.map((r: any) => ({ id: r.id, text: kommentarSigText(r) })));
            return {
              under: oversiktUnder(typTxt, certTyper(valtObjekt.cert), arealHaKort),
              vagar: vagarInfo,
              larm: { satt: larmVis.satt, koordinat: larmVis.koordinat, beskrivning: larmBeskr, onVisa: () => { stang(); larmVisaPunkt(larmVal.vald, true); }, visning: larmVis, onVisaPlats: (i: number) => { stang(); larmVisaPunkt(larmVal.alla[i], true); } },
              faror: faroLinjer,
              risker: forarRiskNu.risker,
              skydd: skyddadeOmraden(restr, !!(traktData as any)?.beraknad?.restriktionerAnalyseradAt),
              brand: Number.isFinite(Number(valtObjekt.lat)) && Number.isFinite(Number(valtObjekt.lng)) && valtObjekt.lat != null && valtObjekt.lng != null ? { lat: Number(valtObjekt.lat), lng: Number(valtObjekt.lng) } : null,
              onBrand: efter(() => { setActiveCategory('brandrisk'); setMenuOpen(true); }),
              cert: certRad(certTyper(valtObjekt.cert), miljoRader),
              certLage: certLage(valtObjekt.cert, certTyper(valtObjekt.cert)),
              malbildRoll,
              helaTrakten,
              infor,
              nya: nyaMarkeringar(oversiktSett, (markers as any[]).map((m) => ({ id: m.id, type: m.type ?? null, lineType: m.lineType ?? null, zoneType: m.zoneType ?? null, comment: m.comment ?? null, photoPath: m.photoPath ?? null })), kk.rader.map((r: any) => ({ id: r.id, nyckel: r.yta_nyckel, text: kommentarSigText(r) }))),
              nyaTexter: new Set([...(textNy(oversiktSett, vida) ? ['vida'] : []), ...nyaK]),
              last: oversiktLast,
              onLast: lasAlltOversikt,
              // En rad på kartan: listan stängs, kartan visar platsen och SAMMA kort som när man trycker på symbolen öppnas — med "‹ Lista" tillbaka.
              onOppna: (m: KartMarkering) => {
                setFaroVald(m.id);
                stang();
                setKorvyFollowPaused(true);
                setOversiktAter(true);
                const vidaOppna = vidaOppnaPerId.get(m.id);
                if (vidaOppna) vidaOppna();
                else {
                  const egen = (markers as any[]).find((x) => String(x.id) === m.id);
                  if (egen) setMarkerMenuOpen(egen.id);
                }
                // Platsen ska SYNAS bredvid kortet, inte bakom det (Martin 2026-11-05): mät kortet när det ritats och lägg platsen i den största fria biten.
                const flyg = () => {
                  const map = mapInstanceRef.current;
                  if (!map) return;
                  const kartRuta = map.getContainer().getBoundingClientRect();
                  const panel = document.querySelector('[data-testid="marker-kort"] > div, [data-testid="trakt-kort"] > div') as HTMLElement | null;
                  const p = friYtaPadding(kartRuta, panel ? panel.getBoundingClientRect() : null, AVSTAND.xxl, AVSTAND.xxl * 2.5);
                  const punkt = listaPunkt(m, traktGrans(traktGeo));
                  try {
                    if (punkt) map.easeTo({ center: [punkt.lng, punkt.lat], zoom: LISTA_ZOOM, padding: p, pitch: 0, duration: 800 });
                  } catch { /* kartan är borta */ }
                };
                requestAnimationFrame(() => requestAnimationFrame(flyg));
                // och den pulserar en stund så ögat hittar den
                if (m.lat != null && m.lng != null) {
                  if (ytaPulsTimerRef.current) clearTimeout(ytaPulsTimerRef.current);
                  const geometri = m.geometri && m.geometri.length > 1
                    ? (m.slag === 'zon' ? { type: 'Polygon' as const, coordinates: [m.geometri.map((q) => [q.lng, q.lat])] } : { type: 'LineString' as const, coordinates: m.geometri.map((q) => [q.lng, q.lat]) })
                    : { type: 'Point' as const, coordinates: [m.lng, m.lat] };
                  setYtaPuls({ id: `lista:${m.id}`, farg: FARG.text, geometri });
                  ytaPulsTimerRef.current = setTimeout(() => setYtaPuls(null), YTA_PULS_MS);
                }
              },
              onStang: () => { setKorvyFollowPaused(false); },
            };
          })() : null,
          enkel: instruktionerAktiv ? (() => {
            const rader = ytaRader(traktGeo?.features, inst.paTrakten);
            const framsteg = framstegRad({ typ: typTxt, arealHa: arealHaKort, klartHa: maskinSlag === 'skordare' && avverkat?.harSpar ? avverkat.ha : null });
            return {
              vagar: vagarInfo,
              namn: valtObjekt.namn,
              under: framsteg.text,
              andel: framsteg.andel,
              faror: faroLinjer,
              grot: grotRad(valtObjekt.grot ?? null, maskinSlag),
              tillForaren: forareTexter,
              brand: Number.isFinite(Number(valtObjekt.lat)) && Number.isFinite(Number(valtObjekt.lng)) && valtObjekt.lat != null && valtObjekt.lng != null ? { lat: Number(valtObjekt.lat), lng: Number(valtObjekt.lng) } : null,
              onBrand: efter(() => { setActiveCategory('brandrisk'); setMenuOpen(true); }),
              ytor: rader,
              // Tryck på en yta: kartan flyger dit (ytan i bild, lagom zoom) och ytan pulserar kort — samma puls som larmen. Telefon: ObjektInfo har fällt ner arket (halv höjd) så att kartan syns ovanför. Ytan borta → inget händer.
              onYta: (nyckel: string, lage: PlusLage) => {
                const map = mapInstanceRef.current;
                const geo = ytaGeo({ nyckel, features: traktGeo?.features, markers: markers as any[], svgToLatLon });
                const rad = rader.find((r) => r.nyckel === nyckel);
                if (!map || !geo) return;
                map.fitBounds(geo.bounds, {
                  padding: ytaKameraPadding(lage, { fonsterH: typeof window !== 'undefined' ? window.innerHeight : 800, panelBreddPx: infoPanelBredd + AVSTAND.s * 2, luft: AVSTAND.xxl * 2, toppLuft: AVSTAND.xxl * 3 }),
                  maxZoom: YTA_MAX_ZOOM, duration: 800,
                });
                if (ytaPulsTimerRef.current) clearTimeout(ytaPulsTimerRef.current);
                setYtaPuls({ id: `yta:${nyckel}`, farg: brickaFarg(rad?.grupp ?? 'ovrigt'), geometri: geo.geometri });
                ytaPulsTimerRef.current = setTimeout(() => setYtaPuls(null), YTA_PULS_MS);
              },
              knappar: kortKnappar({ roll: kortRoll, harKoordinat: objektListaVal && harKoordinat(valtObjekt), korvyAktiv: korvyActive, maskinSlag, utanSkotning: skotarLassAktiv, maskinlage: fårStartaKorvy({ maskinlage, maskinSom: maskinSomParam }) }),
              larm: forarLarm(false),
              dokument: harDok ? {
                antal: dokAntal,
                chips: (
                  <DokumentChips
                    traktdirektivUrl={valtObjekt.traktdirektiv_url} traktkartaUrl={valtObjekt.traktkarta_url}
                    traktkartor={Array.isArray(valtObjekt.traktkartor) ? valtObjekt.traktkartor : null}
                    oversiktskartaUrl={valtObjekt.oversiktskarta_url}
                    stamplingslangdUrl={valtObjekt.stamplingslangd_url} valtlappUrl={valtObjekt.valtlapp_url}
                    ovrigaDokument={Array.isArray(valtObjekt.ovriga_dokument) ? valtObjekt.ovriga_dokument : null}
                    typ={valtObjekt.typ}
                    onOppna={(s, titel) => setPdfDok({ url: s, titel })}
                  />
                ),
              } : null,
              vader: skotarKorvy ? <VaderLista dagar={skotarVader.dagar} laddar={skotarVader.laddar} idag={lokaltDatumStockholm(serverNu())} /> : undefined,
            };
          })() : null,
          klar: klarGaller ? {
            status: klarStatusKort,
            objektStatus: valtObjekt.status ?? '',
            klarSkickadAt: valtObjekt.klar_skickad_timestamp ?? null,
            faktaRad: [typTxt, valtObjekt.typ === 'slutavverkning' ? (valtObjekt.avtalsform || '') : (valtObjekt.atgard || ''), svTal(infoAreal || valtObjekt.areal, 2) ? `${svTal(infoAreal || valtObjekt.areal, 2)} ha` : '', volymTxt ? `${svTal(volymTxt, 0)} m³fub` : ''].filter(Boolean).join(' · '),
            startVy: klarVyRef.current ?? undefined,
            onVyAndrad: (v: any) => { klarVyRef.current = v; },
            vidaAvlagg: klarVidaAvlagg, vidaAvlaggBekraftat: klarVidaBekraftat, avlaggEgna: klarAvlaggAntal,
            onBekraftaVidaAvlagg: () => { void klarHook.spara({ vidaAvlagg: { nummer: klarVidaAvlagg, av: currentMedarbetare?.id ?? null, at: new Date().toISOString() } }); },
            onGranskaAvlagg: (efter: KlarVy) => { klarEfterRef.current = efter; setKlarGranskaAvlagg(true); stang(); },
            larmplats: {
              antal: klarLarmNycklar.length, bekraftat: klarLarmBekraftat,
              onGranska: (efter: KlarVy) => { klarEfterRef.current = efter; setKlarGranskaLarm(true); stang(); },
              onBekrafta: () => { void klarHook.spara({ larmplats: { nycklar: klarLarmNycklar, av: currentMedarbetare?.id ?? null, at: new Date().toISOString() } }); },
            },
            basvag: { texter: klarBasvagTexter, kravs: infoBasvagKravs, timmar: infoBasvagTimmar, sammanfattning: basvagSammanfattning(kartMarkeringar.filter(arBasvagMark).map((m) => m.langdM)) },
            barighet: infoBarighet, terrang: infoTerrang, skotningsavstand: infoSkotningsavstand,
            skordare: klarSkordare, skotare: klarSkotare,
            maskiner: { skordare: maskinAlt('skordare'), skotare: maskinAlt('skotare') },
            prognos: {
              volym: infoVolym, areal: infoAreal, medelstam: klarFalt.medelstam,
              skordare: maskinPrognos('skordare'), skotare: maskinPrognos('skotare'),
              godkandAv: klarFalt.prognosGodkand.av, godkandAt: klarFalt.prognosGodkand.at,
            },
            harDu: klarFalt.harDu, varningar: klarVarningar, avNamn: namnForId,
            ovrigt: {
              ved: infoMarkagareVed, vedText: vedSammanfattning(vedVisning),
              bandSkordare: infoSkordareBand, bandParSkordare: infoSkordareBandPar, bandSkotare: infoSkotareBand, bandParSkotare: infoSkotareBandPar,
              breddat: infoSkotareLastreder, konfiguration: infoSkotareKonfig, visaKonfiguration: infoSkotareMaskinId === 'A110148', risDirekt: infoSkotareRisDirekt, extraVagn: infoSkotareExtraVagn,
              trailerIn: infoTrailerIn, trailerKommentar: infoTransportKommentar, manuellFallning: infoSkordareManFall, manuellFallningText: infoSkordareManFallText,
            },
            ved: vedVisning,
            gamlaAnteckningar: gamlaTexter,
            datalage: klarHook.lage === 'ok' ? 'ok' : klarHook.lage === 'migrering-saknas' ? 'migrering-saknas' : 'lasfel',
            sparFel: klarFel ?? klarHook.sparFel,
            klarSparar,
            startMedVed: klarStartMedVed,
            onAndra: klarPatch,
            onHarDu: klarHarDu,
            onPlaceraAvlagg: () => { setKlarAterAvlagg(true); stang(); setSelectedSymbol('landing'); },
            onRitaBasvag: () => { setKlarAterBasvag(true); stang(); setDrawType('mainRoad'); setDrawFarg(valTillFarg(lasSenasteBasvagFarg())); setIsDrawMode(true); },
            onStammer: klarStammer,
            risker: {
              lista: riskLista, borttagna: borttagnaForslag(riskForslag, klarFalt.riskbedomning), godkand: riskGodkand,
              godkandText: klarFalt.riskbedomning.godkand ? [namnForId(klarFalt.riskbedomning.godkand.av), dagManad(klarFalt.riskbedomning.godkand.at)].filter(Boolean).join(' ') : null,
              lasta: riskLast.kvitton.filter((k: any) => k.underlag === riskUnderlag(riskLista)).map((k: any) => [namnForId(k.medarbetareId), dagManad(k.lastAt)].filter(Boolean).join(' ')),
              lastaFel: riskLast.lage === 'fel',
              onTaBort: (n: any) => { void klarHook.spara({ riskbedomning: n.startsWith('egen:') ? taBortEgen(klarFalt.riskbedomning, n.slice(5)) : taBortForslag(klarFalt.riskbedomning, n) }); },
              onAterstall: (n: any) => { void klarHook.spara({ riskbedomning: aterstallForslag(klarFalt.riskbedomning, n) }); },
              onAllvarlig: (n: any, ja: any) => { void klarHook.spara({ riskbedomning: sattAllvarlig(klarFalt.riskbedomning, n, ja) }); },
              onLaggTill: (risk: any, atgard: any) => {
                const ny = laggTillEgen(klarFalt.riskbedomning, (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()), risk, atgard);
                if (ny) void klarHook.spara({ riskbedomning: ny });
              },
              onStammer: () => { void klarHook.spara({ riskbedomning: godkannRisker(klarFalt.riskbedomning, riskLista, currentMedarbetare?.id ?? null, new Date().toISOString()) }); },
            },
            onVed: klarVed,
            onSattVedPaKartan: () => { setKlarStartMedVed(true); stang(); setSelectedSymbol('firewood'); },
            onKlarForMaskin: klarForMaskin,
            onFortsatter: stang,
          } : null,
        };
        }
        const op = objektInfoSenasteRef.current;
        return op ? <ObjektInfo oppen={infoOppen} startVy={infoStartVy} {...op} cert={certTyper(valtObjekt?.cert)} egenkontroll={egenkontrollInfo} /> : null;
}
