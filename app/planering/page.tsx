'use client'
import { useState, useRef, useEffect, useCallback, useMemo, useContext } from 'react'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { supabase } from '@/lib/supabase'
import { medAbortRetry } from '@/lib/supabaseRetry'
import { arPermanentDbFel, hamtaMedBackoff } from '@/lib/hamtning'
import { lasStruket, vaxlaStruken, giltigVidaText, type Struken } from '@/lib/vidaStruket'
import { LjudSpelare } from '@/components/LjudSpelare'
import { gpsGuardAccepts } from '@/lib/gps-guard'
import { avslutaMedPosition, medelAvSenaste } from '@/lib/gpsSparLinje'
import { OMRADE_SPAR, arYtSparning, slutRing as slutGpsRing, ytaSparId, ytaTypAv } from '@/lib/gpsSparYta'
import { YtaSparLista } from '@/components/planering/YtaSparLista'
import { type HyttsparRefs } from '@/lib/hyttsparSpara'
import { larmpunkterUr, valjLarmpunkt, larmVisning, POS_FARSK_MS, type Larmpunkt } from '@/lib/larmpunkter'
import { fragaOm, punktNyckel as larmPunktNyckel } from '@/lib/larmKontroll'
import { useLarmKontroll } from '@/lib/hooks/useLarmKontroll'
import { useGpsSaknasLang } from '@/lib/hooks/useGpsSaknasLang'
import { avslutaObjekt } from '@/lib/avslutaObjekt'
import DokumentChips, { harDokument } from '@/components/DokumentChips'
import ObjektValjare from './ObjektValjare'
import ObjektLista from '../../components/planering/ObjektLista'
import ObjektKartaTom from '../../components/planering/ObjektKartaTom'
import { useObjektPrickar } from '../../lib/hooks/useObjektPrickar'
import { ARK_HOJD_ANDEL, type KartPrickar } from '../../lib/objektKarta'
import { skapaLagerDoljare } from '../../lib/objektKartaDolj'
import { symbolTroskel, tillampaSymbolZoom, traktStorlekM } from '../../lib/symbolZoom'
import { flygTillObjekt, objektStartKamera, traktGrans } from '../../lib/objektFlyg'
import { useObjektFlyg } from '../../lib/hooks/useObjektFlyg'
import { usePlaneringsObjekt, type HamtaObjektSvar } from '../../lib/hooks/usePlaneringsObjekt'
import { rensaSenastePlanering } from '../../lib/senastePlanering'
import { anvandObjektLista, anvandObjektListaUtanObjekt } from '../../lib/objektVal'
import { startaNavigering, harKoordinat } from '../../lib/navigera'
import BrandriskPanel from './brandrisk-panel'
import { nivaFarg, nivaKort } from '@/lib/brandriskVy'
import ObjektInfo, { type ObjektInfoProps } from '../../components/planering/ObjektInfo'
import { AvvikelseFlode, type AvvikelseFlodeRef, type AvvikelsePos } from '../../components/planering/AvvikelseFlode'
import { AvvikelseKort } from '../../components/planering/AvvikelseKort'
import { useAvvikelser } from '../../lib/hooks/useAvvikelser'
import { forvalVidPos } from '../../lib/avvikelse'
import { AVVIKELSE_LAGER, ritaAvvikelser } from '../../lib/avvikelseKarta'
import { planerarRiskRad } from '../../components/planering/Risker'
import { type BesokPlanerareProps } from '../../components/besok/BesokPlanerare'
import { useBesokHytt } from '../../lib/hooks/useBesokHytt'
import { useHyttNotiser, useHyttNotiserPa } from '../../lib/hooks/useHyttNotiser'
import { farorUrLarm, omradeUrKort } from '../../lib/hytt/notiser'
import { HYTT_RING_M } from '../../lib/besok/konstanter'
import { arBasvag as arBasvagMark, svTal, objektRad, kortKnappar, faktaBrickor, extraBrickor, tillForaren, grotRad, framstegRad, sammanfattaMarkeringar, markeringsRad, byggMerGrupper, gpsNu, type KartMarkering, type MarkeringsSlag, type KortRoll, type OmKommentar } from '../../lib/objektKort'
import { arInstruktionsText } from '../../lib/instruktioner/instruktioner'
import PanelErrorBoundary from './panel-error-boundary'
import VolymPanel from './volym-panel'
import { useCurrentMedarbetare } from '@/lib/CurrentMedarbetareContext'
import { beraknaVolym, emptyResult, type VolymResultat } from '../../lib/skoglig-berakning'
import { beraknaKorbarhet, type KorbarhetsResultat } from '../../lib/korbarhet'
import { beraknaG15Forslag, forslagKalla, prestation, prestationVarning, skotarKlass, snittTypOrd, utfallUrRpc, type UtfallRad } from '../../lib/g15Forslag'
import { lasSkogKort, medLaser } from '../../lib/skogsdata/las'
import { lokaltDatumStockholm } from '../../lib/hyttspar'
import { installeraLagerOrdning, symbolSortKey, VAG_SORT_KEY } from '../../lib/lagerOrdning'
import { type TryckPunkt } from '../../lib/ritaPunkter'
import { STRAK_FARG, UTE_FARG } from '../../lib/sparStil'
import { delaKlart, delaUtanfor } from '../../lib/korsparKlart'
import { cachadeKorspar } from '../../lib/korspar'
import { serverNu } from '../../lib/serverKlocka'
import { INFO_STANDARD, infoVardenFranRad, infoRadFranVarden, andradeKolumner, parseSvNum, type InfoRad } from '../../lib/objektInfoSpar'
import { useKlarFalt } from '../../lib/hooks/useKlarFalt'
import {
  arUnderPlanering, avlaggText, vidaAvlaggFraga, berakna, forarSammanfattning, harDuVarningar, medStandardMaskin, standardMaskin, utforareLage, vidaBasvagFinns, vidaAvlaggUr, vidaAvlaggBekraftat, larmplatsBekraftat, larmplatsFraga, kvarChip, kvittoMedKvar, prognosUnderlag, sattHarDu, STATUS_PLANERAD, vedSammanfattning,
  type HarDuId, type HarDuSvarVarde, type KlarIndata, type PrognosIndata, type UtforareVal, type VedDetaljer,
} from '../../lib/klarTrakt'
import type { KlarPatch, KlarVy, MaskinPrognos } from '../../components/planering/KlarMedTrakten'
import { hamtaServerVersion, arNyVersion, laddaOmMedCacheBust, skaAutoUppdatera } from '../../lib/autoUppdatering'
import { skaEmittaHeading } from '../../lib/kompass'
import { klassaTraktFeature, byggTraktKort, valjMinstaYta, ytaNyckel, numreraObjekt, traktArealHa, type TraktKategori, type TraktKort } from '../../lib/traktGeometri'
import { startaPolygonRitning, type PolygonRitningHandle } from '../../lib/polygonRitning'
import { upsertVerifierat, raderaVerifierat, uppdateraVerifierat } from '../../lib/supabase-save'
import { delarSomText, kolumnerSomInteLandade, type AutosparDel } from '../../lib/autosparBaslinje'
import { avlaggAttSkriva, avlaggBaslinjeFran, avlaggFullRad, mergaAvlagg, type AvlaggBaslinje, type AvlaggDbRad } from '../../lib/avlaggSpar'
import { brandAttSkriva, brandKolumnerFranVarden, brandVardenFranRader, type BrandBaslinje } from '../../lib/brandSpar'
import { tmaAttSkriva, tmaBaslinjeFran, tmaVagKolumner, tmaVardenFranRader, type TmaBaslinje, type TmaDbRad } from '../../lib/tmaSpar'
import { useKorvyLarm } from '../../lib/hooks/useKorvyLarm'
import { useInstruktioner } from '../../lib/hooks/useInstruktioner'
import { instruktionBlockerad, larmHallerPlatsen, riskKortLedigt, vaderKortLedigt } from '../../lib/instruktioner/ordning'
import { useVaderHytt } from '../../lib/hooks/useVaderHytt'
import { type Puls } from '../../lib/larm/pulsKarta'
import { ytaRader } from '../../lib/ytaRader'
import { rensaVidaNamn, brickaFarg } from '../../lib/ytaNamn'
import { ytaGeo, ytaKameraPadding, YTA_PULS_MS, YTA_MAX_ZOOM } from '../../lib/ytaFlyg'
import { useFallning } from '../../lib/hooks/useFallning'
import { FALLNING_M } from '../../lib/larm/fallning'
import { byggRagang, fastighetsFall, gransVidTryck, gransRubrik, FASTIGHET_KORT_MENING, FASTIGHET_FALL_M, type RagangModell } from '../../lib/fastighetsgrans'
import { ragangKallor, ragangLager, lmGransLager, forstaVektorLagerId, TRAKTGRANS_BREDD, TRAKTGRANS_KANT_BREDD, TRAKTGRANS_KANT_FARG } from '../../lib/fastighetsgransKarta'
import { vidaEtikettPunkter } from '../../lib/ytaEtikett'
import { FARSKHET_GAMMAL_MIN, stampelSyns } from '../../lib/farskhet'
import { arEgetEko, farskhetGransMin, LIVE_SAMLA_MS } from '../../lib/markeringLive'
import { LarmAvstandContext } from '@/lib/larm/avstandSteg'
import { kopplaFlyttaMig, kopplaLangtryckFlytt } from '../../lib/testPosition'
import { type LarmFoto } from '../../components/planering/LarmKort'
import { GRIND_KORT_HOJD_PX } from '../../components/planering/InstruktionKort'
import { type Maskinroll } from '../../lib/malbilder'
import { VIDA_RAD_HOJD_PX } from '../../components/planering/VidaSaknasRad'
import { NYTT_RAD_HOJD_PX } from '../../components/planering/NyttFranRad'
import { useNyttFranPlaneraren } from '@/lib/hooks/useNyttFranPlaneraren'
import { andradAvNamn, markeringPlats as nyttMarkeringPlats, NYTT_KAMERA_PADDING, NYTT_PULS_MS, type NyttPost } from '../../lib/nyttFranPlaneraren'
import { useMaskinKonto } from '@/components/maskinkonto/MaskinKontoProvider'
import { MASKIN_SIDA } from '../../lib/maskinAdress';
import { vidaNycklar } from '../../lib/vidaNycklar'
import { useVidaLagerFel } from '../../lib/hooks/useVidaLagerFel'
import { useGrind } from '../../lib/hooks/useGrind'
import { GRIND_TYP, rensaGrindKod } from '../../lib/grind'
import { FARG_FARA, FARG_KULTUR, FARG_NATUR, FARG_STENMUR, GRUPPER, SYMBOL_GRUPP, gruppForLinje, SYMBOL_NAMN, gruppForSymbol, symbolFarg } from '../../lib/larm/grupper'
import TraktInfoKort from '../../components/planering/TraktInfoKort';
import MarkerMenyKort from '../../components/planering/MarkerMenyKort';
import { useKartkommentarer } from '../../lib/hooks/useKartkommentarer'
import { useVidaAvverkas } from '../../lib/hooks/useVidaAvverkas'
import { utanAvverkade } from '../../lib/vidaAvverkas'
import { kanAndraKommentar, kanRaderaKommentar, kommentarSigText, kortKommentarer, markerNyckel, viktigtPerNyckel } from '../../lib/kartkommentar'
import RaderaKommentarFraga from '../../components/planering/RaderaKommentarFraga'
import { raderingsVy } from '../../lib/markeringSkydd'
import ForaldralosaKommentarer from '../../components/planering/ForaldralosaKommentarer'
import { GLYF, GRUPP_FORKLARING, SYMBOL_ALIAS, LINJE_FORKLARING, MENY_KATEGORIER, UR_MENYN, linjeKort, vidaLinjeKort, traktKortBetydelse } from '../../lib/symboler'
import { SymbolGlyf, SymbolIkon } from '../../components/SymbolIkon'
import { vidaSlagIFeatures } from '../../lib/teckenforklaring';
import { BJORK_KANT_FARG, GALLRING_FARG, GROT_FARG, sortimentFarg } from '../../lib/tradslag';
import { TRAFF_RADIE_PX } from '../../lib/egenkontrollTryck';
import { FORBJUDNA_ZONTYPER, HANSYNSYTA_FILTER, OVRIGT_YTA_FILTER, OVRIGT_YTA_STIL, SNEDSTRECK_GRUPPER, VIDA_ETIKETT, YTA_ETIKETT, YTA_ETIKETT_STIL, YTA_ETIKETT_STORLEK, snedstreckBild, snedstreckId } from '@/lib/ytaStil';
import { arFara, fokusEtikettFilter } from '@/lib/fokusTrakt';
import { aktuellaRisker, allvarliga, aterstallForslag, borttagnaForslag, foreslaRisker, forarRisk, godkann as godkannRisker, laggTillEgen, riskLage, riskUnderlag, sattAllvarlig, taBortEgen, taBortForslag } from '@/lib/riskbedomning';
import { dagManad } from '@/lib/klarFormat';
import { useRiskLast } from '@/lib/hooks/useRiskLast';
import { arHansynsyta } from '@/lib/vidaYtaTyp';

import { slutRing, ringMitt, ringAvtryck } from '../../lib/ringEdit'
import { samlaVagvarningar } from '../../lib/tmaVagar'
import { utanDjupLasning } from '../../lib/kartaMarkor'
import { byggVagVy, byggVagSymbolElement, vagBandPaint, VAG_BAND_KALLA, VAG_BAND_LAGER } from '../../lib/vagRisk'
import { byggJusteradeDelar } from '../../lib/justeradGrans'
import { synkaJusteradGrans, raknaOmEfterGransandring } from '../../lib/justeradGransSynk'
import { byggTopologi, justeraDelar, ringar as topRingar, unikaHorn, unikaKanter, flyttaHorn as topFlytta, laggTillHorn as topLaggTill, taBortHorn as topTaBort, skjutInSteg, angraSteg, antalHorn, type Topologi } from '../../lib/traktTopologi'
import { kopplaHornRedigering } from '../../lib/hornRedigering'
import { valjKlickKategori, kategoriForLager, bastaKategoriFeatures, ALLA_KLICK_LAGER, type KlickKategori } from '../../lib/klickPrioritet'
import { vinnandeKategoriNara, narmasteTraff, ragangToleransM, stapelOrdning, stapelRang } from '../../lib/klickNara'
import { skaVisaInstallera, erStandalone } from '../../lib/installPrompt'
import { valjKorvyHeading } from '../../lib/korvyHeading'
import { TOM_KURS, kartRiktning, stegaKurs, type KursLage } from '../../lib/korvyKurs'
import { kompletteraNamn } from '../../lib/medarbetarNamn'
import { hamtaEnhetMaskin, sattEnhetMaskin, hyttsparMaskinId } from '../../lib/enhetMaskin'
import { raaLinjeLager, raaPunktLager } from '../../lib/raaStil'
import { KORVY_SKYDDSLAGER, skyddslagerSynligt } from '../../lib/korvySkyddslager'
import { useKartBasSynk } from '../../lib/hooks/useKartBasSynk'
import { useKartLagerVisning } from '../../lib/hooks/useKartLagerVisning'
import { KORVY_BASE_ZOOM, narhetsZoom } from '../../lib/korvyZoom'
import { useKorvyGrundzoom } from '../../lib/hooks/useKorvyGrundzoom'
import { useKorvyTjocklek, useKorvyKartlage } from '../../lib/hooks/useKorvyKartval'
import { TJOCKLEKAR } from '../../lib/korsparTjocklek'
import { KARTLAGEN, kartaBearing, type Kartlage } from '../../lib/korvyKartlage'
import { KartKompass } from '../../components/planering/KartKompass'
import { useKorvySkyddslager } from '../../lib/hooks/useKorvySkyddslager'
import { useKorvyKamera } from '../../lib/hooks/useKorvyKamera'
import { useGpsVakter, useKorvyStart } from '../../lib/hooks/useKorvyStart'
import { useMinikartaKoppling } from '../../lib/hooks/useMinikartaKoppling'
import { useKorvyLarmKarta } from '../../lib/hooks/useKorvyLarmKarta'
import { useKorvyIkonerOchWhitelist, useKorvySkyddDefer, usePlanSparLager, useKorvyLagerSynlighet, useKorvyEtiketter } from '../../lib/hooks/useKorvyKartlager'
import { useRitMatLage } from '../../lib/hooks/useRitMatLage'
import { useMarkeringHantering, useSymbolPlacering } from '../../lib/hooks/useMarkeringHantering'
import { useKorvyKlar } from '../../lib/hooks/useKorvyKlar'
import { dampadOpacitet, kanDampas } from '../../lib/korvyKlar'
import { tillampaTextRadie, aterstallTextRadie, textCirkelNyckel } from '../../lib/korvyText'
import { valjObjektForPosition, objektTraffPunkt, objektHuvudtyp, traktgransRingar, arTilldelad, type ObjektForVal } from '../../lib/objektPlats'
import { tolkaSparadPosition, MASKINPOS_NYCKEL, sparObjektGiltigt, valjPosObjekt, valjTilldelatObjekt, valjFlygPos } from '../../lib/maskinPosition'
import { hamtaSenasteSparStart, taForladdadSparStart, forladdaTraktGeo } from '../../lib/maskinPositionDb'
import { markeraStart } from '../../lib/maskinstartMatning'
import { installeraKameraLogg } from '../../lib/kameraLogg'
import { TRAKT_FYLL_OPACITET } from '../../lib/kartTona'
import { CentreraKnapp, CentreraZoomVal } from '../../components/planering/CentreraKnapp'
import { KorvyObjektPill, PILL_HOJD_PX } from '../../components/planering/KorvyObjektPill'
import { KorvyKvitto } from '../../components/planering/KorvyKvitto'
import { medUppladdatFoto } from '../../lib/borttagenKvitto'
import { VagFargForslag } from '../../components/planering/VagFargForslag'
import { KorvyNertillList, AVBRYT_KNAPP } from '../../components/planering/KorvyNertillList'
import { HogKort, m3Text, tagenEtikett } from '../../components/planering/HogKort'
import { useMaskinerNu } from '@/lib/hooks/useMaskinerNu'
import { NedfaldList } from '../../components/planering/NedfaldList'
import { SkordarForslag } from '../../components/planering/SkordarForslag'
import HyttNotiserKort from '../../components/planering/HyttNotiserKort'
import EnhetMaskinKort from '../../components/planering/EnhetMaskinKort'
import { maskinVal } from '../../lib/enhetMaskinKort'
import { hogarSynliga, vaxlaSkotarHogar } from '../../lib/skotarHogar'
import { PlusRad, type PlusPostVy, type HallSvar, type ArkData, type SymbolKategori, type RitaKort, type LagerRad, type LagerGrupp } from '../../components/planering/PlusRad'
import { INFO_PANEL_MASKIN_BREDD_PX, oversiktPanelBredd, PANEL_BREDD_PX, redigeringTillState, type FlikId, type PlusLage } from '../../lib/plusArk'
import { framhavBounds, framhavdFran, slappAtgard, type FramhavdMarkering, type SlappOrsak } from '../../lib/omTraktenFramhav'
import type { OmNav } from '../../components/planering/OmTrakten'
import { startaFramhavning, startaKartSlapp } from '../../lib/omTraktenFramhavKarta'
import { mittAvPunkter, omSammanfattning, punkterUrGeometri } from '../../lib/omTrakten'
import { lagerBild, tonadYta, linjeYta, sparYta, prickYta } from '../../lib/lagerForhandsbild'
import { hogPrickar, lasHogVisa, sparaHogVisa, HOG_VISA, HOG_PRICK_FARG, STRECK_BREDD_M, type HogVisa, type HogPrick, type HogMarkGrupp, type HogGrupp, hogNyckel, hogarIOmrade } from '../../lib/skotarHogarKvar'
import { useHogMarkeringar } from '../../lib/hooks/useHogMarkeringar'
import { certTyper } from '../../lib/certKrav'
import { byggEgenkontroll, type Roll as EkRoll } from '../../lib/vidaEgenkontroll'
import { useEgenkontrollVida } from '../../lib/hooks/useEgenkontrollVida'
import { egenkontrollRad } from '../../components/planering/EgenkontrollVida'
import { arCertifierat, miljoKrav, raknaMiljo, kravStatus, planMiljoRader, tolkaAreal, arAlltidPrick, PRICK_NAMN, PRICK_LAGER_ID, PRICK_DIAMETER_PX, PRICK_KANT_FARG, prickarSynliga } from '../../lib/miljokrav'
import { omradeVid, pillRaknare, type Omrade, type MiljoMarkering } from '../../lib/omradeFramsteg'
import { useProduktionSiffror } from '@/lib/hooks/useProduktionSiffror'
import { hamtaPlusRad, sparaPlusRad, tomtPlusRad, beraknaRad, noteraAnvandning, fastaPost, aterstallDocka, arDockPost, postNyckel, nyckelTillPost, RITA_NAMN, MAT_NAMN, MAX_FASTA, type PlusPost, type PlusRadState } from '../../lib/plusRad'
import { nyMarkering, angraMarkering, kanPlaceraPaPosition, placeringsFelText, KVITTO_MS } from '../../lib/snabbMarkering'
import { TELEFON_GPS, cirkelPolygon, osakerhetsText, samlaPosition, type SamlatResultat } from '../../lib/telefonGps'
import { pathMeters as geoPathMeters, ringAreaM2 as geoRingAreaM2, formatLength as geoFormatLength, formatArea as geoFormatArea, formatHa, figurEtikett } from '../../lib/geoMat'
import { basvagSammanfattning, basvagText, arBasvagFarg, BASVAG_FARG_UTTRYCK, BASVAG_UTAN_FARG, basvagFargHex, basvagLangdM, basvagNamn, basvagYta, lasSenasteBasvagFarg, sparaSenasteBasvagFarg, valTillFarg, type BasvagFarg, type BasvagVal } from '../../lib/basvag'
import { arVagTyp, BACKVAG_FORVALD_ANDE, BACKVAG_STRECK_FARGER } from '../../lib/backvag'
import { backvagIkonNamn, backvagStreckLager, ritaBackvagStreck, kraftledningLager, ritaStolpeIkon, KRAFTLEDNING_STOLPE_BILD, BASVAG_STRECK_DASH, BASVAG_STRECK_LAYOUT, VAG_KANT_FARG, arStickvag, NATURVARD_BREDD, NATURVARD_KANT_BREDD, dikeLager, DIKE, DIKE_PROV_CSS, LEGEND, ritaPilIkon } from '../../lib/kartstil'
import { LINJE_TRAFF_PX, narmasteLinje, linjeAtgard, VIDA_LINJE_TRAFFLAGER, EGNA_LINJER_TRAFFLAGER } from '../../lib/linjeTryck'
import { LinjeTypLista } from '../../components/planering/LinjeTypLista'
import { LANGTRYCK_MS, LANGTRYCK_RORELSE_PX } from '../../lib/langtryck'
import { ritaEtikett, etikettBildId, ETIKETT_PIXELRATIO } from '../../lib/figurEtikettBild'
import { FARG, FONT, DELFARG, TYP, RADIE, AVSTAND, IKON, TRAFFYTA, KNAPP, VIKT, underTopbar } from '../../lib/design/tokens'
import GlasStil from '../../components/design/GlasStil'
import { useGlasLage } from '../../lib/glasLage'
import { avgorMaskindatorStart, rollAvMaskintyp, implicitJa, arMaskinlage, visaForarlista } from '../../lib/maskindatorStart'
import { stegaAvstamning, NYTT_AVSTAMNINGSMINNE, type AvstamningsMinne } from '../../lib/objektAvstamning'
import { hamtaKandidatSvar, startaKandidatLaddning } from '../../lib/objektKandidater'
import { FRAGA_HOPPAD_NYCKEL, MENY_VALD_NYCKEL } from '../../lib/appStart'
import { valbaraMaskiner, rollForMaskin, startHinder, type RegisterStatus } from '../../lib/maskinFraga'
import { hamtaSenasteObjekt, sattSenasteObjekt, rensaSenasteObjekt } from '../../lib/senasteObjekt'
import { startCoverSynlig, startOverlaySynlig, startRadText } from '../../lib/maskinstart'
import { MaskinSomContext } from '../../lib/maskinSomContext'
import { beslutaMaskinSom, maskinSomFelText, VANTA_MAX_MS } from '../../lib/maskinSom'
import { StartSvartSkarm, MaskinSomFelSkarm, MaskinFelSkarm } from '../../components/maskin/StartSkarmar'
import { VilkenMaskinSkarm } from '../../components/maskin/VilkenMaskinSkarm'
import { typLabel } from '../../lib/objekt/typ'
import { hogRadie, hogHalvBild, HOG_HALV_BILD, HOG_HALV_RADIE_PX } from '../../lib/hogPrick'
import { useSkotarLass } from '../../lib/hooks/useSkotarLass'
import { useSkotarVader } from '../../lib/hooks/useSkotarVader'
import { hamtaPrognos, narmasteSteg } from '../../lib/smhi-prognos'
import { useKartlager } from '../../lib/hooks/useKartlager'
import { KARTLAGER_NAMN, arRitadKarta } from '../../lib/kartlager'
import { kartBasPaint } from '../../lib/kartBas'
import { useRitadKarta, ritadStatusText } from '../../lib/hooks/useRitadKarta'
import { useKartReglage } from '../../lib/hooks/useKartReglage'
import { styrkaFor } from '../../lib/kartReglage'
import { overlayReglage, bakgrundReglage } from '../../lib/lagerOpacitet'
import { korBredd, korFarg, korPunktLager, korPilAnimLager, korSkenLager, KOR_OPACITET, KOR_INTE_KLAR, KOR_PIL_ANIM_KALLA, KOR_PIL_BILD, KOR_PIL_FARG } from '../../lib/korordningKarta'
import { useKorordningKarta } from '../../lib/hooks/useKorordningKarta'
import { useKorvySparRitning, useKorvySparBas, useAndrasSpar } from '../../lib/hooks/useKorvySpar'
import { foreslaVagFarg, harVagForslag, forslagFargPerVag, tillampaVagForslag, VAGSYMBOL_SPOKE_OPACITET } from '../../lib/vagSymbolFarg'
import { TRAD_TYP, TRAD_KALLA, TRAD_BILD, TRAD_BILD_VALD, TRAD_BILD_MATT, arGammalFallpil, ritaTradBild, tradLager, tradData, foreslaTrad, vinkelFranPunkt } from '../../lib/fallTrad'
import { useTvaTryck } from '../../lib/hooks/useTvaTryck'
import { TVATRYCK_KALLA, tvaTryckData, tvaTryckLager, type TvaStart } from '../../lib/tvaTryck'
import { installeraRitlageSparr, tillatIRitlage } from '../../lib/ritlageSparr'
import { useLinjeRedigering, laggLinjeRedigeringLager } from '../../lib/hooks/useLinjeRedigering'
import { LinjeRedList, type RedVal } from '../../components/planering/LinjeRedList'
import { KORUPP_TYP, KORUPP_SPETS_BILD, KORUPP_SPETS_MATT, KORUPP_KANT_LAGER, korUppLager, ritaSpetsBild, nyKorUpp, korUppText, type KorUppPos, type Skal, type SnappVag } from '../../lib/korUpp'
import { korVagUr, tryckPaVag, borjaOm, medKor, foreslaOrdning, ordnade, type KorVag, type KorPatchar, type LngLat as KorLngLat } from '../../lib/korordning'
import { KorordningPanel, type KorRad } from '../../components/planering/KorordningPanel'
import { UTANFOR_TON_FARG, UTANFOR_TON_OPACITET } from '../../lib/traktTon'
import { PLANSPAR_LAGER, planSparPa, vaxlaPlanSpar } from '../../lib/planSparLager'
import { KLART_FARG, KLART_YTA_KANT_BREDD, KLART_YTA_KANT_OPACITET, KLART_KALLA, KLART_KANT_LAGER, INGA_YTOR, skotadeYtor } from '../../lib/kartKlart'
import { egnaNummer } from '../../lib/skotarLass/avlagg'
import { useAvlaggKarta } from '../../lib/hooks/useAvlaggKarta'
import type { VagLinje } from '../../lib/skotarLass/spar'
import type { Lass } from '../../lib/skotarLass/typer'
import { lasLassServer } from '../../lib/skotarLass/lasServer'
import { kalUtPunkt, nastaTestAvlagg } from '../../lib/skotarLass/testStall'
import { MorgonKortVy, VaderLista } from '../../components/planering/skotar/VaderMorgon'
import { type HyttsparCtx } from '../../lib/hyttsparNyckel'
import { skapaJobb, narmasteVirkesobjekt, ytaKontextIds, avstandText as startaJobbAvstandText } from '../../lib/startaJobb'
import { lasBesked } from '../../lib/startaJobbOverlamning'
import IngetObjektKort, { type IngetObjektVal } from '../../components/planering/IngetObjektKort'
import MenyRubrik from '../../components/planering/MenyRubrik'
import { startaGpsKalla, hamtaEnGpsFix, senasteGiltigaGpsFix, sattFastGpsPosition, valjSerialPort, sattBaudValOchStartaOm, formateraFordrojning, harWebSerial, serialGpsVald, glomSerialGps, FIX_MAX_ALDER_MS, type GpsKallaHandle, type GpsFix, senasteTelefonFixar } from '../../lib/gpsKalla'
import { BAUDRATER, hamtaBaudVal, hamtaHittadBaud, effektivBaud, type BaudVal } from '../../lib/gpsBaud'
import { useMapLayers } from '@/lib/hooks/useMapLayers'
import { wmsLayerGroups, wmsLayers, LAGER_UTAN_RAD, lagerUtanDubbletter } from '@/lib/mapLayers'
import { lagerMaxZoom } from '@/lib/lagerRutor'
import { fartPa } from '@/lib/fart/fartMatare'
import { mt, rakna, tid } from '@/lib/fart/matt'
import { skapaGpsLive } from '@/lib/gpsLive'
import { KorvyKortOverst, KorvyKortStapel } from '@/components/maskin/KorvyKort'
import { KorvyLass } from '@/components/maskin/KorvyLass'
import { KorvyProduktionArk, KorvyMassaArk } from '@/components/maskin/KorvyArk'
import { nyttTakt, stegaTakt, spolaTakt, hamtaTaktKonfig } from '@/lib/gpsTakt'
import { useGpsAvledd, useGpsEffekt } from '@/lib/hooks/useGpsLive'
import { useHyttsparLogg, useHyttsparAckumulering } from '@/lib/hooks/useHyttsparLogg'
import { useAvverkadAreal } from '@/lib/hooks/useAvverkadAreal'
import { useMattVaxer } from '@/lib/hooks/useMattVaxer'
import { FartMatare } from '@/components/planering/FartMatare'
import { SnitselPanel } from '@/components/planering/SnitselPanel'
import { SNITSEL_FOLJ_PAUS_MS, SNITSEL_ZOOM } from '@/lib/snitselPanel'
import { byggBand, kantAvstand, mittAvstand, STICKVAG_BREDD_M, type Band } from '@/lib/snitselBand'
import { markerIconDefs, getIconDef, loadMarkerImageForMaplibre, loadMarkerCanvas, canvasToMapLibreImage } from '@/lib/marker-icons'
import { RAA_BILDER, ritaRaaIkon } from '../../lib/raaIkon'
import { ZONE_COLORS } from '@/lib/zone-colors'
import { draAvSparatSortiment } from '@/lib/skotat'
import { harFoto, komprimeraMarkeringFoto } from '@/lib/markeringFoto'
import { narStyrka } from '../../lib/narStyrka'
import { friYtaPadding, listaPunkt, LISTA_ZOOM } from '../../lib/kortFriYta'
import { FARONR_KALLA, faroNrData, faroNrLager, faroPunkter, type FaroPunkt } from '../../lib/faroNummer'
import { signaturer, lasSett, sparaSett, behoverVisas, baraEgetNytt, nyaMarkeringar, nyaKommentarer, textNy, inforJobbet, oversiktUnder, oversiktUnderlag, harLastOversikt, certRad, certLage, skyddadeOmraden } from '../../lib/traktOversikt'
import { kommentarTecken, laggTillTeckenBilder, teckenHornLager, teckenFriLager, teckenTraffLager, teckenPunkter, TECKEN_KALLA, TECKEN_TRAFF_LAGERLISTA, TRAFF_RADIE_MED_KOMMENTAR_PX } from '../../lib/kommentarTecken'
import { FOTO_UPPE_EVENT, laggFotoIKo, prenumereraFotoKo, tomFotoForMarkering, vantandeFotoNycklar, type FotoUppeDetail } from '@/lib/markeringFotoKo'
import { fotoNyckel } from '@/lib/fotoKo'
import { prenumereraMarkeringSynk, antalVantandeMarkeringar, skickaVantandeForst, vantandeMarkeringar } from '@/lib/markeringSynkKo'
import { useMarkeringarSynk } from '@/lib/hooks/useMarkeringarSynk'
import type { ServerRad } from '@/lib/markeringSynk'
import MarkeringFoto from './MarkeringFoto'
import MaskinLada from '@/components/maskin/MaskinLada'
import { useMaskinLada } from '@/lib/hooks/useMaskinLada'
import { createPortal } from 'react-dom'
import { MiniRad, MiniVarning, MiniStorVy, MiniIngenPosition, MiniLarm, MINI_LARM_RAD_HOJD } from '../../components/minikarta/MiniDelar'
import { LarmRam } from '../../components/planering/LarmRam'
import { HuggareIKorvyn } from '../../components/maskin/HuggareIKorvyn'
import { larmRamFarg } from '../../lib/larm/ram'
import type { MatDok } from '../../lib/larm/synlighet'
import booleanPointInPolygon from '@turf/boolean-point-in-polygon'
import { point as turfPoint, polygon as turfPolygon } from '@turf/helpers'
import { KARTRUTA_MALL, traktBbox, punktBbox } from '@/lib/kartNedladdning'
import { flygfotoMall } from '@/lib/flygfotoRuta'
import { useLaddaNerTrakt } from '@/lib/hooks/useLaddaNerTrakt'
import { useBakgrundsNedladdning } from '@/lib/hooks/useBakgrundsNedladdning'
import { useMassaLangd } from '@/lib/hooks/useMassaLangd'
import { arGallringsskordare, meterText, pillEtikett, pillVarde, valjJag } from '@/lib/massaLangd'
import { ZONE_LAGER } from '../../lib/karta/zonLager'
import { openExternal } from '../../lib/karta/extern'
import { FALLNINGSRADIE_M, KORVY_FARO_TYPER, KORVY_DOT_PAD_FRAC, KORVY_OVERSIKT_ZOOM, TESTBANNER_HOJD_PX } from '../../lib/karta/korvyKonstanter'
import { isIOSStandalonePWA, haversineM } from '../../lib/karta/hjalpare'
import { harXY } from '../../lib/karta/typer'
import { laggTillKartaGrund } from '../../lib/karta/kartaGrund'
import { byggKartaStil } from '../../lib/karta/kartaStil'
import { kopplaRitPekare } from '../../lib/karta/ritPekare'
import { arPolygonRitning, nyGransOmrade, nyLinje, nyZon, skapaRitAvslut, tomRitForhandsvisning, uppdateraRitForhandsvisning } from '../../lib/karta/ritning'
import { skapaRitKlick } from '../../lib/karta/ritKlick'
import { markersLayerSpec, markersPrickSpec, markersHitSpec, markersKorvyLabelSpec } from '../../lib/karta/markorLager'
import { MERGE_ANDPUNKT_M } from '../../lib/karta/linjer'
import { vinnandeKategoriForKarta } from '../../lib/karta/klickKarta'
import { BLOTT_ORD_FRAN_ZOOM } from '../../lib/karta/hogLager'
import { laggTillImmersionLager } from '../../lib/karta/immersionLager'

import type { Point, RoadCheckResult, Marker, MedXY, DeviceOrientationMedTillstand } from '../../lib/karta/typer'


const DynamicMapLibre = dynamic(() => import('@/components/MapLibreMap'), { ssr: false })
// In-app PDF-läsvy (dokument öppnas INNE i appen, ej window.open). pdfjs laddas
// lazy inuti komponenten — inget av detta drar in i planeringsvyns startbundle.
const PdfLasare = dynamic(() => import('./PdfLasare'), { ssr: false })

// Körvy-synhåll: i körvyn visas symboler/faror inom detta avstånd från FÖRAREN (GPS), inte
// från trakt-centrum. Robust mot trakter med skevt/saknat centrum — svgToLatLon(symbol) och
// GPS jämförs som två VERKLIGA positioner. Generöst tilltaget; vid zoom 18 syns ändå bara ett
// par hundra meter.
//
// Det gamla from-center-outlierfiltret (isOutlierPoint / filterMarkerOutliers, >1000 SVG-units
// från objekt-centrum) är BORTTAGET. Prod-datan visade att varje "outlier" var en LEGITIM
// symbol på en trakt med felplacerat/saknat centrum (t.ex. Akelius; Stefan vars trakt-lat/lng
// är NULL) — det fanns aldrig äkta skräp att fånga, bara legitimt att gömma. Ett filter som
// bara gömmer legitimt och aldrig fångar skräp ska bort, inte tunas om till ett nytt magiskt
// tal (att gissa en tröskel var hela buggen). Äkta skräp fångas hellre av from-driver-synhållet.

// Kurerade skyddslager som LYSER alltid i körvyns tysta stil (tvingas synliga, oavsett förarens
// overlay-toggle). Övriga WMS hålls AV → ren tyst vy. overlayId = wms-layer-<id> utan prefix.
// OBS: 'fornlamningar' UTELÄMNAT med flit — RAÄ:s lämnings-WMS är ~1,7M punkter över hela
// Sverige → röd blanket = brus (bytte OpenTopoMap-brus mot fornlämnings-brus). De fornlämningar
// som spelar roll (nära) är redan utsatta som EGNA symboler (glöder nära + panelen varnar).
// Framtida C-steg: ladda RAÄ-punkter för traktens bbox som VEKTOR, klippt till trakt + from-driver.
// De sju skyddslagen och förarens val att släcka dem bor i lib/korvySkyddslager.ts (inte längre tvingade synliga här).

// === HYTTSPÅR-STIL (delad av körvy OCH planeringsvyn) bor i lib/sparStil.ts ===
// Bredd per zoom, ljus casing, absoluta rollfärger — och SKÖRDARENS linje: jämn ~3 px, full färg, alla dagar (skotaren följer stråken).

import type { ChecklistItem, TmaRoadHit, TmaCheckResult, SmhiWeather, TraktAnalysisHit, TraktAnalysisResult, TraktData, PrognosSettings, ManuellPrognos, DimMaskin } from '../../lib/karta/objektTyper'
import { ROLL_MASKINTYP, maskinAktiv, maskinKlararTyp, maskinModell } from '../../lib/karta/maskinHjalp'
import { kortSortiment } from '../../lib/karta/sortimentNamn'
import { hamtaPlaneringsObjekt } from '../../lib/karta/objektHamta'
import { useTraktGeometri } from '../../lib/hooks/useTraktGeometri'
import { useProduktionshogar } from '../../lib/hooks/useProduktionshogar'
import { useLinjeSynk, useBasvagNumrering, useZonGransSynk, useMarkorSynk, usePilSynk, useTradKorUppSynk } from '../../lib/hooks/useKartSynk'

export default function PlannerPage() {
  rakna('react');   // H8-mätningen (lib/fart/matt): hur många gånger sidan (körvyn) renderas per minut. No-op tills minikartans fönster öppnats.
  // === OBJEKTVAL ===
  const [valtObjekt, setValtObjekt] = useState<any>(null);
  const [fortsattSparar, setFortsattSparar] = useState(false);   // "Inte klar – fortsätt" i Mer
  const [fortsattFel, setFortsattFel] = useState<string | null>(null);
  useEffect(() => { setFortsattFel(null); }, [valtObjekt?.id]);
  // Öppet dokument i in-app PDF-läsvyn (signerad url + titel), null = stängd
  const [pdfDok, setPdfDok] = useState<{ url: string; titel: string } | null>(null);
  // STEG 1: tilldelning av skördare/skotare + "Klar — skicka till förare"
  const [medarbetareLista, setMedarbetareLista] = useState<Array<{ id: string; namn: string; partner_user_id: string | null; roll: string | null }>>([]);

  // STEG 3/4: rollbaserad filtrering + "Starta körning"-pill + admin-växling
  const { medarbetare: currentMedarbetare, loading: medarbetareLaddar } = useCurrentMedarbetare();
  const maskinKonto = useMaskinKonto();   // vem som låst upp maskinen med "Vem är du?" (namnet på det man sparar: lib/nyttFranPlaneraren)
  const [startarKorning, setStartarKorning] = useState(false);
  const autoValjGjordRef = useRef(false);
  // AUTO-UPPDATERING: läs (och rensa) ev. sparat läge från en auto-omladdning SYNKRONT vid render, så
  // det hinner blockera förar-auto-välj (nedan) innan det plockar ett annat objekt. Engångs, < 5 min.
  const [pendingRestore] = useState<{ objektId: string; korvyActive: boolean; korvyForceRoll: 'skordare' | 'skotare' | null } | null>(() => {
    try {
      const raw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('planering_autoreload') : null;
      if (!raw) return null;
      sessionStorage.removeItem('planering_autoreload');
      const s = JSON.parse(raw);
      if (s?.objektId && typeof s.ts === 'number' && Date.now() - s.ts < 5 * 60 * 1000) {
        return { objektId: String(s.objektId), korvyActive: !!s.korvyActive, korvyForceRoll: s.korvyForceRoll ?? null };
      }
    } catch { /* */ }
    return null;
  });

  // STEG 4: admin-växling till "Visa som <förare>"-läge.
  // simuleradForareId är lokal state — försvinner vid reload (färskt läge per session).
  //
  // OBS audit-trail: en action ("Starta körning", "Klar") som admin utför i
  // "Visa som"-läge sätter samma timestamps som om föraren gjort det själv.
  // Ingen spårning av "admin agerade åt förare". Värt att överväga om vi
  // senare vill ha audit-trail (t.ex. ny kolumn last_action_by_user_id).
  const [simuleradForareId, setSimuleradForareId] = useState<string | null>(null);
  const simuleradForare = simuleradForareId
    ? medarbetareLista.find(m => m.id === simuleradForareId) ?? null
    : null;
  const effectiveMedarbetare = simuleradForare ?? currentMedarbetare;
  const isAdminRiktig = currentMedarbetare?.roll === 'admin';
  // Maskinkontot (roll 'maskin') är maskinen själv och behandlas som en förare här: aldrig planerarens verktyg.
  const isForare = effectiveMedarbetare?.roll === 'forare' || effectiveMedarbetare?.roll === 'maskin';
  const visarSomForare = simuleradForareId !== null;

  // STEG 6a-3: härled förarens roll PÅ DETTA OBJEKT genom att matcha
  // effectiveMedarbetare.id mot objektets tilldelningar. null = ej tilldelad
  // (admin/annan) → kvittering i läsläge för båda roller.
  const minRoll: 'skordare' | 'skotare' | null =
    effectiveMedarbetare?.id && valtObjekt
      ? (valtObjekt.assigned_skordare_user_id === effectiveMedarbetare.id ? 'skordare'
         : valtObjekt.assigned_skotare_user_id === effectiveMedarbetare.id ? 'skotare'
         : null)
      : null;

  const handleVaxlaVy = useCallback((forareId: string | null) => {
    setSimuleradForareId(forareId);
    setValtObjekt(null);               // släpp valt objekt så auto-välj kan hitta nytt
    autoValjGjordRef.current = false;  // tillåt auto-välj köra igen för ny "förare"
  }, []);


  // === STATE ===
  const [markers, setMarkers] = useState<Marker[]>([]);
  const [markersLoaded, setMarkersLoaded] = useState(false);
  // Markör-id:n som redan finns i DB (laddade + nya). Vaktas av spar-effekten längre ner så
  // en nyss utsatt markör persisteras direkt, och laddade markörer inte om-sparas i onödan.
  const persistedMarkerIdsRef = useRef<Set<string>>(new Set());
  // DIRTY-TRACKING (A): senast PERSISTERADE JSON per markör-id. Synken/flushen skriver BARA markörer
  // vars JSON skiljer sig från denna (lokalt ändrade/nya) — aldrig hela minnet blint. Så en markör som
  // raderats av någon annan (annan flik/enhet/DB) och bara ligger orörd i minnet återinsätts ALDRIG.
  const persistedSnapshotRef = useRef<Map<string, string>>(new Map());
  // BASVÄG-MERGE: fråga (systemet föreslår, föraren godkänner) när en nyss sparad basväg får en ändpunkt
  // nära en befintlig basvägs ändpunkt. `dualRisa` → blockera-kort istället (modellen rymmer en risaPath).
  const [mergePrompt, setMergePrompt] = useState<{ nyId: string | number; malId: string | number; malNummer?: number; nyEnd: 'start' | 'slut'; malEnd: 'start' | 'slut'; dualRisa: boolean } | null>(null);
  // APP-EGEN DIALOG — ersätter window.confirm()/alert() som blockeras TYST i inbäddade browsermiljöer
  // (bevisat 14/8: Numrera om-confirm syntes aldrig → tolkades som Avbryt; alert-felen kan tystas likadant).
  // Samma mönster som merge-kortet (#406), renderas alltid i DOM:en → miljön kan inte tysta det.
  //   bekräftelse: message + [Avbryt] [OK], onOk körs BARA på OK (backdrop/Avbryt = avbryt).
  //   besked/fel:  message + [OK], måste ses och stängas (fel kan aldrig tystas).
  const [appDialog, setAppDialog] = useState<{ message: string; okLabel: string; cancelLabel?: string; onOk?: () => void } | null>(null);
  const visaBekraftelse = (message: string, onOk: () => void) => setAppDialog({ message, okLabel: 'OK', cancelLabel: 'Avbryt', onOk });
  const visaBesked = (message: string) => setAppDialog({ message, okLabel: 'OK' });
  // Basvägs-id:n som redan prövats för merge. SEEDAS vid varje load/refetch med hela minnet → bara
  // sessions-NYA vägar (ritade/GPS efter load) prövas; laddade vägar frågar aldrig.
  const mergeCheckedIdsRef = useRef<Set<string>>(new Set());
  // Vilket objekt nuvarande `markers`-array faktiskt tillhör (sätts när load landar). Under
  // en LÅNGSAM laddning (dålig täckning i fält) hinner valtObjekt bytas medan `markers` ännu
  // är förra traktens — då gäller markersObjektIdRef ≠ valtObjekt.id och alla tre write-vägar
  // (create-effekt/synk/flush) bailar → förra traktens markörer skrivs ALDRIG till fel objekt.
  const markersObjektIdRef = useRef<string | undefined>(undefined);
  // Markeringar som väntar på att nå servern (lib/markeringSynk): lokalt sparade, skickas av kön. Visas som "N väntar".
  const [synkVantar, setSynkVantar] = useState(0);
  useEffect(() => {
    let avbruten = false;
    const las = () => { antalVantandeMarkeringar().then((n) => { if (!avbruten) setSynkVantar(n); }).catch(() => {}); };
    las();
    const av = prenumereraMarkeringSynk(las);
    return () => { avbruten = true; av(); };
  }, []);
  const [showSaveToast, setShowSaveToast] = useState(false);
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const selectedSymbolRef = useRef<string | null>(null);   // spegel för dörrvakten i kart-klickhanterarna (stale closure)
  selectedSymbolRef.current = selectedSymbol;
  const korvyFigurAktivRef = useRef(false);                 // Mät/Rita i körvyn pågår → symbolkort och långtryck ska inte störa
  const plusRadOppenRef = useRef(false);                    // plusdockan är öppen (speglas i render, se plusRadOppen)
  const placeraSymbolRef = useRef<((typ: string, lat: number, lon: number) => void) | null>(null);   // EN väg för all symbolplacering (se placeraSymbol)
  const [markerMenuOpen, setMarkerMenuOpen] = useState<string | number | null>(null);

  // === OM TRAKTEN: anteckningslista + ljud ===
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [newNoteText, setNewNoteText] = useState('');
  const [pendingNewNoteId, setPendingNewNoteId] = useState<string | null>(null);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [recordingNoteId, setRecordingNoteId] = useState<string | null>(null);
  const [recordingMarkerId, setRecordingMarkerId] = useState<string | number | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioTimeoutRef = useRef<any>(null);
  const recordingTimerRef = useRef<any>(null);

  // === SUPABASE SYNC ===
  const getMarkerTyp = (m: Marker): string => {
    if (m.isLine) return 'linje';
    if (m.isZone) return 'zon';
    if (m.isArrow) return 'pil';
    return 'symbol';
  };

  // Mellanlösning (ej full realtid): manuell/fokus-refetch + färskhets-stämpel. markersUppdateradAt
  // = tiden för senaste LYCKADE hämtning från DB → visas som "Uppdaterad HH:MM" så föraren aldrig
  // tror att gammalt är färskt. (Throttlingen av auto-refetch bor i useMarkeringarSynk.)
  const [markersUppdateradAt, setMarkersUppdateradAt] = useState<number | null>(null);
  const [markersUppdaterar, setMarkersUppdaterar] = useState(false);
  // Refetch får ALDRIG radera egna osparade edits (de ligger lokalt och sammanfogas — lib/markeringSynk) eller avbryta en pågående ritning.
  // sparPagarRef = en merge skriver just nu; upptagenRef = handen ritar/placerar (uppdateras av effekt nedan). Är något av dem sant → skjut upp.
  const sparPagarRef = useRef(false);
  const upptagenRef = useRef(false);
  const oppnaVidaMalRef = useRef<((nyckel: string, features: any[]) => boolean) | null>(null);   // öppnar kortet för en Vida-yta/linje/traktdel utifrån dess kommentarsnyckel (pratbubblan)
  const oppnaVidaLinjeRef = useRef<((props: any) => void) | null>(null);   // öppnar kortet för en tryckt Vida-linje (sätts av trakt-kort-effekten; används av linje-trycket)
  const [korLage, setKorLage] = useState(false);              // Körordning (planerare): tryck vägarna i den ordning de ska köras → 1, 2, 3
  const korLageRef = useRef(false);
  korLageRef.current = korLage;
  const [korForslagNej, setKorForslagNej] = useState(false);     // planeraren sa "Inte nu" till förslaget ur de gamla körriktningspilarna (gäller tills trakten byts)
  const [vagForslagNej, setVagForslagNej] = useState(false);     // "Inte nu" till förslaget vägsymboler → vägfärg (lib/vagSymbolFarg; gäller tills trakten byts)
  const [vagSpokeAktiv, setVagSpokeAktiv] = useState(false);     // förslaget står nertill just nu: vägarna ritas i föreslagen färg, symbolerna som spöken
  const ritlageSparrRef = useRef(false);                     // NÅGOT ritläge är på (rita, placera, pil, träd, mät …): all annan kart-tryckning är avstängd tills det är klart (lib/ritlageSparr)
  const ritlageRef = useRef(false);                          // Rita linje/Rita yta pågår (typ vald): ett tryck är en PUNKT — inget Vida-ytkort ska öppnas

  // Markeringar: lokalt först, kö mot servern, hämtning som sammanfogas med det som väntar (lib/hooks/useMarkeringarSynk — laddning, hämta om, spara, radera,
  // lokal sparning vid ändringar och flush). `saveMarkerToDb`/`deleteMarkerFromDb`/`refetchMarkers` behåller sina gamla namn för alla anropsställen.
  const nyttHamtadRef = useRef<(m: readonly any[], farsk: boolean) => void>(() => {});   // "Nytt från …": fylls av useNyttFranPlaneraren längre ner
  const { saveMarker: saveMarkerToDb, deleteMarker: deleteMarkerFromDb, refetch: refetchMarkers, laddarInte: markeringarLaddarInte } = useMarkeringarSynk<Marker>({
    objektId: valtObjekt?.id ? String(valtObjekt.id) : undefined,
    // Vem som sparar stämplas i det som skrivs (andradAv/andradAvNamn): personkonto → förnamn; maskinkonto → förarens förnamn om någon låst upp, annars maskinens namn.
    forfattare: () => currentMedarbetare ? {
      id: currentMedarbetare.id,
      namn: andradAvNamn({ upplastNamn: maskinKonto.upplast?.namn ?? null, konto: currentMedarbetare, maskinNamn: maskinModell(dimMaskiner.find((m) => m.maskin_id === (testlage?.maskinId ?? enhetMaskinId))) }),
    } : null,
    // Vem/vilken maskin/vilken vy raderingen görs från: raderingsloggen sparar det (lib/markeringSkydd, migration 20261206164154). Läses först när något raderas.
    raderingsKontext: () => ({
      vy: raderingsVy({ testlage: !!testlage, maskinlage, korvyActive, skotarKorvy }),
      maskin: testlage?.maskinId ?? enhetMaskinId ?? null,
    }),
    markers, markersLoaded, setMarkers, setMarkersLoaded, typAv: getMarkerTyp,
    // En auth-lås-abort (lib/supabaseRetry) tas om direkt; allt annat som felar KASTAR — hooken försöker då igen med växande väntetid tills raderna lästs
    // (lib/hamtning) och loggar felet. Förut: ett fel gav null, och trakten stod tom tills något annat råkade hämta om.
    hamtaServer: async (objektId) => {
      const { data, error } = await medAbortRetry(() => supabase.from('planering_markeringar').select('marker_id, data').eq('objekt_id', objektId));
      if (error) { console.error('Kunde inte hämta markeringar:', error); throw error; }
      return (data || []) as ServerRad[];
    },
    refs: { persistedIds: persistedMarkerIdsRef, persistedSnapshot: persistedSnapshotRef, mergeChecked: mergeCheckedIdsRef, objekt: markersObjektIdRef, sparPagar: sparPagarRef, upptagen: upptagenRef },
    setUppdaterar: setMarkersUppdaterar,
    onHamtad: ({ markers: laddade, farsk, efterRefetch }) => {
      nyttHamtadRef.current(laddade, farsk);   // "Nytt från …": nya/ändrade från andra jämförs mot baslinjen
      if (farsk) setMarkersUppdateradAt(Date.now());   // en sparad bild utan nät är inte "uppdaterad nu"
      // Avlägg-baslinjen följer med: annars ser avlägg-sparningen skillnaden mot det tidigare inflätade avlägg-innehållet som "ändrat".
      const oid = valtObjekt?.id;
      if (efterRefetch && oid && avlaggBasRef.current && avlaggBasRef.current.id === oid) avlaggBaslinjeFran(laddade.filter(m => m.isMarker && m.type === 'landing'), avlaggBasRef.current.bas);
    },
  });

  // PR B: ladda per-yta-anteckningar för objektet (tabell objekt_yta_anteckning). Fel/saknad tabell
  // (innan migrationen körts) eller RLS → tomt: kortet visar då bara Vida/SKS/RAÄ:s egen text.
  useEffect(() => {
    if (!valtObjekt?.id) { setAnteckningar({}); return; }
    let avbruten = false;
    (async () => {
      // GROT-jobb som hör till ett virkesobjekt visar OCKSÅ virkesobjektets ytanteckningar (ytorna kommer från dess traktgräns); jobbets egna vinner vid samma yta.
      const { data, error } = await supabase
        .from('objekt_yta_anteckning')
        .select('objekt_id, yta_nyckel, text, uppdaterad_at, skapad_av, medarbetare:skapad_av(namn)')
        .in('objekt_id', ytaKontextIds(valtObjekt));
      if (avbruten) return;
      if (error || !data) { setAnteckningar({}); return; }
      // Namnet på andras anteckningar (en förare och maskinen ser bara sin egen medarbetarrad) kompletteras som namn och inget mer.
      const rader = await kompletteraNamn(data as any[], (x) => x.skapad_av, (x) => (x.medarbetare as any)?.namn, (x, n) => ({ ...x, medarbetare: { namn: n } }));
      if (avbruten) return;
      const karta: Record<string, { text: string; namn: string | null; uppdaterad_at: string | null }> = {};
      const egenId = valtObjekt.id;
      for (const r of [...rader.filter((x) => x.objekt_id !== egenId), ...rader.filter((x) => x.objekt_id === egenId)]) {
        karta[r.yta_nyckel] = { text: r.text || '', namn: (r.medarbetare as any)?.namn ?? null, uppdaterad_at: r.uppdaterad_at ?? null };
      }
      setAnteckningar(karta);
    })();
    return () => { avbruten = true; };
  }, [valtObjekt?.id, (valtObjekt as any)?.hor_till_objekt_id]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Ladda per-yta-MEDIA för objektet (tabell objekt_yta_media). Grupperas per yta_nyckel i
  // skapelseordning. Fel/saknad tabell (innan migrationen körts) eller RLS → tomt (kortet visar
  // då bara text). Samma mönster som anteckningar-laddaren ovan.
  useEffect(() => {
    if (!valtObjekt?.id) { setYtaMedia({}); return; }
    let avbruten = false;
    (async () => {
      const { data, error } = await supabase
        .from('objekt_yta_media')
        .select('id, yta_nyckel, typ, url, text, skapad_at, skapad_av, medarbetare:skapad_av(namn)')
        .in('objekt_id', ytaKontextIds(valtObjekt))   // GROT-jobb: även virkesobjektets media
        .order('skapad_at', { ascending: true });
      if (avbruten) return;
      if (error || !data) { setYtaMedia({}); return; }
      const medRader = await kompletteraNamn(data as any[], (x) => x.skapad_av, (x) => (x.medarbetare as any)?.namn, (x, n) => ({ ...x, medarbetare: { namn: n } }));
      if (avbruten) return;
      const karta: Record<string, { id: string; typ: 'audio' | 'foto'; url: string; text: string | null; namn: string | null; skapad_at: string; skapad_av: string | null }[]> = {};
      for (const r of medRader) {
        (karta[r.yta_nyckel] ||= []).push({ id: r.id, typ: r.typ, url: r.url, text: r.text ?? null, namn: (r.medarbetare as any)?.namn ?? null, skapad_at: r.skapad_at, skapad_av: r.skapad_av ?? null });
      }
      setYtaMedia(karta);
    })();
    return () => { avbruten = true; };
  }, [valtObjekt?.id, (valtObjekt as any)?.hor_till_objekt_id]);   // eslint-disable-line react-hooks/exhaustive-deps

  // yta_nyckel → säker storage-path-del ('omrade:123' → 'omrade_123'; kolon m.m. är otryggt i URL/nyckel).
  const ytaNyckelPath = (nyckel: string) => nyckel.replace(/[^a-zA-Z0-9._-]/g, '_');

  // Ladda upp ett foto till bucketen 'ytfoto' (public) → publik URL. Samma mönster som
  // uploadAudioToStorage; markörernas base64-foton kopieras INTE (Martins beslut).
  const uploadFotoToStorage = useCallback(async (file: File, nyckel: string): Promise<string | null> => {
    if (!valtObjekt?.id) return null;
    const ext = (file.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
    const path = `yta/${valtObjekt.id}/${ytaNyckelPath(nyckel)}/${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('ytfoto').upload(path, file, { contentType: file.type, upsert: false });
    if (error) { console.error('[Ytfoto] Upload fel:', error); return null; }
    const { data: urlData } = supabase.storage.from('ytfoto').getPublicUrl(path);
    return urlData.publicUrl;
  }, [valtObjekt?.id]);

  // Ta bort en fil ur rätt bucket utifrån dess publika URL (audio → 'audio', foto → 'ytfoto').
  const raderaMediaFil = useCallback(async (url: string) => {
    if (!url || url.startsWith('data:')) return;
    try {
      const m = url.match(/\/object\/public\/(audio|ytfoto)\/(.+)$/) || url.match(/\/(audio|ytfoto)\/(.+)$/);
      if (!m) return;
      const bucket = m[1]; const path = decodeURIComponent(m[2]);
      const { error } = await supabase.storage.from(bucket).remove([path]);
      if (error) console.error('[Media] Delete fel:', error);
    } catch (err) { console.error('[Media] Delete fel:', err); }
  }, []);

  // Spara en media-rad (ljud/foto) för en yta. Verifierat (RLS-block/0 rader = fel). Lägger till i cachen.
  const sparaYtaMedia = useCallback(async (nyckel: string, typ: 'audio' | 'foto', url: string): Promise<boolean> => {
    if (!valtObjekt?.id || !nyckel || !url) return false;
    const res = await upsertVerifierat(supabase, 'objekt_yta_media', {
      objekt_id: valtObjekt.id, yta_nyckel: nyckel, typ, url,
      skapad_av: currentMedarbetare?.id ?? null,
    }, { select: 'id, skapad_at' });
    if (!res.ok) { setYtaMediaFel(res.fel); return false; }
    const rad = (res.rows as any[])[0];
    setYtaMedia(prev => ({ ...prev, [nyckel]: [ ...(prev[nyckel] || []), { id: rad.id, typ, url, text: null, namn: currentMedarbetare?.namn ?? null, skapad_at: rad.skapad_at, skapad_av: currentMedarbetare?.id ?? null } ] }));
    return true;
  }, [valtObjekt?.id, currentMedarbetare?.id, currentMedarbetare?.namn]);

  // Sätt/ändra bildtext på en media-rad (planerare). Verifierat update; tom text → null. Uppdaterar cachen.
  // Oförändrat-kollen görs av anroparen (mm.text finns i scope där) → ingen ytaMedia-läsning här (TDZ-fritt).
  const sparaYtaMediaText = useCallback(async (nyckel: string, mediaId: string, text: string) => {
    const rensad = text.trim();
    const nyText = rensad === '' ? null : rensad;
    const res = await uppdateraVerifierat(supabase, 'objekt_yta_media', { text: nyText }, { id: mediaId }, 'id');
    if (!res.ok) { setYtaMediaFel(res.fel); return; }
    setYtaMedia(prev => ({ ...prev, [nyckel]: (prev[nyckel] || []).map(m => m.id === mediaId ? { ...m, text: nyText } : m) }));
  }, []);

  // Ta bort en media-rad (rad + fil). Verifierat delete; filen städas ur bucketen.
  const raderaYtaMedia = useCallback(async (nyckel: string, rad: { id: string; url: string }) => {
    const res = await raderaVerifierat(supabase, 'objekt_yta_media', { id: rad.id });
    if (!res.ok) { setYtaMediaFel(res.fel); return; }
    raderaMediaFil(rad.url);
    setYtaMedia(prev => ({ ...prev, [nyckel]: (prev[nyckel] || []).filter(m => m.id !== rad.id) }));
  }, [raderaMediaFil]);

  // Städa ALL yt-data för en yta_nyckel (anteckning-text + alla media-rader + deras storage-filer).
  // Anropas när ytan försvinner (eget område raderas → nyckel 'omrade:<marker_id>'). 0 rader = inget att
  // städa = ok (många ytor saknar anteckning/media). Läser tillbaka filernas URL:er ur DB (inte state)
  // så filerna städas även om ytan aldrig öppnats i sessionen.
  const raderaYtaData = useCallback(async (nyckel: string) => {
    if (!valtObjekt?.id || !nyckel) return;
    try {
      // Media: hämta rader (för URL:erna) → radera filerna → radera raderna.
      const { data: mediaRader } = await supabase
        .from('objekt_yta_media').select('id, url').eq('objekt_id', valtObjekt.id).eq('yta_nyckel', nyckel);
      for (const r of (mediaRader || [])) await raderaMediaFil((r as any).url);
      if (mediaRader && mediaRader.length > 0) {
        const { error } = await supabase.from('objekt_yta_media').delete().eq('objekt_id', valtObjekt.id).eq('yta_nyckel', nyckel);
        if (error) console.error('[Yta-städ] media-radering:', error.message);
      }
      // Anteckning (text): radera raden om den finns.
      const { error: aErr } = await supabase.from('objekt_yta_anteckning').delete().eq('objekt_id', valtObjekt.id).eq('yta_nyckel', nyckel);
      if (aErr) console.error('[Yta-städ] anteckning-radering:', aErr.message);
    } catch (e) { console.error('[Yta-städ] undantag:', e); }
    // Lokal cache → kortet/listan speglar direkt.
    setYtaMedia(prev => { const n = { ...prev }; delete n[nyckel]; return n; });
    setAnteckningar(prev => { const n = { ...prev }; delete n[nyckel]; return n; });
  }, [valtObjekt?.id, raderaMediaFil]);

  // Dold foto-input (planeraren väljer/tar bild) → ladda upp till 'ytfoto' + spara media-rad.
  const handleYtaFotoCapture = useCallback(async (e: any) => {
    const file = e.target.files?.[0];
    const nyckel = pendingFotoNyckelRef.current;
    if (e.target) e.target.value = ''; // så samma bild kan väljas igen
    if (!file || !nyckel) return;
    setYtaMediaFel(null);
    setYtaMediaSparar(true);
    try {
      const url = await uploadFotoToStorage(file, nyckel);
      if (!url) { setYtaMediaFel('Kunde inte ladda upp fotot — försök igen.'); return; }
      await sparaYtaMedia(nyckel, 'foto', url);
    } finally {
      setYtaMediaSparar(false);
      pendingFotoNyckelRef.current = null;
    }
  }, [uploadFotoToStorage, sparaYtaMedia]);

  // PR B: spara/uppdatera (eller radera vid tom text) en anteckning. Verifierat sparande
  // (lib/supabase-save) — RLS-block eller 0 rader = fel, aldrig tyst "sparat".
  const sparaAnteckning = useCallback(async (nyckel: string, text: string): Promise<boolean> => {
    if (!valtObjekt?.id || !nyckel) return false;
    setAnteckningFel(null);
    setAnteckningSparar(true);
    const rensad = text.trim();
    try {
      if (rensad === '') {
        // Tom text → ta bort raden (om den fanns). Saknad rad är också "tomt" → behandla som ok.
        const res = await raderaVerifierat(supabase, 'objekt_yta_anteckning', { objekt_id: valtObjekt.id, yta_nyckel: nyckel });
        if (!res.ok && res.fel === 'Kunde inte ta bort — försök igen.') { setAnteckningFel(res.fel); return false; }
        setAnteckningar(prev => { const n = { ...prev }; delete n[nyckel]; return n; });
        setAnteckningSkrivlage(false);
        return true;
      }
      const res = await upsertVerifierat(supabase, 'objekt_yta_anteckning', {
        objekt_id: valtObjekt.id, yta_nyckel: nyckel, text: rensad,
        skapad_av: currentMedarbetare?.id ?? null, uppdaterad_at: new Date().toISOString(),
      }, { onConflict: 'objekt_id,yta_nyckel', select: '*' });
      if (!res.ok) { setAnteckningFel(res.fel); return false; }
      setAnteckningar(prev => ({ ...prev, [nyckel]: { text: rensad, namn: currentMedarbetare?.namn ?? null, uppdaterad_at: new Date().toISOString() } }));
      setAnteckningSkrivlage(false);
      return true;
    } finally {
      setAnteckningSparar(false);
    }
  }, [valtObjekt?.id, currentMedarbetare?.id, currentMedarbetare?.namn]);

  // Radera en justerad del: frågan "bara den här delen eller alla justerade delar (tillbaka till Vidas)?" visas i kortet när objektet har fler än en justerad del.
  const [raderaFraga, setRaderaFraga] = useState(false);
  // Stäng trakt-kortet + nollställ dess anteckning-/område-state.
  const stangTraktKort = () => {
    setRaderaFraga(false);
    setTraktInfo(null); setTraktKortNyckel(null); setTraktKortVida(null);
    setAnteckningSkrivlage(false); setAnteckningFel(null); setTraktKortSvepY(0);
  };
  // Öppna Vida-ytkortet (hänsyn/traktdel) programmatiskt — SAMMA bottom sheet som kartklicket ger.
  // Används av objektinfo-sheetens YTOR-lista. (Kartklicket har en egen kopia i map-effekten; egna
  // områden/boundary öppnas via oppnaGranskort.) anteckningsutkastet fylls ur ref → aldrig stale.
  const oppnaYtaKort = (kort: TraktKort, nyckel: string | null, vida: { key: string; synthId: string; ringLatLon: { lat: number; lon: number }[] } | null = null) => {
    featureClickedRef.current = true;
    setMarkerMenuOpen(null);
    setTraktInfo(kort);
    setTraktKortNyckel(nyckel);
    setTraktKortVida(vida);
    setAnteckningUtkast(nyckel ? (anteckningarRef.current[nyckel]?.text || '') : '');
    setAnteckningSkrivlage(false);
    setTraktKortSvepY(0);
  };
  // Öppna EGET OMRÅDE / traktgräns (boundary-markör) i SAMMA bottom sheet som Vida-bitarna — ett kort,
  // inte två. Kortet visar traktanalys + TMA + Beräkna volym + anteckning (objekt_yta_anteckning, yta_nyckel
  // 'omrade:<id>') PLUS markörens egna funktioner (redigera hörn/ändra nummer/radera) som rader längst ner.
  // Analys/TMA cachas per String(id) (samma nyckel som markörens effekter fyller) → synthId = String(id).
  const oppnaGranskort = (marker: any) => {
    if (!marker || !marker.isLine || marker.lineType !== 'boundary') return;
    const num = numreringRef.current;
    const nr = num.visaGransNummer ? num.gransNr.get(String(marker.id)) : null;
    const ringLatLon = (marker.path || []).map((p: any) => svgToLatLon(p.x, p.y));
    // fromVidaTd-kopia → undertext "Traktdel <nr>" (ärver Vida-bitens ursprung); annars eget område.
    let kalla = 'Kompersmåla Skog';
    let arvdaRader: { text: string }[] = [];
    if (marker.fromVidaTd) {
      const del = traktdelDelarRef.current.find((d: any) => d.partKey === String(marker.fromVidaTd));
      const trdel = del?.props?.TRDEL_NR_K != null ? String(del.props.TRDEL_NR_K).trim() : '';
      kalla = trdel ? `Traktdel ${trdel}` : 'Justerad traktgräns';
      const typ = del?.props?.FLBESKR != null ? String(del.props.FLBESKR).trim() : '';   // typen ärvs: samma rad som Vidas egen traktdel (t.ex. "Första gallring", "Föryngringsavverkning")
      if (typ) arvdaRader = [{ text: typ }];
    }
    const kort: TraktKort = {
      kategori: 'omrade', arealHa: null, rader: arvdaRader,
      rubrik: nr != null ? `Område ${nr}` : 'Traktgräns',   // titeln räknas live i kortet (följer numret vid ändring)
      kalla, nr: '', grupp: linjeKort('boundary').grupp, forklaring: linjeKort('boundary').forklaring,
    };
    const nyckel = 'omrade:' + marker.id;
    featureClickedRef.current = true;
    setMarkerMenuOpen(null);
    setTraktInfo(kort);
    setTraktKortNyckel(nyckel);
    setTraktKortVida({ key: String(marker.id), synthId: String(marker.id), ringLatLon, boundaryMarkerId: marker.id });
    setAnteckningUtkast(anteckningarRef.current[nyckel]?.text || '');
    setAnteckningSkrivlage(false);
    setTraktKortSvepY(0);
  };
  // "Justera gräns": kopiera ALLA Vida-traktdelar på objektet till egna redigerbara traktgränser (planering_markeringar, en markör per del), tagga var och en med sin fromVidaTd → Vida-delarna döljs,
  // och de vanliga effekterna kör om TMA + traktanalys på de nya markörerna. Bara planerare. Delar som delar gräns kopieras ihop (lib/traktTopologi: gemensamma hörn, förenklingen bevarar dem), så
  // grannens original aldrig ligger kvar längs samma gräns och glider isär när ett hörn flyttas. En del som redan har en justerad kopia (och dess hörn) behålls som den är — ingen data förloras.
  const justeraGrans = (key: string) => {
    const delar = traktdelDelarRef.current;
    if (!delar || delar.length === 0) return;
    const befintliga = (markersRef.current as any[]).filter((m: any) => m.isLine && m.lineType === 'boundary' && m.fromVidaTd && Array.isArray(m.path) && m.path.length >= 3);
    const kopiaAv = new Map<string, any>();
    for (const m of befintliga) kopiaAv.set(String(m.fromVidaTd), m);
    // Förenkla Vidas ringar (2 m, minst 4 hörn per del) med gemensamma hörn bevarade; redan justerade delar rörs inte (lib/traktTopologi justeraDelar).
    const f = justeraDelar(delar.map((d) => {
      const kopia = kopiaAv.get(d.partKey);
      return kopia
        ? { id: d.partKey, last: true, ring: kopia.path.map((p: any) => { const { lat, lon } = svgToLatLon(p.x, p.y); return [lon, lat] as [number, number]; }) }
        : { id: d.partKey, ring: d.ringLngLat as [number, number][] };
    }), 2, 4);
    const ringarUt = new Map(topRingar(f.t).map((r) => [r.id, r.ring]));
    const nya: any[] = [];
    const andrade = new Map<string, any>();
    const bas = Date.now();
    delar.forEach((d, i) => {
      const ring = ringarUt.get(d.partKey);
      if (!ring || ring.length < 3) return;
      const path = slutRing(ring).map(([lng, lat]) => latLonToSvg(lat, lng));
      const kopia = kopiaAv.get(d.partKey);
      if (kopia) { if (ringAvtryck(path) !== ringAvtryck(kopia.path)) andrade.set(String(kopia.id), { ...kopia, path }); return; }
      // fromVidaTd = delens partKey → kopian ÄRVER delens serienummer (numreraObjekt) och typ (Vidas åtgärd visas i kortet). Inget lagrat nummer.
      nya.push({ id: bas + i, isLine: true, lineType: 'boundary', path, fromVidaTd: d.partKey });
    });
    if (nya.length === 0 && andrade.size === 0) { visaHornKvitto('Alla delar är redan justerade', 'ok'); const m0 = kopiaAv.get(key); if (m0) { stangTraktKort(); oppnaGranskort(m0); } return; }
    visaHornKvitto(delar.length > 1
      ? (f.efter < f.fore ? `${delar.length} delar justerade · förenklade ${f.fore} → ${f.efter} hörn` : `${delar.length} delar justerade · ${f.fore} hörn`)
      : (f.efter < f.fore ? `Gränsen förenklad: ${f.fore} → ${f.efter} hörn` : `Gränsen har ${f.fore} hörn`), 'ok');
    saveToHistory([...markers]);
    setMarkers((prev: any[]) => [...prev.map((m: any) => andrade.get(String(m.id)) || m), ...nya]);
    for (const m of andrade.values()) saveMarkerToDb(m);
    for (const m of nya) saveMarkerToDb(m);
    stangTraktKort();
    const oppna = nya.find((m) => String(m.fromVidaTd) === key) || andrade.get(String(kopiaAv.get(key)?.id)) || kopiaAv.get(key) || nya[0];
    if (oppna) oppnaGranskort(oppna);   // öppna SAMMA yt-kort som Vida-bitarna för den justerade delen
  };
  // Redigera en boundary-markörs (eget område / traktgräns) nummer. Sätter m.nummer (lagras) → serien
  // uppdateras och kartsiffran + kortets titel följer med. Redigerbart utan kollision (serien hoppar upptagna).
  const redigeraGransNummer = (markerId: string | number, nyttNr: number) => {
    if (!Number.isFinite(nyttNr) || nyttNr < 1) return;
    const idStr = String(markerId);
    const m: any = markers.find((mm: any) => String(mm.id) === idStr);
    if (!m) return;
    const uppdaterad = { ...m, nummer: nyttNr };
    setMarkers((prev: any[]) => prev.map((mm: any) => String(mm.id) === idStr ? uppdaterad : mm));
    saveMarkerToDb(uppdaterad);
  };

  // Engångs-refetch av markörerna för aktuellt objekt (Uppdatera-knapp + fokus-retur). Till skillnad
  // från initial-laddningen: vid FEL BEHÅLLS nuvarande markörer (aldrig rensa bort förarens karta på
  // ett nät-hicka) och tidsstämpeln uppdateras EJ. Ersätter med DB-sanning vid lyckad hämtning.
  // Spegla "ritar/placerar just nu" i en ref → refetchMarkers ser alltid aktuellt läge utan att
  // ligga i deps (stale-closure-fritt när den retry:ar via timeout). SJÄLVA effekten ligger LÄNGRE
  // NER (efter isMeasuring-deklarationen) — dess deps (isDrawMode…measureAreaMode) deklareras först
  // ~rad 2030, så effekten måste placeras EFTER dem annars TDZ-krasch ("Cannot access before init").

  // Auto-refetch när appen kommer TILLBAKA i fokus (throttlad). Ingen öppen uppkoppling — bara en
  // query när föraren tar upp telefonen igen. Flush-vid-hidden (nedan) sparar egna edits före byte.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') refetchMarkers(false); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refetchMarkers]);

  // Tick var 30:e sek → färskhets-stämpeln re-evalueras (gul när gammal) utan användarinteraktion.
  const [farskhetTick, setFarskhetTick] = useState(0);
  useEffect(() => {
    if (!valtObjekt?.id) return;
    const iv = setInterval(() => setFarskhetTick(t => t + 1), 30000);
    return () => clearInterval(iv);
  }, [valtObjekt?.id]);
  // Gammal data hämtas om av sig själv medan sidan syns (som Mail) — stämpeln på kartan visas bara när det inte lyckas.
  useEffect(() => {
    if (!valtObjekt?.id || markersUppdateradAt == null || document.visibilityState !== 'visible') return;
    // I maskinen är gränsen en minut (lib/markeringLive): reserven när realtime inte når fram. `maskinlage` deklareras längre ner – effekten körs efter hela renderingen.
    if ((Date.now() - markersUppdateradAt) / 60000 >= farskhetGransMin(maskinlage, FARSKHET_GAMMAL_MIN)) refetchMarkers(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [farskhetTick]);

  // Numrera om: UPDATE-only av en befintlig rads data (ALDRIG upsert). En UPDATE på ett borttaget
  // marker_id träffar 0 rader → kan omöjligt återuppliva en raderad väg. Stänger kapplöpningen
  // (renumber som råkar läsa en stale rad kan ändå inte inserta tillbaka den).
  const updateMarkerDataInDb = useCallback(async (marker: Marker) => {
    if (!valtObjekt?.id) return;
    const { error } = await supabase
      .from('planering_markeringar')
      .update({ data: marker })
      .eq('objekt_id', valtObjekt.id)
      .eq('marker_id', String(marker.id));
    if (error) console.error('Numrera om (update) fel:', error);
  }, [valtObjekt?.id]);

  // === B: realtime DELETE på planering_markeringar → propagera raderingen till öppna sessioner ===
  // Stänger fönstret där en radering i annan flik/enhet/DB annars aldrig når en öppen session.
  // OBS (bevisat med probe): realtime DELETE-payloaden bär BARA serial-PK:n `id` — INTE marker_id/
  // objekt_id, ÄVEN med REPLICA IDENTITY FULL (realtime levererar bara PK i `old`). Därför går det
  // varken att server-filtrera på objekt_id eller mappa payloaden till en marker_id. Vi använder
  // #372-mönstret: OFILTRERAD DELETE-lyssnare → refetcha objektet (throttlad 5 s, skjuts upp om
  // osparat) → DB-sanningen släpper den raderade markören ur minnet. Med A (dirty-only) kan den
  // dessutom aldrig skrivas tillbaka i mellantiden.
  useEffect(() => {
    if (!valtObjekt?.id) return;
    // NYA OCH ÄNDRADE markeringar (lib/markeringLive, Martin 2026-11-13): INSERT/UPDATE bär hela raden, så de filtreras på objektet hos servern.
    // En skur samlas till EN hämtning (tvingad: den vanliga 5 s-spärren skulle annars tappa en symbol som kom strax efter en hämtning).
    // Mitt eget eko (samma markering, samma ändringstid i minnet) hämtar ingenting.
    let samla: ReturnType<typeof setTimeout> | null = null;
    const nyEllerAndrad = (payload: { new?: unknown }) => {
      if (arEgetEko(payload?.new, markersRef.current as any[])) return;
      if (samla) clearTimeout(samla);
      samla = setTimeout(() => { samla = null; refetchMarkers(true); }, LIVE_SAMLA_MS);   // vakt: nyEllerAndrad
    };
    const filter = 'objekt_id=eq.' + valtObjekt.id;
    const channel = supabase.channel('markers-delete-' + valtObjekt.id)
      // En borttagning går samma väg (samlad, tvingad): med den vanliga 5 s-spärren tappades en borttagning som kom strax efter en hämtning
      // – symbolen satt kvar på den andra skärmen (Martin 2026-11-13).
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'planering_markeringar' }, () => {
        if (samla) clearTimeout(samla);
        samla = setTimeout(() => { samla = null; refetchMarkers(true); }, LIVE_SAMLA_MS);
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'planering_markeringar', filter }, nyEllerAndrad)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'planering_markeringar', filter }, nyEllerAndrad)
      .subscribe();
    return () => { if (samla) clearTimeout(samla); supabase.removeChannel(channel); };
  }, [valtObjekt?.id, refetchMarkers]);

  // === AUTOSPAR AV AVLÄGG / BRAND / TMA — gemensamt (lib/autosparBaslinje + avlaggSpar/brandSpar/tmaSpar) ===
  // Bara ÄNDRADE kolumner skrivs, aldrig vid öppning, aldrig efter ett läsfel och aldrig medan data laddar: varje del har en
  // BASLINJE (vad "oförändrat" betyder) som sätts först när DET HÄR objektets rader lästs OK. Ingen baslinje = ingen skrivning.
  // Misslyckas en läsning visas en varning (autosparFel) med "Försök igen" (autosparOm höjs → laddaren körs om).
  const [autosparFel, setAutosparFel] = useState<Partial<Record<AutosparDel, boolean>>>({});
  const [autosparOm, setAutosparOm] = useState<Record<AutosparDel, number>>({ avlagg: 0, brand: 0, tma: 0 });
  const markeraAutosparFel = (del: AutosparDel, fel: boolean) => setAutosparFel(p => ((p[del] ?? false) === fel ? p : { ...p, [del]: fel }));

  // === AVLÄGG: Ladda sparad data från Supabase ===
  // Baslinjen sätts när avlägg-raderna lästs OK för DET HÄR objektet och DET HÄR objektets markörer (markersObjektIdRef) laddats.
  const avlaggBasRef = useRef<{ id: string; bas: AvlaggBaslinje } | null>(null);
  useEffect(() => {
    avlaggBasRef.current = null;
    markeraAutosparFel('avlagg', false);
    if (!valtObjekt?.id || !markersLoaded || markersObjektIdRef.current !== valtObjekt.id) return;
    const objektId = valtObjekt.id;
    let avbruten = false;   // objektet byttes under hämtningen → släng svaret
    const loadAvlagg = async () => {
      const { data, error } = await supabase
        .from('avlagg_assessments')
        .select('*')
        .eq('objekt_id', objektId);
      if (avbruten) return;
      if (error) {
        console.error('[Avlägg] Kunde inte ladda från Supabase — autospar av för avläggen:', error);
        markeraAutosparFel('avlagg', true);
        return;
      }
      const rader = (data || []) as AvlaggDbRad[];
      setMarkers(prev => {
        const sammanslagna = mergaAvlagg(prev, rader);
        // Det inflätade avlägg-innehållet ÄR redan sparat (det kom ur DB): räkna det som persisterat, annars skriver markör-
        // synken tillbaka det till planering_markeringar vid öppning (JSON:en skiljer sig från den sparade).
        if (sammanslagna !== prev) {
          for (const m of sammanslagna) if (m.isMarker && m.type === 'landing' && persistedSnapshotRef.current.has(String(m.id))) persistedSnapshotRef.current.set(String(m.id), JSON.stringify(m));
        }
        avlaggBasRef.current = { id: objektId, bas: avlaggBaslinjeFran(sammanslagna.filter(m => m.isMarker && m.type === 'landing')) };
        return sammanslagna;
      });
      if (rader.length > 0) console.log('[Avlägg] Laddade', rader.length, 'avlägg från Supabase');
    };
    loadAvlagg();
    return () => { avbruten = true; };
  }, [valtObjekt?.id, markersLoaded, autosparOm.avlagg]);

  // === AVLÄGG: Spara till Supabase (debounced) — bara ändrade avlägg, bara ändrade kolumner ===
  const avlaggSparaPagarRef = useRef(false);
  const avlaggSparaOmRef = useRef(false);
  const avlaggKorRef = useRef<() => Promise<void>>(async () => {});
  avlaggKorRef.current = async () => {
    const objektId = valtObjekt?.id;
    if (!objektId || !markersLoaded || markersObjektIdRef.current !== objektId) return;
    if (testlageAktivRef.current) return;   // TESTFLIKEN (/maskin?som=): ingen skrivning
    const ab = avlaggBasRef.current;
    if (!ab || ab.id !== objektId) return;  // inte laddat ur DET HÄR objektet → skriv ingenting
    if (avlaggSparaPagarRef.current) { avlaggSparaOmRef.current = true; return; }
    const landingMarkers = markers.filter((m): m is MedXY => harXY(m) && !!m.isMarker && m.type === 'landing');
    const { skriv, tystaNya } = avlaggAttSkriva(ab.bas, landingMarkers);
    for (const [id, b] of tystaNya) ab.bas.set(id, b);   // nya avlägg utan innehåll: ingen skrivning, bara baslinje
    if (skriv.length === 0) return;
    avlaggSparaPagarRef.current = true;
    try {
      const mPerDegLat = 111320;
      const mPerDegLon = 111320 * Math.cos(mapCenter.lat * Math.PI / 180);
      const curScale = 156543.03392 * Math.cos(mapCenter.lat * Math.PI / 180) / Math.pow(2, mapZoom);
      for (const s of skriv) {
        const m = landingMarkers.find(x => String(x.id) === s.markerId);
        if (!m) continue;
        const lon = mapCenter.lng + (m.x * curScale) / mPerDegLon;
        const lat = mapCenter.lat + (-m.y * curScale) / mPerDegLat;
        const nu = new Date().toISOString();
        const rad: Record<string, unknown> = s.ny
          ? avlaggFullRad(objektId, m, lat, lon, nu)
          : { objekt_id: objektId, marker_id: s.markerId, ...s.kolumner, ...(s.flyttad ? { lat, lon } : {}), updated_at: nu };
        // Läs tillbaka värdena (utom foto-bas64, som skulle laddas ner igen): radräkning bevisar inte att värdet landade.
        const utanFoto = Object.keys(rad).filter(k => k !== 'photo_data');
        const res = await upsertVerifierat<Record<string, unknown>>(supabase, 'avlagg_assessments', rad, { onConflict: 'objekt_id,marker_id', select: utanFoto.join(',') });
        if (!res.ok) { console.error('[Avlägg] Spara till Supabase fel:', res.fel, s.markerId); continue; }
        const missade = kolumnerSomInteLandade(Object.fromEntries(utanFoto.map(k => [k, rad[k]])), res.rows[0]).filter(k => k !== 'updated_at');
        if (missade.length > 0) { console.error('[Avlägg] värdet landade inte i DB för:', s.markerId, missade.join(', ')); continue; }
        if (avlaggBasRef.current && avlaggBasRef.current.id === objektId) avlaggBasRef.current.bas.set(s.markerId, s.bas);
        console.log('[Avlägg] Sparade', s.markerId, s.ny ? '(ny rad)' : Object.keys(s.kolumner).join(',') || '(läge)');
      }
    } finally {
      avlaggSparaPagarRef.current = false;
      if (avlaggSparaOmRef.current) { avlaggSparaOmRef.current = false; setTimeout(() => avlaggKorRef.current(), 0); }
    }
  };
  const avlaggSaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  useEffect(() => {
    if (!valtObjekt?.id || !markersLoaded) return;
    if (avlaggSaveTimeoutRef.current) clearTimeout(avlaggSaveTimeoutRef.current);
    avlaggSaveTimeoutRef.current = setTimeout(() => { avlaggKorRef.current(); }, 1500);
    return () => { if (avlaggSaveTimeoutRef.current) clearTimeout(avlaggSaveTimeoutRef.current); };
  }, [markers, valtObjekt?.id, markersLoaded]);

  // === KARTA ===
  const [screenSize, setScreenSize] = useState({ width: 800, height: 600 });
  const [mapCenter, setMapCenter] = useState({ lat: 57.1052, lng: 14.8261 }); // Stenshult ungefär
  const [mapZoom, setMapZoom] = useState(16);
  const [showMap, setShowMap] = useState(true);
  // Bakgrundskartan: standard FLYGFOTO för alla. Valet sparas på ANVÄNDAREN (medarbetare.kartlager) med en lokal kopia på enheten för när nätet saknas
  // (lib/kartlager.ts, lib/hooks/useKartlager.ts) och gäller överallt där den här kartan visas — planeringsvyn, körvyn, skotarläget, maskinläget.
  // (Förut 'lantmateriet' = Karta som standard, och körvyn hade en egen växel Karta/Topokarta som inte sparades.)
  const [mapType, setMapType] = useKartlager();
  // Fartmätaren (lib/fart/fartMatare): dold, slås på med ?fart=1 och sparas på enheten. Läses efter monteringen (ingen skillnad mot serverns HTML).
  const [fartMatarePa, setFartMatarePa] = useState(false);
  useEffect(() => { try { setFartMatarePa(fartPa(window.location.search, window.localStorage)); } catch { /* */ } }, []);
  // Reglagen i + › Lager (Kartan tydligare): bakgrundens Dämpad ↔ Skarp per bakgrund och varje överläggs Kartan syns ↔ Bara lagret. Sparas per enhet (lib/kartReglage).
  const kartReglage = useKartReglage();
  
  // Overlay-lager — persistas i localStorage via useMapLayers
  const [overlays, setOverlays] = useMapLayers();
  const [lagerTick, setLagerTick] = useState(0);   // höjs när körvyns whitelist har kört — lagereffekterna lägger då tillbaka förarens val

  // wmsLayerGroups + wmsLayers importeras nu från lib/mapLayers.ts

  // SMHI Brandrisk (API-baserad, inte WMS)
  const [brandriskData, setBrandriskData] = useState<{fwiindex: number, grassfire: number, fwi: number, date: string} | null>(null);
  useEffect(() => {
    if (!overlays.brandrisk) { setBrandriskData(null); return; }
    const lng = mapCenter.lng.toFixed(1);
    const lat = mapCenter.lat.toFixed(1);
    fetch(`https://opendata-download-metfcst.smhi.se/api/category/fwif1g/version/1/daily/geotype/point/lon/${lng}/lat/${lat}/data.json`)
      .then(r => r.json())
      .then(data => {
        const today = data.timeSeries?.[0];
        if (today) {
          const fwiindex = today.parameters.find((p: any) => p.name === 'fwiindex')?.values[0] ?? -1;
          const grassfire = today.parameters.find((p: any) => p.name === 'grassfire')?.values[0] ?? -1;
          const fwi = today.parameters.find((p: any) => p.name === 'fwi')?.values[0] ?? 0;
          setBrandriskData({ fwiindex, grassfire, fwi, date: today.validTime });
        }
      })
      .catch(() => setBrandriskData(null));
  }, [overlays.brandrisk, mapCenter.lat, mapCenter.lng]);

  // Hämta skärmstorlek på klienten
  useEffect(() => {
    setScreenSize({ width: window.innerWidth, height: window.innerHeight });
    const handleResize = () => setScreenSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // === MapLibre state ===
  const [mapLibreReady, setMapLibreReady] = useState(false);
  const [geoTyper, setGeoTyper] = useState<Set<string>>(new Set()); // vilka _typ trakt-geometrin har → datadrivna lagerknappar
  // Vilka referenskategorier (traktdel/nyckelbiotop/lämning) geometrin har. Klassas på _lager via
  // lib/traktGeometri (importen sätter _typ='okänt' för referenslagren, så geoTyper räcker inte). Driver
  // de nya lagerknapparna (nyckelbiotop/lämning). Traktdelar har ingen knapp — de är alltid tända.
  const [geoKategorier, setGeoKategorier] = useState<Set<TraktKategori>>(new Set());
  const [traktGeo, setTraktGeo] = useState<any>(null); // hela FeatureCollection för valt objekt → snabbpanelen räknar faror/hänsyn/basväg ur den
  // FASTIGHETSGRÄNS (rågång) ur Vidas SV_FASTIGHET: linjer i full/svag styrka, vilka fastigheter trakten överlappar (övriga tonas ned), beteckningar (lib/fastighetsgrans). null = Vida har inte levererat fastighetsytor.
  const ragang = useMemo(() => byggRagang(traktGeo), [traktGeo]);
  const ragangRef = useRef<RagangModell | null>(null);
  ragangRef.current = ragang;
  // EN etikettpunkt per Vida-yta (hänsyn, nyckelbiotop, fornlämning) — aldrig dubbel eller avklippt (lib/ytaEtikett).
  const vidaEtiketter = useMemo(() => vidaEtikettPunkter(traktGeo), [traktGeo]);

  // MapLibre map style config (stable constant)
  const mapStyleConfig = useRef(byggKartaStil(mapType));

  // Callback när MapLibre-kartan är laddad och redo
  const handleMapReady = useCallback((map: any) => {
    mapInstanceRef.current = map;
    installeraLagerOrdning(map);   // EN lagerordning för alla vyer (lib/lagerOrdning): bakgrund → ytor → hyttspår → traktgräns → vägar → linjer → symboler → etiketter → egen position
    installeraRitlageSparr(map, () => ritlageSparrRef.current);   // ritläget stänger av all annan tryckning (lib/ritlageSparr) — före alla andra click-lyssnare
    markeraStart('kartaLaddad');
    // TESTFLIKEN: logga varje kamerarörelse (kodbevis för "vad tog över kameran?") i konsolen + window.__KAMERA.
    if (testlageAktivRef.current) { try { installeraKameraLogg(map, { fas: () => startFasRef.current }); } catch { /* */ } }
    console.log('[MapLibre] handleMapReady — adding sources and layers');

    // Alla källor och lager läggs av lib/karta/kartaGrund (golden-testat); sidan äger kartinstansen, refarna och setMapLibreReady.
    laggTillKartaGrund(map, mapType);

    setMapLibreReady(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleMapRemoved = useCallback(() => {
    mapInstanceRef.current = null;
    setMapLibreReady(false);
  }, []);

  // === LJUD: Supabase Storage helpers ===
  const uploadAudioToStorage = useCallback(async (blob: Blob, markerId: string | number, noteId?: string): Promise<string | null> => {
    if (!valtObjekt?.id) return null;
    const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
    const path = noteId
      ? `${valtObjekt.id}/${markerId}/note-${noteId}-${Date.now()}.${ext}`
      : `${valtObjekt.id}/${markerId}/${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('audio').upload(path, blob, { contentType: blob.type, upsert: false });
    if (error) { console.error('[Audio] Upload fel:', error); return null; }
    const { data: urlData } = supabase.storage.from('audio').getPublicUrl(path);
    return urlData.publicUrl;
  }, [valtObjekt?.id]);

  const deleteAudioFromStorage = useCallback(async (audioUrl: string) => {
    if (!audioUrl || audioUrl.startsWith('data:')) return; // skip base64 (legacy)
    try {
      const match = audioUrl.match(/\/audio\/(.+)$/);
      if (!match) return;
      const path = decodeURIComponent(match[1]);
      const { error } = await supabase.storage.from('audio').remove([path]);
      if (error) console.error('[Audio] Delete fel:', error);
    } catch (err) { console.error('[Audio] Delete fel:', err); }
  }, []);

  // === LJUD-INSPELNING (generell) ===
  const stopAnyRecording = useCallback(() => {
    if (audioTimeoutRef.current) { clearTimeout(audioTimeoutRef.current); audioTimeoutRef.current = null; }
    if (recordingTimerRef.current) { clearInterval(recordingTimerRef.current); recordingTimerRef.current = null; }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingAudio(false);
    setRecordingNoteId(null);
    setRecordingMarkerId(null);
    setRecordingYtaNyckel(null);
    setRecordingSeconds(0);
    mediaRecorderRef.current = null;
  }, []);

  // Spela in ljud för en anteckning (note) på en boundary
  const toggleNoteAudioRecording = useCallback(async (markerId: string | number, noteId: string) => {
    if (isRecordingAudio) { stopAnyRecording(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunksRef.current.push(e.data); };
      recorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        if (audioChunksRef.current.length === 0) return;
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        const url = await uploadAudioToStorage(blob, markerId, noteId);
        if (url) {
          setMarkers(prev => prev.map(m => m.id === markerId ? { ...m, notes: (m.notes || []).map(n => n.id === noteId ? { ...n, audioData: url } : n) } : m));
        } else {
          // Fallback till base64 om upload misslyckas
          const reader = new FileReader();
          reader.onloadend = () => {
            const base64 = reader.result as string;
            setMarkers(prev => prev.map(m => m.id === markerId ? { ...m, notes: (m.notes || []).map(n => n.id === noteId ? { ...n, audioData: base64 } : n) } : m));
          };
          reader.readAsDataURL(blob);
        }
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setIsRecordingAudio(true);
      setRecordingNoteId(noteId);
      setRecordingMarkerId(null);
      setRecordingSeconds(0);
      recordingTimerRef.current = setInterval(() => setRecordingSeconds(s => s + 1), 1000);
      audioTimeoutRef.current = setTimeout(() => stopAnyRecording(), 60000);
    } catch (err) {
      console.error('Kunde inte starta ljudinspelning:', err);
    }
  }, [isRecordingAudio, stopAnyRecording, uploadAudioToStorage]);

  // Spela in ljud direkt på en marker (audioData fältet)
  const toggleMarkerAudioRecording = useCallback(async (markerId: string | number) => {
    if (isRecordingAudio) { stopAnyRecording(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunksRef.current.push(e.data); };
      recorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        if (audioChunksRef.current.length === 0) return;
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        const url = await uploadAudioToStorage(blob, markerId);
        if (url) {
          setMarkers(prev => prev.map(m => m.id === markerId ? { ...m, audioData: url } : m));
          setEditingMarker(prev => prev && prev.id === markerId ? { ...prev, audioData: url } : prev);
        } else {
          // Fallback till base64 om upload misslyckas
          const reader = new FileReader();
          reader.onloadend = () => {
            const base64 = reader.result as string;
            setMarkers(prev => prev.map(m => m.id === markerId ? { ...m, audioData: base64 } : m));
            setEditingMarker(prev => prev && prev.id === markerId ? { ...prev, audioData: base64 } : prev);
          };
          reader.readAsDataURL(blob);
        }
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setIsRecordingAudio(true);
      setRecordingMarkerId(markerId);
      setRecordingNoteId(null);
      setRecordingSeconds(0);
      recordingTimerRef.current = setInterval(() => setRecordingSeconds(s => s + 1), 1000);
      audioTimeoutRef.current = setTimeout(() => stopAnyRecording(), 60000);
    } catch (err) {
      console.error('Kunde inte starta ljudinspelning:', err);
    }
  }, [isRecordingAudio, stopAnyRecording, uploadAudioToStorage]);

  // Legacy aliases
  const startNoteAudioRecording = toggleNoteAudioRecording;
  const stopNoteAudioRecording = stopAnyRecording;

  // Spela in ljud för en YTA (ytkortet) → bucketen 'audio' + rad i objekt_yta_media. Samma
  // inspelnings-/upload-flöde som markörernas ljud (uploadAudioToStorage); ingen base64-fallback
  // (media-raden kräver en URL, och foto/ljud ska ligga i storage per beslut).
  const toggleYtaAudioRecording = useCallback(async (nyckel: string) => {
    if (isRecordingAudio) { stopAnyRecording(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunksRef.current.push(e.data); };
      recorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        if (audioChunksRef.current.length === 0) return;
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        setYtaMediaSparar(true);
        try {
          const url = await uploadAudioToStorage(blob, `yta_${ytaNyckelPath(nyckel)}`);
          if (url) { setYtaMediaFel(null); await sparaYtaMedia(nyckel, 'audio', url); }
          else { setYtaMediaFel('Kunde inte ladda upp ljudet — försök igen.'); }
        } finally { setYtaMediaSparar(false); }
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setIsRecordingAudio(true);
      setRecordingYtaNyckel(nyckel);
      setRecordingMarkerId(null);
      setRecordingNoteId(null);
      setRecordingSeconds(0);
      recordingTimerRef.current = setInterval(() => setRecordingSeconds(s => s + 1), 1000);
      audioTimeoutRef.current = setTimeout(() => stopAnyRecording(), 60000);
    } catch (err) {
      console.error('Kunde inte starta ljudinspelning:', err);
    }
  }, [isRecordingAudio, stopAnyRecording, uploadAudioToStorage, sparaYtaMedia]);

  const [fullscreenPhoto, setFullscreenPhoto] = useState<string | null>(null); // Foto i fullskärm
  
  // Stickvägsavstånd
  const [stickvagMode, setStickvagMode] = useState(false); // Aktiv stickvägsvy
  // Bandet att gå i: sidan av förra vägen. null = appen väljer (inne i trakten, där det inte redan går en väg); föraren byter med "Byt sida".
  const [bandSida, setBandSida] = useState<1 | -1 | null>(null);
  const bandCacheRef = useRef<{ nyckel: string; band: Band | null } | null>(null);
  const [stickvagOversikt, setStickvagOversikt] = useState(false); // Översiktsvy
  // Speglar markers + stickvagOversikt i refs så MapLibre-klick-handlern (symbol/pil-tap, bunden en
  // gång) alltid ser aktuellt läge utan stale closure.
  const markersRef = useRef<Marker[]>([]);
  const stickvagOversiktRef = useRef(false);
  useEffect(() => { markersRef.current = markers; }, [markers]);
  useEffect(() => { stickvagOversiktRef.current = stickvagOversikt; }, [stickvagOversikt]);
  // Utgångsvärden (targetDistance = målvärde kant-kant i m, tolerance ±m, vagbredd m) ligger i lib/objektInfoSpar — samma som laddaren faller tillbaka på.
  const [stickvagSettings, setStickvagSettings] = useState<{ targetDistance: number; tolerance: number; vagbredd: number }>({ ...INFO_STANDARD.stickvagSettings });
  const [stickvagWarningShown, setStickvagWarningShown] = useState(false); // Har vi varnat för detta utanför-tillfälle
  // MÄTREFERENS — mot vilken stickväg avståndet mäts. matVagId = förarens LÅSTA val (chip-lås
  // eller kart-tryck), null = AUTO. autoRefId = vad auto valt just nu (underhålls av effekt med
  // hysteres). refByte = kort larm när auto byter referens. Ersätter previousStickvagRef som
  // blandade ihop "vägen jag ritade" och "vägen jag mäter mot".
  const [matVagId, setMatVagId] = useState<string | null>(null);
  const [autoRefId, setAutoRefId] = useState<string | null>(null);
  const [refByte, setRefByte] = useState<{ namn: string } | null>(null);
  // Snitsel-läge: false = AVSTÅNDSLÄGET (mörk, i princip tom skärm — bara avståndet, det han
  // behöver när han går och tittar på marken). true = KARTLÄGET (ett tryck bort, för överblick
  // + symbolsättning). Inspelningen fortsätter i BÅDA. Default avståndsläget.
  // Gå-läget: meter överst, kartan under (components/planering/SnitselPanel). Höjden styr var kartans mitt hamnar.
  const [snitselPanelH, setSnitselPanelH] = useState(0);
  const snitselDragRef = useRef(0);
  // Efter sparad väg: kort bekräftelse högst upp + färgrutor i botten. INGEN helskärm —
  // den stal blicken mitt i arbetet och sa inget föraren inte redan visste.
  const [sparadToast, setSparadToast] = useState(false);
  const [visaFargval, setVisaFargval] = useState(false);
  const [savedVagColor, setSavedVagColor] = useState<string | null>(null); // Sparad färg för highlight
  const [lastUsedColorId, setLastUsedColorId] = useState<string>('rod'); // Senast använda färgen
  const [showAvslutaBekraftelse, setShowAvslutaBekraftelse] = useState(false); // Bekräftelse vid avsluta
  const [showSnitslaMeny, setShowSnitslaMeny] = useState(false); // Långtryck-meny under snitsling
  const [selectedOversiktVag, setSelectedOversiktVag] = useState<Marker | null>(null); // Vald väg i översikt
  const [selectedOversiktItem, setSelectedOversiktItem] = useState<Marker | null>(null); // Vald symbol/zon i översikt
  const longPressTimerRef = useRef<any>(null); // Timer för långtryck
  
  // Trakt-panel (Fakta | Prognos)
  const [traktOpen, setTraktOpen] = useState(false);
  const [traktTab, setTraktTab] = useState<'larm'>('larm');   // Trakt-panelen har bara Larm kvar (resten bor i Klar med trakten?)
  // Traktöversikten (fälls ner från objektnamnet) — Stefans snabbkoll, i planering + körvy.
  const [traktOversiktOpen, setTraktOversiktOpen] = useState(false);
  // Objektinfon (ⓘ): senaste innehållet (ramen hinner glida ut efter en stängning) och markeringen "Visa ›" i Om trakten framhäver på kartan.
  const objektInfoSenasteRef = useRef<Omit<ObjektInfoProps, 'oppen'> | null>(null);
  const [framhavdMarkering, setFramhavdMarkering] = useState<FramhavdMarkering | null>(null);
  // Om trakten › typvyn: ALLA av typen är markerade på kartan medan typvyn är öppen. Ett enskilt objekt (framhavdMarkering) går före.
  const [framhavdTyp, setFramhavdTyp] = useState<FramhavdMarkering[] | null>(null);
  // Var man stod i Om trakten när ett objekt stängde arket (typvy, rullning) — "‹ Lista" ger tillbaka det. Nollas vid ×, Esc, objektbyte och när ingenting längre är markerat.
  const omNavRef = useRef<OmNav | null>(null);
  const framhavdLageRef = useRef<PlusLage>('ark');
  // Telefonens "‹ Om trakten": objektinfon öppnas direkt på Om trakten i stället för på kortet (nollas när den stängs).
  const [infoStartVy, setInfoStartVy] = useState<'kort' | 'om' | 'klar' | 'oversikt'>('kort');
  // Lämnar framhävningen. Anropas från kartan (tryck på tom yta), raden ("Visa hela"), stängd panel och "‹ Om trakten" — alltid via refen så att en lyssnare
  // som hängt kvar från en tidigare rendering ändå når den senaste versionen. Zoomar ut till hela trakten för de orsaker som `slappAtgard` anger.
  const slappFramhavningRef = useRef<(orsak: SlappOrsak) => void>(() => {});
  const [vidaDirektiv, setVidaDirektiv] = useState(''); // objekt.anteckningar (Vida/kontoret), read-only i översikten
  // Det planeraren strukit i Vidas text (objekt.vida_struket, lib/vidaStruket). null = kolumnen kunde inte läsas (migrationen ej körd) → inget streck och ingen knapp.
  const [vidaStruket, setVidaStruket] = useState<Struken[] | null>(null);
  const [vidaStrykFel, setVidaStrykFel] = useState<string | null>(null);
  // Det som GÄLLER av Vidas text: till hytten (instruktion nr 1), "nytt sedan sist" och talen ur texten. Det strukna står kvar med streck i korten.
  const vidaGiltig = useMemo(() => giltigVidaText(vidaDirektiv, vidaStruket ?? []), [vidaDirektiv, vidaStruket]);
  const [traktData, setTraktData] = useState<TraktData>({ ...INFO_STANDARD.traktData });   // volym/areal = gammalt demovärde (649 m³fub / 2 ha), ingen läser det
  const [prognosSettings, setPrognosSettings] = useState<PrognosSettings>({ ...INFO_STANDARD.prognosSettings });   // terpipirangSvar = % svår terräng, barighetDalig = % dålig bärighet
  const [manuellPrognos, setManuellPrognos] = useState<ManuellPrognos>({ ...INFO_STANDARD.manuellPrognos });   // planerarens uppskattning
  // G15-förslaget (Klar med trakten?): underlaget är UPPMÄTT utfall per avslutat objekt (RPC prognos_utfall: skördad volym, stammar, G15 för skördare/skotare).
  // Hämtas EN gång; förslaget räknas i lib/g15Forslag och planeraren kan alltid skriva över. 'fel' = RPC:n saknas/svarade fel → förslaget är tomt och det SÄGS.
  const [prognosUtfall, setPrognosUtfall] = useState<{ lage: 'laddar' | 'ok' | 'fel'; rader: UtfallRad[] }>({ lage: 'laddar', rader: [] });
  const [laserDia, setLaserDia] = useState<Map<string, number | null>>(new Map());
  
  // Beräkna terräng/bärighet från zoner automatiskt
  // beraknaForhallanden borttagen — Förhållanden-sektionen (sliders) slopad i Trakt-hopslagningen

  // Checklista (Vidas egenkontroll, objekt.checklist_items): ingen vy visar den längre — modalen togs bort 2026-12-01 —
  // men värdet läses och sparas som förut tillsammans med resten av objektinfon (kolumnen rörs inte).
  const [checklistItems, setChecklistItems] = useState<ChecklistItem[]>(INFO_STANDARD.checklistItems.map(i => ({ ...i })));   // åtta fasta frågor — lib/objektInfoSpar

  // Info-fliken
  const [dimMaskiner, setDimMaskiner] = useState<DimMaskin[]>([]);
  // Status på registerhämtningen: ett LÄSFEL är ett fel (visas som text + "Försök igen"), inte ett tomt register — annars väntar
  // maskindator-starten tyst på maskiner som aldrig kommer (svart skärm).
  const [dimMaskinerStatus, setDimMaskinerStatus] = useState<RegisterStatus>('laddar');
  const [dimMaskinerOmN, setDimMaskinerOmN] = useState(0);
  const [infoBarighet, setInfoBarighet] = useState<string | null>(null);
  const [infoTerrang, setInfoTerrang] = useState<string | null>(null);
  const [infoSkordareMaskinId, setInfoSkordareMaskinId] = useState<string | null>(null);
  const [infoSkordareUtforare, setInfoSkordareUtforare] = useState<string | null>(null); // 'egen' | 'extern' | null
  const [infoSkordareUtforareNamn, setInfoSkordareUtforareNamn] = useState('');
  const [infoSkordareBand, setInfoSkordareBand] = useState<boolean | null>(null);
  // null = ingen uppgift. Ett par ar en UPPGIFT, inte ett utgangslage -
  // se sparningen langre ner for varfor defaulten var ett datafel.
  const [infoSkordareBandPar, setInfoSkordareBandPar] = useState<string | null>(null);
  const [infoSkordareManFall, setInfoSkordareManFall] = useState(false);
  const [infoSkordareManFallText, setInfoSkordareManFallText] = useState('');
  const [infoSkotareMaskinId, setInfoSkotareMaskinId] = useState<string | null>(null);
  const [infoSkotareUtforare, setInfoSkotareUtforare] = useState<string | null>(null); // 'egen' | 'extern' | null
  const [infoSkotareUtforareNamn, setInfoSkotareUtforareNamn] = useState('');
  const [infoSkotareBand, setInfoSkotareBand] = useState<boolean | null>(null);
  const [infoSkotareBandPar, setInfoSkotareBandPar] = useState<string | null>(null);
  const [infoSkotareLastreder, setInfoSkotareLastreder] = useState(false);
  const [infoSkotareRisDirekt, setInfoSkotareRisDirekt] = useState(false);
  // DEL 3 (prognos-fliken): skotningsavstånd (val-fält) + basvägsarbete (engångstid). Breddat lastrede
  // återanvänder det befintliga Fakta-fältet infoSkotareLastreder — ingen egen kontroll här.
  const [infoSkotningsavstand, setInfoSkotningsavstand] = useState<string | null>(null); // 'kort'|'medel'|'langt'
  const [infoBasvagKravs, setInfoBasvagKravs] = useState(false);
  const [infoBasvagTimmar, setInfoBasvagTimmar] = useState('');
  const [infoSkotareKonfig, setInfoSkotareKonfig] = useState('bred');
  const [infoTrailerIn, setInfoTrailerIn] = useState(true);
  const [infoTransportKommentar, setInfoTransportKommentar] = useState('');
  const [infoMarkagareVed, setInfoMarkagareVed] = useState(false);
  const [infoMarkagareVedText, setInfoMarkagareVedText] = useState('');
  const [infoAnteckningar, setInfoAnteckningar] = useState('');
  // Larmkoordinat / mötesplats (trakt-data, ej samrådsdata) — sätts manuellt, aldrig auto-härledd
  const [infoLarmLat, setInfoLarmLat] = useState('');
  const [infoLarmLng, setInfoLarmLng] = useState('');
  const [infoLarmBeskrivning, setInfoLarmBeskrivning] = useState('');
  // ALLA larmplatser på trakten (lib/larmpunkter): Vidas (en vid varje avlägg) + objektets egen. Kortet väljer den närmaste maskinen.
  const larmPunkterAlla = useMemo<Larmpunkt[]>(() => {
    const la = parseFloat((infoLarmLat || '').replace(',', '.')); const ln = parseFloat((infoLarmLng || '').replace(',', '.'));
    return larmpunkterUr(traktGeo?.features, Number.isFinite(la) && Number.isFinite(ln) ? { lat: la, lng: ln } : null);
  }, [traktGeo, infoLarmLat, infoLarmLng]);
  const [infoLarmKalla, setInfoLarmKalla] = useState<'td' | 'egen' | null>(null);
  const [infoLarmBekraftad, setInfoLarmBekraftad] = useState(false);
  const [larmPlacering, setLarmPlacering] = useState(false); // "Peka på karta"-läge (larmkoordinat)
  const [larmSoker, setLarmSoker] = useState(false); // "Använd min GPS-position": samlar fixar (telefon)
  const larmPlaceringFromRef = useRef<'trakt' | 'karta'>('trakt'); // varifrån flytten startades
  const [larmPopupOpen, setLarmPopupOpen] = useState(false); // popup vid tryck på märket
  // Tryck på en trakt-feature (traktdel/hänsyn/avlägg/nyckelbiotop/lämning) → gemensamt kort.
  // Innehållet (rubrik, källa, nr, areal, textrader) byggs av byggTraktKort i lib/traktGeometri.
  const [traktInfo, setTraktInfo] = useState<TraktKort | null>(null);
  // PR B: per-yta-anteckning på kortet (tabell objekt_yta_anteckning). traktKortNyckel = stabil yta_nyckel
  // för den öppna ytan (null = ytan saknar stabil nyckel → ingen anteckningssektion). anteckningar cachas
  // per objekt (yta_nyckel → text/namn/tid). Skrivläge bara för admin (planerare).
  const [traktKortNyckel, setTraktKortNyckel] = useState<string | null>(null);
  // Överlappande ytor under samma tryck: huvudkortet är `traktInfo`, övriga ligger här (gäller bara medan `for` är just det kortet).
  const [traktStapel, setTraktStapel] = useState<{ for: TraktKort | null; extra: { kort: TraktKort; nyckel: string | null }[] }>({ for: null, extra: [] });
  // Öppet kort visar en Vida-traktdel ELLER en egen boundary-markör (eget område/traktgräns) → bär dess nyckel
  // + ring (lat/lon) för analys-visning, volym och "Justera gräns". boundaryMarkerId satt = egen boundary-markör
  // (då visas markörens funktioner — redigera hörn/ändra nummer/radera — som rader i SAMMA kort; ett kort, inte två).
  const [traktKortVida, setTraktKortVida] = useState<{ key: string; synthId: string; ringLatLon: { lat: number; lon: number }[]; boundaryMarkerId?: string | number } | null>(null);
  const [anteckningar, setAnteckningar] = useState<Record<string, { text: string; namn: string | null; uppdaterad_at: string | null }>>({});
  const anteckningarRef = useRef(anteckningar); // spegel för stale-closure-fri läsning i map-klickhanterare
  useEffect(() => { anteckningarRef.current = anteckningar; }, [anteckningar]);
  const [anteckningUtkast, setAnteckningUtkast] = useState('');
  const [anteckningSkrivlage, setAnteckningSkrivlage] = useState(false);
  const [anteckningSparar, setAnteckningSparar] = useState(false);
  const [anteckningFel, setAnteckningFel] = useState<string | null>(null);
  // Per-yta MEDIA (tabell objekt_yta_media): ljud + foto knutna till ytan, FLERA rader per yta i ordning.
  // Cachas per objekt: yta_nyckel → lista. Förare ser + spelar upp; bara admin (planerare) lägger till/tar bort.
  const [ytaMedia, setYtaMedia] = useState<Record<string, { id: string; typ: 'audio' | 'foto'; url: string; text: string | null; namn: string | null; skapad_at: string; skapad_av: string | null }[]>>({});
  const [ytaMediaSparar, setYtaMediaSparar] = useState(false); // ljud-upload / foto-upload pågår
  const [ytaMediaFel, setYtaMediaFel] = useState<string | null>(null);
  const [recordingYtaNyckel, setRecordingYtaNyckel] = useState<string | null>(null); // inspelning för denna yta
  const pendingFotoNyckelRef = useRef<string | null>(null); // vilken yta väntar på foto (dold input)
  const ytaFotoInputRef = useRef<HTMLInputElement>(null);
  const [traktKortSvepY, setTraktKortSvepY] = useState(0); // svep-ner-att-stänga (bottom sheet)
  const traktKortSvepStartRef = useRef<number | null>(null);
  const [larmConfirmDelete, setLarmConfirmDelete] = useState(false);
  const [infoSkotareExtraVagn, setInfoSkotareExtraVagn] = useState(false);
  const [infoAreal, setInfoAreal] = useState(''); // en sanning: objekt.areal
  const [infoVolym, setInfoVolym] = useState(''); // en sanning: objekt.volym
  const [generelltTillstand, setGenerelltTillstand] = useState<{ lan: string; giltigtTom: string } | null>(null);
  const [infoLoaded, setInfoLoaded] = useState(false);
  const [infoLaddFel, setInfoLaddFel] = useState(false);   // objektets rad kunde inte läsas → formuläret sparar inget, och det SYNS
  const [infoLaddOm, setInfoLaddOm] = useState(0);         // "Försök igen" höjer den → laddaren körs om
  const infoSaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Ladda info-data från Supabase när objekt väljs.
  // Autosparet (saveInfoToDb) släpps först när DET HÄR objektets rad faktiskt laddats ur DB:
  //  • infoLoaded nollas vid VARJE objektbyte (förut bara vid "inget objekt") → state från föregående objekt kan inte skrivas till nästa;
  //  • ett misslyckat läs-anrop räknas INTE som laddat (förut: setInfoLoaded(true) även vid fel → defaults skrevs över riktiga värden);
  //  • alla fält sätts alltid ur raden (jsonb-fält faller tillbaka på INFO_STANDARD) → inget ligger kvar från föregående objekt.
  // infoBasRef = vad "oförändrat" betyder som kolumnvärden för det här objektet; sparningen jämför mot den och skickar bara skillnaden.
  const infoBasRef = useRef<{ id: string; rad: InfoRad } | null>(null);
  // Strecken i Vidas text läses för sig: saknas kolumnen (migrationen ej körd) får inte hela objektinfon falla.
  useEffect(() => {
    setVidaStruket(null); setVidaStrykFel(null);
    const id = valtObjekt?.id; if (!id) return;
    let avbruten = false;
    void supabase.from('objekt').select('vida_struket').eq('id', id).maybeSingle().then(({ data, error }) => {
      if (avbruten) return;
      if (error) { console.warn('[planering] vida_struket kunde inte läsas', error.message); return; }
      setVidaStruket(lasStruket((data as { vida_struket?: unknown } | null)?.vida_struket));
    });
    return () => { avbruten = true; };
  }, [valtObjekt?.id]);
  // Stryk / ta tillbaka en del av Vidas text. Bara planeraren (riktig admin). Visas direkt, sparas, och går tillbaka om det inte gick att spara.
  const vaxlaVidaDel = useCallback(async (del: string) => {
    const id = valtObjekt?.id; if (!id || vidaStruket == null) return;
    const fore = vidaStruket;
    const ny = vaxlaStruken(fore, del, currentMedarbetare?.namn?.split(' ')[0] ?? null, new Date().toISOString());
    setVidaStruket(ny); setVidaStrykFel(null);
    const { data, error } = await supabase.from('objekt').update({ vida_struket: ny.length ? ny : null }).eq('id', id).select('id');
    if (error || !data?.length) {
      console.error('[planering] vida_struket sparades inte', error);
      setVidaStruket(fore); setVidaStrykFel('Strecket sparades inte. Kolla nätet och tryck igen.');
    }
  }, [valtObjekt?.id, vidaStruket, currentMedarbetare?.namn]);

  useEffect(() => {
    setInfoLoaded(false);
    setInfoLaddFel(false);
    infoBasRef.current = null;
    if (!valtObjekt?.id) return;
    const objektId = valtObjekt.id;
    let avbruten = false;   // objektet byttes under tiden → släng svaret
    const loadInfo = async () => {
      const { data, error } = await supabase
        .from('objekt')
        .select('barighet, terrang, skordare_band, skordare_band_par, skordare_manuell_fallning, skordare_manuell_fallning_text, skotare_band, skotare_band_par, skotare_lastreder_breddat, skotare_ris_direkt, skotare_extra_vagn, skotare_konfiguration, transport_trailer_in, transport_kommentar, markagare_ska_ha_ved, markagare_ved_text, info_anteckningar, anteckningar, prognos_settings, manuell_prognos, trakt_data, stickvag_settings, checklist_items, generellt_tillstand, areal, volym, skordare_maskin_id, skordare_utforare, skordare_utforare_namn, skotare_maskin_id, skotare_utforare, skotare_utforare_namn, larmkoordinat_lat, larmkoordinat_lng, larmkoordinat_beskrivning, larmkoordinat_kalla, larmkoordinat_bekraftad, skotningsavstand, basvag_kravs, basvag_timmar')
        .eq('id', objektId)
        .single();
      if (avbruten) return;
      const laddat = !error && !!data;
      if (laddat) {
        const v = infoVardenFranRad(data);
        setInfoBarighet(v.barighet);
        setInfoTerrang(v.terrang);
        setInfoSkordareMaskinId(v.skordareMaskinId);
        setInfoSkordareUtforare(v.skordareUtforare);
        setInfoSkordareUtforareNamn(v.skordareUtforareNamn);
        setInfoSkordareBand(v.skordareBand);
        setInfoSkordareBandPar(v.skordareBandPar);
        setInfoSkordareManFall(v.skordareManFall);
        setInfoSkordareManFallText(v.skordareManFallText);
        setInfoSkotareMaskinId(v.skotareMaskinId);
        setInfoSkotareUtforare(v.skotareUtforare);
        setInfoSkotareUtforareNamn(v.skotareUtforareNamn);
        setInfoSkotareBand(v.skotareBand);
        setInfoSkotareBandPar(v.skotareBandPar);
        setInfoSkotareLastreder(v.skotareLastreder);
        setInfoSkotningsavstand(v.skotningsavstand);
        setInfoBasvagKravs(v.basvagKravs);
        setInfoBasvagTimmar(v.basvagTimmar);
        setInfoSkotareRisDirekt(v.skotareRisDirekt);
        setInfoSkotareKonfig(v.skotareKonfig);
        setInfoTrailerIn(v.trailerIn);
        setInfoTransportKommentar(v.transportKommentar);
        setInfoMarkagareVed(v.markagareVed);
        setInfoMarkagareVedText(v.markagareVedText);
        setInfoAnteckningar(v.anteckningar);
        setVidaDirektiv(data.anteckningar || '');
        setInfoSkotareExtraVagn(v.skotareExtraVagn);
        setInfoAreal(v.areal);
        setInfoVolym(v.volym);
        setInfoLarmLat(v.larmLat);
        setInfoLarmLng(v.larmLng);
        setInfoLarmBeskrivning(v.larmBeskrivning);
        setInfoLarmKalla(v.larmKalla);
        setInfoLarmBekraftad(v.larmBekraftad);
        // Prognos, traktdata, stickväg, checklista, tillstånd
        setPrognosSettings(v.prognosSettings);
        setManuellPrognos(v.manuellPrognos);
        setTraktData(v.traktData);
        setStickvagSettings(v.stickvagSettings);
        setChecklistItems(v.checklistItems);
        setGenerelltTillstand(v.generelltTillstand);
        infoBasRef.current = { id: objektId, rad: infoRadFranVarden(v) };
      } else {
        console.error('[Objektinfo] kunde inte ladda objektets info — autospar AV för det här objektet:', error?.message);
        setInfoLaddFel(true);
      }
      if (laddat) setInfoLoaded(true);
    };
    loadInfo();
    return () => { avbruten = true; };
  }, [valtObjekt?.id, infoLaddOm]);

  // Ladda maskinregister (dim_maskin) — matar maskin-väljarna i Fakta-fliken, maskindator-starten och maskinfrågan.
  // Laddas om när dimMaskinerOmN stiger ("Försök igen" på felskärmen).
  useEffect(() => {
    let avbruten = false;
    setDimMaskinerStatus('laddar');
    (async () => {
      try {
        const { data, error } = await supabase
          .from('dim_maskin')
          .select('maskin_id, visningsnamn, modell, tillverkare, maskin_typ, klarar_typ, extramaskin, aktiv_till');
        if (avbruten) return;
        if (error || !Array.isArray(data)) { setDimMaskinerStatus('fel'); return; }
        setDimMaskiner(data as DimMaskin[]);
        setDimMaskinerStatus('ok');
      } catch {
        if (!avbruten) setDimMaskinerStatus('fel');
      }
    })();
    return () => { avbruten = true; };
  }, [dimMaskinerOmN]);

  // Ladda utfallet bakom G15-förslaget EN gång: avslutade objekts uppmätta skördad volym, stammar och G15 per roll (migration 20261017095842_prognos_utfall.sql).
  // Ett fel (funktionen saknas, RLS, nätet) är 'fel' — aldrig en tom lista som ser ut som "inga trakter".
  useEffect(() => {
    let avbruten = false;
    (async () => {
      try {
        // prognos_utfall_2 bär också skotarens maskin (migration 20261117131822); saknas den läses den gamla — då räknas skotaren som snitt.
        let { data, error } = await supabase.rpc('prognos_utfall_2');
        if (error) ({ data, error } = await supabase.rpc('prognos_utfall'));
        if (avbruten) return;
        if (error || !Array.isArray(data)) { console.error('[G15-förslag] utfall:', error?.message ?? 'oväntat svar'); setPrognosUtfall({ lage: 'fel', rader: [] }); return; }
        // Laserns medeldiameter per trakt (objekt_skogsdata): medelstam ur laserskanningen när trakten saknar en. Går den inte att läsa räknas förslaget som förut.
        const skog = await lasSkogKort(supabase).catch(() => ({ data: null, error: 'kastade' }));
        if (avbruten) return;
        if (skog.error) console.error('[G15-förslag] objekt_skogsdata:', skog.error);
        setLaserDia(new Map([...(skog.data ?? new Map())].map(([id, k]) => [id, k.diaCm])));
        setPrognosUtfall({ lage: 'ok', rader: medLaser(data.map(utfallUrRpc), skog.data) });
      } catch (e: any) {
        if (!avbruten) { console.error('[G15-förslag] utfall kastade:', e?.message ?? e); setPrognosUtfall({ lage: 'fel', rader: [] }); }
      }
    })();
    return () => { avbruten = true; };
  }, []);

  // Spara info till Supabase (debounced) — BARA kolumner som ändrats sedan laddning/senaste lyckade sparning (lib/objektInfoSpar).
  // Förut skrevs ~40 kolumner ur state vid varje öppning och varje ändring: en förares gamla värden kunde tyst skriva över
  // planerarens ändringar, och defaults (NULL → false/''/'bred'/true) skrevs som om de vore uppgifter.
  const infoSparaPagarRef = useRef(false);
  const infoSparaOmRef = useRef(false);
  const saveInfoRef = useRef<() => void>(() => {});
  const saveInfoToDb = useCallback(async () => {
    if (!valtObjekt?.id || !infoLoaded) return;
    // TESTFLIKEN (/maskin?som=): ingen skrivning till DB.
    if (testlageAktivRef.current) return;
    const bas = infoBasRef.current;
    if (!bas || bas.id !== valtObjekt.id) return;   // formuläret är inte laddat ur DET HÄR objektets rad → skriv ingenting
    const nu = infoRadFranVarden({
      barighet: infoBarighet, terrang: infoTerrang,
      skordareMaskinId: infoSkordareMaskinId, skordareUtforare: infoSkordareUtforare, skordareUtforareNamn: infoSkordareUtforareNamn,
      skordareBand: infoSkordareBand, skordareBandPar: infoSkordareBandPar, skordareManFall: infoSkordareManFall, skordareManFallText: infoSkordareManFallText,
      skotareMaskinId: infoSkotareMaskinId, skotareUtforare: infoSkotareUtforare, skotareUtforareNamn: infoSkotareUtforareNamn,
      skotareBand: infoSkotareBand, skotareBandPar: infoSkotareBandPar, skotareLastreder: infoSkotareLastreder, skotareRisDirekt: infoSkotareRisDirekt,
      skotareExtraVagn: infoSkotareExtraVagn, skotareKonfig: infoSkotareKonfig,
      skotningsavstand: infoSkotningsavstand, basvagKravs: infoBasvagKravs, basvagTimmar: infoBasvagTimmar,
      trailerIn: infoTrailerIn, transportKommentar: infoTransportKommentar, markagareVed: infoMarkagareVed, markagareVedText: infoMarkagareVedText,
      anteckningar: infoAnteckningar,
      prognosSettings, manuellPrognos, traktData, stickvagSettings, checklistItems, generelltTillstand,
      areal: infoAreal, volym: infoVolym, larmLat: infoLarmLat, larmLng: infoLarmLng, larmBeskrivning: infoLarmBeskrivning,
      larmKalla: infoLarmKalla, larmBekraftad: infoLarmBekraftad,
    });
    const andrat = andradeKolumner(bas.rad, nu);
    const kolumner = Object.keys(andrat);
    if (kolumner.length === 0) return;   // inget ändrat (t.ex. direkt efter öppning) → ingen skrivning
    // En sparning i taget, i ordning (annars kan en äldre request landa efter en nyare). Ändrades något under tiden körs den om.
    if (infoSparaPagarRef.current) { infoSparaOmRef.current = true; return; }
    infoSparaPagarRef.current = true;
    const objektId = valtObjekt.id;
    try {
      // .select(kolumnerna) → raden kommer tillbaka och värdena jämförs (radräkning bevisar bara att en rad rördes, inte att värdet landade)
      const res = await uppdateraVerifierat<Record<string, unknown>>(supabase, 'objekt', andrat, { id: objektId }, kolumner.join(','));
      if (!res.ok) { console.error('[Objektinfo] sparningen misslyckades:', res.fel, kolumner); return; }
      const missade = kolumnerSomInteLandade(andrat, res.rows[0]);
      if (missade.length > 0) console.error('[Objektinfo] värdet landade inte i DB för:', missade.join(', '));
      // Baslinjen följer det som FAKTISKT sparats (det som missade ligger kvar som ändrat och skickas igen vid nästa ändring).
      const landade: InfoRad = {};
      for (const k of kolumner) if (!missade.includes(k)) landade[k] = andrat[k];
      if (infoBasRef.current && infoBasRef.current.id === objektId) infoBasRef.current = { id: objektId, rad: { ...infoBasRef.current.rad, ...landade } };
    } finally {
      infoSparaPagarRef.current = false;
      if (infoSparaOmRef.current) { infoSparaOmRef.current = false; saveInfoRef.current(); }
    }
  }, [valtObjekt?.id, infoLoaded, infoBarighet, infoTerrang, infoSkordareMaskinId, infoSkordareUtforare, infoSkordareUtforareNamn, infoSkordareBand, infoSkordareBandPar, infoSkordareManFall, infoSkordareManFallText, infoSkotareMaskinId, infoSkotareUtforare, infoSkotareUtforareNamn, infoSkotareBand, infoSkotareBandPar, infoSkotareLastreder, infoSkotareRisDirekt, infoSkotareKonfig, infoTrailerIn, infoTransportKommentar, infoMarkagareVed, infoMarkagareVedText, infoAnteckningar, infoSkotareExtraVagn, infoAreal, infoVolym, infoLarmLat, infoLarmLng, infoLarmBeskrivning, infoLarmKalla, infoLarmBekraftad, prognosSettings, manuellPrognos, traktData, stickvagSettings, checklistItems, generelltTillstand, infoSkotningsavstand, infoBasvagKravs, infoBasvagTimmar]);
  saveInfoRef.current = saveInfoToDb;

  // === Maskin-väljare (Fakta-fliken) — matas från dim_maskin ===
  // Valbar lista för en roll: rätt maskin_typ, aktiv (ej såld), klarar objektets typ.
  // NULL klarar_typ = okänt -> visas ändå (göms aldrig tyst).
  const maskinerForRoll = (roll: 'skordare' | 'skotare') => {
    const idag = new Date().toISOString().slice(0, 10);
    const objTyp = valtObjekt?.typ as string | undefined;
    return dimMaskiner
      .filter(m => m.maskin_typ === ROLL_MASKINTYP[roll])
      .filter(m => maskinAktiv(m, idag))
      .filter(m => maskinKlararTyp(m.klarar_typ, objTyp))
      .sort((a, b) => maskinModell(a).localeCompare(maskinModell(b), 'sv'));
  };
  useEffect(() => {
    if (!infoLoaded) return;
    if (infoSaveTimeoutRef.current) clearTimeout(infoSaveTimeoutRef.current);
    infoSaveTimeoutRef.current = setTimeout(() => saveInfoToDb(), 800);
    return () => { if (infoSaveTimeoutRef.current) clearTimeout(infoSaveTimeoutRef.current); };
  }, [saveInfoToDb, infoLoaded]);

  // Foto
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingPhotoMarkerId, setPendingPhotoMarkerId] = useState<string | number | null>(null);
  
  // Ångra
  const [history, setHistory] = useState<Marker[][]>([]);
  const [showUndo, setShowUndo] = useState(false);
  const undoTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  
  // Flytta symboler (drag & drop)
  const [draggingMarker, setDraggingMarker] = useState<string | number | null>(null);
  const [hasMoved, setHasMoved] = useState(false);
  const [dragStart, setDragStart] = useState<Point>({ x: 0, y: 0 });
  const justEndedDrag = useRef(false);
  // Refs for document-level event handlers (avoid stale closures)
  const draggingMarkerRef = useRef<string | number | null>(null);
  const hasMovedRef = useRef(false);
  const dragStartRef = useRef<Point>({ x: 0, y: 0 });

  // Rotera pilar
  const [rotatingArrow, setRotatingArrow] = useState<string | number | null>(null);
  const [rotationCenter, setRotationCenter] = useState<Point>({ x: 0, y: 0 });
  const rotatingArrowRef = useRef<string | number | null>(null);
  const rotationCenterRef = useRef<Point>({ x: 0, y: 0 });
  
  // Snabbval (senast använda)
  const [recentSymbols, setRecentSymbols] = useState<string[]>([]);
  
  // Redigera
  const [editingMarker, setEditingMarker] = useState<Marker | null>(null);
  // Spara redigera-kortets NUVARANDE innehåll (kommentar m.m.) SYNKRONT: commit till markers +
  // OMEDELBAR DB-upsert (saveMarkerToDb), inte bara den debouncade sync:en. Anropas vid blur OCH vid
  // VARJE stängning (bakgrund/X/✓) så texten aldrig tappas när kortet stängs före debounce-fönstret.
  // saveMarkerToDb + markers är deklarerade ovan (rad ~387/550) → ingen TDZ.
  const flushEditMarker = () => {
    const em = editingMarker;
    if (!em) return;
    setMarkers(prev => prev.map(m => m.id === em.id ? { ...em } : m));
    saveMarkerToDb(em);   // skriver hela markören (inkl. comment) till DB direkt
  };

  // Header
  const [headerExpanded, setHeaderExpanded] = useState(false);
  
  // Meny
  const [menuOpen, setMenuOpen] = useState(false);
  const [antalPrompt, setAntalPrompt] = useState<{ markerId: string; type: string } | null>(null);
  const [kodPrompt, setKodPrompt] = useState<string | null>(null);   // Grind: markerId vars hänglåskod planeraren just ska skriva
  const [menuTab, setMenuTab] = useState('symbols'); // symbols, lines, zones, arrows, settings
  const [subMenu, setSubMenu] = useState<string | null>(null); // För meny-i-meny
  const [menuHeight, setMenuHeight] = useState(0); // 0 = stängd, 300 = öppen, 600 = full
  const [activeCategory, setActiveCategory] = useState<string | null>(null); // Ny fullskärmsmeny
  
  // Rita
  const [isDrawMode, setIsDrawMode] = useState(false);
  const [drawType, setDrawType] = useState<string | null>(null);
  const [drawFarg, setDrawFarg] = useState<BasvagFarg | null>(null);   // basväg (mainRoad): vald färg för linjen som ritas
  // Basväg i Rita linje / Spåra med GPS: raden fäller ut färgvalet (senast valda förvald) och en knapp. Vilken lista som är utfälld; färgen läses från enheten när den fälls ut.
  const [basvagSteg, setBasvagSteg] = useState<'rita' | 'spara' | null>(null);
  const [basvagVal, setBasvagVal] = useState<BasvagVal>('blagul');
  const [currentPath, setCurrentPath] = useState<Point[]>([]); // SVG coords (behålls för kompatibilitet)
  const [currentDrawCoords, setCurrentDrawCoords] = useState<[number, number][]>([]); // [lng, lat] coords för MapLibre-ritning
  const [ritaHistoria, setRitaHistoria] = useState<[number, number][][]>([]);   // ↩ i Rita: koordinaterna FÖRE varje handling (ett tryck = en punkt, ett frihandsdrag = hela draget)
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawPaused, setDrawPaused] = useState(false); // Pausad mellan drag
  // "Redigera hörn": redigera path på BEFINTLIGA boundary-markörer (behåll id → nummer, anteckning och media följer med automatiskt). En justerad trakt har EN markör per Vida-traktdel och
  // delarna redigeras SAMTIDIGT (lib/traktTopologi: ett hörn som två delar delar är ETT hörn). redigeraGransRef = markörernas ögonblicksbild; redigeraGransIdn = id:n som döljs i renderingen
  // (3 sync-effekter) medan man redigerar. Tom lista = ingen redigering.
  const redigeraGransRef = useRef<{ markers: any[]; primar: string } | null>(null);
  const [redigeraGransIdn, setRedigeraGransIdn] = useState<string[]>([]);
  // Corner-drag ("dra hörnen"): aktivt läge + live-topologin i ref (pekar-handlarna läser stale-fritt) + siffrorna som visas live (del-id = markörens id → siffra).
  const [hornEditActive, setHornEditActive] = useState(false);
  const hornEditActiveRef = useRef(false);
  useEffect(() => { hornEditActiveRef.current = hornEditActive; }, [hornEditActive]);
  const hornTopRef = useRef<Topologi | null>(null);
  const hornNrRef = useRef<Map<string, string>>(new Map());
  const hornAngraRef = useRef<Topologi[]>([]);          // ångra-stapeln: topologin FÖRE varje handling, hela redigeringen (lib/traktTopologi skjutInSteg/angraSteg)
  const [hornAngraAntal, setHornAngraAntal] = useState(0);       // antal steg att ångra (styr Ångra-knappen)
  const [hornAntal, setHornAntal] = useState(0);                 // antal unika hörn just nu (listen säger det)
  const [hornDelarAntal, setHornDelarAntal] = useState(1);       // antal delar som redigeras samtidigt
  const [hornVal, setHornVal] = useState<number | null>(null);   // markerat hörn (tryck) → "Ta bort hörn" vid det
  const hornValRef = useRef<number | null>(null);
  const hornDragRef = useRef<{ id: number; finger: [number, number] | null } | null>(null);   // under ett drag: vilket hörn och var fingret är
  const [hornKvitto, setHornKvitto] = useState<{ text: string; ton: 'ok' | 'fel' } | null>(null);   // kvitto efter Justera gräns / Spara (visas också i planeringsläget, där körvyns kvitto inte ritas)
  const hornKvittoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hornKnappRef = useRef<HTMLDivElement | null>(null);       // "Ta bort hörn"-knappen följer hörnet imperativt (ingen omrendering av sidan per kartrörelse)
  // Freehand drawing refs (avoid stale closures in document-level listeners)
  const freehandCoordsRef = useRef<[number, number][]>([]);
  const freehandActiveRef = useRef(false);
  const senasteTouchRef = useRef(0);                      // klockslag för senaste touch-händelse i ritläget — musen som webbläsaren emulerar efter ett tryck ska ignoreras (lib/ritaPunkter)
  const senasteTryckRef = useRef<TryckPunkt | null>(null);   // senast godtagna tryck (skärm-px + tid) → samma tryck två gånger blir EN punkt
  const freehandStartScreenRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  
  // Skotning-markering (polygon-ritning för skotare)
  const [skotningDrawing, setSkotningDrawing] = useState(false);
  const [skotningCoords, setSkotningCoords] = useState<[number, number][]>([]);
  const [skotningPolygon, setSkotningPolygon] = useState<[number, number][] | null>(null);
  const [skotningPanel, setSkotningPanel] = useState(false);
  const [skotningHogar, setSkotningHogar] = useState<{ sortiment: string; volym: number; color: string; typ: 'virke' | 'grot' }[]>([]);
  const [skotningAntalHogar, setSkotningAntalHogar] = useState(0);
  const [skotningChecked, setSkotningChecked] = useState<Record<number, boolean>>({});
  const [skotningSparat, setSkotningSparat] = useState(false);
  const skotningCoordsRef = useRef<[number, number][]>([]); // hörn i GEO (lat/lng) — sanningen; skärm projiceras varje frame
  const skotningCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [skotningPunkter, setSkotningPunkter] = useState(0); // antal satta hörn (tryck-per-punkt) → styr "Klar"-knappen
  const skotningFinalizeRef = useRef<(() => void) | null>(null); // effektens slut-ringen-funktion, anropas av "Klar"
  // Speglar skotningDrawing till en ref (samma mönster som stickvagOversiktRef) så de EN-gång-
  // registrerade MapLibre-klickhanterarna kan dörrvakta sig under urvalsritning utan stale-closure.
  // Under ring-ritning ska varje tryck bli ett hörn — inga symbol-/zon-/linje-/hög-kort får öppnas.
  const skotningDrawingRef = useRef(false);
  useEffect(() => { skotningDrawingRef.current = skotningDrawing; }, [skotningDrawing]);
  // === PR B: egna områden (planeraren ritar en polygon som sparas som markering) ===
  const [omradeRitning, setOmradeRitning] = useState(false);     // ritläge aktivt
  const [omradePunkter, setOmradePunkter] = useState(0);         // antal satta hörn → styr "Klar"-knappen
  const omradeRitningHandleRef = useRef<PolygonRitningHandle | null>(null); // effektens ritning-handle ("Klar" anropar .finalize)
  const omradeRitningRef = useRef(false);                        // spegel för stale-closure-dörrvakt i klickhanterarna
  useEffect(() => { omradeRitningRef.current = omradeRitning; }, [omradeRitning]);
  const [skotningReload, setSkotningReload] = useState(0);
  const [skordarKopplingNr, setSkordarKopplingNr] = useState(0);   // +1 när skördarens objekt kopplats: skotarens Kvar läser om
  const [kvarData, setKvarData] = useState<{ sortiment: string; total: number; uttag: number; kvar: number; color: string }[]>([]);
  // Ångra senaste uttag: bump:as BARA vid ångra → loadHogar kör om (högarna kommer tillbaka). ALDRIG
  // vid spara (då gör save-handlern en lokal kartuppdatering; en om-körning skulle ta tillbaka högarna).
  const [hogarReload, setHogarReload] = useState(0);
  // Senaste "Spara uttag"-batchen på objektet (grupperad på identisk registrerad_at) → knappens etikett + delete-nyckel.
  const [sistaUttag, setSistaUttag] = useState<{ count: number; volym: number; registrerad_at: string } | null>(null);
  const hogarFeaturesRef = useRef<any[]>([]);
  const grotFeaturesRef = useRef<any[]>([]);
  const generatePieIconRef = useRef<((sortimentData: Record<string, number>, size: number, fallbackColor?: string) => ImageData) | null>(null);
  const [valdHog, setValdHog] = useState<{
    volym: number; stammar: number; datum: string; tradslag: string;
    sortimentVolym: Record<string, number>; coords: [number, number];
    isGrot?: boolean;
  } | null>(null);
  const pulseFrameRef = useRef<number>(0);

  // Multi-select högar
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedHogarIdx, setSelectedHogarIdx] = useState<Set<number>>(new Set());
  const [multiSelectPanel, setMultiSelectPanel] = useState(false);
  const [multiSelectSparat, setMultiSelectSparat] = useState(false);
  const [multiSelectChecked, setMultiSelectChecked] = useState<Record<number, boolean>>({});
  const featureClickedRef = useRef(false); // Förhindra att handleMapClick rensar efter feature-klick
  const hogKortRef = useRef<(c: [number, number]) => boolean>(() => false); // prickläget: tryck på en hög öppnar Tagen / Ligger kvar (sätts längre ned)


  // Zoner
  const [isZoneMode, setIsZoneMode] = useState(false);
  const [zoneType, setZoneType] = useState<string | null>(null);
  // Gallringszon: huvudträdslaget väljs i pickern (Tall/Gran/Löv) FÖRE ritning → zonen föds färgad.
  const [gallringTradslag, setGallringTradslag] = useState<string | null>(null);
  const [gallringExpanded, setGallringExpanded] = useState(false); // pickern: "Gallring" utfälld med trädslagsval

  // Pilar
  const [isArrowMode, setIsArrowMode] = useState(false);
  const [arrowType, setArrowType] = useState<string | null>(null);
  
  // Skala och mätning
  // Beräkna meter per pixel baserat på kartans zoom-nivå och latitud
  // Formel: 156543.03392 * cos(lat * PI / 180) / (2^zoom)
  const scale = 156543.03392 * Math.cos(mapCenter.lat * Math.PI / 180) / Math.pow(2, mapZoom);
  const [showMeasurements, setShowMeasurements] = useState(true);
  const [measureMode, setMeasureMode] = useState(false);
  const [measureAreaMode, setMeasureAreaMode] = useState(false); // Ytmätning
  const [measurePath, setMeasurePath] = useState<Point[]>([]); // (vestigial — gamla skärmkoord-systemet)
  const [isMeasuring, setIsMeasuring] = useState(false);

  // === RISA-DEL på basväg (två-tapp) ===
  const [risaMarkMode, setRisaMarkMode] = useState(false);                  // aktivt två-tapp-läge
  const [risaMarkRoadId, setRisaMarkRoadId] = useState<string | number | null>(null); // vald basväg
  const [risaTaps, setRisaTaps] = useState<[number, number][]>([]);         // uppsamlade tapp (lng/lat)

  // Spegla "ritar/placerar just nu" i upptagenRef → refetchMarkers ser aktuellt läge utan att ligga i
  // deps. MÅSTE stå här (efter measureAreaMode m.fl. deklarerats ovan) — låg tidigare ~rad 477 vilket
  // gav TDZ ("Cannot access before initialization") eftersom deps-arrayen läser dessa consts vid render.
  // "Upptaget" = ALLT osparat/pågående arbete som en refetch aldrig får avbryta eller skriva över:
  // ritning, zon, pil, symbol-placering, mätning, larm-placering — OCH öppet symbol-kort
  // (markerMenuOpen) samt kort där man skriver kommentar (editingMarker). De två sista lades till
  // efter att refetch (#331/#336) råkade stänga öppna kort och tappa kommentarer mitt i skrivning.
  useEffect(() => {
    ritlageRef.current = isDrawMode || isZoneMode;
    upptagenRef.current = isDrawing || currentDrawCoords.length > 0 || isDrawMode || isZoneMode
      || isArrowMode || !!selectedSymbol || larmPlacering || measureMode || measureAreaMode
      || markerMenuOpen != null || editingMarker != null || risaMarkMode;
  }, [isDrawing, currentDrawCoords.length, isDrawMode, isZoneMode, isArrowMode, selectedSymbol, larmPlacering, measureMode, measureAreaMode, markerMenuOpen, editingMarker, risaMarkMode]);

  // ↩-historiken hör till EN ritning: ny typ/nytt läge eller avslut börjar om. Koordinater som lästs in i förväg (Förläng) är utgångsläget och går inte att ångra.
  useEffect(() => { setRitaHistoria([]); }, [isDrawMode, isZoneMode, drawType, zoneType]);

  // Geo-mätning: committad path i lng/lat (sanning för siffran), live-drag i ref (ingen re-render
  // per punkt), och ett ref till siffer-etiketten för live-uppdatering under drag.
  const [measureGeo, setMeasureGeo] = useState<[number, number][]>([]);
  // Låst/klar mätning: efter "Klar" blir måttet kvar synligt på kartan (yta = area vs avstånd)
  // tills man trycker Rensa. null = ingen låst mätning (man är i klick-läget eller helt av).
  const [measureLocked, setMeasureLocked] = useState<{ yta: boolean } | null>(null);
  
  // GPS
  const [isTracking, setIsTracking] = useState(false);
  const [gpsPaused, setGpsPaused] = useState(false); // Paus för linjespårning
  const gpsPausedRef = useRef(false); // Ref för closure
  
  // Synka gpsPausedRef med gpsPaused state
  useEffect(() => {
    gpsPausedRef.current = gpsPaused;
  }, [gpsPaused]);
  
  // GPS-POSITIONEN bor UTANFÖR React (lib/gpsLive): position {lat, lon}, noggrannhet (m), kurs (lugn GPS-kurs) och tid för senaste fix. En fix (~1 Hz) får därför inte sidan att
  // rendera om — det som beror på positionen prenumererar (`useGpsEffekt`, `useGpsAvledd`, hooks som får `gps`). Läs ALLTID `gps.pos()` när det behövs, aldrig en kopia från en rendering.
  const [gps] = useState(() => skapaGpsLive());
  const [gpsMapPosition, setGpsMapPosition] = useState<Point>({ x: 200, y: 300 }); // Var på kartan GPS-punkten är
  // Senast kända GPS-fix — pricken ritar ALLTID denna → blankar aldrig när gps.pos()
  // tillfälligt är null (mellan fixar / precis efter en reload). Uppdateras vid varje giltig fix.
  const lastKnownPositionRef = useRef<{ lat: number; lon: number } | null>(null);
  // GPS-status som SURFAS till UI (aldrig sväljs) + tidsstämpel på senaste fix.
  const [gpsStatus, setGpsStatus] = useState<{ kind: 'searching' | 'ok' | 'error'; code?: number; at: number } | null>(null);
  const [gpsFixAt, setGpsFixAt] = useState<number | null>(null);
  // Minns att föraren aktiverat plats (localStorage) → GPS auto-startar nästa gång appen öppnas,
  // precis som "Aktivera kompass". På iOS standalone gejtar detta det passiva mount-anropet nedan.
  const [platsAktiverad, setPlatsAktiverad] = useState<boolean>(() => { try { return typeof localStorage !== 'undefined' && localStorage.getItem('gps-aktiverad') === '1'; } catch { return false; } });
  // GPS-KÄLLA (lib/gpsKalla): Web Serial (maskindator) eller geolocation (telefon). gpsFixFarsk=false →
  // fix tappad (serial: ingen giltig RMC på 5 s) → pricken dämpas och inga punkter loggas. Ingen text förrän "GPS saknas" (60 s, lib/gpsSaknas).
  const [gpsFixFarsk, setGpsFixFarskRaw] = useState(true);
  // Refen följer setters direkt (inte först vid nästa rendering): GPS-hanteraren avstår från ett setState som inte ändrar något, så en fix aldrig väcker sidan i onödan.
  const gpsFixFarskRef = useRef(true);
  const setGpsFixFarsk = useCallback((v: boolean) => { gpsFixFarskRef.current = v; setGpsFixFarskRaw(v); }, []);
  // "GPS saknas": ingen giltig fix på över en minut medan körvyn är öppen (lib/gpsSaknas). Ingen text alls med bra fix.
  const senasteGiltigFixRef = useRef<number | null>(null);
  const [gpsSaknasNu, setGpsSaknasNuRaw] = useState(false);
  const gpsSaknasNuRef = useRef(false);
  const setGpsSaknasNu = useCallback((v: boolean) => { gpsSaknasNuRef.current = v; setGpsSaknasNuRaw(v); }, []);
  const gpsLangVidFixRef = useRef<() => void>(() => {});
  const [gpsKallaTyp, setGpsKallaTyp] = useState<'serial' | 'geolocation' | 'ingen'>('ingen');
  const [serialGpsAktiv, setSerialGpsAktiv] = useState<boolean>(() => serialGpsVald());   // användaren har valt serial-GPS
  const [valjerPort, setValjerPort] = useState(false);   // portval pågår (knapp i inställningar)
  const [portFel, setPortFel] = useState<string | null>(null);
  // Serial-GPS: baudrate per enhet (lib/gpsBaud) + åldersvakten. Client-only (localStorage) → läses i effekt, inte i initializern.
  const [gpsBaudVal, setGpsBaudValState] = useState<BaudVal>('auto');
  const [gpsBaudHittad, setGpsBaudHittad] = useState<number | null>(null);   // baudrate Auto hittade vid senaste portval
  const [provarBaud, setProvarBaud] = useState<number | null>(null);          // portval/Auto provar just nu den här baudraten
  // GPS-data är fördröjd: NMEA-tiden (GGA/RMC) ligger så här många ms EFTER datorns klocka (lib/gpsKalla, > 30 s). null = inte fördröjd.
  const [gpsFordrojdMs, setGpsFordrojdMsRaw] = useState<number | null>(null);
  const gpsFordrojdRef = useRef<number | null>(null);
  const setGpsFordrojdMs = useCallback((v: number | null) => { gpsFordrojdRef.current = v; setGpsFordrojdMsRaw(v); }, []);
  useEffect(() => { setGpsBaudValState(hamtaBaudVal()); setGpsBaudHittad(hamtaHittadBaud()); }, []);
  const [webSerialStott, setWebSerialStott] = useState(false);   // client-only → undvik hydration-mismatch
  useEffect(() => { setWebSerialStott(harWebSerial()); }, []);
  // Enhet→maskin: vilken maskin ÄR den här datorn (maskindatorn). localStorage per enhet.
  // Client-only init (localStorage) → sätts i effekt, inte i useState-initializern (hydration).
  const [enhetMaskinId, setEnhetMaskinIdState] = useState<string | null>(null);
  // enhetMaskinLast: localStorage är läst (före det vet vi inte om enheten saknar maskin → frågan får inte blinka till).
  const [enhetMaskinLast, setEnhetMaskinLast] = useState(false);
  const [maskinFragaHoppad, setMaskinFragaHoppad] = useState(false);     // "Till appen" på frågan tidigare i den här sessionen
  const [valjMaskinBegard, setValjMaskinBegard] = useState(false);       // felskärmens "Välj maskin" → visa frågan även utan serial-GPS
  useEffect(() => {
    setEnhetMaskinIdState(hamtaEnhetMaskin());
    try { setMaskinFragaHoppad(typeof sessionStorage !== 'undefined' && sessionStorage.getItem(FRAGA_HOPPAD_NYCKEL) === '1'); } catch { /* */ }
    // ?valjmaskin=1: felskärmens "Välj maskin" → visa frågan även på en dator utan serial-GPS-flagga
    try { if (new URLSearchParams(window.location.search).has('valjmaskin')) setValjMaskinBegard(true); } catch { /* */ }
    setEnhetMaskinLast(true);
  }, []);
  // ?installningar=1: startsidans "Inställningar" öppnar planeringens inställningsark (kompass, tillstånd, karta, GPS-källa). Parametern tas bort direkt.
  useEffect(() => {
    try {
      const u = new URL(window.location.href);
      if (u.searchParams.get('installningar') !== '1') return;
      setActiveCategory('settings'); setMenuOpen(true);
      u.searchParams.delete('installningar');
      window.history.replaceState(null, '', u.pathname + u.search + u.hash);
    } catch { /* */ }
  }, []);
  const valjEnhetMaskin = useCallback((maskinId: string | null) => {
    sattEnhetMaskin(maskinId);
    setEnhetMaskinIdState(maskinId);
  }, []);

  // === "Öppna som maskin" (admin, /maskin?som=): kör appen som en maskindator med vald maskin, UTAN simulering ===
  // Datorns GPS används ALDRIG (gpsKalla i fast läge, se app/maskin/page.tsx) — startpositionen är maskinens senast kända
  // hyttspår-punkt. testlageAktivRef spärrar ALLA
  // DB-skrivningar (hyttspår, tilldelning, status, maskin_logg) så inget skrivs medan man visar som maskin.
  const [testlage, setTestlage] = useState<{ maskinId: string; etikett: string } | null>(null);
  const testlageAktivRef = useRef(false);
  useEffect(() => { testlageAktivRef.current = !!testlage; }, [testlage]);


  // Maskinläge = ENHETEN är en maskindator (serial-GPS) ELLER admin visar som maskin. Styr vyn
  // (förarlista + maskindator-flöde) oavsett inloggad roll; rollen styr bara rättigheter. Se [[visaForarlista]].
  // En enhet med vald maskin ÄR en maskindator (även om serial-GPS:en tappats) — startsidan skickar den hit i maskinläge.
  const maskinlage = arMaskinlage(serialGpsAktiv, !!testlage, enhetMaskinId);
  useGlasLage(maskinlage);   // glas eller solid på kartans kontroller (lib/glasLage): maskinläget är solid tills glas är mätt på hytthårdvara
  // Enhetens roll ur MASKINREGISTRET (aldrig tilldelningsfält, aldrig en tyst reserv). null = okänd → ingen körvy öppnas på gissning.
  const enhetRoll = enhetMaskinId ? rollForMaskin(dimMaskiner, enhetMaskinId) : null;
  const enhetRollRef = useRef(enhetRoll);
  enhetRollRef.current = enhetRoll;

  // === "Öppna som maskin": /maskin?som=<maskin_id> (admin) — ersätter inställnings-raden ===
  // /maskin-routen lägger ?som= i MaskinSomContext (null på /planering). Beslutet (lib/maskinSom) avgör:
  // vanta → bara loggan (aldrig planeringsvyn), tillat → maskinläge som den maskinen, avvisa → ärlig felskärm.
  const maskinSomParam = useContext(MaskinSomContext);
  const [maskinSomVantatForLange, setMaskinSomVantatForLange] = useState(false);
  useEffect(() => {
    if (!maskinSomParam) return;
    const t = setTimeout(() => setMaskinSomVantatForLange(true), VANTA_MAX_MS);
    return () => clearTimeout(t);
  }, [maskinSomParam]);
  const maskinSomBeslut = beslutaMaskinSom({
    som: maskinSomParam,
    rollLaddar: medarbetareLaddar,
    roll: currentMedarbetare?.roll ?? null,
    maskinIds: dimMaskiner.length > 0 ? dimMaskiner.map((m) => m.maskin_id) : null,   // [] = ej laddat än
    vantatMs: maskinSomVantatForLange ? VANTA_MAX_MS : 0,
  });

  // === Maskinfrågan "Vilken maskin är det här?" — serial-GPS (eller "Välj maskin" på en felskärm) men ingen maskin vald ===
  // Ersätter det som tidigare blev en död/svart start: utan maskin vet appen inte rollen, objektet eller vems hyttspår det är.
  const maskinFragaSynlig = enhetMaskinLast && !enhetMaskinId && !testlage && !maskinSomParam
    && ((serialGpsAktiv && !maskinFragaHoppad) || valjMaskinBegard);
  // === Objektval i planeringsvyn (telefon/dator): listan är ett ark/panel över kartan, och vyn minns senaste objektet ===
  // Adressen/minnet gäller INTE maskinläget och /maskin (maskinen har sitt eget minne och sin start). Utan valt objekt visar maskinläget samma
  // karta med listan som planeringsvyn (anvandObjektListaUtanObjekt), men ett val öppnar körvyn (valjObjektIMaskin).
  // Hooken väntar tills enheten vet att den inte är en maskindator (enhetMaskinLast) och att inloggningen är läst.
  const nyttObjektval = !maskinlage && !maskinSomParam;
  const planeringsObjektAktiv = enhetMaskinLast && nyttObjektval && !maskinFragaSynlig && !medarbetareLaddar;
  const [objektListaOppen, setObjektListaOppen] = useState(false);
  const svepFranListaRef = useRef(false);   // sant mellan ett val i listan och objektets centrering (page.centreraPaObjekt)
  const [listPrickar, setListPrickar] = useState<KartPrickar | null>(null);   // objekten som prickar på kartan medan listan är öppen (lib/objektKarta)
  const { startKlar: planeringsStartKlar } = usePlaneringsObjekt<any>({
    aktiv: planeringsObjektAktiv,
    anvandarId: planeringsObjektAktiv ? (currentMedarbetare?.id ?? 'okand') : null,   // inloggad men utan medarbetarrad → minnet gäller enheten
    hoppaStartval: !!pendingRestore,                                                     // auto-uppdateringen återställer objektet (pendingRestore nedan)
    valtObjektId: valtObjekt?.id ?? null,
    hamtaObjekt: hamtaPlaneringsObjekt,
    onValj: (o) => { setValtObjekt(o); if (o) { setPan({ x: screenSize.width / 2, y: screenSize.height / 2 }); setZoom(1); } },
  });
  // Kan starten inte fortsätta (registret gick inte att hämta / maskinen finns inte / saknar roll) → text + väg vidare, aldrig svart.
  const idagISOStr = new Date().toISOString().slice(0, 10);
  const startHinderNu = (maskinlage && enhetMaskinId)
    ? startHinder({ enhetMaskinId, registerStatus: dimMaskinerStatus, register: dimMaskiner, idagISO: idagISOStr })
    : null;

  // === Maskindator-STARTSEKVENS (svart → översikt över traktgränsen → EN flyTo → objekt). Ren tillståndsmaskin
  // i lib/maskinstart. INGEN logga/text i sekvensen — loggan finns bara i felskärmarna. ===
  const [startSekvensStart, setStartSekvensStart] = useState<number | null>(null);  // när sekvensen startade
  const [startSekvensNu, setStartSekvensNu] = useState(0);                           // tickande klocka (driver faserna)
  const [startPosMs, setStartPosMs] = useState<number | null>(null);                 // när en position blev känd (senast kända ELLER riktig fix)
  const [startKartaRedo, setStartKartaRedo] = useState<number | null>(null);         // kartan målad i översiktsläge (bakom svart)
  const [startIngenKarta, setStartIngenKarta] = useState(false);                     // beslutet blev förarlista → ingen karta
  const [startFlygStart, setStartFlygStart] = useState<number | null>(null);         // flygningen startade
  const [startDold, setStartDold] = useState(false);                                 // overlayen avmonterad efter 'klar'
  const vidaFel = useVidaLagerFel(valtObjekt?.id ?? null);   // hämtfel på Vidas lager → raden "Vidas lager saknas …" + nytt försök (hooken ligger här: före effekten som hämtar)
  const [traktGeoHamtadFor, setTraktGeoHamtadFor] = useState<string | null>(null);   // objekt-id vars trakt-geometri-svar kommit (finns ELLER saknas)
  // "Ladda ner trakten" (lib/kartNedladdning): när traktens geometri kommit sparas kartrutorna runt den i enheten — kartan kommer direkt, också utan täckning.
  // Ytan = Vidas traktgräns; saknas den, en ruta runt objektets punkt. Först när geometrisvaret kommit (annars laddas fel yta ner).
  const kartNedBbox = useMemo(() => {
    if (!valtObjekt?.id || traktGeoHamtadFor !== valtObjekt.id) return null;
    const b = traktBbox(traktGeo);
    if (b) return b;
    const lat = Number((valtObjekt as any).lat), lng = Number((valtObjekt as any).lng);
    return Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 ? punktBbox(lat, lng) : null;
  }, [valtObjekt?.id, traktGeoHamtadFor, traktGeo]); // eslint-disable-line react-hooks/exhaustive-deps
  const kartNedladdning = useLaddaNerTrakt({ objektId: valtObjekt?.id ?? null, bbox: kartNedBbox, aktiv: !!valtObjekt?.id });
  // Trakterna man SKA till laddas ner i bakgrunden (lib/hooks/useBakgrundsNedladdning): maskinen sin kö, planeraren alla pågående och planerade. Aldrig i testläget.
  useBakgrundsNedladdning({ roll: testlage ? null : maskinlage ? 'maskin' : isAdminRiktig ? 'planerare' : null, maskinId: enhetMaskinId, oppenId: valtObjekt?.id ? String(valtObjekt.id) : null, ritad: mapType === 'ritad' });
  const startFixFarskSattRef = useRef(false);
  const startOversiktSattRef = useRef(false);                                        // översikten är satt (en gång)
  const startFlygGjordRef = useRef(false);
  // Ska 'Hela trakten' öppnas av sig själv på den här trakten? 'visa' = flygningen ner till maskinen hoppas över (kartan går rakt till hela trakten,
  // Börja köra flyger sedan ner). null = vet inte än (markeringar/kvitton läses). Skrivs i render där överblickens beslut räknas.
  const oversiktKommerRef = useRef<'visa' | 'inte' | null>(null);
  const flygVantarSedanRef = useRef<number | null>(null);                                           // flygningen är gjord (EN flyTo)
  const startRadSenasteRef = useRef<string | null>(null);
  const startKameraLasRef = useRef(false);                                           // true → sekvensen äger kameran (läses av async-kod)
  const startPosRef = useRef<{ lat: number; lon: number } | null>(null);             // flygmålet när ingen riktig fix finns (SENAST KÄNDA position, aldrig i gps)
  const startFasRef = useRef<string | null>(null);                                   // aktuell fas (läses av kameraloggen)
  const startKameraAssertGjordRef = useRef(false);                                   // körvyns kameralage lagt EN gång när låset släppts
  const traktTonatForRef = useRef<string | null>(null);                              // objekt vars traktgräns redan tonat in

  // Senast kända position per enhet: läs vid start (dämpad GPS-prick i översikten), spara vid stängning.
  // TESTFLIKEN (/maskin?som=) rör aldrig datorns lokala maskinPos — varken läser eller skriver (den utlagda
  // positionen är maskinens hyttspår, inte något den här datorn "vet").
  useEffect(() => {
    if (!enhetMaskinId) return;
    if (maskinSomParam || testlageAktivRef.current) return;
    try {
      const p = tolkaSparadPosition(localStorage.getItem(MASKINPOS_NYCKEL(enhetMaskinId)));
      if (p && !lastKnownPositionRef.current) lastKnownPositionRef.current = p;
    } catch { /* */ }
    const spara = () => { try { const p = lastKnownPositionRef.current; if (p) localStorage.setItem(MASKINPOS_NYCKEL(enhetMaskinId), JSON.stringify(p)); } catch { /* */ } };
    const onHide = () => { if (document.visibilityState === 'hidden') spara(); };
    window.addEventListener('pagehide', spara);
    document.addEventListener('visibilitychange', onHide);
    return () => { spara(); window.removeEventListener('pagehide', spara); document.removeEventListener('visibilitychange', onHide); };
  }, [enhetMaskinId, maskinSomParam]);

  // === Maskindator-start (förarflöde sektion A) ===
  // En bunden maskindator (enhetMaskin + serial-GPS) öppnar rätt objekt utan tryck: GPS-position →
  // valjObjektForPosition → tilldelad = körvy direkt; ej tilldelad = bekräftelsekort; ingen fix = tilldelat.
  const maskindatorStartGjordRef = useRef(false);                 // en gång per app-laddning
  const maskindatorFragatRef = useRef<Set<string>>(new Set());    // redanFragat per objektId (denna session)
  const maskindatorObjektRef = useRef<any[]>([]);                 // laddade objekt (+geometri) för by-id och 200 m-kollen
  const [maskindatorGeoKlar, setMaskindatorGeoKlar] = useState(false);   // kandidaterna (+traktgräns) är laddade OK (inte bara försökta) → avstämningen mot riktig fix kan räkna
  const avstamningsMinneRef = useRef<AvstamningsMinne>(NYTT_AVSTAMNINGSMINNE);   // LÖPANDE avstämning (lib/objektAvstamning): samma annat objekt i följd
  const avstamningPagarRef = useRef(false);                       // true medan bytet/kortet hämtar objektets hela rad (async-fönster → ingen dubbelutlösning)
  const kandidatStoppRef = useRef<(() => void) | null>(null);     // kandidatladdaren (lib/objektKandidater): försöker igen tills det går, laddar om var 5:e minut
  const maskindatorKmInneRef = useRef<{ km: number; last: { lat: number; lng: number } | null }>({ km: 0, last: null });
  const [maskindatorKort, setMaskindatorKort] = useState<
    { objektId: string; namn: string; typText: string; areal: number | null; volymKvar: number | null; roll: 'skordare' | 'skotare' } | null
  >(null);
  const [maskindatorSparar, setMaskindatorSparar] = useState(false);
  const [maskindatorBesked, setMaskindatorBesked] = useState<string | null>(null);
  const maskindatorBeskedMsRef = useRef(3500);   // hur länge beskedet står kvar; "Bytte till …" 3,5 s, VO-numret efter Starta jobb längre (det ska hinna knappas in)
  useEffect(() => { if (!maskindatorBesked) return; const t = setTimeout(() => { setMaskindatorBesked(null); maskindatorBeskedMsRef.current = 3500; }, maskindatorBeskedMsRef.current); return () => clearTimeout(t); }, [maskindatorBesked]);
  const visaLangtBesked = useCallback((text: string) => { maskindatorBeskedMsRef.current = 12000; setMaskindatorBesked(text); }, []);

  // === "Inget objekt här — Starta jobb?" (maskindatorn står där inget objekt finns) ===
  // Kortet visas när startens beslut blev förarlistan och en RIKTIG fix säger att inget objekt ligger här (traktgräns, eller punkt inom 300 m), kandidaterna laddats OK
  // och inget är tilldelat/senast valt (annars hade körvyn öppnats). Svarar ingen loggas spåret ändå (objekt_id NULL på maskinen, `utanObjektLogg`) — skyddsnätet.
  const [ingetObjektKort, setIngetObjektKort] = useState<{ lat: number; lng: number; roll: 'skordare' | 'skotare' } | null>(null);
  const [utanObjektLogg, setUtanObjektLogg] = useState<{ roll: 'skordare' | 'skotare' } | null>(null);
  const [ingetObjektSparar, setIngetObjektSparar] = useState(false);
  const [ingetObjektFel, setIngetObjektFel] = useState<string | null>(null);
  const ingetObjektFragatRef = useRef(false);   // en gång per app-laddning

  // Öppna körvyn på ett objekt i en roll (loggningen startar av hyttspår-effekten).
  const oppnaKorvyPa = useCallback((obj: any, roll: 'skordare' | 'skotare') => {
    if (!obj) return;
    setValtObjekt(obj);
    setKorvyForceRoll(roll);
    setKorvyActive(true);
  }, []);

  // Volym kvar att köra (skotare: skördat − skotat; skördare: planerat − skördat). null = okänt.
  const berakVolymKvar = useCallback((o: any, roll: 'skordare' | 'skotare'): number | null => {
    const n = (v: any) => (typeof v === 'number' && isFinite(v) ? v : null);
    if (roll === 'skotare') {
      const total = n(o?.volym_skordad) ?? n(o?.volym_planerad) ?? n(o?.volym);
      return total == null ? null : Math.max(0, total - (n(o?.volym_skotad) ?? 0));
    }
    const total = n(o?.volym_planerad) ?? n(o?.volym);
    return total == null ? null : Math.max(0, total - (n(o?.volym_skordad) ?? 0));
  }, []);

  const visaMaskindatorKort = useCallback((o: any, roll: 'skordare' | 'skotare') => {
    setMaskindatorKort({
      objektId: o.id,
      namn: o.namn ?? '',
      typText: typLabel(objektHuvudtyp({ typ: o.typ, grot: o.grot })),
      areal: typeof o.areal === 'number' ? o.areal : null,
      volymKvar: berakVolymKvar(o, roll),
      roll,
    });
  }, [berakVolymKvar]);

  // "Ja" på bekräftelsekortet (eller implicit ja vid >200 m): tilldela maskinen, status pågående,
  // durabel logg-rad (förman-visning i följd-PR), stäng kortet. Körvyn är redan öppen och loggar.
  const maskindatorJa = useCallback(async () => {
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
      const idx = maskindatorObjektRef.current.findIndex((o) => o.id === kort.objektId);
      if (idx >= 0) maskindatorObjektRef.current[idx] = { ...maskindatorObjektRef.current[idx], [col]: enhetMaskinId, status: 'pagaende' };
      if (navigator.vibrate) navigator.vibrate([20, 40, 20]);
      setMaskindatorKort(null);
    } finally {
      setMaskindatorSparar(false);
    }
  }, [maskindatorKort, maskindatorSparar, enhetMaskinId]);

  // "Annat objekt": logga att vi frågat (så kortet inte plöjer upp igen denna session), stäng körvyn,
  // gå till listan. Nästa app-start frågar igen (persistent skydd = tilldelning, inte detta).
  const maskindatorAnnat = useCallback(() => {
    if (maskindatorKort) maskindatorFragatRef.current.add(maskindatorKort.objektId);
    setMaskindatorKort(null);
    setKorvyActive(false);
    setKorvyForceRoll(null);
    setValtObjekt(null);
  }, [maskindatorKort]);

  // === PWA-install på skrivbordet (Chrome/Edge) ===
  // Fånga beforeinstallprompt → spara eventet så vi kan trigga install-dialogen från
  // en egen knapp. Rad visas bara när prompten fångats OCH ej standalone (installerad).
  const installPromptRef = useRef<any>(null);
  const [installPromptFangad, setInstallPromptFangad] = useState(false);
  const [arStandalone, setArStandalone] = useState(false);
  useEffect(() => {
    const onBeforeInstall = (e: any) => { e.preventDefault(); installPromptRef.current = e; setInstallPromptFangad(true); };
    const onInstalled = () => { installPromptRef.current = null; setInstallPromptFangad(false); setArStandalone(true); };
    const uppdateraStandalone = () => setArStandalone(erStandalone());
    uppdateraStandalone();
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    let mq: MediaQueryList | null = null;
    try { mq = window.matchMedia('(display-mode: standalone)'); mq.addEventListener?.('change', uppdateraStandalone); } catch { /* */ }
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      try { mq?.removeEventListener?.('change', uppdateraStandalone); } catch { /* */ }
    };
  }, []);
  const installeraApp = useCallback(async () => {
    const ev: any = installPromptRef.current;
    if (!ev) return;
    try { ev.prompt(); await ev.userChoice; } catch { /* användaren avbröt */ }
    // Prompt-eventet kan bara användas en gång → nolla oavsett val.
    installPromptRef.current = null;
    setInstallPromptFangad(false);
  }, []);
  // Portval (kräver användargest): requestPort → testa 5 s → spara. Fel visas tydligt, låt välja om.
  const valjGpsPort = useCallback(async () => {
    setPortFel(null); setValjerPort(true);
    try {
      // Auto provar baudraterna högst först tills giltiga meningar kommer (visas som "Testar N baud…"); fast baudrate öppnar med den.
      const res = await valjSerialPort((baud) => setProvarBaud(baud));
      setGpsBaudHittad(hamtaHittadBaud());
      if (res.ok) { setSerialGpsAktiv(true); setPortFel(null); }   // dep → passiva watchern startar om på serial
      else { setPortFel(res.fel || 'Ingen GPS på denna port.'); }
    } finally { setValjerPort(false); setProvarBaud(null); }
  }, []);
  // Baudrate bytt i GPS-källa-kortet: spara per enhet och starta om serial-källan med den (porten stängs och öppnas på nytt).
  const bytGpsBaud = useCallback((val: BaudVal) => {
    setGpsBaudValState(val);
    void sattBaudValOchStartaOm(val);
  }, []);
  const kopplaBortGpsPort = useCallback(() => { glomSerialGps(); setSerialGpsAktiv(false); setPortFel(null); setGpsFixFarsk(true); setGpsFordrojdMs(null); }, []);

  // === PASSIV GPS-WATCHER (sätter positionen (gps) automatiskt vid mount) ===
  // Befintliga toggleTracking/startGpsTracking startar SINA EGNA watchers för
  // körspår-inspelning — denna är bara för passiv positionsuppdatering så att
  // GPS-pricken, Körvy och proximity-systemet alltid har en position att jobba med.
  // Matchar /gps-test-mönstret som bevisat fungerar på telefon.
  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    // iOS STANDALONE-GEJT: hoppa över detta icke-gest-anrop tills föraren tryckt "Aktivera plats"
    // (annars avfärdar iOS tyst UTAN prompt → ingen Plats-rad, ingen GPS). Har hen redan aktiverat
    // (localStorage) är tillståndet beviljat → auto-start OK. Desktop/Safari-flik: kör alltid.
    // (Serial-GPS behöver ingen geolocation-behörighet, men gejten är ofarlig — den släpper igenom desktop.)
    if (isIOSStandalonePWA() && !platsAktiverad && !serialGpsAktiv) return;
    // GPS-KÄLLAN väljer Web Serial (maskindator) eller geolocation (telefon) internt. onFix sätter samma
    // state som förr; giltig=false → dämpa (uppdatera INTE positionen → inga punkter loggas).
    const sisteGiltig = { t: 0 };
    // GPS-TAKTEN (lib/gpsTakt): en maskin kan skicka 8–23 fixar i sekunden (Giant ~8 Hz, H8 ~23 Hz via Eltima), och varje fix körde kameraföljet, larmen, markörerna och minikartan.
    // Grinden sitter FÖRST: dubbletter, för tidiga fixar och steg under en halv meter kastas innan något annat körs; högst ~2 fixar i sekunden behandlas, och det är alltid den NYASTE.
    let takt = nyttTakt();
    let vantandeFix: GpsFix | null = null;   // nyaste fixen som kastades för att den kom för tidigt (släpps av sekund-timern nedan om ingen nyare kommer)
    const taktKonfig = hamtaTaktKonfig();
    const behandlaFix = (fix: GpsFix & { lat: number; lng: number }) => {
        rakna('fixTagen');   // behandlade fixar (fixIn − fixTagen − fixDubblett = fixSlappt: kastade av takten)
        senasteGiltigFixRef.current = Date.now();   // "GPS saknas"-raden: tid sedan sista giltiga fix
        gpsLangVidFixRef.current();   // Windows-notisen "GPS saknas": nollar och armar 30 s-timern (lib/hooks/useGpsSaknasLang)
        if (gpsSaknasNuRef.current) setGpsSaknasNu(false);   // GPS tillbaka → raden bort direkt (bara när den visas: en fix får inte väcka sidan i onödan)
        // GPS-KURSEN (NMEA VTG/RMC) matar körvyns rotation när kompassen saknas (maskindator).
        // Utan detta stod kartan norr-upp på PC (deviceorientation finns inte där).
        // LUGN KURS (lib/korvyKurs, Martin 2026-11-16): kursen räknas ur hur maskinen FLYTTAT SIG, inte rakt ur GPS:ens kurs vid varje fix – den
        // hoppar av bruset när maskinen står still och arbetar, och då snurrade pilen och kartan. GPS:ens egen kurs används bara tills maskinen rört sig.
        const kl = stegaKurs(kursLageRef.current, { lat: fix.lat, lon: fix.lng });
        let kurs: number | undefined;   // undefined = oförändrad
        if (kl !== kursLageRef.current) { kursLageRef.current = kl; if (kl.kurs != null) kurs = kl.kurs; }
        else if (kl.kurs == null && fix.kurs != null && gps.kurs() == null) kurs = ((fix.kurs % 360) + 360) % 360;
        sisteGiltig.t = Date.now();
        if (!gpsFixFarskRef.current) setGpsFixFarsk(true);
        if (gpsFordrojdRef.current != null) setGpsFordrojdMs(null);
        // EN uppdatering med allt som hör till fixen; prenumeranterna (effekter, larm, fällning, minikarta …) körs här, sidan renderas INTE om av den.
        // Testläget: positionen flyttas för hand (Flytta mig hit), men noggrannhet och kurs följer fixen som förut.
        gps.satt({
          pos: testlageAktivRef.current ? undefined : { lat: fix.lat, lon: fix.lng },
          noggrannhet: fix.noggrannhetM != null ? fix.noggrannhetM : (fix.hdop != null ? Math.max(1, fix.hdop * 5) : 8),
          kurs,
          fixAt: testlageAktivRef.current ? undefined : Date.now(),
        });
    };
    const handle: GpsKallaHandle = startaGpsKalla((fix) => {
      if (fix.giltig && fix.lat != null && fix.lng != null) {
        rakna('fixSida');   // H8-mätningen: giltiga fixar som nådde sidan (hubben räknar `fixIn`; minikartans paFix räknar `fixar` = de som blev en effekt)
        const svar = stegaTakt(takt, { lat: fix.lat, lon: fix.lng }, Date.now(), taktKonfig);
        takt = svar.tillstand;
        if (!svar.ta) {
          if (svar.skal === 'dubblett') rakna('fixDubblett'); else { rakna('fixSlappt'); vantandeFix = fix; }
          return;   // kastad TIDIGT: inget annat körs för den här fixen
        }
        vantandeFix = null;
        tid('fixBehandla', () => behandlaFix(fix as GpsFix & { lat: number; lng: number }));
      } else if (!fix.giltig) {
        setGpsFixFarsk(false);   // fix tappad → dämpa; positionen rörs ej (inga punkter loggas)
        // Åldersvakten (lib/gpsKalla): NMEA-tiden släpar > 30 s efter datorns klocka → "GPS-data är fördröjd" (ingen text förrän "GPS saknas" efter 60 s).
        // En gammal kö ger giltig=false → hamnar här, så position/hyttspår rörs inte av den.
        setGpsFordrojdMs(fix.fordrojd ? (fix.nmeaAlderMs ?? 0) : null);
      }
    }, { highAccuracy: true });
    setGpsKallaTyp(handle.typ);
    // Färskhets-timer BARA för serial (NMEA skickar RMC löpande → uteblir = verklig fix-förlust). För
    // geolocation dämpar vi aldrig på tystnad (stillastående telefon = giltig fix, dagens beteende).
    let iv: ReturnType<typeof setInterval> | null = null;
    if (handle.typ === 'serial') {
      iv = setInterval(() => {
        if (sisteGiltig.t && Date.now() - sisteGiltig.t > FIX_MAX_ALDER_MS) setGpsFixFarsk(false);
        // En fix som kastades för att den kom för tidigt och ingen nyare kom efter den: släpp den (den nyaste som kom) när det är dags — aldrig en gammal.
        const sp = spolaTakt(takt, Date.now(), taktKonfig);
        if (sp.fix && vantandeFix && vantandeFix.lat != null && vantandeFix.lng != null) { takt = sp.tillstand; const f = vantandeFix; vantandeFix = null; rakna('fixSpolad'); tid('fixBehandla', () => behandlaFix(f as GpsFix & { lat: number; lng: number })); }
      }, 1000);
    }
    return () => { handle.stop(); if (iv) clearInterval(iv); };
  }, [platsAktiverad, serialGpsAktiv]); // re-kör när föraren aktiverat plats / valt serial-GPS

  // === ROBUST GPS-HÄMTNING (Körvy + "Försök igen") ===
  // Hög noggrannhet först; MISSLYCKAS den (tät skog) → falla tillbaka på lägre noggrannhet
  // som accepterar senast kända fix. Hellre en sämre position än "hämtar…" i evighet. Felen
  // SURFAS till gpsStatus, sväljs aldrig.
  const acquireGpsWithFallback = useCallback(() => {
    // Går via GPS-KÄLLAN (lib/gpsKalla) → serial när den är vald, annars geolocation. Aldrig
    // navigator.geolocation direkt (skulle klobba serial-pricken med IP-position på Windows).
    setGpsStatus({ kind: 'searching', at: Date.now() });
    hamtaEnGpsFix(20000).then((fix) => {
      if (fix && fix.giltig && fix.lat != null && fix.lng != null) {
        gps.satt({
          pos: testlageAktivRef.current ? undefined : { lat: fix.lat, lon: fix.lng },   // testläget: positionen flyttas för hand (Flytta mig hit)
          noggrannhet: fix.noggrannhetM != null ? fix.noggrannhetM : (fix.hdop != null ? Math.max(1, fix.hdop * 5) : 8),
          fixAt: Date.now(),
        });
        setGpsFixAt(Date.now());
        setGpsStatus({ kind: 'ok', at: Date.now() });
        if (!testlageAktivRef.current) { try { localStorage.setItem('gps-aktiverad', '1'); } catch {} }   // testfliken: rör inte datorns inställningar
        setPlatsAktiverad(true);
      } else {
        setGpsStatus({ kind: 'error', code: 2, at: Date.now() });
      }
    });
  }, []);

  // "Aktivera plats"-gesten: anropar getCurrentPosition SYNKRONT i onClick → iOS visar plats-dialogen
  // (auto-anrop vid mount gör det INTE på standalone). onOk minns valet (localStorage + state) →
  // banner släcks, passiva watchen startar, GPS auto-startar nästa gång.
  const aktiveraPlats = useCallback(() => {
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(8);
    acquireGpsWithFallback();
  }, [acquireGpsWithFallback]);

  // Varje gång en position kommer in (även från passiva watchern) → status "ok". Tiden för senaste fix ligger i butiken (`gps.fixAt()`); `gpsFixAt`-state sätts bara av den manuella
  // hämtningen ovan (ingen läser det) — att sätta det vid varje fix renderade om hela sidan en gång i sekunden. Statusen sätts bara när den INTE redan är ok (ingen onödig uppdatering).
  const gpsStatusOkRef = useRef(false);
  useEffect(() => { gpsStatusOkRef.current = !!gpsStatus && gpsStatus.kind === 'ok'; }, [gpsStatus]);
  useGpsEffekt(gps, () => {
    if (gps.pos() && !gpsStatusOkRef.current) {
      gpsStatusOkRef.current = true;
      setGpsStatus(prev => (prev && prev.kind === 'ok') ? prev : { kind: 'ok', at: Date.now() });
    }
  }, []);


  const [trackingPath, setTrackingPath] = useState<{ lat: number; lon: number }[]>([]);
  const [gpsLineType, setGpsLineType] = useState<string | null>(null); // Vilken linjetyp som spåras
  const gpsLineTypeRef = useRef<string | null>(null); // Ref för callback
  const gpsFargRef = useRef<BasvagFarg | null>(null); // basväg: vald färg för linjen som spåras
  const [gpsPath, setGpsPath] = useState<Point[]>([]); // Spårad linje i kartkoordinater
  const [gpsStartPos, setGpsStartPos] = useState<{lat: number, lon: number, x: number, y: number} | null>(null); // Startposition för konvertering
  const watchIdRef = useRef<GpsKallaHandle | null>(null);
  const gpsMapPositionRef = useRef<Point>({ x: 200, y: 300 });
  const gpsPathRef = useRef<Point[]>([]);
  // Senaste RIKTIGA (noggranna, ej utjämnade) positionen, i lat/lon och kartkoordinater — startpunkt och sista punkt för Spåra med GPS (lib/gpsSparLinje).
  const senasteGpsRef = useRef<{ lat: number; lon: number; x: number; y: number; ts: number } | null>(null);
  /** Den senaste riktiga positionen om den är färsk (högst 30 s gammal) — annars null, aldrig en gammal punkt som start eller slut. */
  const farskGps = () => { const g = senasteGpsRef.current; return g && Date.now() - g.ts <= 30_000 ? g : null; };
  const gpsHistoryRef = useRef<Point[]>([]); // Senaste 20 positioner för medelvärde
  const lastAcceptedGpsRef = useRef<{ lat: number; lon: number; ts: number } | null>(null); // GPS-vaktens referens (rå lat/lon/ts)
  const lastConfirmedPosRef = useRef<Point>({ x: 200, y: 300 }); // Sista bekräftade position (efter minDistance-filter)

  // GPS-spår persistens (Supabase)
  const activeGpsTrackIdRef = useRef<string | null>(null);
  const gpsTrackSaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Manuell GPS-ritning av linjer: spårets rå punkter + hur många som redan sparats (gps_tracks-raden raderas när linjen sparats).
  const trackingPathRef = useRef<{lat: number, lon: number, ts: number}[]>([]);
  const lastGpsTrackSaveCountRef = useRef(0);

  // Periodisk GPS-spår-sparning för manuell ritning (var 10:e sekund)
  useEffect(() => {
    if (!isTracking || !gpsLineType) return;
    const interval = setInterval(() => {
      const trackId = activeGpsTrackIdRef.current;
      const points = trackingPathRef.current;
      if (!trackId || points.length === lastGpsTrackSaveCountRef.current) return;
      lastGpsTrackSaveCountRef.current = points.length;
      supabase.from('gps_tracks').update({ points, updated_at: new Date().toISOString() })
        .eq('track_id', trackId).then(({ error }) => { if (error) console.error('[GPS] Save error:', error); });
    }, 10000);
    return () => clearInterval(interval);
  }, [isTracking, gpsLineType]);


  // Haversine distance in meters

  // STEG 1: hämta medarbetare-lista för tilldelning av skördare/skotare i plus-menyn.
  // Namnen ur medarbetare_namn (alla inloggade får läsa id + förnamn);
  // partner/roll berikas ur medarbetare — under RLS ger det full data för
  // admin och bara egen rad för förare, vilket räcker: tilldelning och
  // "Visa som" är admin-funktioner.
  useEffect(() => {
    (async () => {
      const [namnRes, detaljRes] = await Promise.all([
        supabase.from('medarbetare_namn').select('id, fornamn').order('fornamn'),
        supabase.from('medarbetare').select('id, namn, partner_user_id, roll'),
      ]);
      if (!namnRes.data) return;
      const detalj = new Map((detaljRes.data ?? []).map(m => [m.id as string, m]));
      setMedarbetareLista(namnRes.data.map((p: { id: string; fornamn: string }) => {
        const d = detalj.get(p.id);
        return {
          id: p.id,
          namn: d?.namn ?? p.fornamn,
          partner_user_id: d?.partner_user_id ?? null,
          roll: d?.roll ?? null,
        };
      }));
    })();
  }, []);

  // STEG 3 (förenklad): när förare öppnar /planering, auto-välj objekt EN GÅNG
  // per mount:
  //   1. Har de pågående objekt → öppna senast startade
  //   2. Annars: exakt 1 planerad → öppna direkt
  //   3. Annars (flera planerade / inga objekt) → låt ObjektValjare visas (filtrerad)
  // Ref markerar "har redan körts" så att "Byt objekt" (valtObjekt → null) INTE
  // triggar auto-välj igen — föraren ska kunna nå sina andra objekt. Re-mount
  // (navigera bort + tillbaka, hård reload) återställer ref:en naturligt.
  useEffect(() => {
    if (pendingRestore) return;   // auto-uppdatering återställer objektet (nedan) → hoppa auto-välj
    if (!isForare || !effectiveMedarbetare?.id || valtObjekt) return;
    if (autoValjGjordRef.current) return;
    if (maskinlage && enhetMaskinId) return;   // maskinläge (serial/visa-som-maskin) → maskindator-starten äger objektvalet
    if (maskinFragaSynlig) return;             // maskinfrågan väntar på svar → öppna inget objekt bakom den (valet styr roll och objekt)
    if (planeringsObjektAktiv && !planeringsStartKlar) return;   // adressens objekt / senaste objektet har företräde — vänta in det

    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from('objekt')
        .select('*')
        .or(`assigned_skordare_user_id.eq.${effectiveMedarbetare.id},assigned_skotare_user_id.eq.${effectiveMedarbetare.id}`)
        .in('status', ['planerad', 'pagaende']);
      if (cancelled) return;
      autoValjGjordRef.current = true; // markera klar oavsett resultat
      if (!data || data.length === 0) return;

      const pagaende = data.filter((o: any) => o.status === 'pagaende');
      if (pagaende.length > 0) {
        pagaende.sort((a: any, b: any) =>
          (b.pagaende_startad_timestamp || '').localeCompare(a.pagaende_startad_timestamp || ''));
        setValtObjekt(pagaende[0]);
        return;
      }
      const planerad = data.filter((o: any) => o.status === 'planerad');
      if (planerad.length === 1) {
        setValtObjekt(planerad[0]);
      }
      // Flera planerade eller 0: lämna valtObjekt = null → ObjektValjare visas
    })();

    return () => { cancelled = true; };
  }, [isForare, effectiveMedarbetare?.id, valtObjekt, maskinlage, enhetMaskinId, maskinFragaSynlig, planeringsObjektAktiv, planeringsStartKlar]);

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

  // (Tilldelning av förare och "Klar — skicka till förare" är borta ur Mer › Planeraren: Klar med trakten? väljer MASKIN och "Klar för maskin" gör trakten
  // klar att köra. De gamla fälten assigned_*_user_id ligger kvar i databasen orörda; förarens auto-val av tilldelat objekt läser dem fortfarande.)

  // STEG 3 (förenklad): förarens "Starta körning"-logik. Anropas från två
  // ställen — kart-pillen (när objekt redan är valt) och listans Starta-cirkel
  // (när förare väljer ett planerat objekt direkt från ObjektValjare).
  // Båda flödena ger identiskt resultat: status='pagaende' + timestamp +
  // vibration + valtObjekt sätts så kartan öppnas på objektet.
  //
  // STEG 4: kan också anropas av admin i "Visa som"-läge — DB-uppdateringen
  // ser då identisk ut som om föraren tryckt själv (samma timestamp-kolumn,
  // ingen spårning av admin-actor). Acceptabelt för 6-person-teamet just nu.
  const handleStartKorningForObjekt = useCallback(async (obj: any) => {
    if (!obj?.id || startarKorning) return;
    setStartarKorning(true);
    const nowIso = new Date().toISOString();
    if (testlageAktivRef.current) {   // TESTLÄGE: simulera start, skriv inget
      setValtObjekt({ ...obj, status: 'pagaende', pagaende_startad_timestamp: nowIso });
      if (navigator.vibrate) navigator.vibrate([20, 40, 20]);
      setStartarKorning(false);
      return;
    }
    const { error } = await supabase.from('objekt').update({
      status: 'pagaende',
      pagaende_startad_timestamp: nowIso,
    }).eq('id', obj.id);
    setStartarKorning(false);
    if (!error) {
      setValtObjekt({ ...obj, status: 'pagaende', pagaende_startad_timestamp: nowIso });
      if (navigator.vibrate) navigator.vibrate([20, 40, 20]);
    }
  }, [startarKorning]);

  const handleStartKorning = useCallback(async () => {
    if (!valtObjekt) return;
    await handleStartKorningForObjekt(valtObjekt);
  }, [valtObjekt, handleStartKorningForObjekt]);

  // STEG 7: manuell avsluta-knapp. Sätter status='avslutat' + avslutad_timestamp.
  // Synlig för alla roller när valtObjekt.status === 'pagaende' (samma villkor
  // som Starta-pillen men i pagaende-läget). Confirmation-modal innan DB-update
  // eftersom avsluta är slutlig — admin måste manuellt återställa via SQL.
  //
  // OBS audit-trail: samma flagga som STEG 3 (handleStartKorningForObjekt).
  // En admin som avslutar i "Visa som"-läge syns inte i DB:n som annan actor.
  const [visarAvslutaConfirmation, setVisarAvslutaConfirmation] = useState(false);
  const [avsluterObjekt, setAvsluterObjekt] = useState(false);

  const handleAvslutaObjekt = useCallback(async () => {
    if (!valtObjekt?.id || avsluterObjekt) return;
    setAvsluterObjekt(true);
    if (testlageAktivRef.current) {   // VISA SOM MASKIN: simulera avslut, skriv inget
      setAvsluterObjekt(false);
      setVisarAvslutaConfirmation(false);
      if (navigator.vibrate) navigator.vibrate([20, 40, 20]);
      setValtObjekt(null);
      return;
    }
    // Delad avslut-regel (samma funktion som redigeringen): sätt BÅDA dim-flaggorna (där NULL),
    // status='avslutat' + avslutad_timestamp, och ta objektet ur ALLA maskin_ko. sattFlaggor=true
    // eftersom knappen är ett explicit manuellt avslut.
    const res = await avslutaObjekt(supabase, { objektId: valtObjekt.id, voNummer: valtObjekt.vo_nummer, sattFlaggor: true });
    setAvsluterObjekt(false);
    setVisarAvslutaConfirmation(false);
    if (res.ok) {
      if (navigator.vibrate) navigator.vibrate([20, 40, 20]);
      rensaSenasteObjekt({ maskinId: hamtaEnhetMaskin(), objektId: valtObjekt.id });   // avslutat objekt är inget startobjekt längre
      rensaSenastePlanering(currentMedarbetare?.id ?? 'okand', valtObjekt.id);          // …och inte heller det objekt planeringsvyn öppnar nästa gång
      setValtObjekt(null); // öppnar ObjektValjare — samma mekanik som "Byt objekt"
    }
  }, [valtObjekt, avsluterObjekt, currentMedarbetare?.id]);

  // === "Öppna som maskin"-helpers (behöver maskindator-refs → deklareras här) ===
  // Avsluta = tillbaka till vanliga appen. Hård navigering (inte state-återställning): då försvinner
  // allt som sattes för "som maskin" (enhet i state, maskinläge, ref:ar) och inget kan läcka kvar.
  const avslutaTestlage = useCallback(() => {
    window.location.assign('/planering');
  }, []);

  // "Till appen" (felskärmar + maskinfrågan): appens meny. Hård navigering med ?meny=1 + sessionsflaggor, så startvakten
  // (components/AppStartVakt) inte studsar tillbaka hit en maskindator som bett om menyn.
  const tillAppen = useCallback(() => {
    try { sessionStorage.setItem(MENY_VALD_NYCKEL, '1'); sessionStorage.setItem(FRAGA_HOPPAD_NYCKEL, '1'); } catch { /* */ }
    window.location.assign('/?meny=1');
  }, []);
  const forsokIgenRegister = useCallback(() => { setDimMaskinerOmN((n) => n + 1); }, []);
  // "Välj maskin" på en felskärm: glöm enhetens maskin och börja om från en ren sida (hård navigering — då nollställs hela
  // startsekvensen med allt den äger, i stället för att vi försöker spola tillbaka ett halvdussin tillstånd och refs).
  const valjMaskinIgen = useCallback(() => {
    sattEnhetMaskin(null);
    try { sessionStorage.removeItem(FRAGA_HOPPAD_NYCKEL); } catch { /* */ }
    window.location.assign('/planering?valjmaskin=1');
  }, []);
  // Maskinlådans tillstånd (öppen, begärd via ?maskinmeny=1, minnet av läget): lib/hooks/useMaskinLada. Själva lådan: components/maskin/MaskinLada.
  const { maskinMenyOppen, maskinMenyBegard, setMaskinMenyOppen } = useMaskinLada(maskinlage);
  // "Byt objekt" i lådan: tillbaka till objektlistan (förarlistan).
  // Samma stängning som "Annat objekt" på bekräftelsekortet: körvyn av, ingen vald roll, inget valt objekt.
  const tillObjektlistan = useCallback(() => {
    setMaskindatorKort(null);
    setKorvyActive(false);
    setKorvyForceRoll(null);
    setValtObjekt(null);
  }, []);

  // Gå in i maskinläget som vald maskin UTAN simulering och UTAN att röra localStorage: enhet = vald
  // maskin enbart i state. Maskinens senast kända position (hyttspår) driver maskindator-starten. Anropas EN gång
  // av /maskin-effekten nedan när admin + känd maskin är bekräftade.
  const startaVisaSomMaskin = useCallback((maskinId: string) => {
    testlageAktivRef.current = true;             // SYNKRONT: DB-skrivningar spärras innan något annat hinner köra
    setEnhetMaskinIdState(maskinId);             // enbart state (sattEnhetMaskin rörs ALDRIG)
    maskindatorStartGjordRef.current = false;
    maskindatorFragatRef.current = new Set();
    avstamningsMinneRef.current = NYTT_AVSTAMNINGSMINNE;
    setMaskindatorKort(null);
    setValtObjekt(null);                         // → maskindator-starten kör, förarlistan visas
    setTestlage({ maskinId, etikett: maskinId });   // visningsnamnet slås upp live (dim_maskin) i bannern
  }, []);

  // /maskin?som=…: aktivera maskinläget EN gång när beslutet blir 'tillat'. Före dess ('vanta') ligger
  // bara loggan ovanpå — planeringsvyn syns aldrig.
  const maskinSomAktiveratRef = useRef(false);
  const maskinSomTillatId = maskinSomBeslut.typ === 'tillat' ? maskinSomBeslut.maskinId : null;
  useEffect(() => {
    if (!maskinSomTillatId || maskinSomAktiveratRef.current) return;
    maskinSomAktiveratRef.current = true;
    startaVisaSomMaskin(maskinSomTillatId);
  }, [maskinSomTillatId, startaVisaSomMaskin]);

  // Karta
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });

  // MapLibre
  const mapInstanceRef = useRef<any>(null);
  // MINIKARTAN (lib/minikarta): medan det flytande fönstret är öppet ligger kartan i det — maskinen i mitten, platt. Följ-effekterna läser flaggan (padding.top = 0 i stället för 40 %).
  const miniOppenRef = useRef(false);        // KARTAN ligger i minifönstret
  const miniFonsterOppetRef = useRef(false); // minifönstret är öppet (kartan kan ligga i stora fönstret)
  const miniDokRef = useRef<MatDok | null>(null);   // minifönstrets dokument: larm_visat mäter där om larmraden ritades (app_syntes)
  const dotPadFrac = () => (miniOppenRef.current ? 0 : KORVY_DOT_PAD_FRAC);

  // === KART-ORIGO för SVG-markörer (KRITISK SÄKERHET) ===========================================
  // svgToLatLon/latLonToSvg räknar markörernas x/y RELATIVT mapCenter. Markörerna bakades relativt
  // objektets center i planeringsvyn (där ObjektVäljaren satte mapCenter+mapZoom). Läses de med ett
  // ANNAT origo hamnar traktgräns/stickvägar/symboler flera mil fel — och i körvyn matar
  // fällningsradien mot fel plats: föraren ser en LUGN skärm och tror att inga hinder finns.
  // Buggen: mapCenter sattes BARA av ObjektVäljaren. Förarens objekt auto-väljs (tilldelat
  // pågående/planerat) eller sätts vid "starta körning" — båda gick förbi den, så mapCenter fastnade
  // på default-Stenshult (~8 mil fel). Fixen: en effekt sätter origot på VARJE objekt-inladdning.
  // (Regeln bor i lib/objektFlyg.objektStartKamera — samma som svepet till ett valt objekt använder när traktgräns saknas.)
  const objektKartCenter = (obj: any): { lat: number; lng: number; zoom: number } | null => objektStartKamera(obj); // null = saknar BÅDE bounds och lat/lng → origo kan inte härledas (se objektSaknarPosition)

  // Objekt utan härledbart origo. Då kan SVG-markörer INTE placeras rätt — vi ritar dem inte (de
  // skulle se rätt ut men mata fällningsradien mot fel plats) och varnar tydligt i stället.
  const objektSaknarPosition = !!valtObjekt && objektKartCenter(valtObjekt) === null;

  // Centrera SVG-origot (och MapLibre-kameran) på objektet. Samma logik och samma zoom som
  // ObjektVäljaren använde när markörerna ritades → läs-origo/skala == rit-origo/skala.
  const centreraPaObjekt = (obj: any) => {
    const svepFranLista = svepFranListaRef.current;   // valt i listan: kartan står i översikten och SVEPER till objektet (useObjektFlyg) — ingen jump dit först
    svepFranListaRef.current = false;
    const cc = objektKartCenter(obj);
    if (!cc) return; // gissa ALDRIG ett origo för ett positionslöst objekt — varna i stället
    setMapCenter({ lat: cc.lat, lng: cc.lng });
    setMapZoom(cc.zoom);
    if (mapInstanceRef.current) {
      // Startsekvensen/körvyn äger kameran → ingen centrerings-jump (den ryckte kameran till pitch 50/zoom 16 mitt i
      // sekvensen och igen varje gång kartan blev redo). Origot (mapCenter/mapZoom ovan) sätts ändå.
      if (!startKameraLasRef.current && !korvyOppenRef.current && !svepFranLista) {
        mapInstanceRef.current.jumpTo({ center: [cc.lng, cc.lat], zoom: cc.zoom, pitch: 50, bearing: 0 });
      }
      setTimeout(() => mapInstanceRef.current?.resize(), 50);
    }
  };

  // Sätt origot vid VARJE objektbyte (och när kartan blir redo) — oavsett hur objektet valdes:
  // ObjektVäljaren, auto-val eller "starta körning". Detta är själva fixen: ingen väg in kan
  // längre glömma att centrera, så fällningsradien matar aldrig mer mot fel plats.
  useEffect(() => {
    centreraPaObjekt(valtObjekt);
  }, [valtObjekt?.id, mapLibreReady]); // eslint-disable-line react-hooks/exhaustive-deps
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState<Point>({ x: 0, y: 0 });
  
  // Pinch-to-zoom och rotation
  const pinchRef = useRef({ initialDistance: 0, initialZoom: 1, initialPan: { x: 0, y: 0 }, center: { x: 0, y: 0 }, initialAngle: 0, initialRotation: 0 });
  const [isPinching, setIsPinching] = useState(false);
  const [mapRotation, setMapRotation] = useState(0); // Kartans rotation i grader
  
  // Kompass-rotation
  const [compassMode, setCompassMode] = useState(false);
  const [deviceHeading, setDeviceHeading] = useState(0);
  // Maskindatorn (serial-GPS) har ingen kompass → "Rotera kartan" ska vara PÅ som standard
  // så kartan följer GPS-kursen direkt. Slås på EN gång per serial-session; föraren kan
  // stänga av den efteråt (ref:en hindrar att den tänds igen). Telefon (ej serial): orörd.
  // En iPad som är maskin (enhet_maskin_id, utan serial) beter sig som maskindatorn: hyttens kompass är opålitlig och maskinen vrider sig → GPS-kursen styr.
  const serialRotateAutoRef = useRef(false);
  useEffect(() => {
    if (serialGpsAktiv || testlage || maskinlage) {
      if (!serialRotateAutoRef.current) { serialRotateAutoRef.current = true; setCompassMode(true); }
    } else {
      serialRotateAutoRef.current = false;
    }
  }, [serialGpsAktiv, testlage, maskinlage]);
  // Körvyns kompass-rotation (deviceorientation): 'av' = ej aktiverad, 'aktiv' = roterar,
  // 'nekad' = iOS-tillstånd nekat, 'saknas' = ingen sensor (t.ex. dator). Aldrig tyst död —
  // vid 'nekad'/'saknas' ligger kartan kvar i norr-upp (fungerar, roterar bara inte).
  const [korvyKompass, setKorvyKompass] = useState<'av' | 'aktiv' | 'nekad' | 'saknas'>('av');

  // === KÖRVY (3D-förarläge, MapLibre custom camera) ===
  const [korvyActive, setKorvyActive] = useState(false);
  useGpsVakter({ valtObjekt, korvyActive, gpsSaknasNu, setGpsSaknasNu, senasteGiltigFixRef, testlageAktivRef });

  // === KLAR MED TRAKTEN? — planerarens färdigplanering (lib/klarTrakt, lib/klarFalt, components/planering/KlarMedTrakten) ===
  // Appen räknar vad som är kvar ur det som redan finns (avlägg på kartan, bärighet, maskinval, prognos …) + svaren på "Har du …" (nya kolumner,
  // lib/hooks/useKlarFalt). Visas bara för planerare medan trakten planeras. Klar för maskin spärrar aldrig.
  const klarHook = useKlarFalt(supabase, valtObjekt?.id ?? null, !!testlage);
  const klarFalt = klarHook.falt;
  const [klarStartMedVed, setKlarStartMedVed] = useState(false);
  // Avlägg ur "Klar med trakten?": arket stängs, kartan visas hel med EN list nertill ("‹ Klar med trakten?"), och efter placeringen öppnas kortet igen i samma steg.
  const [klarAterAvlagg, setKlarAterAvlagg] = useState(false);
  const klarVyRef = useRef<KlarVy | null>(null);
  // Rita basväg ur Klar med trakten?: ritningen pågår med listen "‹ Klar med trakten?"; när den tagits klar (eller avbrutits) öppnas kortet i samma steg igen.
  const [klarAterBasvag, setKlarAterBasvag] = useState(false);
  // Avläggssteget med Vidas avlägg visas på kartan: arket stängs, kartan zoomar in på avläggen och framhäver dem, och en list nertill frågar "Vida har lagt 2 avlägg. Ligger de rätt?".
  // `klarEfterRef` = vyn kortet öppnas i när frågan är besvarad (nästa steg, eller dit man kom ifrån).
  const [klarGranskaAvlagg, setKlarGranskaAvlagg] = useState(false);
  // Larmplatserna på kartan (Klar med trakten? › Larmplats): samma mönster som avläggen — arket krymper, kartan visar nålarna med ringar, en list frågar "Ligger de rätt?".
  const [klarGranskaLarm, setKlarGranskaLarm] = useState(false);
  const klarEfterRef = useRef<KlarVy | null>(null);
  // Kartvyn före frågan om Vidas avlägg: "Ja" och tillbaka släpper listen och kartan går tillbaka dit den var ("Lägg till eget" stannar kvar vid avläggen för placeringen).
  const klarKameraForeRef = useRef<{ center: any; zoom: number; bearing: number; pitch: number } | null>(null);
  const klarAterstallKamera = () => {
    const k = klarKameraForeRef.current; klarKameraForeRef.current = null;
    const map = mapInstanceRef.current;
    if (k && map) { try { map.easeTo({ center: k.center, zoom: k.zoom, bearing: k.bearing, pitch: k.pitch, duration: 600 }); } catch { /* kartan är borta */ } }
  };
  const [klarSparar, setKlarSparar] = useState(false);
  const [klarFel, setKlarFel] = useState<string | null>(null);
  const klarPlanerare = !(isForare || (maskinlage && !isAdminRiktig));
  const klarTal = (v: string | null | undefined) => parseSvNum(v ?? '');
  // Förval: vi kör själva i de flesta fall → raden är ifylld med EGEN maskin ur planeringen (maskinkön) utan att någon trycker (lib/klarTrakt standardMaskin).
  // Det sparade svaret går alltid före; Extern skrivs aldrig över. Ingen maskin går att hitta → raden är kvar (orange). Förvalet skrivs till objektet först
  // när planeraren trycker Klar för maskin (klarForMaskin) — att bara titta på kortet ändrar ingenting i databasen.
  const [klarKo, setKlarKo] = useState<{ objektId: string; maskiner: string[] | null } | null>(null);
  useEffect(() => {
    const id = valtObjekt?.id;
    if (!id || !klarPlanerare) { setKlarKo(null); return; }
    let avbruten = false;
    (async () => {
      let maskiner: string[] | null = null;
      try {
        const { data, error } = await supabase.from('maskin_ko').select('maskin_id').eq('objekt_id', id);
        if (!error && Array.isArray(data)) maskiner = data.map((r: any) => String(r.maskin_id));
      } catch { /* kön ej läst → inget förval ur kön, se standardMaskin */ }
      if (!avbruten) setKlarKo({ objektId: String(id), maskiner });
    })();
    return () => { avbruten = true; };
  }, [valtObjekt?.id, klarPlanerare]);
  const klarKoDetta = klarKo && klarKo.objektId === String(valtObjekt?.id ?? '') ? klarKo : null;
  const klarForvalKlart = infoLoaded && !!klarKoDetta;
  const klarSkordare: UtforareVal = medStandardMaskin(
    { maskinId: infoSkordareMaskinId, utforare: infoSkordareUtforare, externNamn: infoSkordareUtforareNamn },
    klarForvalKlart ? standardMaskin(klarKoDetta!.maskiner, maskinerForRoll('skordare').map((m) => m.maskin_id)) : null);
  const klarSkotare: UtforareVal = medStandardMaskin(
    { maskinId: infoSkotareMaskinId, utforare: infoSkotareUtforare, externNamn: infoSkotareUtforareNamn },
    klarForvalKlart ? standardMaskin(klarKoDetta!.maskiner, maskinerForRoll('skotare').map((m) => m.maskin_id)) : null);
  const klarAvlaggAntal = (markers as any[]).filter((m) => m.isMarker && m.type === 'landing').length;
  // Vidas avlägg (objekt_geometri, lagret L_TILLAGGSPUNKTER, numret i EXTRA_LABE) räknas som avlägg i kortet: kvar tills planeraren tryckt Stämmer på exakt dem.
  const klarVidaPunkter = useMemo(() => vidaAvlaggUr(traktGeo?.features), [traktGeo]);
  const klarVidaAvlagg = useMemo(() => klarVidaPunkter.map((a) => a.nummer), [klarVidaPunkter]);
  const klarVidaBekraftat = vidaAvlaggBekraftat(klarVidaAvlagg, klarFalt.vidaAvlagg);
  // Larmplatserna (Vidas + objektets egen): kvar tills planeraren godkänt exakt de som finns (lib/klarTrakt larmplatsBekraftat). Måste vara klara före Klar för maskin.
  const klarLarmNycklar = useMemo(() => larmPunkterAlla.map(larmPunktNyckel), [larmPunkterAlla]);
  const klarLarmBekraftat = larmplatsBekraftat(klarLarmNycklar, klarFalt.larmplats);
  // G15-FÖRSLAG ur uppmätt utfall (lib/g15Forslag): skördare mot trakter med liknande medelstam, skotare som snitt per typ. Fälten är förifyllda med förslaget — det SKRIVNA
  // värdet (manuell_prognos) går alltid före, och förslaget sparas på objektet först vid Stämmer (klarStammer), så att titta på kortet ändrar inget i databasen.
  const g15Forslag = useMemo(() => beraknaG15Forslag(
    { typ: (valtObjekt?.typ as string) ?? null, volym: klarTal(infoVolym), medelstam: klarTal(klarFalt.medelstam), basvagTimmar: infoBasvagKravs ? klarTal(infoBasvagTimmar) : null,
      laserDiaCm: laserDia.get(String(valtObjekt?.id ?? '')) ?? null,
      // Skotarens sort (vald egen maskin): förslaget räknas på trakter som samma sorts skotare kört. Extern eller ingen vald = snittet.
      skotareKlass: klarSkotare.utforare === 'extern' ? null : skotarKlass(dimMaskiner.find((m) => m.maskin_id === klarSkotare.maskinId)?.modell ?? null) },
    prognosUtfall.rader,
  ), [valtObjekt?.typ, valtObjekt?.id, laserDia, klarSkotare.maskinId, klarSkotare.utforare, dimMaskiner, infoVolym, klarFalt.medelstam, infoBasvagKravs, infoBasvagTimmar, prognosUtfall.rader]);  // eslint-disable-line react-hooks/exhaustive-deps
  const g15Tim = (roll: 'skordare' | 'skotare'): number | null => {
    const skrivet = (manuellPrognos?.[roll] ?? '').toString().trim();
    if (skrivet !== '') return klarTal(skrivet);
    const r = g15Forslag[roll];
    return r.ok ? r.forslag.g15 : null;
  };
  const klarPrognosIn: PrognosIndata = {
    skordareTimmar: g15Tim('skordare'), skotareTimmar: g15Tim('skotare'),
    volym: klarTal(infoVolym), medelstam: klarTal(klarFalt.medelstam), areal: klarTal(infoAreal),
    bandSkordare: infoSkordareBand, bandSkotare: infoSkotareBand, breddat: infoSkotareLastreder, skotningsavstand: infoSkotningsavstand,
    barighet: infoBarighet, terrang: infoTerrang, basvagKravs: infoBasvagKravs, basvagTimmar: klarTal(infoBasvagTimmar),
    skordare: klarSkordare, skotare: klarSkotare,
  };
  // Basvägen räknas som ritad så fort en basväg finns på kartan (texten byggs i kortet där kartans geometri finns); här räcker antalet.
  const klarBasvagTexterTop = (markers as any[]).filter((m) => m.isLine && m.lineType === 'mainRoad').map(() => 'ritad');
  // RISKBEDÖMNINGEN (lib/riskbedomning): appen föreslår det den vet ur kartan, Vidas underlag och förutsättningarna; planeraren godkänner listan, föraren kvitterar.
  const riskForslag = useMemo(() => foreslaRisker({
    markeringar: (markers as any[]).flatMap((m) => m.isMarker ? [{ slag: 'symbol', typ: String(m.type ?? '') }]
      : m.isLine ? [{ slag: 'linje', typ: String(m.lineType ?? '') }]
      : m.isZone ? [{ slag: 'zon', typ: String(m.zoneType ?? '') }] : []),
    vidaKraftledning: (traktGeo?.features || []).some((f: any) => arFara(f?.properties, f?.geometry)),
    terrang: infoTerrang, barighet: infoBarighet, manuellFallning: !!infoSkordareManFall,
  }), [markers, traktGeo, infoTerrang, infoBarighet, infoSkordareManFall]);
  const riskLista = useMemo(() => aktuellaRisker(riskForslag, klarFalt.riskbedomning), [riskForslag, klarFalt.riskbedomning]);
  const riskGodkand = riskLage(riskLista, klarFalt.riskbedomning) === 'godkand';
  const [riskKortSparar, setRiskKortSparar] = useState(false);
  const [riskKortFel, setRiskKortFel] = useState(false);
  const riskLast = useRiskLast(supabase, valtObjekt?.id ?? null, currentMedarbetare?.id ?? null, !!testlage);
  const forarRiskNu = forarRisk(riskLista, klarFalt.riskbedomning, riskLast.kvitton.filter((k) => k.medarbetareId === currentMedarbetare?.id).map((k) => k.underlag));
  const klarIn: KlarIndata = {
    risker: { antal: riskLista.length, kvar: !riskGodkand },
    larmplatser: { antal: klarLarmNycklar.length, bekraftat: klarLarmBekraftat },
    avlaggAntal: klarAvlaggAntal, vidaAvlagg: klarVidaAvlagg, vidaAvlaggBekraftat: klarVidaBekraftat, basvagTexter: klarBasvagTexterTop, basvagForvantad: vidaBasvagFinns(traktGeo?.features), basvagKravs: infoBasvagKravs, barighet: infoBarighet, terrang: infoTerrang, skotningsavstand: infoSkotningsavstand,
    skordare: klarSkordare, skotare: klarSkotare, prognos: klarPrognosIn, prognosGodkandUnderlag: klarFalt.prognosGodkand.underlag, harDu: klarFalt.harDu,
  };
  const klarStatus = berakna(klarIn);
  // Den gamla fritexten vid "ska ha ved" (markagare_ved_text) följer med som Övrigt tills någon skriver nytt — ingenting försvinner när Trakt-fliken tas bort.
  const vedVisning: VedDetaljer = { ...klarFalt.ved, ovrigt: klarFalt.ved.ovrigt || infoMarkagareVedText };
  // Siffran visas/skrivs först när ALLT den vilar på är läst för DET HÄR objektet (annars är "13 kvar" bara ett tomt formulär).
  const klarDataKlart = infoLoaded && markersLoaded && klarHook.lage === 'ok' && markersObjektIdRef.current === (valtObjekt?.id ? String(valtObjekt.id) : undefined);
  const klarGaller = klarPlanerare && !!valtObjekt && arUnderPlanering(valtObjekt.status) && !korvyActive && !(maskinlage || !!maskinSomParam);
  // Grönt "Klar" först när trakten ÄR skickad (planerad + klar_skickad_timestamp). Allt ifyllt men inte skickat = "Redo att skicka" (vit).
  const klarSkickad = valtObjekt?.status === 'planerad' && !!valtObjekt?.klar_skickad_timestamp;
  const klarChip = klarGaller && klarDataKlart && (valtObjekt?.status === 'oplanerad' || klarStatus.antalKvar > 0 || klarSkickad) ? kvarChip(klarStatus.antalKvar, klarSkickad) : null;
  // Antalet sparas som en ögonblicksbild på objektet så objektlistorna kan visa "N kvar" utan att läsa markeringar för varje objekt.
  useEffect(() => {
    if (!klarGaller || !klarDataKlart || testlage) return;
    if (klarFalt.klarKvarAntal === klarStatus.antalKvar) return;
    const t = setTimeout(() => { void klarHook.spara({ klarKvarAntal: klarStatus.antalKvar }, true); }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [klarGaller, klarDataKlart, klarStatus.antalKvar, klarFalt.klarKvarAntal, testlage]);
  useEffect(() => { if (!traktOversiktOpen) setKlarStartMedVed(false); }, [traktOversiktOpen]);
  // Kortets minne (vy + steg) lever bara medan arket är öppet eller kartan väntar på ett avlägg — en vanlig stängning börjar nästa öppning från början.
  useEffect(() => { if (!traktOversiktOpen && !klarAterAvlagg && !klarAterBasvag && !klarGranskaAvlagg && !klarGranskaLarm) klarVyRef.current = null; }, [traktOversiktOpen, klarAterAvlagg, klarAterBasvag, klarGranskaAvlagg, klarGranskaLarm]);
  useEffect(() => {   // sparar kartvyn INNAN zoomen nedan (effekter körs i ordning)
    const map = mapInstanceRef.current;
    if ((klarGranskaAvlagg || klarGranskaLarm) && map) { try { klarKameraForeRef.current = { center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() }; } catch { /* kartan hann inte */ } }
  }, [klarGranskaAvlagg, klarGranskaLarm]);
  // Larmplatserna på kartan medan frågan står: kartan zoomar in på dem och en ring (blå med vit kant, som avläggens) ligger runt varje nål.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!klarGranskaLarm || !map || !mapLibreReady || larmPunkterAlla.length === 0) return;
    const fc = { type: 'FeatureCollection', features: larmPunkterAlla.map((a) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [a.lng, a.lat] } })) };
    let foreVis: any = null;
    try {
      if (map.getLayer('larm-pin')) { foreVis = map.getLayoutProperty('larm-pin', 'visibility'); map.setLayoutProperty('larm-pin', 'visibility', 'visible'); }
      if (!map.getSource('larm-granska-source')) map.addSource('larm-granska-source', { type: 'geojson', data: fc as any });
      else (map.getSource('larm-granska-source') as any).setData(fc);
      if (!map.getLayer('larm-granska-vit')) map.addLayer({ id: 'larm-granska-vit', type: 'circle', source: 'larm-granska-source', paint: { 'circle-radius': 27, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': 8, 'circle-stroke-color': '#ffffff', 'circle-pitch-alignment': 'viewport' } });
      if (!map.getLayer('larm-granska-ring')) map.addLayer({ id: 'larm-granska-ring', type: 'circle', source: 'larm-granska-source', paint: { 'circle-radius': 27, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': 4, 'circle-stroke-color': FARG.bla, 'circle-pitch-alignment': 'viewport' } });
      const lng = larmPunkterAlla.map((a) => a.lng); const lat = larmPunkterAlla.map((a) => a.lat);
      map.fitBounds([[Math.min(...lng), Math.min(...lat)], [Math.max(...lng), Math.max(...lat)]], { padding: { top: 7 * AVSTAND.xxl, bottom: 280, left: 70, right: 70 }, maxZoom: 18, duration: 800 });
    } catch { /* kartan hann inte — listen frågar ändå */ }
    return () => {
      try {
        for (const id of ['larm-granska-ring', 'larm-granska-vit']) if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource('larm-granska-source')) map.removeSource('larm-granska-source');
        if (foreVis != null && map.getLayer('larm-pin')) map.setLayoutProperty('larm-pin', 'visibility', foreVis);
      } catch { /* kartan är borta */ }
    };
  }, [klarGranskaLarm, mapLibreReady, larmPunkterAlla]);
  // Vidas avlägg på kartan medan frågan står: kartan zoomar in på dem (så att de syns ovanför listen) och en blå ring med vit kant ligger runt varje. Vidas lager (symbol + nummer) tvingas synliga så länge.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!klarGranskaAvlagg || !map || !mapLibreReady) return;
    const pts = klarVidaPunkter.filter((a) => a.lat != null && a.lng != null);
    if (pts.length === 0) return;
    const fc = { type: 'FeatureCollection', features: pts.map((a) => ({ type: 'Feature', properties: { nr: a.nummer }, geometry: { type: 'Point', coordinates: [a.lng, a.lat] } })) };
    const foreVis: Record<string, any> = {};
    let foreOffset: any = null;
    try {
      // Etiketten (Vidas nummer) ska synas UTANFÖR ringen: längre ned så länge ringarna står (ringens ytterkant ≈ 31 px, etiketten börjar 3,8 em × 11 px ≈ 42 px under symbolens mitt).
      if (map.getLayer('trakt-punkt-label')) { foreOffset = map.getLayoutProperty('trakt-punkt-label', 'text-offset'); map.setLayoutProperty('trakt-punkt-label', 'text-offset', [0, 3.8]); }
      for (const id of ['trakt-punkt-circle', 'trakt-punkt-label']) if (map.getLayer(id)) { foreVis[id] = map.getLayoutProperty(id, 'visibility'); map.setLayoutProperty(id, 'visibility', 'visible'); }
      if (!map.getSource('avlagg-granska-source')) map.addSource('avlagg-granska-source', { type: 'geojson', data: fc as any });
      else (map.getSource('avlagg-granska-source') as any).setData(fc);
      if (!map.getLayer('avlagg-granska-vit')) map.addLayer({ id: 'avlagg-granska-vit', type: 'circle', source: 'avlagg-granska-source', paint: { 'circle-radius': 27, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': 8, 'circle-stroke-color': '#ffffff', 'circle-pitch-alignment': 'viewport' } });
      if (!map.getLayer('avlagg-granska-ring')) map.addLayer({ id: 'avlagg-granska-ring', type: 'circle', source: 'avlagg-granska-source', paint: { 'circle-radius': 27, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': 4, 'circle-stroke-color': FARG.bla, 'circle-pitch-alignment': 'viewport' } });
      const lng = pts.map((a) => a.lng as number); const lat = pts.map((a) => a.lat as number);
      map.fitBounds([[Math.min(...lng), Math.min(...lat)], [Math.max(...lng), Math.max(...lat)]], { padding: { top: 7 * AVSTAND.xxl, bottom: 280, left: 70, right: 70 }, maxZoom: 18, duration: 800 });
    } catch { /* kartan hann inte — listen frågar ändå */ }
    return () => {
      try {
        for (const id of ['avlagg-granska-ring', 'avlagg-granska-vit']) if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource('avlagg-granska-source')) map.removeSource('avlagg-granska-source');
        for (const [id, v] of Object.entries(foreVis)) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', v ?? 'visible');
        if (foreOffset && map.getLayer('trakt-punkt-label')) map.setLayoutProperty('trakt-punkt-label', 'text-offset', foreOffset);
      } catch { /* kartan är borta */ }
    };
  }, [klarGranskaAvlagg, mapLibreReady, klarVidaPunkter]);
  useEffect(() => { if (klarAterBasvag && !isDrawMode) { setKlarAterBasvag(false); setInfoStartVy('klar'); setTraktOversiktOpen(true); } }, [klarAterBasvag, isDrawMode]);
  // BESÖK PÅ TRAKTEN: påminnelsen "<Trakt> startar i morgon – skicka till markägaren?" länkar till /planering?objekt=<id>&besok=sms. Då öppnas ⓘ-kortet med SMS-raden i fokus (en tryckning till öppnar Meddelanden —
  // en sms:-länk måste öppnas av ett riktigt tryck, aldrig av sidan själv). Parametern tas bort direkt.
  const [besokFokus, setBesokFokus] = useState(false);
  // TILLBAKA TILL ÖVERSIKTEN: /planering?objekt=<id>&fran=oversikt&plan=<maskin> (Min plan, "Visa på kartan") → "‹ Översikt" bredvid hem-knappen,
  // som öppnar samma plan på samma trakt (/oversikt?plan=&trakt=). Läses en gång; parametrarna fran/plan tas bort ur adressen.
  const [tillbakaOversikt, setTillbakaOversikt] = useState<string | null>(null);
  useEffect(() => {
    try {
      const u = new URL(window.location.href);
      if (u.searchParams.get('fran') !== 'oversikt') return;
      const plan = u.searchParams.get('plan'); const trakt = u.searchParams.get('objekt');
      setTillbakaOversikt(plan ? `/oversikt?plan=${encodeURIComponent(plan)}${trakt ? `&trakt=${encodeURIComponent(trakt)}` : ''}` : '/oversikt');
      u.searchParams.delete('fran'); u.searchParams.delete('plan');
      window.history.replaceState(null, '', u.pathname + u.search + u.hash);
    } catch { /* */ }
  }, []);
  useEffect(() => {
    if (!valtObjekt?.id) return;
    try {
      const u = new URL(window.location.href);
      if (u.searchParams.get('besok') !== 'sms') return;
      setBesokFokus(true); setInfoStartVy('kort'); setTraktOversiktOpen(true);
      u.searchParams.delete('besok');
      window.history.replaceState(null, '', u.pathname + u.search + u.hash);
    } catch { /* */ }
  }, [valtObjekt?.id]);
  // Avläggsläget avbröts på annat sätt (plusdockan, ett annat verktyg): då ska ett senare avlägg inte öppna kortet.
  useEffect(() => { if (klarAterAvlagg && selectedSymbol == null && !traktOversiktOpen) setKlarAterAvlagg(false); }, [klarAterAvlagg, selectedSymbol, traktOversiktOpen]);
  // Nya objektlistan OVANPÅ ett valt objekt (ark/panel) bara i planeringsvyn — aldrig maskinläge, /maskin eller körvy (lib/objektVal.anvandObjektLista).
  // Utan valt objekt gäller den även maskinläget (anvandObjektListaUtanObjekt, tidiga returen nedan).
  const objektListaVal = anvandObjektLista({ maskinlage, maskinSom: !!maskinSomParam, korvyActive });
  // Körvyn äger kameran: centrerings-jump och geometrins fitBounds ska vara tysta när den är öppen. Ref skrivs i render
  // (idempotent) så effekter i samma commit ser rätt värde.
  const korvyOppenRef = useRef(false);
  korvyOppenRef.current = korvyActive;
  // När Körvy öppnas: tvinga fram ett färskt GPS-försök (med fallback) och surfa ev. fel.
  useEffect(() => {
    if (korvyActive) acquireGpsWithFallback();
  }, [korvyActive]); // eslint-disable-line react-hooks/exhaustive-deps
  // KÖRVY: pausa auto-följe när föraren drar i kartan (annars rycker nästa GPS-tick tillbaka kameran). Centrera-knappen
  // (EN komponent, lib/centrera) syns medan följningen är pausad; tryck återupptar den. Gäller ALL körvy (skotare och skördare).
  const [korvyFollowPaused, setKorvyFollowPaused] = useState(false);
  // Körvyns bas-karta = samma sparade kartlager som planeringsvyn (mapType): Flygfoto som standard, Karta (LM nedtonad, dämpad), Topokarta (LM full färg) eller OSM.
  // Växeln i Mer byter mapType (och sparas därmed på användaren). Förut en egen, osparad växel 'lm' | 'topo'.
  const korvyBasKarta = mapType;
  const korvyPrevCameraRef = useRef<{ center: [number, number]; zoom: number; bearing: number; pitch: number } | null>(null);
  const korvyZoomRef = useRef<number>(KORVY_BASE_ZOOM);  // utjämnad närhets-zoom (lerp → ingen studs)
  // Förarens egen grundzoom (Centrera: håll in → Spara den här zoomen), per maskin. Allt som förut satte KORVY_BASE_ZOOM startar nu från den.
  // MINIKARTAN har en EGEN sparad zoom (fönstret är mindre än stora kartan): medan minifönstret är öppet är det den som gäller och den som Centrera › håll in sparar.
  const stor = useKorvyGrundzoom(enhetMaskinId ?? maskinSomParam ?? null);
  // Förarens två kartval per maskin (maskinläget, Daniel/Elefanten 2026-12-01): körspårens tjocklek per roll och kartans riktning. Utanför maskinläget gäller aldrig något av dem.
  const kartvalMaskin = enhetMaskinId ?? maskinSomParam ?? null;
  const korspTj = useKorvyTjocklek(kartvalMaskin);
  const kartlageVal = useKorvyKartlage(kartvalMaskin);
  const foraresKarta = maskinlage || !!testlage;
  const miniZ = useKorvyGrundzoom(`${enhetMaskinId ?? maskinSomParam ?? 'ingen'}:mini`);
  const korvyGrundzoomRef = useMemo(() => ({ get current(): number { return miniOppenRef.current ? miniZ.grundzoomRef.current : stor.grundzoomRef.current; } }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const sparaKorvyGrundzoom = (zoom: number): number | null => (miniOppenRef.current ? miniZ.spara(zoom) : stor.spara(zoom));
  // GPS-heading (pos.coords.heading) — sätts när användaren rör sig (speed >= ~1 m/s).
  // Föredras framför deviceHeading i Körvy eftersom det är faktisk färdriktning, inte enhetens orientering.
  const kursLageRef = useRef<KursLage>(TOM_KURS);
  // Spara mapType före Körvy så vi kan återställa vid avsluta
  const korvyPrevMapTypeRef = useRef<typeof mapType | null>(null);
  // Nästa-kö (3 närmaste framåt) + akut varning
  type NextItem = { id: string; type: string; comment?: string; dist: number; color: string; bearing: number };
  // Nästa-kön (3 närmaste markeringar) styr bara kamerans närhets-zoom → en ref som räknas vid varje fix, inte state (state = en sidrendering per fix).
  const korvyNextItemsRef = useRef<NextItem[]>([]);
  // WebAudio för larmljudet (lib/larm/ljud). Låses upp av körvy-öppningsgesten (iOS-krav).
  const korvyAudioCtxRef = useRef<AudioContext | null>(null);
  const unlockKorvyLjud = () => {
    try {
      if (!korvyAudioCtxRef.current) { const AC = (window as any).AudioContext || (window as any).webkitAudioContext; if (AC) korvyAudioCtxRef.current = new AC(); }
      if (korvyAudioCtxRef.current?.state === 'suspended') korvyAudioCtxRef.current.resume().catch(() => {});
    } catch { /* ljud kan saknas på vissa enheter */ }
  };

  // === SKOTARKÖRVY (v1) — skördarstråk + kvarvolym i skotarens körvy ===
  // Testbarhet (Martins flagga): läget FÖLJER rollen på objektet, MEN admin får båda valen i
  // KÖRVY-menyn (korvyForceRoll override) → Martin når skotarläget i previewn utan skotar-tilldelning.
  const [korvyForceRoll, setKorvyForceRoll] = useState<'skordare' | 'skotare' | null>(null);
  // Bumpas när hogarFeaturesRef.current byts (load + spara/ångra) så klumpningen räknas om.
  const [hogarVersion, setHogarVersion] = useState(0);
  // Skotarläget: vilka högar prickarna visar (+ › Lager › Produktionshögar). Sparas per enhet; Alla som standard.
  const [hogVisa, setHogVisaState] = useState<HogVisa>('alla');
  useEffect(() => { setHogVisaState(lasHogVisa()); }, []);
  const setHogVisa = (v: HogVisa) => { setHogVisaState(v); sparaHogVisa(v); };
  const skotarKorvy = korvyActive && (korvyForceRoll ? korvyForceRoll === 'skotare' : minRoll === 'skotare');
  // Maskintypen för målbilderna (skördare/skotare): enhetens maskin först, annars admins val, annars tilldelningen. Okänd (planeringsvyn utan maskin) ger skördarens version.
  const malbildRoll: Maskinroll | null = enhetRoll ?? korvyForceRoll ?? minRoll ?? null;
  // Målbilden som öppnats ur larmkortets lilla bild ("Visa").
  const [larmMalbildOppen, setLarmMalbildOppen] = useState<string | null>(null);
  // ⓘ-listans "flyg till ytan": ytan pulserar en kort stund med larmens puls (lib/ytaFlyg). Påminnelsen i ytan: vilken yta vars hela instruktion (utan Sett) är uppe.
  const [ytaPuls, setYtaPuls] = useState<Puls | null>(null);
  const ytaPulsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [paminnelseOppen, setPaminnelseOppen] = useState<string | null>(null);

  // ═══ HYTTSPÅR (realtids-körspår, steg 1) ════════════════════════════════════════════════════════
  // Appen loggar körvägen LIVE medan körvyn är öppen på ett objekt (BÅDA maskinerna). En rad per
  // (objekt, roll, datum) i hyttspar → resume-bar. Punkterna gallras med GPS-vakten (#398) och
  // RDP innan spar. Eget spår ritas direkt (MapLibre-lager). Andras spår = steg 2 (uppdatera-tryck).
  const hyttRoll = korvyForceRoll ?? minRoll;   // effektiv roll: admin-override trumfar tilldelning
  const hyttsparRowIdRef = useRef<string | null>(null);
  const hyttsparPointsRef = useRef<{ lat: number; lng: number; tid: string }[]>([]);
  const hyttsparLastFixRef = useRef<{ lat: number; lon: number; ts: number } | null>(null);
  const hyttsparDirtyRef = useRef(false);
  const hyttsparSaveTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hyttsparSealingRef = useRef(false);   // true medan spåret förseglas efter ett glapp ELLER dagsbyte (async-fönster)
  const hyttsparDatumRef = useRef<string | null>(null);   // radens LOKALA (Europe/Stockholm) datum → dagsbyte när en punkt hamnar på ett nytt datum
  // aktiv loggnings-kontext (för dagsbytes-callbacken, som körs ur ackumuleringen). objektId = null → skyddsnätet "Inget objekt här": spåret loggas på MASKINEN (lib/hyttsparNyckel)
  const hyttsparCtxRef = useRef<HyttsparCtx | null>(null);
  const hyttsparInitKlarRef = useRef(false);   // livscykelns resume-koll klar → ackumuleringen får skapa raden vid första punkten (undviker race)
  const hyttsparSkaparRef = useRef(false);     // true medan raden skapas vid första GPS-punkten (async-fönster → ingen dubbel-insert)
  const hyttsparSyncedRef = useRef(0);         // antal RAW-punkter (av hyttsparPointsRef) som redan lagrats server-side → append skickar bara resten
  // Samma refar som ett objekt, till lib/hyttsparSpara (refarna är stabila, så objektet byggs en gång).
  const hyttsparRefs = useRef<HyttsparRefs>({ rowId: hyttsparRowIdRef, points: hyttsparPointsRef, lastFix: hyttsparLastFixRef, datum: hyttsparDatumRef, ctx: hyttsparCtxRef, initKlar: hyttsparInitKlarRef, synced: hyttsparSyncedRef, dirty: hyttsparDirtyRef }).current;
  const [hyttsparBasVersion, setHyttsparBasVersion] = useState(0);   // bump när dagens redan loggade punkter laddats → rita om basen (även om kartlagret inte fanns vid livscykel-ritningen)
  const egetHistLinjerRef = useRef<[number, number][][]>([]);   // tidigare dagars eget-spår (rensade linjer, lib/korspar) → eget hist-lager, ritas separat från dagens live-spår
  const andrasLinjerRef = useRef<[number, number][][]>([]);     // andra maskinens rensade linjer (lib/korspar) — STABIL identitet mellan ritningarna så närhetsindexet (lib/korsparKlart) återanvänds
  const andrasFeaturesRef = useRef<any[]>([]);   // andra maskinens spår — hämtas även INNAN kartan finns (maskinläge: körvyn öppnas först) och ritas när källan skapats

  // KÖRSPÅREN SOM SVAR (lib/korsparKlart, Martin 2026-11-04): körvyns tre källor (egen, hist, andras) ritas av EN funktion.
  // Lila = skördarens stråk; bitar där skotaren varit får `klar` → vit mittlinje (lagren *-mitt). Skotarens spår ritas inte som egen linje.
  // Vilken källa som är skördare och vilken skotare avgörs av maskinens roll. Bara ritningen — refarna är oförändrade.
  const hyttRollRef = useRef<'skordare' | 'skotare' | null>(null);
  hyttRollRef.current = hyttRoll === 'skordare' || hyttRoll === 'skotare' ? hyttRoll : null;
  // Ritningen (ritaKorvySpar, högst var 3:e s via uppdateraHyttsparLager) — lib/hooks/useKorvySpar (steg 4D).
  const { ritaKorvySpar, uppdateraHyttsparLager } = useKorvySparRitning({ mapInstanceRef, hyttsparPointsRef, egetHistLinjerRef, andrasLinjerRef, hyttRollRef });
  // H8-mätningen: "växer något?"-räknare som minikartans minutrad läser (lib/hooks/useMattVaxer). Bara läsning.
  const mattMarkerAntalRef = useRef(0);
  mattMarkerAntalRef.current = markers.length;
  useMattVaxer({
    sparPunkter: () => hyttsparPointsRef.current.length,
    histPunkter: () => egetHistLinjerRef.current.reduce((a, l) => a + l.length, 0),
    andrasPunkter: () => andrasLinjerRef.current.reduce((a, l) => a + l.length, 0),
    markeringar: () => mattMarkerAntalRef.current,
    karta: () => mapInstanceRef.current,
  });
  // Sparning (hyttspar_append), dagsbyte, första punkten och livscykeln — lib/hooks/useHyttsparLogg (steg 3E-4).
  const { sparaHyttspar, rullaTillNyDag, skapaHyttsparRadVidForstaPunkt } = useHyttsparLogg({ refs: hyttsparRefs, saveTimer: hyttsparSaveTimerRef, sealing: hyttsparSealingRef, skapar: hyttsparSkaparRef, korvyActive, valtObjekt, hyttRoll, utanObjektLogg, testlageAktivRef, uppdateraHyttsparLager, setHyttsparBasVersion });

  // Rita det INLADDADE eget-spåret när kartlagret är redo, och ladda tidigare dagars eget spår — lib/hooks/useKorvySpar (steg 4D).
  useKorvySparBas({ korvyActive, mapLibreReady, valtObjekt, hyttRoll, hyttsparBasVersion, ritaKorvySpar, egetHistLinjerRef, setHyttsparBasVersion });

  // Ackumulering: varje GPS-fix körs genom vakten (lib/hooks/useHyttsparLogg, steg 3E-4).
  useHyttsparAckumulering({ refs: hyttsparRefs, saveTimer: hyttsparSaveTimerRef, sealing: hyttsparSealingRef, skapar: hyttsparSkaparRef, gps, sparaHyttspar, rullaTillNyDag, skapaHyttsparRadVidForstaPunkt, uppdateraHyttsparLager });

  // ═══ AUTOMATISK APP-UPPDATERING ══════════════════════════════════════════════════════════════════
  // Förare trycker inte på "Ladda om"-rutan (Stefans iPad körde samma kod en vecka). När en ny version
  // finns laddar appen om SIG SJÄLV vid ett OFARLIGT tillfälle (skaAutoUppdatera i lib/autoUppdatering):
  // körvy-GPS-idle 10 min / lokalt dagsbyte / planeringsvy-idle 5 min. Före omladdning: STOPPA GPS-
  // ackumuleringen (hyttsparSealingRef) + FLUSHA bufferten (await) → ingen punkt i flykt tappas. Efter
  // omladdning: tillbaka till samma objekt + vy (sessionStorage, återställs via pendingRestore ovan).
  // Rutan (VersionChecker) finns kvar för den som vill uppdatera direkt.
  const nyVersionRef = useRef<string | null>(null);
  const sistaInteraktionRef = useRef<number>(Date.now());
  const sessionStartDatumRef = useRef<string>(lokaltDatumStockholm(Date.now()));
  const autoReloadPagarRef = useRef(false);
  const korvyActiveRef = useRef(korvyActive);
  const korvyForceRollRef = useRef(korvyForceRoll);
  const valtObjektIdRef = useRef<string | null>(null);
  useEffect(() => { korvyActiveRef.current = korvyActive; }, [korvyActive]);
  useEffect(() => { korvyForceRollRef.current = korvyForceRoll; }, [korvyForceRoll]);
  useEffect(() => { valtObjektIdRef.current = (valtObjekt as any)?.id ?? null; }, [valtObjekt]);

  // Registrera senaste interaktion (planeringsvyns 5-min-idle).
  useEffect(() => {
    const ror = () => { sistaInteraktionRef.current = Date.now(); };
    const ev: (keyof WindowEventMap)[] = ['pointerdown', 'touchstart', 'keydown', 'wheel'];
    for (const e of ev) window.addEventListener(e, ror, { passive: true } as any);
    return () => { for (const e of ev) window.removeEventListener(e, ror); };
  }, []);

  // Poll: finns en ny serverversion? (samma no-store-koll som rutan; var 15 min + när sidan blir synlig.)
  useEffect(() => {
    let avbruten = false;
    const koll = async () => { const sv = await hamtaServerVersion(); if (!avbruten && arNyVersion(sv)) nyVersionRef.current = sv; };
    koll();
    const iv = setInterval(koll, 15 * 60 * 1000);
    const onVis = () => { if (document.visibilityState === 'visible') koll(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { avbruten = true; clearInterval(iv); document.removeEventListener('visibilitychange', onVis); };
  }, []);

  // Beslut var 30 s: ny version + ofarligt läge → auto-uppdatera. All statesläsning FRÄSK via refs.
  useEffect(() => {
    const utfor = async (serverSha: string) => {
      if (autoReloadPagarRef.current) return;
      autoReloadPagarRef.current = true;
      hyttsparSealingRef.current = true;              // 1) stoppa GPS-ackumuleringen (ingen punkt i flykt)
      try { await sparaHyttspar(false); } catch { /* */ }  // 2) flusha bufferten → persisterad före omladdning
      try {                                            // 3) spara objekt + vy för återgång efter omladdning
        sessionStorage.setItem('planering_autoreload', JSON.stringify({
          objektId: valtObjektIdRef.current, korvyActive: korvyActiveRef.current, korvyForceRoll: korvyForceRollRef.current, ts: Date.now(),
        }));
      } catch { /* */ }
      await laddaOmMedCacheBust(serverSha);            // 4) cache-bust + location.replace
    };
    const tick = () => {
      if (miniFonsterOppetRef.current) return;   // minikartan öppen: ingen automatisk omladdning (den skulle stänga fönstret)
      const serverSha = nyVersionRef.current;
      const anledning = skaAutoUppdatera({
        nyVersion: arNyVersion(serverSha),
        korvyActive: korvyActiveRef.current,
        nu: Date.now(),
        sistaGpsTs: hyttsparLastFixRef.current?.ts ?? null,
        sistaInteraktionTs: sistaInteraktionRef.current,
        sessionStartDatum: sessionStartDatumRef.current,
        nuvarandeDatum: lokaltDatumStockholm(Date.now()),
      });
      if (anledning && serverSha) { console.log('[Auto-uppdatering] laddar om —', anledning); utfor(serverSha); }
    };
    const iv = setInterval(tick, 30 * 1000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Återgång efter auto-omladdning: hämta det sparade objektet + återställ vy (körvy/roll). En gång.
  useEffect(() => {
    if (!pendingRestore) return;
    autoValjGjordRef.current = true;   // säkerställ att förar-auto-välj inte kör
    let avbruten = false;
    (async () => {
      const { data } = await supabase.from('objekt').select('*').eq('id', pendingRestore.objektId).maybeSingle();
      if (avbruten || !data) return;
      setValtObjekt(data);
      if (pendingRestore.korvyForceRoll) setKorvyForceRoll(pendingRestore.korvyForceRoll);
      if (pendingRestore.korvyActive) setKorvyActive(true);
    })();
    return () => { avbruten = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // HYTTSPÅR steg 2: ANDRAS spår (den andra maskinens/rollens körspår på objektet): laddas när körvyn öppnas, töms när den stängs — lib/hooks/useKorvySpar (steg 4D).
  const { andrasRoll, hamtaAndrasSpar } = useAndrasSpar({ korvyActive, valtObjekt, hyttRoll, mapInstanceRef, andrasLinjerRef, andrasFeaturesRef, ritaKorvySpar });

  // ═══ PLUSRADEN, PLACERING, MÄT/RITA, PRICKAR, KVITTO (körvy-meny-snabbtryck, slutlig version) ═════════════════════════════════
  // Reglerna bor i lib/ (miljokrav, avverkadAreal, plusRad, sparSom, snabbMarkering, geoMat, langtryck) med tester; här bor bara
  // tillståndet och kopplingen. Plusraden och symbolplaceringen är DELADE mellan körvyn och planeringen. Pillens räknare, prickarna,
  // Mät/Rita-figuren och kvittot är körvy (korvyActive).
  const [plusRadOppen, setPlusRadOppen] = useState(false);
  const [plusArkStart, setPlusArkStart] = useState<FlikId | null>(null);   // öppna direkt i arket på den här fliken (objektinfons Lager-rad, Inställningar → Lager)
  plusRadOppenRef.current = plusRadOppen;   // läses av tryckvakterna (ett tryck på kartan stänger dockan, det öppnar inget kort)
  const [plusRadState, setPlusRadState] = useState<PlusRadState>(tomtPlusRad());
  const plusRadRef = useRef<PlusRadState>(tomtPlusRad());           // källan till sanning för handlers (state hinner inte med två anrop i ett tick)
  const [langtryckPunkt, setLangtryckPunkt] = useState<{ lat: number; lng: number } | null>(null);   // håll fingret på kartan → vald symbol hamnar här
  const [korvyKvitto, setKorvyKvitto] = useState<{ text: string; ton: 'ok' | 'fel'; markerId?: number } | null>(null);
  const korvyKvittoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [borttagenKvitto, setBorttagenKvitto] = useState<{ text: string; marker: any } | null>(null);   // "Symbol borttagen · Ångra" (5 s, ingen dialog)
  const borttagenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [figur, setFigur] = useState<{ yta: boolean } | null>(null);   // Mät sträcka/yta + Rita linje/yta i körvyn (samma verktyg)
  const [prickValt, setPrickValt] = useState<{ id: string; typ: string } | null>(null);   // tryckt prick → "vad det är + Ta bort"

  // Markeringar jag SJÄLV satt via plusraden/räknarna/långtryck i den här sessionen ger inget proximitetskort — en markering som läggs på maskinens
  // position ligger per definition på 0 m, och kortet "Högstubbe 0 m — Sett" skulle annars täcka just den symbolen. (Efter omladdning varnar de som alla andra.)
  // ALLA SYMBOLER ÄR LÅSTA PÅ KARTAN (Martin 2026-11-02): de egna gick förut att dra efteråt, och när man satte odlingsrösen tätt flyttades ett röse i stället
  // för att kartan panorerade. Fel plats rättas med ↩ / Ta bort och en ny symbol, aldrig med drag.
  const korvyEgnaMarkorRef = useRef<Set<string>>(new Set());
  useEffect(() => { korvyEgnaMarkorRef.current.clear(); }, [valtObjekt?.id]);

  // Plusradens fasta platser + användning följer MASKINEN (localStorage per maskin)
  useEffect(() => {
    const s = hamtaPlusRad(enhetMaskinId);
    plusRadRef.current = s;
    setPlusRadState(s);
  }, [enhetMaskinId]);

  // Körvyn stängs → kvitto, prick-kort och en pågående figur städas (mätgeometrin delas med planeringens mätverktyg)
  useEffect(() => {
    if (korvyActive) return;
    setKorvyKvitto(null); setPrickValt(null);
    if (figur) { setFigur(null); setMeasureGeo([]); setMeasureLocked(null); setMeasureMode(false); setMeasureAreaMode(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [korvyActive]);
  useEffect(() => () => { if (korvyKvittoTimerRef.current) clearTimeout(korvyKvittoTimerRef.current); }, []);
  useEffect(() => () => { if (borttagenTimerRef.current) clearTimeout(borttagenTimerRef.current); }, []);
  // Byts trakt medan raden står kvar får Ångra aldrig lägga markeringen på en annan trakt
  useEffect(() => {
    if (borttagenTimerRef.current) { clearTimeout(borttagenTimerRef.current); borttagenTimerRef.current = null; }
    setBorttagenKvitto(null);
  }, [valtObjekt?.id]);
  useEffect(() => { korvyFigurAktivRef.current = figur != null; }, [figur]);

  const traktRingar = useMemo(() => traktgransRingar(traktGeo), [traktGeo]);
  // Avverkat + framsteg per område (lib/hooks/useAvverkadAreal, steg 3E-4): räknas inkrementellt ur skördarens spår.
  const { avverkat, framsteg, framstegIndataRef, raknaAvverkat } = useAvverkadAreal({ korvyActive, valtObjekt, infoAreal, traktRingar, hyttRoll, traktOversiktOpen, hyttsparPointsRef });

  // Etiketten i figuren (längd mitt på linjen / area mitt i ytan) — följer punkterna medan man ritar.
  // En bild per text (lib/figurEtikettBild.ts): ritas av samma motor som figurens punkter, så den sitter i figuren även i 3D-terräng.
  const figurEtikettBildRef = useRef<string | null>(null);
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const src = map.getSource('figur-etikett-source') as any;
    if (!src) return;
    const e = figur ? figurEtikett(measureGeo, figur.yta) : null;
    const id = e ? etikettBildId(e.text) : null;
    if (e && id) {
      if (!map.hasImage(id)) {
        const r = ritaEtikett(e.text);
        if (!r) return;
        map.addImage(id, r.bild, { pixelRatio: ETIKETT_PIXELRATIO });
      }
      src.setData({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { bild: id, text: e.text }, geometry: { type: 'Point', coordinates: e.punkt } }] });
    } else {
      src.setData({ type: 'FeatureCollection', features: [] });
    }
    const fore = figurEtikettBildRef.current;
    if (fore && fore !== id && map.hasImage(fore)) map.removeImage(fore);   // förra textens bild (källan pekar redan på den nya)
    figurEtikettBildRef.current = id;
  }, [figur, measureGeo, mapLibreReady]);

  // HÅLL FINGRET PÅ KARTAN → plusraden öppnas och vald symbol hamnar där fingret var. Bara när inget annat läge pågår
  // (langtryckTillatenRef sätts i handlers-blocket), aldrig på en symbol, avbryts av drag/nyp/rörelse.
  const langtryckTillatenRef = useRef(false);
  const langtryckNereRef = useRef(false);        // fingret ligger kvar efter ett långtryck som öppnade dockan
  const langtryckOmradeRef = useRef<(p: { lat: number; lng: number }) => boolean>(() => false);   // skotarläget: håll fingret startar Högar i ett område (sätts längre ned)
  const langtryckSlukTillRef = useRef(0);        // klicket som följer på lyftet efter långtrycket ska inte stänga dockan
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let start: { x: number; y: number } | null = null;
    const stopp = () => { if (timer) { clearTimeout(timer); timer = null; } start = null; };
    const ned = (e: any) => {
      stopp();
      langtryckNereRef.current = false;   // ett nytt tryck börjar: glöm ett eventuellt kvarglömt "finger nere"
      if (!langtryckTillatenRef.current) return;
      const oe = e.originalEvent;
      if (oe?.touches && oe.touches.length > 1) return;                       // nyp = zoom
      if (oe && !oe.touches && 'button' in oe && oe.button !== 0) return;      // bara vänster musknapp
      try { if (map.queryRenderedFeatures(e.point, { layers: ['markers-hit'].filter((l) => map.getLayer(l)) }).length > 0) return; } catch { /* */ }
      const ll = e.lngLat;
      start = { x: e.point.x, y: e.point.y };
      timer = setTimeout(() => {
        timer = null;
        if (!langtryckTillatenRef.current) return;
        langtryckNereRef.current = true;
        // Skotarläget: håll fingret = rita runt ett område (första hörnet här) i stället för symboldockan (Martin 2026-11-01). Symboler sätts via +.
        if (langtryckOmradeRef.current({ lat: ll.lat, lng: ll.lng })) { if (navigator.vibrate) navigator.vibrate(20); return; }
        setLangtryckPunkt({ lat: ll.lat, lng: ll.lng });
        setPlusRadOppen(true);
        if (navigator.vibrate) navigator.vibrate(20);
      }, LANGTRYCK_MS);
    };
    const ror = (e: any) => { if (timer && start && Math.hypot(e.point.x - start.x, e.point.y - start.y) > LANGTRYCK_RORELSE_PX) stopp(); };
    map.on('mousedown', ned); map.on('touchstart', ned);
    map.on('mousemove', ror); map.on('touchmove', ror);
    // lyftet efter ett långtryck följs av ett 'click' direkt — det hör till långtrycket och får varken stänga dockan eller öppna något
    const upp = () => { if (langtryckNereRef.current) { langtryckNereRef.current = false; langtryckSlukTillRef.current = Date.now() + 400; } stopp(); };
    const dragit = () => { langtryckNereRef.current = false; stopp(); };   // drag efter långtrycket → inget klick följer
    map.on('mouseup', upp); map.on('touchend', upp); map.on('touchcancel', dragit); map.on('dragstart', dragit);
    return () => {
      stopp();
      map.off('mousedown', ned); map.off('touchstart', ned);
      map.off('mousemove', ror); map.off('touchmove', ror);
      map.off('mouseup', upp); map.off('touchend', upp); map.off('touchcancel', dragit); map.off('dragstart', dragit);
    };
  }, [mapLibreReady]);

  // TRYCK PÅ KARTAN UTANFÖR DOCKAN STÄNGER DEN (som alla menyer). Bara ett tryck — att panorera/zooma stänger inte. Trycket gör inget annat
  // (tryckvakterna ovan läser plusRadOppenRef). Alla-arket har sin egen bakgrund och stängs av den.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !plusRadOppen) return;
    const onKlick = () => {
      if (langtryckNereRef.current || Date.now() < langtryckSlukTillRef.current) return;
      setPlusRadOppen(false);
      setLangtryckPunkt(null);
    };
    map.on('click', onKlick);
    return () => { map.off('click', onKlick); };
  }, [plusRadOppen, mapLibreReady]);

  const lastHeadingRef = useRef(0); // För smooth rotation
  const kompassSisteRawRef = useRef<number | null>(null);   // senast EMITTERADE råa heading (throttle/dedup)
  const kompassSisteTsRef = useRef(0);                       // tidsstämpel för senaste emit (10 Hz-throttle)
  
  // Zoom funktioner - delegerar till MapLibre
  const zoomIn = () => {
    const map = mapInstanceRef.current;
    if (map) map.zoomIn();
  };

  const zoomOut = () => {
    const map = mapInstanceRef.current;
    if (map) map.zoomOut();
  };
  
  // Beräkna dynamisk storlek för symboler baserat på zoom
  // Symboler ska vara mindre vid utzoom och större vid inzoom,
  // men inte växa linjärt med zoom (då blir de enorma)
  const getConstrainedSize = (baseSize: number) => {
    // Symboler positioneras nu via map.project() utan grupp-transform.
    // Returnera fast pixelstorlek (ca halva basvärdet).
    return baseSize * 0.5;
  };

  // === Kartans bas: kamerasynk, byte av bakgrundskarta, Vidas kartbild → lib/hooks/useKartBasSynk (steg 4F-1) ===
  const { kartMoveRenderRef } = useKartBasSynk({ mapInstanceRef, mapLibreReady, mapType, valtObjekt, overlays });


  // === MapLibre: GeoJSON sync useEffects placerade efter alla state-deklarationer (undvik TDZ) ===
  // Se längre ner i filen för: lines sync, zones sync, TMA sync, layer visibility


  // === Körvyns skyddslager: tända från start, förarens knapp fungerar (lib/korvySkyddslager) ===
  // Valet hänger på maskin + objekt + lager och sparas lokalt i maskinen. Värdet läses SYNKRONT när objektet byts, så lagret aldrig
  // hinner ritas tänt för ett objekt där föraren släckt det. Planeringsvyn läser inget av detta (den använder `overlays`).
  const { slackta: skyddSlackta, slacktaRef: skyddSlacktaRef, vaxla: vaxlaSkyddslager } = useKorvySkyddslager(enhetMaskinId ?? maskinSomParam ?? null, valtObjekt?.id ? String(valtObjekt.id) : null);

  // === Lugnare körvy (lib/korvyKlar, lib/korvyText): föraren dämpar det han är klar med, och texten visas bara nära maskinen ===
  // Dämpningen gäller bara en SKÖRDARES körvy (skotaren och planeringsvyn ser symbolerna fulla) och sparas lokalt per maskin + objekt + symbol.
  const { klara: klaraSymboler, vaxla: vaxlaKlarSymbol } = useKorvyKlar(enhetMaskinId ?? maskinSomParam ?? null, valtObjekt?.id ? String(valtObjekt.id) : null);
  const dampaPa = korvyActive && !skotarKorvy;

  // Skotarläget: PÅ från början (lib/skotarHogar.ts). Alla andra vyer: lagret `produktionshogar` som förut.
  const hogarPa = hogarSynliga(overlays, skotarKorvy);
  // === Kartans lagersynlighet: WMS-överlägg, produktionshögar, GROT-högar → lib/hooks/useKartLagerVisning (steg 4F-1) ===
  useKartLagerVisning({ mapInstanceRef, mapLibreReady, overlays, lagerTick, korvyActive, skyddSlackta: skyddSlackta, hogarPa, skotarKorvy });

  // === Trakt-geometri, hänsynsytor, fastighetsgräns, lagerknappar, reglage, delytor, nummerserie, nedtoning, justerade delar och Kör & fara → lib/hooks/useTraktGeometri (steg 4F-2) ===
  const { traktdelDelar, traktdelDelarRef, objektNumrering, numreringRef, justeradeTraktdelar } = useTraktGeometri({
    mapInstanceRef, mapLibreReady, mapType, valtObjekt, markers, overlays, setOverlays, geoTyper, setGeoTyper, setGeoKategorier, traktGeo, setTraktGeo,
    traktGeoHamtadFor, setTraktGeoHamtadFor, vidaFel, startKameraLasRef, korvyOppenRef, objektListaVal, korvyActive, korvyBasKarta, maskinlage, kartReglage,
    mapCenter, scale, ragang, vidaEtiketter, traktTonatForRef,
  });

  // === Produktionshögar: klick, GROT-popup, pulsringar, hämtning + klustring, uttag-realtime, kvar att köra och ångra uttag → lib/hooks/useProduktionshogar (steg 4F-3) ===
  const { angraSenasteUttag } = useProduktionshogar({
    mapInstanceRef, mapLibreReady, valtObjekt, overlays, hogarPa, hogarReload, setHogarReload, setHogarVersion, skotningReload, setSkotningReload, selectedHogarIdx, setSelectedHogarIdx,
    valdHog, setValdHog, sistaUttag, setSistaUttag, setKvarData, setMultiSelectMode, setMultiSelectPanel, setMultiSelectSparat, setMultiSelectChecked, setPrickValt, setMarkerMenuOpen,
    setSelectedOversiktItem, setSelectedOversiktVag, hogarFeaturesRef, grotFeaturesRef, generatePieIconRef, pulseFrameRef, featureClickedRef, hogKortRef, markersRef,
    korvyActiveRef, skotningDrawingRef, omradeRitningRef, hornEditActiveRef, korvyFigurAktivRef, selectedSymbolRef, plusRadOppenRef, stickvagOversiktRef, visaBesked,
  });

  // === MapLibre: Ritverktyg (freehand + klick) + symbolplacering ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;

    const isDrawingMode = isDrawMode || isZoneMode;
    const canvas = map.getCanvas();
    const canvasContainer = map.getCanvasContainer();

    // Override MapLibre's CSS cursor
    if (isDrawingMode || (selectedSymbol && !korvyActiveRef.current) || isArrowMode || larmPlacering) {   // körvyn: inget hårkors
      canvasContainer.style.setProperty('cursor', 'crosshair', 'important');
    } else {
      canvasContainer.style.removeProperty('cursor');
    }

    // --- Symbol/pil-placering via MapLibre click ---
    const onClick = tillatIRitlage(skapaRitKlick({
      larmPlacering, isDrawingMode, selectedSymbol, isArrowMode, arrowType, tvaTryckTyper: [KORUPP_TYP, TRAD_TYP], markerMenuOpen,
      justEndedDrag, larmPlaceringFromRef, placeraSymbolRef,
      setInfoLarmLat, setInfoLarmLng, setInfoLarmKalla, setLarmPlacering, setTraktOpen, setMarkerMenuOpen,
    }));

    // Frihand, dubbelklick, dragPan-/dubbelklickszoom-växling och registrering/städning bor i lib/karta/ritPekare.ts.
    const avkoppla = kopplaRitPekare({
      map, canvas, onClick, isDrawingMode, isDrawMode, isZoneMode, drawType, currentDrawCoords,
      freehandStartScreenRef, freehandActiveRef, freehandCoordsRef, senasteTryckRef, senasteTouchRef, simplifyCoords,
      finishLineFromCoords, finishZoneFromCoords, setIsDrawing, setRitaHistoria, setCurrentDrawCoords, setDrawPaused,
    });

    return () => {
      avkoppla();
      canvasContainer.style.removeProperty('cursor');
    };
  }, [isDrawMode, isZoneMode, selectedSymbol, isArrowMode, arrowType, mapLibreReady, markerMenuOpen, currentDrawCoords, larmPlacering]); // eslint-disable-line react-hooks/exhaustive-deps

  // === "Redigera hörn": pekar-handtag på hörnen (lib/hornRedigering — Pointer Events, ett tryck räknas EN gång). Dra ett hörn = flytta, tryck på linjen (eller dra en mittpunkt) = nytt
  // hörn där, tryck på ett hörn = markera det ("Ta bort hörn" vid det). Snitsel + siffra uppdateras live ur ringen (ritaHornEdit).
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !hornEditActive) return;
    // Handtagslagren överst så de är tappbara ovanpå allt annat.
    for (const id of ['hornedit-fill', 'hornedit-casing', 'hornedit-base', 'hornedit-stripe', 'hornedit-mid', 'hornedit-vertex', 'hornedit-stem', 'hornedit-finger', 'hornedit-nr']) {
      if (map.getLayer(id)) { try { map.moveLayer(id); } catch { /* */ } }
    }
    ritaHornEdit();
    return kopplaHornRedigering(map as any, {
      horn: () => (hornTopRef.current ? unikaHorn(hornTopRef.current) : []),
      mitt: () => (hornTopRef.current ? unikaKanter(hornTopRef.current).map((k) => ({ id: k.id, pt: k.pt })) : []),
      flytta: (id, pt) => { if (hornTopRef.current) { hornTopRef.current = topFlytta(hornTopRef.current, id, pt); ritaHornEdit(); } },
      kanter: () => { const t = hornTopRef.current; return t ? unikaKanter(t).map((q) => ({ id: q.id, a: t.horn[q.a], b: t.horn[q.b] })) : []; },
      laggTill: (kantId, pt) => { const r = hornTopRef.current ? topLaggTill(hornTopRef.current, kantId, pt) : null; if (!r) return null; hornTopRef.current = r.t; ritaHornEdit(); return r.id; },
      fore: () => hornSkjutInAngra(),
      valj: (id) => hornValj(id),
      hamtaValt: () => hornValRef.current,
      drag: (d) => { hornDragRef.current = d; ritaHornEdit(); if (d === null && hornTopRef.current) setHornAntal(antalHorn(hornTopRef.current)); },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hornEditActive, mapLibreReady]);

  // "Ta bort hörn"-knappen följer det markerade hörnet när kartan rör sig (direkt på elementet — ingen omrendering av sidan per kartbild).
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !hornEditActive || hornVal == null) return;
    const flytta = () => {
      const el = hornKnappRef.current; const p = hornTopRef.current?.horn[hornVal];
      if (!el || !p) return;
      const px = map.project([p[0], p[1]] as any); const r = map.getCanvas().getBoundingClientRect();
      el.style.transform = `translate(${Math.round(r.left + px.x)}px, ${Math.round(r.top + px.y)}px)`;
    };
    flytta();
    map.on('move', flytta);
    return () => { map.off('move', flytta); };
  }, [hornEditActive, hornVal, mapLibreReady]);

  // === Larmkoordinat-märke: dödcentrerad RÖD prick + vitt kors — mitten på koordinaten ===
  // Röd = akut (larm), blå är reserverat för arbete. Ligger ÖVERST i z-ordningen (moveLayer
  // nedan) så inget arbetslager kan dölja den vid en olycka — ingen ska behöva zooma för att
  // skilja larmet från ett avlägg intill.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    try {
      if (!map.hasImage('larm-pin-icon')) {
        const S = 72;
        const cnv = document.createElement('canvas');
        cnv.width = S; cnv.height = S;
        const ctx = cnv.getContext('2d');
        if (ctx) {
          // Dödcentrerad: mitten sitter på koordinaten oavsett pitch/zoom/vinkel.
          // (En droppe med spets-ankare funkar bara i platt läge — kartan lutas 28–50°.)
          const cx = S / 2, cy = S / 2, r = S * 0.30;
          ctx.fillStyle = '#ffffff';   // vit ytterring = kontur mot all bakgrund
          ctx.beginPath();
          ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ff3b30';   // röd prick (akut)
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffffff'; // vitt kors
          ctx.lineWidth = S * 0.075;
          ctx.lineCap = 'round';
          const k = r * 0.52;
          ctx.beginPath();
          ctx.moveTo(cx - k, cy); ctx.lineTo(cx + k, cy);
          ctx.moveTo(cx, cy - k); ctx.lineTo(cx, cy + k);
          ctx.stroke();
          const mapImg = canvasToMapLibreImage(cnv);
          if (mapImg && !map.hasImage('larm-pin-icon')) map.addImage('larm-pin-icon', mapImg);
        }
      }
      if (!map.getSource('larm-pin-source')) {
        map.addSource('larm-pin-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } as any });
      }
      if (!map.getLayer('larm-pin')) {
        map.addLayer({
          id: 'larm-pin', type: 'symbol', source: 'larm-pin-source',
          layout: {
            'icon-image': 'larm-pin-icon',
            'icon-size': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 14, 0.8, 17, 1.0],
            'icon-anchor': 'center',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            // INGEN text-etikett — med flit. Röd pin + vitt kryss är den universella nödsymbolen och
            // förklarar sig själv överallt. En "Larm"-text måste offsetas från larmpunkten, men avlägget
            // ligger ~3 m bort och SEPARERAR vid hög zoom -> varje offset (fast px eller em) drev in
            // etiketten i avläggsfyrkanten så den pekade på fel markör. MapLibres text-offset är dessutom
            // alltid i em (spårar text-size), så den kan aldrig hållas pixel-konstant mot en granne som
            // skalar på icon-size. Hellre ingen etikett än en som ibland pekar fel. (Avläggets nummer
            // 01-1 behåller sin etikett — det går inte att gissa ur symbolen; se trakt-punkt-label.)
          },
        });
      }
      // Osynlig hitbox — generöst tap-target på telefon (som hogar-hit)
      if (!map.getLayer('larm-pin-hit')) {
        map.addLayer({
          id: 'larm-pin-hit', type: 'circle', source: 'larm-pin-source',
          filter: ['==', ['get', 'objektets'], true],
          paint: { 'circle-radius': 22, 'circle-color': 'rgba(0,0,0,0)' },
        });
      }
      // Larmet ÖVERST — akut, får aldrig döljas av trakt-geometrin eller andra arbetslager.
      if (map.getLayer('larm-pin-hit')) map.moveLayer('larm-pin-hit');
      if (map.getLayer('larm-pin')) map.moveLayer('larm-pin');
    } catch (e) { console.error('[Larm-pin] setup-fel:', e); }
  }, [mapLibreReady]);

  // === Larmkoordinat-märket: tryck på det → popup (flytta / ta bort / tillfartsväg) ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const onLarmClick = () => {
      if (skotningDrawingRef.current || omradeRitningRef.current || hornEditActiveRef.current || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current) return; // urvalsritning: tryck = hörn, aldrig larm-popup
      if (larmPlacering) return; // mitt i en flytt — öppna inte popupen
      featureClickedRef.current = true;
      setLarmConfirmDelete(false);
      setLarmPopupOpen(true);
    };
    const onEnter = () => { map.getCanvas().style.cursor = 'pointer'; };
    const onLeave = () => { map.getCanvas().style.cursor = ''; };
    map.on('click', 'larm-pin-hit', onLarmClick);
    map.on('mouseenter', 'larm-pin-hit', onEnter);
    map.on('mouseleave', 'larm-pin-hit', onLeave);
    return () => {
      map.off('click', 'larm-pin-hit', onLarmClick);
      map.off('mouseenter', 'larm-pin-hit', onEnter);
      map.off('mouseleave', 'larm-pin-hit', onLeave);
    };
  }, [mapLibreReady, larmPlacering]);

  // === Tryck på trakt-feature → gemensamt kort (typ + källa + text) ===
  // Alla tappbara Vida/SKS/RAÄ-lager. Vid överlapp väljs MINSTA ytan (hänsynsyta före traktdel;
  // punkt/linje vinner över yta) via valjMinstaYta. Kortinnehållet byggs av byggTraktKort (lib).
  // Larmet har egen popup (fångas av larm-pin-hit före detta), så det listas inte här.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const LAGER = [
      'trakt-punkt-circle', 'trakt-raa-point', 'trakt-raa-point-hit',   // Vidas LINJER (kraftledning, basväg) trycks via linje-trycket (nedan, närmaste linje vinner), inte här
      'trakt-raa-line', 'trakt-raa-line-hit', 'trakt-hansyn-fill', 'trakt-ovrigt-fill', 'trakt-nb-fill', 'trakt-raa-fill', 'trakt-gr-fill',
    ];
    // Öppna trakt-kortet (bottom sheet) + ladda ev. sparad anteckning (via ref → aldrig stale).
    // Gäller Vida/SKS/RAÄ-features. Egna områden/traktgränser är boundary-markörer → eget markörkort (line-hitbox).
    const oppnaKort = (kort: TraktKort, nyckel: string | null, vida: { key: string; synthId: string; ringLatLon: { lat: number; lon: number }[] } | null = null, extra: { kort: TraktKort; nyckel: string | null }[] = []) => {
      featureClickedRef.current = true;          // hindra att tom-yta-klicket stänger paneler
      setTraktStapel({ for: kort, extra });
      setTraktInfo(kort);
      setTraktKortNyckel(nyckel);
      setTraktKortVida(vida);
      setAnteckningUtkast(nyckel ? (anteckningarRef.current[nyckel]?.text || '') : '');
      setAnteckningSkrivlage(false);
      setTraktKortSvepY(0);
    };
    // Vidas LINJER (kraftledning, basväg): kortet öppnas av linje-trycket (närmaste linje vinner, egna och Vidas tillsammans) via den här.
    oppnaVidaLinjeRef.current = (props: any) => {
      const k = vidaLinjeKort(props?.FLBESKR);
      oppnaKort({ kategori: 'linje', kalla: 'Vida', rubrik: k.namn, nr: '', arealHa: null, rader: [], grupp: k.grupp, forklaring: k.forklaring }, typeof props?._nyckel === 'string' ? props._nyckel : null, null);
    };
    // Öppna en Vida-traktdels ytkort utifrån dess partKey — delas av tryck-på-ytan (onKlick)
    // och tryck-på-numret (yta-nr-hit). Samma kort, en källa.
    const oppnaTraktdelKort = (partKey: string) => {
      const num = numreringRef.current;
      const del = traktdelDelarRef.current.find((d: any) => d.partKey === partKey);
      if (!del) return;
      const props: any = del.props || {};
      const txt = (v: any) => (v == null ? '' : String(v).trim());
      const bitNr = num.visaBitNummer ? num.bitNr.get(partKey) : undefined;
      const trdel = txt(props.TRDEL_NR_K);
      const kort: TraktKort = {
        kategori: 'traktdel', arealHa: null, rader: [],
        rubrik: bitNr != null ? `Område ${bitNr}` : (trdel ? `Traktdel ${trdel}` : 'Traktdel'),
        kalla: bitNr != null ? (trdel ? `Traktdel ${trdel}` : 'Vida') : 'Vida',
        nr: '',
      };
      oppnaKort(kort, partKey ? `traktdel:${partKey}` : null, { key: partKey, synthId: 'vida-td:' + partKey, ringLatLon: del.ringLatLon });
    };
    // Pratbubblan på en Vida-yta, -linje eller -traktdel: kortet för just DEN (samma kort som ett tryck på ytan ger), utifrån kommentarens nyckel.
    oppnaVidaMalRef.current = (nyckel: string, features: any[]) => {
      if (nyckel.startsWith('traktdel:')) { oppnaTraktdelKort(nyckel.slice('traktdel:'.length)); return true; }
      const i = vidaNycklar(features).indexOf(nyckel);
      const f = i >= 0 ? features[i] : null;
      if (!f) return false;
      const props: any = f.properties ?? {};
      if (/Line/.test(String(f.geometry?.type))) { oppnaVidaLinjeRef.current?.({ ...props, _nyckel: nyckel }); return true; }
      const kat = klassaTraktFeature(props).kategori;
      if (kat === 'ignorera') return false;
      let kort = byggTraktKort(props);
      if (kat === 'hansyn' || kat === 'ovrigt') kort = { ...kort, kalla: 'Vida', nr: '' };
      oppnaKort(kort, ytaNyckel(props), null);
      return true;
    };
    const onKlick = (e: any) => {
      if (skotningDrawingRef.current || omradeRitningRef.current || hornEditActiveRef.current || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current) return;   // urvalsritning: tryck = hörn
      if (ritlageRef.current) return;            // Rita linje/Rita yta: tryck = punkt, inget ytkort (körvyn visar Vida-ytorna alltid)
      if (larmPlacering) return;                 // mitt i en larmflytt
      // Prioritet (lib/klickPrioritet): avstå om ett HÖGRE lager utanför trakt-setet vann
      // (hög/markör över en traktdels-yta, ytnummer, larm). valjMinstaYta väljer redan den
      // vassaste trakt-featuren (punkt<linje<yta), så vinnare === dess kategori = vår tur.
      const vinnare = vinnandeKategoriForKarta(map, e.point);
      if (vinnare === 'larm' || vinnare === 'yta-nr') return;
      const lager = LAGER.filter((l) => map.getLayer(l));
      const träffar = lager.length ? map.queryRenderedFeatures(e.point, { layers: lager }) : [];
      if (!träffar.length) return;
      const traktKand = träffar.filter((f: any) => klassaTraktFeature(f.properties).kategori !== 'ignorera');
      if (traktKand.length) {
        const vald = valjMinstaYta(bastaKategoriFeatures<any>(traktKand));   // KATEGORIN avgör (hänsyn före traktdel) — Vidas ytor saknar areal, så storleken kan inte
        if (vald) {
          const valdKat = kategoriForLager((vald as any).layer?.id) ?? 'yta';
          if (vinnare && vinnare !== valdKat) return;   // en icke-trakt-punkt/linje slog vår yta → avstå
          // ÖVERLAPPANDE YTOR (Martin 2026-11-23): ligger flera Vida-ytor över varandra under trycket (Hänsyn 3 och en fornlämningsyta) visas ALLA i samma kort, staplade:
          // fara → kultur/fornlämning → hänsyn/nyckelbiotop → övriga. Traktdelen och rågången är aldrig med. En enda yta öppnas som alltid.
          const kortFranYta = (pr: any) => {
            let k = byggTraktKort(pr);
            const kt = klassaTraktFeature(pr).kategori;
            if (kt === 'hansyn' || kt === 'ovrigt') k = { ...k, kalla: 'Vida', nr: '' };
            return { kort: k, nyckel: ytaNyckel(pr) };
          };
          if (valdKat === 'yta') {
            const stapel = stapelOrdning<any>(traktKand, (f) => ytaNyckel(f.properties) ?? JSON.stringify(f.properties), (f) => stapelRang(traktKortBetydelse(kortFranYta(f.properties).kort).grupp), (f) => traktArealHa(f.properties || {}));
            if (stapel.length >= 2) {
              const [forst, ...resten] = stapel.map((f) => kortFranYta(f.properties));
              oppnaKort(forst.kort, forst.nyckel, null, resten);
              return;
            }
          }
          const props: any = vald.properties || {};
          const kat = klassaTraktFeature(props).kategori;
          const num = numreringRef.current;
          const txt = (v: any) => (v == null ? '' : String(v).trim());
          let vida: { key: string; synthId: string; ringLatLon: { lat: number; lon: number }[] } | null = null;
          let kort = byggTraktKort(props);
          let nyckel = ytaNyckel(props);
          if (kat === 'traktdel') {
            // vald = DELYTA (_partKey) → DEN delens nummer/ring/analys + per-DEL anteckning. Titel: "Område <nr>"
            // (serien) med undertext "Traktdel <TRDEL_NR_K>"; en ensam bit utan Vida-nr visar ingen siffra.
            const partKey = txt(props._partKey);
            const del = traktdelDelarRef.current.find((d: any) => d.partKey === partKey);
            if (del) vida = { key: partKey, synthId: 'vida-td:' + partKey, ringLatLon: del.ringLatLon };
            const bitNr = num.visaBitNummer ? num.bitNr.get(partKey) : undefined;
            const trdel = txt(props.TRDEL_NR_K);
            kort = {
              kategori: 'traktdel', arealHa: null, rader: [],   // numret ligger i rubriken; area/analys separat
              rubrik: bitNr != null ? `Område ${bitNr}` : (trdel ? `Traktdel ${trdel}` : 'Traktdel'),
              kalla: bitNr != null ? (trdel ? `Traktdel ${trdel}` : 'Vida') : 'Vida',
              nr: '',
            };
            nyckel = partKey ? `traktdel:${partKey}` : null;
          } else if (kat === 'hansyn' || kat === 'ovrigt') {
            // Samma namn som kartans etikett: rubriken är brickan + typen ("Hänsyn 1 · Kant mot vatten", "Övrigt 4"), byggd av byggTraktKort (lib/ytaNamn) — samma som i listan och instruktionskortet.
            // Vidas ATGARD är kommentaren (visas först i kortet, märkt "Vida · traktdirektiv"); källan är bara "Vida".
            kort = { ...kort, kalla: 'Vida', nr: '' };
          }
          oppnaKort(kort, nyckel, vida);
        }
      }
    };
    const onEnter = () => { map.getCanvas().style.cursor = 'pointer'; };
    const onLeave = () => { map.getCanvas().style.cursor = ''; };
    // Tryck på ytans SIFFRA (yta-nr-hit, 44 px träffyta) → öppnar ALLTID ytkortet, även när
    // högar täcker ytan. Högst prioritet efter larmet (lib/klickPrioritet). Dispatchar på
    // feature-identiteten (boundary → markörens gränskort, traktdel → Vida-bitens kort).
    const onYtaNrKlick = (e: any) => {
      if (skotningDrawingRef.current || omradeRitningRef.current || hornEditActiveRef.current || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current) return;
      if (ritlageRef.current) return;            // Rita linje/Rita yta: tryck = punkt, inget ytkort
      if (larmPlacering) return;
      if (vinnandeKategoriForKarta(map, e.point) !== 'yta-nr') return;   // bara larmet är högre
      const p = e.features?.[0]?.properties;
      if (!p) return;
      featureClickedRef.current = true;
      if (p.slag === 'boundary') {
        const m = markersRef.current.find((x: any) => String(x.id) === String(p.mid));
        if (m) oppnaGranskort(m);
      } else if (p.slag === 'traktdel') {
        oppnaTraktdelKort(String(p.partKey));
      }
    };
    // Tryck på fastighetsgränsen (rågången): kortet "Fastighetsgräns · X mot Y" + "Gränsen kan avvika några meter …". Bara vid tryck — aldrig framme av sig själv.
    const onRagangKlick = (e: any) => {
      if (skotningDrawingRef.current || omradeRitningRef.current || hornEditActiveRef.current || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current) return;
      if (ritlageRef.current || larmPlacering) return;
      if (vinnandeKategoriForKarta(map, e.point) !== 'fastighet') return;   // larm, ytnummer, symbol och linje är högre → avstå
      const g = gransVidTryck(e.lngLat, ragangRef.current, ragangToleransM(e.lngLat.lat, map.getZoom()));   // träffytans 11 px i meter vid den här zoomen (utzoomat är det mer än 14 m)
      if (!g) return;
      oppnaKort({ kategori: 'fastighetsgrans', kalla: 'Lantmäteriet', rubrik: gransRubrik(g), nr: '', arealHa: null, rader: [], grupp: 'info', forklaring: FASTIGHET_KORT_MENING }, null, null);
    };
    for (const l of LAGER) {
      map.on('click', l, onKlick);
      map.on('mouseenter', l, onEnter);
      map.on('mouseleave', l, onLeave);
    }
    map.on('click', 'trakt-ragang-hit', onRagangKlick);
    map.on('mouseenter', 'trakt-ragang-hit', onEnter);
    map.on('mouseleave', 'trakt-ragang-hit', onLeave);
    map.on('click', 'yta-nr-hit', onYtaNrKlick);
    map.on('mouseenter', 'yta-nr-hit', onEnter);
    map.on('mouseleave', 'yta-nr-hit', onLeave);
    return () => {
      for (const l of LAGER) {
        map.off('click', l, onKlick);
        map.off('mouseenter', l, onEnter);
        map.off('mouseleave', l, onLeave);
      }
      map.off('click', 'trakt-ragang-hit', onRagangKlick);
      map.off('mouseenter', 'trakt-ragang-hit', onEnter);
      map.off('mouseleave', 'trakt-ragang-hit', onLeave);
      map.off('click', 'yta-nr-hit', onYtaNrKlick);
      map.off('mouseenter', 'yta-nr-hit', onEnter);
      map.off('mouseleave', 'yta-nr-hit', onLeave);
      oppnaVidaLinjeRef.current = null;
      oppnaVidaMalRef.current = null;
    };
  }, [mapLibreReady, larmPlacering]);

  // === Tryck på en PRATBUBBLA → bubblans EGEN markering öppnas (Martin 2026-11-26) ===
  // Varje bubbla på en linje, yta eller traktdel har en egen träffyta (lib/kommentarTecken, kategorin 'kommentar' i lib/klickPrioritet) som slår allt under sig — förut öppnade ett tryck
  // på en bubbla ovanför ytans namn traktdelen i stället. Bubblan i en symbols hörn hör till symbolen: dess träffyta växer när den har en kommentar, och trycket öppnar symbolens kort.
  const oppnaKommentarMalRef = useRef<((nyckel: string) => void) | null>(null);
  oppnaKommentarMalRef.current = (nyckel: string) => {
    featureClickedRef.current = true;
    if (nyckel.startsWith('marker:')) {
      const m = (markersRef.current as any[]).find((x) => markerNyckel(x?.id) === nyckel);
      if (m) setMarkerMenuOpen(m.id);
      return;
    }
    if (nyckel.startsWith('omrade:')) {
      const m = (markersRef.current as any[]).find((x) => `omrade:${x?.id}` === nyckel);
      if (m) oppnaGranskort(m);
      return;
    }
    oppnaVidaMalRef.current?.(nyckel, traktGeo?.features ?? []);
  };
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const onBubbla = (e: any) => {
      if (skotningDrawingRef.current || omradeRitningRef.current || hornEditActiveRef.current || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current) return;
      if (ritlageRef.current || larmPlacering) return;
      if (vinnandeKategoriForKarta(map, e.point) !== 'kommentar') return;   // bara larmet är högre
      const narmast = narmasteTraff<any>(e.features ?? [], { x: e.point.x, y: e.point.y }, (lng: number, lat: number) => map.project([lng, lat]));
      const nyckel = narmast?.properties?.id;
      if (typeof nyckel === 'string') oppnaKommentarMalRef.current?.(nyckel);
    };
    const onEnter = () => { map.getCanvas().style.cursor = 'pointer'; };
    const onLeave = () => { map.getCanvas().style.cursor = ''; };
    const lager = TECKEN_TRAFF_LAGERLISTA.filter((l) => map.getLayer(l));
    for (const l of lager) { map.on('click', l, onBubbla); map.on('mouseenter', l, onEnter); map.on('mouseleave', l, onLeave); }
    return () => { for (const l of lager) { map.off('click', l, onBubbla); map.off('mouseenter', l, onEnter); map.off('mouseleave', l, onLeave); } };
  }, [mapLibreReady, larmPlacering]);

  // === Tryck på ett egna områdes/traktgräns YTA (grans-fill) → öppna markörkortet (som line-hitbox) ===
  // Fyllningen gör hela ytan tappbar, inte bara snitsel-linjen.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const onKlick = (e: any) => {
      if (skotningDrawingRef.current || omradeRitningRef.current || hornEditActiveRef.current || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current) return;
      if (isDrawMode || isZoneMode || larmPlacering) return;
      if (vinnandeKategoriForKarta(map, e.point) !== 'traktyta') return;   // hög/linje/ytnummer och alla specifika ytor (hänsyn, zon) är högre → avstå (annars öppnades ytkortet ovanpå högens popup, #587-krocken)
      const fid = e.features?.[0]?.properties?.id;
      if (fid == null) return;
      const m = markers.find((mm: any) => String(mm.id) === String(fid));
      if (!m) return;
      featureClickedRef.current = true;
      oppnaGranskort(m);   // egen boundary-markör → SAMMA yt-kort som Vida-bitarna (ett kort, inte två)
    };
    const onEnter = () => { map.getCanvas().style.cursor = 'pointer'; };
    const onLeave = () => { map.getCanvas().style.cursor = ''; };
    map.on('click', 'grans-fill', onKlick);
    map.on('mouseenter', 'grans-fill', onEnter);
    map.on('mouseleave', 'grans-fill', onLeave);
    return () => {
      map.off('click', 'grans-fill', onKlick);
      map.off('mouseenter', 'grans-fill', onEnter);
      map.off('mouseleave', 'grans-fill', onLeave);
    };
  }, [mapLibreReady, markers, markerMenuOpen, isDrawMode, isZoneMode, larmPlacering]);

  // === Larmkoordinat-pin: uppdatera position när koordinaten ändras (tom = ingen pin) ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const src: any = map.getSource('larm-pin-source');
    if (!src || !src.setData) return;
    // ALLA larmplatser (lib/larmpunkter): Vida lägger en vid varje avlägg. Bara objektets egen (`objektets`) går att trycka på — den ändrar planeraren.
    const features: any[] = larmPunkterAlla.map((p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lng, p.lat] }, properties: { objektets: p.objektets } }));
    src.setData({ type: 'FeatureCollection', features } as any);
  }, [larmPunkterAlla, mapLibreReady]);

  // === Skotning polygon-ritning (canvas overlay — inga React state-uppdateringar under ritning) ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !skotningDrawing) return;

    const mapCanvas = map.getCanvas();
    const container = map.getContainer();

    // Skapa canvas overlay för ritning
    const overlay = document.createElement('canvas');
    overlay.width = container.clientWidth * (window.devicePixelRatio || 1);
    overlay.height = container.clientHeight * (window.devicePixelRatio || 1);
    overlay.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:5;';
    container.appendChild(overlay);
    const ctx = overlay.getContext('2d')!;
    ctx.scale(window.devicePixelRatio || 1, window.devicePixelRatio || 1);
    skotningCanvasRef.current = overlay;

    // Tryck-per-punkt: börja alltid från tomt (ackumulera hörn över flera tryck)
    skotningCoordsRef.current = [];
    setSkotningPunkter(0);

    const screenToLngLatSk = (clientX: number, clientY: number): [number, number] => {
      const rect = mapCanvas.getBoundingClientRect();
      const pt = map.unproject([clientX - rect.left, clientY - rect.top]);
      return [pt.lng, pt.lat];
    };

    // Point-in-polygon (ray casting)
    const pointInPolygon = (point: [number, number], polygon: [number, number][]): boolean => {
      let inside = false;
      const [px, py] = point;
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const [xi, yi] = polygon[i];
        const [xj, yj] = polygon[j];
        if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
          inside = !inside;
        }
      }
      return inside;
    };

    // Rita polygon + hörn-punkter på canvas (tryck-per-punkt).
    // Projicerar GEO → container-pixlar VARJE anrop (körs på 'move') så hörnen
    // sitter fast i marken, inte i glaset, när man zoomar/panorerar mitt i ritningen.
    const drawOverlay = () => {
      const w = overlay.width / (window.devicePixelRatio || 1);
      const h = overlay.height / (window.devicePixelRatio || 1);
      ctx.clearRect(0, 0, w, h);

      const geo = skotningCoordsRef.current;
      if (geo.length === 0) return;
      const pts = geo.map(g => { const p = map.project(g as any); return [p.x, p.y] as [number, number]; });

      if (pts.length >= 2) {
        // Kantlinje (raka segment mellan tryck) + fyllning bara när ringen kan slutas (≥3)
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        if (pts.length >= 3) {
          ctx.closePath();
          ctx.fillStyle = 'rgba(29,158,117,0.2)';
          ctx.fill();
        }
        ctx.strokeStyle = '#1d9e75';
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();

        // Streckad stäng-linje (sista → första punkt)
        const last = pts[pts.length - 1];
        const first = pts[0];
        ctx.beginPath();
        ctx.moveTo(last[0], last[1]);
        ctx.lineTo(first[0], first[1]);
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = '#1d9e75';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Hörn-punkter — första hörnet får en yttre ring som stäng-mål när ringen kan slutas
      for (let i = 0; i < pts.length; i++) {
        const vx = pts[i][0], vy = pts[i][1];
        const isFirst = i === 0;
        if (isFirst && pts.length >= 3) {
          ctx.beginPath();
          ctx.arc(vx, vy, 13, 0, 2 * Math.PI);
          ctx.strokeStyle = 'rgba(29,158,117,0.5)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(vx, vy, isFirst ? 7 : 5, 0, 2 * Math.PI);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.strokeStyle = '#1d9e75';
        ctx.lineWidth = isFirst ? 3 : 2;
        ctx.stroke();
      }
    };

    let downX = 0, downY = 0, lastX = 0, lastY = 0, moved = false, pressing = false;

    // Slut ringen: bygg polygon, identifiera högar, öppna panelen.
    // (Hög-kalkyl + panel oförändrade — bara flyttade hit från onUp så "Klar" kan anropa dem.)
    const finalizeSkotning = () => {
      const coords = [...skotningCoordsRef.current];
      if (coords.length < 3) return; // behöver minst 3 hörn — behåll ritläget

      // Ta bort canvas overlay
      if (skotningCanvasRef.current && skotningCanvasRef.current.parentNode) {
        skotningCanvasRef.current.parentNode.removeChild(skotningCanvasRef.current);
        skotningCanvasRef.current = null;
      }

      map.dragPan.enable();
      map.scrollZoom.enable();
      if (map.touchZoomRotate) map.touchZoomRotate.enable();

      skotningCoordsRef.current = [];
      setSkotningPunkter(0);

      // Close polygon
      const polygon = [...coords, coords[0]];
      setSkotningPolygon(polygon);
      setSkotningCoords(coords);
      setSkotningDrawing(false);
      setSkotningSparat(false);
      setSkotningChecked({});

      // Update polygon on map (en enda gång)
      try {
        const src = map.getSource('skotning-source') as any;
        if (src) {
          src.setData({
            type: 'FeatureCollection',
            features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [polygon] } }],
          });
        }
        const dashSrc = map.getSource('skotning-dash-source') as any;
        if (dashSrc) dashSrc.setData({ type: 'FeatureCollection', features: [] });
      } catch { /* */ }

      // Identify högar within polygon — respektera aktiva lager
      try {
        const getSortColor = sortimentFarg;

        const grouped: { sortiment: string; volym: number; color: string; typ: 'virke' | 'grot' }[] = [];
        let antalHogar = 0;

        // Virke-högar (bara om virkes-lagret är aktivt)
        if (hogarPa) {
          const virkeSortMap: Record<string, { volym: number; color: string }> = {};
          for (const f of hogarFeaturesRef.current) {
            const [lng, lat] = f.geometry.coordinates;
            if (pointInPolygon([lng, lat], coords)) {
              antalHogar++;
              const svJson = f.properties?.sortimentVolymJson;
              if (svJson) {
                try {
                  const sv: Record<string, number> = JSON.parse(svJson);
                  for (const [sort, vol] of Object.entries(sv)) {
                    const v = typeof vol === 'number' ? vol : parseFloat(vol) || 0;
                    if (virkeSortMap[sort]) {
                      virkeSortMap[sort].volym += v;
                    } else {
                      virkeSortMap[sort] = { volym: v, color: getSortColor(sort) };
                    }
                  }
                } catch { /* */ }
              }
            }
          }
          const virkeItems = Object.entries(virkeSortMap)
            .map(([sortiment, d]) => ({ sortiment, volym: Math.round(d.volym * 10) / 10, color: d.color, typ: 'virke' as const }))
            .sort((a, b) => b.volym - a.volym);
          grouped.push(...virkeItems);
        }

        // GROT-högar (bara om GROT-lagret är aktivt)
        if (overlays.grothogar) {
          let grotVol = 0;
          let grotCount = 0;
          for (const f of grotFeaturesRef.current) {
            const [lng, lat] = f.geometry.coordinates;
            if (pointInPolygon([lng, lat], coords)) {
              antalHogar++;
              grotVol += f.properties?.volym || 0;
              grotCount++;
            }
          }
          if (grotCount > 0) {
            grouped.push({ sortiment: 'GROT', volym: Math.round(grotVol * 10) / 10, color: GROT_FARG, typ: 'grot' });
          }
        }

        setSkotningHogar(grouped);
        setSkotningAntalHogar(antalHogar);
        const checked: Record<number, boolean> = {};
        grouped.forEach((_, i) => { checked[i] = true; });
        setSkotningChecked(checked);
      } catch (err) { console.error('[Skotning] hogar identify error:', err); }

      setSkotningPanel(true);
      setSkotningSparat(false);
    };
    skotningFinalizeRef.current = finalizeSkotning; // "Klar"-knappen i mode-bannern anropar denna

    const onDown = (e: MouseEvent | TouchEvent) => {
      if ('button' in e && e.button !== 0) return;
      const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
      const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
      downX = clientX; downY = clientY; lastX = clientX; lastY = clientY;
      moved = false;
      pressing = true;
    };

    const onMove = (e: MouseEvent | TouchEvent) => {
      if (!pressing) return;
      const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
      const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
      lastX = clientX; lastY = clientY;
      // Rörelse > 5px ⇒ det var ett drag (inte ett tryck) → ritar inte
      if (Math.abs(clientX - downX) > 5 || Math.abs(clientY - downY) > 5) moved = true;
    };

    const onUp = () => {
      if (!pressing) return;
      pressing = false;
      if (moved) { moved = false; return; } // drag = panorering, ritar inte

      const geo = skotningCoordsRef.current;
      // Tryck nära första hörnet (≥3 hörn satta) → slut ringen.
      // Projicera första GEO-hörnet till nuvarande skärmläge (funkar även efter zoom/pan).
      if (geo.length >= 3) {
        const rect = mapCanvas.getBoundingClientRect();
        const fp = map.project(geo[0] as any);
        const dx = fp.x - (lastX - rect.left), dy = fp.y - (lastY - rect.top);
        if (dx * dx + dy * dy < 225) { finalizeSkotning(); return; } // 15px (225 = 15²)
      }
      // Annars: sätt ett nytt hörn — unprojicera DIREKT till GEO (sanningen lagras i marken)
      const coord = screenToLngLatSk(lastX, lastY);
      skotningCoordsRef.current.push(coord);
      setSkotningPunkter(skotningCoordsRef.current.length);
      drawOverlay();
    };

    mapCanvas.addEventListener('mousedown', onDown);
    mapCanvas.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    mapCanvas.addEventListener('touchstart', onDown, { passive: true });
    mapCanvas.addEventListener('touchmove', onMove, { passive: true });
    document.addEventListener('touchend', onUp);

    // Rita om (omprojicera hörnen från GEO) medan kartan rör sig → polygonen sitter fast i marken
    map.on('move', drawOverlay);

    // Kartan är INTE låst — man ska kunna zooma/panorera mitt i ritningen (drag = pan, tryck = hörn).
    // Crosshair via CSS-klass med stylesheet-!important (se <style>): vinner över MapLibres inline
    // grab-cursor och kan INTE skrivas över per-event av drag-handlers. Håller kryss hela läget.
    map.getCanvasContainer().classList.add('skotning-rita');

    return () => {
      mapCanvas.removeEventListener('mousedown', onDown);
      mapCanvas.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      mapCanvas.removeEventListener('touchstart', onDown);
      mapCanvas.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onUp);
      map.off('move', drawOverlay);
      map.getCanvasContainer().classList.remove('skotning-rita');
      if (map.dragPan) map.dragPan.enable();
      if (map.scrollZoom) map.scrollZoom.enable();
      if (map.touchZoomRotate) map.touchZoomRotate.enable();
      skotningFinalizeRef.current = null;
      // Cleanup canvas
      if (skotningCanvasRef.current && skotningCanvasRef.current.parentNode) {
        skotningCanvasRef.current.parentNode.removeChild(skotningCanvasRef.current);
        skotningCanvasRef.current = null;
      }
    };
  }, [skotningDrawing, mapLibreReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // === PR B: egna områden — samma ritmekanik som skotning (lib/polygonRitning), egen finalize ===
  // Sluter ringen → sparar som traktgräns-markering {isLine, lineType:'boundary', nummer, path} och öppnar markörkortet.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !omradeRitning) return;
    setOmradePunkter(0);
    const handle = startaPolygonRitning({
      map,
      farg: LEGEND.fara,   // ritas som traktgräns → förhandsvisa i snitsel-rött, inte grönt
      onPunkter: (n) => setOmradePunkter(n),
      onKlar: (coords) => {
        // Nästa lediga nummer bland objektets egna områden (nummer återanvänds inte tanklöst men
        // fyller lägsta lediga så listan hålls tät). Redigerbart i kortet efteråt.
        // Nästa lediga i objektets ENA serie (efter Vidas hänsyn-nr + traktdel-delarna). Redigerbart efteråt.
        // Ett eget område ÄR tekniskt en traktgräns-markering (isLine boundary) med nummer — ingen egen
        // typ. Då hänger allt som redan finns för traktgräns på den: snitsel-rendering, TMA + traktanalys,
        // volym, redigera hörn (Förläng), radera. Nummer LAGRAS (kodbevis: DB-rad = isLine boundary + nummer).
        const nummer = numreringRef.current.nastaGransNr;
        // Slut ringen (polygonRitning lämnar den öppen) → snitsel-linjen ritar även sista kanten (tillbaka
        // till första hörnet), annars saknas en sida i röd-gula snitseln. Fyllningen sluts redan i grans-source.
        const ringCoords = coords.slice();
        const f0 = ringCoords[0], l0 = ringCoords[ringCoords.length - 1];
        if (f0 && l0 && (f0[0] !== l0[0] || f0[1] !== l0[1])) ringCoords.push([f0[0], f0[1]]);
        const path = ringCoords.map(([lng, lat]) => latLonToSvg(lat, lng));
        const nyGrans: any = nyGransOmrade(Date.now(), nummer, path);
        saveToHistory([...markers]);
        setMarkers((prev: any[]) => [...prev, nyGrans]);
        saveMarkerToDb(nyGrans);
        setOmradeRitning(false);
        oppnaGranskort(nyGrans);   // öppna SAMMA yt-kort som Vida-bitarna (analys/volym/anteckning/redigera/radera)
      },
    });
    omradeRitningHandleRef.current = handle;
    return () => { handle.avbryt(); omradeRitningHandleRef.current = null; };
  }, [omradeRitning, mapLibreReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // Douglas-Peucker linjeförenkling (tar [lng,lat][] och returnerar förenklad version)
  const simplifyCoords = (coords: [number, number][], tolerance: number): [number, number][] => {
    if (coords.length <= 2) return coords;
    // Hitta punkten längst bort från linjen start→slut
    const [sx, sy] = coords[0];
    const [ex, ey] = coords[coords.length - 1];
    let maxDist = 0;
    let maxIdx = 0;
    const lineLenSq = (ex - sx) ** 2 + (ey - sy) ** 2;
    for (let i = 1; i < coords.length - 1; i++) {
      const [px, py] = coords[i];
      let dist: number;
      if (lineLenSq === 0) {
        dist = Math.sqrt((px - sx) ** 2 + (py - sy) ** 2);
      } else {
        const t = Math.max(0, Math.min(1, ((px - sx) * (ex - sx) + (py - sy) * (ey - sy)) / lineLenSq));
        const projX = sx + t * (ex - sx);
        const projY = sy + t * (ey - sy);
        dist = Math.sqrt((px - projX) ** 2 + (py - projY) ** 2);
      }
      if (dist > maxDist) { maxDist = dist; maxIdx = i; }
    }
    if (maxDist > tolerance) {
      const left = simplifyCoords(coords.slice(0, maxIdx + 1), tolerance);
      const right = simplifyCoords(coords.slice(maxIdx), tolerance);
      return [...left.slice(0, -1), ...right];
    }
    return [coords[0], coords[coords.length - 1]];
  };

  // Hjälpfunktioner för att avsluta ritning med [lng,lat]-coords
  // Rensa ritnings-preview layers
  const clearDrawingPreview = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    tomRitForhandsvisning(map);
  };

  // === "Redigera hörn" (dra hörnen) — corner-drag på boundary-markörer. Behåller markörernas id →
  // nummer, anteckning och media (nyckel omrade:<id>) följer med. En justerad trakt redigeras som EN helhet: alla Vida-delar samtidigt, gemensamma hörn ritas och flyttas EN gång (lib/traktTopologi).
  // Rita live-preview (snitsel + siffror) + handtag ur topologin (hornTopRef, [lng,lat]).
  const ritaHornEdit = () => {
    const map = mapInstanceRef.current; if (!map) return;
    const top = hornTopRef.current;
    try {
      const polySrc = map.getSource('hornedit-poly-source') as any;
      const ringar = top ? topRingar(top) : [];
      if (polySrc) {
        polySrc.setData({ type: 'FeatureCollection', features: ringar.filter((r) => r.ring.length >= 3).map((r) => ({ type: 'Feature', properties: { id: r.id }, geometry: { type: 'Polygon', coordinates: [slutRing(r.ring)] } })) });
      }
      const ptsSrc = map.getSource('hornedit-pts-source') as any;
      if (ptsSrc && top) {
        const feats: any[] = [];
        const sel = hornValRef.current, dr = hornDragRef.current;
        for (const h of unikaHorn(top)) feats.push({ type: 'Feature', properties: { kind: 'vertex', i: h.id, sel: sel === h.id, drag: dr?.id === h.id }, geometry: { type: 'Point', coordinates: [h.pt[0], h.pt[1]] } });
        for (const k of unikaKanter(top)) feats.push({ type: 'Feature', properties: { kind: 'mid', kantId: k.id }, geometry: { type: 'Point', coordinates: [k.pt[0], k.pt[1]] } });
        // På touch ritas det dragna hörnet ovanför fingret: en tunn linje + en liten prick visar var fingret är.
        if (dr?.finger && top.horn[dr.id]) {
          const p = top.horn[dr.id];
          feats.push({ type: 'Feature', properties: { kind: 'stem' }, geometry: { type: 'LineString', coordinates: [[p[0], p[1]], [dr.finger[0], dr.finger[1]]] } });
          feats.push({ type: 'Feature', properties: { kind: 'finger' }, geometry: { type: 'Point', coordinates: [dr.finger[0], dr.finger[1]] } });
        }
        for (const r of ringar) { const nr = hornNrRef.current.get(r.id); if (nr && r.ring.length >= 3) { const c = ringMitt(r.ring); feats.push({ type: 'Feature', properties: { kind: 'nr', nr }, geometry: { type: 'Point', coordinates: [c[0], c[1]] } }); } }
        ptsSrc.setData({ type: 'FeatureCollection', features: feats });
      } else if (ptsSrc) ptsSrc.setData({ type: 'FeatureCollection', features: [] });
    } catch { /* source not ready */ }
  };
  // Ångra-stapeln och markeringen av ett hörn (Redigera hörn). EN ångra-steg = en handling (ett drag, ett nytt hörn, ett borttaget hörn).
  const visaHornKvitto = (text: string, ton: 'ok' | 'fel') => {
    if (hornKvittoTimerRef.current) clearTimeout(hornKvittoTimerRef.current);
    setHornKvitto({ text, ton });
    hornKvittoTimerRef.current = setTimeout(() => { setHornKvitto(null); hornKvittoTimerRef.current = null; }, ton === 'ok' ? 4000 : 6000);
  };
  const hornSkjutInAngra = () => {
    if (!hornTopRef.current) return;
    hornAngraRef.current = skjutInSteg(hornAngraRef.current, hornTopRef.current);
    setHornAngraAntal(hornAngraRef.current.length);
  };
  const hornValj = (id: number | null) => { hornValRef.current = id; setHornVal(id); ritaHornEdit(); };
  const hornAngra = () => {
    const r = angraSteg(hornAngraRef.current);
    if (!r.t) return;
    hornAngraRef.current = r.steg; setHornAngraAntal(r.steg.length);
    hornTopRef.current = r.t; setHornAntal(antalHorn(r.t));
    hornValRef.current = null; setHornVal(null);
    ritaHornEdit();
  };
  const hornTaBort = () => {
    const id = hornValRef.current; const top = hornTopRef.current;
    if (id == null || !top) return;
    const ny = topTaBort(top, id);
    if (ny === top) return;   // en yta behöver minst tre hörn
    hornSkjutInAngra();
    hornTopRef.current = ny; setHornAntal(antalHorn(ny));
    hornValRef.current = null; setHornVal(null);
    ritaHornEdit();
  };
  // Vilka delar hör ihop med markören? En justerad del (fromVidaTd) redigeras tillsammans med ALLA justerade delar på objektet; ett eget område redigeras ensamt.
  const gransGrupp = (marker: any): any[] => {
    const arGrans = (m: any) => m.isLine && m.lineType === 'boundary' && Array.isArray(m.path) && m.path.length >= 3;
    if (!marker?.fromVidaTd) return [marker];
    return (markersRef.current as any[]).filter((m: any) => arGrans(m) && m.fromVidaTd);
  };
  // Starta corner-drag på en boundary-markör (och dess grannar). Öppnar ringarna (unika hörn), döljer originalen, tänder handtagen.
  const startaHornEdit = (marker: any) => {
    if (!marker || !marker.path || marker.path.length < 3) return;
    const grupp = gransGrupp(marker).filter((m: any) => m && m.path && m.path.length >= 3);
    if (grupp.length === 0) return;
    const top = byggTopologi(grupp.map((m: any) => ({ id: String(m.id), ring: m.path.map((p: any) => { const { lat, lon } = svgToLatLon(p.x, p.y); return [lon, lat] as [number, number]; }) })));
    hornTopRef.current = top;
    hornAngraRef.current = []; setHornAngraAntal(0); setHornAntal(antalHorn(top)); setHornDelarAntal(grupp.length);
    hornValRef.current = null; setHornVal(null); hornDragRef.current = null;
    redigeraGransRef.current = { markers: grupp.map((m: any) => ({ ...m })), primar: String(marker.id) };
    const num = numreringRef.current;
    hornNrRef.current = new Map(grupp.map((m: any) => { const n = num.visaGransNummer ? num.gransNr.get(String(m.id)) : null; return [String(m.id), n != null ? String(n) : '']; }));
    saveToHistory([...markers]);
    setRedigeraGransIdn(grupp.map((m: any) => String(m.id)));   // dölj originalens snitsel/tappyta/siffra medan man redigerar
    setHornEditActive(true);
    stangTraktKort();
  };
  // Avsluta corner-drag. spara=true → uppdatera path på BEFINTLIGA markörer (samma id) + verifierat spara. Bara markörer vars ring ändrats skrivs.
  const avslutaHornEdit = (spara: boolean) => {
    const top = hornTopRef.current;
    const grupp = redigeraGransRef.current;
    if (spara && grupp && top) {
      const ut = new Map(topRingar(top).map((r) => [r.id, r.ring]));
      const andrade: any[] = [];
      for (const m of grupp.markers) {
        const ring = ut.get(String(m.id));
        if (!ring || ring.length < 3) continue;
        const svgPath = slutRing(ring).map(([lng, lat]) => latLonToSvg(lat, lng));
        if (ringAvtryck(svgPath) === ringAvtryck(m.path || [])) continue;   // oförändrad del skrivs inte
        andrade.push({ ...m, path: svgPath });
      }
      if (andrade.length > 0) {
        const ider = new Map(andrade.map((m) => [String(m.id), m]));
        setMarkers((prev: any[]) => prev.map((m: any) => ider.get(String(m.id)) || m));
        // Sparat lokalt först, sedan skickas kön direkt och kvittot säger SANNINGEN: "Gränsen är sparad" först när servern tagit emot den, annars att den väntar.
        const oid = valtObjekt?.id ? String(valtObjekt.id) : null;
        void (async () => {
          try {
            for (const m of andrade) await saveMarkerToDb(m);
            await skickaVantandeForst(8000);
            // Kön kan ha ett varv igång (en annan flik/startaren): vänta in att markeringarna lämnar kön, högst ~8 s, innan kvittot säger att de väntar.
            let kvar = true;
            for (let i = 0; i < 16 && kvar; i++) {
              kvar = oid ? (await vantandeMarkeringar(oid)).some((v) => ider.has(v.markerId)) : true;
              if (kvar) await new Promise((r) => setTimeout(r, 500));
            }
            const flera = andrade.length > 1;
            visaHornKvitto(kvar ? (flera ? 'Gränserna är sparade på enheten · skickas när nätet finns' : 'Gränsen är sparad på enheten · skickas när nätet finns') : (flera ? 'Gränserna är sparade' : 'Gränsen är sparad'), 'ok');
          } catch { visaHornKvitto('Gränsen kunde inte sparas – försök igen', 'fel'); }
        })();
      }
    }
    hornAngraRef.current = []; setHornAngraAntal(0);
    hornValRef.current = null; setHornVal(null); hornDragRef.current = null;
    setHornEditActive(false);
    redigeraGransRef.current = null;
    hornTopRef.current = null;
    hornNrRef.current = new Map();
    setRedigeraGransIdn([]);
    const map = mapInstanceRef.current;
    try {
      (map?.getSource('hornedit-poly-source') as any)?.setData({ type: 'FeatureCollection', features: [] });
      (map?.getSource('hornedit-pts-source') as any)?.setData({ type: 'FeatureCollection', features: [] });
    } catch { /* */ }
  };

  // === MapLibre: Uppdatera ritnings-preview layers ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    uppdateraRitForhandsvisning(map, currentDrawCoords, arPolygonRitning(isZoneMode, isDrawMode, drawType));
  }, [currentDrawCoords, isDrawMode, isZoneMode, drawType, mapLibreReady]);

  // === MapLibre: Click-handlers för linjer/zoner ===
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;

    // ALLA linjer (egna och Vidas) trycks här: träffytan är LINJE_TRAFF_PX (44 px) bred oavsett hur tunn linjen ritas, och när flera ligger under fingret
    // vinner den NÄRMASTE (lib/linjeTryck — avstånd i skärmpixlar till själva linjen, högst 22 px). En egen linje öppnar markörkortet/ytkortet, en Vida-linje
    // (Kraftledning, basväg) trakt-kortet. EN lyssnare på hela kartan (inte per lager) så att trycket aldrig hanteras två gånger.
    const onLineClick = (e: any) => {
      if (isDrawMode || isZoneMode || risaMarkMode || skotningDrawing || hornEditActiveRef.current || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current) return;   // tryck = mätpunkt / symbolplacering, inget kort
      if (ritlageRef.current || omradeRitningRef.current || larmPlacering) return;
      // Prioritet (lib/klickPrioritet): larm > ytnummer > punkt > LINJE > yta. Ligger trycket på något
      // högre (symbol/pil/hög/ytnummer) → avstå. Linjen träffas lätt av misstag längs hela sträckningen.
      if (vinnandeKategoriForKarta(map, e.point) !== 'linje') return;
      // KÖRORDNING (planerare): tryck på en egen väg = nästa siffra; tryck på en vägs ände = vänd riktningen. Inget kort öppnas.
      if (korLageRef.current) {
        const egna = map.getLayer(EGNA_LINJER_TRAFFLAGER) ? map.queryRenderedFeatures(e.point, { layers: [EGNA_LINJER_TRAFFLAGER] }) : [];
        const kor = narmasteLinje(
          { x: e.point.x, y: e.point.y },
          egna.filter((f: any) => korVagar.some((v) => v.id === String(f.properties?.id))).map((f: any) => ({ geometri: f.geometry, data: f })),
          (lng, lat) => map.project([lng, lat]),
        );
        if (!kor) return;
        const id = String((kor.kandidat.data as any).properties.id);
        const v = korVagar.find((x) => x.id === id);
        if (!v) return;
        const ANDE_PX = 32;
        const pa = (c: KorLngLat) => { const q = map.project(c); return Math.hypot(q.x - e.point.x, q.y - e.point.y); };
        const dStart = pa(v.coords[0]), dSlut = pa(v.coords[v.coords.length - 1]);
        const ande = Math.min(dStart, dSlut) <= ANDE_PX ? (dStart <= dSlut ? 'start' : 'slut') : null;
        tillampaKor(tryckPaVag(korVagar, id, ande));
        if (navigator.vibrate) navigator.vibrate(15);
        return;
      }
      const lager = [EGNA_LINJER_TRAFFLAGER, VIDA_LINJE_TRAFFLAGER].filter((l) => map.getLayer(l));
      const traffar = lager.length ? map.queryRenderedFeatures(e.point, { layers: lager }) : [];
      const vald = narmasteLinje(
        { x: e.point.x, y: e.point.y },
        traffar.map((f: any) => ({ geometri: f.geometry, data: f })),
        (lng, lat) => map.project([lng, lat]),
      );
      if (!vald) return;
      const atgard = linjeAtgard(vald.kandidat.data as any, markers, { stickvagMode, snitselKarta: true });   // kartan syns alltid i gå-läget
      if (!atgard) return;
      if (atgard.typ === 'vida') { oppnaVidaLinjeRef.current?.(atgard.props); return; }
      // Snitsel-KARTLÄGET: tryck på en stickväg = mät mot DEN (lås). Otvetydigt val när det är trångt. Tryck igen på samma → tillbaka till auto.
      if (atgard.typ === 'stickvag-mat') { setMatVagId(prev => prev === String(atgard.marker.id) ? null : String(atgard.marker.id)); return; }
      // Egna områden/traktgränser (boundary) → SAMMA yt-kort som Vida-bitarna (ett kort, inte två).
      if (atgard.typ === 'granskort') { oppnaGranskort(atgard.marker); return; }
      setMarkerMenuOpen(atgard.marker.id === markerMenuOpen ? null : atgard.marker.id);
    };

    const onZoneClick = (e: any) => {
      if (isDrawMode || isZoneMode || risaMarkMode || skotningDrawing || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current) return;   // tryck = mätpunkt / symbolplacering, inget kort
      // Zon = yta (lägst prioritet, lib/klickPrioritet). Avstå om något högre (punkt/linje/ytnummer) träffas.
      if (vinnandeKategoriForKarta(map, e.point) !== 'yta') return;
      if (e.features && e.features.length > 0) {
        // Ligger flera egna zoner över varandra vinner den MINSTA (samma regel som Vidas ytor), inte den som ritats sist.
        const yta = (m: any) => { const q: { x: number; y: number }[] = m?.path ?? []; let a = 0; for (let i = 0; i < q.length; i++) { const r = q[(i + 1) % q.length]; a += q[i].x * r.y - r.x * q[i].y; } return Math.abs(a) / 2; };
        const zoner = e.features.map((f: any) => markers.find(m => String(m.id) === String(f.properties.id))).filter(Boolean) as any[];
        const marker = zoner.length ? zoner.reduce((bast, m) => (yta(m) < yta(bast) ? m : bast)) : undefined;
        if (marker) {
          setMarkerMenuOpen(marker.id === markerMenuOpen ? null : marker.id);
        }
      }
    };

    map.on('click', onLineClick);
    map.on('click', 'zone-fill', onZoneClick);

    // Cursor change on hover (use container with !important to override MapLibre CSS)
    const container = map.getCanvasContainer();
    const onEnter = () => { if (!isDrawMode && !isZoneMode) container.style.setProperty('cursor', 'pointer', 'important'); };
    const onLeave = () => { if (!isDrawMode && !isZoneMode) container.style.removeProperty('cursor'); };
    map.on('mouseenter', 'line-hitbox', onEnter);
    map.on('mouseleave', 'line-hitbox', onLeave);
    map.on('mouseenter', 'trakt-linje-hit', onEnter);
    map.on('mouseleave', 'trakt-linje-hit', onLeave);
    map.on('mouseenter', 'zone-fill', onEnter);
    map.on('mouseleave', 'zone-fill', onLeave);

    return () => {
      map.off('click', onLineClick);
      map.off('click', 'zone-fill', onZoneClick);
      map.off('mouseenter', 'line-hitbox', onEnter);
      map.off('mouseleave', 'line-hitbox', onLeave);
      map.off('mouseenter', 'trakt-linje-hit', onEnter);
      map.off('mouseleave', 'trakt-linje-hit', onLeave);
      map.off('mouseenter', 'zone-fill', onEnter);
      map.off('mouseleave', 'zone-fill', onLeave);
    };
  }, [mapLibreReady, isDrawMode, isZoneMode, markers, markerMenuOpen, stickvagMode, risaMarkMode, skotningDrawing]); // eslint-disable-line react-hooks/exhaustive-deps

  // Centrera på GPS-position
  const centerOnMe = () => {
    const map = mapInstanceRef.current;
    const gpsPosition = gps.pos();   // {lat, lon} ur butiken (läses när knappen trycks)
    if (map && gpsPosition) {
      map.flyTo({
        center: [gpsPosition.lon, gpsPosition.lat],
        zoom: 16.5,
        duration: 500,
      });
    }
  };
  
  // Kompass - rotera kartan efter enhetens riktning
  const toggleCompass = () => {
    if (!compassMode) {
      // Aktivera kompass - nollställ manuell rotation
      setMapRotation(0);
      lastHeadingRef.current = 0;
      
      const orientationEvent = typeof DeviceOrientationEvent !== 'undefined' ? (DeviceOrientationEvent as DeviceOrientationMedTillstand) : undefined;
      if (orientationEvent && typeof orientationEvent.requestPermission === 'function') {
        // iOS 13+ kräver tillstånd
        orientationEvent.requestPermission()
          .then(permission => {
            if (permission === 'granted') {
              setCompassMode(true);
              window.addEventListener('deviceorientation', handleOrientation);
            }
          })
          .catch(console.error);
      } else {
        // Android och äldre iOS
        setCompassMode(true);
        window.addEventListener('deviceorientation', handleOrientation);
      }
    } else {
      // Stäng av kompass
      setCompassMode(false);
      setDeviceHeading(0);
      lastHeadingRef.current = 0;
      window.removeEventListener('deviceorientation', handleOrientation);
    }
  };
  
  const handleOrientation = (event: DeviceOrientationEvent & { webkitCompassHeading?: number }) => {
    // webkitCompassHeading för iOS, alpha för Android
    let heading = event.webkitCompassHeading || (360 - (event.alpha ?? 0));
    if (heading !== null && !isNaN(heading)) {
      // Normalisera till 0-360
      heading = ((heading % 360) + 360) % 360;

      // BATTERI: deviceorientation fyrar ~60 Hz. Emitera bara max 10 Hz OCH vid verklig ändring > 3°
      // (annars 60 setDeviceHeading/sek → 60 re-renders + i körvy 60 easeTo/sek). Ren gate i lib/kompass.
      const nu = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      if (!skaEmittaHeading(heading, kompassSisteRawRef.current, nu, kompassSisteTsRef.current)) return;
      kompassSisteRawRef.current = heading;
      kompassSisteTsRef.current = nu;

      // Smooth rotation - hitta kortaste vägen
      let lastHeading = lastHeadingRef.current;
      // Normalisera lastHeading också
      const normalizedLast = ((lastHeading % 360) + 360) % 360;
      
      let diff = heading - normalizedLast;
      
      // Om skillnaden är mer än 180°, ta kortare vägen
      if (diff > 180) {
        diff -= 360;
      } else if (diff < -180) {
        diff += 360;
      }
      
      // Beräkna ny smooth heading
      const smoothHeading = lastHeading + diff;
      lastHeadingRef.current = smoothHeading;
      setDeviceHeading(smoothHeading);
    }
  };
  
  // Cleanup kompass vid unmount
  useEffect(() => {
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation);
    };
  }, []);

  // Aktivera körvyns kompass-rotation. iOS 13+ kräver DeviceOrientationEvent.requestPermission()
  // från en ANVÄNDARGEST (knapptryck) första gången — appen lyssnade men frågade aldrig, därför
  // kom ingen kompassdata och kartan låg stilla. Efter beviljande minns vi valet (localStorage)
  // och auto-aktiverar nästa gång körvyn öppnas. Failar det (nekat / sensor saknas) sätts ett
  // ärligt status → norr-upp, ingen krasch, ingen tyst död knapp.
  const aktiveraKompass = async (franGest: boolean) => {
    const DOE: any = typeof DeviceOrientationEvent !== 'undefined' ? DeviceOrientationEvent : null;
    if (!DOE) { setKorvyKompass('saknas'); return; }                       // ingen sensor (dator)
    if (typeof DOE.requestPermission === 'function') {                     // iOS 13+
      const tidigareJa = (() => { try { return localStorage.getItem('korvy_kompass') === 'granted'; } catch { return false; } })();
      if (!franGest && !tidigareJa) { setKorvyKompass('av'); return; }      // auto utan tidigare ja → visa knappen
      try {
        const perm = await DOE.requestPermission();
        if (perm !== 'granted') { try { localStorage.removeItem('korvy_kompass'); } catch {} setKorvyKompass('nekad'); return; }
        try { localStorage.setItem('korvy_kompass', 'granted'); } catch {}
      } catch {
        // requestPermission avvisad (t.ex. auto utan gest) → norr-upp; visa knappen om det var ett tryck
        setKorvyKompass(franGest ? 'nekad' : 'av'); return;
      }
    }
    // Android / äldre iOS (ingen requestPermission) ELLER redan beviljad iOS
    window.addEventListener('deviceorientation', handleOrientation);
    setKorvyKompass('aktiv');
    if (franGest) { try { localStorage.setItem('korvy_kompass_pa', '1'); } catch { /* */ } }   // föraren valde det själv → minns
  };
  // Slå av kompassen (raden i Lager-menyn). Glöm valet så den inte auto-aktiveras nästa gång.
  const stoppaKompass = () => {
    window.removeEventListener('deviceorientation', handleOrientation);
    setKorvyKompass('av');
    try { localStorage.removeItem('korvy_kompass_pa'); } catch { /* */ }
  };

  // Körvy öppnas → kompassen är AV som standard (rad i Lager-menyn, ingen knapp på kartan). Den auto-aktiveras BARA om
  // föraren själv slagit på den förut (korvy_kompass_pa) — och på iOS även då bara om tillståndet redan getts. Stängs → rensa.
  useEffect(() => {
    if (korvyActive) {
      let valde = false; try { valde = localStorage.getItem('korvy_kompass_pa') === '1'; } catch { /* */ }
      if (valde) aktiveraKompass(false);
    } else {
      window.removeEventListener('deviceorientation', handleOrientation);
      setKorvyKompass('av');
    }
    return () => { window.removeEventListener('deviceorientation', handleOrientation); };
  }, [korvyActive]); // eslint-disable-line react-hooks/exhaustive-deps
  
  // Synlighet
  // Lager-synlighet. DEFAULT: allt synligt. Persisteras PER OBJEKT (localStorage). Ett lager är
  // synligt om det inte UTTRYCKLIGEN släckts (!== false) → framtida linjetyper defaultar synliga
  // och kan aldrig hamna i "stig-fällan" (saknad default = osynlig). Bug 2026-07: trail + (de borttagna) backRoad*
  // saknades i defaulten → alltid dolda tills föraren tände dem manuellt, om och om igen.
  const DEFAULT_VISIBLE_LINES: Record<string, boolean> = {
    boundary: true, mainRoad: true, nature: true, ditch: true, trail: true,
    sideRoadRed: true, sideRoadYellow: true, sideRoadBlue: true,
  };
  const DEFAULT_VISIBLE_ZONES: Record<string, boolean> = {
    wet: true, steep: true, protected: true, culture: true, noentry: true, fornlamning: true,
  };
  const DEFAULT_VISIBLE_LAYERS: Record<string, boolean> = { symbols: true, arrows: true, zones: true, lines: true };
  const [visibleLines, setVisibleLines] = useState<Record<string, boolean>>(DEFAULT_VISIBLE_LINES);
  const [visibleZones, setVisibleZones] = useState<Record<string, boolean>>(DEFAULT_VISIBLE_ZONES);
  const [visibleLayers, setVisibleLayers] = useState<Record<string, boolean>>(DEFAULT_VISIBLE_LAYERS);

  // Ladda lager-synligheten för objektet. Mergas ÖVER defaults så en sparad inställning ALDRIG
  // kan dölja ett lager som inte fanns när den sparades (framtida lager syns).
  useEffect(() => {
    if (!valtObjekt?.id) return;
    try {
      const raw = localStorage.getItem('skogLager_v1_' + valtObjekt.id);
      const s = raw ? JSON.parse(raw) : {};
      setVisibleLines({ ...DEFAULT_VISIBLE_LINES, ...(s.lines || {}) });
      setVisibleZones({ ...DEFAULT_VISIBLE_ZONES, ...(s.zones || {}) });
      setVisibleLayers({ ...DEFAULT_VISIBLE_LAYERS, ...(s.layers || {}) });
    } catch {}
  }, [valtObjekt?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Spara vid varje ändring — tänder/släcker föraren ett lager förblir det så tills han ändrar
  // igen. Deps utan objekt-id (id läses ur closure vid fyrning) undviker stale-write vid objektbyte.
  useEffect(() => {
    if (!valtObjekt?.id) return;
    try {
      localStorage.setItem('skogLager_v1_' + valtObjekt.id, JSON.stringify({ lines: visibleLines, zones: visibleZones, layers: visibleLayers }));
    } catch {}
  }, [visibleLines, visibleZones, visibleLayers]); // eslint-disable-line react-hooks/exhaustive-deps

  // Volymberäkning
  const [volymResultat, setVolymResultat] = useState<VolymResultat | null>(null);
  const [volymLoading, setVolymLoading] = useState(false);
  const lastVolymPathRef = useRef<{ lat: number; lon: number }[] | null>(null);
  // Körbarhetsanalys
  const [korbarhetsResultat, setKorbarhetsResultat] = useState<KorbarhetsResultat | null>(null);
  const [korbarhetsLoading, setKorbarhetsLoading] = useState(false);

  // Kör volym+körbarhets-beräkning för en path. Använd vid första beräkning OCH vid retry.
  const runVolymBerakning = useCallback((latLonPath: { lat: number; lon: number }[]) => {
    lastVolymPathRef.current = latLonPath;
    setVolymLoading(true);
    setVolymResultat(null);
    setKorbarhetsLoading(true);
    setKorbarhetsResultat(null);
    beraknaVolym(latLonPath, '/api/wms-proxy').then(res => {
      setVolymResultat(res);
      setVolymLoading(false);
    }).catch(() => {
      setVolymResultat(emptyResult(0, 'Beräkning misslyckades'));
      setVolymLoading(false);
    });
    beraknaKorbarhet(latLonPath, '/api/wms-proxy', '/api/sgu-proxy').then(res => {
      setKorbarhetsResultat(res);
      setKorbarhetsLoading(false);
    }).catch(() => {
      setKorbarhetsResultat({ status: 'error', fordelning: { gron: 0, gul: 0, rod: 0 }, dominantJordart: 'Okänd', jordartFordelning: [], medelLutning: 0, felmeddelande: 'Körbarhetsanalys misslyckades' });
      setKorbarhetsLoading(false);
    });
  }, []);

  // Auto-spara beräknad data till trakt_data.beraknad
  useEffect(() => {
    if (!volymResultat || volymResultat.status !== 'done') return;
    setTraktData(prev => ({
      ...prev,
      beraknad: {
        ...prev.beraknad,
        volymHa: volymResultat.totalVolymHa,
        totalVolym: volymResultat.totalVolym,
        areal: volymResultat.areal,
        medeldiameter: volymResultat.medeldiameter,
        medelhojd: volymResultat.medelhojd,
        grundyta: volymResultat.grundyta,
        tradslag: volymResultat.tradslag.map(t => ({ namn: t.namn, volymHa: t.volymHa, totalVolym: t.totalVolym, andel: t.andel })),
        skanningsAr: volymResultat.skanningsAr,
        sluAr: volymResultat.sluAr,
        beraknadAt: Date.now(),
      },
    }));
  }, [volymResultat]);

  useEffect(() => {
    if (!korbarhetsResultat || korbarhetsResultat.status !== 'done') return;
    setTraktData(prev => ({
      ...prev,
      beraknad: {
        ...prev.beraknad,
        jordart: korbarhetsResultat.dominantJordart,
        jordartFordelning: korbarhetsResultat.jordartFordelning,
        medelLutning: korbarhetsResultat.medelLutning,
        beraknadAt: Date.now(),
      },
    }));
  }, [korbarhetsResultat]);

  // TMA-varning (traktgräns nära väg) – per boundary
  const [tmaResults, setTmaResults] = useState<Record<string, TmaCheckResult>>({});
  const tmaCheckedRef = useRef<Record<string, string>>({}); // markerId → hash, undviker dubbelkoll
  const tmaWarningMarkersRef = useRef<any[]>([]); // MapLibre Markers för ⚠-ikoner
  const [tmaOpen, setTmaOpen] = useState<string | null>(null); // boundary-id för öppen panel
  const [tmaRisk, setTmaRisk] = useState<Record<string, (boolean | null)[]>>({}); // per boundary: 7 riskfrågor
  const [tmaWeather, setTmaWeather] = useState<SmhiWeather | null>(null);
  const [tmaSamrad, setTmaSamrad] = useState<Record<string, {
    fallare: string;
    tmaBil: boolean | null;
    checkboxes: boolean[];
    datum: string;
    kvitterad: boolean;
    kvitteradDatum: string;
  }>>({});

  // === BRANDRISK ===
  const [brandRisk, setBrandRisk] = useState<{
    status: 'idle' | 'loading' | 'done' | 'error';
    currentFwi: number;
    currentIdx: number;
  } | null>(null);
  const [brandOpen, setBrandOpen] = useState(false);
  const [brandEldningsforbud, setBrandEldningsforbud] = useState(false);
  const [brandKontakter, setBrandKontakter] = useState({
    uppdragsgivareNamn: '', uppdragsgivareTel: '',
    forsakringsbolag: '', forsakringsnummer: '',
    raddningstjanstNamn: '', raddningstjanstTel: '',
  });
  const [brandTillbud, setBrandTillbud] = useState<{
    datum: string; beskrivning: string; atgard: string;
    lat: number; lon: number; photoData: string; rapporteradTill: string;
  }[]>([]);
  const [brandNewTillbud, setBrandNewTillbud] = useState({
    datum: new Date().toISOString().slice(0, 16),
    beskrivning: '', atgard: '', rapporteradTill: '', photoData: '',
  });
  const [brandEfterkontroll, setBrandEfterkontroll] = useState({
    datum: new Date().toISOString().slice(0, 16),
    noteringar: '', kvitterad: false,
  });
  const [brandUtrustning, setBrandUtrustning] = useState([false, false, false, false]);
  const [brandLarmChecklista, setBrandLarmChecklista] = useState([false, false, false, false, false]);

  // === TRAKTANALYS ===
  const [tractAnalysis, setTractAnalysis] = useState<Record<string, TraktAnalysisResult>>({}); // per boundary id
  const tractAnalysisCheckedRef = useRef<Record<string, string>>({}); // boundary id → hash

  // Hjälpare: alla TMA-resultat som har vägar (för rendering)
  const tmaWithRoads = useMemo(() => Object.entries(tmaResults).filter(([, r]) => r.status === 'done' && r.roads.length > 0), [tmaResults]);
  // En väg räknas EN gång per objekt (lib/tmaVagar): ETT band och EN symbol per väg, hos den del som ligger närmast — inte en per traktdel och inte en per sträcka.
  const tmaVagar = useMemo(() => samlaVagvarningar(tmaWithRoads, (id) => (markers as any[]).some((m: any) => String(m.id) === id)), [tmaWithRoads, markers]);

  // === CACHE-FÖRST TMA-VÄGDATA: läs objekt_vagdata (fylld server-side av hämtaren) istället för live-anrop ===
  const [objektVagdata, setObjektVagdata] = useState<{ geometri: any; status: string } | null>(null);
  const objektVagdataRef = useRef<{ geometri: any; status: string } | null>(null);
  useEffect(() => { objektVagdataRef.current = objektVagdata; }, [objektVagdata]);
  useEffect(() => {
    if (!valtObjekt?.id) { setObjektVagdata(null); return; }
    let avbruten = false;
    (async () => {
      const { data } = await supabase.from('objekt_vagdata').select('geometri, status').eq('objekt_id', valtObjekt.id).maybeSingle();
      if (avbruten) return;
      setObjektVagdata(data ? { geometri: data.geometri, status: data.status } : { geometri: null, status: 'saknas' });
      tmaCheckedRef.current = {}; // ny cache laddad → tvinga om-koll av boundaries mot den (checkBoundaryTma läser cachen)
    })();
    return () => { avbruten = true; };
  }, [valtObjekt?.id]);
  // Lästes cachen mitt i en pågående server-hämtning (status='pagar', t.ex. planeraren tryckte precis
  // hämta) → läs om EN gång efter ~30 s så bannern släpps när hämtningen blivit klar (ok/misslyckad).
  // Ändrar INTE status igen om den fortfarande är 'pagar' → effekten återutlöses inte (kör bara en gång).
  // Server-hämtaren rörs inte; detta är bara en om-läsning av cachen. (/objekt läser redan om direkt.)
  useEffect(() => {
    if (objektVagdata?.status !== 'pagar' || !valtObjekt?.id) return;
    const objektId = valtObjekt.id;
    let avbruten = false;
    const t = setTimeout(async () => {
      const { data } = await supabase.from('objekt_vagdata').select('geometri, status').eq('objekt_id', objektId).maybeSingle();
      if (avbruten) return;
      setObjektVagdata(data ? { geometri: data.geometri, status: data.status } : { geometri: null, status: 'saknas' });
      tmaCheckedRef.current = {};
    }, 30000);
    return () => { avbruten = true; clearTimeout(t); };
  }, [objektVagdata?.status, valtObjekt?.id]);
  // Vägdata-status för +-menyns rad (Martins 5 lägen) — INGEN banner på kartan. Vägdata är cache-först
  // server-side (lib/vagdata via /api/vagdata-hamta + cron); klienten HÄMTAR inte, bara läser objekt_vagdata.
  // 'pagar' = server jobbar just nu · cachad geometri = 'ok' (N vägar) · ok utan geometri = 'tom' (äkta tomt) ·
  // ingen rad = 'saknas'. Enda kartsignal: röd prick på +-knappen vid 'misslyckad' (nedan).
  const harCachadVagdata = !!(objektVagdata?.geometri?.elements?.length);
  const vagdataAntalVagar: number = objektVagdata?.geometri?.elements?.length ?? 0;
  const vdStatus = objektVagdata?.status;
  const vagdataStatusKod: 'saknas' | 'pagar' | 'ok' | 'tom' | 'misslyckad' | null =
    !valtObjekt?.id ? null
    : vdStatus === 'misslyckad' ? 'misslyckad'
    : vdStatus === 'pagar' ? 'pagar'
    : harCachadVagdata ? 'ok'
    : vdStatus === 'ok' ? 'tom'
    : 'saknas';
  const vagdataVarde =
    vagdataStatusKod === 'saknas' ? 'Inte hämtad än'
    : vagdataStatusKod === 'pagar' ? 'Hämtas…'
    : vagdataStatusKod === 'ok' ? `${vagdataAntalVagar} väg${vagdataAntalVagar === 1 ? '' : 'ar'}`
    : vagdataStatusKod === 'tom' ? 'Inga vägar registrerade'
    : vagdataStatusKod === 'misslyckad' ? 'Kunde inte hämtas'
    : '';
  // Planerarens hämta-knapp i menyn → server-side /api/vagdata-hamta (samma som /objekt), sedan läs om.
  // Optimistiskt 'pagar' medan anropet pågår (raden visar "Hämtas…"). Förare: raden är bara information.
  const korOmVagdata = useCallback(async () => {
    const objektId = valtObjekt?.id;
    if (!objektId) return;
    setObjektVagdata(prev => ({ geometri: prev?.geometri ?? null, status: 'pagar' }));
    try { await fetch(`/api/vagdata-hamta?objekt_id=${objektId}`, { method: 'POST' }); }
    catch (e) { console.error('[Vägdata] omkörning:', e); }
    try {
      const { data } = await supabase.from('objekt_vagdata').select('geometri, status').eq('objekt_id', objektId).maybeSingle();
      setObjektVagdata(data ? { geometri: data.geometri, status: data.status } : { geometri: null, status: 'saknas' });
      tmaCheckedRef.current = {};
    } catch { /* */ }
  }, [valtObjekt?.id]);

  // === Vidas L_TRAKTDEL ska bete sig som egenritad traktgräns (samma TMA + traktanalys) ===
  // (justeradeTraktdelar deklareras tidigare — den används av dölj-filter-effekten för trakt-gr.)
  // Syntetiska "boundaries" ur objektets L_TRAKTDEL: id 'vida-td:<nyckel>', ring i lat/lon + SVG-path.
  // Anropas INNE i trigger-effekterna så latLonToSvg/svgToLatLon delar samma mapCenter-closure (exakt round-trip).
  const byggVidaTraktdelBoundaries = (): { id: string; key: string; ringLatLon: { lat: number; lon: number }[]; path: Point[] }[] => {
    // EN boundary per DELYTA (partKey). Justerade delar hoppas över (den nya markören bär analysen).
    return traktdelDelar
      .filter(d => !justeradeTraktdelar.has(d.partKey))
      .map(d => ({
        id: 'vida-td:' + d.partKey,
        key: d.partKey,
        ringLatLon: d.ringLatLon,
        path: d.ringLatLon.map(p => latLonToSvg(p.lat, p.lon)),
      }));
  };

  // Trigga TMA-kontroll per boundary individuellt (egenritade + Vidas traktdelar)
  useEffect(() => {
    const boundaryMarkers = markers.filter(m => m.isLine && m.lineType === 'boundary' && m.path && m.path.length > 1);
    const vidaB = byggVidaTraktdelBoundaries();
    // Enhetlig lista {id, path} — Vidas traktdelar bär samma form som en egenritad boundary-markör.
    const alla = [...boundaryMarkers.map(m => ({ id: String(m.id), path: m.path! })), ...vidaB.map(v => ({ id: v.id, path: v.path }))];
    const currentIds = new Set(alla.map(b => b.id));

    // Ta bort resultat för raderade boundaries
    setTmaResults(prev => {
      const next = { ...prev };
      let changed = false;
      for (const id of Object.keys(next)) {
        if (!currentIds.has(id)) {
          delete next[id];
          delete tmaCheckedRef.current[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    // Kolla varje boundary individuellt
    for (const bm of alla) {
      const bmId = bm.id;
      const hash = bmId + ':' + ringAvtryck(bm.path || []);   // GEOMETRIN, inte antalet hörn: ett flyttat hörn ger en ny kontroll (traktkortets rad visar sedan det nya resultatet)
      if (tmaCheckedRef.current[bmId] === hash) continue; // Redan kontrollerad
      tmaCheckedRef.current[bmId] = hash;

      console.log('[TMA] Kontrollerar boundary', bmId, 'pathLength:', bm.path?.length);

      // Sätt loading för denna boundary
      setTmaResults(prev => ({ ...prev, [bmId]: { status: 'loading', roads: [] } }));

      const path = bm.path;
      checkBoundaryTma([path]).then(result => {
        console.log('[TMA] Resultat för', bmId, ':', result.roads.length, 'vägar');
        setTmaResults(prev => ({ ...prev, [bmId]: result }));
      });

      // Hämta väder från första boundaryn som kollas (om inte redan hämtat)
      if (!tmaWeather) {
        const midPt = path[Math.floor(path.length / 2)];
        const { lat: wLat, lon: wLon } = svgToLatLon(midPt.x, midPt.y);
        fetchSmhiWeather(wLat, wLon);
      }
    }
    // objektVagdata + traktGeo med → när cachen/geometrin laddas (efter boundaries) körs kollen om (tmaCheckedRef nollas).
  }, [markers, objektVagdata, traktGeo]);

  // === TRAKTANALYS: kör /api/tract-analysis på en lat/lon-polygon ===
  // cacheKey satt (Vidas traktdelar) → resultatet cachas i trakt_data.beraknad.vidaAnalys → körs bara en gång.
  const korTraktAnalysPolygon = async (id: string, polygon: { lat: number; lon: number }[], cacheKey?: string) => {
    if (polygon.length < 3) return;
    setTractAnalysis(prev => ({ ...prev, [id]: { status: 'loading', hits: [], errors: [] } }));
    try {
      const resp = await fetch('/api/tract-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ polygon }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      const hits = data.hits || [];
      const errors = data.errors || [];
      setTractAnalysis(prev => ({ ...prev, [id]: { status: 'done', hits, errors, timestamp: Date.now() } }));
      if (cacheKey) {
        setTraktData(prev => ({
          ...prev,
          beraknad: { ...prev.beraknad, vidaAnalys: { ...(prev.beraknad?.vidaAnalys || {}), [cacheKey]: { hits, errors, at: Date.now() } } },
        }));
      }
    } catch (e: any) {
      console.error('[TractAnalysis] Error:', e);
      setTractAnalysis(prev => ({ ...prev, [id]: { status: 'error', hits: [], errors: [e.message || 'Analys misslyckades'] } }));
    }
  };
  // Egenritade boundaries: SVG-path → lat/lon (som förr; ingen cache-key → körs vid varje öppning).
  const runTractAnalysis = (boundaryId: string, path: Point[]) => korTraktAnalysPolygon(boundaryId, path.map(p => svgToLatLon(p.x, p.y)));

  useEffect(() => {
    const boundaryMarkers = markers.filter(m => m.isLine && m.lineType === 'boundary' && m.path && m.path.length > 2);
    const vidaB = byggVidaTraktdelBoundaries();
    const currentIds = new Set([...boundaryMarkers.map(m => String(m.id)), ...vidaB.map(v => v.id)]);

    // Ta bort resultat för raderade boundaries
    setTractAnalysis(prev => {
      const next = { ...prev };
      let changed = false;
      for (const id of Object.keys(next)) {
        if (!currentIds.has(id)) {
          delete next[id];
          delete tractAnalysisCheckedRef.current[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    // Egenritade: kör vid varje öppning (som idag).
    for (const bm of boundaryMarkers) {
      const bmId = String(bm.id);
      const hash = bmId + ':' + ringAvtryck(bm.path || []);   // GEOMETRIN, inte antalet hörn: ett flyttat hörn ger en ny kontroll (traktkortets rad visar sedan det nya resultatet)
      if (tractAnalysisCheckedRef.current[bmId] === hash) continue;
      tractAnalysisCheckedRef.current[bmId] = hash;
      console.log('[TractAnalysis] Startar analys för boundary', bmId);
      runTractAnalysis(bmId, bm.path!);
    }

    // Vidas traktdelar: EN gång per traktdel — läs cache i trakt_data om den finns, annars kör + cacha.
    // Gate på infoLoaded så trakt_data (cachen) hunnit laddas → annars skulle vi köra externa anrop i onödan
    // vid varje öppning (traktGeo kan ladda före trakt_data).
    if (infoLoaded) {
      for (const v of vidaB) {
        const hash = v.id + ':' + v.ringLatLon.length;
        if (tractAnalysisCheckedRef.current[v.id] === hash) continue;
        tractAnalysisCheckedRef.current[v.id] = hash;
        const cached = traktData.beraknad?.vidaAnalys?.[v.key];
        if (cached) {
          setTractAnalysis(prev => ({ ...prev, [v.id]: { status: 'done', hits: cached.hits || [], errors: cached.errors || [], timestamp: cached.at } }));
        } else {
          console.log('[TractAnalysis] Kör Vida-traktdel', v.key);
          korTraktAnalysPolygon(v.id, v.ringLatLon, v.key);
        }
      }
    }
  }, [markers, traktGeo, infoLoaded, traktData.beraknad?.vidaAnalys]);

  // Auto-spara traktanalys-restriktioner till trakt_data.beraknad. En omkörning ska ALLTID skriva
  // ÖVER — även när resultatet är TOMT. Ett tomt FÄRDIGT resultat är giltigt: hittar omkörningen
  // (med rätt origo) inga restriktioner ska de gamla ERSÄTTAS, aldrig ligga kvar. Tidigare returnerade
  // vi vid tomt → gamla fel-restriktioner (t.ex. felaktig Halen från gammalt origo) låg kvar i DB fast
  // traktkortets rad sa "inget hittat" (raden läser live-analysen, översikten den sparade).
  useEffect(() => {
    // Skriv BARA när minst en analys körts KLART ('done'). Innan dess (inga analyser än / laddar /
    // fel) rör vi INTE restriktioner — annars wipe:as sparad data under laddning eller vid analysfel.
    const klara = Object.values(tractAnalysis).filter(a => a.status === 'done');
    if (klara.length === 0) return;
    const allHits: TraktAnalysisHit[] = [];
    for (const a of klara) allHits.push(...a.hits);
    setTraktData(prev => ({
      ...prev,
      beraknad: {
        ...prev.beraknad,
        restriktioner: allHits.map(h => ({ type: h.type, name: h.name, details: h.details, warning: h.warning })),
        beraknadAt: Date.now(),
        restriktionerAnalyseradAt: Date.now(),
      },
    }));
  }, [tractAnalysis]);

  // === BRAND: Ladda sparad data från Supabase ===
  // Baslinjen (brandBasRef) sätts först när ALLA fyra läsningar lyckats; då sätts även ALLA fält (saknad rad = defaults), så
  // inget ligger kvar från föregående objekt. Ingen baslinje = ingen skrivning (läsfel → varning med "Försök igen").
  const brandBasRef = useRef<{ id: string; bas: BrandBaslinje } | null>(null);
  useEffect(() => {
    brandBasRef.current = null;
    markeraAutosparFel('brand', false);
    if (!valtObjekt?.id) return;
    const objektId = valtObjekt.id;
    let avbruten = false;   // objektet byttes under hämtningen → släng svaret
    const loadBrand = async () => {
      const samR = await supabase.from('brand_samrad').select('*').eq('objekt_id', objektId).maybeSingle();
      const kontR = await supabase.from('brand_kontakter').select('*').eq('objekt_id', objektId).maybeSingle();
      const tillR = await supabase.from('brand_tillbud').select('*').eq('objekt_id', objektId).order('datum', { ascending: false });
      const ekR = await supabase.from('brand_efterkontroll').select('*').eq('objekt_id', objektId).maybeSingle();
      if (avbruten) return;
      const fel = samR.error || kontR.error || tillR.error || ekR.error;
      if (fel) {
        console.error('[Brand] Kunde inte ladda från Supabase — autospar av för brand:', fel);
        markeraAutosparFel('brand', true);
        return;
      }
      const v = brandVardenFranRader(samR.data, kontR.data, ekR.data, new Date().toISOString().slice(0, 16));
      setBrandKontakter(v.kontakter);
      setBrandEfterkontroll(v.efterkontroll);
      setBrandUtrustning(v.utrustning);
      setBrandLarmChecklista(v.larmChecklista);
      setBrandTillbud((tillR.data || []).map((t: any) => ({
        datum: t.datum || '', beskrivning: t.beskrivning || '', atgard: t.atgard || '',
        lat: t.lat || 0, lon: t.lon || 0, photoData: t.photo_data || '', rapporteradTill: t.rapporterad_till || '',
      })));
      brandBasRef.current = { id: objektId, bas: brandKolumnerFranVarden(v) };
      console.log('[Brand] Laddade data från Supabase');
    };
    loadBrand();
    return () => { avbruten = true; };
  }, [valtObjekt?.id, autosparOm.brand]);

  // === BRAND: Spara samråd + kontakter (debounced) — bara tabeller/kolumner som ändrats ===
  // fwi_value utlöser aldrig en sparning och skrivs aldrig som NULL: det följer med brand_samrad bara när den ändå skrivs och
  // brandpanelen har ett klart värde (förut skrevs `brandRisk?.currentFwi || null` varje gång, och brandRisk finns bara medan
  // panelen är monterad → NULL i stort sett alltid).
  const brandSparaPagarRef = useRef(false);
  const brandSparaOmRef = useRef(false);
  const brandKorRef = useRef<() => Promise<void>>(async () => {});
  brandKorRef.current = async () => {
    const objektId = valtObjekt?.id;
    if (!objektId) return;
    if (testlageAktivRef.current) return;   // TESTFLIKEN (/maskin?som=): ingen skrivning
    const bb = brandBasRef.current;
    if (!bb || bb.id !== objektId) return;  // inte laddat ur DET HÄR objektet → skriv ingenting
    const fwi = brandRisk?.status === 'done' && Number.isFinite(brandRisk.currentFwi) ? brandRisk.currentFwi : null;
    const skriv = brandAttSkriva(bb.bas, { kontakter: brandKontakter, efterkontroll: brandEfterkontroll, utrustning: brandUtrustning, larmChecklista: brandLarmChecklista }, fwi);
    if (skriv.length === 0) return;
    if (brandSparaPagarRef.current) { brandSparaOmRef.current = true; return; }
    brandSparaPagarRef.current = true;
    try {
      for (const s of skriv) {
        const nu = new Date().toISOString();
        const rad: Record<string, unknown> = { objekt_id: objektId, ...s.kolumner, ...(s.tabell === 'brand_efterkontroll' ? {} : { updated_at: nu }) };
        const res = await upsertVerifierat<Record<string, unknown>>(supabase, s.tabell, rad, { onConflict: 'objekt_id', select: Object.keys(rad).join(',') });
        if (!res.ok) { console.error('[Brand] Spara till Supabase fel:', s.tabell, res.fel); continue; }
        // timestamptz kommer tillbaka med tidszon → jämför på 'YYYY-MM-DDTHH:mm' (UTC), som vi skickar och laddar
        const tillbaka: Record<string, unknown> = { ...res.rows[0] };
        if (typeof tillbaka.datum === 'string') tillbaka.datum = new Date(tillbaka.datum).toISOString().slice(0, 16);
        const missade = kolumnerSomInteLandade(Object.fromEntries(Object.keys(rad).filter(k => k !== 'updated_at').map(k => [k, rad[k]])), tillbaka);
        if (missade.length > 0) { console.error('[Brand] värdet landade inte i DB för:', s.tabell, missade.join(', ')); continue; }
        if (brandBasRef.current && brandBasRef.current.id === objektId) {
          const { fwi_value: _fwi, ...utanFwi } = s.kolumner;   // fwi_value ingår inte i baslinjen
          brandBasRef.current.bas = { ...brandBasRef.current.bas, [s.tabell]: { ...brandBasRef.current.bas[s.tabell], ...utanFwi } };
        }
        console.log('[Brand] Sparade', s.tabell, Object.keys(s.kolumner).join(','));
      }
    } finally {
      brandSparaPagarRef.current = false;
      if (brandSparaOmRef.current) { brandSparaOmRef.current = false; setTimeout(() => brandKorRef.current(), 0); }
    }
  };
  const brandSaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  useEffect(() => {
    if (!valtObjekt?.id) return;
    if (brandSaveTimeoutRef.current) clearTimeout(brandSaveTimeoutRef.current);
    brandSaveTimeoutRef.current = setTimeout(() => { brandKorRef.current(); }, 2000);
    return () => { if (brandSaveTimeoutRef.current) clearTimeout(brandSaveTimeoutRef.current); };
  }, [brandKontakter, brandEfterkontroll, brandUtrustning, brandLarmChecklista, valtObjekt?.id]);

  // === TMA: Ladda sparad data från Supabase ===
  // Baslinjen (tmaBasRef) sätts först när läsningen lyckats; då sätts även riskfrågor och samråd ovillkorligt (även tomt), så
  // inget ligger kvar från föregående objekts gränser. Ingen baslinje = ingen skrivning (läsfel → varning med "Försök igen").
  const tmaBasRef = useRef<{ id: string; bas: TmaBaslinje } | null>(null);
  useEffect(() => {
    tmaBasRef.current = null;
    markeraAutosparFel('tma', false);
    if (!valtObjekt?.id) return;
    const objektId = valtObjekt.id;
    let avbruten = false;   // objektet byttes under hämtningen → släng svaret
    const loadTma = async () => {
      const { data, error } = await supabase
        .from('tma_assessments')
        .select('boundary_id, risk_answers, risk_level, samrad_data')
        .eq('objekt_id', objektId);
      if (avbruten) return;
      if (error) {
        console.error('[TMA] Kunde inte ladda från Supabase — autospar av för TMA:', error);
        markeraAutosparFel('tma', true);
        return;
      }
      const v = tmaVardenFranRader((data || []) as TmaDbRad[], new Date().toISOString().split('T')[0]);
      setTmaRisk(v.risk);
      setTmaSamrad(v.samrad);
      tmaBasRef.current = { id: objektId, bas: tmaBaslinjeFran(v.risk, v.samrad) };
      if ((data || []).length > 0) console.log('[TMA] Laddade', data!.length, 'bedömningar från Supabase');
    };
    loadTma();
    return () => { avbruten = true; };
  }, [valtObjekt?.id, autosparOm.tma]);

  // === TMA: Spara till Supabase (debounced) — bara gränser/kolumner som ändrats ===
  // Vägkolumnerna (road_*) utlöser ALDRIG en sparning (tmaResults är inte med i deps) och skrivs bara när vägkontrollen är klar
  // med en väg — aldrig som NULL medan den laddar eller felar (förut skrevs sparad väginfo över med NULL).
  const tmaSparaPagarRef = useRef(false);
  const tmaSparaOmRef = useRef(false);
  const tmaKorRef = useRef<() => Promise<void>>(async () => {});
  tmaKorRef.current = async () => {
    const objektId = valtObjekt?.id;
    if (!objektId) return;
    if (testlageAktivRef.current) return;   // TESTFLIKEN (/maskin?som=): ingen skrivning
    const tb = tmaBasRef.current;
    if (!tb || tb.id !== objektId) return;  // inte laddat ur DET HÄR objektet → skriv ingenting
    const skriv = tmaAttSkriva(tb.bas, tmaRisk, tmaSamrad);
    if (skriv.length === 0) return;
    if (tmaSparaPagarRef.current) { tmaSparaOmRef.current = true; return; }
    tmaSparaPagarRef.current = true;
    try {
      for (const s of skriv) {
        const rad: Record<string, unknown> = { objekt_id: objektId, boundary_id: s.boundaryId, ...s.kolumner, ...tmaVagKolumner(tmaResults[s.boundaryId]), updated_at: new Date().toISOString() };
        const res = await upsertVerifierat<Record<string, unknown>>(supabase, 'tma_assessments', rad, { onConflict: 'objekt_id,boundary_id', select: Object.keys(rad).join(',') });
        if (!res.ok) { console.error('[TMA] Spara till Supabase fel:', res.fel, s.boundaryId); continue; }
        const missade = kolumnerSomInteLandade(Object.fromEntries(Object.keys(rad).filter(k => k !== 'updated_at').map(k => [k, rad[k]])), res.rows[0]);
        if (missade.length > 0) { console.error('[TMA] värdet landade inte i DB för:', s.boundaryId, missade.join(', ')); continue; }
        if (tmaBasRef.current && tmaBasRef.current.id === objektId) tmaBasRef.current.bas.set(s.boundaryId, { ...(tmaBasRef.current.bas.get(s.boundaryId) || {}), ...(s.ny ? s.nu : s.kolumner) });
        console.log('[TMA] Sparade', s.boundaryId, Object.keys(s.kolumner).join(','));
      }
    } finally {
      tmaSparaPagarRef.current = false;
      if (tmaSparaOmRef.current) { tmaSparaOmRef.current = false; setTimeout(() => tmaKorRef.current(), 0); }
    }
  };
  const tmaSaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  useEffect(() => {
    if (!valtObjekt?.id) return;
    if (tmaSaveTimeoutRef.current) clearTimeout(tmaSaveTimeoutRef.current);
    tmaSaveTimeoutRef.current = setTimeout(() => { tmaKorRef.current(); }, 1500);
    return () => { if (tmaSaveTimeoutRef.current) clearTimeout(tmaSaveTimeoutRef.current); };
  }, [tmaRisk, tmaSamrad, valtObjekt?.id]);

  // Drag för meny
  const dragStartY = useRef(0);
  const dragStartHeight = useRef(0);

  // Symboler grupperade för skogsbruk
  // === SVG IKONER (Tesla-stil) ===
  const renderIcon = (iconId: string, size: number = 24, color: string = '#fff') => {
    // Symbolernas glyfer bor i lib/symboler (EN källa: karta, meny, kort, dock, teckenförklaring, A4). Här finns bara pilarna kvar.
    if (iconId !== 'default' && (iconId in GLYF || iconId in SYMBOL_ALIAS)) return <SymbolGlyf typ={iconId} storlek={size} farg={color} />;
    const icons: Record<string, any> = {
      'fellingdirection': (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <line x1="12" y1="20" x2="12" y2="6" />
          <path d="M6 12 L12 4 L18 12" />
        </svg>
      ),
      'drivedirection': (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <line x1="4" y1="12" x2="18" y2="12" />
          <path d="M12 6 L20 12 L12 18" />
        </svg>
      ),
      // Liggande träd: stubbe, stam, krona (fällriktning)
      [TRAD_TYP]: (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="5" cy="19" r="2.2" />
          <line x1="6.6" y1="17.4" x2="12" y2="12" />
          <path d="M12 12 L14 5 M12 12 L19 10 M13 14 L20 13 M11 10 L12 4" />
        </svg>
      ),
      // Vit dubbelpil: kör upp och backa
      [KORUPP_TYP]: (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <line x1="12" y1="5" x2="12" y2="19" />
          <path d="M7 9 L12 4 L17 9 M7 15 L12 20 L17 15" />
        </svg>
      ),
    };
    return icons[iconId] || (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.5">
        <circle cx="12" cy="12" r="8" />
        <circle cx="12" cy="12" r="3" fill={color} />
      </svg>
    );
  };

  // Bakgrundsfärg för ikoner
  const getIconBackground = (symbolId: string): string => {
    // Färgen kommer ur FÄRGGRUPPEN (lib/larm/grupper); Info (Mörk) har den halvgenomskinliga svarta bakgrunden.
    return gruppForSymbol(symbolId) === 'info' ? 'rgba(0,0,0,0.6)' : symbolFarg(symbolId);
  };

  const getIconBorder = (symbolId: string): string => {
    return gruppForSymbol(symbolId) === 'info' ? FARG.fyllning : '#ffffff';   // vit kant på alla färggrupper — ingen andra nyans
  };

  // Symbolerna i menyn kommer ur lib/symboler (MENY_KATEGORIER, namn ur SYMBOL_NAMN). Gamla typer som tagits ur menyn (Kulturstubbe, Dike, Stig, Brant) ritas fortfarande
  // och finns kvar i markerTypes nedan — så en gammal markering aldrig blir namnlös.
  const KATEGORI_BG: Record<string, string> = { Naturvård: LEGEND.naturvard, Kultur: LEGEND.kultur };
  const symbolCategories = MENY_KATEGORIER.map((k) => ({
    name: k.namn,
    ...(KATEGORI_BG[k.namn] ? { bgColor: KATEGORI_BG[k.namn] } : {}),
    symbols: k.symboler.map((id) => ({ id, name: SYMBOL_NAMN[id] })),
  }));

  // Platt lista för bakåtkompatibilitet (menyn + typer som inte längre finns i menyn + Ved)
  // Ved-symbolen hör inte till någon palett: den sätts bara från Klar med trakten? › Ved. Den behöver ändå ett namn och en ikon överallt där markeringar listas.
  const markerTypes = [...symbolCategories.flatMap(cat => cat.symbols), ...UR_MENYN.map((id) => ({ id, name: SYMBOL_NAMN[id] })), { id: 'firewood', name: SYMBOL_NAMN.firewood }];

  const lineTypes = [
    { id: 'boundary', name: 'Traktgräns', color: LEGEND.fara, color2: LEGEND.gul, striped: true },
    { id: 'mainRoad', name: 'Basväg', color: LEGEND.vatten, color2: LEGEND.gul, striped: true },
    { id: 'sideRoadRed', name: 'Stickväg Röd', color: LEGEND.fara, striped: false },
    { id: 'sideRoadYellow', name: 'Stickväg Gul', color: LEGEND.gul, striped: false },
    { id: 'sideRoadBlue', name: 'Stickväg Blå', color: LEGEND.vatten, striped: false },
    { id: 'nature', name: 'Naturvård', color: LEGEND.naturvard },
    { id: 'ditch', name: 'Dike', color: LEGEND.dike, prov: DIKE_PROV_CSS },
    { id: 'trail', name: 'Stig/Led', color: LEGEND.vit, striped: false, dashed: true },
    // Stenmur: biotopskyddad hänsynslinje. Grå (enda gråa linjen). `color` = picker-swatch +
    // live-preview (mellangrå, syns i mörk meny OCH på ljus karta); kart-färgen sätts i lineTypeDefs.
    { id: 'stonewall', name: 'Stenmur', color: FARG_STENMUR, striped: false, dashed: true },
    // El-ledning som LINJE: planeraren drar en ledning på privata jobb utan Vida-underlag. Röd (Fara), larmar på avstånd till närmaste punkt, ingår i fällningscirkeln.
    { id: 'powerline', name: 'El-ledning', color: FARG_FARA, striped: false },
  ];

  const zoneTypes = [
    { id: 'wet', name: 'Blött', color: ZONE_COLORS.wet, icon: 'wet' },
    { id: 'steep', name: 'Brant', color: ZONE_COLORS.steep, icon: 'steep' },
    { id: 'protected', name: 'Hänsyn', color: ZONE_COLORS.protected, icon: 'naturecorner' },
    { id: 'culture', name: 'Kulturmiljö', color: ZONE_COLORS.culture, icon: 'culturemonument' },
    { id: 'noentry', name: 'Ej framkomlig', color: ZONE_COLORS.noentry, icon: 'warning' },
    { id: 'fornlamning', name: 'Fornlämning', color: ZONE_COLORS.fornlamning, icon: 'culturemonument' },
    { id: 'ungskog', name: 'Fäll inte ut här', color: ZONE_COLORS.ungskog, icon: 'eternitytree' },   // skog som står kvar (ungskog, plantor, annat bestånd): larmar inte, färgar fällningscirkeln grön, målbild 'kant' (Martin 2026-11-02)
    { id: 'gallring', name: 'Gallringszon', color: '#6b7c3a', icon: 'eternitytree' },
  ];

  // Gallringszon: huvudträdslaget väljs i pickern (Tall/Gran/Löv) och färgar zonen med SAMMA palett
  // som produktionshögarna — ögonen känner redan igen tall=orange, gran=grön, löv=björkvit. Löv =
  // #f0f0f0 (björkvit); den mörka casingen (rgba(0,0,0,0.6)) bär kontrasten mot ljus karta. Zonens
  // fält-färg tas alltså från trädslaget, inte från zoneTypes-posten (som bara ger picker-/kort-accent).
  const GALLRING_TRADSLAG = [
    { id: 'tall', name: 'Tall', color: GALLRING_FARG.tall },
    { id: 'gran', name: 'Gran', color: GALLRING_FARG.gran },
    { id: 'lov',  name: 'Löv',  color: GALLRING_FARG.lov },
  ];
  // Skyddsnät: en gallring-zon med SAKNAT/OKÄNT trädslag ska rendera SKRIKANDE MAGENTA — aldrig en
  // trovärdig oliv (#6b7c3a föll tidigare som "beige" och dolde luckan). En lucka ska SE UT som en
  // lucka (samma ärliga-fel-princip som överallt annars). Träffas bara om tradslag ≠ tall/gran/lov.
  const GALLRING_SAKNAT = '#ff00ff';
  const gallringFarg = (tradslag?: string | null) => GALLRING_TRADSLAG.find(t => t.id === tradslag)?.color || GALLRING_SAKNAT;
  // SAMMA färgspråk överallt — inga kartundantag: löv/björk är VIT även på kartytan (#f0f0f0), precis som
  // i produktionshögarna/pickern/korten. Vit fyllning kan aldrig ENSAM bära mot vita/benvita kartor (två
  // recept bevisade det) → synligheten kommer från RAMEN: löv får en BRED mörkgrå heldragen kant (#4d4b45,
  // ~2.5× tall/gran) som bär FORMEN där färgen sammanfaller med bakgrunden — samma grepp som felloutside-
  // symbolens vita kantring. Tall/gran = mörkare nyans av sin färg, normal tunn kant. Ingen streckning
  // (dash = linjernas språk: boundary/dike/nature/stonewall). Kart-fyllningen == identitetsfärgen (inget särfall).
  const GALLRING_KANT: Record<string, string> = { tall: '#a8531a', gran: '#0f6b4d', lov: '#4d4b45' };
  const gallringKantFarg = (tradslag?: string | null) => GALLRING_KANT[tradslag || ''] || GALLRING_SAKNAT;

  // Fällriktning är ett LIGGANDE TRÄD (TRAD_TYP) och kör upp och backa en VIT DUBBELPIL (KORUPP_TYP). De gamla gröna fällpilarna och körriktningspilarna ritas som förut tills de görs om
  // (träd: förslag i Fällriktning-läget · körordning: förslag i Körordning) — men går inte längre att placera.
  const arrowTypes = [
    { id: TRAD_TYP, name: 'Fällriktning', color: LEGEND.naturvard },
    { id: KORUPP_TYP, name: 'Kör upp och backa', color: FARG.text },
    { id: 'fellingdirection', name: 'Fällriktning', color: LEGEND.naturvard },
    { id: 'drivedirection', name: 'Körriktning', color: LEGEND.vatten },
  ];

  // Färger för stickvägar (Gallring)
  // BARA RÖD/GUL/BLÅ. De fem övriga togs bort 2026-07: de var en tyst FÄLLA — vägen sparades
  // som sideRoadGreen/Orange/... men findNearestStickvag räknar bara Red/Yellow/Blue, så
  // avståndsmätningen slutade fungera utan att något syntes. Verifierat före borttag: 0 sparade
  // vägar hade dessa färger. Färgen är dessutom skördarförarens navigering — blått snitselband
  // i skogen ska betyda blå väg i appen.
  const vagColors = [
    { id: 'rod', name: 'Röd', color: '#ff453a' },
    { id: 'gul', name: 'Gul', color: '#fbbf24' },
    { id: 'bla', name: 'Blå', color: '#3b82f6' },
  ];

  // === GPS ===
  // Konvertera lat/lon till SVG-koordinater (relativt till mapCenter)
  const latLonToSvg = (lat: number, lon: number) => {
    // Meter per grad (approximation för Sverige ~57°N)
    const mPerDegLat = 111320;
    const mPerDegLon = 111320 * Math.cos(mapCenter.lat * Math.PI / 180);
    
    // Skillnad från kartcentrum i meter
    const dxMeters = (lon - mapCenter.lng) * mPerDegLon;
    const dyMeters = (lat - mapCenter.lat) * mPerDegLat;
    
    // Konvertera till pixlar (scale = meter per pixel)
    // SVG-koordinater där (0,0) = mapCenter
    const x = dxMeters / scale;
    const y = -dyMeters / scale; // Negativ för att Y ökar nedåt
    
    return { x, y };
  };

  // Inverskonvertering: SVG-koordinater till lat/lon
  const svgToLatLon = (x: number, y: number) => {
    const mPerDegLat = 111320;
    const mPerDegLon = 111320 * Math.cos(mapCenter.lat * Math.PI / 180);
    const dxMeters = x * scale;
    const dyMeters = -y * scale;
    const lon = mapCenter.lng + dxMeters / mPerDegLon;
    const lat = mapCenter.lat + dyMeters / mPerDegLat;
    return { lat, lon };
  };

  // EN SANNING FÖR TRAKTGRÄNSEN (lib/justeradGrans, Martin 2026-11-25): de justerade kopiorna (boundary-markörer med fromVidaTd) räknas om till lng/lat med sidans egen svgToLatLon och skickas
  // till servern (objekt_traktgrans_justerad), så att vyn objekt_traktgrans — objektlistans "Här", traktanalysen och skogsdatan — ger den justerade gränsen i stället för Vidas original.
  // Härleds ur markörerna varje gång (aldrig för hand): ändras kopiorna ändras signaturen, raderas de töms servern. Bara riktig admin, inte medan hörn redigeras (då är markörerna gamla)
  // och inte förrän markörer, Vidas delar och origot hör till det här objektet (annars vägrar byggaren: hörn långt från Vida = fel origo → inget skrivs).
  const [justeradRetry, setJusteradRetry] = useState(0);
  useEffect(() => { const f = () => setJusteradRetry((n) => n + 1); window.addEventListener('online', f); return () => window.removeEventListener('online', f); }, []);
  useEffect(() => {
    const oid = valtObjekt?.id ? String(valtObjekt.id) : null;
    if (!oid || !isAdminRiktig || testlage || maskinlage) return;
    if (!markersLoaded || markersObjektIdRef.current !== oid || traktGeoHamtadFor !== oid || traktdelDelar.length === 0) return;
    if (hornEditActive || redigeraGransIdn.length > 0) return;
    const bygg = byggJusteradeDelar(markers as any[], traktdelDelar, svgToLatLon);
    if (!bygg.ok) { console.warn('Justerad traktgräns skickas inte:', bygg.skal); return; }
    const t = setTimeout(async () => {
      const svar = await synkaJusteradGrans(supabase as any, oid, bygg.delar);
      if (svar === 'skickad') raknaOmEfterGransandring();   // traktanalys + skogsdata räknar om på den nya gränsen direkt (annars vid nästa timkörning)
    }, 2500);
    return () => clearTimeout(t);
  }, [markers, markersLoaded, valtObjekt?.id, isAdminRiktig, testlage, maskinlage, traktGeoHamtadFor, traktdelDelar, hornEditActive, redigeraGransIdn, mapCenter, mapZoom, justeradRetry]); // eslint-disable-line react-hooks/exhaustive-deps -- svgToLatLon läser mapCenter/mapZoom som är med

  // Per område (ⓘ-kortet, lib/omradeFramsteg): kartans numrerade ytor — Vidas traktdelar (en "Justera gräns"-kopia ersätter sin del) + egna traktgränser.
  // En ensam yta heter "Trakten". Läses av raknaAvverkat via ref; nyckeln nedan räknar om när områdena eller markeringarna ändras.
  {
    const omraden: Omrade[] = [];
    for (const d of traktdelDelar) {
      if (justeradeTraktdelar.has(d.partKey)) continue;
      const nr = objektNumrering.visaBitNummer ? objektNumrering.bitNr.get(d.partKey) : undefined;
      omraden.push({ id: `td:${d.partKey}`, namn: nr != null ? `Område ${nr}` : 'Trakten', ring: d.ringLngLat as [number, number][] });
    }
    for (const m of markers as any[]) {
      if (!(m.isLine && m.lineType === 'boundary' && Array.isArray(m.path) && m.path.length > 2)) continue;
      const nr = objektNumrering.visaGransNummer ? objektNumrering.gransNr.get(String(m.id)) : undefined;
      omraden.push({ id: `grans:${m.id}`, namn: nr != null ? `Område ${nr}` : 'Trakten', ring: m.path.map((p: any) => { const ll = svgToLatLon(p.x, p.y); return [ll.lon, ll.lat] as [number, number]; }) });
    }
    const markeringar: MiljoMarkering[] = (markers as any[])
      .filter((m) => m.isMarker && (m.type === 'highstump' || m.type === 'eternitytree' || m.type === 'naturecorner'))
      .map((m) => { const ll = (m.lng != null && m.lat != null) ? { lon: Number(m.lng), lat: Number(m.lat) } : svgToLatLon(m.x, m.y); return { type: m.type, antal: m.antal ?? null, lng: ll.lon, lat: ll.lat }; });
    framstegIndataRef.current = { omraden, markeringar, certifierat: arCertifierat(valtObjekt?.cert) };
  }
  const framstegNyckel = `${framstegIndataRef.current.omraden.map((o) => `${o.id}:${o.ring.length}`).join(',')}|${framstegIndataRef.current.markeringar.length}|${framstegIndataRef.current.markeringar.reduce((s, m) => s + (m.antal ?? 1), 0)}|${framstegIndataRef.current.certifierat}`;
  useEffect(() => { if (korvyActive) raknaAvverkat('framsteg'); }, [framstegNyckel, korvyActive, raknaAvverkat]);

  // REDIGERA LINJER (Martin 2026-10-25, skiss 47–48): sudda, förläng och koppla ihop — vägar och alla ritade linjer; Vidas linjer kan döljas (aldrig ändras). Se lib/hooks/useLinjeRedigering.
  const linjeRed = useLinjeRedigering({
    map: mapInstanceRef.current, klar: mapLibreReady, markers, markersRef: markersRef as any, setMarkers: setMarkers as any, deleteMarker: deleteMarkerFromDb,
    svgToLatLon, latLonToSvg, visibleLines, traktGeo, objektId: valtObjekt?.id ? String(valtObjekt.id) : null, arAdmin: isAdminRiktig, db: supabase as any, mergeChecked: mergeCheckedIdsRef,
  });
  const [redAterEfterRit, setRedAterEfterRit] = useState(false);   // "Rita" ur Redigera linjer: när ritningen är klar eller avbruten är man tillbaka i redigeringen
  // Rita ur Redigera linjer: ritningen är en vanlig ritning; när den är klar eller avbruten (isDrawMode av och typlistan stängd) är man tillbaka i redigeringen.
  useEffect(() => { if (redAterEfterRit && !isDrawMode && !menuOpen) { setRedAterEfterRit(false); linjeRed.oppna('sudda'); } }, [redAterEfterRit, isDrawMode, menuOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Konvertera SVG-koordinater till skärmkoordinater via MapLibre-projektion
  const svgToScreen = (x: number, y: number): { x: number, y: number } | null => {
    const map = mapInstanceRef.current;
    if (!map) return null;
    try {
      const { lat, lon } = svgToLatLon(x, y);
      const pt = map.project([lon, lat]);
      return { x: pt.x, y: pt.y };
    } catch {
      return null;
    }
  };

  // Hämta aktuell MapLibre-zoom (för UI-beslut som storlek/synlighet)
  const getMapLibreZoom = (): number => {
    return mapInstanceRef.current?.getZoom() ?? mapZoom;
  };


  // === MapLibre: GeoJSON sync useEffects (placerade här, EFTER alla state-deklarationer, för att undvika TDZ) ===

  // Vägarna i KÖRORDNINGEN (lib/korordning): varje väg (basväg/stickväg) med sin plats i ordningen, sin riktning och om den är körd. Geometrin är [lng, lat].
  const korVagar = useMemo<KorVag[]>(() => (markers as any[])
    .filter((m) => m.isLine && arVagTyp(m.lineType) && m.path && m.path.length > 1)
    .map((m) => korVagUr(m, m.path.map((p: any) => { const ll = svgToLatLon(p.x, p.y); return [ll.lon, ll.lat] as KorLngLat; }))),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [markers, mapCenter, mapZoom]);
  // VÄGSYMBOLER → VÄGFÄRG (lib/vagSymbolFarg, Martin 2026-10-28): på äldre trakter satte planeraren en "Röd väg"-symbol bredvid basvägen när vägen inte kunde ha färg.
  // Bara planeringsvyn (inte körvy, maskinläge eller testläge). Godkänn ger vägarna färgen och tar bort exakt de symboler förslaget bygger på; inget försvinner utan Godkänn.
  const vagForslag = useMemo(
    () => (objektListaVal && valtObjekt && !vagForslagNej && !objektSaknarPosition ? foreslaVagFarg(markers as any[], svgToLatLon) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [objektListaVal, valtObjekt?.id, vagForslagNej, objektSaknarPosition, markers, mapCenter, mapZoom]);
  const vagSpoke = vagSpokeAktiv && harVagForslag(vagForslag) ? vagForslag : null;   // syns på kartan bara medan frågan står nertill
  const vagSpokeFarg = useMemo(() => forslagFargPerVag(vagSpoke), [vagSpoke]);
  const vagSpokeSymboler = useMemo(() => new Set(vagSpoke?.symbolIdn ?? []), [vagSpoke]);
  // Sparar körordningens ändringar på vägarnas markeringar (tre fält i JSONB — ingen migration). null tar bort fältet.
  const tillampaKor = (patchar: KorPatchar) => {
    const nya = new Map<string, any>();
    for (const m of markersRef.current as any[]) { const pt = patchar[String(m.id)]; if (pt) nya.set(String(m.id), medKor(m, pt)); }
    if (nya.size === 0) return;
    setMarkers((prev: any[]) => prev.map((m) => nya.get(String(m.id)) ?? m));
    nya.forEach((m) => saveMarkerToDb(m));
  };

  // Ett annat objekt: Körordning-läget stängs och ett nej till förslaget gäller inte längre.
  useEffect(() => { setKorLage(false); setKorForslagNej(false); }, [valtObjekt?.id]);
  useEffect(() => { setVagForslagNej(false); }, [valtObjekt?.id]);   // "Inte nu" till vägfärgsförslaget gäller tills trakten byts

  // Linjerna → lines-source + backvag-source (flyttat till lib/hooks/useKartSynk, steg 4F-4)
  useLinjeSynk({ mapInstanceRef, mapLibreReady, markers, mapCenter, visibleLines, korvyActive, korVagar, vagSpokeFarg, objektSaknarPosition, redigeraGransIdn, svgToLatLon, gps });

  useBasvagNumrering({ markers, markersLoaded, valtObjekt, setMarkers, saveMarkerToDb });   // basvägsnumreringen (flyttad, steg 4F-4)

  // MANUELL omnumrering av basvägar (aldrig automatisk — radering lämnar FORTSATT luckor).
  // Numrerar om ALLA basvägar på objektet till tät följd 1..N, i ordning efter NUVARANDE nummer
  // (lägst först — inte skapelsedatum/geografi). EN sanning: markers-state uppdateras (kartetikett
  // + kort läser därifrån), bara ändrade rader sparas. Nästa nya väg får N+1 automatiskt via
  // numrerings-effektens maxN ovan (den räknar maxN ur befintliga nummer → N+1).
  const numreraOmBasvagar = () => {
    // Läs AKTUELLT state (markersRef), aldrig `markers`-closuren — en nyss raderad väg får inte
    // finnas kvar i snapshot:en och råka få ett nummer + skrivas tillbaka.
    const mainRoads = markersRef.current.filter((m: any) => m.isLine && m.lineType === 'mainRoad');
    if (mainRoads.length === 0) return;
    const ordning = [...mainRoads].sort((a: any, b: any) => {
      const an = typeof a.nummer === 'number' ? a.nummer : Infinity;
      const bn = typeof b.nummer === 'number' ? b.nummer : Infinity;
      return an !== bn ? an - bn : Number(a.id) - Number(b.id); // onumrerade sist (id-rang)
    });
    // window.confirm() → app-eget bekräftelsekort (samma text). OK kör omnumreringen, Avbryt/backdrop avbryter.
    visaBekraftelse(`Numrera om ${mainRoads.length} basvägar? Nummer som redan kommunicerats (t.ex. till förare) kommer att ändras.`, () => {
      const nya = new Map<string, number>();
      ordning.forEach((m: any, i: number) => nya.set(String(m.id), i + 1));
      const changed = ordning.filter((m: any) => m.nummer !== nya.get(String(m.id)));
      setMarkers((prev: any[]) => prev.map((m: any) => {
        const n = nya.get(String(m.id));
        return n != null ? { ...m, nummer: n } : m;
      }));
      // UPDATE-only (aldrig upsert) → kan aldrig återuppliva en raderad väg, även vid kapplöpning.
      changed.forEach((m: any) => updateMarkerDataInDb({ ...m, nummer: nya.get(String(m.id))! }));
      if (navigator.vibrate) navigator.vibrate(30);
    });
  };

  // Zoner, egna områden/traktgränser och ytnummer → zones-source, grans-source, yta-nr-source (flyttat till lib/hooks/useKartSynk, steg 4F-4)
  useZonGransSynk({ mapInstanceRef, mapLibreReady, markers, mapCenter, visibleZones, objektSaknarPosition, objektNumrering, redigeraGransIdn, svgToLatLon, zoneTypes, gallringFarg, gallringKantFarg, traktdelDelar, justeradeTraktdelar });

  // 2b) Synka markeringar → MapLibre markers-source (GPU-renderad symbol layer)
  // Körvyns symbolfade (avstånd från maskinen) räknas per feature nedan.

  // Positionen bor i `gps` (lib/gpsLive), inte i state: sidan renderas inte om av en GPS-fix. Det som ska följa positionen läser `gps.pos()` (effekter: `useGpsEffekt`, värden: `useGpsAvledd`).
  // Finns det en position alls? Ändras bara en gång (första fixen) → sidan väcks då, inte av varje fix. För det som VISAS (söker-prick, "Ingen position", platsfrågan).
  const harGpsPos = useGpsAvledd(gps, () => gps.pos() != null);
  // Delar som visar något relativt positionen bara medan de är öppna renderar om sidan i just den takten (före: varje fix, alltid):
  //  • objektinfon / Hela trakten (avstånd till larmplatser, "närmast dig"): när maskinen flyttat sig ~10 m — raderna visar 10 m-steg;
  //  • spårning med GPS och snitslingens panel (GPS-pricken, noggrannhetstexten): varje fix, som förut — de lägena är inte körvyn.
  useGpsAvledd(gps, () => {
    const p = gps.pos();
    if (isTracking || stickvagMode) return p;
    if (!traktOversiktOpen || !p) return null;
    return `${Math.round(p.lat * 111320 / 10)}|${Math.round(p.lon * 111320 * Math.cos(p.lat * Math.PI / 180) / 10)}`;
  });
  // Noggrannheten vid renderingen (ögonblicksbild, INTE live) — för spårningens GPS-text, som renderas om av spårpunkterna ändå. Effekter läser `gps.noggrannhet()`.
  const gpsAccuracy: number | null = gps.noggrannhet();
  // Tiden för senaste giltiga fix: butiken (watchern) eller den manuella hämtningen — den som är nyast.
  const gpsFixAtNu: number | null = Math.max(gpsFixAt ?? 0, gps.fixAt() ?? 0) || null;

  // === KÖRORDNING på kartan (lib/korordning, lib/korordningKarta) === flyttat till lib/hooks/useKorordningKarta (steg 4C)
  useKorordningKarta({ mapInstanceRef, mapLibreReady, korvyActive, korVagar, objektSaknarPosition, gps, testlageAktivRef, markersRef, setMarkers, saveMarkerToDb });

  const { startFasNu, startKameraLasNu, startOverlayAktiv, startMaskinNamn, startM3Kvar, maskinSomTackSvart } = useKorvyStart({ maskinlage, enhetMaskinId, enhetRoll, dimMaskiner, valtObjekt, maskinSomParam, maskinSomBeslut, startSekvensStart, setStartSekvensStart, startSekvensNu, setStartSekvensNu, startKartaRedo, setStartKartaRedo, startIngenKarta, setStartIngenKarta, startPosMs, setStartPosMs, startFlygStart, setStartFlygStart, startDold, setStartDold, startHinderNu, startFasRef, startKameraLasRef, startOversiktSattRef, startFlygGjordRef, startKameraAssertGjordRef, startFixFarskSattRef, startPosRef, oversiktKommerRef, flygVantarSedanRef, mapInstanceRef, mapLibreReady, gps, dotPadFrac, korvyZoomRef, korvyGrundzoomRef, liveKartBearing: () => liveKartBearing(), setGpsFixFarsk, berakVolymKvar });

  // Maskindator-start, löpande position: (a) >200 m körda INNE i kort-objektet = implicit ja;
  // (b) LÖPANDE avstämning mot RIKTIG fix, på varje fix (lib/objektAvstamning): står maskinen i ett annat objekts traktgräns än det öppna ska det
  // leda till byte (tilldelat) eller bekräftelsekortet (ej tilldelat) inom ~10 s — oavsett vad enheten minns och hur starten gick.
  useGpsEffekt(gps, () => {
    const pos = gps.pos();
    if (!pos || !enhetMaskinId) return;
    // (a) 200 m-regeln (bara medan kortet visas)
    const kort = maskindatorKort;
    if (kort) {
      const o = maskindatorObjektRef.current.find((x) => x.id === kort.objektId);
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

  // Ett objekt är valt (ur listan, via kortet, eller automatiskt) → skyddsnätet är klart. Spår som loggats utan objekt kopplas om objektet täcker dem
  // (servern, service-roll; en klient får inte slå ihop/radera spår-rader). Fördröjt så den sista skrivningen av det ofärdiga spåret hinner före.
  useEffect(() => {
    if (!valtObjekt?.id || !utanObjektLogg) return;
    const objektId = valtObjekt.id as string;
    setUtanObjektLogg(null);
    setIngetObjektKort(null);
    if (!enhetMaskinId || testlageAktivRef.current) return;
    // Ingen cleanup: setUtanObjektLogg(null) ovan ändrar effektens egna deps → en cleanup skulle döda timern direkt. Anropet är idempotent och best-effort.
    setTimeout(() => {
      fetch('/api/hyttspar/koppla', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ objektId, maskinId: enhetMaskinId }) }).catch(() => { /* best-effort; import kopplar vid behov */ });
    }, 2500);
  }, [valtObjekt?.id, utanObjektLogg, enhetMaskinId]);

  // Närmaste virkesobjekt (för GROT "hör till") ur kandidaterna i minnet — bara när kortet visas.
  const ingetObjektHorTill = useMemo(() => {
    if (!ingetObjektKort) return null;
    const n = narmasteVirkesobjekt({ lat: ingetObjektKort.lat, lng: ingetObjektKort.lng }, maskindatorObjektRef.current, 1)[0];
    return n && n.avstandM != null && n.avstandM <= 5000 ? { id: n.id, namn: n.namn || 'Objekt', avstandText: startaJobbAvstandText(n.avstandM) } : null;
  }, [ingetObjektKort]);

  const startaJobbFranKort = useCallback(async (v: IngetObjektVal) => {
    const kort = ingetObjektKort;
    if (!kort || ingetObjektSparar || !enhetMaskinId) return;
    setIngetObjektSparar(true);
    setIngetObjektFel(null);
    try {
      const pos = gps.pos() ?? { lat: kort.lat, lon: kort.lng };   // senaste fixen, annars där kortet visades
      const r = await skapaJobb(supabase as any, {
        namn: v.namn, typ: v.typ, ursprung: v.privat ? 'privat' : 'vanta_vida', lat: pos.lat, lng: pos.lon,
        horTillObjektId: v.horTillObjektId, maskin: { maskinId: enhetMaskinId, roll: kort.roll },
      });
      if (!r.ok) { setIngetObjektFel(r.fel + (r.voForbrukat ? ' (VO-numret är förbrukat — nästa jobb får nästa nummer.)' : '')); return; }
      // Spåret som loggats utan objekt: försegla (await) → koppla (await) → FÖRST SEDAN öppna körvyn, så ingen punkt hamnar mellan raderna.
      await sparaHyttspar(true);
      setUtanObjektLogg(null);
      try {
        await fetch('/api/hyttspar/koppla', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ objektId: r.rad.id, maskinId: enhetMaskinId }) });
      } catch { /* best-effort: raderna ligger kvar på maskinen och kopplas av importen */ }
      sattSenasteObjekt(enhetMaskinId, r.rad.id);
      maskindatorObjektRef.current = [...maskindatorObjektRef.current, { ...r.rad, geometri: null }];   // avstämningen ska känna igen det nya objektet
      oppnaKorvyPa(r.rad, kort.roll);
      visaLangtBesked(`${r.vo} — knappa in numret i båda maskinerna`);
      setIngetObjektKort(null);
    } catch (e: any) {
      setIngetObjektFel('Jobbet kunde inte startas: ' + (e?.message || 'okänt fel'));
    } finally {
      setIngetObjektSparar(false);
    }
  }, [ingetObjektKort, ingetObjektSparar, enhetMaskinId, sparaHyttspar, oppnaKorvyPa, visaLangtBesked]);

  // Beskedet från Starta jobb-sidan (P-VO:t som ska knappas in) — en gång vid start.
  useEffect(() => {
    try { const t = lasBesked(sessionStorage); if (t) visaLangtBesked(t); } catch { /* blockerad sessionStorage → inget besked */ }
  }, [visaLangtBesked]);

  // Kandidatladdaren (lib/objektKandidater) lever så länge sidan lever — stoppa den vid avmontering.
  useEffect(() => () => { if (kandidatStoppRef.current) { kandidatStoppRef.current(); kandidatStoppRef.current = null; } }, []);

  // (Närmaste/aktivt stråk-beräkningen borttagen med autopanelen — ingen stråk-emfas längre.)

  // REN SKÄRM (fältfynd): GPS- och kartdata-statusraderna låg och krockade uppe t.v. i körvyn. De
  // flyttas in i +-menyn (som labels på uppdatera-raderna) + en TYST prick på +-knappen vid problem.
  // Räknas per render (inte memo) så åldern (min sedan) är färsk. Ingen statustext på kartytan.
  const korvyStatus = (() => {
    const felKod = gpsStatus?.kind === 'error' ? gpsStatus.code : null;
    const soker = gpsStatus?.kind === 'searching';
    const ageMin = gpsFixAtNu ? Math.floor((Date.now() - gpsFixAtNu) / 60000) : null;
    const gpsGammal = ageMin != null && ageMin >= 3;
    const fixTid = gpsFixAtNu ? new Date(gpsFixAtNu).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' }) : null;
    const gpsText = felKod != null
      ? (felKod === 1 ? 'GPS: tillåt plats i Inställningar' : 'GPS-fel — tryck för att försöka igen')
      : gpsFordrojdMs != null ? `GPS-data är fördröjd (${formateraFordrojning(gpsFordrojdMs)})`
      : soker ? 'GPS söker…'
      : harGpsPos ? `GPS ${fixTid ?? ''}${ageMin != null && ageMin > 0 ? ` · ${ageMin} min sedan` : ''}`.trim()
      : 'Ingen GPS-position — tryck för att söka';
    const dataAlder = markersUppdateradAt != null ? (Date.now() - markersUppdateradAt) / 60000 : null;
    const dataGammal = dataAlder != null && dataAlder >= 10;
    const dataTid = markersUppdateradAt != null ? new Date(markersUppdateradAt).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' }) : null;
    const dataText = (markersUppdaterar ? 'Kartdata hämtar…' : (dataTid ? `Kartdata ${dataTid}${dataGammal ? ` · ${Math.floor(dataAlder ?? 0)} min` : ''}` : 'Kartdata ej hämtad')) + (synkVantar > 0 ? ` · ${synkVantar} väntar` : '');
    const harProblem = felKod != null;   // RÖTT: äkta GPS-fel (nekad/otillgänglig) — kräver åtgärd
    const harVarning = !harProblem && (gpsGammal || dataGammal || !harGpsPos || gpsFordrojdMs != null); // GULT: gammal fix/kartdata eller ännu ingen fix (söker)
    return { gpsText, felKod, soker, gpsGammal, dataText, dataGammal, harProblem, harVarning };
  })();

  // KOMMENTAR-TECKEN (Martin 2026-11-04): vilka markeringar som har en kommentar (kartkommentar) — fylls av en effekt efter useKartkommentarer längre ned.
  const [kommentarNycklarText, setKommentarNycklarText] = useState('');
  const kommentarNycklar = useMemo(() => new Set(kommentarNycklarText.split('|').filter(Boolean)), [kommentarNycklarText]);
  // VIKTIGT: nycklarna med en Viktigt-rad (fylls av en effekt efter useKartkommentarer). En symbol med Viktigt tonas aldrig ned av avstånd.
  const [viktigtNycklarText, setViktigtNycklarText] = useState('');
  const viktigtNycklar = useMemo(() => new Set(viktigtNycklarText.split('|').filter(Boolean)), [viktigtNycklarText]);
  // Markeringar → markers-source (flyttat till lib/hooks/useKartSynk, steg 4F-4)
  useMarkorSynk({ mapInstanceRef, mapLibreReady, markers, mapCenter, korvyActive, overlays, objektSaknarPosition, svgToLatLon, gps, vagSpokeSymboler, viktigtNycklar, kommentarNycklar, kommentarNycklarText, viktigtNycklarText, klaraSymboler, dampaPa });

  // LUGNARE KÖRVY: etiketterna (Hänsyn 3, områdesnummer, avläggsnummer …) visas bara inom 100 m från maskinen. Faror, kultur och Viktigt syns alltid (lib/korvyText).
  // Cirkeln flyttas först när maskinen rört sig ~10 m; utan position visas all text. Utanför körvyn sätts lagrens ursprungliga filter tillbaka.
  const textCirkelKey = useGpsAvledd(gps, () => textCirkelNyckel(korvyActive ? gps.pos() : null));   // en sträng: sidan väcks bara när cirkeln flyttas (~10 m)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    if (!korvyActive) { aterstallTextRadie(map as any); return; }
    tillampaTextRadie(map as any, gps.pos());
  }, [textCirkelKey, korvyActive, mapLibreReady, lagerTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pilar → arrows-source (flyttat till lib/hooks/useKartSynk, steg 4F-4)
  usePilSynk({ mapInstanceRef, mapLibreReady, markers, mapCenter, visibleLayers, objektSaknarPosition, svgToLatLon });

  // FÄLLTRÄD och KÖR UPP OCH BACKA → egna källor. Planeringen ser alla (träden med handtag att vrida i). Körvyn: bara SKÖRDAREN, bara det som ligger nära maskinen — trädet när någon del av det
  // ligger i fällningscirkeln (30 m), kör upp-pilen ALLTID (skördare och skotare), det nära starkast (lib/narStyrka). Skotaren ser inga träd. De gamla gröna pilarna föreslås bli träd (spöken med svagare färg) medan planeraren är i Fällriktning-läget.
  const [tradForslagNej, setTradForslagNej] = useState(false);   // "Inte nu" till förslaget (gäller tills trakten byts)
  useEffect(() => { setTradForslagNej(false); }, [valtObjekt?.id]);
  const tradForslag = useMemo(
    () => (isArrowMode && arrowType === TRAD_TYP && !tradForslagNej && !korvyActive ? foreslaTrad(markers as any[], svgToLatLon) : null),
    [isArrowMode, arrowType, tradForslagNej, korvyActive, markers], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const korUppPilarRef = useRef<KorUppPos[]>([]);
  const tradRitadeRef = useRef<any[]>([]);   // träden som ritas just nu (utan förhandsvisningens spöke)
  useTradKorUppSynk({ mapInstanceRef, mapLibreReady, markers, mapCenter, visibleLayers, objektSaknarPosition, korvyActive, skotarKorvy, svgToLatLon, gps, tradForslag, markerMenuOpen, korUppPilarRef, tradRitadeRef });   // fällträd + kör upp → trad-source/korupp-source (flyttat, steg 4F-4)

  // TVÅ TRYCK (lib/tvaTryck): kör upp-pilen och fällträdet sätts med två tryck — första = start (pilen snäpper till närmaste väg) respektive stubben, andra = slut respektive åt vilket håll trädet
  // faller. En tunn förhandsvisning (linje, och för trädet ett spöke) visas mellan trycken. Ritläget stänger av all annan tryckning (lib/ritlageSparr) tills man trycker Klar (✓) eller Avbryt (×) — flera träd/pilar i rad.
  // Träden har ingen gest på kartan efteråt: de vrids i kortet, som de gamla pilarna.
  const [tvaStart, setTvaStart] = useState<TvaStart | null>(null);
  const tvaStartRef = useRef<TvaStart | null>(null);
  const senastKorUppRef = useRef<any>(null);
  tvaStartRef.current = tvaStart;
  const korUppVagarRef = useRef<SnappVag[]>([]);
  korUppVagarRef.current = korVagar.map((v) => ({ id: v.id, coords: v.coords }));
  const tvaSlag = isArrowMode && !korvyActive ? (arrowType === KORUPP_TYP ? 'korupp' : arrowType === TRAD_TYP ? 'trad' : null) : null;
  useEffect(() => { if (!tvaSlag) { setTvaStart(null); senastKorUppRef.current = null; } }, [tvaSlag]);   // läget slut (Klar, Avbryt, annat läge): ingen pil väntar på sitt skäl-kort
  useTvaTryck(mapInstanceRef.current, mapLibreReady, {
    slag: tvaSlag,
    vagarRef: korUppVagarRef,
    onStart: (st) => {
      setTvaStart(st);
      const kalla = mapInstanceRef.current?.getSource(TVATRYCK_KALLA) as any;
      kalla?.setData(tvaTryckData(st ? st.start : null, null));
    },
    onForhandsvisning: (f) => {
      const map = mapInstanceRef.current;
      const kalla = map?.getSource(TVATRYCK_KALLA) as any;
      const tsrc = map?.getSource(TRAD_KALLA) as any;
      if (kalla) kalla.setData(tvaTryckData(f ? f.start : tvaStartRef.current?.start ?? null, f ? f.slut : null));
      // trädet: ett svagt spökträd visar hur det kommer att ligga
      if (tsrc) {
        const spok = f && f.slag === 'trad' ? tradData([{ id: 'forhandsvisning', stubbe: f.start, vinkel: vinkelFranPunkt(f.start, f.slut) }], { forslag: true }).features : [];
        tsrc.setData({ type: 'FeatureCollection', features: [...tradRitadeRef.current, ...spok] });
      }
    },
    onKlart: (k) => {
      saveToHistory([...markers]);
      if (k.slag === 'korupp') {
        const ny = nyKorUpp(k.start, k.slut, k.vagId);
        if (!ny) return;
        setMarkers((prev: any[]) => [...prev, ny]);
        senastKorUppRef.current = ny.id;   // läget ligger kvar (flera i rad); kortet med skälen öppnas när man trycker Klar
        return;
      }
      const xy = latLonToSvg(k.stubbe.lat, k.stubbe.lon);
      const nytt = { id: Date.now(), isArrow: true, arrowType: TRAD_TYP, x: xy.x, y: xy.y, lng: k.stubbe.lon, lat: k.stubbe.lat, rotation: k.vinkel, angle: k.vinkel };
      setMarkers((prev: any[]) => [...prev, nytt]);   // läget ligger kvar: nästa tryck är en ny stubbe
    },
  });
  // Klar (✓): avsluta läget. Kör upp: kortet med skälen öppnas för den senast satta pilen (ett tryck, som förut).
  const avslutaTvaTryck = () => {
    const id = senastKorUppRef.current;
    const kor = arrowType === KORUPP_TYP;
    senastKorUppRef.current = null;
    setTvaStart(null);
    (mapInstanceRef.current?.getSource(TVATRYCK_KALLA) as any)?.setData(tvaTryckData(null, null));
    setIsArrowMode(false); setArrowType(null);
    if (kor && id != null) setMarkerMenuOpen(id);
  };

  // === KÖRVY (3D-förarvy) effekter ===
  // Helper: bearing från (lat1,lon1) → (lat2,lon2), 0-360°
  const bearingTo = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const phi1 = (lat1 * Math.PI) / 180;
    const phi2 = (lat2 * Math.PI) / 180;
    const dLam = ((lon2 - lon1) * Math.PI) / 180;
    const y = Math.sin(dLam) * Math.cos(phi2);
    const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLam);
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  };
  // Cyklisk vinkelskillnad |a-b| 0-180°
  const angleDiff = (a: number, b: number): number => {
    const d = (((a - b) % 360) + 540) % 360 - 180;
    return Math.abs(d);
  };
  // Riktnings-pil för nästa-kö: bearing relativt heading → ↑ ← → ↓
  const bearingArrow = (bearing: number, heading: number): string => {
    const diff = (((bearing - heading) % 360) + 540) % 360 - 180; // -180..180
    if (diff < -135 || diff > 135) return '↓';
    if (diff < -45) return '←';
    if (diff > 45) return '→';
    return '↑';
  };
  // Riktning i ord (för proximitetskortet): samma trösklar som pilen.
  const korvyRiktning = (bearing: number, heading: number): string => {
    const diff = (((bearing - heading) % 360) + 540) % 360 - 180;
    if (diff < -135 || diff > 135) return 'bakom';
    if (diff < -45) return 'vänster';
    if (diff > 45) return 'höger';
    return 'rakt fram';
  };
  // Helper: flytta lat/lng dist meter i bearing-riktning (Tesla-stil offset 50m bakom användaren)
  const offsetLatLngByBearing = (lat: number, lon: number, distM: number, bearingDeg: number): [number, number] => {
    const R = 6371000; // jordens radie i meter
    const ang = distM / R;
    const brg = (bearingDeg * Math.PI) / 180;
    const lat1 = (lat * Math.PI) / 180;
    const lon1 = (lon * Math.PI) / 180;
    const lat2 = Math.asin(Math.sin(lat1) * Math.cos(ang) + Math.cos(lat1) * Math.sin(ang) * Math.cos(brg));
    const lon2 = lon1 + Math.atan2(
      Math.sin(brg) * Math.sin(ang) * Math.cos(lat1),
      Math.cos(ang) - Math.sin(lat1) * Math.sin(lat2),
    );
    return [(lon2 * 180) / Math.PI, (lat2 * 180) / Math.PI];
  };
  // Helper: cirkel-polygon (för fill-extrusion-pelare av enstaka punkter)
  const circlePolygon = (lat: number, lon: number, radiusM: number, segments = 16): [number, number][][] => {
    const earthR = 6371000;
    const coords: [number, number][] = [];
    for (let i = 0; i <= segments; i++) {
      const angle = (i / segments) * 2 * Math.PI;
      const dLat = (radiusM * Math.cos(angle)) / earthR * (180 / Math.PI);
      const dLon = (radiusM * Math.sin(angle)) / (earthR * Math.cos(lat * Math.PI / 180)) * (180 / Math.PI);
      coords.push([lon + dLon, lat + dLat]);
    }
    return [coords];
  };
  // Helper: kon/sektor-polygon (siktfält framåt från position)
  const conePolygon = (lat: number, lon: number, headingDeg: number, lengthM: number, halfAngleDeg: number, segments = 8): [number, number][][] => {
    const coords: [number, number][] = [[lon, lat]];
    for (let i = 0; i <= segments; i++) {
      const a = -halfAngleDeg + (2 * halfAngleDeg * i / segments);
      const bearing = (headingDeg + a + 360) % 360;
      const [eLon, eLat] = offsetLatLngByBearing(lat, lon, lengthM, bearing);
      coords.push([eLon, eLat]);
    }
    coords.push([lon, lat]);
    return [coords];
  };

  // Effective heading för Körvy. Serial-GPS (maskindator) el. saknad kompass → GPS-kurs;
  // telefon med aktiv kompass → kompassen. Se lib/korvyHeading (ren + testad). Används av
  // riktningskonen (visar alltid färdriktningen, oberoende av rotations-toggeln).
  // Testfliken (/maskin?som=) har ingen kompass och ingen serial-GPS men EN utlagd position med körriktning → använd den som GPS-kurs.
  // Kompass-raden i Lager-menyn (korvyKompass 'aktiv') slår på kartrotation efter enhetens kompass.
  const kartRoterar = compassMode || korvyKompass === 'aktiv';
  const korvyHeading: number = valjKorvyHeading({ serialAktiv: serialGpsAktiv || !!testlage || maskinlage, kompassAktiv: kartRoterar, gpsKurs: gps.kurs(), deviceHeading });
  // Kart-bearing: "Rotera kartan"-toggeln (compassMode) styr om kartan följer färdriktningen
  // (heading-up) eller ligger norr-upp. På maskindatorn ger den nu rotation via GPS-kursen.
  // Kartan vrids inte för småändringar (lib/korvyKurs kartRiktning): under några grader står den kvar, så den inte gungar på rak väg.
  // Förarens val (maskinläget): Norr uppåt → kartan vrids aldrig (bearing 0) och maskinens pil vrids i stället efter kursen (maskin-symbol: icon-rotate = heading, mot kartan).
  // Följ riktning (standard) är exakt som förut. Utanför förarens körvy gäller alltid standard (lib/korvyKartlage).
  const kartlageEff: Kartlage = korvyActive && foraresKarta ? kartlageVal.lage : 'folj';
  // Körspårens tjocklek: bara i förarens körvy; null = standard (exakt som förut).
  const korspTjEff = korvyActive && foraresKarta ? korspTj.tjocklek : null;
  const kartBearingRef = useRef<number | null>(null);
  const kartBearing: number = kartaBearing(kartlageEff, kartRoterar, kartRoterar ? kartRiktning(kartBearingRef.current, korvyHeading) : 0);
  kartBearingRef.current = kartRoterar && kartlageEff === 'folj' ? kartBearing : null;
  // LIVE-versioner för effekter och handlers: sidan renderas inte om av en GPS-fix, så kursen och kartans riktning läses när de behövs (samma regler, samma dödband som ovan).
  const deviceHeadingRef = useRef(0);
  deviceHeadingRef.current = deviceHeading;
  const liveKorvyHeading = (): number => valjKorvyHeading({ serialAktiv: serialGpsAktiv || !!testlage || maskinlage, kompassAktiv: kartRoterar, gpsKurs: gps.kurs(), deviceHeading: deviceHeadingRef.current });
  const liveKartBearing = (): number => {
    const b = kartaBearing(kartlageEff, kartRoterar, kartRoterar ? kartRiktning(kartBearingRef.current, liveKorvyHeading()) : 0);
    kartBearingRef.current = kartRoterar && kartlageEff === 'folj' ? b : null;
    return b;
  };

  const { hand, kompassTryck, centreraSynlig, centreraTryck, zoomValOppen, setZoomValOppen, zoomKvitto, sparaZoomNu, aterFoljKarta } = useKorvyKamera({ mapInstanceRef, mapLibreReady, gps, korvyActive, skotarKorvy, foraresKarta, markers, svgToLatLon, bearingTo, dotPadFrac, kartlageEff, kartRoterar, liveKartBearing, korvyFollowPaused, setKorvyFollowPaused, korvyZoomRef, korvyGrundzoomRef, korvyNextItemsRef, korvyPrevCameraRef, korvyOppenRef, sparaKorvyGrundzoom, harGpsPos, startFasNu, startKameraLasNu, startKameraLasRef, startKameraAssertGjordRef, startFlygGjordRef, startPosRef, markeraStart });

  useKorvyIkonerOchWhitelist({ mapInstanceRef, mapLibreReady, korvyActive, skotarKorvy, korvyBasKarta, setLagerTick });

  // === RITAD: det femte kartlagret, ritat av appen ur laserdatan (lib/hooks/useRitadKarta) ===
  // Ligger EFTER körvyns whitelist så att dess synlighet sätts sist. Inget hämtas förrän Ritad väljs.
  // Mörk (Tesla) är samma ritade karta; skogsbilden får Mörks egna ändpunkter och reglage (lib/kartBas `mork`).
  const ritadSkogLager = mapType === 'mork' ? 'mork' : 'ritad';
  const ritadSkogPaint = useMemo(() => kartBasPaint(ritadSkogLager, styrkaFor(kartReglage.styrkor, ritadSkogLager)), [kartReglage.styrkor, ritadSkogLager]);
  // Reserv när Vida saknar traktgräns (privata jobb): planerarens egna gränser i lng/lat, annars objektets punkt (lib/ritadKarta/omrade).
  const ritadEgnaRingar = useMemo(() => {
    if (!arRitadKarta(mapType) || objektSaknarPosition) return null;
    return markers
      .filter((m: any) => m.isLine && m.lineType === 'boundary' && Array.isArray(m.path) && m.path.length > 2)
      .map((m: any) => m.path.map((p: any) => { const c = svgToLatLon(p.x, p.y); return [c.lon, c.lat] as [number, number]; }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapType, markers, mapCenter, scale, objektSaknarPosition]);
  const ritadPunkt = useMemo(() => {
    const lat = Number(valtObjekt?.lat), lng = Number(valtObjekt?.lng);
    return Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0) ? { lat, lng } : null;
  }, [valtObjekt?.lat, valtObjekt?.lng]);

  const ritadStatus = useRitadKarta({
    map: mapLibreReady ? mapInstanceRef.current : null, klar: mapLibreReady, vald: arRitadKarta(mapType), mork: mapType === 'mork',
    objektId: valtObjekt?.id ?? null, skogPaint: ritadSkogPaint, egnaRingar: ritadEgnaRingar, punkt: ritadPunkt,
  });

  useKorvySkyddDefer({ mapInstanceRef, mapLibreReady, korvyActive, skyddSlacktaRef });

  // === TESTLÄGE (/maskin?som=…, bara admin): "Flytta mig hit" — tryck på kartan flyttar den visade maskinens position för hand ===
  // Skrivbordet har ingen riktig GPS (och testläget använder aldrig datorns): utan detta går körvyns larm inte att prova. Hubbens fixar rör inte
  // positionen i testläget (se `testlageAktivRef` vid varje gps.satt med pos), så den flyttas bara av trycket. Riktningen följer rörelsen (> 3 m).
  // Ingenting skrivs i databasen (hyttspår, kvittenser och lass är redan torra i testläget). Finns inte utanför testläget.
  const [testFlyttaMig, setTestFlyttaMig] = useState(false);
  const [testHarPos, setTestHarPos] = useState(false);
  const testPosRef = useRef<{ lat: number; lon: number } | null>(null);
  const flyttaTestPosition = useCallback((lat: number, lon: number) => {
    const fran = testPosRef.current;
    const kurs = fran && haversineM(fran.lat, fran.lon, lat, lon) >= 3 ? bearingTo(fran.lat, fran.lon, lat, lon) : undefined;
    testPosRef.current = { lat, lon };
    gps.satt({ pos: { lat, lon }, noggrannhet: 5, kurs, fixAt: Date.now() });
    if (!gpsFixFarskRef.current) setGpsFixFarsk(true);
    if (gpsFordrojdRef.current != null) setGpsFordrojdMs(null);
    setGpsStatus((p) => (p && p.kind === 'ok' ? p : { kind: 'ok', at: Date.now() }));
    setTestHarPos(true);
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!testlage) { testPosRef.current = null; setTestHarPos(false); setTestFlyttaMig(false); } }, [testlage]);
  // Skotarläget kräver en FÄRSK fix (≤ 10 s) för att knappen "Lossa · Avlägg X" ska synas — en testposition som sattes en gång skulle försvinna efter tio sekunder.
  // Medan en testposition finns skickas den därför om var tredje sekund (samma plats, ingen rörelse), så Martin ser knappen utan GPS tills han flyttar sig eller trycker Kör ut.
  useEffect(() => {
    if (!testlage || !testHarPos) return;
    const iv = window.setInterval(() => { const p = testPosRef.current; if (p) flyttaTestPosition(p.lat, p.lon); }, 3000);
    return () => window.clearInterval(iv);
  }, [testlage, testHarPos, flyttaTestPosition]);
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !testlage || !testFlyttaMig) return;
    return kopplaFlyttaMig(map, flyttaTestPosition);
  }, [mapLibreReady, testlage, testFlyttaMig, flyttaTestPosition]);
  // Håll fingret på kartan = flytta testpositionen dit. Bara i testläget; riktig GPS rörs aldrig (testläget ignorerar hubbens fixar). Ersätter där långtrycket som annars öppnar plusdockan.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !testlage) return;
    // Skotarläget med högarna på: håll fingret = rita runt ett område, som i en riktig skotare (Martin 2026-11-01). Positionen flyttas då med "Flytta mig hit".
    return kopplaLangtryckFlytt(map, (lat, lon) => { if (langtryckOmradeRef.current({ lat, lng: lon })) return; flyttaTestPosition(lat, lon); });
  }, [mapLibreReady, testlage, flyttaTestPosition]);

  // 8) LARMET (körvy OCH skotarläge): lib/larm avgör vad som larmar (typen → färggrupp → regel), hooken matar den med markeringar,
  //    linjer (Stenmur, Risa), ytor och Vidas geometri. ETT kort överst med namn och meter, ETT ljud, "Sett <Namn>" nederst.
  //    Kvitteringen sparas per förare (korvy_kvittens_forare) med den RIKTIGA inloggade föraren — aldrig en simulerad.
  // Kommentarer på kartan: EN RAD PER KOMMENTAR med författare och tid (kartkommentar), på Vidas objekt och egna markeringar. Larmkortet visar den senaste med namn.
  const kk = useKartkommentarer({
    objektId: valtObjekt?.id,
    lasObjektIds: valtObjekt ? ytaKontextIds(valtObjekt) : undefined,
    minId: currentMedarbetare?.id ?? null,
    minNamn: currentMedarbetare?.namn ?? null,
    arAdmin: isAdminRiktig,
    live: korvyActive || maskinlage,   // körvyn/maskinen: realtime + omläsning var minut (nya kommentarer från andra → raden "Nytt från …"); planeringsvyn som förut
  });
  // NYTT FRÅN …: raden överst i körvyn när någon annan lagt till eller ändrat något (lib/nyttFranPlaneraren). Tryck → kartan visar ändringen och den pulserar 5 s.
  const nyttVisa = (post: NyttPost) => {
    const map = mapInstanceRef.current;
    const plats = post.plats;
    if (!map || !plats) return;
    setKorvyFollowPaused(true);   // annars hoppar kameran tillbaka till maskinen vid nästa GPS-punkt (Centrera tar tillbaka)
    const padding = { ...NYTT_KAMERA_PADDING };
    try {
      const punkt = plats.bounds[0][0] === plats.bounds[1][0] && plats.bounds[0][1] === plats.bounds[1][1];
      if (punkt) map.easeTo({ center: [plats.lng, plats.lat], zoom: Math.max(map.getZoom(), 17.5), padding, duration: 800 });
      else map.fitBounds(plats.bounds, { padding, maxZoom: YTA_MAX_ZOOM, duration: 800 });
    } catch { /* kartan är borta */ }
    if (ytaPulsTimerRef.current) clearTimeout(ytaPulsTimerRef.current);
    setYtaPuls({ id: `nytt:${post.nyckel}`, farg: post.ton === 'fara' ? FARG.rod : post.ton === 'viktigt' ? FARG.orange : FARG.text, geometri: plats.geometri });
    ytaPulsTimerRef.current = setTimeout(() => setYtaPuls(null), NYTT_PULS_MS);
  };
  const nyttFran = useNyttFranPlaneraren({
    objektId: valtObjekt?.id ? String(valtObjekt.id) : undefined,
    aktiv: korvyActive,
    minId: currentMedarbetare?.id ?? null,
    kommentarer: kk.rader, kommentarerLaddad: kk.laddad,
    markeringPlats: (m) => nyttMarkeringPlats(m, svgToLatLon),
    nyckelPlats: (nyckel) => {
      const mm = (markersRef.current as any[]).find((x) => markerNyckel(x?.id) === nyckel);
      if (mm) return nyttMarkeringPlats(mm, svgToLatLon);
      const geo = ytaGeo({ nyckel, features: traktGeo?.features, markers: markersRef.current as any[], svgToLatLon });
      return geo ? { lat: (geo.bounds[0][1] + geo.bounds[1][1]) / 2, lng: (geo.bounds[0][0] + geo.bounds[1][0]) / 2, geometri: geo.geometri, bounds: geo.bounds } : null;
    },
    gps,
    onVisa: nyttVisa,
  });
  nyttHamtadRef.current = nyttFran.hamtadMarkeringar;
  // KOMMENTAR-TECKEN: vilka nycklar som har en kommentar (symbolerna läser dem i syncMarkersToMapLibre), och tecknen på linjer och ytor.
  const kommentarNycklarNu = useMemo(() => Array.from(new Set(kk.rader.map((r) => r.yta_nyckel))).sort().join('|'), [kk.rader]);
  useEffect(() => { setKommentarNycklarText(kommentarNycklarNu); }, [kommentarNycklarNu]);
  useGpsEffekt(gps, () => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const src = map.getSource(TECKEN_KALLA) as any;
    if (!src) return;
    if (objektSaknarPosition) { src.setData({ type: 'FeatureCollection', features: [] }); return; }
    const egna = (markers as any[]).filter((m) => (m.isLine || m.isZone) && Array.isArray(m.path) && m.path.length > 1).map((m) => ({
      // Egna områden och traktgränser (boundary) får sin kommentar under `omrade:<id>` (kortet skriver så) och är ytor.
      id: m.id, nyckel: m.isLine && m.lineType === 'boundary' ? `omrade:${m.id}` : undefined, slag: (m.isZone || (m.isLine && m.lineType === 'boundary') ? 'yta' : 'linje') as 'yta' | 'linje',
      coords: m.path.map((q: any) => { const ll = svgToLatLon(q.x, q.y); return [ll.lon, ll.lat] as [number, number]; }),
      harText: !!String(m.comment ?? '').trim(), harFoto: harFoto(m),
    }));
    const pos = korvyActive ? gps.pos() : null;
    src.setData(teckenPunkter({
      nycklar: kommentarNycklar, viktigt: viktigtNycklar, egna, vida: traktGeo,
      traktdelar: traktdelDelar.filter((d: any) => !justeradeTraktdelar.has(d.partKey)).map((d: any) => ({ partKey: d.partKey, ring: d.ringLngLat as [number, number][] })),
      styrka: pos ? (p) => narStyrka(haversineM(pos.lat, pos.lon, p[1], p[0])) : undefined,
    }));
  }, [markers, mapLibreReady, mapCenter, kommentarNycklar, viktigtNycklar, traktGeo, traktdelDelar, justeradeTraktdelar, korvyActive, objektSaknarPosition]); // eslint-disable-line react-hooks/exhaustive-deps
  // VIKTIGT (Martin 2026-11-26: ingen text på kartan): nycklarna med en Viktigt-rad ger en ORANGE pratbubbla (lib/kommentarTecken) och full styrka åt symbolen (narStyrka). Etiketten är borta.
  const viktigtNu = useMemo(() => viktigtPerNyckel(kk.rader), [kk.rader]);
  const viktigtNycklarNu = useMemo(() => Array.from(viktigtNu.keys()).sort().join('|'), [viktigtNu]);
  useEffect(() => { setViktigtNycklarText(viktigtNycklarNu); }, [viktigtNycklarNu]);
  // ÖVERBLICKEN NÄR MASKINEN BÖRJAR PÅ EN TRAKT (lib/traktOversikt, components/planering/TraktOversikt): första gången en maskin öppnar trakten —
  // och när planeraren ändrat något sedan dess — öppnas objektinfon på "Hela trakten" och kartan visar hela trakten. "Börja köra" sparar vad som setts
  // (per maskin och trakt, i enheten) och kartan följer maskinen igen. Bara maskinläget; planeringen rörs inte.
  const oversiktMaskinId = testlage?.maskinId ?? enhetMaskinId ?? null;
  const oversiktSig = useMemo(() => signaturer({
    markers: (markers as any[]).filter((m) => m.isMarker || m.isLine || m.isZone || m.isArrow).map((m) => ({ id: m.id, type: m.type ?? null, lineType: m.lineType ?? null, zoneType: m.zoneType ?? null, comment: m.comment ?? null, photoPath: m.photoPath ?? null })),
    kommentarIds: [],
    kommentarer: kk.rader.map((r) => ({ id: r.id, text: kommentarSigText(r) })),
    texter: [vidaGiltig],
    infor: [],
  }), [markers, kk.rader, vidaGiltig]);
  // "Jag har läst allt" sparas per FÖRARE i trakt_risk_last (samma tabell som riskbedömningens kvitto, eget underlag) — tiden sätts av databasen.
  const oversiktUnderlagNu = useMemo(() => oversiktUnderlag(oversiktSig), [oversiktSig]);
  const oversiktLast = harLastOversikt(riskLast.kvitton, currentMedarbetare?.id ?? null, oversiktUnderlagNu);
  // Kortet öppnades från listan → "‹ Lista" på kortet tar tillbaka dit.
  const [oversiktAter, setOversiktAter] = useState(false);
  // Larmplatsen visas på kartan från Hela trakten → "‹ Lista" nertill tar tillbaka listan (Martin 2026-11-05).
  const [larmPaKartan, setLarmPaKartan] = useState<{ lat: number; lng: number; namn: string | null } | null>(null);
  const [oversiktSett, setOversiktSett] = useState<Set<string> | null>(null);
  const oversiktKolladRef = useRef<string | null>(null);
  // Vad föraren senast hade läst (eller själv stängt överblicken på) — jämförs mot för att se om det nya bara är hans eget.
  const oversiktLastSigRef = useRef<{ oid: string; sig: Set<string>; last: boolean } | null>(null);
  useEffect(() => {
    setOversiktSett(oversiktMaskinId && valtObjekt?.id ? lasSett(oversiktMaskinId, String(valtObjekt.id)) : null);
  }, [oversiktMaskinId, valtObjekt?.id]);
  const visaHelaTrakten = useCallback(() => {
    const map = mapInstanceRef.current;
    const gran = traktGrans(traktGeo);
    if (map && gran) {
      setKorvyFollowPaused(true);   // kartan visar hela trakten tills föraren trycker Börja köra (eller centrera)
      const bred = typeof window !== 'undefined' && window.innerWidth >= 900;
      const nere = !bred && typeof window !== 'undefined' ? Math.round(window.innerHeight * 0.5) : 0;
      // Nollställ kartans kvarvarande padding först: raden i listan flyttar platsen bredvid kortet med en stor padding (friYtaPadding),
      // och MapLibre LÄGGER fitBounds padding ovanpå den — då blev ytan liten och kartan zoomade ut till halva socknen (Martin 2026-11-12, "‹ Lista").
      try { map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); } catch { /* kartan är borta */ }
      try { map.fitBounds(gran, { padding: { top: AVSTAND.xxl * 3, left: AVSTAND.xxl * 1.5, right: AVSTAND.xxl * 1.5 + (bred ? oversiktPanelBredd(window.innerWidth) + AVSTAND.l : 0), bottom: AVSTAND.xxl * 1.5 + nere }, maxZoom: 17, pitch: 0, bearing: 0, duration: 900 }); } catch { /* kartan är borta */ }
    }
  }, [traktGeo]); // eslint-disable-line react-hooks/exhaustive-deps
  const oversiktAktiv = korvyActive && (maskinlage || !!maskinSomParam);   // = instruktionerAktiv (deklarerad längre ned)
  // Startsekvensens flygning frågar om överblicken öppnas av sig själv (samma beslut som effekten nedan).
  {
    const id = valtObjekt?.id ? String(valtObjekt.id) : null;
    const kanAvgora = !!oversiktMaskinId && !!id && markersLoaded && markersObjektIdRef.current === id && kk.laddad && traktGeoHamtadFor === valtObjekt?.id && riskLast.lage !== 'laddar';
    oversiktKommerRef.current = !oversiktAktiv ? 'inte' : !kanAvgora ? null
      : (riskLast.lage === 'ok' ? !oversiktLast : behoverVisas(lasSett(oversiktMaskinId!, id!), oversiktSig)) ? 'visa' : 'inte';
  }
  useEffect(() => {
    if (!oversiktAktiv || !oversiktMaskinId || !valtObjekt?.id || startKameraLasNu) return;
    const oid = String(valtObjekt.id);
    if (!markersLoaded || markersObjektIdRef.current !== oid || !kk.laddad || traktGeoHamtadFor !== valtObjekt.id) return;
    if (riskLast.lage === 'laddar') return;
    const kollad = `${oid}:${oversiktUnderlagNu}:${oversiktLast ? 1 : 0}`;
    if (oversiktKolladRef.current === kollad) return;
    oversiktKolladRef.current = kollad;
    // Föraren har inte läst just det här (servern) — eller, går kvittona inte att läsa, enheten har inte sett det.
    const visa = riskLast.lage === 'ok' ? !oversiktLast : behoverVisas(lasSett(oversiktMaskinId, oid), oversiktSig);
    if (!visa) { oversiktLastSigRef.current = { oid, sig: new Set(oversiktSig), last: true }; return; }
    // DET FÖRAREN SJÄLV SÄTTER ÖPPNAR ALDRIG ÖVERBLICKEN FÖR HONOM (Martin 2026-11-13, Oskar): är allt nytt sedan han senast hade läst trakten
    // hans egna symboler eller kommentarer räknas det som läst direkt. Något nytt från någon annan → öppnas som vanligt.
    const forra = oversiktLastSigRef.current;
    const egnaKommentarer = new Set(kk.rader.filter((r) => !!currentMedarbetare?.id && r.skapad_av === currentMedarbetare.id).map((r) => String(r.id)));
    if (forra && forra.oid === oid && baraEgetNytt(forra.sig, oversiktSig, korvyEgnaMarkorRef.current, egnaKommentarer)) {
      oversiktLastSigRef.current = { oid, sig: new Set(oversiktSig), last: forra.last };
      sparaSett(oversiktMaskinId, oid, oversiktSig); setOversiktSett(new Set(oversiktSig));
      if (forra.last) void riskLast.kvittera(oversiktUnderlagNu, oversiktMaskinId);   // han hade läst allt; det enda nya är hans eget
      return;
    }
    if (traktOversiktOpen || objektListaOppen) return;
    setInfoStartVy('oversikt');
    setTraktOversiktOpen(true);   // effekten på traktOversiktOpen ramar in hela trakten (en gång — två fitBounds i rad gav ett ryck)
  }, [oversiktAktiv, oversiktMaskinId, valtObjekt?.id, startKameraLasNu, markersLoaded, kk.laddad, traktGeoHamtadFor, oversiktSig, riskLast.lage, oversiktLast]); // eslint-disable-line react-hooks/exhaustive-deps
  const borjaKora = useCallback(() => {
    if (oversiktMaskinId && valtObjekt?.id) { sparaSett(oversiktMaskinId, String(valtObjekt.id), oversiktSig); setOversiktSett(new Set(oversiktSig)); }
    if (valtObjekt?.id && !oversiktLastSigRef.current?.last) oversiktLastSigRef.current = { oid: String(valtObjekt.id), sig: new Set(oversiktSig), last: false };
    setKorvyFollowPaused(false);   // följet tar över vid nästa GPS-punkt
    const map = mapInstanceRef.current;
    const pos = gps.pos();
    if (map && pos && korvyActive) {
      const topPad = (map.getContainer()?.clientHeight || 800) * dotPadFrac();
      try { map.easeTo({ center: [pos.lon, pos.lat], zoom: korvyZoomRef.current, pitch: 28, bearing: liveKartBearing(), padding: { top: topPad, bottom: 0, left: 0, right: 0 }, duration: 700 }); } catch { /* */ }
    }
  }, [oversiktMaskinId, valtObjekt?.id, oversiktSig, korvyActive]); // eslint-disable-line react-hooks/exhaustive-deps
  // "Jag har läst allt": riskbedömningen (om den inte redan är läst) och hela trakten kvitteras, sedan kartan som vid Börja köra. false = något gick inte att spara.
  const lasAlltOversikt = async (): Promise<boolean> => {
    const maskin = testlage?.maskinId ?? enhetMaskinId ?? null;
    if (forarRiskNu.underlag && !forarRiskNu.last && !(await riskLast.kvittera(forarRiskNu.underlag, maskin))) return false;
    if (!(await riskLast.kvittera(oversiktUnderlagNu, maskin))) return false;
    borjaKora();
    return true;
  };
  useEffect(() => { if (markerMenuOpen == null && !traktInfo && !traktOversiktOpen) setOversiktAter(false); }, [markerMenuOpen, traktInfo, traktOversiktOpen]);
  useEffect(() => { if (traktOversiktOpen || !korvyActive) setLarmPaKartan(null); }, [traktOversiktOpen, korvyActive]);
  useEffect(() => { setLarmPaKartan(null); }, [valtObjekt?.id]);
  // Listan öppen = kartan visar hela trakten, hur den än öppnades (första gången, ⓘ eller ‹ Lista). Martin 2026-11-05: "det zoomar ut för mycket".
  useEffect(() => { if (traktOversiktOpen && oversiktAktiv && (infoStartVy === 'oversikt' || infoStartVy === 'kort')) visaHelaTrakten(); }, [traktOversiktOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  // "‹ Lista": kortet stängs, listan öppnas och kartan går ut till HELA trakten igen tills nästa rad trycks (Martin 2026-11-05).
  // FARORNA MED NUMMER PÅ KARTAN (lib/faroNummer, Martin 2026-11-12): samma nummer som i listan "Vad är farligt?", med en kort text bredvid.
  // Bara medan Hela trakten — eller kortet som öppnats ur den — är öppen. Punkterna räknas i renderingen (faroPunkterRef) ur samma markeringar som listan.
  const faroPunkterRef = useRef<FaroPunkt[]>([]);
  const [faroVald, setFaroVald] = useState<string | null>(null);
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const visa = oversiktAktiv && (traktOversiktOpen || oversiktAter);
    try {
      if (!map.getSource(FARONR_KALLA)) map.addSource(FARONR_KALLA, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } as any });
      for (const l of faroNrLager({ rod: FARG.rod, vit: FARG.text, mork: FARG.bg })) if (!map.getLayer(l.id)) map.addLayer(l);
      (map.getSource(FARONR_KALLA) as any).setData(faroNrData(visa ? faroPunkterRef.current : [], faroVald));
    } catch { /* kartan hann inte — listan fungerar ändå */ }
  });   // varje rendering: billig setData, och punkterna följer markeringarna och kommentarerna utan egen beroendelista
  const tillbakaTillLista = oversiktAter ? { etikett: 'Lista', onClick: () => { setMarkerMenuOpen(null); setTraktInfo(null); setInfoStartVy('oversikt'); setTraktOversiktOpen(true); visaHelaTrakten(); } } : undefined;
  // "AVVERKAS – LARMA INTE" (Martin 2026-10-29): Vidas hänsynsytor som planeraren markerat larmar inte och räknas inte i fällningscirkeln (lib/vidaAvverkas).
  // Ytan ritas och instruktionen visas som förut — bara larmet tystnar. Går markeringarna inte att läsa larmar allt.
  const vidaAvverkas = useVidaAvverkas(supabase, valtObjekt?.id, isAdminRiktig);
  // ── AVVIKELSE SOM BEVIS (Martin 2026-11-04): + › Rita & mät › Avvikelse → kameran → typ (förvald ur kartan) → Spara. Röd romb på kartan.
  // Platsen är den position kartan har just nu (körvyns GPS, annars sidans), noggrannheten följer med. Servern sätter fotograf och tid.
  const avvikelseFlodeRef = useRef<AvvikelseFlodeRef>(null);
  const avvikelseIndataRef = useRef<{ markers: any[]; vida: any; svg: (x: number, y: number) => { lat: number; lon: number } }>({ markers: [], vida: null, svg: () => ({ lat: 0, lon: 0 }) });
  avvikelseIndataRef.current = { markers, vida: traktGeo, svg: svgToLatLon };
  const hamtaAvvikelsePos = useCallback((): AvvikelsePos | null => { const p = gps.pos(); return p ? { lat: p.lat, lng: p.lon, noggrannhetM: gps.noggrannhet() } : null; }, [gps]);
  const hamtaAvvikelseForval = useCallback((pos: AvvikelsePos | null) => {
    const d = avvikelseIndataRef.current;
    return forvalVidPos({ pos, markers: d.markers, svgToLatLon: d.svg, vida: d.vida });
  }, []);
  const avvikelseMaskinNamn = useCallback((id: string) => { const m = dimMaskiner.find((x) => x.maskin_id === id); return m ? maskinModell(m) || null : null; }, [dimMaskiner]);
  const avvikelser = useAvvikelser(valtObjekt?.id ?? null);
  const [valdAvvikelseId, setValdAvvikelseId] = useState<string | null>(null);
  const valdAvvikelse = valdAvvikelseId ? avvikelser.lista.find((a) => a.rad.id === valdAvvikelseId) ?? null : null;
  const avvikelsePunkterRef = useRef<{ id: string; lat: number; lng: number; vantar: boolean }[]>([]);
  avvikelsePunkterRef.current = avvikelser.lista.map((a) => ({ id: a.rad.id, lat: a.rad.lat, lng: a.rad.lng, vantar: a.vantar }));
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const rita = () => ritaAvvikelser(map, avvikelsePunkterRef.current);
    rita();
    map.on('styledata', rita);   // stilbyte (flygfoto ↔ karta, körvyn) tar bort källor och lager — lägg tillbaka
    const tryck = (e: any) => {
      if (vinnandeKategoriForKarta(map, e.point) !== 'punkt') return;
      const id = e.features?.[0]?.properties?.id;
      if (id) setValdAvvikelseId(String(id));
    };
    map.on('click', AVVIKELSE_LAGER, tryck);
    return () => { map.off('styledata', rita); map.off('click', AVVIKELSE_LAGER, tryck); };
  }, [avvikelser.lista, mapLibreReady]);

  const vidaLarm = useMemo(() => utanAvverkade(traktGeo, vidaAvverkas.avverkas), [traktGeo, vidaAvverkas.avverkas]);
  const larm = useKorvyLarm({
    aktiv: korvyActive,
    gps,
    markers,
    svgToLatLon,
    typNamn: (typ) => markerTypes.find((t) => t.id === typ)?.name || 'Markering',
    egna: korvyEgnaMarkorRef.current,
    vida: vidaLarm,
    kommentarLista: kk.larmKommentarListor,
    viktigt: viktigtNu,   // Viktigt-raden per nyckel: en markering med Viktigt larmar vid närmande oavsett typ
    kommentarer: kk.larmKommentarer,   // senaste kommentaren med namn per objekt (Vidas objekt och egna markeringar): visas i larmkortet
    objektId: valtObjekt?.id ?? null,
    forare: currentMedarbetare?.id ? { id: String(currentMedarbetare.id), namn: currentMedarbetare.namn ?? null } : null,
    db: supabase,
    ljudCtx: () => korvyAudioCtxRef.current,
    torr: !!testlage,   // testläget skriver inga kvittenser
    synlighet: () => ({ miniOppen: miniFonsterOppetRef.current, kartaIMini: miniOppenRef.current }),   // larm_visat: syntes larmet för föraren?
    matDok: () => (miniOppenRef.current ? miniDokRef.current : (typeof document !== 'undefined' ? document : null)),   // dokumentet där larmet ritas: mäts efter ritningen
    maskinId: testlage?.maskinId ?? enhetMaskinId,   // sparas på varje visat larm (larm_visat)
  });
  // Vidas objekts stabila nycklar (samma index som larmets `vida:<lager>:<index>`): fotona i larmkortet hämtas under dem.
  const vidaNyckelLarm = useMemo(() => vidaNycklar((vidaLarm as any)?.features ?? []), [vidaLarm]);
  // FÄLLNINGSCIRKELN (30 m = trädlängd): bara skördaren, aldrig skotarläget. Tyst — färg efter vad som ligger inom 30 m (lib/larm/fallning).
  const fall = useFallning({
    aktiv: korvyActive && !skotarKorvy,
    gps,
    markers,
    svgToLatLon,
    vida: vidaLarm,
  });
  // FASTIGHETSGRÄNSEN i fällningscirkeln: ligger rågången inom 30 m (och inget skyddsvärt är det — det vinner alltid) blir cirkeln vit streckad och ett kort
  // högst upp säger "Fastighetsgräns 18 m – Fäll inte åt det hållet". Tyst. Hysteres 30/34 m så kortet inte blinkar vid gränsen.
  const fgHallRef = useRef(false);
  // Räknas vid varje fix, men sidan väcks bara när resultatet ändras (kortet kommer/går, eller meterna på det).
  const fgFall = useGpsAvledd(gps, () => {
    // Följer INTE lagerknappen: varningen vid gränsen är en säkerhetsrad (som fällningscirkeln), den ska inte försvinna för att man släckt rågångens ritning.
    const pos = korvyActive && !skotarKorvy ? gps.pos() : null;
    const nu = fastighetsFall(pos, ragang, fgHallRef.current ? FASTIGHET_FALL_M + 4 : FASTIGHET_FALL_M);
    fgHallRef.current = !!nu;
    return nu;
  }, (a, b) => !!a === !!b);   // meterna visar kortet självt (FastighetsgransKortVy: hamtaAvstand) — sidan väcks bara när kortet kommer eller går
  // GRIND MED KOD (lib/grind): inom ~50 m visas hänglåskoden i ett kort högst upp. Tyst, ingen kvittering. Körvyn och skotarläget.
  const grindKort = useGrind({
    aktiv: korvyActive,
    gps,
    markers,
    svgToLatLon,
  });

  const { mini, kortPortal } = useMinikartaKoppling({ testlage, enhetMaskinId, maskinSomParam, maskinlage, mapInstanceRef, mapLibreReady, korvyActive, valtObjekt, gps, larm, traktdelDelar, markers, svgToLatLon, aterFoljKarta, setMaskinMenyOppen, stangTraktKort, setMarkerMenuOpen, miniOppenRef, miniFonsterOppetRef, korspTjEff });
  miniDokRef.current = mini.handtag?.doc ?? null;

  // === GPS-PRICK på kartan (Apple Maps-stil) — WebGL circle-layers ===
  // Skapar source/layers vid första GPS-fix om de saknas. Uppdaterar data vid varje
  // GPS-tick. Flyttar ALLTID alla 3 layers överst (moveLayer utan beforeId) så de inte
  // skyms av andra layers som lagts till av React-effekter (HPR-stammar, kartbilder etc).
  useGpsEffekt(gps, mt('gpsPrick', () => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const pos = gps.pos() as any;
    // Kom ihåg senaste giltiga fix → rita ALLTID den så pricken aldrig blankar vid null.
    if (pos && pos.lat != null && pos.lon != null) lastKnownPositionRef.current = { lat: pos.lat, lon: pos.lon };
    try {
      // Skapa source om saknas
      if (!map.getSource('gps-position')) {
        map.addSource('gps-position', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        console.log('[GPS-prick] gps-position source skapad');
      }
      // Osäkerhetscirkel (telefonens GPS): radie = telefonens egen noggrannhet i VERKLIGA meter. Grov position (> 20 m) = orange, tydligare cirkel och
      // orange prick — den visas inte som exakt. Maskindatorns serial-GPS har ingen uppmätt noggrannhet (hdop × 5 är en uppskattning) → ingen cirkel där.
      if (!map.getSource('gps-osakerhet')) map.addSource('gps-osakerhet', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      if (!map.getLayer('gps-osakerhet-fyll')) map.addLayer({ id: 'gps-osakerhet-fyll', type: 'fill', source: 'gps-osakerhet', paint: { 'fill-color': FARG.bla, 'fill-opacity': 0.1 } });
      if (!map.getLayer('gps-osakerhet-linje')) map.addLayer({ id: 'gps-osakerhet-linje', type: 'line', source: 'gps-osakerhet', paint: { 'line-color': FARG.bla, 'line-width': 1.5, 'line-opacity': 0.5 } });
      // Skapa de 3 layers om saknas
      if (!map.getLayer('gps-halo')) {
        map.addLayer({
          id: 'gps-halo',
          type: 'circle',
          source: 'gps-position',
          paint: {
            // STATISK halo (batteri: puls-loopen borttagen). Mjuk fast glow — mellanläge av den gamla
            // pulsen (22→50 px / 0.4→0) så pricken fortfarande har en lugn ring utan repaint-loop.
            'circle-radius': 30,
            'circle-color': '#0a84ff',
            'circle-opacity': 0.22,
            'circle-pitch-alignment': 'viewport',
          },
        });
      }
      if (!map.getLayer('gps-ring')) {
        map.addLayer({
          id: 'gps-ring',
          type: 'circle',
          source: 'gps-position',
          paint: {
            'circle-radius': 11,
            'circle-color': '#fff',
            'circle-opacity': 1,
            'circle-pitch-alignment': 'viewport',
          },
        });
      }
      if (!map.getLayer('gps-dot')) {
        map.addLayer({
          id: 'gps-dot',
          type: 'circle',
          source: 'gps-position',
          paint: {
            'circle-radius': 8,
            'circle-color': '#0a84ff',
            'circle-opacity': 1,
            'circle-pitch-alignment': 'viewport',
          },
        });
        console.log('[GPS-prick] alla 3 layers skapade');
      }
      // Uppdatera data — rita senast kända fix (aldrig tomt när vi haft en position)
      const draw = lastKnownPositionRef.current;
      const features = draw ? [{
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'Point' as const, coordinates: [draw.lon, draw.lat] },
      }] : [];
      const src = map.getSource('gps-position') as any;
      if (src) {
        src.setData({ type: 'FeatureCollection', features });
      }
      // Osäkerhetscirkeln: bara telefonens GPS med uppmätt noggrannhet; grov = orange och tydligare
      try {
        // KÖRVYN har ingen osäkerhetscirkel (Martin 2026-11-16): där blir PILEN gul när positionen är dålig (lib/maskinPil) – en sak att titta på, inte två cirklar.
        const nogg = gps.noggrannhet();
        const visaCirkel = draw && !korvyActive && gpsKallaTyp === 'geolocation' && nogg != null && Number.isFinite(nogg) && nogg > 0;
        const grov = visaCirkel && nogg! > TELEFON_GPS.BRA_M;
        (map.getSource('gps-osakerhet') as any)?.setData(visaCirkel
          ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: cirkelPolygon(draw!.lat, draw!.lon, Math.min(nogg!, 5000)) }] }
          : { type: 'FeatureCollection', features: [] });
        const farg = grov ? FARG.orange : FARG.bla;
        map.setPaintProperty('gps-osakerhet-fyll', 'fill-color', farg);
        map.setPaintProperty('gps-osakerhet-fyll', 'fill-opacity', gpsFixFarsk ? (grov ? 0.2 : 0.1) : 0.05);
        map.setPaintProperty('gps-osakerhet-linje', 'line-color', farg);
        map.setPaintProperty('gps-osakerhet-linje', 'line-opacity', gpsFixFarsk ? (grov ? 0.9 : 0.5) : 0.2);
        map.setPaintProperty('gps-osakerhet-linje', 'line-width', grov ? 2.5 : 1.5);
        map.setPaintProperty('gps-dot', 'circle-color', grov ? FARG.orange : FARG.bla);
        map.moveLayer('gps-osakerhet-fyll'); map.moveLayer('gps-osakerhet-linje');
      } catch {}
      // ALLTID lyft överst (vid varje GPS-tick) — andra effects kan ha lagt layers ovanpå
      try { map.moveLayer('gps-halo'); } catch {}
      try { map.moveLayer('gps-ring'); } catch {}
      try { map.moveLayer('gps-dot'); } catch {}
      // Fix tappad (gpsFixFarsk=false) → DÄMPA pricken (ingen text). Full opacitet vid färsk fix.
      try {
        map.setPaintProperty('gps-halo', 'circle-opacity', gpsFixFarsk ? 0.22 : 0.06);
        map.setPaintProperty('gps-ring', 'circle-opacity', gpsFixFarsk ? 1 : 0.35);
        map.setPaintProperty('gps-dot', 'circle-opacity', gpsFixFarsk ? 1 : 0.35);
      } catch {}
      // GÅ-LÄGET (snitsla stickvägar): EN prick. Mätpricken (den metertalet räknas från) ritas ovanpå kartan; den här döljs så länge,
      // annars syns två prickar — och 2026-11-13 stod den här kvar medan mätpricken följde (Martin, i fält).
      for (const id of ['gps-halo', 'gps-ring', 'gps-dot']) {
        // KÖRVYN: maskinen är EN pil (lib/maskinPil) – den blå pricken ritas inte också.
        try { map.setLayoutProperty(id, 'visibility', stickvagMode || korvyActive ? 'none' : 'visible'); } catch { /* lagret saknas */ }
      }
      if (draw) {
        console.log('[GPS-prick] setData + moveLayer', [draw.lon.toFixed(6), draw.lat.toFixed(6)]);
      }
    } catch (e) {
      console.error('[GPS-prick] source/layers update failed:', e);
    }
  }), [mapLibreReady, gpsFixFarsk, gpsKallaTyp, stickvagMode, korvyActive]);

  // === KÖRVY 3D-IMMERSION: setup engångsadditioner av sources/layers ===
  // Skapas vid mapLibreReady. Default visibility: 'none'. Toggleras av separat effekt.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    laggTillImmersionLager(map);
    // Källorna (hyttspar-hist/egen/andras) finns nu → rita om dem ur refarna. Annars missas data som hämtats INNAN kartan fanns
    // (redo-effekten, deklarerad före denna, kör i samma commit som mapLibreReady och ser då inga källor).
    setHyttsparBasVersion(v => v + 1);
  }, [mapLibreReady]);

  // PLANERINGSVYNS hyttspår: hämta BÅDA rollernas riktiga körspår för objektet och rita i planeringskartan
  // (skotare turkos, skördare lila). Segmenteras RUMSLIGT via delade hjälparen (inga fantomlinjer). Laddas
  // när objekt byts; töms när inget objekt. Synlighet i separat effekt (dold i körvyn).
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const objektId = valtObjekt?.id;
    const tomma = () => { for (const roll of ['skordare', 'skotare'] as const) { try { const s = map.getSource(`planspar-${roll}-source`) as any; if (s) s.setData({ type: 'FeatureCollection', features: [] }); } catch { /* */ } } };
    if (!objektId) { tomma(); return; }
    let avbruten = false;
    (async () => {
      try {
        // Övergående fel (auth-lås-abort, nät) tas om med växande väntetid tills spåren lästs, och loggas (lib/hamtning) — förut: ett fel och inga spår.
        const svar = await hamtaMedBackoff('planspar', () => supabase.from('hyttspar').select('roll, datum, points').eq('objekt_id', objektId), { avbruten: () => avbruten, permanent: arPermanentDbFel });
        if (avbruten || svar.error) { if (svar.error) console.error('[Planspår] hämtning:', (svar.error as any)?.message ?? svar.error); return; }
        const data = svar.data;
        // Varje dag för sig, rensad och lätt utjämnad (lib/korspar) — cachad per dag och objekt, så ett byte av vy räknar inte om.
        const linjerPerRoll: { skordare: [number, number][][]; skotare: [number, number][][] } = { skordare: [], skotare: [] };
        for (const r of (data || [])) {
          const roll = (r as any).roll === 'skotare' ? 'skotare' : (r as any).roll === 'skordare' ? 'skordare' : null;
          if (!roll) continue;
          linjerPerRoll[roll].push(...cachadeKorspar(`${objektId}|${roll}|${(r as any).datum}`, Array.isArray((r as any).points) ? (r as any).points : []));
        }
        // KÖRSPÅREN SOM SVAR (lib/korsparKlart): skördarens band lila, med vit mittlinje (`klar`) där skotaren kört; skotarens eget ljusa band (`ute`) där skördaren INTE kört.
        const feat = (ls: [number, number][][], props: Record<string, unknown> = {}): any[] => ls.map((c) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: c }, properties: { ...props } }));
        const perRoll = {
          skordare: delaKlart(feat(linjerPerRoll.skordare, { band: 'skordare' }), linjerPerRoll.skotare) as any[],
          skotare: delaUtanfor(feat(linjerPerRoll.skotare), linjerPerRoll.skordare) as any[],
        };
        for (const roll of ['skordare', 'skotare'] as const) {
          try { const s = map.getSource(`planspar-${roll}-source`) as any; if (s) s.setData({ type: 'FeatureCollection', features: perRoll[roll] }); } catch { /* */ }
        }
      } catch (e) { console.error('[Planspår] undantag:', e); }
    })();
    return () => { avbruten = true; };
  }, [valtObjekt?.id, mapLibreReady]);

  usePlanSparLager({ mapInstanceRef, mapLibreReady, korvyActive, skotarKorvy, valtObjekt, overlays, hyttRoll, andrasRoll, korspTjEff });

  // DET SOM ÄR KLART BLIR GRÅTT (Kartan lugnare, lib/kartKlart). Bara status som redan finns:
  //  • skotad yta  = skotning_uttag.polygon_coords (Markera utkört) → grå yta under allt annat (data här, utseende i lagren klart-yta-*)
  // Läsfel = ingen grå yta (kartan påstår aldrig något den inte vet). Fara, larm, fällningscirkel och pilar rörs aldrig.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const src = map.getSource(KLART_KALLA) as any;
    if (!src) return;
    if (!valtObjekt?.id) { try { src.setData(INGA_YTOR); } catch { /* */ } return; }
    let avbruten = false;
    (async () => {
      // Övergående fel tas om med växande väntetid tills ytorna lästs (lib/hamtning); tills dess ritas ingen grå yta (kartan påstår aldrig något den inte vet).
      const svar = await hamtaMedBackoff('klart-ytor', () => supabase.from('skotning_uttag').select('polygon_coords').eq('objekt_id', valtObjekt.id), { avbruten: () => avbruten, permanent: arPermanentDbFel });
      if (avbruten) return;
      if (svar.error) { console.error('[Klart] skotade ytor kunde inte läsas:', svar.error); try { src.setData(INGA_YTOR); } catch { /* */ } return; }
      const data = svar.data;
      try { src.setData(skotadeYtor(data as any)); } catch { /* */ }
    })();
    return () => { avbruten = true; };
  }, [valtObjekt?.id, mapLibreReady, skotningReload]);

  // En AVSLUTAD trakt ritas i sina vanliga färger (Martin 2026-10-29): basvägen blå/gul, maskinspåren lila/turkos.
  // Tidigare blev hela traktens vägar och spår grå ("klart = grått") — det gjorde efterhandsgranskningen omöjlig att läsa.
  // Grått finns kvar för det som är klart på RIKTIGT per sak: skotad yta (kanten ovan) och en körd väg i körordningen.

  // Skotarkörvyns hög-prickar matas efter useSkotarLass (de behöver lassen) — se "HÖGARNA I SKOTARLÄGET".

  useKorvyLagerSynlighet({ mapInstanceRef, mapLibreReady, korvyActive, skotarKorvy, korvyBasKarta, overlays });

  useKorvyLarmKarta({ mapInstanceRef, mapLibreReady, gps, korvyActive, skotarKorvy, fall, fgFall, larm, ytaPuls, circlePolygon, liveKorvyHeading, gpsFixFarsk, testlage, gpsKallaTyp, serialGpsAktiv, maskinlage, kartlageEff, kartRoterar, deviceHeading });

  // BATTERI: gps-halons puls-rAF-loop BORTTAGEN. Den körde alltid (båda vyer, gejtad bara på
  // mapLibreReady) och tvingade MapLibre-repaint 30 ggr/sek KONTINUERLIGT — även i stilla
  // planeringsvy. Halon är nu STATISK (radie/opacitet i gps-halo-lagrets paint-definition). Ingen
  // kontinuerlig repaint. (Körvy-markörens maskin-halo var redan statisk skugga.)

  useKorvyEtiketter({ mapInstanceRef, mapLibreReady, korvyActive });

  // 2c) Visa/dölj markers-layer beroende på visibleLayers.symbols
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    try {
      if (map.getLayer('markers-layer')) {
        map.setLayoutProperty('markers-layer', 'visibility', visibleLayers.symbols ? 'visible' : 'none');
      }
    } catch (e) { /* layer not ready */ }
  }, [visibleLayers.symbols, mapLibreReady]);

  // Objektlistan och objektinfon ligger på samma plats (panelen från höger): öppnas listan stängs infon.
  useEffect(() => { if (objektListaOppen) setTraktOversiktOpen(false); }, [objektListaOppen]);
  // Framhävningen hör till ETT objekt: byter man objekt släpps den.
  useEffect(() => { setFramhavdMarkering(null); setFramhavdTyp(null); omNavRef.current = null; }, [valtObjekt?.id]);
  // Arket stängt och inget objekt framhävt (tryck på kartan, ×, annan åtgärd) → typmarkeringen och minnet av var man stod släpps. Ett objekt som just stängt arket håller dem kvar.
  useEffect(() => { if (!traktOversiktOpen && !framhavdMarkering) { setFramhavdTyp(null); omNavRef.current = null; } }, [traktOversiktOpen, framhavdMarkering]);


  // Om trakten › Visa ›: markeringen framhävs — symbol = 1,5× större med tjock blå ring, linje = HELA linjen, yta = hela konturen — övriga tonas ner till
  // ca 30 % och kommentaren står som etikett intill. Den återställer själv varje lager till exakt sitt förra värde.
  // Det man SER byggs om när kartans lager ändras (`markers`); att ett tryck på kartan släpper den sitter i en egen effekt här under, som bara hänger på valet.
  useEffect(() => {
    const map = mapInstanceRef.current;
    const framhavning = framhavdMarkering ?? (framhavdTyp && framhavdTyp.length > 0 ? framhavdTyp : null);
    if (!map || !mapLibreReady || !framhavning) return;
    const minskad = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return startaFramhavning(map as any, framhavning, { minskadRorelse: minskad });
  }, [framhavdMarkering, framhavdTyp, mapLibreReady, markers]);

  // Släpper framhävningen: nollar valet och zoomar (för rad, kartryck och stängd panel) ut till hela trakten — samma svep som när ett objekt väljs.
  slappFramhavningRef.current = (orsak) => {
    if (!framhavdMarkering) return;      // inget framhävt → varken släpp eller kamerarörelse (t.ex. en panel som stängs utan att något valts)
    setFramhavdMarkering(null);
    if (!slappAtgard(orsak).zoomaUt) return;
    const map = mapInstanceRef.current;
    if (map && valtObjekt) flygTillObjekt(map, { gran: traktGrans(traktGeo), start: objektStartKamera(valtObjekt) });
  };
  // Ett tryck på kartan (DOM-lyssnare på kartans canvas i infångningsfasen — inte MapLibres `click`, som sidans egna hanterare och lagerbyggen kan komma före).
  const framhavdId = framhavdMarkering?.id ?? null;
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !framhavdId) return;
    return startaKartSlapp(map.getCanvasContainer(), () => slappFramhavningRef.current('karta'));
  }, [framhavdId, mapLibreReady]);
  // Objektinfon stängd → nästa öppning börjar på kortet igen.
  useEffect(() => { if (!traktOversiktOpen) setInfoStartVy('kort'); }, [traktOversiktOpen]);

  // 3) Vägvarningen (lib/vagRisk): ett brett band över vägen i riskbedömningens färg + EN ⚠ PÅ vägen, UTANFÖR traktgränsen och fri från andra symboler (orange = ej bedömd, röd = hög risk).
  // Låg risk är tyst på kartan: bara raden "Väg 538 · låg risk ✓" i objektinfon (vagVy.rader). Ägarens riskbedömning (tmaRisk) avgör färgen och räknas om direkt när en fråga besvaras.
  // Ringar = ALLA traktens ytor (egna gränser + Vidas ojusterade delar); hinder = andra symboler (våra, Vidas avlägg, larmplatser). Ingenting ritas på traktgränsen.
  const vagVy = useMemo(() => {
    const ringar = [
      ...(markers as any[]).filter((m: any) => m.isLine && m.lineType === 'boundary' && m.path && m.path.length > 2).map((m: any) => m.path.map((p: any) => svgToLatLon(p.x, p.y))),
      ...traktdelDelar.filter((d) => !justeradeTraktdelar.has(d.partKey)).map((d) => d.ringLatLon),
    ];
    const hinder = [
      ...(markers as any[]).filter((m: any) => harXY(m) && m.isMarker && !arAlltidPrick(m.type)).map((m: any) => svgToLatLon(m.x, m.y)),
      ...klarVidaPunkter.filter((a) => a.lat != null && a.lng != null).map((a) => ({ lat: a.lat as number, lon: a.lng as number })),
      ...larmPunkterAlla.map((l) => ({ lat: l.lat, lon: l.lng })),
    ];
    return byggVagVy(tmaVagar.vagar, tmaRisk, ringar, hinder);
  }, [tmaVagar, tmaRisk, markers, traktdelDelar, justeradeTraktdelar, klarVidaPunkter, larmPunkterAlla, mapCenter, scale]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    try {
      const roadSrc = map.getSource(VAG_BAND_KALLA) as any;
      if (roadSrc) roadSrc.setData({ type: 'FeatureCollection', features: vagVy.band });
    } catch (e) { /* source not ready */ }
  }, [vagVy, mapLibreReady]);

  // 3b) ⚠ som MapLibre-markörer PÅ vägen (förankrade till lngLat; låg risk har ingen). Tryck öppnar riskbedömningen för vägens ägare — som förut.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;

    tmaWarningMarkersRef.current.forEach(m => { try { m.remove(); } catch {} });
    tmaWarningMarkersRef.current = [];

    if (tmaOpen) return; // Göm symbolerna när TMA-panelen är öppen
    if (vagVy.symboler.length === 0) return;

    let cancelled = false; // Skydda mot race condition med async import
    import('maplibre-gl').then((maplibregl) => {
      if (cancelled) return;
      const MarkerClass = maplibregl.Marker;
      vagVy.symboler.forEach((sym) => {
        if (cancelled) return;
        const el = byggVagSymbolElement(sym, (agare) => {
          if (skotningDrawingRef.current || omradeRitningRef.current || hornEditActiveRef.current || korvyFigurAktivRef.current || selectedSymbolRef.current || plusRadOppenRef.current) return;   // ritläge: ett tryck öppnar aldrig panelen (lib/ritlageSparr)
          setTmaOpen(agare);
        });
        if (cancelled) return;
        try {
          const mlMarker = utanDjupLasning(new MarkerClass({ element: el, anchor: 'center' }).setLngLat([sym.pos.lon, sym.pos.lat]))   // ingen readPixels per kartbild (lib/kartaMarkor)
          mlMarker.addTo(map);
          tmaWarningMarkersRef.current.push(mlMarker);
        } catch (err) {
          console.error('[TMA ⚠] Marker creation failed:', err);
        }
      });
    }).catch((err) => {
      console.error('[TMA ⚠] import maplibre-gl failed:', err);
    });

    return () => {
      cancelled = true;
      tmaWarningMarkersRef.current.forEach(m => { try { m.remove(); } catch {} });
      tmaWarningMarkersRef.current = [];
    };
  }, [vagVy, tmaOpen, mapLibreReady]);

  // 4) Synka layer-visibility → MapLibre
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const safeSetVisibility = (layerId: string, vis: string) => {
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(layerId, 'visibility', vis);
      }
    };
    try {
      // Line layers per type
      const lineTypeIds = ['boundary', 'mainRoad', 'sideRoadRed', 'sideRoadYellow', 'sideRoadBlue', 'nature', 'ditch', 'trail'];
      const stripedTypeIds = ['boundary', 'mainRoad', 'nature'];
      // El-ledningen (ledningsutseendet) följer lagerväljaren som övriga linjer.
      for (const del of ['casing', 'line', 'stolpar', 'symbol']) safeSetVisibility(`line-powerline-${del}`, visibleLayers.lines && visibleLines.powerline !== false ? 'visible' : 'none');
      lineTypeIds.forEach(id => {
        const vis = visibleLayers.lines && visibleLines[id] !== false ? 'visible' : 'none';
        safeSetVisibility(`line-${id}-casing`, vis);
        safeSetVisibility(`line-${id}-base`, vis);
        if (stripedTypeIds.includes(id)) {
          safeSetVisibility(`line-${id}-stripe`, vis);
        }
        if (id === 'ditch') for (const del of ['kant', 'fara', 'vatten']) safeSetVisibility(`line-ditch-base-${del}`, vis);
        if (id === 'trail') {
          safeSetVisibility('trail-footprints', vis);
        }
      });
      // Backväg: tvärstrecket följer sin vägs synlighet (lagerväljaren per linjetyp) — en dold väg lämnar inget streck kvar.
      safeSetVisibility('line-backvag', visibleLayers.lines ? 'visible' : 'none');
      if (map.getLayer('line-backvag')) {
        map.setFilter('line-backvag', ['in', ['get', 'lineType'], ['literal', lineTypeIds.filter((id) => visibleLines[id] !== false)]]);
      }
      // Line hitbox
      safeSetVisibility('line-hitbox', visibleLayers.lines ? 'visible' : 'none');
      // Zone layers
      const zoneVis = visibleLayers.zones ? 'visible' : 'none';
      ZONE_LAGER().forEach(id => safeSetVisibility(id, zoneVis));
      // Vägvarningens band (tma-roads-band)
      safeSetVisibility(VAG_BAND_LAGER, visibleLayers.lines ? 'visible' : 'none');
    } catch (e) { /* map not ready */ }
  }, [visibleLayers, visibleLines, visibleZones, mapLibreReady]);

  // Klassificera vägtyp: allmän, kan vara allmän, eller enskild
  const getRoadCategory = (highway: string): 'allman' | 'kan_vara_allman' | 'enskild' => {
    switch (highway) {
      case 'motorway': case 'motorway_link':
      case 'trunk': case 'trunk_link':
      case 'primary': case 'primary_link':
      case 'secondary': case 'secondary_link':
      case 'tertiary': case 'tertiary_link':
        return 'allman';
      case 'residential':
      case 'unclassified':
        return 'kan_vara_allman';
      case 'track': case 'service': case 'path':
      default:
        return 'enskild';
    }
  };

  // Avstånd vägkant → välta (meter), baserat på hastighetsgräns
  const getEdgeDistance = (speed: number): number => {
    if (speed <= 50) return 2;
    if (speed <= 80) return 3;
    if (speed === 90) return 7;
    if (speed === 100) return 8;
    return 9; // 110+
  };

  // Avstånd till korsning/krön/kurva (meter), baserat på hastighetsgräns
  const getIntersectionDistance = (speed: number): number => {
    const table: Record<number, number> = { 30: 35, 40: 60, 50: 80, 60: 100, 70: 130, 80: 160, 90: 190, 100: 220, 110: 250 };
    // Hitta närmaste uppåt
    const speeds = [30, 40, 50, 60, 70, 80, 90, 100, 110];
    for (const s of speeds) { if (speed <= s) return table[s]; }
    return 250;
  };

  // Haversine-avstånd mellan två punkter (meter)
  const haversineDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const R = 6371000;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };

  // Asynkron vägkontroll via Overpass API
  const checkRoadSafety = async (lat: number, lon: number): Promise<RoadCheckResult> => {
    // Klient-timeout 30s — täcker proxyns fallback över flera Overpass-instanser. Aborten
    // fångas av catch → status 'error' (löftet kan aldrig fastna pending → ingen 'loading').
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);
    try {
      // Vägkontroll via egen proxy (/api/roadcheck): löser CORS + fallback-instanser +
      // server-side cache. Returnerar rå Overpass-JSON ({ elements }) — parsningen nedan oförändrad.
      const response = await fetch(`/api/roadcheck?lat=${lat}&lon=${lon}`, { signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();

      const ways = (data.elements || []).filter((e: any) => e.type === 'way');
      const nodes = (data.elements || []).filter((e: any) => e.type === 'node');

      if (ways.length === 0) {
        return { status: 'ok', tillstand: 'ej_sokt', message: 'Ingen väg hittad inom 50m' };
      }

      // Hitta närmaste väg (baserat på taggarna, inte avstånd)
      // Prioritera allmän > kan vara allmän > enskild
      let bestWay: any = null;
      let bestCategory: 'allman' | 'kan_vara_allman' | 'enskild' = 'enskild';
      const categoryPriority = { allman: 0, kan_vara_allman: 1, enskild: 2 };

      for (const way of ways) {
        const tags = way.tags || {};
        const cat = getRoadCategory(tags.highway || '');
        if (!bestWay || categoryPriority[cat] < categoryPriority[bestCategory]) {
          bestWay = way;
          bestCategory = cat;
        }
      }

      if (!bestWay) {
        return { status: 'ok', tillstand: 'ej_sokt', message: 'Ingen väg hittad inom 50m' };
      }

      const tags = bestWay.tags || {};
      const nearestRoad: RoadCheckResult['nearestRoad'] = {
        name: tags.name || tags.ref || 'Namnlös väg',
        type: tags.highway || 'unknown',
        maxspeed: tags.maxspeed ? parseInt(tags.maxspeed) : undefined,
        ref: tags.ref,
      };
      const category = bestCategory;

      // Kolla korsningar i närheten
      let nearbyIntersection: RoadCheckResult['nearbyIntersection'] | undefined;
      if (category !== 'enskild') {
        // Kolla crossing/level_crossing-noder
        for (const node of nodes) {
          if (node.lat && node.lon) {
            const dist = Math.round(haversineDistance(lat, lon, node.lat, node.lon));
            const requiredDist = getIntersectionDistance(nearestRoad.maxspeed || 70);
            if (dist < requiredDist && (!nearbyIntersection || dist < nearbyIntersection.distance)) {
              nearbyIntersection = { distance: dist };
            }
          }
        }

        // Kolla om flera vägar korsar varandra (förenklad: >1 unika vägtyper/namn)
        if (!nearbyIntersection && ways.length > 1) {
          const uniqueNames = new Set(ways.map((w: any) => (w.tags?.name || w.tags?.ref || w.id)));
          if (uniqueNames.size > 1) {
            nearbyIntersection = { distance: 0 }; // Korsning vid avlägget
          }
        }
      }

      let status: RoadCheckResult['status'] = 'ok';
      let message: string;

      if (category === 'enskild') {
        message = 'Enskild väg';
      } else if (category === 'kan_vara_allman') {
        status = 'warning';
        message = 'Kontrollera om vägen är allmän';
      } else {
        status = 'warning';
        message = 'Allmän väg – tillstånd krävs';
      }

      return {
        status,
        nearestRoad,
        roadCategory: category,
        tillstand: 'ej_sokt',
        checklist: new Array(11).fill(false),
        nearbyIntersection,
        message,
      };
    } catch (err) {
      return { status: 'error', tillstand: 'ej_sokt', message: 'Kunde inte hämta vägdata' };
    } finally {
      clearTimeout(timeoutId);
    }
  };

  // STEG: självläk avlägg vars roadCheck fastnat på 'loading' (sparade innan Overpass
  // svarade, eller gammalt stuck-loading). Kör om checkRoadSafety EN gång per markör/
  // session. Hoppar över FÄRSKA avlägg (<30s) — deras skapande-kontroll (med generellt-
  // tillstånd-logik) sköter dem. checkRoadSafety har nu timeout → resolvar alltid.
  const roadCheckHealRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    for (const m of markers) {
      if (m.type === 'landing' && m.isMarker && harXY(m) && (m as any).roadCheck?.status === 'loading' && !roadCheckHealRef.current.has(String(m.id))) {
        const idNum = Number((m as any).id);  // markör-id = Date.now()-timestamp
        if (!Number.isNaN(idNum) && (Date.now() - idNum) < 30000) continue; // färsk → skapande-checken sköter
        roadCheckHealRef.current.add(String(m.id));
        const { lat, lon } = svgToLatLon(m.x, m.y);
        checkRoadSafety(lat, lon)
          .then(result => setMarkers(prev => prev.map(x => x.id === m.id ? { ...x, roadCheck: result } : x)))
          .catch(() => setMarkers(prev => prev.map(x => x.id === m.id ? { ...x, roadCheck: { status: 'error', tillstand: 'ej_sokt', message: 'Kunde inte hämta vägdata' } } : x)));
      }
    }
  }, [markers]); // eslint-disable-line react-hooks/exhaustive-deps

  // Klassificera om väg kräver TMA skyddsklassad (proxy för ÅDT > 2000)
  const isTmaSkyddsklassad = (highway: string, maxspeed?: number): boolean => {
    // Riksvägar och europavägar alltid skyddsklassade
    if (['motorway', 'motorway_link', 'trunk', 'trunk_link'].includes(highway)) return true;
    // Primary (riksväg/länsväg) med hög hastighet
    if (['primary', 'primary_link'].includes(highway)) return true;
    // Secondary med ≥70 km/h som proxy för ÅDT > 2000
    if (['secondary', 'secondary_link'].includes(highway) && (maxspeed || 70) >= 70) return true;
    return false;
  };

  // Hämta väder från SMHI öppna API
  const fetchSmhiWeather = async (lat: number, lon: number) => {
    setTmaWeather({ status: 'loading' });
    try {
      // SMHI SNOW1gv1 (lib/smhi-prognos; ersätter PMP3gv2 som stängdes 2026-03-31). Närmaste tidssteg = vädret nu.
      const steg = await hamtaPrognos(lat, lon);
      if (!steg) throw new Error('Ingen prognos');
      const ts = narmasteSteg(steg, Date.now());
      if (!ts) throw new Error('Ingen tidsserie');

      const temp = ts.temp ?? undefined;                  // °C
      const ws = ts.vindMs ?? undefined;                  // m/s
      const wd = ts.vindRiktning ?? undefined;            // grader
      const pcat = ts.nederbordKategori ?? undefined;     // nederbördskategori

      // Vindriktning till text och pil
      const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      const arrows = ['↓', '↙', '←', '↖', '↑', '↗', '→', '↘'];
      const dirIdx = wd != null ? Math.round(wd / 45) % 8 : 0;
      const dirLabel = wd != null ? dirs[dirIdx] : '';
      const arrow = wd != null ? arrows[dirIdx] : '';

      // Nederbördstext
      const precipLabels: Record<number, string> = { 0: '', 1: 'Snö', 2: 'Snöblandat regn', 3: 'Regn', 4: 'Duggregn', 5: 'Hagel', 6: 'Regn & åska' };
      const precipLabel = pcat != null ? (precipLabels[pcat] || '') : '';

      console.log('[SMHI] Resultat:', { temp, ws, wd, pcat, dirLabel, arrow, precipLabel });

      setTmaWeather({
        status: 'done',
        temp, windSpeed: ws, windDir: wd,
        windDirLabel: dirLabel, windArrow: arrow,
        precip: pcat, precipLabel,
      });
    } catch (err) {
      console.error('[SMHI] Fel:', err);
      setTmaWeather({ status: 'error' });
    }
  };

  // Beräkna förenklat FWI från SMHI-parametrar
  // Hämta närmaste vatten och brandstationer

  // Kontrollera traktgränsens närhet till vägar (TMA-analys)
  const checkBoundaryTma = async (boundaryPaths: Point[][]): Promise<TmaCheckResult> => {
    try {
      console.log('[TMA] checkBoundaryTma anropad med', boundaryPaths.length, 'linjer, totalt', boundaryPaths.reduce((s, p) => s + p.length, 0), 'punkter');
      // Sampla punkter längs traktgränserna (var 10:e punkt, max 20 per linje)
      const samplePoints: { lat: number; lon: number }[] = [];
      for (const path of boundaryPaths) {
        const step = Math.max(1, Math.floor(path.length / 20));
        for (let i = 0; i < path.length; i += step) {
          const { lat, lon } = svgToLatLon(path[i].x, path[i].y);
          samplePoints.push({ lat, lon });
        }
      }

      console.log('[TMA] Samplade', samplePoints.length, 'punkter. Första:', samplePoints[0], 'mapCenter:', mapCenter);

      if (samplePoints.length === 0) {
        return { status: 'done', roads: [], message: 'Inga traktgränser att kontrollera' };
      }

      // CACHE-FÖRST: läs objektets cachade väggeometri (fylld server-side av hämtaren, lib/vagdata)
      // istället för ett live-anrop. Formen är Overpass-elements-KONTRAKTET → parsningen + nearbyGeom +
      // rendering nedan är OFÖRÄNDRADE. Saknas cache → tom lista (bannern berättar ärligt: hämtas / kunde
      // inte hämtas). Säkerhetsunderlaget hänger aldrig mer på en flakig extern tjänst i förarens väg.
      const data = objektVagdataRef.current?.geometri || { elements: [] };
      const allWays = (data.elements || []).filter((e: any) => e.type === 'way');
      console.log('[TMA] === ALLA VÄGAR FRÅN OVERPASS (' + allWays.length + ' st) ===');
      allWays.forEach((w: any, i: number) => {
        const t = w.tags || {};
        console.log(`[TMA]  ${i + 1}. highway=${t.highway} | name=${t.name || '–'} | ref=${t.ref || '–'} | maxspeed=${t.maxspeed || '–'} | surface=${t.surface || '–'} | id=${w.id}`);
      });

      // Filtrera: behåll bara trunk, primary, secondary, tertiary (+ _link)
      const relevantTypes = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'tertiary_link']);
      const ways = allWays.filter((w: any) => relevantTypes.has(w.tags?.highway || ''));
      console.log('[TMA] Efter filter:', ways.length, 'relevanta vägar av', allWays.length);

      if (ways.length === 0) {
        return { status: 'done', roads: [], message: 'Inga relevanta vägar i närheten' };
      }

      // Beräkna avstånd från varje boundary-punkt till varje väg
      const roadHits: Map<number, TmaRoadHit> = new Map();

      for (const way of ways) {
        const tags = way.tags || {};
        const highway = tags.highway || '';
        const category = getRoadCategory(highway);

        const geom: { lat: number; lon: number }[] = way.geometry || [];
        if (geom.length < 2) continue;

        // Per-segment: beräkna min avstånd till traktgräns
        let minDist = Infinity;
        let closestPt: { lat: number; lon: number } = geom[0];
        const nearbyPts: { lat: number; lon: number }[] = [];
        const nearbySet = new Set<number>(); // index av noder nära

        for (let i = 0; i < geom.length - 1; i++) {
          const a = geom[i];
          const b = geom[i + 1];
          let segMin = Infinity;
          for (const sp of samplePoints) {
            const dist = pointToSegmentDistance(sp.lat, sp.lon, a.lat, a.lon, b.lat, b.lon);
            if (dist < segMin) segMin = dist;
            if (dist < minDist) {
              minDist = dist;
              // Beräkna närmaste punkt på segmentet
              const t = Math.max(0, Math.min(1, ((sp.lat - a.lat) * (b.lat - a.lat) + (sp.lon - a.lon) * (b.lon - a.lon)) / ((b.lat - a.lat) ** 2 + (b.lon - a.lon) ** 2 || 1)));
              closestPt = { lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon) };
            }
          }
          if (segMin < 50) {
            nearbySet.add(i);
            nearbySet.add(i + 1);
          }
        }

        // Bygg sammanhängande segment av noder inom 50m
        const nearbyGeom: { lat: number; lon: number }[] = [];
        for (let i = 0; i < geom.length; i++) {
          if (nearbySet.has(i)) nearbyGeom.push(geom[i]);
        }

        if (minDist < 200) {
          const maxspeed = tags.maxspeed ? parseInt(tags.maxspeed) : undefined;
          const existing = roadHits.get(way.id);
          if (!existing || minDist < existing.distance) {
            roadHits.set(way.id, {
              name: tags.name || tags.ref || 'Namnlös väg',
              type: highway,
              maxspeed,
              ref: tags.ref,
              distance: Math.round(minDist),
              category,
              skyddsklassad: isTmaSkyddsklassad(highway, maxspeed),
              nearbyGeom: nearbyGeom.length >= 2 ? nearbyGeom : undefined,
              closestPoint: closestPt,
              wayId: way.id,
              nearbyIdx: [...nearbySet].sort((a, b) => a - b),
              wayGeom: geom,
            });
          }
        }
      }

      const roads = Array.from(roadHits.values()).sort((a, b) => a.distance - b.distance);
      console.log('[TMA] === VÄGDETALJER ===');
      roads.forEach((r, i) => {
        console.log(`[TMA] Väg ${i + 1}: ${r.ref || ''} ${r.name} | typ: ${r.type} | hastighet: ${r.maxspeed || 'okänd'} km/h | avstånd: ${r.distance}m | kategori: ${r.category} | skyddsklassad: ${r.skyddsklassad}`);
      });
      return { status: 'done', roads };
    } catch (err) {
      console.error('[TMA] FEL:', err);
      return { status: 'error', roads: [], message: 'Kunde inte hämta vägdata för TMA-kontroll' };
    }
  };

  // Punkt-till-segment avstånd (haversine-baserat, i meter)
  const pointToSegmentDistance = (pLat: number, pLon: number, aLat: number, aLon: number, bLat: number, bLon: number): number => {
    // Projicera punkt P på linje AB
    const dAB = haversineDistance(aLat, aLon, bLat, bLon);
    if (dAB < 0.1) return haversineDistance(pLat, pLon, aLat, aLon); // Punkter sammanfaller

    const dAP = haversineDistance(aLat, aLon, pLat, pLon);
    const dBP = haversineDistance(bLat, bLon, pLat, pLon);

    // Enkel projicering: kolla om punkten projicerar innanför segmentet
    const t = Math.max(0, Math.min(1, ((pLat - aLat) * (bLat - aLat) + (pLon - aLon) * (bLon - aLon)) / ((bLat - aLat) ** 2 + (bLon - aLon) ** 2 || 1)));
    const projLat = aLat + t * (bLat - aLat);
    const projLon = aLon + t * (bLon - aLon);
    const dProj = haversineDistance(pLat, pLon, projLat, projLon);

    return Math.min(dAP, dBP, dProj);
  };

  // Konvertera GPS till kartkoordinater (relativ till startpunkt)
  const gpsToMap = (lat: number, lon: number, startLat: number, startLon: number, startX: number, startY: number) => {
    // Meter per grad (approximation för Sverige ~59°N)
    const mPerDegLat = 111320;
    const mPerDegLon = 111320 * Math.cos(startLat * Math.PI / 180);
    
    // Skillnad i meter
    const dxMeters = (lon - startLon) * mPerDegLon;
    const dyMeters = (lat - startLat) * mPerDegLat;
    
    // Konvertera till pixlar (scale = meter per pixel)
    const dx = dxMeters / scale;
    const dy = -dyMeters / scale; // Negativ för att Y ökar nedåt på skärmen
    
    return { x: startX + dx, y: startY + dy };
  };
  
  // Beräkna avstånd från punkt till en linje (path)
  const getDistanceToPath = (point: Point, path: Point[]): { distance: number, closestPoint: Point } => {
    if (!point || !path || path.length === 0) {
      return { distance: Infinity, closestPoint: { x: 0, y: 0 } };
    }
    
    let minDist = Infinity;
    let closestPoint = path[0];
    
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i];
      const b = path[i + 1];
      
      // Vektor från a till b
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const abLen = Math.sqrt(abx * abx + aby * aby);
      
      if (abLen === 0) continue;
      
      // Projicera punkt på linjen
      const t = Math.max(0, Math.min(1, 
        ((point.x - a.x) * abx + (point.y - a.y) * aby) / (abLen * abLen)
      ));
      
      // Närmaste punkt på linjesegmentet
      const closest = {
        x: a.x + t * abx,
        y: a.y + t * aby
      };
      
      const dist = Math.sqrt(
        Math.pow(point.x - closest.x, 2) + 
        Math.pow(point.y - closest.y, 2)
      );
      
      if (dist < minDist) {
        minDist = dist;
        closestPoint = closest;
      }
    }
    
    return { distance: minDist * scale, closestPoint }; // Konvertera pixlar till meter
  };

  // Projicera en punkt på en path (SVG-space) → segment-index, t (0..1), projicerad punkt + avstånd.
  // Behövs för att skära ut RISA-delsträckan mellan två tapp längs basvägen.
  const projectPointOnPath = (pt: Point, path: Point[]): { seg: number; t: number; point: Point; dist: number } => {
    let best = { seg: 0, t: 0, point: path[0] || { x: 0, y: 0 }, dist: Infinity };
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      const abx = b.x - a.x, aby = b.y - a.y;
      const len2 = abx * abx + aby * aby;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((pt.x - a.x) * abx + (pt.y - a.y) * aby) / len2));
      const cx = a.x + t * abx, cy = a.y + t * aby;
      const d = Math.hypot(pt.x - cx, pt.y - cy);
      if (d < best.dist) best = { seg: i, t, point: { x: cx, y: cy }, dist: d };
    }
    return best;
  };

  // Alla snitslade stickvägar (traktgräns exkluderad).
  const stickvagLinjer = (): Marker[] => markers.filter(m =>
    m.isLine && ['sideRoadRed', 'sideRoadYellow', 'sideRoadBlue'].includes(m.lineType || '') && m.path && m.path.length > 1);

  const narmasteStickvag = (pos: any, linjer: Marker[]): { road: Marker; dist: number } | null => {
    if (!pos || pos.x === undefined || pos.y === undefined || linjer.length === 0) return null;
    let road: Marker | null = null, min = Infinity;
    for (const l of linjer) {
      const d = getDistanceToPath(pos, l.path!).distance;
      if (d < min) { min = d; road = l; }
    }
    return road ? { road, dist: min } : null;
  };

  // Vägen avståndet mäts mot JUST NU: låst → den; annars auto-referensen; annars närmaste (fallback).
  const getMatVag = (pos = gpsMapPosition): Marker | null => {
    const linjer = stickvagLinjer();
    if (matVagId != null) { const l = linjer.find(m => String(m.id) === matVagId); if (l) return l; }
    if (autoRefId != null) { const l = linjer.find(m => String(m.id) === autoRefId); if (l) return l; }
    return narmasteStickvag(pos, linjer)?.road || null;
  };

  // Färgen är förarens språk.
  const stickvagFargNamn = (lt?: string) => lt === 'sideRoadRed' ? 'röd' : lt === 'sideRoadYellow' ? 'gul' : lt === 'sideRoadBlue' ? 'blå' : 'väg';
  const stickvagFargHex = (lt?: string) => lineTypes.find(t => t.id === lt)?.color || '#fff';

  // Avstånd till den AKTIVA mätvägen (inte längre blint närmaste).
  const getStickvagDistance = (pos = gpsMapPosition): number | null => {
    const vag = getMatVag(pos);
    if (!vag?.path || !pos) return null;
    return Math.round(getDistanceToPath(pos, vag.path).distance);
  };

  // KANT TILL KANT (Martin 2026-11-13): siffran är skogen mellan vägkanterna, inte avståndet mellan mittlinjerna.
  const getStickvagKant = (pos = gpsMapPosition): number | null => {
    const vag = getMatVag(pos);
    if (!vag?.path || !pos) return null;
    return kantAvstand(getDistanceToPath(pos, vag.path).distance, STICKVAG_BREDD_M);
  };
  // BANDET ATT GÅ I (lib/snitselBand): nästa väg, ritad bredvid den man mäter mot så att målet står kvar som skog mellan kanterna.
  const snitselBand = (): Band | null => {
    const vag = getMatVag();
    if (!vag?.path || vag.path.length < 2 || !(scale > 0)) return null;
    const d = mittAvstand(stickvagSettings?.targetDistance || 25, STICKVAG_BREDD_M) / scale;
    const iRing = (x: number, y: number, r: [number, number][]) => {
      let inne = false;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inne = !inne;
      }
      return inne;
    };
    const inne = traktRingar.length
      ? (p: Point) => { const ll = svgToLatLon(p.x, p.y); return traktRingar.some(r => iRing(ll.lon, ll.lat, r)); }
      : undefined;
    const ovriga = stickvagLinjer().filter(l => String(l.id) !== String(vag.id));
    // Räknas om bara när något den beror på ändrats — kartan ritas om vid varje rörelse, bandet är detsamma.
    const nyckel = [vag.id, vag.path.length, d, bandSida, traktRingar.length, ovriga.map(l => `${l.id}:${l.path!.length}`).join(',')].join('|');
    if (bandCacheRef.current?.nyckel === nyckel) return bandCacheRef.current.band;
    const band = byggBand(vag.path, d, { inne, andra: ovriga.map(l => l.path!) }, bandSida);
    bandCacheRef.current = { nyckel, band };
    return band;
  };
  // Ny väg att mäta mot → appen väljer sida igen.
  useEffect(() => { setBandSida(null); }, [matVagId, autoRefId]);

  // AUTO-referensens hysteres + ärligt byte-larm. Byter BARA när en annan väg är TYDLIGT närmare
  // (annars hoppar siffran mellan lika nära vägar), och det SYNS när den byter — aldrig tyst.
  useEffect(() => {
    if (!stickvagMode || matVagId != null) return; // låst → ingen auto
    const pos = gpsMapPosition as any;
    if (!pos) return;
    const linjer = stickvagLinjer();
    if (linjer.length === 0) { if (autoRefId != null) setAutoRefId(null); return; }
    const nara = narmasteStickvag(pos, linjer);
    if (!nara) return;
    const nuvarande = autoRefId != null ? linjer.find(m => String(m.id) === autoRefId) : null;
    if (!nuvarande) { setAutoRefId(String(nara.road.id)); return; } // första/borttagen → tyst
    if (String(nuvarande.id) === String(nara.road.id)) return;
    const nuDist = getDistanceToPath(pos, nuvarande.path!).distance;
    const MARGIN = 5; // m — hysteres mot jitter mellan lika nära vägar
    if (nara.dist < nuDist - MARGIN) {
      setAutoRefId(String(nara.road.id));
      setRefByte({ namn: stickvagFargNamn(nara.road.lineType) });
    }
  }, [gpsMapPosition, markers, stickvagMode, matVagId, autoRefId]); // eslint-disable-line react-hooks/exhaustive-deps

  // GÅ-LÄGET: kartan följer den som går och lägger positionen mitt i den synliga delen under meterpanelen. Drar man själv i kartan
  // väntar följet en stund (SNITSEL_FOLJ_PAUS_MS). När läget lämnas tas kartans marginal bort igen.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !stickvagMode) return;
    const drag = () => { snitselDragRef.current = Date.now(); };
    map.on('dragstart', drag);
    try { if (map.getZoom() < SNITSEL_ZOOM - 1) map.easeTo({ zoom: SNITSEL_ZOOM, pitch: 0, duration: 500 }); } catch { /* kartan är borta */ }
    return () => {
      try { map.off('dragstart', drag); map.easeTo({ padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 300 }); } catch { /* kartan är borta */ }
    };
  }, [stickvagMode, mapLibreReady]);
  useGpsEffekt(gps, () => {
    const map = mapInstanceRef.current;
    const gpsPosition = gps.pos();
    if (!map || !mapLibreReady || !stickvagMode || !gpsPosition) return;
    if (Date.now() - snitselDragRef.current < SNITSEL_FOLJ_PAUS_MS) return;
    try { map.easeTo({ center: [gpsPosition.lon, gpsPosition.lat], padding: { top: snitselPanelH, bottom: AVSTAND.xxl * 5, left: 0, right: 0 }, duration: 500 }); } catch { /* kartan är borta */ }
  }, [stickvagMode, mapLibreReady, snitselPanelH]); // eslint-disable-line react-hooks/exhaustive-deps

  // Byte-larmet försvinner själv.
  useEffect(() => {
    if (!refByte) return;
    const t = setTimeout(() => setRefByte(null), 2600);
    return () => clearTimeout(t);
  }, [refByte]);
  
  // Spela varningsljud
  const playStickvagWarning = (tooClose: boolean) => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const oscillator = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();
      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      oscillator.frequency.value = tooClose ? 800 : 600;
      oscillator.type = 'sine';
      gainNode.gain.setValueAtTime(0.3, audioCtx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
      oscillator.start(audioCtx.currentTime);
      oscillator.stop(audioCtx.currentTime + 0.3);
    } catch(e) {}
    
    // Vibrera
    if (navigator.vibrate) {
      navigator.vibrate(200);
    }
  };
  
  /** Färgen och namnet på det som spåras: linjens, ytans eller traktgränsens (nytt område). */
  const gpsSparFarg = (id: string): string => id === OMRADE_SPAR ? LEGEND.fara : ytaTypAv(id) ? (zoneTypes.find(z => z.id === ytaTypAv(id))?.color || '#fff') : (lineTypes.find(t => t.id === id)?.color || '#fff');
  const gpsSparNamn = (id: string): string | null => id === OMRADE_SPAR ? 'Nytt område' : ytaTypAv(id) ? (zoneTypes.find(z => z.id === ytaTypAv(id))?.name ?? null) : null;

  const startGpsTracking = (lineType: string, farg?: BasvagFarg | null) => {
    if (!('geolocation' in navigator)) {
      visaBesked('GPS stöds inte i denna enhet');
      return;
    }
    
    setGpsLineType(lineType);
    gpsLineTypeRef.current = lineType;
    gpsFargRef.current = lineType === 'mainRoad' ? (farg ?? null) : null;
    setGpsPath([]);
    gpsPathRef.current = [];
    lastAcceptedGpsRef.current = null; // GPS-vakten börjar om per spår
    // Behåll gpsStartPos om vi redan har en (från continueWithColor)
    if (!gpsStartPos) {
      setGpsStartPos(null);
    }
    setGpsPaused(false);
    gpsPausedRef.current = false; // Viktigt! Nollställ paus
    setMenuOpen(false);
    setMenuHeight(0);

    // Skapa GPS-spår i Supabase
    trackingPathRef.current = [];
    if (valtObjekt?.id) {
      const trackId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      activeGpsTrackIdRef.current = trackId;
      supabase.from('gps_tracks').insert({
        track_id: trackId,
        objekt_id: valtObjekt.id,
        line_type: lineType,
        points: [],
        status: 'recording',
        started_at: new Date().toISOString(),
      }).then(({ error }) => { if (error) console.error('[GPS] Skapa spår fel:', error); });
    }
    
    // Kolla om det är en stickväg och om det finns tidigare stickvägar
    const isStickväg = ['sideRoadRed', 'sideRoadYellow', 'sideRoadBlue'].includes(lineType);
    if (isStickväg) {
      // Aktivera ALLTID stickvagMode för stickvägar
      setStickvagMode(true);
      setStickvagOversikt(false);
      setStickvagWarningShown(false);
      // Mätreferensen väljs av auto-effekten (närmaste) eller förarens lås — ingen seed här.
    }
    
    // Om GPS redan är igång, använd den
    if (isTracking && watchIdRef.current) {
      // Startpunkten ur SAMMA position som linjen sedan räknas från (lib/gpsSparLinje regel 1): senaste noggranna fixen,
      // annars gps.pos() — aldrig den utjämnade prickens x/y ihop med GPS:ens lat/lon (det förskjöt hela linjen).
      const startFix = farskGps() ?? gps.pos();
      if (startFix) {
        const s0 = latLonToSvg(startFix.lat, startFix.lon);
        const startX = s0.x;
        const startY = s0.y;
        gpsMapPositionRef.current = s0;
        setGpsStartPos({ 
          lat: startFix.lat, 
          lon: startFix.lon, 
          x: startX, 
          y: startY 
        });
        const firstPoint = { x: startX, y: startY };
        gpsPathRef.current = [firstPoint];
        setGpsPath([firstPoint]);
        lastConfirmedPosRef.current = firstPoint;
        gpsHistoryRef.current = [firstPoint];
        lastAcceptedGpsRef.current = { lat: startFix.lat, lon: startFix.lon, ts: Date.now() }; // seed vakten
      }
      // GPS körs redan, vänta på första positionen i befintlig callback
      return;
    }
    
    // Annars starta GPS
    setIsTracking(true);
    
    watchIdRef.current = startaGpsKalla(
      (fix: GpsFix) => {
        if (!fix.giltig || fix.lat == null || fix.lng == null) return;
        // Adaptera GpsFix → pos.coords.*-form så resten av callbacken är oförändrad (delad hub-källa;
        // aldrig navigator.geolocation direkt). accuracy: geolocation-meter, annars hdop×5.
        const pos: any = { coords: { latitude: fix.lat, longitude: fix.lng, accuracy: fix.noggrannhetM != null ? fix.noggrannhetM : (fix.hdop != null ? fix.hdop * 5 : 99), speed: fix.fart != null ? fix.fart / 3.6 : null, heading: fix.kurs }, timestamp: fix.tid };
        const newPos = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        const accuracy = pos.coords.accuracy; // meter

        // ALLTID uppdatera gpsPosition (för proximity/varningssystemet)
        // Även osäkra positioner (20-50m) är bra nog för varningar
        // GPS-heading (faktisk färdriktning) — bara giltigt vid rörelse ≥1 m/s
        const spd = pos.coords.speed;
        const hdg = pos.coords.heading;
        const kursNu = hdg != null && !isNaN(hdg) && spd != null && spd >= 1 ? ((hdg % 360) + 360) % 360 : undefined;
        gps.satt({ pos: testlageAktivRef.current ? undefined : newPos, noggrannhet: accuracy, kurs: kursNu });   // testläget: positionen flyttas för hand (Flytta mig hit)

        // Ignorera osäkra positioner för linjespårning (kräver precision)
        const isAccurate = accuracy <= 15;

        if (isAccurate) {
          setTrackingPath(prev => [...prev, newPos]);
          // Spara med timestamp till ref för Supabase-persistens
          if (gpsLineTypeRef.current && !gpsPausedRef.current) {
            trackingPathRef.current = [...trackingPathRef.current, { lat: newPos.lat, lon: newPos.lon, ts: Date.now() }];
          }
        }

        // === GPS-VAKT (delad för ALLA GPS-linjetyper): kasta bruspunkter/orimliga hopp här,
        // FÖRE det glidande medlet (gpsHistoryRef) + pathen → en avvisad punkt påverkar aldrig
        // smoothedPos. Avvisad punkt uppdaterar INTE referensen → självläker när Δt växer. ===
        {
          const cand = { lat: newPos.lat, lon: newPos.lon, ts: pos.timestamp, accuracy };
          if (!gpsGuardAccepts(cand, lastAcceptedGpsRef.current)) return;
          lastAcceptedGpsRef.current = { lat: newPos.lat, lon: newPos.lon, ts: pos.timestamp };
        }

        // Första punkten - sätt startposition
        setGpsStartPos(prev => {
          if (!prev && isAccurate) {
            // Beräkna SVG-koordinater från lat/lon
            const svgPos = latLonToSvg(newPos.lat, newPos.lon);
            gpsMapPositionRef.current = svgPos;
            setGpsMapPosition(svgPos);
            const startPos = {
              lat: newPos.lat,
              lon: newPos.lon,
              x: svgPos.x,
              y: svgPos.y
            };
            const firstPoint = { x: svgPos.x, y: svgPos.y };
            senasteGpsRef.current = { lat: newPos.lat, lon: newPos.lon, x: svgPos.x, y: svgPos.y, ts: Date.now() };
            gpsPathRef.current = [firstPoint];
            setGpsPath([firstPoint]);
            lastConfirmedPosRef.current = firstPoint;
            gpsHistoryRef.current = [firstPoint];
            return startPos;
          }
          if (!prev) {
            // Osäker position men vi har ingen startpunkt ännu — sätt ändå så pricken hamnar rätt
            const svgPos = latLonToSvg(newPos.lat, newPos.lon);
            gpsMapPositionRef.current = svgPos;
            setGpsMapPosition(svgPos);
            return null; // Returnera null — vi väntar på bättre precision för linjespårning
          }

          // Konvertera GPS till kartkoordinater
          const rawMapPos = gpsToMap(newPos.lat, newPos.lon, prev.lat, prev.lon, prev.x, prev.y);

          // Kort medel (lib/gpsSparLinje regel 2) — förut 20 punkter, som fick linjen att släpa 10–15 m efter.
          if (isAccurate) senasteGpsRef.current = { lat: newPos.lat, lon: newPos.lon, x: rawMapPos.x, y: rawMapPos.y, ts: Date.now() };
          const medel = medelAvSenaste(gpsHistoryRef.current, rawMapPos);
          gpsHistoryRef.current = medel.historik;
          const smoothedPos = medel.medel;

          // Kolla avstånd från senast bekräftade position
          const distFromConfirmed = Math.sqrt(
            Math.pow(smoothedPos.x - lastConfirmedPosRef.current.x, 2) +
            Math.pow(smoothedPos.y - lastConfirmedPosRef.current.y, 2)
          );

          // Minsta rörelse för att uppdatera pricken (ca 2 meter vid scale=1)
          const minPixelMove = 2 / scale; // 2 meter i pixlar

          if (distFromConfirmed > minPixelMove) {
            // Uppdatera bekräftad position
            lastConfirmedPosRef.current = smoothedPos;
            gpsMapPositionRef.current = smoothedPos;
            setGpsMapPosition(smoothedPos);

            // Lägg till punkt i spårad linje om vi rört oss tillräckligt (5 meter)
            // Men INTE om spårningen är pausad och positionen är tillräckligt exakt
            if (!gpsPausedRef.current && isAccurate) {
              const currentPath = gpsPathRef.current;
              if (currentPath.length === 0) {
                gpsPathRef.current = [smoothedPos];
                setGpsPath([smoothedPos]);
              } else {
                const lastPoint = currentPath[currentPath.length - 1];
                const distForLine = Math.sqrt(
                  Math.pow(smoothedPos.x - lastPoint.x, 2) + 
                  Math.pow(smoothedPos.y - lastPoint.y, 2)
                );
                const minLinePixels = 2 / scale; // 2 meter i pixlar
                if (distForLine > minLinePixels) {
                  const newPath = [...currentPath, smoothedPos];
                  gpsPathRef.current = newPath;
                  setGpsPath(newPath);
                }
              }
            }
          }
          
          return prev;
        });
      },
      { highAccuracy: true }
    );
  };

  const stopGpsTracking = (save = true) => {
    // Spara linjen om vi har tillräckligt med punkter
    // Linjen går ända fram till där man står (lib/gpsSparLinje regel 3) — inte när spårningen är pausad (då står man någon annanstans).
    if (!gpsPausedRef.current) gpsPathRef.current = avslutaMedPosition(gpsPathRef.current, farskGps(), 0.5 / scale);
    // YTA eller NYTT OMRÅDE (lib/gpsSparYta): ringen sluts tillbaka till starten och sparas som en ritad yta / ett eget område.
    let nyttOmrade: any = null;
    if (arYtSparning(gpsLineType)) {
      if (save) {
        const r = slutGpsRing(gpsPathRef.current, scale);
        if (!r.ok) visaBesked(`${r.skal} – inget sparat`);
        else {
          saveToHistory([...markers]);
          const zt = ytaTypAv(gpsLineType);
          if (zt) {
            setMarkers(prev => [...prev, nyZon(Date.now(), zt, r.ring, { gpsRecorded: true })]);
          } else {
            nyttOmrade = nyGransOmrade(Date.now(), numreringRef.current.nastaGransNr, r.ring, { gpsRecorded: true });
            setMarkers((prev: any[]) => [...prev, nyttOmrade]);
            saveMarkerToDb(nyttOmrade);
          }
        }
      }
    } else if (save && gpsPathRef.current.length > 1 && gpsLineType) {
      saveToHistory([...markers]);
      const newLine = nyLinje(Date.now(), gpsLineType, [...gpsPathRef.current], { gpsRecorded: true, farg: gpsFargRef.current });
      setMarkers(prev => [...prev, newLine]);
    }

    // Uppdatera GPS-spår i Supabase
    const trackId = activeGpsTrackIdRef.current;
    if (trackId) {
      if (save && trackingPathRef.current.length > 0) {
        supabase.from('gps_tracks').update({
          points: trackingPathRef.current,
          status: 'completed',
          completed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }).eq('track_id', trackId).then(({ error }) => {
          if (error) console.error('[GPS] Slutför spår fel:', error);
        });
      } else {
        // Ingen data sparad — ta bort spåret
        supabase.from('gps_tracks').delete().eq('track_id', trackId).then(({ error }) => {
          if (error) console.error('[GPS] Ta bort spår fel:', error);
        });
      }
      activeGpsTrackIdRef.current = null;
    }
    trackingPathRef.current = [];
    lastGpsTrackSaveCountRef.current = 0;

    // Nollställ linjespårning men BEHÅLL GPS-visning
    setGpsLineType(null);
    gpsLineTypeRef.current = null;
    gpsFargRef.current = null;
    setGpsPath([]);
    gpsPathRef.current = [];
    lastAcceptedGpsRef.current = null;
    setGpsStartPos(null);
    setGpsPaused(false);
    gpsPausedRef.current = false;

    // Stäng av stickvägsmode och översikt
    setStickvagMode(false);
    setStickvagOversikt(false);
    setMatVagId(null);
    setAutoRefId(null);

    if (nyttOmrade) oppnaGranskort(nyttOmrade);   // samma yt-kort som när ett område ritas för hand

    // OBS: Vi stänger INTE av isTracking eller watchIdRef - GPS fortsätter visa position
  };
  
  // Spara väg och visa popup för att välja nästa färg
  const saveAndShowPopup = () => {
    const currentLineType = gpsLineType || gpsLineTypeRef.current;
    if (!gpsPausedRef.current) gpsPathRef.current = avslutaMedPosition(gpsPathRef.current, farskGps(), 0.5 / scale);   // ända fram till där man står (lib/gpsSparLinje)

    if (gpsPathRef.current.length > 1 && currentLineType) {
      saveToHistory([...markers]);
      const newLine = nyLinje(Date.now(), currentLineType, [...gpsPathRef.current], { gpsRecorded: true, farg: gpsFargRef.current });
      setMarkers(prev => [...prev, newLine]);
      const lineType = lineTypes.find(t => t.id === currentLineType);
      setSavedVagColor(lineType?.color || '#fff');

      // (Auto-referensen tar närmaste när nästa väg startas — ingen manuell seed.)
    }

    // Slutför GPS-spår i Supabase och förbered för nästa
    const trackId = activeGpsTrackIdRef.current;
    if (trackId && trackingPathRef.current.length > 0) {
      supabase.from('gps_tracks').update({
        points: trackingPathRef.current,
        status: 'completed',
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq('track_id', trackId).then(({ error }) => {
        if (error) console.error('[GPS] Slutför segment fel:', error);
      });
    } else if (trackId) {
      supabase.from('gps_tracks').delete().eq('track_id', trackId);
    }
    activeGpsTrackIdRef.current = null;
    trackingPathRef.current = [];
    lastGpsTrackSaveCountRef.current = 0;

    // Nollställ spårning MEN BEHÅLL GPS-position
    setGpsLineType(null);
    gpsLineTypeRef.current = null;
    setGpsPath([]);
    gpsPathRef.current = [];
    // VIKTIGT: Behåll gpsStartPos och gpsMapPosition så positionen inte hoppar
    setGpsPaused(false);
    gpsPausedRef.current = false;

    // Håll stickvagMode aktiv. Ingen helskärm: kort bekräftelse + färgrutor i botten.
    setStickvagMode(true);
    setSparadToast(true);
    setVisaFargval(true);
  };

  // Fortsätt snitslande med vald färg
  // Bekräftelsen försvinner själv — föraren ska inte behöva kvittera något mitt i arbetet.
  useEffect(() => {
    if (!sparadToast) return;
    const t = setTimeout(() => setSparadToast(false), 2500);
    return () => clearTimeout(t);
  }, [sparadToast]);

  // Ett tryck på en färg = igång (stickväg). Ersätter det gamla 3-stegsflödet
  // (färgsida → typval → "Starta GPS-spårning"). Backväg är en egenskap på vägen (kortet), ingen typ att välja här.
  const startaSnitsling = (colorId: string) => {
    const colorMap: Record<string, string> = { rod: 'Red', gul: 'Yellow', bla: 'Blue' };
    const eng = colorMap[colorId] || 'Red';
    const lineId = `sideRoad${eng}`;
    setLastUsedColorId(colorId);
    startGpsTracking(lineId);
    setStickvagMode(true);
    setMatVagId(null);
    setAutoRefId(null);
    setVisaFargval(false);
    setSparadToast(false);
    setMenuOpen(false);
    setMenuHeight(0);
    setActiveCategory(null);
  };

  const continueWithColor = (colorId: string) => {
    const colorMap: Record<string, string> = {
      'rod': 'sideRoadRed',
      'gul': 'sideRoadYellow',
      'bla': 'sideRoadBlue',
    };
    setLastUsedColorId(colorId); // Spara senast använda färgen
    setVisaFargval(false);
    setSparadToast(false);
    startGpsTracking(colorMap[colorId] || 'sideRoadRed');
    setStickvagMode(true);
    // Auto-referensen tar närmaste när nästa väg börjar spelas in.
  };
  
  const toggleGpsPause = () => {
    const newPaused = !gpsPaused;
    setGpsPaused(newPaused);
    gpsPausedRef.current = newPaused;
    
    // När vi återupptar, sätt nuvarande position som ny startpunkt för fortsättningen
    if (!newPaused && gpsPathRef.current.length > 0) {
      // Lägg till nuvarande position som ny punkt (hoppar över var vi var under pausen)
      const currentPos = gpsMapPositionRef.current;
      const newPath = [...gpsPathRef.current, currentPos];
      gpsPathRef.current = newPath;
      setGpsPath(newPath);
    }
  };
  
  const toggleTracking = () => {
    if (isTracking) {
      // Stoppa GPS helt
      if (watchIdRef.current) {
        watchIdRef.current.stop();
        watchIdRef.current = null;
      }
      setIsTracking(false);
      senasteGpsRef.current = null;
      setGpsLineType(null);
      gpsLineTypeRef.current = null;
      setGpsPath([]);
      gpsPathRef.current = [];
      gpsHistoryRef.current = [];
      setGpsStartPos(null);
      setTrackingPath([]);
      setHeaderExpanded(false);
      setGpsPaused(false);
      gpsPausedRef.current = false;
    } else {
      // Starta GPS-visning (utan linjespårning) via GPS-KÄLLAN (delad hub, aldrig geolocation direkt)
      {
        setIsTracking(true);
        setGpsStartPos(null); // Återställ så första positionen blir startpunkt
        gpsHistoryRef.current = [];

        watchIdRef.current = startaGpsKalla(
          (fix: GpsFix) => {
            if (!fix.giltig || fix.lat == null || fix.lng == null) return;
            const pos: any = { coords: { latitude: fix.lat, longitude: fix.lng, accuracy: fix.noggrannhetM != null ? fix.noggrannhetM : (fix.hdop != null ? fix.hdop * 5 : 99), speed: fix.fart != null ? fix.fart / 3.6 : null, heading: fix.kurs }, timestamp: fix.tid };
            const newPos = { lat: pos.coords.latitude, lon: pos.coords.longitude };
            const accuracy = pos.coords.accuracy;

            // ALLTID uppdatera gpsPosition (för proximity/varningssystemet)
            gps.satt({ pos: testlageAktivRef.current ? undefined : newPos, noggrannhet: accuracy });   // testläget: positionen flyttas för hand (Flytta mig hit)

            const isAccurate = accuracy <= 15;
            if (!isAccurate) return;

            setTrackingPath(prev => [...prev, newPos]);

            // Uppdatera kartposition
            setGpsStartPos(prev => {
              if (!prev) {
                // Första punkten - beräkna SVG-koordinater från lat/lon
                const svgPos = latLonToSvg(newPos.lat, newPos.lon);
                gpsMapPositionRef.current = svgPos;
                setGpsMapPosition(svgPos);
                lastConfirmedPosRef.current = svgPos;
                gpsHistoryRef.current = [svgPos];
                senasteGpsRef.current = { lat: newPos.lat, lon: newPos.lon, x: svgPos.x, y: svgPos.y, ts: Date.now() };
                return { 
                  lat: newPos.lat, 
                  lon: newPos.lon, 
                  x: svgPos.x, 
                  y: svgPos.y 
                };
              }
              
              // Beräkna ny kartposition
              const rawMapPos = gpsToMap(newPos.lat, newPos.lon, prev.lat, prev.lon, prev.x, prev.y);
              
              // Kort medel (lib/gpsSparLinje regel 2), samma som Spåra med GPS.
              senasteGpsRef.current = { lat: newPos.lat, lon: newPos.lon, x: rawMapPos.x, y: rawMapPos.y, ts: Date.now() };
              const medel = medelAvSenaste(gpsHistoryRef.current, rawMapPos);
              gpsHistoryRef.current = medel.historik;
              const smoothedPos = medel.medel;
              
              // Kolla avstånd från senast bekräftade position
              const distFromConfirmed = Math.sqrt(
                Math.pow(smoothedPos.x - lastConfirmedPosRef.current.x, 2) + 
                Math.pow(smoothedPos.y - lastConfirmedPosRef.current.y, 2)
              );
              
              const minPixelMove = 2 / scale; // 2 meter
              
              if (distFromConfirmed > minPixelMove) {
                lastConfirmedPosRef.current = smoothedPos;
                gpsMapPositionRef.current = smoothedPos;
                setGpsMapPosition(smoothedPos);
                
                // Lägg till punkt i linjespårning om aktiv
                if (gpsLineTypeRef.current && !gpsPausedRef.current) {
                  const currentPath = gpsPathRef.current;
                  if (currentPath.length === 0) {
                    gpsPathRef.current = [smoothedPos];
                    setGpsPath([smoothedPos]);
                  } else {
                    const lastPoint = currentPath[currentPath.length - 1];
                    const distForLine = Math.sqrt(
                      Math.pow(smoothedPos.x - lastPoint.x, 2) + 
                      Math.pow(smoothedPos.y - lastPoint.y, 2)
                    );
                    const minLinePixels = 2 / scale; // 2 meter
                    if (distForLine > minLinePixels) {
                      const newPath = [...currentPath, smoothedPos];
                      gpsPathRef.current = newPath;
                      setGpsPath(newPath);
                    }
                  }
                }
              }
              
              return prev;
            });
          },
          { highAccuracy: true }
        );
      }
    }
  };

  // === MARKERING HANTERING ===
  const {
    saveToHistory, medKommentarFraga, raderaMedKommentar, raderaOchFlytta, flyttaKommentar, deleteMarker, raderaJusterade, visaBorttagen, angraBorttagen,
    foraldralosa, foraldralosOppen, setForaldralosOppen, foraldralosLogg, aterstallForaldralos, taBortForaldralos, raderaKommentarFraga, setRaderaKommentarFraga,
  } = useMarkeringHantering({
    markers, setMarkers, markersRef, setHistory, history, setShowUndo, undoTimeoutRef, valtObjekt, kk, anteckningarRef, currentMedarbetare, isAdminRiktig,
    visaHornKvitto, markersLoaded, markeringarLaddarInte, markersUppdateradAt, setMarkerMenuOpen, deleteMarkerFromDb, saveMarkerToDb, raderaYtaData, stangTraktKort,
    traktdelDelarRef, svgToLatLon, latLonToSvg, borttagenKvitto, setBorttagenKvitto, borttagenTimerRef,
  });

  // === Document-level event listeners for marker drag and arrow rotation ===
  useEffect(() => {
    if (!draggingMarker && !rotatingArrow) return;

    const onMove = (e: MouseEvent | TouchEvent) => {
      const map = mapInstanceRef.current;
      if (!map) return;
      const clientX = 'touches' in e ? (e as TouchEvent).touches[0].clientX : (e as MouseEvent).clientX;
      const clientY = 'touches' in e ? (e as TouchEvent).touches[0].clientY : (e as MouseEvent).clientY;

      if (draggingMarkerRef.current) {
        const dx = Math.abs(clientX - dragStartRef.current.x);
        const dy = Math.abs(clientY - dragStartRef.current.y);
        if (dx > 5 || dy > 5) {
          if (!hasMovedRef.current) {
            saveToHistory([...markers]);
            hasMovedRef.current = true;
            setHasMoved(true);
          }
          const mapRect = map.getCanvas().getBoundingClientRect();
          const lngLat = map.unproject([clientX - mapRect.left, clientY - mapRect.top]);
          const svgPos = latLonToSvg(lngLat.lat, lngLat.lng);
          setMarkers((prev: any[]) => prev.map(m =>
            m.id === draggingMarkerRef.current ? { ...m, x: svgPos.x, y: svgPos.y } : m
          ));
        }
      }

      if (rotatingArrowRef.current) {
        const rc = rotationCenterRef.current;
        const screenPos = svgToScreen(rc.x, rc.y);
        if (screenPos) {
          const dxr = clientX - screenPos.x;
          const dyr = clientY - screenPos.y;
          let angle = Math.atan2(dxr, -dyr) * (180 / Math.PI);
          if (angle < 0) angle += 360;
          angle = Math.round(angle / 15) * 15;
          setMarkers((prev: any[]) => prev.map(m =>
            m.id === rotatingArrowRef.current ? { ...m, rotation: angle } : m
          ));
        }
      }
    };

    const onUp = () => {
      if (draggingMarkerRef.current) {
        const markerId = draggingMarkerRef.current;
        const moved = hasMovedRef.current;
        setDraggingMarker(null);
        draggingMarkerRef.current = null;
        setHasMoved(false);
        hasMovedRef.current = false;
        if (!moved) {
          justEndedDrag.current = true;
          setMarkerMenuOpen(markerId);
          setTimeout(() => { justEndedDrag.current = false; }, 100);
        } else if (navigator.vibrate) {
          navigator.vibrate([20, 50, 20]);
        }
      }
      if (rotatingArrowRef.current) {
        setRotatingArrow(null);
        rotatingArrowRef.current = null;
      }
    };

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onUp);

    return () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onUp);
    };
  }, [draggingMarker, rotatingArrow]); // eslint-disable-line react-hooks/exhaustive-deps

  // Hantera foto från kamera
  // Ett taget foto sparas LOKALT och beständigt direkt (lib/markeringFotoKo) och visas på markeringen genast; kön laddar upp det i bakgrunden när
  // nätet finns, och sätter photoPath när det är uppe (lyssnaren nedan). Aldrig "ta om bilden" för att nätet saknas — och aldrig base64 in i data.
  const handlePhotoCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const markerId = pendingPhotoMarkerId;
    const objektId = valtObjekt?.id;
    // Reset input så man kan ta samma bild igen (File-objektet vi håller påverkas inte)
    e.target.value = '';
    if (!file || !markerId || !objektId) return;
    try {
      const blob = await komprimeraMarkeringFoto(file);
      await laggFotoIKo(String(objektId), String(markerId), blob);
      // Fotografen och tiden skrivs in i markeringen (nya foton); bara fotografen eller admin byter fotot sedan.
      setMarkers((prev: any[]) => prev.map((m: any) => (String(m.id) === String(markerId) ? { ...m, photoAv: currentMedarbetare?.id ?? undefined, photoAvNamn: currentMedarbetare?.namn ?? undefined, photoTaget: new Date().toISOString() } : m)));
      // Objektet kan ha bytts under komprimeringen → rör inte en annan trakts meny.
      if (markersObjektIdRef.current !== objektId) return;
      // Öppna menyn igen för samma markör: fotot syns (lokalt) direkt.
      setMarkerMenuOpen(markerId);
    } catch (err: any) {
      console.error('Foto-sparning fel:', err);
      visaBesked('Fotot kunde inte sparas på enheten: ' + (err?.message || 'okänt fel') + '. Ta om bilden.');
    } finally {
      setPendingPhotoMarkerId(null);
    }
  };

  // Foton som väntar på uppladdning på den här enheten (nycklar `objekt/markering`) — styr väntar-ikonen och visar fotot lokalt.
  const [fotoVantar, setFotoVantar] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    let avbruten = false;
    const las = () => { vantandeFotoNycklar().then((n) => { if (!avbruten) setFotoVantar((prev) => (prev.size === n.size && Array.from(n).every((k) => prev.has(k)) ? prev : n)); }).catch(() => {}); };
    las();
    const av = prenumereraFotoKo(las);
    return () => { avbruten = true; av(); };
  }, []);
  const lokalFotoFor = (m: { id: string | number }) => {
    const oid = valtObjekt?.id;
    return oid && fotoVantar.has(fotoNyckel(oid, m.id)) ? { objektId: String(oid), markerId: String(m.id) } : null;
  };
  // FOTONA I LARMKORTET (stora kartan och minifönstret): SAMMA foton som kartkortet visar vid tryck på symbolen — markeringens foto, eller objektets `objekt_yta_media`
  // för Vidas objekt. Ingen ny lagring; larmets id leder till rätt källa.
  const larmFotonFor = (id: string | null | undefined): LarmFoto[] => {
    if (!id) return [];
    if (id.startsWith('vida:')) {
      const nyckel = vidaNyckelLarm[Number(id.split(':').pop())];
      return (nyckel ? ytaMedia[nyckel] || [] : []).filter((mm) => mm.typ === 'foto')
        .map((mm) => ({ id: mm.id, visa: (stil, onOpen) => <img src={mm.url} alt="Foto" onClick={() => onOpen(mm.url)} style={stil} /> }));
    }
    const m: any = (markers as any[]).find((x) => String(x.id) === id);
    if (!m || !(harFoto(m) || lokalFotoFor(m))) return [];
    return [{ id: `foto-${id}`, visa: (stil, onOpen) => (
      <MarkeringFoto lokal={lokalFotoFor(m)} photoPath={m.photoPath} photoData={m.photoData} photoTs={m.photoTs} onOpen={(src) => onOpen(src)} style={stil} />
    ) }];
  };
  // Fotot kom upp: sätt photoPath i minnet (synken skriver raden). Är markeringen i ett annat objekt eller inte inläst patchar kön raden direkt.
  useEffect(() => {
    const h = (ev: Event) => {
      const d = (ev as CustomEvent<FotoUppeDetail>).detail;
      if (!d || markersObjektIdRef.current !== d.objektId) return;
      // Fotot kom upp medan markeringen väntar på Ångra: Ångra ska ge tillbaka den MED fotot (photoPath), annars tappas filen
      setBorttagenKvitto((b) => (b ? { ...b, marker: medUppladdatFoto(b.marker, d) } : b));
      setMarkers((prev) => {
        const behover = (m: any) => String(m.id) === d.markerId && (m.photoPath !== d.sokvag || m.photoTs !== d.skapad || m.photoData);
        return prev.some(behover) ? prev.map((m: any) => (behover(m) ? { ...m, photoPath: d.sokvag, photoTs: d.skapad, photoData: undefined } : m)) : prev;
      });
    };
    window.addEventListener(FOTO_UPPE_EVENT, h);
    return () => window.removeEventListener(FOTO_UPPE_EVENT, h);
  }, []);

  // === KARTA INTERAKTION ===
  // Avsluta en ritning (linje/yta sparas som markering, ritläget nollställs): lib/karta/ritning, golden-testat. Sidan äger tillståndet och skickar in det.
  const { finishLineFromCoords, finishZoneFromCoords, finishLine, finishZone } = skapaRitAvslut({
    drawType, drawFarg, zoneType, gallringTradslag, currentDrawCoords, currentPath, markers, latLonToSvg, saveToHistory, setMarkers, clearDrawingPreview,
    setCurrentDrawCoords, setCurrentPath, setIsDrawMode, setDrawType, setIsDrawing, setDrawPaused, setIsZoneMode, setZoneType, setGallringTradslag,
  });

  // Dra-för-att-rita med offset
  const drawOffset = 0; // Ritas direkt där fingret är
  const [drawCursor, setDrawCursor] = useState<Point | null>(null); // Visar var linjen ritas
  
  // ↩ ångrar SENASTE HANDLINGEN medan man ritar: ett tryck = en punkt, ett frihandsdrag = hela draget (inte ett fast antal punkter)
  const undoLastSegment = () => {
    if (ritaHistoria.length === 0) return;
    setCurrentDrawCoords(ritaHistoria[ritaHistoria.length - 1]);
    setRitaHistoria(ritaHistoria.slice(0, -1));
  };

  const cancelDrawing = () => {
    clearDrawingPreview();
    setCurrentPath([]);
    setCurrentDrawCoords([]);
    setIsDrawMode(false);
    setIsZoneMode(false);
    setDrawType(null);
    setZoneType(null);
    setIsDrawing(false);
    setDrawPaused(false);
    setDrawCursor(null);
    // Avbruten "Redigera hörn" → återställ det dolda originalet oförändrat (ingen radering skedde).
    if (redigeraGransRef.current) avslutaHornEdit(false);
  };

  // === RENDER HELPERS ===
  
  // Beräkna längd på en path (i meter)
  const calculateLength = (path: Point[] | null | undefined) => {
    if (!path || path.length < 2) return 0;
    let length = 0;
    for (let i = 1; i < path.length; i++) {
      const dx = path[i].x - path[i-1].x;
      const dy = path[i].y - path[i-1].y;
      length += Math.sqrt(dx * dx + dy * dy);
    }
    return length * scale;
  };
  
  // Beräkna area på en polygon (i m²)
  const calculateArea = (path: Point[] | null | undefined) => {
    if (!path || path.length < 3) return 0;
    let area = 0;
    for (let i = 0; i < path.length; i++) {
      const j = (i + 1) % path.length;
      area += path[i].x * path[j].y;
      area -= path[j].x * path[i].y;
    }
    return Math.abs(area / 2) * scale * scale;
  };
  
  // Formatera längd (m eller km) / area (m² eller ha) — flyttat oförändrat till lib/geoMat (delas med körvyns mätpanel)
  const formatLength = geoFormatLength;
  const formatArea = geoFormatArea;

  // === GEO-MÄTNING (riktiga meter, ej pixlar) ===
  // Mätverktyget räknar i lng/lat via haversine (avstånd) och sfärisk excess (yta),
  // så siffran STÄMMER oavsett pan/zoom — till skillnad från de gamla pixel-baserade
  // calculateLength/calculateArea (samma buggfamilj som origo-buggen). WGS84-sfär.
  const pathMeters = geoPathMeters;
  // Sfärisk polygon-area i m² (samma formel som @turf/area). Ringen sluts implicit.
  const ringAreaM2 = geoRingAreaM2;

  // ═══ PLUSRADEN, PLACERING, MÄT/RITA, PRICKAR, KVITTO — kopplingen (state-blocket ovan, reglerna i lib/) ═══════════════════════
  const smalSkarm = screenSize.width < 640;
  const visaKvitto = (text: string, ton: 'ok' | 'fel', markerId?: number) => {
    if (korvyKvittoTimerRef.current) clearTimeout(korvyKvittoTimerRef.current);
    setKorvyKvitto({ text, ton, markerId });
    korvyKvittoTimerRef.current = setTimeout(() => { setKorvyKvitto(null); korvyKvittoTimerRef.current = null; }, ton === 'ok' ? KVITTO_MS : 3500);
  };
  const symbolNamn = (typ: string): string => markerTypes.find((m) => m.id === typ)?.name || typ;
  // MASKINERNA PÅ KARTAN (Martin 2026-11-05): en prick per maskin där den senast hördes, i alla lägen. Den egna maskinen har redan sin prick.
  // Tryck på pricken = en rad nertill i 4 s: "Giant · Bondeskog AU 2026" (lib/maskinerNu).
  const [maskinInfo, setMaskinInfo] = useState<string | null>(null);
  const maskinInfoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visaMaskinInfo = useCallback((text: string) => {
    if (maskinInfoTimerRef.current) clearTimeout(maskinInfoTimerRef.current);
    setMaskinInfo(text);
    maskinInfoTimerRef.current = setTimeout(() => { setMaskinInfo(null); maskinInfoTimerRef.current = null; }, 4000);
  }, []);
  useMaskinerNu({ map: mapLibreReady ? mapInstanceRef.current : null, aktiv: true, utan: testlage?.maskinId ?? enhetMaskinId ?? null, onTryck: visaMaskinInfo });


  // Vägkontroll för ett nysatt avlägg — samma anrop och samma resultatbehandling som planeringens egen utsättning av avlägg
  const startaAvlaggVagkontroll = (markerId: number, lat: number, lon: number) => {
    checkRoadSafety(lat, lon).then((result: any) => {
      const gt = generelltTillstand;
      const maxspeed = result.nearestRoad?.maxspeed;
      const isAllman = result.roadCategory === 'allman' || result.roadCategory === 'kan_vara_allman';
      if (isAllman && maxspeed && maxspeed > 80) {
        result.requiresSpecialPermit = true;
      } else if (isAllman && gt && gt.lan && gt.giltigtTom && new Date(gt.giltigtTom) >= new Date()) {
        result.tillstand = 'beviljat';
        result.generelltTillstandApplied = true;
      }
      setMarkers((prev: any[]) => prev.map((m) => (m.id === markerId ? { ...m, roadCheck: result } : m)));
    }).catch(() => {
      setMarkers((prev: any[]) => prev.map((m) => (m.id === markerId ? { ...m, roadCheck: { status: 'error', tillstand: 'ej_sokt', message: 'Kunde inte hämta vägdata' } } : m)));
    });
  };

  // Plusradens fasta platser + användning (sparas per maskin; testläget rör inte datorns localStorage)
  const uppdateraPlusRad = (fn: (s: PlusRadState) => PlusRadState) => {
    const ny = fn(plusRadRef.current);
    plusRadRef.current = ny;
    setPlusRadState(ny);
    if (!testlageAktivRef.current) sparaPlusRad(enhetMaskinId, ny);
  };
  const noteraPlus = (post: PlusPost) => uppdateraPlusRad((s) => noteraAnvandning(s, post));

  // ── PLACERING: EN väg för räknarna i pillen, "Vid maskinen", långtryck på kartan och tryck på kartan (useSymbolPlacering, flyttad ordagrant — steg 4K-1) ──
  const { roseSatta, angraRose, placeraSymbol } = useSymbolPlacering({
    selectedSymbol, setSelectedSymbol, setMarkers, markers, markersRef, deleteMarkerFromDb, saveToHistory, latLonToSvg, svgToLatLon, korvyActive, klarGaller, visaKvitto, symbolNamn,
    korvyEgnaMarkorRef, startaAvlaggVagkontroll, klarHook, klarFalt, setInfoMarkagareVed, setKlarStartMedVed, setInfoStartVy, setTraktOversiktOpen, setAntalPrompt, setKodPrompt,
    objektListaVal, setRecentSymbols, klarAterAvlagg, setKlarAterAvlagg, noteraPlus, placeraSymbolRef,
  });

  // ═══ SKOTARLÄGE: lassrapportering i appen (lib/skotarLass, lib/hooks/useSkotarLass) ═══════════════════════════════════════════════════
  // Bara skotare, bara med vald maskin. MASKINEN är enhetens (enhetMaskinId, samma som hyttspåret) och ROLLEN kommer ur maskinregistret
  // (oppnaKorvyPa(obj, enhetRoll) → korvyForceRoll) — föraren väljer aldrig något. I testläget (admin: /maskin?som=<maskin_id>) är enhetMaskinId den visade maskinen;
  // där är lassen en torrkörning (bara minne, inget skickas). Skördarvyn och planeringen rörs inte: allt nedan är av när skotarLassAktiv är falskt.
  const skotarMaskinId = skotarKorvy ? hyttsparMaskinId(enhetMaskinId, 'skotare', null) : null;
  const skotarLassAktiv = skotarKorvy && !!valtObjekt?.id && !!skotarMaskinId;
  const skotarEgnaAvlagg = useMemo(() => (skotarLassAktiv
    ? (markers as any[]).filter((m) => m.isMarker && m.type === 'landing' && harXY(m)).map((m) => { const ll = svgToLatLon(m.x, m.y); return { id: String(m.id), lat: ll.lat, lng: ll.lon, nummer: m.avlaggNummer ?? null, viaLossaHar: !!m.skapadViaLossaHar }; })
    : []),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [skotarLassAktiv, markers, mapCenter.lat, mapCenter.lng, scale]);
  // Skördarens körspår som linjer (cachade på källans identitet) för tid per väg. Id:n är `k<n>` (före 2026-11-23 `s<n>` = stråkbit): nyckeln skiljer de två räknesätten åt i sparade lass.
  const skotarVagCacheRef = useRef<{ kalla: any[]; linjer: VagLinje[] }>({ kalla: [], linjer: [] });
  const skotarHamtaVagar = (): VagLinje[] => {
    const kalla = andrasFeaturesRef.current;
    if (skotarVagCacheRef.current.kalla !== kalla) {
      skotarVagCacheRef.current = {
        kalla,
        linjer: kalla.map((f: any, i: number) => ({ vag: `k${i}`, linje: ((f?.geometry?.coordinates ?? []) as [number, number][]).map(([lng, lat]) => ({ lat, lng })) })).filter((v: VagLinje) => v.linje.length > 1),
      };
    }
    return skotarVagCacheRef.current.linjer;
  };
  // "Nytt avlägg här?" → Ja: ett eget avlägg på platsen, synligt för alla direkt (vanlig markering via markeringssynken), med sitt löpnummer.
  const skotarSkapaAvlagg = (lat: number, lon: number, nummer: string, via?: 'lossa_har'): string | null => {
    if (testlageAktivRef.current) return null;   // torrkörningen skapar aldrig en riktig markering (markeringssynken skulle skriva den)
    const { x, y } = latLonToSvg(lat, lon);
    const id = Date.now();
    const m: any = nyMarkering('landing', id, x, y);
    m.avlaggNummer = nummer;
    if (via === 'lossa_har') m.skapadViaLossaHar = true;   // bara dessa flyttas mot snittet av lossningarna (lib/skotarLass/lossaHar); Vidas, planerarens och handsatta flyttas aldrig
    m.roadCheck = { status: 'loading', tillstand: 'ej_sokt' };
    setMarkers((prev: any[]) => [...prev, m]);
    korvyEgnaMarkorRef.current.add(String(id));
    startaAvlaggVagkontroll(id, lat, lon);
    return String(id);
  };
  // Ett avlägg som skapats via Lossa här flyttas mot snittet av lossningarna (≥ 3 bekräftade lass). Dubbelspärr: bara en markering med skapadViaLossaHar rörs.
  const skotarFlyttaAvlagg = (markerId: string, lat: number, lon: number) => {
    if (testlageAktivRef.current) return;
    const { x, y } = latLonToSvg(lat, lon);
    setMarkers((prev: any[]) => prev.map((m) => (m.isMarker && m.type === 'landing' && m.skapadViaLossaHar && String(m.id) === markerId ? { ...m, x, y } : m)));
    startaAvlaggVagkontroll(Number(markerId), lat, lon);
  };
  const skotarLass = useSkotarLass({
    aktiv: skotarLassAktiv,
    torr: !!testlage,
    objekt: valtObjekt ? { id: valtObjekt.id, vo: valtObjekt.vo_nummer ? String(valtObjekt.vo_nummer) : null, namn: valtObjekt.namn } : null,
    maskinId: skotarMaskinId,
    medarbetareId: currentMedarbetare?.id ?? null,
    gps,
    vida: klarVidaPunkter,
    egna: skotarEgnaAvlagg,
    hamtaVagar: skotarHamtaVagar,
    skapaEgetAvlagg: (lat, lng, nummer, via) => skotarSkapaAvlagg(lat, lng, nummer, via),
    flyttaEgetAvlagg: skotarFlyttaAvlagg,
    omlasning: skordarKopplingNr,
  });

  // HÖGARNA I SKOTARLÄGET (Martin 2026-11-01, lib/skotarHogarKvar): en ljus prick per hög, större = mer kvar. Det de registrerade lassen tog
  // (stoppen i lassets spår, kranens räckvidd, samma sortiment) räknas bort, och en hög som tömts tonar bort på ~0,65 s. + › Lager › Produktionshögar
  // väljer Alla sortiment eller ett (prickarna får då sin färg). Planeringsvyn och skördarens körvy ritar tårtorna som förut.
  // Planeringsvyn: alla skotares lass på objektet (bara läsning) så att prickarna visar samma sak som i skotarläget.
  const prickLage = skotarKorvy || !korvyActive;
  const [planLass, setPlanLass] = useState<Lass[]>([]);
  useEffect(() => {
    if (korvyActive || !hogarPa || !valtObjekt?.id) { setPlanLass([]); return; }
    let avbruten = false;
    // Läser servern direkt — rör aldrig förarens lokala kö. Läsfel = inga lass räknas bort (högarna visas som skördade), aldrig en gissning.
    lasLassServer(valtObjekt.id).then((r) => { if (avbruten) return; if (!r) console.error('[Högar] lassen kunde inte läsas'); setPlanLass(r ?? []); });
    return () => { avbruten = true; };
  }, [korvyActive, hogarPa, valtObjekt?.id, hogarVersion]);
  const hogLass = skotarKorvy ? skotarLass.lass : planLass;
  // FÖRARENS MARKERINGAR (Martin 2026-11-01): tryck på en hög → Tagen / Ligger kvar; + › Rita & mät › Markera skotat → dra ett brett streck över
  // högarna som är tagna. Sparas i skotar_hog_markering och går före appens uträkning (lib/skotarHogarKvar medMarkeringar). Saknas tabellen gäller det gamla.
  const hogMark = useHogMarkeringar({
    objektId: prickLage && hogarPa ? valtObjekt?.id : null,
    minId: currentMedarbetare?.id ?? null,
    maskinId: skotarKorvy ? skotarMaskinId : null,
    torr: !!testlage,
  });
  const hogMarkGrupp: HogMarkGrupp | null = hogVisa === 'alla' ? null : hogVisa;
  const hogKanMarkera = prickLage && hogarPa && hogMark.tillganglig && (!!testlage || !!currentMedarbetare?.id);
  const [hogValt, setHogValt] = useState<{ lng: number; lat: number } | null>(null);
  // Läget "Högar i ett område": tryck ut hörnen runt ett område och se vad som ligger där (sortiment och m³). Måla med fingret är borttaget (Martin 2026-11-01).
  const [hogLage, setHogLage] = useState<null | 'runt'>(null);
  const hogStreck = hogLage !== null;
  const setHogStreck = (pa: boolean) => setHogLage(pa ? 'runt' : null);
  const [hogRing, setHogRing] = useState<[number, number][]>([]);
  const [hogRingKlar, setHogRingKlar] = useState(false);
  // Områdeskortets ibockade sortiment — nollas varje gång ett nytt område ritas.
  const [hogOmradeValda, setHogOmradeValda] = useState<ReadonlySet<HogGrupp>>(() => new Set());
  useEffect(() => { setHogOmradeValda(new Set()); }, [hogRingKlar, hogLage]);
  const [hogMarkKvitto, setHogMarkKvitto] = useState<{ text: string; id: string } | null>(null);
  const hogMarkKvittoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visaHogMarkKvitto = (text: string, id: string) => {
    if (hogMarkKvittoTimer.current) clearTimeout(hogMarkKvittoTimer.current);
    setHogMarkKvitto({ text, id });
    hogMarkKvittoTimer.current = setTimeout(() => { setHogMarkKvitto(null); hogMarkKvittoTimer.current = null; }, 5000);
  };
  // Hög-trycket i klickhanteraren (registrerad en gång) läser det här: true = kortet öppnades och trycket är hanterat.
  hogKortRef.current = (c: [number, number]) => {
    if (!hogKanMarkera || hogStreck) return false;
    setHogValt({ lng: c[0], lat: c[1] });
    return true;
  };
  useEffect(() => { if (!hogKanMarkera) setHogValt(null); }, [hogKanMarkera]);
  useEffect(() => { if (!(prickLage && hogarPa)) setHogLage(null); }, [prickLage, hogarPa]);
  useEffect(() => { setHogValt(null); setHogStreck(false); setHogMarkKvitto(null); }, [valtObjekt?.id]);
  const hogMarkera = (typ: 'tagen' | 'kvar') => {
    if (!hogValt) return;
    const id = hogMark.lagg({ typ, geometri: { type: 'Point', coordinates: [hogValt.lng, hogValt.lat] }, bredd_m: STRECK_BREDD_M, grupp: hogMarkGrupp });
    setHogValt(null);
    if (!id) { visaHogMarkKvitto('Kunde inte spara markeringen', ''); return; }
    visaHogMarkKvitto(typ === 'tagen' ? 'Högen markerad som tagen' : 'Högen ligger kvar', id);
  };
  const hogRingStartRef = useRef<[number, number] | null>(null);
  useEffect(() => { const st = hogRingStartRef.current; hogRingStartRef.current = null; setHogRing(hogLage && st ? [st] : []); setHogRingKlar(false); }, [hogLage]);
  // Håll fingret i skotarläget (prickarna syns): första hörnet där fingret är. Planeringsvyn behåller symboldockan.
  langtryckOmradeRef.current = (p) => {
    if (!(skotarKorvy && prickLage && hogarPa) || hogStreck) return false;
    setHogValt(null);
    hogRingStartRef.current = [p.lng, p.lat];
    setHogLage('runt');
    return true;
  };
  // Rita runt: ett tryck = ett hörn (ett tryck = exakt en punkt), tryck på första hörnet stänger ytan. Märkt tillatIRitlage: det enda som tar trycken i läget.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || hogLage !== 'runt' || hogRingKlar) return;
    try { map.easeTo({ pitch: 0, duration: 300 }); } catch { /* */ }
    let forra: { x: number; y: number; t: number } | null = null;
    const onClick = tillatIRitlage((e: any) => {
      if (langtryckNereRef.current || Date.now() < langtryckSlukTillRef.current) return;   // lyftet efter långtrycket som startade läget är inget hörn
      const nytt = { x: e.point.x, y: e.point.y, t: Date.now() };
      if (forra && Math.hypot(nytt.x - forra.x, nytt.y - forra.y) < 4 && nytt.t - forra.t < 800) return;
      forra = nytt;
      const ll: [number, number] = [e.lngLat.lng, e.lngLat.lat];
      setHogRing((r) => {
        if (r.length >= 3) {
          const p0 = map.project(r[0]);
          if (Math.hypot(p0.x - e.point.x, p0.y - e.point.y) <= 28) { setHogRingKlar(true); return r; }
        }
        return [...r, ll];
      });
    });
    map.on('click', onClick);
    return () => { map.off('click', onClick); };
  }, [hogLage, hogRingKlar, mapLibreReady]);
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const r = hogRing;
    const fs: any[] = [];
    if (r.length >= 3) fs.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...r, r[0]]] }, properties: {} });
    if (r.length >= 2) fs.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: hogRingKlar ? [...r, r[0]] : r }, properties: {} });
    for (const p of r) fs.push({ type: 'Feature', geometry: { type: 'Point', coordinates: p }, properties: {} });
    try { (map.getSource('skotar-hogomrade-source') as any)?.setData({ type: 'FeatureCollection', features: fs }); } catch { /* */ }
  }, [hogRing, hogRingKlar, mapLibreReady, korvyActive, korvyBasKarta]);
  const hogOmrade = useMemo(
    () => (hogRingKlar && hogRing.length >= 3 ? hogarIOmrade(hogarFeaturesRef.current, hogLass, hogMark.markeringar, hogRing) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hogRingKlar, hogRing, hogLass, hogMark.markeringar, hogarVersion],
  );
  // Ringen runt vald hög.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    try {
      (map.getSource('skotar-hogar-vald-source') as any)?.setData({ type: 'FeatureCollection', features: hogValt ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: [hogValt.lng, hogValt.lat] }, properties: {} }] : [] });
    } catch (e) { console.error('[Högar] vald hög på kartan:', e); }
  }, [hogValt, mapLibreReady, korvyActive, korvyBasKarta]);
  const hogPrickarRef = useRef<Map<string, HogPrick>>(new Map());
  const hogPrickNyckelRef = useRef('');
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const visa = hogarPa;   // samma prickar i planeringen, skotarläget och skördarens maskinläge (där utan lass och markeringar: högarna som de skördades)
    for (const id of ['skotar-hogar-dots', 'skotar-hogar-halv']) { try { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visa ? 'visible' : 'none'); } catch { /* */ } }
    const src = map.getSource('skotar-hogar-source') as any;
    if (!src) return;
    let nya: HogPrick[] = [];
    try { nya = visa ? hogPrickar(hogarFeaturesRef.current, hogLass, hogVisa, hogMark.markeringar) : []; } catch (e) { console.error('[Skotarkörvy] hög-prickar:', e); }
    const nyaMap = new Map(nya.map((p) => [p.nyckel, p]));
    // Tona bara bort det LASSEN tog: inte när valet, högarna eller objektet byts.
    const nyckel = `${visa}|${hogVisa}|${hogarVersion}|${valtObjekt?.id ?? ''}`;
    const sammaVy = hogPrickNyckelRef.current === nyckel;
    hogPrickNyckelRef.current = nyckel;
    // Det som tonas: högar som försvann (→ 0) och högar som blev en rest (→ svag). Bara när LASSEN ändrats (samma vy).
    const forra = hogPrickarRef.current;
    const tonas = new Map<string, number>();
    if (sammaVy) for (const [k, p] of forra) { const n = nyaMap.get(k); if (!n || n.a < p.a - 0.01) tonas.set(k, p.a); }
    const borta = sammaVy ? [...forra.values()].filter((p) => !nyaMap.has(p.nyckel)) : [];
    hogPrickarRef.current = nyaMap;
    const feat = (p: HogPrick, a: number) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lng, p.lat] }, properties: { v: p.v, farg: p.farg, ...(p.farg2 ? { farg2: p.farg2 } : {}), a } });
    // k = 0 → förra styrkan, k = 1 → den nya
    const skriv = (k: number) => {
      const blanda = (fran: number, till: number) => fran + (till - fran) * k;
      const fs = nya.map((p) => feat(p, tonas.has(p.nyckel) ? blanda(tonas.get(p.nyckel)!, p.a) : p.a));
      if (k < 1) for (const p of borta) fs.push(feat(p, blanda(p.a, 0)));
      try { src.setData({ type: 'FeatureCollection', features: fs }); }
      catch (e) { console.error('[Skotarkörvy] hogar-dots setData:', e); }
    };
    let lugn = false;
    try { lugn = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* */ }
    if (!tonas.size || lugn) { skriv(1); return; }
    let ram: number | null = null;
    const start = performance.now();
    let senast = 0;
    const steg = (t: number) => {
      const k = Math.min(1, (t - start) / 650);
      if (k >= 1) { ram = null; skriv(1); return; }
      if (t - senast > 90) { senast = t; skriv(k); }
      ram = requestAnimationFrame(steg);
    };
    skriv(0);
    ram = requestAnimationFrame(steg);
    return () => { if (ram != null) cancelAnimationFrame(ram); };
  }, [prickLage, hogarPa, hogVisa, hogarVersion, hogLass, hogMark.markeringar, valtObjekt?.id, mapLibreReady, korvyActive, korvyBasKarta]);
  // Väder för TRAKTENS position (inte där telefonen är); saknas koordinat faller det tillbaka på enhetens position. Testläget: dagarna hämtas, morgonkortet provkörs med knappen i bannern.
  const skotarVaderPos = useMemo(() => {
    const la = Number(valtObjekt?.lat), lo = Number(valtObjekt?.lng);
    if (valtObjekt?.lat != null && valtObjekt?.lng != null && Number.isFinite(la) && Number.isFinite(lo)) return { lat: la, lon: lo };
    return gps.pos();   // väder behöver inte följa varje fix: positionen när första fixen kom (harGpsPos) räcker som reserv
  }, [valtObjekt?.lat, valtObjekt?.lng, harGpsPos]); // eslint-disable-line react-hooks/exhaustive-deps
  const skotarVader = useSkotarVader(skotarKorvy, skotarVaderPos, !!testlage);
  const [skotarKvarOppet, setSkotarKvarOppet] = useState(false);
  const [skotarFardigOppet, setSkotarFardigOppet] = useState(false);
  // INSTRUKTIONER TILL FÖRAREN (bara maskinläget, lib/instruktioner): kommentarerna på ett område visas som ett kort när maskinen kör in, och "✓ Sett" sparas per kommentar och
  // förare. Larmet går först (kortet väntar medan ett larmkort visas). Planeringsvyn och förare utan maskin rörs inte: aktiv=false gör hooken helt passiv.
  // Lossningsflödet (skotarläget) har företräde: lossningskortet, Ändra-arket, "Nytt avlägg här?" och Kvar/Färdigskotad/Väntar-arken (lib/instruktioner/ordning).
  const lossningVisas = skotarLassAktiv && (!!skotarLass.andra || !!skotarLass.nyttAvlagg || skotarKvarOppet || skotarFardigOppet);
  const instruktionerAktiv = korvyActive && (maskinlage || !!maskinSomParam);
  // BESÖK PÅ TRAKTEN (maskinläget, alla maskiner på trakten): ett orange kort högst upp tills föraren tryckt Uppfattat, ett ljud, och en 70 m-ring runt maskinen medan besöket är aktivt.
  // Fara-larm (och alla larmkort) och lossningsflödet går före kortet — det kommer tillbaka när de är borta. Instruktionskortet väntar på besökskortet.
  const besokMaskinId = testlage?.maskinId ?? enhetMaskinId ?? null;
  // Notiser i hytten (Windows-notis när appen inte är framme): enhetsbrytaren i Inställningar, AV från början.
  const hyttNotiserPa = useHyttNotiserPa();
  const besokHytt = useBesokHytt({
    aktiv: instruktionerAktiv,
    objektId: valtObjekt?.id ? String(valtObjekt.id) : null,
    maskinId: besokMaskinId,
    testlage: !!testlage,
    ljudCtx: () => korvyAudioCtxRef.current,
    bakgrund: hyttNotiserPa,
  });
  // BESÖKET GÖMS ALDRIG AV ETT LARM (Martin 2026-11-13: besöket dröjde över en minut med honom stående bredvid maskinen). Förut väntade kortet tills
  // larmkortet var borta – och en Fara har ingen Sett, så den håller platsen tills man passerat. En människa på trakten väntar inte på det:
  // besökskortet ligger överst och larmkortet flyttas ner under det (höjden mäts, `besokKortHojd`). Lossningsflödet (förarens eget ark) går fortfarande före.
  const besokKortSynligt = besokHytt.vantar.length > 0 && !lossningVisas;
  const [besokKortHojd, setBesokKortHojd] = useState(0);
  // MASSAVEDENS LÄNGD (bara gallringsskördare, H8E, i maskinläget; Martin 2026-11-09): "Massa idag 4,5 m" i namnfältet, tryck = arket
  // med trädslag, fördelning och alla förare (lib/massaLangd). Skotare och Giant ser ingenting. Alla aktiva gallringsskördare läses så att förarna kan jämföras.
  const massaGallringsMaskiner = useMemo(
    () => dimMaskiner.filter(m => arGallringsskordare(m, idagISOStr)).map(m => m.maskin_id),
    [dimMaskiner, idagISOStr],
  );
  const massaAktiv = instruktionerAktiv && !skotarKorvy && !!besokMaskinId && massaGallringsMaskiner.includes(besokMaskinId);
  const massaLangd = useMassaLangd(massaGallringsMaskiner, massaAktiv);
  const [massaArkOppet, setMassaArkOppet] = useState(false);
  const massaJag = massaAktiv && massaLangd.rader && besokMaskinId ? valjJag(massaLangd.rader, besokMaskinId, currentMedarbetare?.id ?? null) : null;
  const massaPill = massaAktiv && massaLangd.rader && besokMaskinId ? pillVarde(massaLangd.rader, besokMaskinId, massaJag?.nyckel ?? null, massaLangd.idag) : null;
  // Gick massaveden inte att läsa står "Massa –" i namnfältet (aldrig tyst borta); arket säger varför och har Försök igen.
  const massaLasfel = massaAktiv && !massaLangd.rader && !!massaLangd.fel;
  const massaMaskinNamn = useMemo(() => Object.fromEntries(dimMaskiner.map(m => [m.maskin_id, maskinModell(m)])), [dimMaskiner]);
  // RISKERNA I HYTTEN: godkänd riskbedömning som föraren inte läst → kort högst upp tills "Jag har läst" (components/planering/RiskKortHytt, ordning i lib/instruktioner/ordning).
  // Visas först när ALLT som listan bygger på är läst (markeringar, Vidas underlag, förutsättningar, kvittona) — annars kunde kortet blinka förbi för en förare som redan läst.
  const riskKortData = instruktionerAktiv && korvyActive && klarDataKlart && !!valtObjekt?.id && traktGeoHamtadFor === String(valtObjekt.id) && riskLast.lage === 'ok'
    && !!forarRiskNu.risker && allvarliga(forarRiskNu.risker).length > 0 && !forarRiskNu.last ? forarRiskNu : null;
  const riskKortSynligt = riskKortLedigt({ harOlasta: !!riskKortData, larmVisas: !!larm.kort, lossningVisas, besokVisas: besokKortSynligt });
  // VÄDRET I HYTTEN (Martin 2026-11-19): skördaren, på morgonen, när vädret slagit om sedan maskinen slutade förra arbetsdagen — tills "Sett" eller en kontroll (lib/kalibrering/vaderHytt).
  const vaderHytt = useVaderHytt({ aktiv: instruktionerAktiv && !skotarKorvy, maskinId: besokMaskinId, torr: !!testlage });
  const vaderKortSynligt = vaderKortLedigt({ harKort: !!vaderHytt.kort, larmVisas: !!larm.kort, lossningVisas, besokVisas: besokKortSynligt, riskVisas: riskKortSynligt });
  // === BESÖK: 70 m-ring runt maskinen medan ett besök är aktivt (till besökstid + 2 h) ===
  // Egen källa och egna lager (prefixet larm- hör till körvyns whitelist). Ritas för skördare och skotare, i körvy/maskinläge. Rött + streckat: en gräns att hålla utanför, inte en färg som bär ensam.
  useGpsEffekt(gps, mt('besokRing', () => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    const pos = gps.pos() as any;
    try {
      if (!map.getSource('larm-besok-ring-source')) map.addSource('larm-besok-ring-source', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      if (!map.getLayer('larm-besok-ring-fyll')) map.addLayer({ id: 'larm-besok-ring-fyll', type: 'fill', source: 'larm-besok-ring-source', paint: { 'fill-color': FARG.rod, 'fill-opacity': 0.1 } });
      if (!map.getLayer('larm-besok-ring-linje')) map.addLayer({ id: 'larm-besok-ring-linje', type: 'line', source: 'larm-besok-ring-source', paint: { 'line-color': FARG.rod, 'line-width': 3, 'line-dasharray': [2, 1.5] } });
      const visa = instruktionerAktiv && besokHytt.aktiva.length > 0 && pos && pos.lat != null && pos.lon != null;
      (map.getSource('larm-besok-ring-source') as any)?.setData(visa
        ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: circlePolygon(pos.lat, pos.lon, HYTT_RING_M, 64) } }] }
        : { type: 'FeatureCollection', features: [] });
    } catch (e) { console.error('[Besök] ring:', e); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [instruktionerAktiv, besokHytt.aktiva.length, mapLibreReady]);

  const inst = useInstruktioner({
    aktiv: instruktionerAktiv,
    gps,
    markers,
    svgToLatLon,
    typNamn: (typ) => markerTypes.find((t) => t.id === typ)?.name || 'Markering',
    vida: traktGeo,
    direktiv: vidaGiltig,     // Vidas traktdirektiv för hela trakten, utan det planeraren strukit: instruktion nr 1 (lib/instruktioner)
    kommentarer: kk.rader,
    objektId: valtObjekt?.id ? String(valtObjekt.id) : null,
    forare: currentMedarbetare?.id ? { id: String(currentMedarbetare.id) } : null,
    db: supabase,
    blockerad: instruktionBlockerad({ larmVisas: larmHallerPlatsen({ harKort: !!larm.kort, vantarPaSett: !!larm.settRad, arFara: larm.kort?.grupp === 'fara' || larm.fler.some((x) => x.grupp === 'fara') }), lossningVisas }) || besokKortSynligt || riskKortSynligt || vaderKortSynligt,
    blockeradPaminnelse: !!larm.kort || lossningVisas || besokKortSynligt || riskKortSynligt || vaderKortSynligt,   // larm och lossningskort går före påminnelsen: den göms medan något av dem visas och kommer tillbaka efteråt
    torr: !!testlage,
  });
  // NOTISER I HYTTEN: fara, besök och område som Windows-notis när fönstret inte är framme (synligt OCH valt). Ett tillägg — korten i appen fungerar som förut. Passiv när brytaren är av.
  const gpsLang = useGpsSaknasLang(instruktionerAktiv && hyttNotiserPa && !testlage);
  gpsLangVidFixRef.current = gpsLang.vidFix;
  useHyttNotiser({
    aktiv: instruktionerAktiv && hyttNotiserPa,
    gpsSaknas: gpsLang.saknas,
    roll: skotarKorvy ? 'skotare' : 'skordare',
    trakt: valtObjekt?.namn ?? '',
    maskinId: besokMaskinId,
    test: !!testlage,
    fara: farorUrLarm(larm.kort, larm.fler),
    besok: besokHytt.vantar,
    omrade: omradeUrKort(inst.vantandeKort),
  });
  // Påminnelsens hela instruktion stängs när påminnelsen försvinner (kört ut, larm/lossning visas): kommer man tillbaka börjar den som pill/bricka igen.
  useEffect(() => { if (!inst.paminnelse) setPaminnelseOppen(null); }, [inst.paminnelse]);
  // Instruktionskortet och påminnelsen sitter på samma plats (under objektpillen och larmets/grindens kort).
  const nyttRadH = korvyActive && nyttFran.rad ? NYTT_RAD_HOJD_PX + AVSTAND.s : 0;   // raden "Nytt från …" sitter under objektpillen; korten under flyttas ned
  // Raderna under pillen ("Vidas lager saknas", "Symbolerna laddas inte") staplas; kort och rader under dem flyttas ned lika mycket.
  const vidaRadH = korvyActive && vidaFel.fel ? VIDA_RAD_HOJD_PX + AVSTAND.s : 0;
  const markSaknasVisas = korvyActive && markeringarLaddarInte;
  const radOverstPx = vidaRadH + (markSaknasVisas ? VIDA_RAD_HOJD_PX + AVSTAND.s : 0);
  const larmTopBas = `env(safe-area-inset-top, 0px) + 12px + ${testlage ? TESTBANNER_HOJD_PX : 0}px + ${PILL_HOJD_PX}px + ${AVSTAND.s}px + ${radOverstPx}px + ${nyttRadH}px`;
  const instruktionTop = `calc(env(safe-area-inset-top, 0px) + 12px + ${testlage ? TESTBANNER_HOJD_PX : 0}px + ${PILL_HOJD_PX}px + ${AVSTAND.s}px + ${radOverstPx}px + ${nyttRadH}px + ${grindKort ? GRIND_KORT_HOJD_PX + AVSTAND.s : 0}px)`;
  // LARMPLATSEN — "Kommer en ambulans hit?" (lib/larmKontroll, Martin 2026-11-10): i maskinen och för planeraren ute med telefonen,
  // en gång per larmplats som ingen bekräftat, när man står inom 50 m med färsk position. Allt annat överst (larm, lossning, besök,
  // risker, instruktioner, grind) går före. I testläget sparas svaren bara i minnet.
  const larmKontroll = useLarmKontroll({ objektId: valtObjekt?.id ? String(valtObjekt.id) : null, medarbetareId: currentMedarbetare?.id ?? null, maskinId: testlage?.maskinId ?? enhetMaskinId ?? null, torr: !!testlage });
  const larmKontrollGaller = instruktionerAktiv || (!isForare && !maskinlage && !maskinSomParam && !!currentMedarbetare);
  // Räknas vid varje fix (positionen och färskheten läses ur butiken/refen), men sidan väcks bara när frågan kommer eller går (punkten byts).
  const larmKontrollPunkt = useGpsAvledd(gps, () => {
    if (!larmKontrollGaller) return null;
    const farsk = !!testlage || (senasteGiltigFixRef.current != null && Date.now() - senasteGiltigFixRef.current < POS_FARSK_MS);
    const p = gps.pos();
    return fragaOm(larmPunkterAlla, larmKontroll.rader, gpsNu({ korvyAktiv: korvyActive, korvyPos: p, position: p }), farsk, larmKontroll.avfardade);
  });
  const larmKontrollSynlig = !!larmKontrollPunkt && !larm.kort && !lossningVisas && !besokKortSynligt && !riskKortSynligt && !vaderKortSynligt && !inst.kort && !inst.paminnelse && !grindKort
    && !traktOversiktOpen && !plusRadOppen && !menuOpen;
  // Lästes kommentarerna på annat håll — kartkortet (Vidas objekt eller egen markering) eller ⓘ (ett framhävt objekt) — räknas de som sedda och visas inte igen vid inkörning.
  // Kartkortet (KartKort) rörs inte: sidan ser bara vilket objekts kort som är öppet.
  const lastNycklar = instruktionerAktiv
    ? [traktInfo ? traktKortNyckel : markerMenuOpen != null ? markerNyckel(markerMenuOpen) : null, ...(traktInfo && traktStapel.for === traktInfo ? traktStapel.extra.map((x) => x.nyckel) : []), framhavdMarkering ? markerNyckel(framhavdMarkering.id) : null].filter((n): n is string => !!n)
    : [];
  const lastOsedda = lastNycklar.reduce((n, k) => n + (inst.oseddaPer[k] ?? 0), 0);
  const lastNyckelStr = lastNycklar.join('|');
  useEffect(() => {
    if (lastNycklar.length && lastOsedda > 0) inst.settOmraden(lastNycklar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastNyckelStr, lastOsedda]);
  const [testStallVidAvlagg, setTestStallVidAvlagg] = useState<string | null>(null);   // testläget: avlägget maskinen "står" vid (testbannern)
  const [skotarValtAvlagg, setSkotarValtAvlagg] = useState<string | null>(null);   // avläggets id (vida:<nr> | egen:<id>) som kortet visar
  // Egna avlägg får sitt löpnummer en gång och behåller det (sparas på markeringen): ett raderat avlägg flyttar aldrig om de andra.
  useEffect(() => {
    if (!skotarLassAktiv) return;
    const saknas = skotarEgnaAvlagg.filter((e) => e.nummer == null || e.nummer === '');
    if (!saknas.length) return;
    const nr = egnaNummer(klarVidaPunkter, skotarEgnaAvlagg);
    setMarkers((prev: any[]) => prev.map((m) => (m.isMarker && m.type === 'landing' && !m.avlaggNummer && nr.has(String(m.id)) ? { ...m, avlaggNummer: nr.get(String(m.id)) } : m)));
  }, [skotarLassAktiv, skotarEgnaAvlagg, klarVidaPunkter]);

  useAvlaggKarta({
    mapInstanceRef, mapLibreReady, skotarLassAktiv, korvyBasKarta, avlagg: skotarLass.avlagg, skotarValtAvlagg, traktGeo,
    skotningDrawingRef, omradeRitningRef, hornEditActiveRef, korvyFigurAktivRef, selectedSymbolRef, plusRadOppenRef, ritlageRef, featureClickedRef, anteckningarRef,
    setSkotarValtAvlagg, setMarkerMenuOpen, setTraktInfo, setTraktKortNyckel, setTraktKortVida, setAnteckningUtkast, setAnteckningSkrivlage, setTraktKortSvepY,
  });
  // Ringen släcks när avläggets kort stängts.
  useEffect(() => { if (skotarValtAvlagg && !traktInfo && !markerMenuOpen) setSkotarValtAvlagg(null); }, [skotarValtAvlagg, traktInfo, markerMenuOpen]);
  // Vid maskinen: maskinens position — aldrig en gammal eller saknad (efter åldersvakten betyder gpsFixFarsk=false att den inte längre är maskinens)
  // Telefonens GPS: medelvärde av några sekunders BRA fixar (≤ 20 m) i stället för EN fix, med "Söker position…" om det inte går direkt. Maskindatorns
  // serial-GPS är oförändrad (en position, direkt).
  const samlaTelefonPosition = (): Promise<SamlatResultat | null> => samlaPosition({
    prenumerera: (cb) => { const h = startaGpsKalla(cb); return () => h.stop(); },
    forhand: senasteTelefonFixar().filter((f) => f.lat != null && f.lng != null).map((f) => ({ lat: f.lat as number, lng: f.lng as number, noggrannhetM: f.noggrannhetM ?? TELEFON_GPS.OKAND_ACC_M, tid: f.tid })),
    onSoker: () => visaKvitto('Söker position…', 'ok'),
  });
  const placeraVidMaskinen = async (typ: string) => {
    const kan = kanPlaceraPaPosition(gps.pos(), gpsFixFarsk);
    if (!kan.ok) { visaKvitto(placeringsFelText(kan.skal), 'fel'); return; }
    if (gpsKallaTyp !== 'geolocation') { placeraSymbol(typ, kan.pos.lat, kan.pos.lon); return; }
    const r = await samlaTelefonPosition();
    if (!r) { placeraSymbol(typ, kan.pos.lat, kan.pos.lon); return; }   // inget nytt hann komma: senaste positionen, som förut
    placeraSymbol(typ, r.lat, r.lng, r.bra ? undefined : r.noggrannhetM);
  };
  // ÅNGRA: tar bort markeringen ur listan OCH ur databasen (borttagningen väntar in en pågående spar → kan inte återuppstå).
  const angraKvitto = () => {
    const id = korvyKvitto?.markerId;
    if (korvyKvittoTimerRef.current) { clearTimeout(korvyKvittoTimerRef.current); korvyKvittoTimerRef.current = null; }
    setKorvyKvitto(null);
    if (id == null) return;
    setMarkers((prev: any[]) => angraMarkering(prev, id));
    deleteMarkerFromDb(id);
    if (navigator.vibrate) navigator.vibrate(15);
  };
  // Prick-kortet: Ta bort (kortet ÄR bekräftelsen — två medvetna tryck: pricken, sedan knappen)
  const taBortPrick = () => {
    if (!prickValt) return;
    const id = prickValt.id;
    const gor = () => {
      setMarkers((prev: any[]) => angraMarkering(prev, id));
      deleteMarkerFromDb(id);
      setPrickValt(null);
      if (navigator.vibrate) navigator.vibrate(15);
    };
    medKommentarFraga((markersRef.current as any[]).find((m: any) => String(m.id) === String(id)) ?? { id }, gor);   // har pricken en kommentar: fråga först (ingen kommentar blir föräldralös)
  };

  // ── LAGER: EN lista för Lager-menyn och för "Alla" i plusraden ──
  // Körvyns skyddslager har sitt eget läge (tända från start, släckta per objekt); allt annat är `overlays` som förut.
  const arKorvySkydd = (id: string): boolean => korvyActive && KORVY_SKYDDSLAGER.has(id);
  const lagerPa = (id: string): boolean => (arKorvySkydd(id) ? skyddslagerSynligt(id, skyddSlackta) : id === PRICK_LAGER_ID ? prickarSynliga(overlays) : !!overlays[id]);
  const vaxlaLager = (id: string) => { if (arKorvySkydd(id)) { vaxlaSkyddslager(id); return; } setOverlays((prev: any) => ({ ...prev, [id]: id === PRICK_LAGER_ID ? !prickarSynliga(prev) : !prev[id] })); };
  const overlayLista: { id: string; name: string; desc: string; enabled: boolean }[] = [
    { id: 'vidaKartbild', name: 'VIDA-kartbild', desc: 'Traktdirektivets kartbild', enabled: true },
    // Trakt-geometri (envz) — datadrivna: visas BARA när lagret faktiskt har data.
    // Traktdelar har ingen knapp — de är alltid tända (kontexten för allt annat).
    ...(geoTyper.has('hänsynsyta') ? [{ id: 'hansyn', name: 'Hänsynsytor – Vida', desc: 'Hänsynsytor att spara', enabled: true }] : []),
    ...(geoKategorier.has('nyckelbiotop') ? [{ id: 'traktNyckelbiotop', name: 'Nyckelbiotoper på trakten', desc: 'Ytorna som följde med trakten', enabled: true }] : []),
    ...((geoTyper.has('linje') || geoTyper.has('punkt')) ? [{ id: 'korFara', name: 'Kör & fara', desc: 'Basväg, avlägg, larm & kraftledning', enabled: true }] : []),
    { id: 'sks_markfuktighet', name: 'Markfuktighet', desc: 'SLU via Skogsstyrelsen', enabled: true },
    // EN rad som styr ALLT fastighetsgräns: Vidas rågång (vektor) när Vida levererat fastighetsytor, annars Lantmäteriets gräns i samma vita stil. Släckt = vanlig karta.
    { id: 'fastighetsgrans', name: 'Fastighetsgränser', desc: 'Vita gränser och beteckningar, utanför trakten tonas ned', enabled: true },
    { id: 'sks_diken', name: 'Diken', desc: 'Riktiga diken ur laserskanningen (Skogsstyrelsen)', enabled: true },
    { id: 'hydrografi', name: 'Vattenvägar (beräknade)', desc: 'Var vatten rinner enligt terrängen — inte uppmätta diken (SKS)', enabled: true },
    // Körvyn: högstubbar/evighetsträd som små prickar — eget lager, PÅ som standard (saknad nyckel = på)
    ...(korvyActive ? [{ id: PRICK_LAGER_ID, name: 'Högstubbar och evighetsträd', desc: 'Små symboler på kartan (på som standard)', enabled: true }] : []),
  ];
  const lagerPoster: { id: string; name: string }[] = (() => {
    const sett = new Set<string>();
    const ut: { id: string; name: string }[] = [];
    const lagg = (id: string, name: string) => { if (!sett.has(id)) { sett.add(id); ut.push({ id, name }); } };
    for (const o of overlayLista) if (o.enabled) lagg(o.id, o.name);
    for (const g of wmsLayerGroups) for (const l of g.layers) if (l.meny !== false && !LAGER_UTAN_RAD.has(l.id)) lagg(l.id, l.name);
    lagg('brandrisk', 'Brandrisk');
    return ut;
  })();

  // ── PLUSRADEN: katalog (alla poster), rad, "Alla" ──
  const postFinns = (p: PlusPost): boolean => (p.typ === 'symbol' ? markerTypes.some((m) => m.id === p.id) : p.typ === 'lager' ? lagerPoster.some((l) => l.id === p.id) : true);
  const hittaPost = (nyckel: string): PlusPost | null => {
    const i = nyckel.indexOf(':');
    if (i <= 0) return null;
    const typ = nyckel.slice(0, i), id = nyckel.slice(i + 1);
    if (typ === 'symbol' || typ === 'lager') { const p = { typ, id } as PlusPost; return postFinns(p) ? p : null; }
    if (typ === 'rita' && (id === 'linje' || id === 'yta')) return { typ, id };
    if (typ === 'matning' && (id === 'strackan' || id === 'yta')) return { typ, id };
    return null;
  };
  const postEtikett = (p: PlusPost): string =>
    p.typ === 'symbol' ? symbolNamn(p.id) : p.typ === 'lager' ? (lagerPoster.find((l) => l.id === p.id)?.name || p.id) : p.typ === 'rita' ? RITA_NAMN[p.id] : MAT_NAMN[p.id];
  const ikonPx = smalSkarm ? 28 : 36;
  const svgIkon = (barn: React.ReactNode) => (
    <svg aria-hidden="true" width={ikonPx} height={ikonPx} viewBox="0 0 24 24" fill="none" stroke={FARG.text} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{barn}</svg>
  );
  const postIkon = (p: PlusPost): React.ReactNode => {
    if (p.typ === 'symbol') {
      return <SymbolIkon typ={p.id} storlek={ikonPx} />;
    }
    if (p.typ === 'lager') return svgIkon(<><path d="M12 3 L2 8 L12 13 L22 8 Z" /><path d="M2 12 L12 17 L22 12" /><path d="M2 16 L12 21 L22 16" /></>);
    if (p.typ === 'rita') return p.id === 'linje' ? svgIkon(<path d="M4 20 C 8 8, 14 18, 20 4" />) : svgIkon(<path d="M5 6 L19 4 L20 18 L6 20 Z" fill={FARG.fyllning} />);
    return p.id === 'strackan'
      ? svgIkon(<><path d="M4 20 L20 4" /><circle cx="4" cy="20" r="2.2" fill={FARG.text} /><circle cx="20" cy="4" r="2.2" fill={FARG.text} /></>)
      : svgIkon(<><path d="M5 6 L19 4 L20 18 L6 20 Z" fill={FARG.fyllning} /><circle cx="5" cy="6" r="2" fill={FARG.text} /><circle cx="19" cy="4" r="2" fill={FARG.text} /><circle cx="20" cy="18" r="2" fill={FARG.text} /><circle cx="6" cy="20" r="2" fill={FARG.text} /></>);
  };
  const arFastNu = (p: PlusPost) => plusRadState.fasta.some((x) => postNyckel(x) === postNyckel(p));
  // Dockan: symbolens RIKTIGA färg (samma som ikonen på kartan: grön naturvård, orange kultur, röd fara, lila träd att avverka, annars mörk) + vit glyf.
  const postVy = (p: PlusPost, fast: boolean): PlusPostVy => {
    const dock = p.typ === 'symbol' ? { dockFarg: getIconDef(p.id).bg, dockRing: getIconDef(p.id).outline, dockGlyf: renderIcon(p.id, 30, FARG.text), dockSymbol: (px: number) => <SymbolIkon typ={p.id} storlek={px} /> } : {};
    return { nyckel: postNyckel(p), etikett: postEtikett(p), ikon: postIkon(p), fast, pa: p.typ === 'lager' ? lagerPa(p.id) : undefined, fastbar: arDockPost(p), ...dock };
  };
  // ── PLUS-ARKET: dockan + arkets tre flikar (Symboler · Rita & mät · Lager) — plus = kartan ──
  const stangPlus = () => { setPlusRadOppen(false); setLangtryckPunkt(null); setPlusArkStart(null); };
  const oppnaPlusArk = (flik: FlikId) => { setLangtryckPunkt(null); setPlusArkStart(flik); setPlusRadOppen(true); };

  // SYMBOLER: samma sex kategorier, samma namn och samma ordning som symbolCategories (menyn "Symboler" har alltid använt dem).
  const byggSymbolKategorier = (): SymbolKategori[] => symbolCategories.map((k) => ({
    id: k.name, rubrik: k.name,
    poster: k.symbols.map((s) => postVy({ typ: 'symbol', id: s.id }, arFastNu({ typ: 'symbol', id: s.id }))),
  }));

  // RITA & MÄT: ALLA ritverktyg bor här och ingen annanstans, SJU rutor: Rita linje, Rita yta, Nytt område, Pilar, Mät sträcka,
  // Mät yta, Spåra med GPS. Linjer-, Zoner- och Mätning-rutorna finns inte: de gjorde samma sak som Rita linje, Rita yta och Mät sträcka/yta.
  // Symboler har sin flik. Rita linje/Rita yta: typlistan öppnas direkt, i körvyn OCH planeringsvyn (typ först, sedan ritning; se
  // trycktPlusPost). Mät sträcka/Mät yta startar mätfiguren (Klar visar talet, inget sparas). Spåra med GPS öppnar GPS-undermenyn (samma startGpsTracking).
  const byggRita = (): RitaKort[] => {
    const alla: RitaKort[] = [
      // AVVIKELSE SOM BEVIS: kameran öppnas i SAMMA tryck (iOS kräver ett riktigt tryck för kameran) — se components/planering/AvvikelseFlode.
      ...(valtObjekt?.id ? [{ id: 'avvikelse', titel: 'Avvikelse', ikon: 'avvikelse' as const, onTryck: () => { avvikelseFlodeRef.current?.oppna(); stangPlus(); avslutaPagaendeLage(); } }] : []),
      { id: 'linje', titel: RITA_NAMN.linje, ikon: 'linje', onTryck: () => trycktPlusPost('rita:linje') },
      { id: 'yta', titel: RITA_NAMN.yta, ikon: 'yta', onTryck: () => trycktPlusPost('rita:yta') },
      // Eget område (ersätter "Spara som › Yta"): samma markering — traktgräns med nummer. Ritmekaniken = tryck hörn, stäng på första hörnet.
      { id: 'omrade', titel: 'Nytt område', ikon: 'omrade', onTryck: () => { stangPlus(); avslutaPagaendeLage(); const map = mapInstanceRef.current; setOmradeRitning(true); if (map) map.easeTo({ pitch: 0, bearing: 0, duration: 400 }); } },
      // Redigera linjer: sudda, förläng, koppla ihop (planeringen — hytten har ingen redigering av linjer). Listen nertill har Rita · Sudda · Förläng · Koppla ihop, Ångra och ✓ Klar.
      ...(korvyActive ? [] : [{ id: 'redigera', titel: 'Redigera linjer', ikon: 'redigera' as const, onTryck: () => { stangPlus(); avslutaPagaendeLage(); linjeRed.oppna('sudda'); const map = mapInstanceRef.current; if (map) map.easeTo({ pitch: 0, bearing: 0, duration: 400 }); } }]),
      // Markera skotat: dra ett brett streck över högarna som är tagna (prickläget, bara när tabellen finns). Ett tryck på en hög gör samma sak för en hög.
      ...(prickLage && hogarPa ? [{ id: 'hogstreck', titel: 'Högar i ett område', ikon: 'stickvag' as const, onTryck: () => { stangPlus(); avslutaPagaendeLage(); setHogStreck(true); } }] : []),
      { id: 'pilar', titel: 'Pilar', ikon: 'pilar', onTryck: () => { stangPlus(); avslutaPagaendeLage(); setActiveCategory('arrows'); setMenuOpen(true); } },
      // Körordning: vägarna i den ordning de ska köras (lib/korordning). Ersätter de handplacerade körriktningspilarna.
      { id: 'korordning', titel: 'Körordning', ikon: 'korordning', onTryck: () => { stangPlus(); avslutaPagaendeLage(); setKorForslagNej(false); setKorLage(true); } },
      { id: 'strackan', titel: MAT_NAMN.strackan, ikon: 'strackan', onTryck: () => trycktPlusPost('matning:strackan') },
      { id: 'matyta', titel: MAT_NAMN.yta, ikon: 'matyta', onTryck: () => trycktPlusPost('matning:yta') },
      { id: 'gps', titel: 'Spåra med GPS', ikon: 'gps', onTryck: () => { stangPlus(); avslutaPagaendeLage(); setActiveCategory('lines'); setSubMenu('gps-lines'); setMenuOpen(true); } },
      // Gallring (snitsla stickvägar) har flyttat hit från objektinfons meny — den är ett ritverktyg. Öppnar samma Gallring-ark som förut.
      { id: 'stickvagar', titel: 'Gallring – snitsla stickvägar', ikon: 'stickvag', onTryck: () => { stangPlus(); avslutaPagaendeLage(); setActiveCategory('gallring'); setMenuOpen(true); } },
    ];
    // På en gallringstrakt är snitslingen det man kom för: den står först (Martin 2026-11-13 hittade den inte sist i listan).
    const gallring = objektHuvudtyp(valtObjekt as any) === 'gallring';
    return gallring ? [...alla.filter((r) => r.id === 'stickvagar'), ...alla.filter((r) => r.id !== 'stickvagar')] : alla;
  };

  // Spårens förhandsfärg = linjens riktiga färg på kartan (lib/sparStil dampatSpar), inte en egen.
  const sparFarg = (art: 'egen' | 'andras'): string => {
    const roll = art === 'egen' ? hyttRoll : andrasRoll;
    return roll ? (roll === 'skotare' ? UTE_FARG : STRAK_FARG) : art === 'egen' ? FARG.gron : FARG.text2;
  };
  // LAGER: samma grupper i samma ordning som den gamla Lager-menyn (Bakgrundskarta, Kompass, Overlay, WMS-grupperna, SMHI, Dina
  // markeringar, Produktionsdata, Zontyper, Linjetyper). Raderna skriver samma state som förut (overlays,
  // visibleLayers, visibleZones, visibleLines, mapType) — det som tvingas i körvyn tvingas av kartans effekter, inte av listan.
  const byggLager = (): LagerGrupp[] => {
    const vaxel = (id: string, namn: string, under: string | undefined, pa: boolean, bild: string, onTryck: () => void): LagerRad => ({ id, namn, under, typ: 'vaxel', pa, bild, onTryck });
    const sla = (id: string) => () => setOverlays((prev: any) => ({ ...prev, [id]: !prev[id] }));
    // Reglaget under ett påslaget överlägg: Kartan syns ↔ Bara lagret, 15–100 steg 5. Startvärde = lagrets eget; sparas per enhet och lager (lib/kartReglage, lib/lagerOpacitet).
    // Produktionshögar, GROT, spår, markeringar och fara har inget reglage (de finns inte i tabellen).
    const medOp = (rad: LagerRad): LagerRad => { const reglage = overlayReglage(rad.id, kartReglage.lagerOp, kartReglage.setLagerOp); return reglage ? { ...rad, reglage } : rad; };
    const g: LagerGrupp[] = [];
    g.push({
      id: 'bakgrundskarta', rubrik: 'Bakgrundskarta',
      rader: ([
        { id: 'lantmateriet', name: 'Karta', desc: 'Lantmäteriet — dämpad' },
        { id: 'satellite', name: 'Flygfoto', desc: 'Lantmäteriet ortofoto 0,5 m' },
        { id: 'terrain', name: 'Topokarta', desc: 'Lantmäteriet — full färg' },
        { id: 'osm', name: 'OpenStreetMap', desc: 'Standardkarta' },
        { id: 'ritad', name: 'Ritad', desc: mapType === 'ritad' ? ritadStatusText(ritadStatus) : 'Skogen ritad ur laserdatan' },
        // Tesla-kartan (Martin 2026-11-06): samma ritade karta i mörk drägt — ett eget val, aldrig standard (lib/ritadKarta/mork).
        { id: 'mork', name: 'Mörk', desc: mapType === 'mork' ? ritadStatusText(ritadStatus) : 'Mörk karta — vägar och det du planerat lyser' },
      ] as const).map((t): LagerRad => ({ id: t.id, namn: t.name, under: t.desc, typ: 'val', pa: mapType === t.id, bild: lagerBild(t.id), onTryck: () => setMapType(t.id),
        // Reglaget under vald bakgrund: Dämpad ↔ Skarp, per bakgrund och per enhet (lib/kartBas, lib/kartReglage).
        reglage: bakgrundReglage(t.id, kartReglage.styrkor, kartReglage.setStyrka) })),
    });
    // Kompassraden finns bara där enhetens kompass kan styra kartan (telefon, surfplatta). På maskindatorn, i maskinläge och i testläget
    // styr GPS-kursen alltid (valjKorvyHeading: serialAktiv slår kompassen) och kartan roterar redan — raden skulle inte göra något.
    if (!(serialGpsAktiv || testlage || maskinlage)) g.push({
      id: 'kompass',
      rader: [vaxel('kompass', 'Kompass',
        korvyKompass === 'aktiv' ? 'På — kartan följer enhetens kompass'
          : korvyKompass === 'nekad' ? 'Nekad — tillåt rörelsesensorer i Inställningar och försök igen'
          : korvyKompass === 'saknas' ? 'Ingen kompass på enheten' : undefined,
        korvyKompass === 'aktiv', lagerBild('kompass'), () => { if (korvyKompass === 'aktiv') stoppaKompass(); else aktiveraKompass(true); })],
    });
    g.push({ id: 'overlay', rubrik: 'Overlay', rader: overlayLista.map((o) => medOp(vaxel(o.id, o.name, o.desc, lagerPa(o.id), lagerBild(o.id), () => { if (o.enabled) vaxlaLager(o.id); }))) });
    // Varje lager står EN gång (Martin 2026-11-12): det som redan har en rad under Overlay får ingen rad till under sin myndighet, och en grupp utan rader ritas inte.
    for (const grp of wmsLayerGroups) {
      const rader = lagerUtanDubbletter(grp.layers, overlayLista.map((o) => o.id));
      if (rader.length === 0) continue;
      g.push({ id: `wms-${grp.group}`, rubrik: grp.group, rader: rader.map((l) => medOp(vaxel(l.id, l.name, l.desc, arKorvySkydd(l.id) ? lagerPa(l.id) : !!(overlays as any)[l.id], lagerBild(l.id, l.color), arKorvySkydd(l.id) ? () => vaxlaLager(l.id) : sla(l.id)))) });
    }
    g.push({ id: 'smhi', rubrik: 'SMHI', rader: [vaxel('brandrisk', 'Brandrisk', 'SMHI prognos, uppdateras dagligen', !!(overlays as any).brandrisk, lagerBild('brandrisk'), sla('brandrisk'))] });
    g.push({
      id: 'markeringar', rubrik: 'Dina markeringar',
      rader: ([['symbols', 'Symboler'], ['lines', 'Linjer'], ['zones', 'Zoner'], ['arrows', 'Pilar']] as const)
        .map(([id, namn]) => vaxel(id, namn, undefined, !!visibleLayers[id], lagerBild(`markeringar-${id}`), () => setVisibleLayers((prev) => ({ ...prev, [id]: !prev[id] })))),
    });
    g.push({
      id: 'produktionsdata', rubrik: 'Produktionsdata',
      rader: [
        vaxel('produktionshogar', 'Avverkade stammar', undefined, hogarPa, lagerBild('produktionshogar'), skotarKorvy ? () => setOverlays((prev: any) => vaxlaSkotarHogar(prev)) : sla('produktionshogar')),
        vaxel('grothogar', 'GROT (grenar & toppar)', undefined, !!(overlays as any).grothogar, lagerBild('grothogar'), sla('grothogar')),
        // Körvyn: maskinens eget spår + den andres (lagren hyttspar-*). Planeringen: båda rollernas spår (lagren planspar-*),
        // PÅ från start — bara ett uttryckligt false släcker (Martin 2026-10-29: "vill kunna tända och släcka dom hela tiden").
        ...(korvyActive ? [
          vaxel('mittSpar', 'Mitt spår', undefined, !!(overlays as any).mittSpar, sparYta(sparFarg('egen')), sla('mittSpar')),
          vaxel('andrasSpar', andrasRoll === 'skordare' ? 'Skördarens spår' : 'Skotarens spår', undefined, !!(overlays as any).andrasSpar, sparYta(sparFarg('andras')), sla('andrasSpar')),
          // Förarens val (maskinläget): hur tjocka körspåren ritas, separat för skördarens och skotarens spår. Sparas per maskin; Mellan = som förut.
          ...(foraresKarta ? (['skordare', 'skotare'] as const).map((roll): LagerRad => ({
            id: `spar-tjocklek-${roll}`, namn: roll === 'skordare' ? 'Skördarens spår: tjocklek' : 'Skotarens spår: tjocklek', typ: 'segment',
            segment: { varde: korspTj.tjocklek[roll], alternativ: TJOCKLEKAR.map((t) => ({ id: t.id, namn: t.namn })), onVal: (id) => korspTj.sattRoll(roll, id as any) },
            onTryck: () => {},
          })) : []),
        ] : PLANSPAR_LAGER.map((l) => vaxel(l.id, l.namn, undefined, planSparPa(overlays, l.roll), sparYta(l.roll === 'skotare' ? UTE_FARG : STRAK_FARG),
          () => setOverlays((prev: any) => vaxlaPlanSpar(prev, l.roll))))),
      ],
    });
    // Förarens kartval (maskinläget, körvyn): Följ riktning (standard, som förut) eller Norr uppåt. Inga nya symboler på kartan i något av lägena.
    if (korvyActive && foraresKarta) {
      g.push({
        id: 'kartan-riktning', rubrik: 'Kartan',
        rader: [{
          id: 'kartan-riktning', namn: 'Riktning', typ: 'segment',
          segment: { varde: kartlageVal.lage, alternativ: KARTLAGEN.map((l) => ({ id: l.id, namn: l.namn })), onVal: (id) => kartlageVal.sattLage(id as Kartlage) },
          onTryck: () => {},
        }],
      });
    }
    // Skotarläget och planeringsvyn: vilka högar prickarna visar. Bara när högarna är på. Ett sortiment valt = prickarna får dess färg.
    if ((skotarKorvy || !korvyActive) && hogarPa) {
      g.push({
        id: 'skotar-hogar-visa', rubrik: 'Produktionshögar',
        rader: HOG_VISA.map((h): LagerRad => ({ id: `hogar-visa-${h.id}`, namn: h.namn, typ: 'val', pa: hogVisa === h.id, bild: prickYta(HOG_PRICK_FARG[h.id]), onTryck: () => setHogVisa(h.id) })),
      });
    }
    if (visibleLayers.zones) {
      g.push({ id: 'zontyper', rubrik: 'Zontyper', rader: zoneTypes.map((z) => vaxel(z.id, z.name, undefined, visibleZones[z.id] !== false, tonadYta(z.color), () => setVisibleZones((prev) => ({ ...prev, [z.id]: prev[z.id] === false })))) });
    }
    if (visibleLayers.lines) {
      g.push({
        id: 'linjetyper', rubrik: 'Linjetyper',
        rader: lineTypes.filter((l) => !l.id.includes('sideRoad'))
          .map((l) => vaxel(l.id, l.name, l.id === 'mainRoad' ? 'blå/gul · röd · gul · blå' : undefined, visibleLines[l.id] !== false, l.id === 'mainRoad' ? basvagYta() : linjeYta(l.color, l.striped ? l.color2 : undefined), () => setVisibleLines((prev) => ({ ...prev, [l.id]: prev[l.id] === false })))),
      });
    }
    if (skotarLassAktiv) {
      g.push({ id: 'skotad-trakt', rubrik: 'Trakten', rader: [{ id: 'registrera-lass', namn: 'Registrera lass', under: 'Där inget avlägg finns – lossar du vid ett avlägg trycker du på Lossa nere vid kartan', typ: 'knapp', onTryck: () => { stangPlus(); skotarLass.registreraLass(); } }, { id: 'lagg-till-lass', namn: 'Lägg till lass i efterhand', under: 'Om du kom på att ett lass inte registrerades', typ: 'knapp', onTryck: () => { stangPlus(); skotarLass.laggTillLass(); } }, { id: 'fardigskotad', namn: 'Trakten färdigskotad', under: skotarLass.avslut ? 'Redan avslutad' : 'Skotat sätts lika med skördat', typ: 'knapp', onTryck: () => { stangPlus(); setSkotarFardigOppet(true); } }] });
    }
    return g;
  };

  const byggPlusRad = (): { poster: PlusPostVy[]; ark: ArkData } => ({
    poster: beraknaRad(plusRadState, postFinns).map((r) => postVy(r.post, r.fast)),
    ark: { symboler: byggSymbolKategorier(), rita: byggRita(), lager: byggLager() },
  });
  // Det PlusRad visar: byggs bara medan plus är öppet; vid stängning ligger det senaste kvar (panelen glider ut med samma innehåll och flik).
  const plusRadSenasteRef = useRef<{ nyckel: string; poster: PlusPostVy[]; ark: ArkData; start: FlikId | null } | null>(null);
  const plusEpokRef = useRef(0);
  const plusForraOppenRef = useRef(false);
  if (plusRadOppen && !plusForraOppenRef.current) plusEpokRef.current += 1;
  plusForraOppenRef.current = plusRadOppen;
  if (plusRadOppen) {
    const { poster, ark } = byggPlusRad();
    plusRadSenasteRef.current = { nyckel: `${plusEpokRef.current}:${plusArkStart ?? 'docka'}`, poster, ark, start: plusArkStart };
  }
  const plusRadVisning = plusRadSenasteRef.current;
  // Klar i Redigera: arbetskopian blir dockans FASTA platser (lib/plusArk.redigeringTillState). Bara symboler som finns kommer med.
  const sparaDockaPlatser = (nycklar: string[]) => {
    const lista = nycklar.map(nyckelTillPost).filter((p): p is PlusPost => !!p && postFinns(p));
    uppdateraPlusRad((s) => redigeringTillState(s, lista));
  };

  // Markera utkört (skotningens ritläge) — startas från kortets Utkört-knapp och Mer › Föraren. Samma kod som den låg i Fler val.
  const startaMarkeraUtkort = () => {
    const map = mapInstanceRef.current;
    setSkotningDrawing(true);
    setSkotningPolygon(null);
    setSkotningPanel(false);
    setSkotningHogar([]);
    setSkotningSparat(false);
    if (map) {
      map.easeTo({ pitch: 0, bearing: 0, duration: 500 });
      try {
        const src = map.getSource('skotning-source') as any;
        if (src) src.setData({ type: 'FeatureCollection', features: [] });
        const dashSrc = map.getSource('skotning-dash-source') as any;
        if (dashSrc) dashSrc.setData({ type: 'FeatureCollection', features: [] });
      } catch { /* */ }
      // Kartan låses INTE — zoom/pan mitt i ritningen ska funka (hörnen omprojiceras).
    }
  };
  const fastnaPlusPost = (nyckel: string): HallSvar => {
    const post = hittaPost(nyckel);
    if (!post) return { ok: false, text: 'Hittar inte posten' };
    const r = fastaPost(plusRadRef.current, post);
    if (!r.ok) return { ok: false, text: r.skal === 'full' ? `Dockan är full (${MAX_FASTA}/${MAX_FASTA}) — ta bort en under Redigera först` : r.skal === 'ej-symbol' ? 'Bara symboler går att fästa i dockan' : 'Redan fast i dockan' };
    uppdateraPlusRad(() => r.state);
    return { ok: true, text: 'Fast i dockan' };
  };
  // Återställ (längst ner i Redigera): alla dockans platser automatiska igen. Appens egen dialog frågar först (window.confirm blockeras tyst).
  const aterstallPlusDocka = (klart: () => void) => setAppDialog({
    message: 'Återställ dockan?\nDe sex platserna väljs automatiskt igen, efter vad du använder mest.',
    okLabel: 'Återställ', cancelLabel: 'Avbryt',
    onOk: () => { uppdateraPlusRad((s) => aterstallDocka(s)); klart(); },
  });

  // ── PLUSRADENS TRYCK ──
  const trycktPlusPost = (nyckel: string) => {
    const post = hittaPost(nyckel);
    if (!post) return;
    if (post.typ === 'lager') { vaxlaLager(post.id); noteraPlus(post); return; }   // raden stannar öppen — man ser att lagret slog om
    setPlusRadOppen(false);
    avslutaPagaendeLage();
    const punkt = langtryckPunkt;
    setLangtryckPunkt(null);
    if (post.typ === 'symbol') {
      if (punkt) placeraSymbol(post.id, punkt.lat, punkt.lng);   // höll fingret på kartan: symbolen hamnar där fingret var
      else setSelectedSymbol(post.id);                            // annars: smal list "Tryck där … ska stå"
      return;
    }
    noteraPlus(post);
    const yta = post.id === 'yta';
    if (post.typ === 'matning') startaFigur(yta);                                 // Mät sträcka/yta: samma figur och smala rad i körvyn och planeringen (Klar visar talet, inget sparas)
    else if (yta) { setActiveCategory('zones'); setMenuOpen(true); }               // Rita yta: zontyperna, i körvyn och planeringen (typ först, sedan ritning)
    else { setActiveCategory('lines'); setSubMenu('draw-lines'); setMenuOpen(true); }   // Rita linje: linjetyperna direkt, i körvyn och planeringen — inget tomt mellansteg
  };
  const placeraListSynlig = !!selectedSymbol && !plusRadOppen && !menuOpen && !isDrawMode && !isZoneMode && !isArrowMode && !figur;
  // RITA LINJE/YTA + PIL + NYTT OMRÅDE: samma rad längst ner som placera och mät — vad som pågår, hur långt man kommit, och ↩ ✓ ×.
  const ritListSynlig = (isDrawMode || isZoneMode) && !plusRadOppen && !menuOpen && !figur;
  const pilListSynlig = isArrowMode && !!arrowType && !plusRadOppen && !menuOpen && !figur;
  const tradForslagAktivt = arrowType === TRAD_TYP && !!tradForslag && tradForslag.trad.length > 0;   // gröna fällpilar att föreslå som träd
  const omradeListSynlig = omradeRitning && !plusRadOppen && !menuOpen && !figur;
  // Telefonen: "Visa ›" stängde arket — raden nertill säger vad som är framhävt och tar tillbaka listan ("‹ Om trakten"). Bred skärm: panelen ligger kvar, ingen rad.
  const framhavListSynlig = !!framhavdMarkering && framhavdLageRef.current === 'ark' && !traktOversiktOpen && !plusRadOppen && !menuOpen && !figur && !placeraListSynlig && !ritListSynlig && !pilListSynlig && !omradeListSynlig;
  const punktText = (n: number) => (n === 0 ? 'tryck på kartan' : `${n} punkt${n === 1 ? '' : 'er'}`);
  // Basväg är EN rad (färgen väljs när man trycker på den); övriga linjetyper som förut. Stickvägar ritas inte här — de görs i Snitsla stickvägar.
  // Naturvård (grön/röd linje) går inte längre att rita (Martin 2026-10-29: grön/röd läses som varning; ett
  // ringat område ritas som Hänsyn-yta, så trycket inne i ytan visar kommentaren). Gamla linjer ritas som förut.
  const ritaLinjeTyper = lineTypes.filter(t => t.id !== 'boundary' && t.id !== 'nature' && !t.id.includes('sideRoad'));
  useEffect(() => { if (!menuOpen) setBasvagSteg(null); }, [menuOpen]);   // stängd meny: färgvalet fälls ihop till nästa gång
  const oppnaBasvagSteg = (steg: 'rita' | 'spara') => {
    if (basvagSteg === steg) { setBasvagSteg(null); return; }
    setBasvagVal(lasSenasteBasvagFarg());   // senast valda är förvalt (Blå/gul första gången)
    setBasvagSteg(steg);
  };
  const startaBasvagRita = () => {
    sparaSenasteBasvagFarg(basvagVal);
    setDrawType('mainRoad'); setDrawFarg(valTillFarg(basvagVal)); setIsDrawMode(true);   // Blå/gul = ingen färg (som förut)
    setMenuOpen(false); setMenuHeight(0); setSubMenu(null); setActiveCategory(null); setBasvagSteg(null);
  };
  const startaBasvagSpara = () => {
    sparaSenasteBasvagFarg(basvagVal);
    startGpsTracking('mainRoad', valTillFarg(basvagVal));
    setSubMenu(null); setActiveCategory(null); setBasvagSteg(null);
  };
  const ritNamn = isZoneMode
    ? `${zoneTypes.find((t) => t.id === zoneType)?.name ?? 'Yta'}${zoneType === 'gallring' && gallringTradslag ? ` · ${GALLRING_TRADSLAG.find((t) => t.id === gallringTradslag)?.name ?? ''}` : ''}`
    : drawType === 'mainRoad' ? basvagNamn(drawFarg) : (ritaLinjeTyper.find((t) => t.id === drawType) ?? lineTypes.find((t) => t.id === drawType))?.name ?? 'Linje';
  const nRit = currentDrawCoords.length;
  const ritFramsteg = isZoneMode || nRit < 2 ? punktText(nRit) : geoFormatLength(geoPathMeters(currentDrawCoords));
  langtryckTillatenRef.current = !!valtObjekt && !plusRadOppen && !menuOpen && !selectedSymbol && !figur && !prickValt
    && !isDrawMode && !isZoneMode && !isArrowMode && !measureMode && !measureAreaMode && !omradeRitning && !skotningDrawing && !hornEditActive && !larmPlacering
    && !traktOversiktOpen && !markerMenuOpen && !risaMarkMode && !linjeRed.aktiv && !objektListaOppen && !hogStreck;
  // Testläget: håll fingret flyttar testpositionen (kopplaLangtryckFlytt) — plusdockan öppnas med plusknappen.
  if (testlage) langtryckTillatenRef.current = false;

  // Objektlistan öppen: objekten som prickar på kartan, tryck på en prick = raden, kartan i övrigt fri att använda (listan stängs med ×, Esc, drag ned), stängd utan val = kartan tillbaka.
  // Bara planeringsvyn (objektListaVal) — maskinläget, /maskin och körvyn öppnar aldrig listan och rörs inte. Pågår ett kartläge (rita, mät, placera
  // symbol …) tar kartan trycken som förut: ingen prickkarta då, listan är det gamla arket med fångsten över kartan.
  // SVG-overlayens SYNLIGA innehåll (spårning, ritning, mätning, foto-prickar på pilar) följer kameran via en omrendering per kartbild. Utanför körvyn, eller när något av det finns, renderas sidan som förut;
  // annars (körvyn med bara osynliga träffytor) hoppar kartans `move` över omrenderingen.
  kartMoveRenderRef.current = !korvyActive || isTracking || stickvagMode || !!gpsLineType || isDrawing || isMeasuring || measurePath.length > 0 || (markers as any[]).some((m) => m.isArrow && harFoto(m));
  ritlageSparrRef.current = isDrawMode || isZoneMode || isArrowMode || measureMode || measureAreaMode || omradeRitning || skotningDrawing || hornEditActive
    || larmPlacering || risaMarkMode || !!selectedSymbol || !!figur || linjeRed.aktiv || hogStreck;
  const kartLageIgang = isDrawMode || isZoneMode || isArrowMode || measureMode || measureAreaMode || omradeRitning || skotningDrawing || hornEditActive
    || larmPlacering || risaMarkMode || !!selectedSymbol || !!figur || plusRadOppen || linjeRed.aktiv || hogStreck;
  const objektKartaTryck = objektListaVal && mapLibreReady && !kartLageIgang;
  // Förslaget vägsymbol → vägfärg står nertill bara när inget annat pågår där (ritläge, meny, listor, körordning, framhävning …).
  const vagForslagListSynlig = harVagForslag(vagForslag) && !kartLageIgang && !menuOpen && !objektListaOppen && !traktOversiktOpen && !framhavListSynlig
    && !korLage && !klarGranskaAvlagg && !klarGranskaLarm && markerMenuOpen == null;
  useEffect(() => { setVagSpokeAktiv(vagForslagListSynlig); }, [vagForslagListSynlig]);
  const { markeraVal: markeraListVal } = useObjektPrickar({
    map: objektKartaTryck ? mapInstanceRef.current : null,
    aktiv: objektKartaTryck && objektListaOppen,
    prickar: objektKartaTryck && objektListaOppen ? listPrickar : null,
    aterstall: true,
  });

  // Objektlistan öppen (och kartan tar trycken): det valda objektets markeringar — symboler, linjer, zoner, pilar, etiketter, traktgräns, högar, spår —
  // göms så att BARA prickarna syns (lib/objektKartaDolj), och det gör också underlagen från Lager-menyn och användarens egen bakgrund: översikten är
  // alltid Lantmäteriets karta i standardstyrka. Allt kommer tillbaka när listan stängs eller ett objekt väljs.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !(objektKartaTryck && objektListaOppen)) return;
    const d = skapaLagerDoljare(map);   // översikten är alltid Lantmäteriets karta utan lager (lib/objektKartaDolj)
    d.dolj();
    map.on('styledata', d.dolj);       // lager som skapas eller tänds medan listan är öppen göms också
    return () => { try { map.off('styledata', d.dolj); } catch { /* kartan är borta */ } d.aterstall(); };
  }, [objektKartaTryck, objektListaOppen, mapLibreReady, mapType]);

  // Planeringsvyn (även utan lista): symboler och deras etiketter klipps bort på en zoomnivå där trakten är för liten för att läsas och kommer tillbaka vid
  // inzoomning — tröskeln = zoomen där HELA trakten fyller ungefär halva skärmen (lib/symbolZoom). Körvyn och /maskin (objektListaVal=false) rörs inte.
  // Kartan sveper till det valda objektet: rad, prick eller Planering som öppnar senaste objektet direkt (lib/objektFlyg, useObjektFlyg). Bara planeringsvyn.
  useObjektFlyg({
    map: mapLibreReady ? mapInstanceRef.current : null,
    aktiv: objektListaVal,
    objekt: valtObjekt,
    geometriHamtadFor: traktGeoHamtadFor,
    geometri: traktGeo,
    kameraUpptagen: () => startKameraLasRef.current || korvyOppenRef.current,
  });

  const symbolTraktM = useMemo(() => traktStorlekM(traktGeo as any), [traktGeo]);
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady) return;
    if (!objektListaVal) { tillampaSymbolZoom(map, null); return; }
    const kor = () => {
      const c = map.getContainer?.();
      const kort = Math.min(c?.clientWidth || window.innerWidth, c?.clientHeight || window.innerHeight);
      tillampaSymbolZoom(map, symbolTroskel({ traktM: symbolTraktM, lat: map.getCenter().lat, kortsidaPx: kort }));
    };
    kor();
    map.on('styledata', kor);          // symbollagren skapas i omgångar (ikonerna laddas först)
    map.on('resize', kor);
    return () => { try { map.off('styledata', kor); map.off('resize', kor); } catch { /* kartan är borta */ } tillampaSymbolZoom(map, null); };
  }, [objektListaVal, mapLibreReady, symbolTraktM]);

  // Pillens räknare: ALLA markeringar på objektet räknas, oavsett vem som satte dem; krav bara för certifierade objekt.
  const miljoAntal = useMemo(() => raknaMiljo(markers), [markers]);
  const miljoKravVal = miljoKrav(infoAreal || valtObjekt?.areal, valtObjekt?.cert);
  const andelAvverkat = avverkat?.andel ?? null;
  const hogstubbarVy = { antal: miljoAntal.hogstubbar, krav: miljoKravVal.hogstubbar, status: kravStatus(miljoAntal.hogstubbar, miljoKravVal.hogstubbar, andelAvverkat) };
  const evighetstradVy = { antal: miljoAntal.evighetstrad, krav: miljoKravVal.evighetstrad, status: kravStatus(miljoAntal.evighetstrad, miljoKravVal.evighetstrad, andelAvverkat) };
  // PRODUKTION (lib/produktionVy, components/planering/Produktion): namnet i pillen öppnar den i maskinläget, för skördaren och skotaren. ⓘ = Hela trakten.
  const [produktionOppen, setProduktionOppen] = useState(false);
  useEffect(() => { setProduktionOppen(false); }, [valtObjekt?.id]);
  // Området skördaren står i: pillens räknare gäller det området och säger "2 nu" när det är dags (lib/omradeFramsteg).
  // Området skördaren står i: räknas vid varje fix, men sidan väcks bara när området (eller dess siffror) ändras.
  const omradeNu = useGpsAvledd(gps, () => { const p = gps.pos(); return framsteg && p ? omradeVid(framsteg.omraden, p.lon, p.lat) : null; }, (a, b) => JSON.stringify(a) === JSON.stringify(b));
  const pillHogstubbar = framsteg ? pillRaknare(framsteg, omradeNu, 'hogstubbar', miljoAntal.hogstubbar) ?? hogstubbarVy : hogstubbarVy;
  // "Hur går det?" ur skördarens filer — läses bara medan Produktion är öppen.
  const produktionSiffror = useProduktionSiffror(besokMaskinId ?? null, produktionOppen && !skotarKorvy);
  const produktionKan = instruktionerAktiv && (skotarLassAktiv ? !!(skotarLass.kvar && skotarLass.sammanfattning) : !skotarKorvy && !!framsteg && framsteg.omraden.length > 0);
  const pillEvighetstrad = framsteg ? pillRaknare(framsteg, omradeNu, 'evighetstrad', miljoAntal.evighetstrad) ?? evighetstradVy : evighetstradVy;
  // Planeringens namnfält: samma tal som maskinens räknare (Martin 2026-11-02). Ingen "efter" — i planeringen finns inget avverkat än; grönt = kravet uppfyllt.
  const planMiljoText = planMiljoRader(miljoAntal, miljoKravVal);
  const plusOppen = plusRadOppen;   // plus-knappens vridning/badge/prickar

  // VIDAS EGENKONTROLL (lib/vidaEgenkontroll): förarens få frågor i maskinläget, Vidas hela formulär för planeraren. Läses när ⓘ öppnas.
  const ekRoll: EkRoll | null = instruktionerAktiv ? (skotarKorvy ? 'skotare' : 'skordare') : null;
  const ek = useEgenkontrollVida(valtObjekt?.id ?? null, traktOversiktOpen && !!valtObjekt, ekRoll, testlage?.maskinId ?? enhetMaskinId ?? null);
  const ekModell = useMemo(() => (ek.lage === 'ok'
    ? byggEgenkontroll(ek.items, { cert: ek.cert, grot: ek.grot, evighetstrad: miljoAntal.evighetstrad, evighetstradKrav: miljoKravVal.evighetstrad }, ek.svar, ek.typ === 'grot' || ek.typ === 'energiklippning')
    : null), [ek.lage, ek.items, ek.cert, ek.grot, ek.typ, ek.svar, miljoAntal.evighetstrad, miljoKravVal.evighetstrad]);
  const ekRad = egenkontrollRad(ekModell, ekRoll, ek.svar);
  const egenkontrollInfo = ekRad || ek.lage === 'fel' ? {
    under: ek.lage === 'fel' ? 'Kunde inte läsas' : ekRad!.under,
    vy: { lage: ek.lage, modell: ekModell, roll: ekRoll, svar: ek.svar, fel: ek.fel, onSvara: ek.svara, onLasOm: ek.lasOm },
  } : null;

  // === RISA-DEL på basväg: starta två-tapp / avbryt / committa / ta bort ===
  const startaRisaMarkering = (roadId: string | number) => {
    setRisaMarkRoadId(roadId);
    setRisaTaps([]);
    setRisaMarkMode(true);
    setMarkerMenuOpen(null);
  };
  const avbrytRisaMarkering = () => {
    setRisaMarkMode(false);
    setRisaMarkRoadId(null);
    setRisaTaps([]);
  };
  // Två tapp (lng/lat) → projicera på den valda basvägen, skär ut delsträckan, spara som risaPath.
  const committaRisaDel = (tapA: [number, number], tapB: [number, number]) => {
    const road = markers.find(m => String(m.id) === String(risaMarkRoadId));
    if (!road || !road.path || road.path.length < 2) { avbrytRisaMarkering(); return; }
    const path = road.path;
    const pA = projectPointOnPath(latLonToSvg(tapA[1], tapA[0]), path);
    const pB = projectPointOnPath(latLonToSvg(tapB[1], tapB[0]), path);
    // Ordna längs linjen (lågt segment/t först)
    let lo = pA, hi = pB;
    if (lo.seg > hi.seg || (lo.seg === hi.seg && lo.t > hi.t)) { lo = pB; hi = pA; }
    const sub: Point[] = [lo.point];
    for (let i = lo.seg + 1; i <= hi.seg; i++) sub.push(path[i]);
    sub.push(hi.point);
    if (sub.length < 2) { avbrytRisaMarkering(); return; }
    saveToHistory([...markers]);
    const uppdaterad = { ...road, risaPath: sub };
    setMarkers(prev => prev.map(m => String(m.id) === String(road.id) ? uppdaterad : m));
    saveMarkerToDb(uppdaterad);
    avbrytRisaMarkering();
  };
  const taBortRisaDel = (roadId: string | number) => {
    const road = markers.find(m => String(m.id) === String(roadId));
    if (!road) return;
    saveToHistory([...markers]);
    const utan: any = { ...road };
    delete utan.risaPath;
    setMarkers(prev => prev.map(m => String(m.id) === String(roadId) ? (utan as Marker) : m));
    saveMarkerToDb(utan as Marker);
  };

  // === BASVÄG-MERGE: slå ihop två basvägar till EN (systemet frågar, föraren godkänner) ===
  // Ändpunkterna på en basväg i lat/lon (via svgToLatLon) — bara för närhetsmätningen i METER (haversine).
  const basvagEndarLL = (road: Marker) => {
    const p = road.path as Point[];
    return { start: svgToLatLon(p[0].x, p[0].y), slut: svgToLatLon(p[p.length - 1].x, p[p.length - 1].y) };
  };
  // Hitta en ANNAN basväg vars ändpunkt ligger inom MERGE_ANDPUNKT_M från nyVag:s ändpunkt. BARA
  // ändpunkt mot ändpunkt (en ände nära en annan vägs MITT är en korsning → ingen träff). Närmaste paret vinner.
  const hittaMergeKandidat = (nyVag: Marker, alla: Marker[]): { road: Marker; nyEnd: 'start' | 'slut'; malEnd: 'start' | 'slut'; dist: number } | null => {
    if (!nyVag.path || nyVag.path.length < 2) return null;
    const ny = basvagEndarLL(nyVag);
    const nyEndar: Array<['start' | 'slut', { lat: number; lon: number }]> = [['start', ny.start], ['slut', ny.slut]];
    let best: { road: Marker; nyEnd: 'start' | 'slut'; malEnd: 'start' | 'slut'; dist: number } | null = null;
    for (const o of alla) {
      if (String(o.id) === String(nyVag.id)) continue;
      if (!(o.isLine && o.lineType === 'mainRoad' && o.path && o.path.length >= 2)) continue;
      const oe = basvagEndarLL(o);
      const oEndar: Array<['start' | 'slut', { lat: number; lon: number }]> = [['start', oe.start], ['slut', oe.slut]];
      for (const [ne, np] of nyEndar) {
        for (const [me, mp] of oEndar) {
          const d = haversineM(np.lat, np.lon, mp.lat, mp.lon);
          if (d <= MERGE_ANDPUNKT_M && (best === null || d < best.dist)) best = { road: o, nyEnd: ne, malEnd: me, dist: d };
        }
      }
    }
    return best;
  };
  // JA → förena. Överlevaren behåller LÄGSTA numret (odefinierat = +∞, så en numrerad väg vinner),
  // uppdateras UPDATE-only (skapar aldrig en rad). Den absorberade raderas ordinarie (dirty-only-synken
  // + realtime-DELETE gör raderingen resurrection-säker). En merge SKAPAR ingenting — den förenar två.
  const utforMerge = async () => {
    if (!mergePrompt) return;
    const alla = markersRef.current;
    const ny = alla.find(m => String(m.id) === String(mergePrompt.nyId));
    const mal = alla.find(m => String(m.id) === String(mergePrompt.malId));
    if (!ny || !mal || !ny.path || !mal.path || ny.path.length < 2 || mal.path.length < 2) { setMergePrompt(null); return; }

    // Överlevaren är ALLTID den befintliga vägen (mal) — dess nummer är förarens adress ("kör 3 först").
    // Den nyritade (ny) absorberas. En ny basväg får alltid det HÖGSTA numret (maxN+1) → mal ≤ ny.
    const overlevare = mal;
    const absorberad = ny;

    // Orientera: överlevarens skarv-ände SIST, absorberadens skarv-ände FÖRST → sammanhängande path.
    // Hörnen flyttas ALDRIG (bara ordning) → RISA-koordinater (absoluta SVG-punkter) förblir identiska.
    const oPath: Point[] = mergePrompt.malEnd === 'slut' ? [...(mal.path as Point[])] : [...(mal.path as Point[])].reverse();
    const aPath: Point[] = mergePrompt.nyEnd === 'start' ? [...(ny.path as Point[])] : [...(ny.path as Point[])].reverse();

    // Bygg path. Hoppa BARA absorberadens första punkt om den ~sammanfaller med överlevarens sista
    // (< 0.5 m) → ingen dubblerad skarvpunkt. Annars behåll ≤18 m-bryggan → sammanhängande utan hopp.
    const merged: Point[] = [...oPath];
    for (const pt of aPath) {
      const last = merged[merged.length - 1];
      if (Math.hypot(pt.x - last.x, pt.y - last.y) * scale < 0.5) continue;
      merged.push(pt);
    }

    // NUMMER: behåll det LÄGSTA och sätt det EXPLICIT. Källor: mergePrompt.malNummer (fångat vid detektion,
    // tillförlitligt) + mal.nummer + ny.nummer. Utan explicit sättning kunde en stale/onumrerad överlevare
    // i markersRef (t.ex. om en refetch hann läsa tillbaka vägen INNAN numreringseffekten hade skrivit dess
    // nummer till DB) göra sammanslagen onumrerad → numreringseffekten (rad ~6150) delade då ut maxN+1
    // (buggen: nr 4 blev 6, numret är förarens adress). Explicit nummer → effekten ser den numrerad, rör den ej.
    const nrKandidater = [mal.nummer, mergePrompt.malNummer, ny.nummer].filter((n): n is number => typeof n === 'number');
    const behalletNummer = nrKandidater.length ? Math.min(...nrKandidater) : undefined;

    const kommentarer = [mal.comment, ny.comment].filter(Boolean) as string[];
    // RISA följer orört med (koordinatbaserat — inga hörn flyttas). Dual-RISA når aldrig hit (blockeras i kortet).
    const risa = (mal.risaPath && mal.risaPath.length >= 2) ? mal.risaPath
               : (ny.risaPath && ny.risaPath.length >= 2) ? ny.risaPath : undefined;

    // Behåll ALLA överlevarens fält (id, tillstånd, gpsRecorded, roadCheck …). Ändra BARA det mergen avser:
    // path (ihopsydd), nummer (lägsta, explicit), comment (join), risaPath (bevarad).
    const sammanslagen: Marker = { ...overlevare, path: merged };
    if (typeof behalletNummer === 'number') sammanslagen.nummer = behalletNummer;
    if (kommentarer.length) sammanslagen.comment = kommentarer.join('\n'); else delete (sammanslagen as any).comment;
    if (risa) sammanslagen.risaPath = risa; else delete (sammanslagen as any).risaPath;

    saveToHistory([...markersRef.current]);
    setMarkers(prev => prev
      .filter(m => String(m.id) !== String(absorberad.id))
      .map(m => String(m.id) === String(overlevare.id) ? sammanslagen : m));
    // Snapshots FÖRST → dirty-only-synken ser överlevaren som ren och absorberad som borta → skriver inget.
    persistedSnapshotRef.current.set(String(overlevare.id), JSON.stringify(sammanslagen));
    persistedSnapshotRef.current.delete(String(absorberad.id));
    persistedMarkerIdsRef.current.delete(String(absorberad.id));
    setMergePrompt(null);
    // Persistera i RÄTT ordning: COMMIT:a mergen (UPDATE-only, skapar aldrig rad) FÖRE raderingen. Håll
    // dessutom sparPagarRef sant UNDER HELA skrivningen (update + delete). Raderingen triggar en realtime-
    // DELETE → refetchMarkers, och vid en SNABB följd av merger kan en sådan (uppskjuten) refetch annars
    // fyra MITT i denna merge, läsa ett MELLANLÄGE i DB (överlevaren ännu ej uppdaterad / absorberad ännu
    // ej raderad) och REPLACE:a hela det lokala minnet med det → fel vägnummer på skärmen tills omladdning,
    // fast DB till slut blev rätt. sparPagarRef sant → refetchen SKJUTS UPP tills mergen skrivit klart och
    // läser då den färdiga DB-sanningen. Await på båda skrivningarna så flaggan släpps först när allt landat.
    sparPagarRef.current = true;
    try {
      await updateMarkerDataInDb(sammanslagen);
      await deleteMarkerFromDb(absorberad.id);
      void flyttaKommentar(markerNyckel(absorberad.id), markerNyckel(overlevare.id));   // den absorberades kommentarer följer med överlevaren (ingen blir föräldralös)
    } finally {
      sparPagarRef.current = false;
    }
  };

  // DETEKTOR: en sessions-NY basväg vars ändpunkt hamnar nära en befintlig basvägs ändpunkt → fråga.
  // Seedad vid load/refetch → bara vägar ritade/GPS:ade efter load prövas. En väg prövas EN gång (oavsett svar).
  useEffect(() => {
    if (!markersLoaded || !valtObjekt?.id) return;
    if (mergePrompt) return; // en fråga i taget
    for (const m of markers) {
      const id = String(m.id);
      if (mergeCheckedIdsRef.current.has(id)) continue;
      mergeCheckedIdsRef.current.add(id);
      if (!(m.isLine && m.lineType === 'mainRoad' && m.path && m.path.length >= 2)) continue;
      const kand = hittaMergeKandidat(m, markers);
      if (kand) {
        const dual = !!(m.risaPath && m.risaPath.length >= 2 && kand.road.risaPath && kand.road.risaPath.length >= 2);
        setMergePrompt({ nyId: m.id, malId: kand.road.id, malNummer: kand.road.nummer, nyEnd: kand.nyEnd, malEnd: kand.malEnd, dualRisa: dual });
        break;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markers, markersLoaded, valtObjekt?.id, mergePrompt]);

  const { uppdateraMatlager, startaFigur, avslutaFigur, lasMatning, angraMatning, avslutaPagaendeLage } = useRitMatLage({
    mapInstanceRef, mapLibreReady, figur, setFigur, measureMode, setMeasureMode, measureAreaMode, setMeasureAreaMode, measureLocked, setMeasureLocked, measureGeo, setMeasureGeo,
    setKorvyFollowPaused, setMenuOpen, setMenuHeight, setActiveCategory, isDrawMode, isZoneMode, currentDrawCoords, cancelDrawing, selectedSymbol, setSelectedSymbol,
    isArrowMode, setIsArrowMode, setArrowType, omradeRitning, setOmradeRitning, korLage, setKorLage, linjeRed, hogStreck, setHogStreck, hogValt, setHogValt,
  });

  // RISA-DEL via KLICK: två tapp (start + slut) längs den valda basvägen. Samma tap-mönster som
  // mätverktyget — MapLibres 'click' fyrar bara vid tap (utan drag), så drag panorerar fortfarande.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapLibreReady || !risaMarkMode) return;
    const onClick = tillatIRitlage((e: any) => {
      const ll = e?.lngLat;
      if (!ll) return;
      setRisaTaps(prev => (prev.length >= 2 ? prev : [...prev, [ll.lng, ll.lat] as [number, number]]));
    });
    map.on('click', onClick);
    map.doubleClickZoom.disable();
    return () => {
      map.off('click', onClick);
      if (map.doubleClickZoom) map.doubleClickZoom.enable();
    };
  }, [risaMarkMode, mapLibreReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // När två tapp finns → committa RISA-delen. Egen effekt (ny render) → committaRisaDel läser
  // aktuella markers, inte en stale closure.
  useEffect(() => {
    if (risaMarkMode && risaTaps.length >= 2) committaRisaDel(risaTaps[0], risaTaps[1]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [risaTaps, risaMarkMode]);

  // Rita mät-geometrin (linje/yta + punkter) från measureGeo. Effektiv yta = aktivt yt-läge
  // ELLER en låst yt-mätning (efter Klar är measureAreaMode av men måttet ska stå kvar).
  useEffect(() => {
    const yta = measureAreaMode || (measureLocked?.yta ?? false);
    uppdateraMatlager(measureGeo, yta);
  }, [measureGeo, measureAreaMode, measureLocked, mapLibreReady]); // eslint-disable-line react-hooks/exhaustive-deps
  
  // Beräkna prognos
  // Skapa smooth SVG path med cubic bezier curves
  const createSmoothPath = (points: Point[] | null | undefined, closed = false) => {
    if (!points || points.length < 2) return '';
    if (points.length === 2) {
      return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
    }
    
    // För slutna former, lägg till första punkterna i slutet
    const pts = closed ? [...points, points[0], points[1]] : points;
    
    // Använd quadratic bezier för mjukare kurvor
    let d = `M ${pts[0].x} ${pts[0].y}`;
    
    for (let i = 1; i < pts.length - 1; i++) {
      const xc = (pts[i].x + pts[i + 1].x) / 2;
      const yc = (pts[i].y + pts[i + 1].y) / 2;
      d += ` Q ${pts[i].x} ${pts[i].y}, ${xc} ${yc}`;
    }
    
    // Sista punkten (om inte stängd)
    if (!closed) {
      const last = pts[pts.length - 1];
      d += ` L ${last.x} ${last.y}`;
    }
    
    return d;
  };
  
  const renderLine = (path: Point[] | null | undefined, typeId: string | undefined) => {
    if (!path || path.length < 2) return null;
    const type = lineTypes.find(t => t.id === typeId);
    if (!type) return null;

    // Linje som matchar VIDA-kartans stil (~5px visuellt)
    // Kompensera för zoom-transform så visuell tjocklek förblir konstant
    const w = 5 / zoom;
    const dashScale = 1 / zoom;

    // Använd smooth path
    const d = createSmoothPath(path);

    if (type.striped) {
      return (
        <g key={`line-${path[0]?.x}-${path[0]?.y}-${typeId}`}>
          <path d={d} fill="none" stroke={type.color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
          <path d={d} fill="none" stroke={type.color2} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${20 * dashScale},${20 * dashScale}`} />
        </g>
      );
    } else if (type.dashed) {
      return (
        <g key={`line-${path[0]?.x}-${path[0]?.y}-${typeId}`}>
          <path d={d} fill="none" stroke={type.color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${15 * dashScale},${10 * dashScale}`} />
        </g>
      );
    } else {
      return (
        <g key={`line-${path[0]?.x}-${path[0]?.y}-${typeId}`}>
          <path d={d} fill="none" stroke={type.color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${12 * dashScale},${8 * dashScale}`} />
        </g>
      );
    }
  };

  const renderZone = (marker: Marker) => {
    const path = marker.path;
    const typeId = marker.zoneType;
    if (!path || path.length < 3) return null;
    const zone = zoneTypes.find(t => t.id === typeId);
    if (!zone) return null;
    
    // Rak path - följer exakt ritningen
    const d = path.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') + ' Z';
    const centerX = path.reduce((sum, p) => sum + p.x, 0) / path.length;
    const centerY = path.reduce((sum, p) => sum + p.y, 0) / path.length;
    
    
    // Begränsad storlek för zon-ikoner
    const iconRadius = getConstrainedSize(18);
    const iconFontSize = getConstrainedSize(16);
    const ringRadius = getConstrainedSize(26);
    const strokeW = getConstrainedSize(3);
    const borderWidth = getConstrainedSize(4);
    
    return (
      <g key={`zone-${marker.id}`}>
        {/* Fyllning */}
        <path 
          d={d} 
          fill={zone.color} 
          fillOpacity={0.2} 
          stroke="none"
        />
        {/* Streckad kant - samma stil som traktgränsen */}
        <path 
          d={d} 
          fill="none" 
          stroke={zone.color} 
          strokeWidth={borderWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.5))' }}
        />
        <path 
          d={d} 
          fill="none" 
          stroke="#fff" 
          strokeWidth={borderWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="12,12"
        />
        {/* Ikon i mitten */}
        <circle cx={centerX} cy={centerY} r={iconRadius} fill="rgba(0,0,0,0.7)" stroke={zone.color} strokeWidth={getConstrainedSize(2)} />
        <g transform={`translate(${centerX - iconFontSize/2}, ${centerY - iconFontSize/2})`} style={{ pointerEvents: 'none' }}>
          {renderIcon(zone.icon, iconFontSize, '#fff')}
        </g>
      </g>
    );
  };

  // === STYLES ===
  const colors = {
    bg: '#000000',
    surface: '#1c1c1e',
    surfaceLight: '#2c2c2e',
    text: '#fff',
    textMuted: '#8e8e93',
    green: '#30d158',
    blue: '#0a84ff',
    red: '#ff453a',
    orange: '#ff9f0a',
  };

  // Är ritläge aktivt? Blockerar klick på befintliga element
  const isInDrawingMode = isDrawMode || isZoneMode || isArrowMode || !!selectedSymbol || measureMode || measureAreaMode;

  // === MASKINLÄGE-LAGER: gul banner, svart täckskikt, felskärm, startsekvens ===
  // Ritas i BÅDA grenarna nedan (objektlistan OCH kartan). Förut låg bannern och overlayen bara i kart-
  // grenen, så förarlistan visades utan gul rand/Avsluta — och sekvensen kunde inte täcka objektlistan.
  const maskinLager = (
    <>
      {/* Mäter alltid, tyst (lib/fart/fartLogg). Rutan syns bara med ?fart=1 — förarna ska inte se något på skärmen. */}
      <FartMatare visa={fartMatarePa} karta={() => mapInstanceRef.current} bakgrund={mapType} lager={overlays as Record<string, boolean | undefined>} topp={testlage ? TESTBANNER_HOJD_PX : 0}
        namn={(id) => (wmsLayers as any[]).find((l) => l.id === id)?.name ?? (KARTLAGER_NAMN as Record<string, string>)[id] ?? id} />
      {/* === "ÖPPNA SOM MASKIN"-BANNER (neutral grå, över allt) — får aldrig förväxlas med skarpt läge. Inte orange: orange är hytten-kortets färg för ett besök. === */}
      {testlage && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, zIndex: 9200,
          background: FARG.upphojt, color: FARG.text, boxSizing: 'border-box', height: `calc(env(safe-area-inset-top, 0px) + ${TESTBANNER_HOJD_PX}px)`,
          padding: 'calc(env(safe-area-inset-top, 0px) + 6px) 14px 6px',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px',
          fontSize: '13px', fontWeight: 800, letterSpacing: '0.3px', textAlign: 'center',
          boxShadow: '0 2px 10px rgba(0,0,0,0.4)',
        }}>
          <span>⚠ Visar som maskin: {startMaskinNamn || testlage.maskinId}<span data-testid="test-langtryck-tips" style={{ fontWeight: 600 }}>{skotarKorvy && prickLage && hogarPa ? ' · håll fingret på kartan = rita runt högar' : ' · håll fingret på kartan = flytta mig'}</span></span>
          {skotarLassAktiv && (
            <button type="button" data-testid="skotar-provkor" onClick={() => skotarLass.provkorLossning(skotarValtAvlagg)}
              style={{ background: FARG.fyllning, color: FARG.text, border: 'none', borderRadius: '8px', padding: '3px 10px', fontSize: '12px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
              Provkör lossning
            </button>
          )}
          {skotarLassAktiv && (() => {
            // Ställ maskinen vid ett avlägg (utan GPS): först det som är tryckt på kartan, annars nästa i listan för varje tryck. "Kör ut" flyttar den 200 m därifrån.
            const lista = skotarLass.avlagg;
            if (lista.length === 0) return null;
            const nu = testStallVidAvlagg ? lista.find((a) => a.id === testStallVidAvlagg) ?? null : null;
            const nasta = nastaTestAvlagg(lista, skotarValtAvlagg, testStallVidAvlagg)!;
            const knappStil = { background: FARG.fyllning, color: FARG.text, border: 'none', borderRadius: '8px', padding: '3px 10px', fontSize: '12px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' } as const;
            return (
              <>
                <button type="button" data-testid="test-stall-vid-avlagg" data-avlagg={nasta.id}
                  onClick={() => { setTestStallVidAvlagg(nasta.id); flyttaTestPosition(nasta.lat, nasta.lng); }} style={knappStil}>
                  Stå vid {nasta.nummer ? `avlägg ${nasta.nummer}` : 'avlägg'}
                </button>
                {nu && (
                  <button type="button" data-testid="test-kor-ut"
                    onClick={() => { const ut = kalUtPunkt(nu); setTestStallVidAvlagg(null); flyttaTestPosition(ut.lat, ut.lng); }} style={knappStil}>
                    Kör ut
                  </button>
                )}
              </>
            );
          })()}
          {skotarKorvy && (
            <button type="button" data-testid="skotar-provkor-morgonkort" onClick={skotarVader.provkorKort}
              style={{ background: FARG.fyllning, color: FARG.text, border: 'none', borderRadius: '8px', padding: '3px 10px', fontSize: '12px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
              Visa morgonkort
            </button>
          )}
          <button type="button" data-testid="test-flytta-mig" aria-pressed={testFlyttaMig} onClick={() => setTestFlyttaMig((v) => !v)}
            style={{ background: testFlyttaMig ? FARG.text : FARG.fyllning, color: testFlyttaMig ? FARG.bg : FARG.text, border: 'none', borderRadius: '8px', padding: '3px 10px', fontSize: '12px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
            {testFlyttaMig ? 'Tryck på kartan' : 'Flytta mig hit'}
          </button>
          <button type="button" onClick={avslutaTestlage}
            style={{ background: FARG.fyllning, color: FARG.text, border: 'none', borderRadius: '8px', padding: '3px 10px', fontSize: '12px', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
            Avsluta
          </button>
        </div>
      )}

      {/* /maskin: HELSVART (ingen logga, ingen text) tills behörighet/maskin är bekräftade och sekvensens eget
          svarta täckskikt tar över — identiskt utseende, så inget hoppar. */}
      {maskinSomTackSvart && <StartSvartSkarm namn={startMaskinNamn || maskinSomParam} kartaFinns={false} />}

      {/* /maskin: ärlig felskärm — loggan visas bara i felskärmarna (ej behörig / okänd maskin / laddning fastnade) */}
      {maskinSomParam && maskinSomBeslut.typ === 'avvisa' && (
        <MaskinSomFelSkarm text={maskinSomFelText(maskinSomBeslut.skal, maskinSomParam)} onTillbaka={avslutaTestlage} />
      )}

      {/* MASKINFRÅGAN: serial-GPS men ingen maskin vald → helskärm "Vilken maskin är det här?" (stora knappar, bara aktiva
          maskiner). Valet sparas (enhet_maskin_id) och startsekvensen tar över; frågan kommer inte tillbaka. Inte svart. */}
      {maskinFragaSynlig && (
        <VilkenMaskinSkarm
          maskiner={valbaraMaskiner(dimMaskiner, idagISOStr)}
          status={dimMaskinerStatus}
          onVald={(maskinId) => { valjEnhetMaskin(maskinId); setValjMaskinBegard(false); }}
          onForsokIgen={forsokIgenRegister}
          onTillAppen={tillAppen}
        />
      )}

      {/* STARTEN KAN INTE FORTSÄTTA (registret gick inte att hämta / maskinen finns inte / roll saknas): vad som saknas + en väg vidare. */}
      {startHinderNu && !maskinFragaSynlig && !(maskinSomParam && maskinSomBeslut.typ === 'avvisa') && (
        <MaskinFelSkarm
          text={startHinderNu.text}
          knappar={startHinderNu.knappar
            .filter((k) => !(testlage && k === 'valj-maskin'))   // "öppna som maskin" kan inte välja om en annan dators maskin
            .map((k) => k === 'forsok-igen'
              ? { etikett: 'Försök igen', onClick: forsokIgenRegister }
              : k === 'valj-maskin'
                ? { etikett: 'Välj maskin', onClick: valjMaskinIgen }
                : { etikett: 'Till appen', onClick: testlage ? avslutaTestlage : tillAppen, primar: false })}
        />
      )}

      {/* === MASKINDATOR-STARTSEKVENS (svart → översikt → EN flyTo → objekt) — bara i maskinläge === */}
      {maskinlage && enhetMaskinId && startOverlayAktiv && startFasNu && startOverlaySynlig(startFasNu) && (() => {
        const radNu = startRadText(startFasNu, { posMs: startPosMs, kartaRedoMs: startKartaRedo, nuMs: startSekvensNu, objekt: { namn: valtObjekt?.namn ?? null, m3kvar: startM3Kvar } });
        if (radNu) startRadSenasteRef.current = radNu;
        const radText = radNu ?? startRadSenasteRef.current;   // behåll texten medan raden tonar ut
        const radVisa = radNu != null;
        const radIngenFix = radText === 'GPS saknas';
        return (
          <>
            {/* HELSVART täckskikt (ingen logga, ingen text): opakt medan kartan laddar, tonar sedan ut så kartan
                "tonar upp ur svart". */}
            <StartSvartSkarm synlig={startCoverSynlig(startFasNu)} namn={startMaskinNamn || maskinSomParam} kartaFinns={!!valtObjekt} />
            {/* Nedre rad: "Söker GPS" (utzoomad utan fix) → "GPS saknas" (efter 60 s, står kvar) och
                "<objekt> – N m³ kvar" FÖRST när kameran landat (tonar bort efter 5 s). */}
            {radText && (
              <div style={{
                position: 'fixed', left: '50%', transform: 'translateX(-50%)',
                bottom: 'calc(env(safe-area-inset-bottom, 0px) + 28px)', zIndex: 9001,
                background: radIngenFix ? 'rgba(255,159,10,0.95)' : 'rgba(28,28,30,0.92)',
                color: radIngenFix ? '#1a1200' : '#fff',
                borderRadius: '12px', padding: '10px 18px', fontSize: '14px', fontWeight: 600,
                whiteSpace: 'nowrap', boxShadow: '0 6px 24px rgba(0,0,0,0.4)',
                opacity: radVisa ? 1 : 0, transition: 'opacity 450ms ease',
              }}>
                {radText}
              </div>
            )}
          </>
        );
      })()}
    </>
  );

  // Maskinläge, medan sekvensen är svart: kartan skapas REDAN i översiktens kamera (maskinens position, utzoomad, pitch 0) —
  // då hämtar den de rutor som ska synas direkt, och översikts-steget behöver inte vänta på en andra omgång rutor.
  const kartStart = (maskinlage && startFasNu === 'svart') ? startPosRef.current : null;

  // "Inget objekt här — Starta jobb?" ligger över FÖRARLISTAN (det är där maskindatorn står när inget objekt matchade). Svarar ingen loggas spåret ändå (objekt_id NULL).
  const ingetObjektKortEl = ingetObjektKort ? (
    <IngetObjektKort
      lat={ingetObjektKort.lat} lng={ingetObjektKort.lng} roll={ingetObjektKort.roll}
      sparar={ingetObjektSparar} fel={ingetObjektFel} horTillForslag={ingetObjektHorTill}
      onStarta={startaJobbFranKort}
      onLista={() => { setIngetObjektKort(null); setIngetObjektFel(null); }}
    />
  ) : null;

  // Välj ett objekt ur listan (arket/panelen) → kartan öppnas på det. Kart-origot sätts av centrerings-effekten på valtObjekt.id.
  const valjObjektUrLista = (obj: any) => {
    setObjektListaOppen(false);
    if (valtObjekt?.id === obj.id) return;   // samma objekt: stängs som förut, och kartan går tillbaka till vyn den hade (useObjektPrickar)
    markeraListVal();                        // ett annat objekt: svepet till det tar kameran (useObjektFlyg) — ingen återgång
    svepFranListaRef.current = true;         // kartan står i översikten: ingen jump till objektet först, bara svepet
    setValtObjekt(obj);
    setPan({ x: screenSize.width / 2, y: screenSize.height / 2 });
    setZoom(1);
  };

  // Maskinläge (maskindator / "öppna som maskin"): tryck på ett objekt öppnar det i KÖRVYN, som på maskindatorn — inte i planeringskartan.
  // Rollen följer den bundna maskinens typ ur MASKINREGISTRET; är den okänd öppnas ingenting på gissning (en skördare får inte skotarens
  // körvy och hyttspår). Samma handling oavsett vilken lista föraren valde i (ObjektKartaTom eller den gamla ObjektValjare).
  const valjObjektIMaskin = (obj: any) => {
    if (!enhetRoll) {
      visaBesked(dimMaskinerStatus === 'laddar'
        ? 'Maskinregistret hämtas — försök igen om en stund.'
        : 'Maskinens roll saknas i maskinregistret, så körvyn kan inte öppnas.');
      return;
    }
    oppnaKorvyPa(obj, enhetRoll);
    // Föraren valde själv → det här är startobjektet tills hen väljer ett annat (aldrig i "öppna som maskin").
    if (!testlage) sattSenasteObjekt(enhetMaskinId, obj.id);
    // Kart-origot (mapCenter/mapZoom + kamera) sätts av centrerings-effekten på valtObjekt.id.
    setPan({ x: screenSize.width / 2, y: screenSize.height / 2 });
    setZoom(1);
  };

  // Visa objektväljaren om inget objekt är valt
  if (!valtObjekt) {
    // Planeringsvyn (telefon/dator, inte körvy) OCH maskinläget: kartan med alla objekt som prickar och listan ovanpå — första gången, när objektet
    // är borttaget/avslutat, eller när föraren tryckt Byt objekt i maskinlådan. Listan kan inte stängas (inget objekt bakom). Under inläsningen av
    // adressens/minnets objekt visas inget alls (aldrig en lista som blinkar förbi).
    if (anvandObjektListaUtanObjekt({ maskinlage, maskinSom: !!maskinSomParam, korvyActive })) {
      const visaListan = planeringsObjektAktiv ? planeringsStartKlar : (enhetMaskinLast && !medarbetareLaddar);
      const listMaskin = maskinlage
        ? { maskinId: enhetMaskinId, klararTyp: dimMaskiner.find((m) => m.maskin_id === enhetMaskinId)?.klarar_typ ?? null }
        : undefined;
      return (
        <>
          {visaListan ? (
            // Kartan med alla objekt som prickar och listan ovanpå (lib/objektKarta) — aldrig en svart tom yta. Listan går inte att stänga här.
            <ObjektKartaTom onValj={maskinlage ? valjObjektIMaskin : valjObjektUrLista} onNavigera={(o) => { startaNavigering(o); }} maskin={listMaskin} />
          ) : (
            <div data-testid="planering-utan-objekt" style={{ position: 'fixed', inset: 0, background: FARG.bg, color: FARG.text2, fontFamily: FONT, display: 'flex', alignItems: 'center', justifyContent: 'center', ...TYP.meta }}>
              Hämtar objekt…
            </div>
          )}
          {maskinLager}
          {ingetObjektKortEl}
        </>
      );
    }
    return (
      <>
      {/* Gula bannern ryms i layoutens toppmarginal (LAYOUT.topbar; TopBar är dold här) → ingen extra padding */}
      <ObjektValjare
        forareFilter={visaForarlista(isForare, maskinlage) ? { medarbetareId: effectiveMedarbetare?.id ?? '' } : undefined}
        enhetMaskinId={enhetMaskinId}
        onStartObjekt={visaForarlista(isForare, maskinlage) ? handleStartKorningForObjekt : undefined}
        onSelectObjekt={(obj) => {
          // Hit kommer bara det som inte är maskinläge (maskinläget har kartan med listan ovan) — men skulle det ändå vara det: samma handling.
          if (maskinlage) { valjObjektIMaskin(obj); return; }
          setValtObjekt(obj);
          // Kart-origot (mapCenter/mapZoom + kamera) sätts av centrerings-effekten på valtObjekt.id
          // — EN väg för ALLA sätt att välja objekt (ObjektVäljaren, auto-val, starta körning).
          setPan({ x: screenSize.width / 2, y: screenSize.height / 2 });
          setZoom(1);
        }}
        onNavigera={(lat, lng) => {
          window.open(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`, '_blank');
        }}
      />
      {maskinLager}
      {ingetObjektKortEl}
      </>
    );
  }


  // Toppbannern finns kvar för skotningens "Markera utkört" (skotningsspåret äger den). Rita, mät, placera och Nytt område har sin rad längst ner.
  const activeMode: { label: string; onExit: () => void; exitLabel: string; onDone?: () => void; doneLabel?: string } | null =
    (skotningDrawing && !skotningPanel) ? {
      label: 'Markera utkört',
      onExit: () => {
        setSkotningDrawing(false);
        const map = mapInstanceRef.current;
        if (map) {
          map.dragPan.enable();
          map.scrollZoom.enable();
          if (map.touchZoomRotate) map.touchZoomRotate.enable();
        }
      },
      exitLabel: 'Avsluta',
      // "Klar" sluter ringen (visas när ≥3 hörn satts) — samma som tryck nära första hörnet
      onDone: skotningPunkter >= 3 ? () => { if (navigator.vibrate) navigator.vibrate(12); skotningFinalizeRef.current?.(); } : undefined,
      doneLabel: 'Klar',
    } : null;

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: colors.bg,
      fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif',
      color: colors.text,
      overflow: 'hidden',
      // Blockera textmarkering och kopiera-meny
      WebkitUserSelect: 'none',
      userSelect: 'none',
      WebkitTouchCallout: 'none',
      WebkitTapHighlightColor: 'transparent',
    }}>
      {/* === GLAS på kartans flytande kontroller (klassen .glas, lib/design/tokens GLAS) === */}
      <GlasStil />
      {/* === APPLE PRESS-FEEDBACK === */}
      <style>{`
        .press-scale { transition: transform 0.12s cubic-bezier(0.32, 0.72, 0, 1); }
        .press-scale:active { transform: scale(0.94); }
        .press-row { transition: background 0.1s ease; }
        .press-row:active { background: rgba(255,255,255,0.1) !important; }
        .press-dim:active { filter: brightness(0.88); }
        .btn-press { transition: transform 0.1s ease; }
        .btn-press:active { transform: scale(0.96); }
        /* Markera utkört-ritläge: crosshair via stylesheet-!important så den vinner över
           MapLibres inline cursor (.maplibregl-interactive{cursor:grab} + drag-handlers),
           utan att jaga varje event MapLibre rör cursorn på. */
        .maplibregl-canvas-container.skotning-rita,
        .maplibregl-canvas-container.skotning-rita .maplibregl-canvas,
        .maplibregl-canvas-container.mat-kors,
        .maplibregl-canvas-container.mat-kors .maplibregl-canvas { cursor: crosshair !important; }
      `}</style>

      {/* Maskinläge-lagret (banner, täck-logga, felskärm, startsekvens) — definieras före early-return */}
      {maskinLager}

      {/* MINIKARTAN: raden (räknare + Ångra), kantvarningen och Viktigt ritas i det flytande fönstret (portaler); kartan själv ligger redan där. */}
      {mini.handtag && createPortal(
        <MiniRad
          hogstubbar={pillHogstubbar} evighetstrad={pillEvighetstrad}
          ikonHogstubbe={renderIcon('highstump', 20, '#fff')} ikonEvighetstrad={renderIcon('eternitytree', 20, '#fff')}
          onHogstubbe={() => placeraVidMaskinen('highstump')} onEvighetstrad={() => placeraVidMaskinen('eternitytree')}
          angra={korvyKvitto ? { text: korvyKvitto.text, ton: korvyKvitto.ton, onAngra: korvyKvitto.markerId != null && korvyKvitto.ton === 'ok' ? angraKvitto : undefined } : null}
          kartaStora={mini.kartaStora} onVaxlaKarta={mini.vaxlaKarta}
        />, mini.handtag.rad)}
      {mini.kartaIMini && mini.handtag && createPortal(
        <>
          <MiniVarning handelse={mini.varning?.h ?? null} nyckel={mini.varning?.nyckel ?? 0} onSlut={mini.nollaVarning} />
          {!harGpsPos && <MiniIngenPosition />}
          <LarmAvstandContext.Provider value={{ gps, hamta: larm.avstandNu }}>
            <MiniLarm
              kort={korvyActive ? larm.kort : null} fler={larm.fler}
              riktning={larm.kort?.bearing != null ? korvyRiktning(larm.kort.bearing, korvyHeading) : null}
              roll={malbildRoll}
              kanSett={!!larm.settRad && !!larm.kort && larm.settRad.id === larm.kort.id}
              onSett={larm.kvittera} onVisaMalbild={setLarmMalbildOppen}
              foton={larmFotonFor(larm.kort?.id)}
            />
          </LarmAvstandContext.Provider>
        </>, mini.handtag.over)}
      {/* LARMRAMEN i minifönstret: en lugn, fast ram runt HELA fönstret (också räknarraden) i larmets färg — fara så länge maskinen är nära, övrigt tills Uppfattat (Martin 2026-12-14). Portalad till fönstrets body. */}
      {mini.kartaIMini && mini.handtag && (() => { const f = larmRamFarg(korvyActive ? larm.kort : null, !!larm.settRad && !!larm.kort && larm.settRad.id === larm.kort.id, korvyActive && larm.faraYtaInne); return f ? createPortal(<LarmRam farg={f} />, mini.handtag.doc.body) : null; })()}
      {/* Fönstret stängdes av en omladdning (eller krysset): det går inte att öppna igen utan ett tryck — här är trycket. */}
      {mini.mojlig && mini.oppnaIgen && !mini.handtag && korvyActive && valtObjekt && (
        <button type="button" data-testid="oppna-minikartan-igen" className="press-scale glas" onClick={() => { void mini.oppna(); }}
          style={{ position: 'fixed', top: underTopbar(AVSTAND.xl), left: '50%', transform: 'translateX(-50%)', zIndex: 140, minHeight: 44, padding: `0 ${AVSTAND.l}px`, borderRadius: RADIE.knapp, border: 'none', color: FARG.text, cursor: 'pointer', fontFamily: 'inherit', ...TYP.listtitel }}>
          Öppna minikartan igen
        </button>
      )}

      <MaskinLada
        maskinlage={maskinlage} maskinMenyOppen={maskinMenyOppen} maskinMenyBegard={maskinMenyBegard} startMaskinNamn={startMaskinNamn}
        valtObjekt={valtObjekt} tillObjektlistan={tillObjektlistan} setMaskinMenyOppen={setMaskinMenyOppen}
        setActiveCategory={setActiveCategory} setMenuOpen={setMenuOpen} mini={mini} korvyActive={korvyActive}
      />

      {/* === MINIMAL HEADER === */}
      {true && (
        <div style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          // Den gula testbannern ("Visa som maskin", /maskin?som=) ligger över toppen: rutan flyttas ner under den, annars skärs den av.
          padding: `calc(env(safe-area-inset-top, 0px) + 12px${testlage ? ` + ${TESTBANNER_HOJD_PX}px` : ''}) 16px 12px`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          zIndex: 100,
          pointerEvents: 'none',
        }}>
          {/* Hem-knapp. I MASKINLÄGE öppnar den maskinlådan ovanpå kartan (Byt objekt överst, sedan samma vyer som startsidan;
              "Till kartan" stänger) — föraren lämnar aldrig kartan och hamnar aldrig i en meny hen inte hittar tillbaka från.
              Annars: appens startsida. */}
          {(() => {
            const hemStil: React.CSSProperties = {
              pointerEvents: 'auto',
              width: '44px',
              height: '44px',
              borderRadius: '22px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              textDecoration: 'none',
              flexShrink: 0,
              padding: 0,
              cursor: 'pointer',
            };
            const hemIkon = (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 12 L12 3 L21 12" />
                <path d="M5 10 L5 21 L19 21 L19 10" />
              </svg>
            );
            // Kom man hit från Översikten ("Visa på kartan" i Min plan) står "‹ Översikt" först — tillbaka till samma plan och trakt
            // (Martin 2026-11-06: "när jag hamnar på kartan ska jag kunna back och komma till översikten igen").
            const tillbaka = tillbakaOversikt ? (
              <Link href={tillbakaOversikt} data-testid="tillbaka-oversikt" className="press-scale glas"
                style={{ ...hemStil, width: 'auto', padding: `0 ${AVSTAND.m}px`, color: FARG.text, ...TYP.listtitel }}>
                ‹ Översikt
              </Link>
            ) : null;
            return <>{tillbaka}{maskinlage ? (
              <button type="button" aria-label="Meny" aria-haspopup="dialog" data-testid="hem-maskinmeny" className="press-scale glas glas-ikon" onClick={() => setMaskinMenyOppen(true)} style={hemStil}>
                {hemIkon}
              </button>
            ) : (
              <Link href="/" aria-label="Hem" className="press-scale glas glas-ikon" style={hemStil}>
                {hemIkon}
              </Link>
            )}</>;
          })()}

          {/* KÖRVY: objektpillen med tre tryckytor — namn (objektinfo) | Högstubbar n/krav | Evighetsträd n/krav (räknarna sätter en
              markering på maskinens position). Planeringsvyn behåller sin gamla pill nedan, oförändrad. */}
          {korvyActive && valtObjekt ? (
            <KorvyObjektPill
              namn={valtObjekt.namn}
              hogstubbar={pillHogstubbar}
              evighetstrad={pillEvighetstrad}
              namnUnder={omradeNu && framsteg && framsteg.omraden.length > 1 ? omradeNu.namn : null}
              namnHandling={produktionKan ? 'Tryck för produktion' : undefined}
              smal={screenSize.width < 640}
              ikonHogstubbe={renderIcon('highstump', 18, '#fff')}
              ikonEvighetstrad={renderIcon('eternitytree', 18, '#fff')}
              orangeKant={!!visarSomForare}
              visaRaknare={!skotarKorvy}
              prefix={visarSomForare && simuleradForare ? <span style={{ color: '#ff9f0a', fontWeight: 600, marginRight: 6 }}>👁 {simuleradForare.namn.split(' ')[0]} ·</span> : undefined}
              kvar={skotarLassAktiv && (skotarLass.avslut || skotarLass.skotningAvslutad)
                ? { text: 'Färdigskotad', klar: null, onTryck: () => setSkotarFardigOppet(true) }
                : skotarLassAktiv && skotarLass.sammanfattning
                  ? { text: skotarLass.sammanfattning.kvarText, klar: skotarLass.sammanfattning.klarText, onTryck: () => setSkotarKvarOppet(true) }
                  : null}
              massa={massaPill ? { etikett: pillEtikett(massaPill.dag, massaLangd.idag), varde: meterText(massaPill.cm), onTryck: () => setMassaArkOppet(true) } : massaLasfel ? { etikett: 'Massa', varde: '–', onTryck: () => setMassaArkOppet(true) } : null}
              onNamn={() => { if (produktionKan) { setTraktOversiktOpen(false); setProduktionOppen(true); } else setTraktOversiktOpen(o => !o); }}
              onHogstubbe={() => placeraVidMaskinen('highstump')}
              onEvighetstrad={() => placeraVidMaskinen('eternitytree')}
            />
          ) : (
          /* Objekt-pill (glasig). Tryck → traktöversikten (Stefans snabbkoll). "Visa som"-läge
              behåller orange border + prefix; VY-växlaren bor kvar i +-menyn (listan Planerare/Visa som X). */
          <div
            role="button"
            tabIndex={0}
            data-testid="objekt-pill"
            className="glas"
            aria-label={objektListaVal ? 'Byt objekt' : undefined}
            aria-haspopup={objektListaVal ? 'dialog' : undefined}
            aria-expanded={objektListaVal ? objektListaOppen : undefined}
            onClick={() => { if (objektListaVal) setObjektListaOppen(true); else setTraktOversiktOpen(o => !o); }}
            onKeyDown={(e: React.KeyboardEvent) => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (objektListaVal) setObjektListaOppen(true); else setTraktOversiktOpen(o => !o); }
            }}
            style={{
            pointerEvents: 'auto',
            flex: '0 1 auto',
            maxWidth: 'calc(100% - 120px)',
            padding: '10px 18px',
            borderRadius: '22px',
            ...(visarSomForare ? { border: '1px solid #ff9f0a' } : null),   // "Visa som": orange kant går före glasets
            color: '#fff',
            fontSize: '15px',
            fontWeight: '600',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            letterSpacing: '-0.2px',
            textAlign: 'center',
            cursor: 'pointer',
          }}>
            {visarSomForare && simuleradForare && (
              <span style={{ color: '#ff9f0a', fontWeight: '600', marginRight: 6 }}>
                👁 {simuleradForare.namn.split(' ')[0]} ·
              </span>
            )}
            {valtObjekt ? (
              <>
                <span>{valtObjekt.namn}</span>
                {klarChip && (
                  /* "N kvar" (orange) / "Redo att skicka" (vit) / "Klar" (grön, först när trakten skickats) under planeringen. Ett tryck öppnar Klar med trakten? direkt — kortet öppnas alltid vid tryck. */
                  <span role="button" tabIndex={0} data-testid="objekt-pill-klar" data-ton={klarChip.ton} aria-label={`Klar med trakten? ${klarChip.text}`}
                    onClick={(e) => { e.stopPropagation(); setObjektListaOppen(false); setInfoStartVy('klar'); setTraktOversiktOpen(true); }}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setObjektListaOppen(false); setInfoStartVy('klar'); setTraktOversiktOpen(true); } }}
                    style={{ marginLeft: AVSTAND.s, fontWeight: '600', color: klarChip.ton === 'orange' ? FARG.orange : klarChip.ton === 'gron' ? FARG.gron : FARG.text }}>
                    · {klarChip.text}
                  </span>
                )}
                {planMiljoText && (
                  /* Högstubbar och evighetsträd som i maskinen (Martin 2026-11-02): "Högstubbar 3/8 · Evighetsträd 8/26", grönt när kravet är uppfyllt. Tryck = På trakten. */
                  <span role="button" tabIndex={0} data-testid="objekt-pill-miljo" aria-label={`${planMiljoText.map((d) => d.text).join(', ')}. Tryck för listan På trakten`}
                    onClick={(e) => { e.stopPropagation(); setObjektListaOppen(false); setInfoStartVy('om'); setTraktOversiktOpen(true); }}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setObjektListaOppen(false); setInfoStartVy('om'); setTraktOversiktOpen(true); } }}
                    style={{ marginLeft: AVSTAND.s, fontWeight: '600' }}>
                    {planMiljoText.map((d) => (
                      <span key={d.text} style={{ color: d.klar ? FARG.gron : FARG.text }}> · {d.text}{d.klar ? ' ✓' : ''}</span>
                    ))}
                  </span>
                )}
                {(valtObjekt.areal || valtObjekt.typ || certTyper(valtObjekt.cert).length > 0) && (
                  <span style={{ fontWeight: '400', color: 'rgba(255,255,255,0.65)' }}>
                    {valtObjekt.areal ? ` · ${svTal(valtObjekt.areal, 2)} ha` : ''}
                    {valtObjekt.typ ? ` · ${valtObjekt.typ === 'slutavverkning' ? 'Slutavv.' : valtObjekt.typ === 'gallring' ? 'Gallring' : (objektHuvudtyp(valtObjekt) ? typLabel(objektHuvudtyp(valtObjekt)) : valtObjekt.typ)}` : ''}
                    {/* Certifieringen syns direkt i namnfältet (Martin 2026-11-05, Bondeskog: "det står inget om att det är PEFC") — samma tolkning som ⓘ och överblicken (certTyper). */}
                    {certTyper(valtObjekt.cert).length > 0 && <span data-testid="objekt-pill-cert"> · {certTyper(valtObjekt.cert).join(' och ')}</span>}
                  </span>
                )}
              </>
            ) : 'Inget objekt'}
            {objektListaVal && (
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" style={{ marginLeft: AVSTAND.xs, verticalAlign: '-2px', opacity: 0.7 }}><path d="M6 9 L12 15 L18 9" /></svg>
            )}
          </div>
          )}

          {/* Platshållare där nödlägesknappen satt — håller objekt-pillen centrerad (körvy på telefon: pillen får hela bredden i stället) */}
          {objektListaVal || skotarKorvy || instruktionerAktiv ? (
            /* Objektinfon (traktöversikten) hade pillen som enda ingång — nu bär pillen "byt objekt", så infon får en egen knapp på platshållarens plats. */
            <button type="button" data-testid="objektinfo-knapp" aria-label="Objektinfo" aria-expanded={traktOversiktOpen} className="press-scale glas glas-ikon"
              onClick={() => {
                setObjektListaOppen(false);
                // Oplanerad trakt med något kvar: ⓘ öppnar direkt "Klar med trakten?" (GÖRA) — informationskortet nås därifrån via "Om trakten".
                if (!traktOversiktOpen && klarGaller && klarDataKlart && valtObjekt?.status === 'oplanerad' && klarStatus.antalKvar > 0) setInfoStartVy('klar');
                setTraktOversiktOpen(o => !o);
              }}
              style={{ pointerEvents: 'auto', width: '44px', height: '44px', borderRadius: '22px',
                display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, padding: 0, cursor: 'pointer' }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11 V16.5" /><circle cx="12" cy="7.8" r="0.6" fill="#fff" /></svg>
            </button>
          ) : (
            !(korvyActive && screenSize.width < 640) && <span style={{ width: '44px', flexShrink: 0 }} aria-hidden="true" />
          )}
        </div>
      )}

      {/* Objekt utan position — VARNA, rita inte. Fällningsradien kan inte beräknas → aldrig tyst. */}
      {objektSaknarPosition && (
        <div style={{ position: 'fixed', top: 'calc(env(safe-area-inset-top, 0px) + 60px)', left: 12, right: 12, zIndex: 620,
          background: 'rgba(255,59,48,0.96)', color: '#fff', borderRadius: 12, padding: '11px 13px',
          display: 'flex', alignItems: 'flex-start', gap: 10, boxShadow: '0 8px 26px rgba(0,0,0,0.45)',
          fontFamily: "-apple-system,BlinkMacSystemFont,'SF Pro Display',system-ui,sans-serif" }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" style={{ flexShrink: 0, marginTop: 1 }}><path d="M10.3 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.7 3.86a2 2 0 0 0-3.42 0Z" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
          <div style={{ flex: 1, minWidth: 0, fontSize: 13, lineHeight: 1.4 }}>
            <div style={{ fontWeight: 700 }}>Objektet saknar position</div>
            <div style={{ opacity: 0.92 }}>Kartmarkeringar visas inte och avståndsvarningar (fällningsradie) fungerar inte här. Lita inte på en lugn skärm — kontrollera hinder manuellt.</div>
          </div>
        </div>
      )}

      {/* In-app PDF-läsvy — traktdirektiv/stämplingslängd öppnas HÄR, aldrig via nedladdning/extern flik. */}
      {pdfDok && <PdfLasare signedUrl={pdfDok.url} titel={pdfDok.titel} onClose={() => setPdfDok(null)} />}
      {foraldralosOppen && (
        <ForaldralosaKommentarer grupper={foraldralosa} logg={foraldralosLogg} minId={currentMedarbetare?.id ?? null} arAdmin={isAdminRiktig}
          onAterstall={aterstallForaldralos} onTaBort={taBortForaldralos} onStang={() => setForaldralosOppen(false)} />
      )}
      {raderaKommentarFraga && (
        <RaderaKommentarFraga rader={raderaKommentarFraga.rader} onAvbryt={() => setRaderaKommentarFraga(null)}
          onRadera={raderaMedKommentar}
          onFlytta={raderaKommentarFraga.rader.some((r) => !r.aldre) ? raderaOchFlytta : undefined}
          kanTaBort={raderaKommentarFraga.rader.filter((r) => !r.aldre).every((r) => r.kanRadera)} />
      )}

      {/* === OBJEKTINFO (ⓘ) — kortet, Om trakten och Mer (components/planering/{ObjektInfo,ObjektKort,OmTrakten,MerMeny}.tsx, lib/objektKort.ts).
          Info och verktyg är skilda: kortet säger vad trakten är och vad föraren ska veta, menyvalen bor i Mer. Ark nerifrån under 900 px, panel från höger
          från 900 px (samma ram som objektlistan). Sidan lämnar komponenten monterad efter en stängning (senaste innehållet ligger i en ref) så ramen
          hinner glida ut. === */}
      {(() => {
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
          const lt: any = lineTypes.find(l => l.id === t);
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
        const vidaAvlaggMark: KartMarkering[] = klarVidaPunkter.filter((a) => a.lat != null && a.lng != null).map((a, i) => (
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
          if (m.isMarker) { slag = 'symbol'; typ = m.type || 'default'; namn = markerTypes.find(t => t.id === m.type)?.name || typ; pos = svgToLatLon(m.x, m.y); }
          else if (m.isLine && m.lineType && m.lineType !== 'boundary') { slag = 'linje'; typ = m.lineType; namn = lineTypes.find(l => l.id === typ)?.name || typ; if (Array.isArray(m.path) && m.path.length) { pos = mitt(m.path); geometri = heltSpar(m.path); } }
          else if (m.isZone) { slag = 'zon'; typ = m.zoneType || 'zone'; namn = zoneTypes.find(z => z.id === m.zoneType)?.name || typ; if (Array.isArray(m.path) && m.path.length) { pos = mitt(m.path); geometri = heltSpar(m.path); } }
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
              {m.slag === 'linje' ? (m.typ === 'mainRoad' && arBasvagFarg(m.farg) ? <span style={{ width: AVSTAND.l + AVSTAND.xs, height: AVSTAND.xs, borderRadius: AVSTAND.xs / 2, background: basvagFargHex(m.farg), flexShrink: 0 }} /> : linjeSwatch(m.typ)) : <span style={{ width: AVSTAND.l + AVSTAND.xs, height: AVSTAND.m, borderRadius: AVSTAND.xs, background: (zoneTypes.find(z => z.id === m.typ) as any)?.color || FARG.text3 }} />}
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
        const namnForId = (id: string | null) => { const n = id ? medarbetareLista.find((m) => m.id === id)?.namn : null; return n ? n.split(' ')[0] : null; };
        const maskinAlt = (roll: 'skordare' | 'skotare') => {
          const lista: { id: string; namn: string; varning?: string }[] = maskinerForRoll(roll).map((m) => ({ id: m.maskin_id, namn: maskinModell(m) || m.maskin_id }));
          // Redan vald maskin som inte längre passar (såld, eller klarar inte trakttypen) visas ändå, med skälet — den får aldrig försvinna tyst ur valet.
          const vald = roll === 'skordare' ? infoSkordareMaskinId : infoSkotareMaskinId;
          if (vald && !lista.some((m) => m.id === vald)) {
            const m = dimMaskiner.find((d) => d.maskin_id === vald);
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
          if (a.skordareTimmar !== undefined) setManuellPrognos((prev) => ({ ...prev, skordare: a.skordareTimmar! }));
          if (a.skotareTimmar !== undefined) setManuellPrognos((prev) => ({ ...prev, skotare: a.skotareTimmar! }));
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
          if (Object.keys(skriv).length > 0) setManuellPrognos((prev) => ({ ...prev, ...skriv }));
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
          onKnapp: (id) => {
            if (id === 'korvy') { unlockKorvyLjud(); setKorvyForceRoll(null); setKorvyActive(true); stang(); }
            else if (id === 'skotning') { setActiveCategory('skotning'); setMenuOpen(true); stang(); }
            else if (id === 'utkort') { startaMarkeraUtkort(); stang(); }
          },
          kort: {
            vagar: vagarInfo,
            vader: skotarKorvy ? <VaderLista dagar={skotarVader.dagar} laddar={skotarVader.laddar} idag={lokaltDatumStockholm(serverNu())} /> : undefined,
            rad: objektRad({ typ: typTxt, avtalsform: valtObjekt.avtalsform, cert: certTxt, arSlutavverkning: objektHuvudtyp(valtObjekt) === 'slutavverkning' }),
            knappar: kortKnappar({ roll: kortRoll, harKoordinat: objektListaVal && harKoordinat(valtObjekt), korvyAktiv: korvyActive, maskinSlag, utanSkotning: skotarLassAktiv }),
            faror: faroLinjer,
            tillForaren: forareTexter,
            planering: forarPlanering,
            brickor: faktaBrickor({ areal: infoAreal || valtObjekt.areal, volym: volymTxt, grot: valtObjekt.grot ?? null }),
            extraBrickor: extraBrickor({ barighet: infoBarighet, terrang: infoTerrang, basvag: basvagSammanfattning(kartMarkeringar.filter(arBasvagMark).map((m) => m.langdM)) ?? paTrakten.basvagKm, avverkat: avverkatText }),
            paTrakten: sammanf.antal > 0 ? markeringsRad(sammanf) : null,
            // Kommentarer vars symbol raderats (bara planeraren, bara när något finns): lista med Återställ symbolen / Ta bort kommentaren.
            foraldralosa: foraldralosa.length > 0 && kortRoll === 'planerare' && !maskinlage && !maskinSomParam ? { antal: foraldralosa.reduce((n, g) => n + g.kommentarer.length, 0), onOppna: efter(() => setForaldralosOppen(true)) } : null,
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
            vidaOppna: (id) => vidaOppnaPerId.get(id),
            pos: gpsNuPos,
            miljo: [
              { id: 'hogstubbar', namn: 'Högstubbar', antal: hogstubbarVy.antal, krav: hogstubbarVy.krav, uppfyllt: hogstubbarVy.status === 'uppfyllt' },
              { id: 'evighetstrad', namn: 'Evighetsträd', antal: evighetstradVy.antal, krav: evighetstradVy.krav, uppfyllt: evighetstradVy.status === 'uppfyllt' },
            ],
            ytor: ovrigaYtor.map((y) => ({ nr: y.nr, typLabel: y.typLabel, text: y.vidaText || foersta(anteckningar[y.nyckel]?.text) || null,
              harLjud: (ytaMedia[y.nyckel] || []).some(mm => mm.typ === 'audio'), harFoto: (ytaMedia[y.nyckel] || []).some(mm => mm.typ === 'foto'), onOppna: y.open })),
            ikon: ikonFor,
            // Telefon: arket stängs och kartan flyger dit. Bred skärm: panelen ligger kvar och markeringen framhävs på kartan.
            onVisa: (m, lage) => {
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
            onSlapp: (orsak) => slappFramhavningRef.current(orsak),
            onFoto: (src) => setFullscreenPhoto(src),
            framhavdId: framhavdMarkering?.id ?? null,
            brand: Number.isFinite(Number(valtObjekt.lat)) && Number.isFinite(Number(valtObjekt.lng)) && valtObjekt.lat != null && valtObjekt.lng != null ? { lat: Number(valtObjekt.lat), lng: Number(valtObjekt.lng) } : null,
            onBrand: efter(() => { setActiveCategory('brandrisk'); setMenuOpen(true); }),
            // "‹ Lista": Om trakten öppnas i samma typvy och på samma plats i listan som när objektet valdes.
            start: infoStartVy === 'om' ? omNavRef.current ?? undefined : undefined,
            onNav: (n) => { omNavRef.current = n; },
            // Typvyn öppen: alla av typen markeras och kameran rymmer dem — ovanför arket (telefon: halva höjden) eller vänster om panelen (bred skärm). null = typvyn stängd.
            onTyp: (ms, lage) => {
              if (!ms || ms.length === 0) { setFramhavdTyp(null); return; }
              const alla = ms.map((m) => framhavdFran(m));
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
            const traktNycklar = [...new Set(kk.rader.map((r) => r.yta_nyckel).filter((n) => n.startsWith('traktdel:') || n.startsWith('omrade:')))];
            const helaTrakten = traktNycklar.flatMap((n) => omKommentarer(n));
            const miljoRader = [
              { id: 'hogstubbar', antal: hogstubbarVy.antal, krav: hogstubbarVy.krav },
              { id: 'evighetstrad', antal: evighetstradVy.antal, krav: evighetstradVy.krav },
            ];
            const grot = grotRad(valtObjekt.grot ?? null, maskinSlag);
            const infor = [...inforJobbet(forarRader), ...(grot ? [{ id: 'grot', etikett: 'GROT', text: grot }] : [])];
            const nyaK = nyaKommentarer(oversiktSett, kk.rader.map((r) => ({ id: r.id, text: kommentarSigText(r) })));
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
              nya: nyaMarkeringar(oversiktSett, (markers as any[]).map((m) => ({ id: m.id, type: m.type ?? null, lineType: m.lineType ?? null, zoneType: m.zoneType ?? null, comment: m.comment ?? null, photoPath: m.photoPath ?? null })), kk.rader.map((r) => ({ id: r.id, nyckel: r.yta_nyckel, text: kommentarSigText(r) }))),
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
              knappar: kortKnappar({ roll: kortRoll, harKoordinat: objektListaVal && harKoordinat(valtObjekt), korvyAktiv: korvyActive, maskinSlag, utanSkotning: skotarLassAktiv }),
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
            onVyAndrad: (v) => { klarVyRef.current = v; },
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
              lasta: riskLast.kvitton.filter((k) => k.underlag === riskUnderlag(riskLista)).map((k) => [namnForId(k.medarbetareId), dagManad(k.lastAt)].filter(Boolean).join(' ')),
              lastaFel: riskLast.lage === 'fel',
              onTaBort: (n) => { void klarHook.spara({ riskbedomning: n.startsWith('egen:') ? taBortEgen(klarFalt.riskbedomning, n.slice(5)) : taBortForslag(klarFalt.riskbedomning, n) }); },
              onAterstall: (n) => { void klarHook.spara({ riskbedomning: aterstallForslag(klarFalt.riskbedomning, n) }); },
              onAllvarlig: (n, ja) => { void klarHook.spara({ riskbedomning: sattAllvarlig(klarFalt.riskbedomning, n, ja) }); },
              onLaggTill: (risk, atgard) => {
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
      })()}

      {/* === MODE-BANNER (aktivt verktygsläge) === */}
      {activeMode && (
        <div style={{
          position: 'absolute', top: 90, left: 16, right: 16, zIndex: 101,
          background: 'rgba(10,132,255,0.92)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          borderRadius: 14,
          padding: '10px 10px 10px 18px',
          display: 'flex', alignItems: 'center', gap: 12,

          color: '#fff',
        }}>
          <span style={{ flex: 1, fontSize: '15px', fontWeight: '600', lineHeight: 1.3 }}>
            {activeMode.label}
          </span>
          {activeMode.onDone && (
            <button
              type="button"
              onClick={() => { activeMode.onDone?.(); }}
              aria-label={`${activeMode.doneLabel || 'Klar'} — slut ytan`}
              style={{
                minHeight: 40,
                padding: '8px 18px',
                borderRadius: 10,
                border: 'none',
                background: '#fff',
                color: '#0a84ff',
                fontSize: '13px',
                fontWeight: '700',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {activeMode.doneLabel || 'Klar'}
            </button>
          )}
          <button
            type="button"
            onClick={() => { if (navigator.vibrate) navigator.vibrate(12); activeMode.onExit(); }}
            aria-label={`${activeMode.exitLabel} verktygsläge`}
            style={{
              minHeight: 40,
              padding: '8px 16px',
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.35)',
              background: 'rgba(255,255,255,0.18)',
              color: '#fff',
              fontSize: '13px',
              fontWeight: '600',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {activeMode.exitLabel}
          </button>
        </div>
      )}

      {/* === MASKINDATOR-START: bekräftelsekort "Börja skota här?" (sektion A3) === */}
      {korvyActive && maskindatorKort && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 360, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: '0 16px calc(env(safe-area-inset-bottom, 0px) + 24px)' }}>
          <div style={{ width: '100%', maxWidth: 440, background: 'rgba(28,28,30,0.98)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 20, padding: '22px 20px', boxShadow: '0 10px 40px rgba(0,0,0,0.5)' }}>
            <div style={{ fontSize: 13, color: '#8e8e93', marginBottom: 6 }}>Du står i objektet</div>
            <div style={{ fontSize: 22, fontWeight: 700, color: '#fff', marginBottom: 6 }}>{maskindatorKort.namn || 'Objekt'}</div>
            <div style={{ fontSize: 14, color: 'rgba(255,255,255,0.75)', marginBottom: 18 }}>
              {[
                maskindatorKort.areal != null ? `${svTal(maskindatorKort.areal, 1)} ha` : null,
                maskindatorKort.typText,
                maskindatorKort.volymKvar != null ? `${Math.round(maskindatorKort.volymKvar)} m³ kvar` : null,
              ].filter(Boolean).join(' · ')}
            </div>
            {/* Frågan följer maskinens roll: en skördare "avverkar", den skotar inte */}
            <div style={{ fontSize: 17, fontWeight: 600, color: '#fff', marginBottom: 16 }}>{maskindatorKort.roll === 'skordare' ? 'Börja avverka här?' : 'Börja skota här?'}</div>
            <button type="button" onClick={maskindatorJa} disabled={maskindatorSparar}
              style={{ width: '100%', padding: '16px', borderRadius: 14, border: 'none', background: '#30d158', color: '#000', fontSize: 18, fontWeight: 700, cursor: maskindatorSparar ? 'default' : 'pointer', fontFamily: 'inherit', marginBottom: 10 }}>
              {maskindatorSparar ? 'Startar…' : 'Ja'}
            </button>
            <button type="button" onClick={maskindatorAnnat} disabled={maskindatorSparar}
              style={{ width: '100%', padding: '14px', borderRadius: 14, border: '1px solid rgba(255,255,255,0.18)', background: 'transparent', color: '#fff', fontSize: 16, fontWeight: 600, cursor: maskindatorSparar ? 'default' : 'pointer', fontFamily: 'inherit' }}>
              Annat objekt
            </button>
          </div>
        </div>
      )}

      {/* Maskindator-start: liten notis (A4 auto-byte "Bytte till …") */}
      {korvyActive && maskindatorBesked && (
        <div style={{ position: 'fixed', top: 'calc(env(safe-area-inset-top, 0px) + 70px)', left: '50%', transform: 'translateX(-50%)', zIndex: 360, background: 'rgba(28,28,30,0.96)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 12, padding: '10px 16px', color: '#fff', fontSize: 14, fontWeight: 600, boxShadow: '0 6px 24px rgba(0,0,0,0.4)' }}>
          {maskindatorBesked}
        </div>
      )}

      {/* === AKTIVERA PLATS (iOS installerad PWA) — prominent, ej begravd i körvyns fel-ruta ===
          iOS standalone ger ingen GPS-prompt utan gest. Visa en tydlig knapp när plats inte
          aktiverats och position saknas → tryck → getCurrentPosition i gesten → iOS-dialog. Nekad
          → ärlig "gå till Inställningar", aldrig tyst död. (Desktop/Safari: isIOSStandalonePWA=false
          → banner visas aldrig, auto funkar.) */}
      {isIOSStandalonePWA() && !platsAktiverad && !harGpsPos && (() => {
        const nekad = gpsStatus?.kind === 'error' && gpsStatus.code === 1;
        const soker = gpsStatus?.kind === 'searching';
        return (
          <div style={{ position: 'fixed', top: 'calc(env(safe-area-inset-top, 0px) + 64px)', left: 12, right: 12, zIndex: 400,
            background: nekad ? 'rgba(28,28,30,0.97)' : '#0a84ff', color: '#fff', borderRadius: 14, padding: '12px 16px',
            display: 'flex', alignItems: 'center', gap: 12, boxShadow: '0 6px 20px rgba(0,0,0,0.35)',
            border: nekad ? '1px solid rgba(255,159,10,0.5)' : 'none' }}>
            <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: 28, flexShrink: 0, color: nekad ? '#FF9F0A' : '#fff' }}>
              {nekad ? 'location_off' : 'location_on'}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 700 }}>{nekad ? 'Plats nekad' : 'Aktivera plats'}</div>
              <div style={{ fontSize: 12, opacity: 0.9, lineHeight: 1.35, marginTop: 1 }}>
                {nekad
                  ? 'Tillåt plats för Kompersmåla i telefonens Inställningar → så fungerar körvy och mätning'
                  : 'Appen behöver din GPS för körvy, fällningsradie och mätning'}
              </div>
            </div>
            {!nekad && (
              <button type="button" onClick={aktiveraPlats} disabled={soker}
                style={{ flexShrink: 0, padding: '10px 16px', borderRadius: 11, border: 'none', background: '#fff', color: '#0a84ff', fontSize: 14, fontWeight: 700, cursor: soker ? 'default' : 'pointer', opacity: soker ? 0.7 : 1, fontFamily: 'inherit' }}>
                {soker ? 'Söker…' : 'Aktivera'}
              </button>
            )}
          </div>
        );
      })()}

      {/* REN SKÄRM (fältfynd): GPS-statuskortet är BORTTAGET från kartytan (det krockade med
          färskhets-stämpeln uppe t.v.). GPS-status + Uppdatera bor nu i +-menyns KÖRVY-grupp
          (raden "GPS …"), och en TYST prick på +-knappen lyser gult/rött vid gammal/fel. Ingen
          statustext på kartan. iOS-permission-CTA:n ("Aktivera plats") lämnas orörd — den är en
          engångs-gest-gate, inte en statusrad, och visas bara innan plats aktiverats. */}

      {/* REN SKÄRM (fältfynd): den dedikerade Avsluta-knappen (#488) är BORTTAGEN från kartytan —
          Avsluta bor nu i +-menyns KÖRVY-grupp. Det är säkert nu när (a) +-menyn är översta interaktiva
          lagret (z650, kan inte svälja-klickas av någon overlay) och (b) +-knappen ALDRIG kan döljas i
          körvy (korvyActive-gaten ovan). Båda invarianterna som #488 saknade är på plats. */}

      {/* Färskhets-stämpel + Uppdatera (mellanlösning, ingen öppen realtid). REN SKÄRM: visas nu bara
          i PLANERINGSVYN (!korvyActive) — i körvyn bor kartdata-status + uppdatera i +-menyn (raden
          "Kartdata …") + den tysta pricken på +-knappen. Gul när datan är >10 min gammal. */}
      {valtObjekt && !korvyActive && (() => {
        const alderMin = markersUppdateradAt != null ? (Date.now() - markersUppdateradAt) / 60000 : null;
        const gammal = alderMin != null && alderMin >= FARSKHET_GAMMAL_MIN;
        const tid = markersUppdateradAt != null ? new Date(markersUppdateradAt).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' }) : null;
        // REN SKÄRM: fast på kartan bara objektnamn, ⓘ och +. Stämpeln syns BARA när något är fel — datan är gammal
        // (omhämtningen misslyckades) eller markeringar väntar på att nå servern. Färsk data säger ingenting.
        if (!stampelSyns({ gammal, vantar: synkVantar })) return null;
        return (
          <div style={{ position: 'fixed', top: 'calc(env(safe-area-inset-top, 0px) + 110px)', left: 12, zIndex: 260,
            display: 'flex', alignItems: 'center', gap: 8, padding: '6px 7px 6px 11px', borderRadius: 13,
            background: 'rgba(28,28,30,0.92)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)',
            border: '1px solid rgba(255,159,10,0.55)',
            fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif' }}>
            <span style={{ width: 7, height: 7, borderRadius: 4, background: '#FF9F0A', flexShrink: 0 }} />
            {gammal && <span style={{ fontSize: 12, color: '#FF9F0A', fontWeight: 500, whiteSpace: 'nowrap' }}>
              {tid ? `Kunde inte uppdatera · senast ${tid}` : 'Ej hämtad än'}
            </span>}
            {/* Diskret: markeringar som sparats på enheten och väntar på att nå servern. Inget popup — försvinner när kön är tom. */}
            {synkVantar > 0 && <span data-testid="synk-vantar" style={{ ...TYP.meta, color: FARG.orange, whiteSpace: 'nowrap' }}>{synkVantar} väntar</span>}
            {gammal && <button type="button" onClick={() => refetchMarkers(true)} disabled={markersUppdaterar} aria-label="Försök igen"
              style={{ padding: '4px 11px', borderRadius: 9, border: 'none', background: 'rgba(255,255,255,0.14)', color: '#fff',
                fontSize: 11.5, fontWeight: 600, cursor: markersUppdaterar ? 'default' : 'pointer', opacity: markersUppdaterar ? 0.5 : 1, fontFamily: 'inherit' }}>
              {markersUppdaterar ? '…' : 'Försök igen'}
            </button>}
          </div>
        );
      })()}

      {/* Skotarkörvyns stråk-autopanel (närmaste stråkets sortiment) borttagen — pekade på fel stråk / visade redan utkört virke (Daniel, fältfynd). Högarna på kartan + tryck-popupen räcker. */}

      {/* REN SKÄRM (fältfynd): "Uppdatera spår"-knappen och Baskarta-växlaren är BORTTAGNA från
          kartytan. Spåruppdateringen bor i objektinfons Mer › Körvy; kartlagret bor BARA i + › Alla › Lager (inte i ⓘ/Mer).
          Kartytan i körvy visar bara karta + position + autopanel/HUD. */}

      {/* KOMPASSEN bor i Lager-menyn (rad "Kompass", AV som standard) — INGEN knapp på kartytan i körvy: skärmen har bara hem-knapp,
          objektpill, +-knapp och korten när de behövs. */}

      {/* === KÖRVY: PROXIMITETSKORT — ETT kort som VÄXER PÅ PLATS. Slår ihop gamla "Nästa hinder"-raden +
             akut-kortet till en komponent. Fast botten-plats: smal rad på håll → växer till stort kort inom
             kategori-radien via EN mjuk height-övergång (diskret, ej GPS-bunden skalning → ingen mikroskak).
             Krymper/försvinner vid Sett/passerad. Faror: blink + skärmkant-glöd + tre pip. RÖR EJ skotarkörvyn. === */}
      {/* ═══ SKOTARLÄGE: lassrapportering. Allt nedan finns bara för skotare med vald maskin (skotarLassAktiv) — skördarvyn och planeringen rörs inte. ═══ */}
      {skotarKorvy && skotarVader.kort && <MorgonKortVy kort={skotarVader.kort} onOk={skotarVader.stangKort} />}
      <KorvyLass
        skotarLassAktiv={skotarLassAktiv} skotarLass={skotarLass} valtObjekt={valtObjekt} skotarMaskinId={skotarMaskinId ?? null}
        skotarKvarOppet={skotarKvarOppet} skotarFardigOppet={skotarFardigOppet} inst={inst} gps={gps}
        setSkotarKvarOppet={setSkotarKvarOppet} setSkotarFardigOppet={setSkotarFardigOppet}
      />

      {/* === LARMET (körvy + skotarläge): ETT kort överst, "Sett <Namn>" nederst. Se lib/larm och useKorvyLarm. ===
          Raderna överst, fara-ytans kant och det stora larmkortet: components/maskin/KorvyKort (steg 3A, ordagrann flytt). === */}
      {/* Huggaren i körvyn (Martin 2026-12-21): orange prick, inom 70 m röd ram + "Huggare 45 m". components/maskin/HuggareIKorvyn. */}
      <HuggareIKorvyn aktiv={oversiktAktiv} gps={gps} mapRef={mapInstanceRef} mapRedo={mapLibreReady} miniDok={mini.kartaIMini ? mini.handtag?.doc ?? null : null} />
      <KorvyKortOverst
        korvyActive={korvyActive} vidaFel={vidaFel} markSaknasVisas={markSaknasVisas} markers={markers} testlage={testlage} vidaRadH={vidaRadH}
        radOverstPx={radOverstPx} nyttFran={nyttFran} larm={larm} inst={inst} mini={mini} gps={gps} korvyHeading={korvyHeading} korvyRiktning={korvyRiktning}
        malbildRoll={malbildRoll} setLarmMalbildOppen={setLarmMalbildOppen} larmFotonFor={larmFotonFor} larmTopBas={larmTopBas}
        instruktionerAktiv={instruktionerAktiv} besokKortSynligt={besokKortSynligt} besokKortHojd={besokKortHojd}
      />
      {/* PRODUKTION och MASSAVEDENS LÄNGD — arken bakom namnfältet i maskinläget: components/maskin/KorvyArk (steg 3B, ordagrann flytt). */}
      <KorvyProduktionArk
        produktionOppen={produktionOppen} produktionKan={produktionKan} valtObjekt={valtObjekt} besokMaskinId={besokMaskinId ?? null}
        massaMaskinNamn={massaMaskinNamn} skotarLassAktiv={skotarLassAktiv} skotarLass={skotarLass} skotarMaskinId={skotarMaskinId ?? null}
        framsteg={framsteg} omradeNu={omradeNu} produktionSiffror={produktionSiffror}
        setProduktionOppen={setProduktionOppen} setSkotarKvarOppet={setSkotarKvarOppet}
      />
      <KorvyMassaArk
        massaAktiv={massaAktiv} massaArkOppet={massaArkOppet} massaLangd={massaLangd} massaJag={massaJag}
        massaMaskinNamn={massaMaskinNamn} setMassaArkOppet={setMassaArkOppet}
      />
      {/* BESÖK, RISKER, VÄDER, TILLÅT NOTISER, INSTRUKTION, PÅMINNELSE I YTAN, PASSAGE, GRIND, LARMPLATS-KONTROLL, FASTIGHETSGRÄNS, "SETT"-RADEN OCH MÅLBLADET —
          flyttade ordagrant till components/maskin/KorvyKort (steg 3A). Ordningen i DOM är oförändrad. */}
      <KorvyKortStapel
        korvyActive={korvyActive} skotarKorvy={skotarKorvy} testlage={testlage} enhetMaskinId={enhetMaskinId} instruktionerAktiv={instruktionerAktiv}
        hyttNotiserPa={hyttNotiserPa} lossningVisas={lossningVisas} gps={gps} larm={larm} inst={inst} fall={fall} fgFall={fgFall} ragang={ragang}
        grindKort={grindKort} besokHytt={besokHytt} besokKortSynligt={besokKortSynligt} setBesokKortHojd={setBesokKortHojd} riskLast={riskLast}
        riskKortData={riskKortData} riskKortSynligt={riskKortSynligt} riskKortSparar={riskKortSparar} riskKortFel={riskKortFel}
        setRiskKortSparar={setRiskKortSparar} setRiskKortFel={setRiskKortFel} vaderHytt={vaderHytt} vaderKortSynligt={vaderKortSynligt}
        larmKontroll={larmKontroll} larmKontrollSynlig={larmKontrollSynlig} larmKontrollPunkt={larmKontrollPunkt} paminnelseOppen={paminnelseOppen}
        setPaminnelseOppen={setPaminnelseOppen} larmMalbildOppen={larmMalbildOppen} setLarmMalbildOppen={setLarmMalbildOppen} malbildRoll={malbildRoll}
        larmTopBas={larmTopBas} instruktionTop={instruktionTop} radOverstPx={radOverstPx} nyttRadH={nyttRadH} screenSize={screenSize}
      />


      {/* STEG 3 (förenklad): "Starta körning"-pill för förare med planerat objekt.
          Döljs när annat läge är aktivt (ritar/mäter/körvy/skotning) — då
          krockar inte pillen med mode-bannern på samma top-position. */}
      {isForare && (valtObjekt?.status === 'planerad' || valtObjekt?.status === 'oplanerad')
        && !isDrawMode && !isZoneMode && !isArrowMode
        && !isMeasuring && !skotningDrawing
        && !korvyActive && (
        <button
          type="button"
          onClick={handleStartKorning}
          disabled={startarKorning}
          aria-label="Starta körning"
          style={{
            position: 'fixed',
            top: 'calc(env(safe-area-inset-top) + 90px)',
            left: '50%',
            transform: 'translateX(-50%)',
            width: 'auto',
            minWidth: 220,
            maxWidth: 'calc(100vw - 32px)',
            minHeight: 56,
            padding: '0 28px',
            background: '#30d158',
            border: 'none',
            borderRadius: 14,
            color: '#fff',
            fontSize: '17px',
            fontWeight: '600',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            cursor: startarKorning ? 'not-allowed' : 'pointer',
            opacity: startarKorning ? 0.7 : 1,
            fontFamily: 'inherit',
            zIndex: 101,
            boxShadow: '0 4px 16px rgba(48, 209, 88, 0.3)',
          }}
        >
          <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: '22px' }}>play_arrow</span>
          {startarKorning ? 'Startar…' : 'Starta körning'}
        </button>
      )}

      {/* Avsluta-pill borttagen — åtgärden finns nu i +-menyn (OBJEKT-sektionen).
          Sallan-handling → ett steg bort i menyn är lämpligt, precis som 'Byt objekt'. */}

      {/* === PLUS-KNAPP (nere höger). SÄKERHETSVILLKOR (fältfynd): i KÖRVY är +-knappen enda vägen till
             menyn (där Avsluta bor) → den får ALDRIG kunna döljas. Volym-state som råkade ligga
             kvar dolde den förr och kapade utvägen (det #488 tvingades kringgå). `korvyActive ||` gör den
             ALLTID synlig i körvy, oavsett övrigt state. Utanför körvy: oförändrad gate. */}
      {(korvyActive || !(volymLoading || volymResultat)) && (
        <button
          type="button"
          onClick={() => { if (navigator.vibrate) navigator.vibrate(10); if (plusRadOppen) { setPlusRadOppen(false); setLangtryckPunkt(null); setPlusArkStart(null); } else { setPlusArkStart(null); setPlusRadOppen(true); } }}
          aria-label={plusOppen ? 'Stäng meny' : 'Öppna meny'}
          aria-expanded={plusOppen}
          className="press-dim glas glas-ikon"
          style={{
            position: 'fixed',
            bottom: 'calc(env(safe-area-inset-bottom, 0px) + 20px)',
            right: '16px',
            width: '44px',
            height: '44px',
            borderRadius: '50%',
            color: '#fff',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',

            // SÄKERHET (fältfynd): z630 gör att +-knappen aldrig kan BLOCKERAS (övertäckas) av en
            // yt-overlay — den ligger över info-/traktöversikt-backdropen (470) och alla andra
            // yt-lager, men under +-menyns egen backdrop (640) så tryck-utanför fortfarande stänger.
            zIndex: 630,
            transition: 'transform 0.25s cubic-bezier(0.32, 0.72, 0, 1), opacity 0.15s ease',
            transform: plusOppen ? 'rotate(45deg)' : 'rotate(0deg)',
            // dockan (plusRadOppen) har egen × — plusknappen tonar bort medan den växer ut
            opacity: plusRadOppen ? 0 : 1,
            pointerEvents: plusRadOppen ? 'none' : 'auto',
          }}
        >
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5 L12 19" />
            <path d="M5 12 L19 12" />
          </svg>
          {/* TYST status-prick (fältfynd): GPS/kartdata-statusen flyttades in i menyn; en liten prick
              på +-knappen lyser RÖTT (GPS-fel/ingen fix) eller GULT (gammal position/kartdata) så
              föraren ser att något behöver kollas — utan en textrad på kartan. Detaljen finns i menyn. */}
          {korvyActive && (korvyStatus.harProblem || korvyStatus.harVarning) && !plusOppen && (
            <span aria-label={korvyStatus.harProblem ? 'GPS-problem — se menyn' : 'Gammal position/kartdata — se menyn'}
              style={{
                position: 'absolute', top: '-2px', left: '-2px',
                width: 12, height: 12, borderRadius: 6,
                background: korvyStatus.harProblem ? '#ff453a' : '#FF9F0A',
                border: '2px solid rgba(20,20,22,0.72)',
              }} />
          )}
          {/* VÄGDATA-prick: RÖD när traktens vägdata inte kunde hämtas → TMA/väg-varningarna funkar inte.
              Enda synliga kartsignalen (statusen bor i +-menyns "Vägdata"-rad). Inget annat läge ger prick. */}
          {vagdataStatusKod === 'misslyckad' && !plusOppen && (
            <span aria-label="Vägdata kunde inte hämtas — se menyn"
              style={{
                position: 'absolute', bottom: '-2px', right: '-2px',
                width: 12, height: 12, borderRadius: 6,
                background: '#ff453a',
                border: '2px solid rgba(20,20,22,0.72)',
              }} />
          )}
        </button>
      )}

      {/* === PLUSRADEN (plus-knappen) — DELAD komponent för körvyn och planeringen. "Alla" → arket med flikarna Symboler · Ytor · Spårning · Lager.
             "Fler val" finns inte längre här — dess innehåll ligger i objektinfon (tryck på objektnamnet). `key` gör att ett ark som öppnas
             rakt på en flik (objektinfons Lager-rad) alltid startar på rätt flik, även om dockan redan stod öppen. === */}
      {/* PlusRad ligger kvar monterad efter en stängning (med senast byggda innehåll) så panelen (≥ 900 px) hinner glida undan; under 900 px och för
             dockan returnerar den null direkt — exakt som när den avmonterades. Nyckeln fryses medan den stängs (annars byts den när plusArkStart nollas
             och panelen blinkar bort) och räknas upp vid varje öppning så den alltid startar om rent. */}
      {/* OBJEKTLISTAN (ark under 900 px, panel från 900 px) — bara planeringsvyn; körvyn och maskinläget har sin egen väg. Monterad hela tiden så utglidningen hinner spelas. */}
      <AvvikelseFlode ref={avvikelseFlodeRef} objektId={valtObjekt?.id ?? null} hamtaPos={hamtaAvvikelsePos} hamtaForval={hamtaAvvikelseForval}
        fotograf={currentMedarbetare?.namn ?? null} maskinNamn={avvikelseMaskinNamn} />
      {valdAvvikelse && <AvvikelseKort avvikelse={valdAvvikelse} onStang={() => setValdAvvikelseId(null)} maskinNamn={avvikelseMaskinNamn} />}
      {objektListaVal && (
        <ObjektLista oppen={objektListaOppen} kanStangas valtId={valtObjekt?.id ?? null} onValj={valjObjektUrLista} onNavigera={(o) => { startaNavigering(o); }} onStang={() => setObjektListaOppen(false)} onPrickar={setListPrickar} kartaTryck={objektKartaTryck} />
      )}
      {plusRadVisning && (
        <PlusRad
          key={plusRadVisning.nyckel}
          oppen={plusRadOppen}
          poster={plusRadVisning.poster}
          ark={plusRadVisning.ark}
          startFlik={plusRadVisning.start}
          onPost={trycktPlusPost}
          onFastna={fastnaPlusPost}
          onAterstall={aterstallPlusDocka}
          onSparaDocka={sparaDockaPlatser}
          onStang={stangPlus}
        />
      )}
      {/* PLACERA SYMBOL: raden stängd, smal list nertill — tryck på kartan, eller "Vid maskinen" (körvy). Inget hårkors. */}
      {placeraListSynlig && selectedSymbol && (klarAterAvlagg && selectedSymbol === 'landing' ? (
        /* Avlägg ur Klar med trakten?: arket har krympt till den här listen; "‹ Klar med trakten?" öppnar kortet igen i samma steg */
        <NedfaldList
          testid="placera-list"
          smal={smalSkarm}
          text="Tryck där avlägget ska ligga"
          tillbaka={{ etikett: 'Klar med trakten?', onClick: () => { setKlarAterAvlagg(false); setSelectedSymbol(null); if (klarVidaAvlagg.length > 0) klarVyRef.current = { v: 'kort' }; setInfoStartVy('klar'); setTraktOversiktOpen(true); }, testid: 'placera-tillbaka' }}
        />
      ) : (
        <KorvyNertillList
          testid="placera-list"
          smal={smalSkarm}
          text={arAlltidPrick(selectedSymbol)
            ? `Tryck på varje ${symbolNamn(selectedSymbol).toLowerCase()} · ${roseSatta.length} satta`
            : `Tryck där ${symbolNamn(selectedSymbol)} ska stå`}
          knappar={[
            ...(korvyActive ? [{ etikett: 'Vid maskinen', onClick: () => placeraVidMaskinen(selectedSymbol), testid: 'placera-vid-maskinen' }] : []),
            ...(arAlltidPrick(selectedSymbol) ? [
              { etikett: '↩', aria: 'Ta bort senaste', onClick: angraRose, av: roseSatta.length === 0, testid: 'placera-angra' },
              { etikett: '✓', aria: 'Klar', onClick: () => setSelectedSymbol(null), gron: true, testid: 'placera-klar' },
            ] : [AVBRYT_KNAPP(() => setSelectedSymbol(null), 'placera-avbryt')]),
          ]}
        />
      ))}
      {/* LARMPLATSERNA (Klar med trakten? › Larmplats): arket har krympt hit, kartan visar nålarna med ringar. EN fråga, två svar; tillbaka = till kortet. Måste godkännas före Klar för maskin. */}
      {klarGranskaLarm && !traktOversiktOpen && !selectedSymbol && (() => {
        const fraga = larmplatsFraga(klarLarmNycklar.length);
        const oppnaKortet = (vy: KlarVy | null) => { klarAterstallKamera(); klarVyRef.current = vy; setKlarGranskaLarm(false); setInfoStartVy('klar'); setTraktOversiktOpen(true); };
        return (
          <NedfaldList
            testid="larm-granska-list"
            smal={smalSkarm}
            stapla
            text={klarLarmBekraftat ? `Larmplats ✓ · ${klarLarmNycklar.length === 1 ? '1 larmplats' : `${klarLarmNycklar.length} larmplatser`}` : fraga.text}
            tillbaka={{ etikett: '‹ Klar med trakten?', onClick: () => oppnaKortet({ v: 'kort' }), testid: 'larm-granska-tillbaka' }}
            extra={[
              { etikett: klarLarmBekraftat ? 'Klart' : fraga.ja, primar: true, testid: 'larm-granska-ja', onClick: () => {
                if (!klarLarmBekraftat) { void klarHook.spara({ larmplats: { nycklar: klarLarmNycklar, av: currentMedarbetare?.id ?? null, at: new Date().toISOString() } }); if (klarGaller) visaKvitto('Larmplats ✓', 'ok'); }
                oppnaKortet(klarEfterRef.current);
              } },
              { etikett: 'Ändra', testid: 'larm-granska-andra', onClick: () => { klarKameraForeRef.current = null; klarVyRef.current = klarEfterRef.current; setKlarGranskaLarm(false); setTraktOpen(true); } },
            ]}
          />
        );
      })()}
      {/* AVLÄGGEN FRÅN VIDA (Klar med trakten? › Avlägg): arket har krympt hit, kartan visar avläggen med deras nummer som etiketter. EN fråga, två svar; tillbaka = till kortet. */}
      {klarGranskaAvlagg && !traktOversiktOpen && !selectedSymbol && (() => {
        const fraga = vidaAvlaggFraga(klarVidaAvlagg.length);
        const oppnaKortet = (vy: KlarVy | null) => { klarAterstallKamera(); klarVyRef.current = vy; setKlarGranskaAvlagg(false); setInfoStartVy('klar'); setTraktOversiktOpen(true); };
        return (
          <NedfaldList
            testid="avlagg-granska-list"
            smal={smalSkarm}
            stapla
            text={klarVidaBekraftat ? `Avlägg ✓ · ${avlaggText(klarVidaAvlagg.length, klarAvlaggAntal)}` : fraga.text}
            tillbaka={{ etikett: '‹ Klar med trakten?', onClick: () => oppnaKortet({ v: 'kort' }), testid: 'avlagg-granska-tillbaka' }}
            extra={[
              { etikett: klarVidaBekraftat ? 'Klart' : fraga.ja, primar: true, testid: 'avlagg-granska-ja', onClick: () => {
                if (!klarVidaBekraftat) { void klarHook.spara({ vidaAvlagg: { nummer: klarVidaAvlagg, av: currentMedarbetare?.id ?? null, at: new Date().toISOString() } }); if (klarGaller) visaKvitto(`Avlägg ✓ · ${avlaggText(klarVidaAvlagg.length, klarAvlaggAntal)}`, 'ok'); }
                oppnaKortet(klarEfterRef.current);
              } },
              { etikett: 'Lägg till eget', testid: 'avlagg-granska-eget', onClick: () => { klarKameraForeRef.current = null; klarVyRef.current = klarEfterRef.current; setKlarGranskaAvlagg(false); setKlarAterAvlagg(true); setSelectedSymbol('landing'); } },
            ]}
          />
        );
      })()}
      {/* VÄGSYMBOLER → VÄGFÄRG: de gamla "Röd väg"-symbolerna föreslås bli basvägens färg. Godkänn skriver färgen och tar FÖRST DÅ bort symbolerna (lib/vagSymbolFarg). */}
      {vagForslagListSynlig && (
        <VagFargForslag
          forslag={vagForslag!}
          smal={smalSkarm}
          onInteNu={() => setVagForslagNej(true)}
          onGodkann={() => {
            saveToHistory([...markers]);
            const { andrade, bortIdn } = tillampaVagForslag(markersRef.current as any[], vagForslag!);
            const nya = new Map(andrade.map((m: any) => [String(m.id), m]));
            const bort = new Set(bortIdn);
            const bortMarkorer = (markersRef.current as any[]).filter((m) => bort.has(String(m.id)));
            setMarkers((prev: any[]) => prev.filter((m) => !bort.has(String(m.id))).map((m) => nya.get(String(m.id)) ?? m));
            nya.forEach((m) => saveMarkerToDb(m as any));   // vägarna med ny färg — via markeringskön (lib/hooks/useMarkeringarSynk)
            bortMarkorer.forEach((m) => deleteMarkerFromDb(m.id));   // först nu försvinner symbolerna, och bara de förslaget bygger på
          }}
        />
      )}
      {/* PIL: samma rad som placera symbol */}
      {/* EN rad (pil-list). De gamla gröna fällpilarna föreslås bli träd: Godkänn skapar träden och först DÅ tas pilarna bort. */}
      {pilListSynlig && (
        <KorvyNertillList
          testid="pil-list"
          smal={smalSkarm}
          stapla={tradForslagAktivt}
          text={tradForslagAktivt
            ? `Göra om ${tradForslag!.trad.length === 1 ? 'den gröna pilen' : `de ${tradForslag!.trad.length} gröna pilarna`} till ${tradForslag!.trad.length === 1 ? 'ett träd' : 'träd'}?`
            : arrowType === KORUPP_TYP ? (tvaStart ? 'Tryck hur långt in du ska köra' : 'Tryck där vägen börjar') : arrowType === TRAD_TYP ? (tvaStart ? 'Tryck åt vilket håll trädet faller' : 'Tryck där trädet stod') : `Tryck där ${arrowTypes.find((t) => t.id === arrowType)?.name ?? 'pilen'} ska stå`}
          knappar={tradForslagAktivt ? [
            { etikett: 'Inte nu', onClick: () => setTradForslagNej(true), testid: 'trad-forslag-nej' },
            { etikett: 'Godkänn', primar: true, testid: 'trad-forslag-ja', onClick: () => {
              const fs = tradForslag!;
              saveToHistory([...markers]);
              const nya = fs.trad.map((t) => { const xy = latLonToSvg(t.lat, t.lng); return { id: t.id, isArrow: true, arrowType: TRAD_TYP, x: xy.x, y: xy.y, lng: t.lng, lat: t.lat, rotation: t.angle, angle: t.angle }; });
              const bort = new Set(fs.pilIdn);
              const bortMarkorer = (markersRef.current as any[]).filter((m) => bort.has(String(m.id)));
              setMarkers((prev: any[]) => [...prev.filter((m) => !bort.has(String(m.id))), ...nya]);
              bortMarkorer.forEach((m) => deleteMarkerFromDb(m.id));
              setIsArrowMode(false); setArrowType(null);
            } },
          ] : [
            ...(tvaSlag ? [{ etikett: '✓', aria: 'Klar', onClick: avslutaTvaTryck, gron: true, testid: 'pil-klar' }] : []),
            ...(tvaStart ? [{ etikett: 'Ny start', onClick: () => { setTvaStart(null); (mapInstanceRef.current?.getSource(TVATRYCK_KALLA) as any)?.setData(tvaTryckData(null, null)); }, testid: 'pil-ny-start' }] : []),
            AVBRYT_KNAPP(() => { setIsArrowMode(false); setArrowType(null); }, 'pil-avbryt'),
          ]}
        />
      )}
      {/* KÖRORDNING (planerare): listan med vägarna i ordning, Börja om / Klar — kartan är fri att trycka på medan den står */}
      {korLage && (() => {
        const korRad = (v: KorVag, ordning: number): KorRad => {
          const m = (markers as any[]).find((x) => String(x.id) === v.id);
          const l = geoFormatLength(geoPathMeters(v.coords));
          if (m?.lineType === 'mainRoad') return { id: v.id, ordning, farg: basvagFargHex(m.farg), namn: basvagNamn(m.farg), langd: l };
          const lt = lineTypes.find((t) => t.id === m?.lineType);
          return { id: v.id, ordning, farg: lt?.color ?? FARG.text2, namn: lt?.name ?? 'Väg', langd: l };
        };
        const rader = ordnade(korVagar).map((v) => korRad(v, v.ordning as number));
        const gamla = (markers as any[]).filter((m) => m.isArrow && (m.arrowType || 'drivedirection') === 'drivedirection').map((m) => {
          const ll = (m.lng != null && m.lat != null) ? { lon: m.lng, lat: m.lat } : svgToLatLon(m.x, m.y);
          return { id: String(m.id), lng: ll.lon, lat: ll.lat, vinkel: m.angle ?? m.rotation ?? 0 };
        });
        const ritord = (id: string) => { const m = (markers as any[]).find((x) => String(x.id) === id); return typeof m?.nummer === 'number' ? m.nummer : Number(m?.id) || 0; };
        const fs = rader.length === 0 && !korForslagNej && gamla.length > 0 ? foreslaOrdning(korVagar, gamla, ritord) : null;
        const forslag = fs && fs.rader.length > 0 ? { rader: fs.rader.map((r) => korRad(korVagar.find((v) => v.id === r.id)!, r.ordning)), pilar: fs.pilIdn.length } : null;
        return (
          <KorordningPanel
            rader={rader}
            forslag={forslag}
            smal={smalSkarm}
            onKlar={() => setKorLage(false)}
            onBorjaOm={() => visaBekraftelse('Ta bort alla siffror och börja om?', () => tillampaKor(borjaOm(korVagar)))}
            onInteNu={() => setKorForslagNej(true)}
            onGodkann={() => {
              if (!fs) return;
              const patchar: KorPatchar = {};
              for (const r of fs.rader) patchar[r.id] = { ordning: r.ordning, riktningBak: r.bak ? true : null };
              tillampaKor(patchar);
              // Först nu försvinner de gamla körriktningspilarna — de som förslaget bygger på. Pilar som inte ligger vid någon väg ligger kvar.
              const bort = new Set(fs.pilIdn);
              const bortMarkorer = (markersRef.current as any[]).filter((m) => bort.has(String(m.id)));
              setMarkers((prev: any[]) => prev.filter((m) => !bort.has(String(m.id))));
              bortMarkorer.forEach((m) => deleteMarkerFromDb(m.id));
            }}
          />
        );
      })()}
      {/* REDIGERA LINJER: EN list — Rita · Sudda · Förläng · Koppla ihop, Ångra, ✓ Klar. Rita lämnar över till den vanliga ritningen och kommer tillbaka hit när den är klar. */}
      {linjeRed.aktiv && linjeRed.lage && !plusRadOppen && !menuOpen && (
        <LinjeRedList
          lage={linjeRed.lage}
          smal={smalSkarm}
          kanAngra={linjeRed.kanAngra}
          onAngra={linjeRed.angra}
          onKlar={linjeRed.stang}
          meddelande={linjeRed.meddelande}
          onVal={(v: RedVal) => {
            if (v === 'rita') { linjeRed.stang(); setRedAterEfterRit(true); byggRita().find((r) => r.id === 'linje')?.onTryck(); return; }   // samma ruta och samma typlista som Rita linje
            linjeRed.setLage(v);
          }}
        />
      )}
      {/* RITA LINJE/YTA: EN rad längst ner — typen och hur långt man kommit ("Basväg · 120 m", "Ej framkomlig · 4 punkter") — och ↩ ✓ × */}
      {ritListSynlig && (klarAterBasvag ? (
        /* Basväg ur Klar med trakten?: samma list som avlägg — "‹ Klar med trakten?" först (avbryter ritningen och öppnar kortet i samma steg), sedan ↩ ✓; ✓ öppnar kortet igen */
        <NedfaldList
          testid="rita-list"
          smal={smalSkarm}
          text={`${ritNamn} · ${ritFramsteg}`}
          tillbaka={{ etikett: 'Klar med trakten?', onClick: cancelDrawing, testid: 'rita-tillbaka' }}
          extra={[
            { etikett: '↩', aria: 'Ångra', onClick: undoLastSegment, av: ritaHistoria.length === 0, testid: 'rita-angra' },
            { etikett: '✓', aria: 'Klar', onClick: isZoneMode ? finishZone : finishLine, av: nRit < (isZoneMode ? 3 : 2), gron: true, testid: 'rita-klar' },
          ]}
        />
      ) : (
        <KorvyNertillList
          testid="rita-list"
          smal={smalSkarm}
          text={`${ritNamn} · ${ritFramsteg}`}
          knappar={[
            { etikett: '↩', aria: 'Ångra', onClick: undoLastSegment, av: ritaHistoria.length === 0, testid: 'rita-angra' },
            { etikett: '✓', aria: 'Klar', onClick: isZoneMode ? finishZone : finishLine, av: nRit < (isZoneMode ? 3 : 2), gron: true, testid: 'rita-klar' },
            AVBRYT_KNAPP(cancelDrawing, 'rita-avbryt'),
          ]}
        />
      ))}
      {/* NYTT OMRÅDE: samma rad — antal hörn, ↩ ✓ × (✓ från tre hörn; tryck nära första hörnet sluter också) */}
      {omradeListSynlig && (
        <KorvyNertillList
          testid="omrade-list"
          smal={smalSkarm}
          text={`Nytt område · ${punktText(omradePunkter)}`}
          knappar={[
            { etikett: '↩', aria: 'Ångra', onClick: () => omradeRitningHandleRef.current?.angra(), av: omradePunkter < 1, testid: 'omrade-angra' },
            { etikett: '✓', aria: 'Klar', onClick: () => omradeRitningHandleRef.current?.finalize(), av: omradePunkter < 3, gron: true, testid: 'omrade-klar' },
            AVBRYT_KNAPP(() => setOmradeRitning(false), 'omrade-avbryt'),
          ]}
        />
      )}
      {/* LARMPLATSEN PÅ KARTAN (Hela trakten › Om något händer › Visa på kartan): EN rad nertill — koordinaten och "‹ Lista" tillbaka. */}
      {larmPaKartan && !traktOversiktOpen && !plusRadOppen && !menuOpen && !figur && !placeraListSynlig && !ritListSynlig && !pilListSynlig && !omradeListSynlig && !framhavListSynlig && (() => {
        const lp = larmPaKartan;
        return (
          <NedfaldList
            testid="larm-list"
            smal={smalSkarm}
            text={`${lp.namn ? `${lp.namn} · ` : 'Larmkoordinat · '}${lp.lat.toFixed(5)}, ${lp.lng.toFixed(5)}`}
            tillbaka={{ etikett: 'Lista', onClick: () => { setLarmPaKartan(null); setInfoStartVy('oversikt'); setTraktOversiktOpen(true); }, testid: 'larm-tillbaka' }}
            extra={[AVBRYT_KNAPP(() => setLarmPaKartan(null), 'larm-slapp')]}
          />
        );
      })()}
      {/* FRAMHÄVD MARKERING (Om trakten › Visa ›, telefon): EN rad längst ner — vad som är valt, "‹ Om trakten" (öppnar listan igen och släpper framhävningen), × (släpp + hela trakten) */}
      {framhavListSynlig && framhavdMarkering && (
        <NedfaldList
          testid="framhav-list"
          smal={smalSkarm}
          text={framhavdMarkering.lista || framhavdMarkering.etikett || 'Vald markering'}
          tillbaka={{ etikett: 'Lista', onClick: () => { slappFramhavningRef.current('tillbaka'); setInfoStartVy('om'); setTraktOversiktOpen(true); }, testid: 'framhav-tillbaka' }}
          extra={[AVBRYT_KNAPP(() => slappFramhavningRef.current('rad'), 'framhav-slapp')]}
        />
      )}
      {/* MÄT (körvy OCH planering): EN rad längst ner — "Mät yta · 1,4 ha", ↩ ✓ ×. Klar låser och visar talet; inget sparas. */}
      {figur && (() => {
        const n = measureGeo.length;
        const e = figurEtikett(measureGeo, figur.yta);
        const klar = !!measureLocked;
        return (
          <KorvyNertillList
            testid="figur-list"
            smal={smalSkarm}
            text={`${figur.yta ? 'Mät yta' : 'Mät sträcka'} · ${e ? e.text : punktText(n)}${klar ? ' · klar' : ''}`}
            knappar={[
              { etikett: '↩', aria: 'Ångra', onClick: angraMatning, av: n === 0, testid: 'figur-angra' },
              { etikett: '✓', aria: 'Klar', onClick: lasMatning, av: klar || n < (figur.yta ? 3 : 2), gron: true, testid: 'figur-klar' },
              AVBRYT_KNAPP(avslutaFigur, 'figur-kasta'),
            ]}
          />
        );
      })()}
      {/* PRICK (körvy): tryck → vad det är + Ta bort */}
      {korvyActive && prickValt && (
        <KorvyNertillList
          testid="prick-kort"
          smal={smalSkarm}
          text={PRICK_NAMN[prickValt.typ] || 'Markering'}
          knappar={[
            ...(dampaPa && kanDampas(prickValt.typ, viktigtNycklar.has(markerNyckel(prickValt.id)))
              ? [{ etikett: klaraSymboler.has(prickValt.id) ? 'Visa igen' : 'Klar', onClick: () => { vaxlaKlarSymbol(prickValt.id); setPrickValt(null); }, testid: klaraSymboler.has(prickValt.id) ? 'prick-visa-igen' : 'prick-klar' }]
              : []),
            { etikett: 'Ta bort', onClick: taBortPrick, destruktiv: true, testid: 'prick-tabort' },
            AVBRYT_KNAPP(() => setPrickValt(null), 'prick-stang'),
          ]}
        />
      )}
      {/* SKÖRDARENS OBJEKT: ett jobb utan Vida-nummer (Starta jobb) som saknar skördardata — databasen föreslår, ett tryck kopplar. Skotarläget och planeringen, aldrig skördarens egen körvy. */}
      <SkordarForslag
        objektId={valtObjekt?.id ?? null}
        aktiv={!!valtObjekt?.id && (skotarKorvy || (!korvyActive && !maskinlage && !maskinSomParam)) && !objektListaOppen && !traktOversiktOpen && !plusRadOppen && !prickValt && !figur && !placeraListSynlig && !ritListSynlig && !pilListSynlig && !omradeListSynlig && !korvyKvitto}
        smal={smalSkarm}
        onKopplad={() => { setHogarReload(prev => prev + 1); setSkotningReload(prev => prev + 1); setSkordarKopplingNr(prev => prev + 1); }}
      />
      {maskinInfo && !korvyKvitto && !plusRadOppen && !prickValt && !figur && !placeraListSynlig && !ritListSynlig && !pilListSynlig && !omradeListSynlig && (
        <KorvyKvitto text={maskinInfo} ton="ok" smal={smalSkarm} />
      )}
      {(korvyActive || klarGaller) && korvyKvitto && !plusRadOppen && !prickValt && !figur && !placeraListSynlig && !ritListSynlig && !pilListSynlig && !omradeListSynlig && (
        <KorvyKvitto text={kvittoMedKvar(korvyKvitto.text, klarStatus.antalKvar, klarGaller && klarDataKlart && korvyKvitto.ton === 'ok')} ton={korvyKvitto.ton} onAngra={korvyKvitto.markerId != null ? angraKvitto : undefined} smal={smalSkarm} />
      )}
      {borttagenKvitto && !((korvyActive || klarGaller) && korvyKvitto) && !plusRadOppen && !prickValt && !figur && !placeraListSynlig && !ritListSynlig && !pilListSynlig && !omradeListSynlig && (
        <KorvyKvitto text={borttagenKvitto.text} ton="ok" onAngra={angraBorttagen} smal={smalSkarm} />
      )}
      {/* Högarna: tryck på en hög → Tagen / Ligger kvar (ringen runt högen syns på kartan). */}
      {hogValt && hogKanMarkera && !plusRadOppen && !hogStreck && (() => {
        const p = hogPrickarRef.current.get(hogNyckel(hogValt.lng, hogValt.lat));
        const sort = hogVisa === 'alla' ? '' : ` ${HOG_VISA.find((h) => h.id === hogVisa)?.namn.replace(/^Bara /, '').toLowerCase() ?? ''}`;
        const titel = p ? `${m3Text(p.v)} m³${sort} kvar här` : `Inget${sort} kvar här`;
        // Design A (Martin 2026-11-06): vad som ligger i högen, per sortimentgrupp — bara när alla sortiment visas.
        return (
          <HogKort
            titel={titel}
            grupper={hogVisa === 'alla' ? p?.grupper : undefined}
            smal={smalSkarm}
            knappar={[
              { etikett: 'Stäng', testid: 'hog-kort-stang', onClick: () => setHogValt(null) },
              { etikett: 'Tagen', testid: 'hog-kort-tagen', onClick: () => hogMarkera('tagen') },
              { etikett: 'Ligger kvar', testid: 'hog-kort-kvar', onClick: () => hogMarkera('kvar') },
            ]}
          />
        );
      })()}
      {hogLage === 'runt' && !hogRingKlar && !plusRadOppen && (
        <KorvyNertillList
          testid="hog-runt-list"
          smal={smalSkarm}
          text={hogRing.length < 3 ? `Tryck ut hörnen runt området · ${hogRing.length} hörn` : 'Tryck på första hörnet för att se vad som ligger där'}
          knappar={[
            { etikett: '↩', aria: 'Ta bort senaste hörnet', testid: 'hog-runt-angra', av: hogRing.length === 0, onClick: () => setHogRing((r) => r.slice(0, -1)) },
            { etikett: 'Klar', testid: 'hog-runt-klar', gron: true, av: hogRing.length < 3, onClick: () => setHogRingKlar(true) },
            { etikett: '×', aria: 'Avbryt', testid: 'hog-runt-stang', onClick: () => setHogLage(null) },
          ]}
        />
      )}
      {hogLage === 'runt' && hogRingKlar && hogOmrade && !plusRadOppen && (() => {
        // Områdeskortet (Martin 2026-11-06): samma utseende som högkortet; bocka i ett eller flera sortiment för att markera bara dem.
        // Inget ibockat = allt. Varje sortiment blir en egen markering (tabellens grupp), Ångra tar bort alla som skapades.
        const valdaRader = hogOmrade.grupper.filter((g) => hogOmradeValda.has(g.grupp));
        const titel = hogOmrade.hogar === 0 ? 'Inga högar i området' : hogOmrade.kvar === 0 ? 'Allt i området är taget' : `${hogOmrade.kvar} m³ kvar i området`;
        const mest = hogOmrade.grupper.length > 1 ? `Mest ${hogOmrade.grupper.slice().sort((x, y) => y.m3 - x.m3)[0].namn.toLowerCase()} · ` : '';
        const under = hogOmrade.hogar > 0 ? `${mest}${hogOmrade.hogar} högar · skördat ${hogOmrade.skordat} m³` : null;
        return (
          <HogKort
            testid="hog-omrade-kort"
            titel={titel}
            under={under}
            grupper={hogOmrade.kvar > 0 ? hogOmrade.grupper.slice().sort((x, y) => y.m3 - x.m3) : undefined}
            decimaler={0}
            val={hogKanMarkera && hogOmrade.kvar > 0 ? { valda: hogOmradeValda, onVal: (g) => setHogOmradeValda((v) => { const n = new Set(v); if (n.has(g)) n.delete(g); else n.add(g); return n; }) } : undefined}
            smal={smalSkarm}
            knappar={[
              { etikett: 'Stäng', testid: 'hog-omrade-stang', onClick: () => setHogLage(null) },
              { etikett: tagenEtikett(valdaRader), testid: 'hog-omrade-tagen', av: hogOmrade.kvar === 0 || !hogKanMarkera, onClick: () => {
                const geometri = { type: 'Polygon' as const, coordinates: [[...hogRing, hogRing[0]]] };
                const grupper: (HogMarkGrupp | null)[] = valdaRader.length ? valdaRader.map((g) => g.grupp as HogMarkGrupp) : [hogMarkGrupp];
                const ids = grupper.map((grupp) => hogMark.lagg({ typ: 'tagen', geometri, bredd_m: STRECK_BREDD_M, grupp }));
                setHogLage(null);
                if (ids.some((id) => !id)) { ids.forEach((id) => { if (id) hogMark.taBort(id); }); visaHogMarkKvitto('Kunde inte spara markeringen', ''); return; }
                visaHogMarkKvitto(valdaRader.length ? `${tagenEtikett(valdaRader)} i området` : 'Området markerat som taget', ids.join(','));
              } },
              { etikett: 'Rita nytt', testid: 'hog-omrade-nytt', onClick: () => { setHogRing([]); setHogRingKlar(false); } },
            ]}
          />
        );
      })()}
      {hogMarkKvitto && !hogValt && !hogStreck && !plusRadOppen && (
        <KorvyKvitto text={hogMarkKvitto.text} ton={hogMarkKvitto.id ? 'ok' : 'fel'} smal={smalSkarm}
          onAngra={hogMarkKvitto.id ? () => { hogMarkKvitto.id.split(',').forEach((id) => hogMark.taBort(id)); setHogMarkKvitto(null); } : undefined} />
      )}



      {/* STEG 7: confirmation-modal innan avsluta. Slutlig action — kan inte ångras via UI. */}
      {visarAvslutaConfirmation && valtObjekt && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 9999,
          background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: 20,
        }}>
          <div style={{
            background: '#1c1c1e', borderRadius: 20, padding: '28px 24px', maxWidth: 360, width: '100%',
            textAlign: 'center',
          }}>
            <span className="material-symbols-outlined" aria-hidden="true"
              style={{ fontSize: '44px', color: '#ff9f0a', marginBottom: 12, display: 'inline-block' }}>
              check_circle
            </span>
            <div style={{ fontSize: '17px', fontWeight: '700', color: '#fff', marginBottom: 8 }}>
              Avsluta {valtObjekt.namn}?
            </div>
            <div style={{ fontSize: '13px', color: '#a8a8ad', marginBottom: 24, lineHeight: 1.4 }}>
              Objektet markeras som avslutat. Detta kan inte ångras av föraren.
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                onClick={() => setVisarAvslutaConfirmation(false)}
                disabled={avsluterObjekt}
                style={{
                  flex: 1, padding: '14px', borderRadius: 12,
                  border: '1px solid rgba(255,255,255,0.15)',
                  background: 'transparent', color: '#8e8e93',
                  fontSize: '15px', fontWeight: '600', cursor: avsluterObjekt ? 'not-allowed' : 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                Avbryt
              </button>
              <button
                type="button"
                onClick={handleAvslutaObjekt}
                disabled={avsluterObjekt}
                style={{
                  flex: 1, padding: '14px', borderRadius: 12, border: 'none',
                  background: '#ff9f0a', color: '#fff',
                  fontSize: '15px', fontWeight: '600', cursor: avsluterObjekt ? 'not-allowed' : 'pointer',
                  opacity: avsluterObjekt ? 0.7 : 1, fontFamily: 'inherit',
                }}
              >
                {avsluterObjekt ? 'Avslutar…' : 'Avsluta'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === MAPLIBRE BAKGRUNDSKARTA === */}
      {showMap && (
        <DynamicMapLibre
          onMapReady={handleMapReady}
          onMapRemoved={handleMapRemoved}
          initialCenter={kartStart ? [kartStart.lon, kartStart.lat] as [number, number] : [mapCenter.lng, mapCenter.lat] as [number, number]}
          initialZoom={kartStart ? KORVY_OVERSIKT_ZOOM : mapZoom}
          initialPitch={kartStart ? 0 : 45}
          initialBearing={0}
          mapStyle={mapStyleConfig.current as any}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            zIndex: 0,
          }}
        />
      )}

      {/* Kartan ligger i minifönstret: stora vyn säger det och har vägen tillbaka (samma som dubbeltryck i minifönstret). */}
      {mini.kartaIMini && <MiniStorVy onTillbaka={mini.taTillbaka} />}

      {/* === WMS OVERLAY-LAGER renderas nu som MapLibre raster sources === */}
      {false && showMap && screenSize.width > 0 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 1,
            overflow: 'hidden',
            pointerEvents: 'none',
          }}
        >
          {(() => {
            const tileSize = 256;
            const lat = mapCenter.lat;
            const lng = mapCenter.lng;
            const z = mapZoom;

            // Konvertera lat/lng till tile-koordinater
            const n = Math.pow(2, z);
            const centerTileX = Math.floor((lng + 180) / 360 * n);
            const latRad = lat * Math.PI / 180;
            const centerTileY = Math.floor((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2 * n);

            // Beräkna pixel-offset inom tile
            const tileXFloat = (lng + 180) / 360 * n;
            const tileYFloat = (1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2 * n;
            const offsetX = (tileXFloat - centerTileX) * tileSize;
            const offsetY = (tileYFloat - centerTileY) * tileSize;

            // Beräkna hur många tiles vi behöver
            const tilesNeededX = Math.ceil(screenSize.width / tileSize / zoom) + 4;
            const tilesNeededY = Math.ceil(screenSize.height / tileSize / zoom) + 4;
            const tilesAround = Math.max(tilesNeededX, tilesNeededY, 8);

            const tiles: any[] = [];

            // Basposition för tiles (i SVG-koordinater, dvs före zoom/pan transform)
            const basePosX = -offsetX;
            const basePosY = -offsetY;
            
            // WMS Overlay: Sumpskog (gammal toggle) - nu tile-baserad
            if (overlays.wetlands) {
              for (let dx = -tilesAround; dx <= tilesAround; dx++) {
                for (let dy = -tilesAround; dy <= tilesAround; dy++) {
                  const tileX = centerTileX + dx;
                  const tileY = centerTileY + dy;
                  const svgX = basePosX + dx * tileSize;
                  const svgY = basePosY + dy * tileSize;
                  const screenX = pan.x + svgX * zoom;
                  const screenY = pan.y + svgY * zoom;
                  const scaledSize = tileSize * zoom;
                  if (screenX < -scaledSize * 2 || screenX > screenSize.width + scaledSize) continue;
                  if (screenY < -scaledSize * 2 || screenY > screenSize.height + scaledSize) continue;
                  // Beräkna tile-bbox i EPSG:4326 (WMS 1.1.1: minx=lng_min, miny=lat_min)
                  const tLngMin = tileX / n * 360 - 180;
                  const tLngMax = (tileX + 1) / n * 360 - 180;
                  const tLatMax = Math.atan(Math.sinh(Math.PI * (1 - 2 * tileY / n))) * 180 / Math.PI;
                  const tLatMin = Math.atan(Math.sinh(Math.PI * (1 - 2 * (tileY + 1) / n))) * 180 / Math.PI;
                  const bbox = `${tLngMin},${tLatMin},${tLngMax},${tLatMax}`;
                  tiles.push(
                    <img
                      key={`wms-wetlands-${tileX}-${tileY}-${z}`}
                      src={`https://geodpags.skogsstyrelsen.se/arcgis/services/Geodataportal/GeodataportalVisaSumpskog/MapServer/WmsServer?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=Sumpskog_Skogsstyrelsen&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:4326&BBOX=${bbox}&WIDTH=256&HEIGHT=256`}
                      alt=""
                      style={{ position: 'absolute', left: screenX, top: screenY, width: scaledSize, height: scaledSize, opacity: 0.7, pointerEvents: 'none' }}
                      onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                    />
                  );
                }
              }
            }

            // WMS Overlays: tile-baserade - följer pan/zoom exakt som baskartan
            // Hjälpfunktion: tile -> bbox i EPSG:4326
            const tileBbox4326 = (tx: number, ty: number) => {
              const lngMin = tx / n * 360 - 180;
              const lngMax = (tx + 1) / n * 360 - 180;
              const latMax = Math.atan(Math.sinh(Math.PI * (1 - 2 * ty / n))) * 180 / Math.PI;
              const latMin = Math.atan(Math.sinh(Math.PI * (1 - 2 * (ty + 1) / n))) * 180 / Math.PI;
              return `${lngMin},${latMin},${lngMax},${latMax}`;
            };
            // Hjälpfunktion: tile -> bbox i EPSG:3857
            const tileBbox3857 = (tx: number, ty: number) => {
              const lngMin = tx / n * 360 - 180;
              const lngMax = (tx + 1) / n * 360 - 180;
              const latMax = Math.atan(Math.sinh(Math.PI * (1 - 2 * ty / n))) * 180 / Math.PI;
              const latMin = Math.atan(Math.sinh(Math.PI * (1 - 2 * (ty + 1) / n))) * 180 / Math.PI;
              const toMerc = (la: number, lo: number) => {
                const mx = lo * 20037508.34 / 180;
                const my = Math.log(Math.tan((90 + la) * Math.PI / 360)) / (Math.PI / 180) * 20037508.34 / 180;
                return { mx, my };
              };
              const swM = toMerc(latMin, lngMin);
              const neM = toMerc(latMax, lngMax);
              return `${swM.mx},${swM.my},${neM.mx},${neM.my}`;
            };

            wmsLayers.forEach(layer => {
              if (!overlays[layer.id]) return;
              const srs = layer.srs || 'EPSG:4326';
              // maxNativeZoom: hämta tiles vid lägre zoom och skala upp
              const wmsZ = (layer.maxNativeZoom != null && z > layer.maxNativeZoom) ? layer.maxNativeZoom : z;
              const wmsN = Math.pow(2, wmsZ);
              const scaleMult = Math.pow(2, z - wmsZ); // 1 om samma zoom, >1 om lägre
              const wmsTileXFloat = (lng + 180) / 360 * wmsN;
              const wmsLatRad = lat * Math.PI / 180;
              const wmsTileYFloat = (1 - Math.log(Math.tan(wmsLatRad) + 1 / Math.cos(wmsLatRad)) / Math.PI) / 2 * wmsN;
              const wmsCenterTileX = Math.floor(wmsTileXFloat);
              const wmsCenterTileY = Math.floor(wmsTileYFloat);
              const wmsTA = Math.ceil(tilesAround / scaleMult) + 2;
              for (let dx = -wmsTA; dx <= wmsTA; dx++) {
                for (let dy = -wmsTA; dy <= wmsTA; dy++) {
                  const tileX = wmsCenterTileX + dx;
                  const tileY = wmsCenterTileY + dy;
                  // Positionera WMS-tile i basmap-tile-gridet
                  const svgX = basePosX + (tileX * scaleMult - centerTileX) * tileSize;
                  const svgY = basePosY + (tileY * scaleMult - centerTileY) * tileSize;
                  const screenX = pan.x + svgX * zoom;
                  const screenY = pan.y + svgY * zoom;
                  const wmsTileScreenSize = tileSize * scaleMult * zoom;
                  if (screenX < -wmsTileScreenSize * 2 || screenX > screenSize.width + wmsTileScreenSize) continue;
                  if (screenY < -wmsTileScreenSize * 2 || screenY > screenSize.height + wmsTileScreenSize) continue;
                  // BBOX vid WMS-zoom
                  const lngMin = tileX / wmsN * 360 - 180;
                  const lngMax = (tileX + 1) / wmsN * 360 - 180;
                  const latMax = Math.atan(Math.sinh(Math.PI * (1 - 2 * tileY / wmsN))) * 180 / Math.PI;
                  const latMin = Math.atan(Math.sinh(Math.PI * (1 - 2 * (tileY + 1) / wmsN))) * 180 / Math.PI;
                  let bbox: string;
                  if (srs === 'EPSG:3857') {
                    const toMerc = (la: number, lo: number) => ({ mx: lo * 20037508.34 / 180, my: Math.log(Math.tan((90 + la) * Math.PI / 360)) / (Math.PI / 180) * 20037508.34 / 180 });
                    const sw = toMerc(latMin, lngMin);
                    const ne = toMerc(latMax, lngMax);
                    bbox = `${sw.mx},${sw.my},${ne.mx},${ne.my}`;
                  } else {
                    bbox = `${lngMin},${latMin},${lngMax},${latMax}`;
                  }
                  let wmsUrl: string;
                  if (layer.customApi) {
                    // Egen API-route (t.ex. körbarhetstiles) — bbox i EPSG:4326
                    wmsUrl = `${layer.url}?bbox=${lngMin},${latMin},${lngMax},${latMax}&width=256&height=256`;
                  } else if (layer.exportImage) {
                    // ArcGIS ImageServer exportImage (t.ex. Gallringsindex)
                    const mercBbox = (() => {
                      const toM = (la: number, lo: number) => ({ mx: lo * 20037508.34 / 180, my: Math.log(Math.tan((90 + la) * Math.PI / 360)) / (Math.PI / 180) * 20037508.34 / 180 });
                      const s = toM(latMin, lngMin), n = toM(latMax, lngMax);
                      return `${s.mx},${s.my},${n.mx},${n.my}`;
                    })();
                    const target = `${layer.exportImage}/exportImage?bbox=${mercBbox}&bboxSR=3857&imageSR=3857&size=256,256&format=png&transparent=true&renderingRule=${encodeURIComponent(layer.renderingRule || '')}&f=image`;
                    wmsUrl = `${layer.url}?url=${encodeURIComponent(target)}`;
                  } else if (layer.proxyTarget) {
                    const target = `${layer.proxyTarget}?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=${encodeURIComponent(layer.layers)}&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=${srs}&BBOX=${bbox}&WIDTH=256&HEIGHT=256`;
                    wmsUrl = `${layer.url}?url=${encodeURIComponent(target)}`;
                  } else {
                    wmsUrl = `${layer.url}?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=${encodeURIComponent(layer.layers)}&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=${srs}&BBOX=${bbox}&WIDTH=256&HEIGHT=256`;
                  }
                  tiles.push(
                    <img
                      key={`wms-${layer.id}-${tileX}-${tileY}-${wmsZ}`}
                      src={wmsUrl}
                      alt=""
                      style={{ position: 'absolute', left: screenX, top: screenY, width: wmsTileScreenSize, height: wmsTileScreenSize, opacity: 0.75, pointerEvents: 'none' }}
                      onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                    />
                  );
                }
              }
            });
            
            return tiles;
          })()}
        </div>
      )}

      {/* === VIDA KARTBILD renderas nu som MapLibre image source === */}

      {/* === SVG OVERLAY (symboler, GPS, mätverktyg) === */}
      <svg
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          touchAction: 'none',
          zIndex: 50,
          pointerEvents: 'none',
          ...(showMap ? {} : {
            background: '#000000',
          }),
        }}
      >
        {/* Defs */}
        <defs>
          <radialGradient id="viewConeGradient" cx="0%" cy="0%" r="100%">
            <stop offset="0%" stopColor="#0a84ff" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#0a84ff" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* SVG-innehåll positioneras via map.project() (ingen grupp-transform) */}
        <g style={{
          pointerEvents: isInDrawingMode ? 'none' : 'auto',
        }}>

          {/* Zoner, linjer, TMA och ritning renderas nu i MapLibre native layers */}
          
          {/* Mätlinje - ritas nu utanför transform så den alltid syns där man drar */}
          
          {/* Markeringar (inte foton) */}
          {visibleLayers.symbols && markers.filter((m): m is MedXY => harXY(m) && !!m.isMarker).map(m => {
            const type = markerTypes.find(t => t.id === m.type);
            const isMenuOpen = markerMenuOpen === m.id;
            const isDragging = draggingMarker === m.id;

            // Projicera SVG-position till skärmkoordinater
            const screenPos = svgToScreen(m.x, m.y);
            if (!screenPos) return null;
            const offsetX = screenPos.x - m.x;
            const offsetY = screenPos.y - m.y;

            // === ZOOM-BASERAD SYNLIGHET ===
            const importantTypes = ['eternitytree', 'naturecorner', 'culturemonument', 'culturestump'];
            const isImportant = importantTypes.includes(m.type || '');
            const isZoomedOut = getMapLibreZoom() < 15;
            const shouldShow = isImportant || !isZoomedOut;

            // Fast storlek — 2x större för tydlighet
            const baseRadius = isZoomedOut ? 28 : 38;
            const baseIconSize = isZoomedOut ? 24 : 34;

            const symbolRadius = getConstrainedSize(isDragging && hasMoved ? baseRadius + 8 : baseRadius);
            const iconSize = getConstrainedSize(isDragging && hasMoved ? baseIconSize + 6 : baseIconSize);
            const photoRadius = getConstrainedSize(isZoomedOut ? 14 : 18);
            const photoOffset = getConstrainedSize(isZoomedOut ? 22 : 28);
            const photoFontSize = getConstrainedSize(isZoomedOut ? 14 : 18);
            const ringRadius = getConstrainedSize(isZoomedOut ? 40 : 54);
            const strokeW = getConstrainedSize(6);
            const bgColor = getIconBackground(m.type || '');
            // Mörkare bakgrund för bättre kontrast
            const darkBg = bgColor === 'rgba(0,0,0,0.6)' ? 'rgba(0,0,0,0.9)' : bgColor;
            const outlineColor = '#fff';   // vit kant på alla färggrupper
            
            // Returnera null om symbolen inte ska visas
            if (!shouldShow) return null;

            // Visuell rendering sker nu via MapLibre symbol layer (GPU).
            // SVG-overlayen renderar bara en osynlig hit-area för drag/klick.
            return (
              <g key={m.id}>
                {/* Symboler går inte längre att dra (borttaget — drag fångade fingret vid nyp och
                    flyttade symbolen av misstag). Träffytan är pointer-events:none så nyp/pan går
                    rakt till kartan (ren zoom). Tap → öppna kort fångas via MapLibre-klick på
                    markers-hit (se click-effekten). */}
                <g
                  transform={`translate(${offsetX}, ${offsetY})`}
                  style={{ opacity: 0, pointerEvents: 'none' }}
                >
                  <circle
                    cx={m.x}
                    cy={m.y}
                    r={symbolRadius}
                    fill="transparent"
                    stroke="transparent"
                    strokeWidth={getConstrainedSize(4)}
                  />
                </g>
              </g>
            );
          })}

          {/* Pilar */}
          {visibleLayers.arrows && markers.filter((m): m is MedXY => harXY(m) && !!m.isArrow).map(m => {
            const arrow = arrowTypes.find(t => t.id === m.arrowType);
            const isDragging = draggingMarker === m.id;
            const opacity = 1;
            const arrowScale = getConstrainedSize(2);
            const ringRadius = getConstrainedSize(50);
            const photoRadius = getConstrainedSize(18);
            const photoOffset = getConstrainedSize(32);
            const photoFontSize = getConstrainedSize(18);
            // Projicera position
            const screenPos = svgToScreen(m.x, m.y);
            if (!screenPos) return null;
            const offsetX = screenPos.x - m.x;
            const offsetY = screenPos.y - m.y;
            return (
              <g key={m.id} transform={`translate(${offsetX}, ${offsetY})`} style={{ opacity: opacity }}>
                {/* Pilar går inte längre att dra (samma zoom-krock som symboler). pointer-events:none
                    → nyp/pan går till kartan. Tap → kort via MapLibre-klick på arrows-hit. Rotation
                    finns kvar (armas av Rotera-knappen i kortet, inte av denna träffyta). */}
                <g
                  transform={`translate(${m.x}, ${m.y})`}
                  style={{ pointerEvents: 'none' }}
                >
                  {/* Pilen ritas nu via MapLibre arrows-layer (geo-låst, geo-riktad). Här bara
                      osynlig hit-area för drag/klick — samma mönster som symbolernas hit-area. */}
                  <circle cx={0} cy={0} r={getConstrainedSize(30)} fill="rgba(0,0,0,0)" />
                </g>
                {/* Foto-indikator (utanför rotation) */}
                {harFoto(m) && (
                  <>
                    <circle cx={m.x + photoOffset} cy={m.y - photoOffset} r={photoRadius} fill="#30d158" stroke="#fff" strokeWidth={getConstrainedSize(2)} />
                    <text x={m.x + photoOffset} y={m.y - photoOffset} textAnchor="middle" dominantBaseline="central" fontSize={photoFontSize} style={{ pointerEvents: 'none' }}>
                      📷
                    </text>
                  </>
                )}
              </g>
            );
          })}
          
          {/* Linjer/zoner klickas nu via MapLibre layers (line-hitbox, zone-fill) */}

          {/* AKTIVA MÄTVÄGEN — otvetydigt markerad: bred halo + vit kappa + färgkärna + streckad
              mätlinje till förarens position. Omöjlig att förväxla med de andra vägarna. */}
          {stickvagMode && (() => {
            const vag = getMatVag();
            if (!vag?.path) return null;
            const d = vag.path.map((p, i) => {
              const s = svgToScreen(p.x, p.y);
              return s ? `${i === 0 ? 'M' : 'L'} ${s.x} ${s.y}` : '';
            }).join(' ');
            const col = stickvagFargHex(vag.lineType);
            const posS = gpsMapPosition ? svgToScreen(gpsMapPosition.x, gpsMapPosition.y) : null;
            const cp = gpsMapPosition ? getDistanceToPath(gpsMapPosition, vag.path).closestPoint : null;
            const cpS = cp ? svgToScreen(cp.x, cp.y) : null;
            return (
              <g>
                <path d={d} fill="none" stroke={col} strokeWidth={20} strokeLinecap="round" strokeLinejoin="round" opacity={0.22} />
                <path d={d} fill="none" stroke="#fff" strokeWidth={11} strokeLinecap="round" strokeLinejoin="round" opacity={0.95} />
                <path d={d} fill="none" stroke={col} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
                {posS && cpS && (
                  <line x1={posS.x} y1={posS.y} x2={cpS.x} y2={cpS.y} stroke="#fff" strokeWidth={2} strokeDasharray="5,5" opacity={0.85} />
                )}
                {/* BANDET ATT GÅ I: brett som toleransen (GPS:en är inte exaktare än så), streckad mittlinje. */}
                {(() => {
                  const band = snitselBand();
                  if (!band) return null;
                  const a = svgToScreen(vag.path[0].x, vag.path[0].y), b = svgToScreen(vag.path[0].x + 10 / scale, vag.path[0].y);
                  const pxPerM = a && b ? Math.hypot(b.x - a.x, b.y - a.y) / 10 : 0;
                  const bredd = Math.max(AVSTAND.m, 2 * (stickvagSettings?.tolerance || 3) * pxPerM);
                  return band.bitar.map((bit, i) => {
                    const bd = bit.map((p, k) => { const sp = svgToScreen(p.x, p.y); return sp ? `${k === 0 ? 'M' : 'L'} ${sp.x} ${sp.y}` : ''; }).join(' ');
                    return (
                      <g key={i} data-testid="snitsel-band">
                        <path d={bd} fill="none" stroke={FARG.text} strokeOpacity={0.22} strokeWidth={bredd} strokeLinecap="round" strokeLinejoin="round" />
                        <path d={bd} fill="none" stroke={FARG.text} strokeOpacity={0.9} strokeWidth={2} strokeDasharray="7,7" />
                      </g>
                    );
                  });
                })()}
              </g>
            );
          })()}


          {/* GPS-spårad linje (live) */}
          {/* Spåras en yta: en tunn streckad linje visar hur den sluts tillbaka till starten (lib/gpsSparYta). */}
          {gpsLineType && arYtSparning(gpsLineType) && gpsPath.length > 2 && (() => {
            const a = svgToScreen(gpsPath[gpsPath.length - 1].x, gpsPath[gpsPath.length - 1].y);
            const b = svgToScreen(gpsPath[0].x, gpsPath[0].y);
            return a && b ? <line data-testid="gps-yta-slut" x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={gpsSparFarg(gpsLineType)} strokeWidth={2} strokeDasharray="4,6" opacity={0.7} /> : null;
          })()}
          {gpsLineType && gpsPath.length > 1 && (
            <path
              d={gpsPath.map((p, i) => {
                const s = svgToScreen(p.x, p.y);
                return s ? `${i === 0 ? 'M' : 'L'} ${s.x} ${s.y}` : '';
              }).join(' ')}
              fill="none"
              stroke={gpsLineType === 'mainRoad' && gpsFargRef.current ? basvagFargHex(gpsFargRef.current) : gpsSparFarg(gpsLineType)}
              strokeWidth={4}
              strokeDasharray="8,8"
              style={{ animation: 'pulse 1s infinite' }}
            />
          )}

          {/* GPS position med ljuskägla */}
          {isTracking && (() => {
            // Projicera GPS-position till skärm
            const gpsPos = gps.pos();   // ögonblicksbild: medan spårning pågår renderas sidan ändå av spårpunkterna
            const gpsScreen = gpsPos
              ? (() => { const map = mapInstanceRef.current; return map ? map.project([gpsPos.lon, gpsPos.lat]) : null; })()
              : svgToScreen(gpsMapPosition.x, gpsMapPosition.y);
            if (!gpsScreen) return null;
            const gpx = gpsScreen.x;
            const gpy = gpsScreen.y;
            return (
            <g>
              {/* Ljuskägla - visar riktning när kompass är på */}
              {compassMode && isTracking && (() => {
                const coneRadius = getConstrainedSize(80);
                return (
                  <path
                    d={`M ${gpx} ${gpy}
                        L ${gpx + Math.sin((deviceHeading - 30) * Math.PI / 180) * coneRadius} ${gpy - Math.cos((deviceHeading - 30) * Math.PI / 180) * coneRadius}
                        A ${coneRadius} ${coneRadius} 0 0 1 ${gpx + Math.sin((deviceHeading + 30) * Math.PI / 180) * coneRadius} ${gpy - Math.cos((deviceHeading + 30) * Math.PI / 180) * coneRadius}
                        Z`}
                    fill="url(#viewConeGradient)"
                    opacity={0.6}
                  />
                );
              })()}
              {/* GPS-prick - färg baserat på accuracy */}
              <circle
                cx={gpx} cy={gpy} r={getConstrainedSize(12)}
                data-testid="gps-matprick"
                fill={stickvagMode ? FARG.bla : gpsAccuracy != null ? (gpsAccuracy < 5 ? '#30d158' : gpsAccuracy <= 10 ? '#f59e0b' : '#ff453a') : colors.blue}
                stroke="#fff"
                strokeWidth={getConstrainedSize(3)}
                style={{ animation: 'pulse 1.5s infinite' }}
              />
              {/* Riktningspil när kompass är på */}
              {compassMode && (() => {
                const arrowScale = getConstrainedSize(1);
                return (
                  <path
                    d={`M ${gpx} ${gpy - 18 * arrowScale}
                        L ${gpx - 6 * arrowScale} ${gpy - 8 * arrowScale}
                        L ${gpx + 6 * arrowScale} ${gpy - 8 * arrowScale} Z`}
                    fill="#fff"
                    transform={`rotate(${deviceHeading}, ${gpx}, ${gpy})`}
                  />
                );
              })()}
            </g>
            );
          })()}
          
          {/* (Rotations-indikatorn på kartan borttagen — rotation sker nu i pil-kortet, ej på kartan) */}

          {/* Ritmarkör - visar var linjen ritas */}
          {isDrawing && drawCursor && (
            <g>
              {/* Yttre ring */}
              <circle 
                cx={drawCursor.x} 
                cy={drawCursor.y} 
                r={16} 
                fill="none"
                stroke={isDrawMode ? (drawType === 'mainRoad' && drawFarg ? basvagFargHex(drawFarg) : lineTypes.find(t => t.id === drawType)?.color) : zoneTypes.find(t => t.id === zoneType)?.color}
                strokeWidth={2}
                opacity={0.8}
              />
              {/* Inre prick */}
              <circle 
                cx={drawCursor.x} 
                cy={drawCursor.y} 
                r={4} 
                fill={isDrawMode ? (drawType === 'mainRoad' && drawFarg ? basvagFargHex(drawFarg) : lineTypes.find(t => t.id === drawType)?.color) : zoneTypes.find(t => t.id === zoneType)?.color}
              />
              {/* Linje från finger till markör (bara touch) */}
              <line
                x1={drawCursor.x}
                y1={drawCursor.y}
                x2={drawCursor.x}
                y2={drawCursor.y + drawOffset / zoom}
                stroke="rgba(255,255,255,0.3)"
                strokeWidth={1}
                strokeDasharray="4,4"
              />
            </g>
          )}
          
          {/* Mätmarkör - visar var man mäter */}
          {isMeasuring && drawCursor && (
            <g>
              {/* Yttre ring */}
              <circle 
                cx={drawCursor.x} 
                cy={drawCursor.y} 
                r={18} 
                fill="none"
                stroke={colors.blue}
                strokeWidth={3}
                opacity={0.9}
              />
              {/* Inre prick */}
              <circle 
                cx={drawCursor.x} 
                cy={drawCursor.y} 
                r={5} 
                fill={colors.blue}
              />
              {/* Linje från finger till markör */}
              <line
                x1={drawCursor.x}
                y1={drawCursor.y}
                x2={drawCursor.x}
                y2={drawCursor.y + drawOffset / zoom}
                stroke="rgba(255,255,255,0.4)"
                strokeWidth={2}
                strokeDasharray="6,4"
              />
            </g>
          )}
        </g>
      </svg>
      
      {/* === MÄTLINJE OVERLAY - ritas direkt på skärmen === */}
      {measureMode && measurePath.length > 0 && (
        <svg
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
            zIndex: 100,
          }}
        >
          {/* Linjen */}
          {measurePath.length > 1 && (
            <path
              d={measurePath.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')}
              fill="none"
              stroke="#0a84ff"
              strokeWidth={6}
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.5))' }}
            />
          )}
          
          {/* Startpunkt */}
          <circle 
            cx={measurePath[0].x} 
            cy={measurePath[0].y} 
            r={12} 
            fill="#0a84ff" 
            stroke="#fff" 
            strokeWidth={3} 
          />
          
          {/* Slutpunkt + mått */}
          {measurePath.length > 1 && (() => {
            const end = measurePath[measurePath.length - 1];
            const len = calculateLength(measurePath);
            const txt = formatLength(len);
            return (
              <>
                {/* Pulsande ring runt slutpunkten - visar att man kan fortsätta */}
                {!isMeasuring && (
                  <circle 
                    cx={end.x} 
                    cy={end.y} 
                    r={25} 
                    fill="none"
                    stroke="#0a84ff"
                    strokeWidth={2}
                    opacity={0.5}
                    style={{ animation: 'pulse 1.5s infinite' }}
                  />
                )}
                <circle cx={end.x} cy={end.y} r={14} fill="#0a84ff" stroke="#fff" strokeWidth={3} />
                <rect
                  x={end.x - 50}
                  y={end.y - 48}
                  width={100}
                  height={32}
                  rx={16}
                  fill="#0a84ff"
                  style={{ filter: 'drop-shadow(0 2px 8px rgba(0,0,0,0.5))' }}
                />
                <text
                  x={end.x}
                  y={end.y - 27}
                  textAnchor="middle"
                  fontSize="18"
                  fontWeight="700"
                  fill="#fff"
                >
                  {txt}
                </text>
              </>
            );
          })()}
        </svg>
      )}

      {/* === YTMÄTNING OVERLAY === */}
      {measureAreaMode && measurePath.length > 0 && (
        <svg
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
            zIndex: 100,
          }}
        >
          {/* Fylld polygon */}
          {measurePath.length > 2 && (
            <path
              d={measurePath.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ') + ' Z'}
              fill="rgba(34, 197, 94, 0.3)"
              stroke="#30d158"
              strokeWidth={4}
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.3))' }}
            />
          )}
          
          {/* Linje om bara 2 punkter */}
          {measurePath.length === 2 && (
            <path
              d={`M ${measurePath[0].x} ${measurePath[0].y} L ${measurePath[1].x} ${measurePath[1].y}`}
              fill="none"
              stroke="#30d158"
              strokeWidth={4}
              strokeLinecap="round"
            />
          )}
          
          {/* Startpunkt */}
          <circle 
            cx={measurePath[0].x} 
            cy={measurePath[0].y} 
            r={12} 
            fill="#30d158" 
            stroke="#fff" 
            strokeWidth={3} 
          />
          
          {/* Slutpunkt + area-mått */}
          {measurePath.length > 2 && (() => {
            // Beräkna area (Shoelace formula) - konvertera pixlar till meter
            const pixelArea = Math.abs(measurePath.reduce((sum, p, i) => {
              const next = measurePath[(i + 1) % measurePath.length];
              return sum + (p.x * next.y) - (next.x * p.y);
            }, 0) / 2);
            
            // Konvertera till m² och sedan till ha (1 ha = 10000 m²)
            // scale = meter per pixel
            const areaM2 = pixelArea * scale * scale;
            const areaHa = areaM2 / 10000;
            
            const txt = areaHa >= 0.01 ? `${svTal(areaHa, 2)} ha` : `${Math.round(areaM2)} m²`;
            
            // Hitta mittpunkt för att visa texten
            const centerX = measurePath.reduce((sum, p) => sum + p.x, 0) / measurePath.length;
            const centerY = measurePath.reduce((sum, p) => sum + p.y, 0) / measurePath.length;
            
            const end = measurePath[measurePath.length - 1];
            
            return (
              <>
                {/* Pulsande ring runt slutpunkten */}
                {!isMeasuring && (
                  <circle 
                    cx={end.x} 
                    cy={end.y} 
                    r={25} 
                    fill="none"
                    stroke="#30d158"
                    strokeWidth={2}
                    opacity={0.5}
                    style={{ animation: 'pulse 1.5s infinite' }}
                  />
                )}
                <circle cx={end.x} cy={end.y} r={14} fill="#30d158" stroke="#fff" strokeWidth={3} />
                
                {/* Area-etikett i mitten */}
                <rect
                  x={centerX - 55}
                  y={centerY - 18}
                  width={110}
                  height={36}
                  rx={18}
                  fill="#30d158"
                  style={{ filter: 'drop-shadow(0 2px 8px rgba(0,0,0,0.5))' }}
                />
                <text
                  x={centerX}
                  y={centerY + 6}
                  textAnchor="middle"
                  fontSize="18"
                  fontWeight="700"
                  fill="#fff"
                >
                  {txt}
                </text>
              </>
            );
          })()}
        </svg>
      )}
      {/* Zoom-knappar borttagna */}

      {/* Kompass-rosen är borta (Martin 2026-10-04) — kompassen bor i Lager-menyn (rad "Kompass"); "rotera kartan" ligger kvar i Inställningar. */}

      {/* === GPS ACCURACY TEXT (vänster nere) === */}
      {/* Gå-läget har noggrannheten i panelen överst — en GPS-text, inte två. */}
      {isTracking && !stickvagMode && gpsAccuracy != null && (
        <div className="glas" style={{
          position: 'absolute',
          bottom: menuOpen ? menuHeight + 110 : 100,
          left: '15px',
          padding: '4px 10px',
          borderRadius: '8px',
          color: gpsAccuracy < 5 ? '#30d158' : gpsAccuracy <= 10 ? '#f59e0b' : '#ff453a',
          fontSize: '13px',
          fontWeight: '600',
          fontVariantNumeric: 'tabular-nums',
          zIndex: 150,
          transition: 'all 0.3s ease',
        }}>
          {gpsKallaTyp === 'geolocation' ? `GPS ${osakerhetsText(gpsAccuracy)}` : `GPS: ${Math.round(gpsAccuracy)}m`}
        </div>
      )}

      {/* Larmkoordinat: popup vid tryck på märket — tillfartsväg (SAMMA fält som Larm-fliken), flytta, ta bort */}
      {/* Gemensamt trakt-kort: rubrik + typ/källa (Vida/Skogsstyrelsen/RAÄ) + nr/areal + textrader */}
      <TraktInfoKort
        currentMedarbetare={currentMedarbetare}
        deleteMarker={deleteMarker}
        isAdminRiktig={isAdminRiktig}
        isRecordingAudio={isRecordingAudio}
        justeraGrans={justeraGrans}
        kk={kk}
        korTraktAnalysPolygon={korTraktAnalysPolygon}
        kortPortal={kortPortal}
        linjeRed={linjeRed}
        malbildRoll={malbildRoll}
        markers={markers}
        objektListaVal={objektListaVal}
        objektNumrering={objektNumrering}
        pendingFotoNyckelRef={pendingFotoNyckelRef}
        raderaFraga={raderaFraga}
        raderaJusterade={raderaJusterade}
        raderaYtaMedia={raderaYtaMedia}
        recordingSeconds={recordingSeconds}
        recordingYtaNyckel={recordingYtaNyckel}
        redigeraGransNummer={redigeraGransNummer}
        runVolymBerakning={runVolymBerakning}
        setFullscreenPhoto={setFullscreenPhoto}
        setRaderaFraga={setRaderaFraga}
        skotarLass={skotarLass}
        skotarLassAktiv={skotarLassAktiv}
        sparaYtaMediaText={sparaYtaMediaText}
        stangTraktKort={stangTraktKort}
        startaHornEdit={startaHornEdit}
        tillbakaTillLista={tillbakaTillLista}
        tmaResults={tmaResults}
        toggleYtaAudioRecording={toggleYtaAudioRecording}
        tractAnalysis={tractAnalysis}
        traktInfo={traktInfo}
        traktKortNyckel={traktKortNyckel}
        traktKortVida={traktKortVida}
        traktStapel={traktStapel}
        valtObjekt={valtObjekt}
        vidaAvverkas={vidaAvverkas}
        ytaFotoInputRef={ytaFotoInputRef}
        ytaMedia={ytaMedia}
        ytaMediaFel={ytaMediaFel}
        ytaMediaSparar={ytaMediaSparar}
      />

      {larmPopupOpen && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 300 }}
          onClick={() => { setLarmPopupOpen(false); setLarmConfirmDelete(false); }}
        >
          <div
            style={{ background: '#000', borderRadius: '24px', padding: '28px', width: '90%', maxWidth: '500px', border: '1px solid rgba(255,255,255,0.15)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '4px' }}>
              <div style={{ width: '32px', height: '32px', borderRadius: '16px', background: '#0a84ff', border: '2px solid #fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
              </div>
              <div style={{ fontSize: '17px', fontWeight: 600, color: '#fff' }}>Larmkoordinat / mötesplats</div>
            </div>
            <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.35)', fontFamily: 'monospace', marginBottom: '18px', paddingLeft: '44px' }}>
              {(() => {
                const _la = parseFloat((infoLarmLat || '').replace(',', '.'));
                const _ln = parseFloat((infoLarmLng || '').replace(',', '.'));
                return (Number.isFinite(_la) && Number.isFinite(_ln)) ? _la.toFixed(5) + ', ' + _ln.toFixed(5) : '';
              })()}
            </div>
            <div style={{ fontSize: '13px', color: '#fff', marginBottom: '8px' }}>Tillfartsväg</div>
            <textarea value={infoLarmBeskrivning} onChange={e => setInfoLarmBeskrivning(e.target.value)} placeholder="Beskriv tillfartsväg och mötesplats"
              style={{ width: '100%', minHeight: '70px', padding: '12px', borderRadius: '10px', marginBottom: '18px', boxSizing: 'border-box', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', fontSize: '13px', outline: 'none', resize: 'vertical', fontFamily: 'inherit' }} />
            {!larmConfirmDelete ? (
              <div style={{ display: 'flex', gap: '10px' }}>
                <button onClick={() => { larmPlaceringFromRef.current = 'karta'; setLarmPopupOpen(false); setLarmPlacering(true); }}
                  style={{ flex: 1, padding: '13px', borderRadius: '12px', border: 'none', background: '#0a84ff', color: '#fff', fontSize: '14px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                  Flytta
                </button>
                <button onClick={() => setLarmConfirmDelete(true)}
                  style={{ flex: 1, padding: '13px', borderRadius: '12px', border: '1px solid rgba(239,68,68,0.4)', background: 'transparent', color: '#ff453a', fontSize: '14px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                  Ta bort
                </button>
              </div>
            ) : (
              <div>
                <div style={{ fontSize: '14px', color: '#fff', marginBottom: '4px', textAlign: 'center' }}>Ta bort mötesplatsen?</div>
                <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.35)', marginBottom: '12px', textAlign: 'center' }}>Koordinat och tillfartsväg tas bort.</div>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button onClick={() => setLarmConfirmDelete(false)}
                    style={{ flex: 1, padding: '13px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.15)', background: 'transparent', color: '#8e8e93', fontSize: '14px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                    Avbryt
                  </button>
                  <button onClick={() => {
                    setInfoLarmLat(''); setInfoLarmLng(''); setInfoLarmKalla(null); setInfoLarmBekraftad(false); setInfoLarmBeskrivning('');
                    setLarmConfirmDelete(false); setLarmPopupOpen(false);
                  }}
                    style={{ flex: 1, padding: '13px', borderRadius: '12px', border: 'none', background: '#ff453a', color: '#fff', fontSize: '14px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                    Ta bort
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Larmkoordinat: "peka på karta"-läge — kartan syns, nästa tap sätter punkten */}
      {larmPlacering && (
        <div style={{ position: 'fixed', top: 'calc(env(safe-area-inset-top, 0px) + 16px)', left: '50%', transform: 'translateX(-50%)', zIndex: 400, display: 'flex', alignItems: 'center', gap: '12px', background: 'rgba(10,132,255,0.96)', color: '#fff', fontSize: '14px', fontWeight: 500, padding: '12px 16px', borderRadius: '14px', boxShadow: '0 4px 20px rgba(0,0,0,0.4)', maxWidth: '92vw' }}>
          <span>Tryck på kartan där räddningstjänsten kan mötas</span>
          <button onClick={() => { setLarmPlacering(false); if (larmPlaceringFromRef.current === 'trakt') setTraktOpen(true); }} style={{ flexShrink: 0, padding: '6px 12px', borderRadius: '9px', border: 'none', background: 'rgba(255,255,255,0.22)', color: '#fff', fontSize: '13px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>Avbryt</button>
        </div>
      )}

      {/* "Redigera hörn": EN rad nertill som övriga ritlägen — antal hörn, Ångra (hela redigeringen, ett steg i taget), Spara, Avbryt. Dra ett hörn, dra en mittpunkt för ett nytt, tryck på ett hörn för att ta bort det. */}
      {hornEditActive && (
        <KorvyNertillList
          testid="hornedit-list"
          smal={smalSkarm}
          text={`${hornAntal} hörn${hornDelarAntal > 1 ? ` · ${hornDelarAntal} delar` : ''} · dra hörn · tryck på linjen = nytt hörn`}
          knappar={[
            { etikett: 'Ångra', onClick: hornAngra, av: hornAngraAntal === 0, testid: 'hornedit-angra' },
            { etikett: 'Spara', onClick: () => avslutaHornEdit(true), gron: true, testid: 'hornedit-spara' },
            AVBRYT_KNAPP(() => avslutaHornEdit(false), 'hornedit-avbryt'),
          ]}
        />
      )}
      {hornKvitto && !hornEditActive && (
        <KorvyKvitto text={hornKvitto.text} ton={hornKvitto.ton} smal={smalSkarm} />
      )}
      {/* "Ta bort hörn" vid det markerade hörnet (följer hörnet när kartan rör sig). Inte under tre hörn: en yta behöver minst tre. */}
      {hornEditActive && hornVal != null && hornTopRef.current != null && topTaBort(hornTopRef.current, hornVal) !== hornTopRef.current && (
        <div ref={hornKnappRef} data-testid="hornedit-tabort-ram" style={{ position: 'fixed', left: 0, top: 0, zIndex: 410, pointerEvents: 'none', willChange: 'transform' }}>
          <button type="button" data-testid="hornedit-tabort" onClick={hornTaBort} className="press-dim"
            style={{ ...KNAPP.sekundar, pointerEvents: 'auto', width: 'auto', minHeight: TRAFFYTA.min, padding: `0 ${AVSTAND.l}px`, background: FARG.kort, border: `1px solid ${FARG.linje}`, color: FARG.rod, whiteSpace: 'nowrap', transform: `translate(-50%, calc(-100% - ${AVSTAND.l}px))` }}>
            Ta bort hörn
          </button>
        </div>
      )}

      {/* "GPS saknas" — ENDA GPS-texten på skärmen: ingen giltig fix på över en minut (lib/gpsSaknas). Syns aldrig med bra fix (ren skärm). */}
      {gpsSaknasNu && korvyActive && !startOverlayAktiv && (
        <div data-testid="gps-saknas" style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 150px)', zIndex: 50, background: 'rgba(28,28,30,0.92)', color: '#8e8e93', fontSize: '13px', fontWeight: 600, padding: '8px 14px', borderRadius: '18px', pointerEvents: 'none', whiteSpace: 'nowrap' }}>
          GPS saknas – spåret loggas inte
        </div>
      )}

      {/* === ANTAL-PROMPT vid utsättning (evighetsträd/naturhörna/högstubbe) === */}
      {antalPrompt && (() => {
        const m = markers.find(mm => String(mm.id) === antalPrompt.markerId);
        const rubrik = antalPrompt.type === 'highstump' ? 'Hur många högstubbar?' : 'Hur många träd?';
        const val = m?.antal ?? 1;
        const setVal = (n: number) => setMarkers(prev => prev.map(mm => String(mm.id) === antalPrompt.markerId ? { ...mm, antal: Math.max(1, n) } : mm));
        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 400 }}
            onClick={() => setAntalPrompt(null)}>
            <div style={{ background: '#000', borderRadius: '24px', padding: '28px', width: '86%', maxWidth: '360px', border: '1px solid rgba(255,255,255,0.15)' }}
              onClick={ev => ev.stopPropagation()}>
              <div style={{ fontSize: '17px', fontWeight: 600, color: '#fff', textAlign: 'center', marginBottom: '20px' }}>{rubrik}</div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '20px', marginBottom: '24px' }}>
                <button type="button" className="btn-press" onClick={() => setVal(val - 1)}
                  style={{ width: '52px', height: '52px', borderRadius: '26px', border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: '28px', lineHeight: 1, cursor: 'pointer' }}>−</button>
                {/* Fältet tar inte fokus av sig självt (Martin 2026-11-11): siffran stod blåmarkerad varje gång — det vanliga är 1, och − / + räcker. Tryck i fältet för att skriva. */}
                <input type="number" inputMode="numeric" min={1}
                  value={val}
                  onChange={ev => { const n = parseInt(ev.target.value, 10); setVal(Number.isFinite(n) ? n : 1); }}
                  style={{ width: '110px', textAlign: 'center', padding: '14px 0', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: '32px', fontWeight: 700, fontFamily: 'inherit', outline: 'none' }} />
                <button type="button" className="btn-press" onClick={() => setVal(val + 1)}
                  style={{ width: '52px', height: '52px', borderRadius: '26px', border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: '28px', lineHeight: 1, cursor: 'pointer' }}>+</button>
              </div>
              <button type="button" className="btn-press" onClick={() => setAntalPrompt(null)}
                style={{ ...KNAPP.primar, cursor: 'pointer' }}>Klar</button>
            </div>
          </div>
        );
      })()}

      {/* === GRIND: hänglåskoden skrivs när grinden sätts (bara siffror). Visas i körvyn inom ~50 m (lib/grind), aldrig i A4-rapporten. === */}
      {kodPrompt && (() => {
        const m = markers.find(mm => String(mm.id) === kodPrompt);
        const val = String(m?.kod ?? '');
        const setVal = (v: string) => setMarkers(prev => prev.map(mm => String(mm.id) === kodPrompt ? { ...mm, kod: rensaGrindKod(v) } : mm));
        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 400 }}
            onClick={() => setKodPrompt(null)}>
            <div style={{ background: '#000', borderRadius: '24px', padding: '28px', width: '86%', maxWidth: '360px', border: '1px solid rgba(255,255,255,0.15)' }}
              onClick={ev => ev.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '14px' }}><SymbolIkon typ={GRIND_TYP} storlek={52} /></div>
              <div style={{ fontSize: '17px', fontWeight: 600, color: '#fff', textAlign: 'center', marginBottom: '6px' }}>Hänglåskod</div>
              <div style={{ fontSize: '14px', color: '#8e8e93', textAlign: 'center', marginBottom: '18px' }}>Bara siffror. Förarna ser koden när de är nära grinden.</div>
              <input data-testid="grind-kod-falt" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" autoFocus value={val}
                onChange={ev => setVal(ev.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', textAlign: 'center', padding: '14px 0', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: '32px', fontWeight: 700, letterSpacing: '4px', fontFamily: 'inherit', marginBottom: '20px' }} />
              <button type="button" className="btn-press" onClick={() => setKodPrompt(null)}
                style={{ width: '100%', padding: '15px', borderRadius: '14px', border: 'none', background: '#0a84ff', color: '#fff', fontSize: '16px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>Klar</button>
            </div>
          </div>
        );
      })()}

      {/* === CENTRERA-KNAPP — EN komponent, samma beteende och utseende i körvyn och planeringsvyn (lib/centrera). Körvyn: dold så
             länge kartan följer maskinen; drar föraren i kartan pausas följningen och knappen syns; tryck → följning igen.
             Planeringen: dold när kartan står på positionen; dras kartan bort syns den; tryck → centrera EN gång (ingen följning). */}
      {valtObjekt && !(volymLoading || volymResultat) && !mini.kartaIMini && (
        <CentreraKnapp synlig={centreraSynlig} onTryck={centreraTryck} onHall={korvyActive ? () => setZoomValOppen(true) : undefined} />
      )}
      {korvyActive && zoomValOppen && centreraSynlig && !mini.kartaIMini && <CentreraZoomVal onSpara={sparaZoomNu} onStang={() => setZoomValOppen(false)} />}
      {/* KOMPASSEN: bara medan kartan är vriden för hand (två fingrar) i förarens körvy. Ett tryck → tillbaka till valt läge (Följ riktning / Norr uppåt) och kompassen försvinner. */}
      {hand.roterad && !mini.kartaIMini && <KartKompass bearing={hand.bearing} onTryck={kompassTryck} />}
      {korvyActive && zoomKvitto && !mini.kartaIMini && <KorvyKvitto text="Zoomen sparad" ton="ok" smal={smalSkarm} />}
      {/* MINIKARTAN: samma Centrera-knapp, samma håll-in-val och samma kvitto — ritade i minifönstret (ingen automatisk återgång; knappen kommer när kartan flyttats eller zoomats). */}
      {mini.kartaIMini && mini.handtag && valtObjekt && createPortal(
        <>
          <CentreraKnapp synlig={centreraSynlig} onTryck={centreraTryck} onHall={() => setZoomValOppen(true)} bottom={`${AVSTAND.m + (larm.kort ? MINI_LARM_RAD_HOJD + AVSTAND.xs : 0)}px`} />
          {hand.roterad && <div style={{ pointerEvents: 'auto' }}><KartKompass bearing={hand.bearing} onTryck={kompassTryck} bottom={`${AVSTAND.m + (larm.kort ? MINI_LARM_RAD_HOJD + AVSTAND.xs : 0) + 44 + AVSTAND.s}px`} /></div>}
          {zoomValOppen && centreraSynlig && <div style={{ pointerEvents: 'auto' }}><CentreraZoomVal onSpara={sparaZoomNu} onStang={() => setZoomValOppen(false)} bottom={`${AVSTAND.m + (larm.kort ? MINI_LARM_RAD_HOJD + AVSTAND.xs : 0) + 44 + AVSTAND.s}px`} /></div>}
          {zoomKvitto && <KorvyKvitto text="Zoomen sparad" ton="ok" smal />}
        </>, mini.handtag.over)}

      {/* === FLYTTA-INDIKATOR === */}
      {draggingMarker && hasMoved && (
        <div style={{
          position: 'absolute',
          top: '120px',
          left: '50%',
          transform: 'translateX(-50%)',
          background: colors.blue,
          color: '#fff',
          padding: '10px 20px',
          borderRadius: '16px',
          fontSize: '13px',
          fontWeight: '600',
          zIndex: 150,
          animation: 'fadeIn 0.2s ease',

        }}>
          Släpp för att placera
        </div>
      )}
      
      {/* (ROTERA-INDIKATOR "Dra runt pilen" borttagen — rotation sker nu i pil-kortet med ratt + ⟲/⟳) */}

      {/* === MARKERING MENY (popup) === */}
      {/* RISA-DEL: instruktionsbanner (två tapp längs basvägen) */}
      {risaMarkMode && (
        <div style={{
          position: 'fixed', top: 'calc(env(safe-area-inset-top) + 70px)', left: '50%', transform: 'translateX(-50%)',
          zIndex: 350, background: 'rgba(0,0,0,0.88)', border: '1px solid rgba(59,130,246,0.6)',
          borderRadius: '14px', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: '14px', maxWidth: '92vw',
        }}>
          <span className="material-symbols-outlined" style={{ fontSize: 20, color: '#3b82f6' }}>water_drop</span>
          <div style={{ fontSize: '14px', color: '#fff' }}>
            {risaTaps.length === 0 ? 'Tryck där risningen börjar på basvägen' : 'Tryck där risningen slutar'}
          </div>
          <button onClick={avbrytRisaMarkering} style={{ background: 'rgba(255,255,255,0.12)', border: 'none', color: '#fff', borderRadius: '10px', padding: '8px 14px', fontSize: '13px', cursor: 'pointer', fontFamily: 'inherit' }}>Avbryt</button>
        </div>
      )}

      {/* TMA-VÄGDATA: INGEN banner på kartan (borttagen). Statusen bor i +-menyns "Vägdata"-rad, och
          enda kartsignalen är en röd prick på +-knappen när status='misslyckad' (se +-knappen). */}

      {/* APP-EGEN DIALOG — bekräftelse (Avbryt/OK) + besked/fel (OK). Ersätter window.confirm()/alert()
          som tystas i inbäddade lägen. Backdrop/Avbryt = avbryt (kör aldrig onOk); OK stänger och kör onOk. */}
      {appDialog && (
        <>
          <div onClick={() => setAppDialog(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 710 }} />
          <div role="dialog" aria-modal="true" style={{
            position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%,-50%)',
            width: 'min(420px, 92vw)', zIndex: 720,
            background: '#101012', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 20,
            boxShadow: '0 18px 50px rgba(0,0,0,0.6)', padding: '20px 20px 18px',
            fontFamily: "-apple-system,BlinkMacSystemFont,'SF Pro Display',system-ui,sans-serif",
          }}>
            <div style={{ fontSize: 15.5, lineHeight: 1.5, color: '#fff', marginBottom: 18, whiteSpace: 'pre-wrap' }}>{appDialog.message}</div>
            <div style={{ display: 'flex', gap: 10 }}>
              {appDialog.cancelLabel && (
                <button onClick={() => setAppDialog(null)} style={{ flex: 1, minHeight: 48, borderRadius: 13, border: '1px solid rgba(255,255,255,0.14)', background: 'transparent', color: '#fff', fontSize: 15.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>{appDialog.cancelLabel}</button>
              )}
              <button onClick={() => { const cb = appDialog.onOk; setAppDialog(null); cb?.(); }} style={{ flex: 1, minHeight: 48, borderRadius: 13, border: 'none', background: '#0a84ff', color: '#fff', fontSize: 15.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{appDialog.okLabel}</button>
            </div>
          </div>
        </>
      )}

      {/* BASVÄG-MERGE: app-eget bekräftelsekort (aldrig window.confirm — blockeras tyst i inbäddade lägen).
          Systemet föreslår, föraren godkänner. Dual-RISA → blockera-variant istället för Ja/Nej. */}
      {mergePrompt && (() => {
        const mp = mergePrompt;
        const nStr = typeof mp.malNummer === 'number' ? `basväg ${mp.malNummer}` : 'den befintliga basvägen';
        return (
          <>
            <div onClick={() => setMergePrompt(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 690 }} />
            <div style={{
              position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%,-50%)',
              width: 'min(420px, 92vw)', zIndex: 700,
              background: '#101012', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 20,
              boxShadow: '0 18px 50px rgba(0,0,0,0.6)', padding: '20px 20px 18px',
              fontFamily: "-apple-system,BlinkMacSystemFont,'SF Pro Display',system-ui,sans-serif",
            }}>
              {mp.dualRisa ? (
                <>
                  <div style={{ fontSize: 18, fontWeight: 700, color: '#fff', marginBottom: 8 }}>Kan inte slå ihop</div>
                  <div style={{ fontSize: 14.5, lineHeight: 1.5, color: 'rgba(255,255,255,0.7)', marginBottom: 18 }}>
                    Både den nya vägen och {nStr} har en RISA-del. Ta bort en RISA-del först, slå ihop vägarna, och märk om risningen.
                  </div>
                  <button onClick={() => setMergePrompt(null)} style={{ width: '100%', minHeight: 48, borderRadius: 13, border: 'none', background: '#0a84ff', color: '#fff', fontSize: 16, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>OK</button>
                </>
              ) : (
                <>
                  <div style={{ fontSize: 18, fontWeight: 700, color: '#fff', marginBottom: 8 }}>Bygga ihop med {nStr}?</div>
                  <div style={{ fontSize: 14.5, lineHeight: 1.5, color: 'rgba(255,255,255,0.7)', marginBottom: 18 }}>
                    Den nya vägen slutar tätt intill {nStr}. Slå ihop dem till en enda väg{typeof mp.malNummer === 'number' ? ` — numret ${mp.malNummer} behålls, det andra tas bort` : ''}.
                  </div>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <button onClick={() => setMergePrompt(null)} style={{ flex: 1, minHeight: 48, borderRadius: 13, border: '1px solid rgba(255,255,255,0.14)', background: 'transparent', color: '#fff', fontSize: 15.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>Nej, behåll separata</button>
                    <button onClick={utforMerge} style={{ flex: 1, minHeight: 48, borderRadius: 13, border: 'none', background: '#0a84ff', color: '#fff', fontSize: 15.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>Ja, slå ihop</button>
                  </div>
                </>
              )}
            </div>
          </>
        );
      })()}

      <MarkerMenyKort
        GALLRING_TRADSLAG={GALLRING_TRADSLAG}
        arrowTypes={arrowTypes}
        checkRoadSafety={checkRoadSafety}
        currentMedarbetare={currentMedarbetare}
        dampaPa={dampaPa}
        deleteAudioFromStorage={deleteAudioFromStorage}
        deleteMarker={deleteMarker}
        deleteMarkerFromDb={deleteMarkerFromDb}
        editingNoteId={editingNoteId}
        fileInputRef={fileInputRef}
        formatLength={formatLength}
        gallringFarg={gallringFarg}
        getEdgeDistance={getEdgeDistance}
        getIconBackground={getIconBackground}
        getIconBorder={getIconBorder}
        getIntersectionDistance={getIntersectionDistance}
        isAdminRiktig={isAdminRiktig}
        isRecordingAudio={isRecordingAudio}
        kk={kk}
        klaraSymboler={klaraSymboler}
        kortPortal={kortPortal}
        lineTypes={lineTypes}
        lokalFotoFor={lokalFotoFor}
        malbildRoll={malbildRoll}
        markerMenuOpen={markerMenuOpen}
        markerTypes={markerTypes}
        markers={markers}
        medKommentarFraga={medKommentarFraga}
        newNoteText={newNoteText}
        numreraOmBasvagar={numreraOmBasvagar}
        objektListaVal={objektListaVal}
        objektNumrering={objektNumrering}
        pathMeters={pathMeters}
        pendingNewNoteId={pendingNewNoteId}
        recordingMarkerId={recordingMarkerId}
        recordingNoteId={recordingNoteId}
        recordingSeconds={recordingSeconds}
        redigeraGransNummer={redigeraGransNummer}
        renderIcon={renderIcon}
        saveMarkerToDb={saveMarkerToDb}
        saveToHistory={saveToHistory}
        setCurrentDrawCoords={setCurrentDrawCoords}
        setCurrentPath={setCurrentPath}
        setDrawPaused={setDrawPaused}
        setDrawType={setDrawType}
        setEditingMarker={setEditingMarker}
        setEditingNoteId={setEditingNoteId}
        setFullscreenPhoto={setFullscreenPhoto}
        setIsDrawMode={setIsDrawMode}
        setMarkerMenuOpen={setMarkerMenuOpen}
        setMarkers={setMarkers}
        setNewNoteText={setNewNoteText}
        setPendingNewNoteId={setPendingNewNoteId}
        setPendingPhotoMarkerId={setPendingPhotoMarkerId}
        skotarLass={skotarLass}
        skotarLassAktiv={skotarLassAktiv}
        startaRisaMarkering={startaRisaMarkering}
        stopAnyRecording={stopAnyRecording}
        svgToLatLon={svgToLatLon}
        taBortRisaDel={taBortRisaDel}
        tillbakaTillLista={tillbakaTillLista}
        toggleMarkerAudioRecording={toggleMarkerAudioRecording}
        toggleNoteAudioRecording={toggleNoteAudioRecording}
        valtObjekt={valtObjekt}
        vaxlaKlarSymbol={vaxlaKlarSymbol}
        viktigtNycklar={viktigtNycklar}
        zoneTypes={zoneTypes}
      />

      {/* === VOLYMBERÄKNING + KÖRBARHET === */}
      {(volymLoading || volymResultat) && (
        <VolymPanel
          resultat={volymResultat}
          loading={volymLoading}
          onClose={() => { setVolymResultat(null); setVolymLoading(false); setKorbarhetsResultat(null); setKorbarhetsLoading(false); }}
          onRetry={lastVolymPathRef.current ? () => runVolymBerakning(lastVolymPathRef.current!) : undefined}
          korbarhetsResultat={korbarhetsResultat}
          korbarhetsLoading={korbarhetsLoading}
        />
      )}

      {/* === SMHI BRANDRISK-BADGE === (lagret Brandrisk under + › Lager). Samma ord och färger som panelen (lib/brandriskVy); ett tryck öppnar den. */}
      {overlays.brandrisk && brandriskData && brandriskData.fwiindex >= 1 && (
        <button type="button" data-testid="brandrisk-lagerruta" onClick={() => { setActiveCategory('brandrisk'); setMenuOpen(true); }}
          style={{ position: 'absolute', top: 60, right: AVSTAND.m, zIndex: 200, display: 'flex', alignItems: 'center', gap: AVSTAND.s, minHeight: TRAFFYTA.min, padding: `${AVSTAND.s}px ${AVSTAND.m}px`, background: FARG.kort, border: 'none', borderRadius: RADIE.kort, color: FARG.text, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left' }}>
          <span aria-hidden="true" style={{ flexShrink: 0, width: AVSTAND.m, height: AVSTAND.m, borderRadius: RADIE.cirkel, background: nivaFarg(Math.round(brandriskData.fwiindex)) }} />
          <span>
            <span style={{ display: 'block', ...TYP.listtitel }}>{nivaKort(Math.round(brandriskData.fwiindex))} brandrisk</span>
            <span style={{ display: 'block', ...TYP.meta, color: FARG.text2 }}>Idag · tryck för prognos</span>
          </span>
        </button>
      )}

      {/* === GPS-SPÅRNINGS-INDIKATOR === */}
      {gpsLineType && isTracking && !stickvagMode && (
        <div style={{
          position: 'fixed',
          bottom: '40px',
          left: '50%',
          transform: 'translateX(-50%)',
          background: '#0a0a0a', border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: '16px',
          display: 'flex',
          alignItems: 'center',
          gap: '4px',
          padding: '4px',

          zIndex: 500,
        }}>
          {/* Status-indikator */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '0 12px',
          }}>
            <span style={{ 
              width: '8px', 
              height: '8px', 
              borderRadius: '50%', 
              background: gpsPaused ? '#f59e0b' : '#30d158',
              animation: gpsPaused ? 'none' : 'pulse 1s infinite',
            }} />
            {gpsLineType === 'mainRoad' && gpsFargRef.current && (
              <span data-testid="spara-basvag-farg" style={{ display: 'inline-flex', alignItems: 'center', gap: AVSTAND.xs, ...TYP.meta, color: FARG.text }}>
                <span aria-hidden="true" style={{ width: AVSTAND.l, height: AVSTAND.xs, borderRadius: AVSTAND.xs, background: basvagFargHex(gpsFargRef.current) }} />
                {basvagNamn(gpsFargRef.current)}
              </span>
            )}
            {gpsSparNamn(gpsLineType) && <span data-testid="spara-yta-namn" style={{ ...TYP.meta, color: FARG.text }}>{gpsSparNamn(gpsLineType)}</span>}
            <span style={{ fontSize: '13px', opacity: 0.6 }}>
              {gpsPath.length} pkt
            </span>
            {gpsPaused && <span style={{ fontSize: '13px', color: '#f59e0b' }}>PAUS</span>}
          </div>
          
          {/* Paus/Fortsätt */}
          <button
            onClick={toggleGpsPause}
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              border: 'none',
              background: gpsPaused ? 'rgba(245,158,11,0.2)' : 'rgba(255,255,255,0.06)',
              color: gpsPaused ? '#f59e0b' : '#fff',
              fontSize: '17px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {gpsPaused ? '▶' : '⏸'}
          </button>
          
          {/* Spara */}
          <button
            onClick={() => {
              // Om det är en stickväg, visa popup för nästa färg
              const currentLineType = gpsLineType || gpsLineTypeRef.current;
              const isStickväg = ['sideRoadRed', 'sideRoadYellow', 'sideRoadBlue'].includes(currentLineType || '');
              if (isStickväg) {
                saveAndShowPopup();
              } else {
                stopGpsTracking(true);
              }
            }}
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              border: 'none',
              background: '#30d158',
              color: '#fff',
              fontSize: '17px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            ✓
          </button>
          
          {/* Avbryt */}
          <button
            onClick={() => stopGpsTracking(false)}
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              border: 'none',
              background: 'rgba(255,255,255,0.06)',
              color: '#fff',
              fontSize: '17px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            ✕
          </button>
        </div>
      )}

      {/* === PANEL-SHEET (tidigare helskärmsmeny — nu glas-bottom-sheet) === */}
      {menuOpen && (
        <>
          {/* Backdrop — tap-utanför stänger sheet */}
          <div
            onClick={() => {
              setSubMenu(null);
              setActiveCategory(null);
              setMenuOpen(false);
              setMenuHeight(0);
            }}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.3)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              zIndex: 499,
              animation: 'fadeIn 0.2s ease',
            }}
            aria-hidden="true"
          />
        <div style={{
          position: 'fixed',
          left: 0,
          right: 0,
          bottom: 0,
          maxHeight: '85vh',
          background: 'rgba(20,20,22,0.92)',
          backdropFilter: 'blur(30px) saturate(180%)',
          WebkitBackdropFilter: 'blur(30px) saturate(180%)',
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          zIndex: 500,
          display: 'flex',
          flexDirection: 'column',
          fontFamily: '-apple-system, BlinkMacSystemFont, "Inter", sans-serif',
          overflow: 'hidden',
          animation: 'sheetSlideUp 0.3s cubic-bezier(0.32, 0.72, 0, 1)',
        }}>
          <style>{`@keyframes sheetSlideUp { from { transform: translateY(100%); } to { transform: translateY(0); } }`}</style>

          {/* Drag-handle */}
          <div style={{ display: 'flex', justifyContent: 'center', padding: '8px 0 4px', flexShrink: 0 }}>
            <div style={{ width: 36, height: 5, borderRadius: 3, background: 'rgba(255,255,255,0.3)' }} />
          </div>

          {/* Header: titel centrerad, X-knapp till höger (pil till vänster vid back-navigation) */}
          <div style={{
            padding: '4px 12px 12px',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexShrink: 0,
          }}>
            {/* Back-pil (bara synlig vid submenu/camera/colorPicker) */}
            {subMenu && activeCategory !== 'lines' ? (
              <button
                type="button"
                aria-label="Tillbaka"
                onClick={() => { if (subMenu) setSubMenu(null); }}
                className="press-scale"
                style={{
                  width: 44,
                  height: 44,
                  padding: 6,
                  borderRadius: 22,
                  background: 'transparent',
                  border: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: '#fff',
                  flexShrink: 0,
                }}
              >
                <span style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(255,255,255,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                    <path d="M15 18 L9 12 L15 6" />
                  </svg>
                </span>
              </button>
            ) : (
              <div style={{ width: 44, flexShrink: 0 }} />
            )}

            {/* Titel */}
            <MenyRubrik subMenu={subMenu} activeCategory={activeCategory} />

            {/* X-knapp (alltid synlig, stänger hela sheet) */}
            <button
              type="button"
              aria-label="Stäng"
              onClick={() => {
                setSubMenu(null);
                setActiveCategory(null);
                setMenuOpen(false);
                setMenuHeight(0);
              }}
              className="press-scale"
              style={{
                width: 44,
                height: 44,
                padding: 6,
                borderRadius: 22,
                background: 'transparent',
                border: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: '#fff',
                flexShrink: 0,
              }}
            >
              <span style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(255,255,255,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <path d="M18 6 L6 18" />
                  <path d="M6 6 L18 18" />
                </svg>
              </span>
            </button>
          </div>

          {/* Innehåll */}
          <div style={{
            flex: 1,
            overflowY: 'auto',
            paddingBottom: 'calc(30px + env(safe-area-inset-bottom, 0px))',
            color: '#fff',
          }}>
            

            {/* === SKOTNING === */}
            {activeCategory === 'skotning' && (
              <div style={{ padding: '12px' }}>
                <div style={{
                  background: '#0a0a0a', border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: '16px', padding: '16px',
                }}>
                  <div style={{ fontSize: '13px', opacity: 0.4, marginBottom: '16px' }}>
                    Skotningsstatus
                  </div>
                  {kvarData.length === 0 ? (
                    <div style={{ fontSize: '13px', color: '#8e8e93', textAlign: 'center', padding: '20px 0' }}>
                      Ingen produktion ännu
                    </div>
                  ) : (() => {
                    // ENDAST presentation — kvarData-beräkningen är oförändrad.
                    const totalKvar = kvarData.reduce((s, d) => s + Math.max(0, d.kvar), 0);
                    const totalUtskotat = kvarData.reduce((s, d) => s + Math.max(0, d.uttag), 0);
                    const totalTotal = kvarData.reduce((s, d) => s + Math.max(0, d.total), 0);
                    const progressPct = totalTotal > 0 ? (totalUtskotat / totalTotal) * 100 : 0;
                    // Dölj sortiment som aldrig fanns (kvar=0 OCH uttag=0). Störst kvar överst
                    // → utkörda (kvar<=0) hamnar sist.
                    const rader = kvarData
                      .filter(d => d.uttag > 0 || d.kvar > 0)
                      .sort((a, b) => b.kvar - a.kvar);
                    return (<>
                      {/* Svaret överst: totalt kvar, stort */}
                      <div style={{ fontSize: '34px', fontWeight: 700, color: '#fff', lineHeight: 1.05 }}>
                        {totalKvar.toFixed(1)}<span style={{ fontSize: '17px', fontWeight: 500, color: '#8e8e93' }}> m³</span>
                      </div>
                      <div style={{ fontSize: '14px', color: '#8e8e93', marginTop: '2px' }}>kvar att skota</div>
                      <div style={{ fontSize: '13px', color: '#8e8e93', marginTop: '12px' }}>
                        Totalt utskotat <span style={{ color: '#1d9e75', fontWeight: 600 }}>{totalUtskotat.toFixed(1)} m³</span>
                      </div>
                      {/* En förloppslinje (utskotat/totalt) — ersätter de per-sortiment-staplarna */}
                      <div style={{ height: '8px', borderRadius: '4px', background: 'rgba(255,255,255,0.08)', overflow: 'hidden', marginTop: '8px' }}>
                        <div style={{ height: '100%', borderRadius: '4px', width: `${Math.min(100, progressPct)}%`, background: '#1d9e75', transition: 'width 0.5s ease' }} />
                      </div>
                      {/* Per sortiment — kortnamn, störst kvar överst, utkörda dämpade med "Utkört" */}
                      {rader.length > 0 && (
                        <div style={{ marginTop: '18px', paddingTop: '14px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                          {rader.map((d, i) => {
                            const utkort = d.kvar <= 0 && d.uttag > 0;
                            return (
                              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: '14px', padding: '7px 0', opacity: utkort ? 0.5 : 1 }}>
                                <span style={{ color: '#fff' }}>{kortSortiment(d.sortiment)}</span>
                                {utkort ? (
                                  <span style={{ color: '#1d9e75', fontWeight: 600, fontSize: '13px' }}>Utkört</span>
                                ) : (
                                  <span style={{ color: d.kvar < d.total * 0.2 ? '#f59e0b' : '#fff', fontWeight: 600 }}>{d.kvar.toFixed(1)} m³</span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>);
                  })()}
                </div>
                {sistaUttag && (
                  <button
                    onClick={angraSenasteUttag}
                    style={{
                      width: '100%', marginTop: '10px', padding: '13px 14px',
                      borderRadius: '12px', border: '1px solid rgba(245,158,11,0.4)',
                      background: 'rgba(245,158,11,0.12)', color: '#f59e0b',
                      fontSize: '14px', fontWeight: '600', cursor: 'pointer',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontFamily: 'inherit',
                    }}
                  >
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 14 L4 9 L9 4" /><path d="M4 9 h11 a5 5 0 0 1 5 5 a5 5 0 0 1 -5 5 h-4" /></svg>
                    Ångra uttag ({sistaUttag.count} {sistaUttag.count === 1 ? 'hög' : 'högar'}, {sistaUttag.volym.toFixed(1)} m³)
                  </button>
                )}
              </div>
            )}

            {/* Linjer - GPS */}
            {activeCategory === 'lines' && subMenu === 'gps-lines' && (
              <LinjeTypLista steg="spara" typer={ritaLinjeTyper} basvagOppen={basvagSteg === 'spara'} basvagVal={basvagVal} onBasvagVal={setBasvagVal}
                onTryckBasvag={() => oppnaBasvagSteg('spara')} onStartaBasvag={startaBasvagSpara} startText="Börja spåra"
                onVal={(type) => { startGpsTracking(type.id); setSubMenu(null); setActiveCategory(null); }} />
            )}
            {activeCategory === 'lines' && subMenu === 'gps-lines' && (
              <YtaSparLista ytor={zoneTypes.filter(z => z.id !== 'gallring')} omradeFarg={LEGEND.fara}
                onYta={(id) => { startGpsTracking(ytaSparId(id)); setSubMenu(null); setActiveCategory(null); }}
                onOmrade={() => { startGpsTracking(OMRADE_SPAR); setSubMenu(null); setActiveCategory(null); }} />
            )}

            {/* Linjer - Rita */}
            {activeCategory === 'lines' && subMenu === 'draw-lines' && (
              <LinjeTypLista steg="rita" typer={ritaLinjeTyper} basvagOppen={basvagSteg === 'rita'} basvagVal={basvagVal} onBasvagVal={setBasvagVal}
                onTryckBasvag={() => oppnaBasvagSteg('rita')} onStartaBasvag={startaBasvagRita} startText="Börja rita"
                onVal={(type) => {
                  console.log('[Rita] Aktiverar ritläge:', type.id, type.name);
                  setDrawType(type.id); setDrawFarg(null); setIsDrawMode(true);
                  setMenuOpen(false); setMenuHeight(0); setSubMenu(null); setActiveCategory(null);
                }} />
            )}

            {/* === ZONER === */}
            {activeCategory === 'zones' && (
              <div style={{ padding: '12px' }}>
                <div style={{
                  background: '#0a0a0a', border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: '16px',
                  padding: '16px',
                }}>
                  {zoneTypes.map(type => (
                    type.id === 'gallring' ? (
                      // Gallring: fäll ut trädslagsval (Tall/Gran/Löv) FÖRE ritning → zonen föds färgad.
                      <div key={type.id}>
                        <div
                          onClick={() => setGallringExpanded(v => !v)}
                          style={{
                            padding: '16px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '16px',
                            borderRadius: '12px',
                            cursor: 'pointer',
                          }}
                        >
                          <div style={{
                            width: '40px',
                            height: '40px',
                            borderRadius: '10px',
                            background: `${type.color}15`,
                            border: `1.5px solid ${type.color}50`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}>
                            <div style={{
                              width: '20px',
                              height: '20px',
                              background: `${type.color}30`,
                              borderRadius: '4px',
                            }} />
                          </div>
                          <span style={{ flex: 1, fontSize: '15px', color: '#fff' }}>{type.name}</span>
                          <span style={{
                            fontSize: '12px',
                            color: 'rgba(255,255,255,0.4)',
                            transform: gallringExpanded ? 'rotate(180deg)' : 'none',
                            transition: 'transform 0.15s ease',
                          }}>▼</span>
                        </div>
                        {gallringExpanded && GALLRING_TRADSLAG.map(ts => (
                          <div
                            key={ts.id}
                            onClick={() => {
                              setGallringTradslag(ts.id);
                              setZoneType('gallring');
                              setIsZoneMode(true);
                              setGallringExpanded(false);
                              setMenuOpen(false);
                              setMenuHeight(0);
                              setActiveCategory(null);
                            }}
                            style={{
                              padding: '12px 16px 12px 40px',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '14px',
                              borderRadius: '12px',
                              cursor: 'pointer',
                            }}
                          >
                            <div style={{
                              width: '26px',
                              height: '26px',
                              borderRadius: '7px',
                              background: ts.color,
                              border: '1.5px solid rgba(0,0,0,0.5)',
                            }} />
                            <span style={{ fontSize: '15px', color: '#fff' }}>{ts.name}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                    <div
                      key={type.id}
                      onClick={() => {
                        setZoneType(type.id);
                        setIsZoneMode(true);
                        setMenuOpen(false);
                        setMenuHeight(0);
                        setActiveCategory(null);
                      }}
                      style={{
                        padding: '16px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '16px',
                        borderRadius: '12px',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{
                        width: '40px',
                        height: '40px',
                        borderRadius: '10px',
                        background: `${type.color}15`,
                        border: `1.5px solid ${type.color}50`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                        <div style={{
                          width: '20px',
                          height: '20px',
                          background: `${type.color}30`,
                          borderRadius: '4px',
                        }} />
                      </div>
                      <span style={{ fontSize: '15px', color: '#fff' }}>{type.name}</span>
                    </div>
                    )
                  ))}
                </div>
              </div>
            )}

            {/* === PILAR === */}
            {activeCategory === 'arrows' && (
              <div style={{ padding: '12px' }}>
                <div style={{
                  background: '#0a0a0a', border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: '16px',
                  padding: '20px',
                }}>
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, 1fr)',
                    gap: '12px',
                  }}>
                    {arrowTypes.filter((t) => t.id === TRAD_TYP || t.id === KORUPP_TYP).map(type => (
                      <div
                        key={type.id}
                        onClick={() => {
                          setArrowType(type.id);
                          setIsArrowMode(true);
                          setMenuOpen(false);
                          setMenuHeight(0);
                          setActiveCategory(null);
                        }}
                        style={{
                          padding: '24px 16px',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: '14px',
                          borderRadius: '16px',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{
                          width: '56px',
                          height: '56px',
                          borderRadius: '50%',
                          background: `${type.color}15`,
                          border: `1.5px solid ${type.color}40`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}>
                          {renderIcon(type.id, 28, type.color)}
                        </div>
                        <span style={{ fontSize: '13px', opacity: 0.7 }}>{type.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* === GALLRING === */}
            {activeCategory === 'gallring' && !subMenu && (
              <div style={{ padding: '12px' }}>
                {/* SNITSLA — ett tryck på färgen startar GPS. Typen är förvald och minns sig,
                    stickväg: inget typval, backväg är en egenskap på vägen. */}
                <div style={{
                  background: '#0a0a0a', border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: '16px', padding: '16px', marginBottom: '16px',
                }}>
                  <div style={{ fontSize: '15px', color: '#fff', marginBottom: '3px' }}>Snitsla ny stickväg</div>
                  <div style={{ fontSize: '13px', opacity: 0.5, marginBottom: '14px' }}>
                    Tryck på färgen du har i handen — GPS startar direkt
                  </div>

                  <div style={{ display: 'flex', gap: '12px' }}>
                    {vagColors.map(f => (
                      <button key={f.id} type="button" className="btn-press"
                        onClick={() => startaSnitsling(f.id)}
                        aria-label={`Snitsla ${f.name} stickväg`}
                        style={{
                          flex: 1, height: '72px', borderRadius: '16px', border: 'none',
                          cursor: 'pointer', background: f.color, position: 'relative', fontFamily: 'inherit',
                        }}>
                        <span style={{
                          position: 'absolute', bottom: '8px', left: 0, right: 0,
                          fontSize: '13px', fontWeight: 700,
                          color: f.id === 'gul' ? 'rgba(0,0,0,0.7)' : '#fff',
                        }}>{f.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Övriga val */}
                <div style={{
                  background: '#0a0a0a', border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: '16px', padding: '8px', marginBottom: '16px',
                }}>
                  {/* Stickvägsavstånd */}                  {/* Stickvägsavstånd */}
                  <div
                    onClick={() => {
                      setStickvagMode(true);
                      setMenuOpen(false);
                      setMenuHeight(0);
                      setActiveCategory(null);
                      
                      // Starta GPS-spårning om inte redan igång — via GPS-KÄLLAN (delad hub, aldrig
                      // navigator.geolocation direkt). Handeln sparas så toggleTracking kan stoppa den.
                      if (!isTracking && !watchIdRef.current) {
                        watchIdRef.current = startaGpsKalla(
                          (fix: GpsFix) => {
                            if (!fix.giltig || fix.lat == null || fix.lng == null) return;
                            const pos: any = { coords: { latitude: fix.lat, longitude: fix.lng, accuracy: fix.noggrannhetM != null ? fix.noggrannhetM : (fix.hdop != null ? fix.hdop * 5 : 99) } };
                            const newPos = { lat: pos.coords.latitude, lon: pos.coords.longitude };
                            const accuracy = pos.coords.accuracy;

                            // ALLTID uppdatera gpsPosition (för proximity/varningssystemet)
                            gps.satt({ pos: testlageAktivRef.current ? undefined : newPos, noggrannhet: accuracy });   // testläget: positionen flyttas för hand (Flytta mig hit)

                            // Ignorera osäkra positioner
                            if (accuracy > 15) return;

                            setGpsStartPos(prev => {
                              if (!prev) {
                                // Beräkna SVG-koordinater från lat/lon
                                const svgPos = latLonToSvg(newPos.lat, newPos.lon);
                                gpsMapPositionRef.current = svgPos;
                                setGpsMapPosition(svgPos);
                                return { 
                                  lat: newPos.lat, 
                                  lon: newPos.lon, 
                                  x: svgPos.x, 
                                  y: svgPos.y 
                                };
                              }
                              
                              const rawMapPos = gpsToMap(newPos.lat, newPos.lon, prev.lat, prev.lon, prev.x, prev.y);
                              gpsMapPositionRef.current = rawMapPos;
                              setGpsMapPosition(rawMapPos);
                              return prev;
                            });
                          },
                          { highAccuracy: true }
                        );
                      }
                    }}
                    style={{
                      padding: '18px 20px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '16px',
                      borderRadius: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ opacity: 0.6 }}>
                      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round">
                        <path d="M4 20 L20 4" />
                        <path d="M4 20 L4 15" />
                        <path d="M4 20 L9 20" />
                        <path d="M20 4 L20 9" />
                        <path d="M20 4 L15 4" />
                      </svg>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '15px', color: '#fff' }}>Stickvägsavstånd</div>
                      <div style={{ fontSize: '13px', opacity: 0.5, marginTop: '2px' }}>Se avstånd till närmaste väg</div>
                    </div>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.5" style={{ opacity: 0.3 }}>
                      <path d="M9 6 L15 12 L9 18" />
                    </svg>
                  </div>
                </div>

                {/* Inställningar */}
                <div style={{
                  background: '#0a0a0a', border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: '16px',
                  padding: '8px',
                  marginBottom: '16px',
                }}>
                  {/* Avståndsinställningar */}
                  <div
                    onClick={() => setSubMenu('stickvag-settings')}
                    style={{
                      padding: '16px 20px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '16px',
                      borderRadius: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ opacity: 0.6 }}>
                      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.5">
                        <circle cx="12" cy="12" r="3"/>
                        <path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83"/>
                      </svg>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '15px', color: '#fff' }}>Inställningar</div>
                      <div style={{ fontSize: '13px', opacity: 0.5, marginTop: '2px' }}>
                        Mål: {stickvagSettings.targetDistance}m (±{stickvagSettings.tolerance}m)
                      </div>
                    </div>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.5" style={{ opacity: 0.3 }}>
                      <path d="M9 6 L15 12 L9 18" />
                    </svg>
                  </div>

                  {/* Översikt */}
                  <div
                    onClick={() => {
                      setStickvagOversikt(true);
                      setMenuOpen(false);
                      setMenuHeight(0);
                      setActiveCategory(null);
                    }}
                    style={{
                      padding: '16px 20px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '16px',
                      borderRadius: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ opacity: 0.6 }}>
                      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.5">
                        <rect x="3" y="3" width="18" height="18" rx="2"/>
                        <path d="M3 9h18M9 3v18"/>
                      </svg>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '15px', color: '#fff' }}>Översikt</div>
                      <div style={{ fontSize: '13px', opacity: 0.5, marginTop: '2px' }}>Se alla snitslade vägar</div>
                    </div>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.5" style={{ opacity: 0.3 }}>
                      <path d="M9 6 L15 12 L9 18" />
                    </svg>
                  </div>
                </div>

                {/* Statistik */}
                <div style={{
                  background: '#0a0a0a', border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: '16px',
                  padding: '20px',
                  textAlign: 'center',
                }}>
                  <div style={{ fontSize: '13px', opacity: 0.3, }}>
                    Sparade stickvägar
                  </div>
                  <div style={{ fontSize: '36px', fontWeight: '400', marginTop: '8px', opacity: 0.9 }}>
                    {markers.filter(m => m.isLine && m.lineType?.startsWith('sideRoad')).length}
                  </div>
                </div>
              </div>
            )}

            {/* Gallring - Avståndsinställningar */}
            {activeCategory === 'gallring' && subMenu === 'stickvag-settings' && (
              <div style={{ padding: '20px' }}>
                <div style={{ marginBottom: '24px' }}>
                  <div style={{ fontSize: '13px', opacity: 0.6, marginBottom: '8px' }}>Målavstånd</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                    <button
                      onClick={() => setStickvagSettings(s => ({ ...s, targetDistance: Math.max(10, s.targetDistance - 1) }))}
                      style={{
                        width: '48px',
                        height: '48px',
                        borderRadius: '50%',
                        border: 'none',
                        background: 'rgba(255,255,255,0.1)',
                        color: '#fff',
                        fontSize: '24px',
                        cursor: 'pointer',
                      }}
                    >
                      -
                    </button>
                    <div style={{ flex: 1, textAlign: 'center' }}>
                      <span style={{ fontSize: '36px', fontWeight: '700' }}>{stickvagSettings.targetDistance}</span>
                      <span style={{ fontSize: '17px', opacity: 0.6 }}> m</span>
                    </div>
                    <button
                      onClick={() => setStickvagSettings(s => ({ ...s, targetDistance: Math.min(50, s.targetDistance + 1) }))}
                      style={{
                        width: '48px',
                        height: '48px',
                        borderRadius: '50%',
                        border: 'none',
                        background: 'rgba(255,255,255,0.1)',
                        color: '#fff',
                        fontSize: '24px',
                        cursor: 'pointer',
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>

                <div style={{ marginBottom: '24px' }}>
                  <div style={{ fontSize: '13px', opacity: 0.6, marginBottom: '8px' }}>Tolerans (±)</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                    <button
                      onClick={() => setStickvagSettings(s => ({ ...s, tolerance: Math.max(1, s.tolerance - 1) }))}
                      style={{
                        width: '48px',
                        height: '48px',
                        borderRadius: '50%',
                        border: 'none',
                        background: 'rgba(255,255,255,0.1)',
                        color: '#fff',
                        fontSize: '24px',
                        cursor: 'pointer',
                      }}
                    >
                      -
                    </button>
                    <div style={{ flex: 1, textAlign: 'center' }}>
                      <span style={{ fontSize: '36px', fontWeight: '700' }}>±{stickvagSettings.tolerance}</span>
                      <span style={{ fontSize: '17px', opacity: 0.6 }}> m</span>
                    </div>
                    <button
                      onClick={() => setStickvagSettings(s => ({ ...s, tolerance: Math.min(10, s.tolerance + 1) }))}
                      style={{
                        width: '48px',
                        height: '48px',
                        borderRadius: '50%',
                        border: 'none',
                        background: 'rgba(255,255,255,0.1)',
                        color: '#fff',
                        fontSize: '24px',
                        cursor: 'pointer',
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>

                <div style={{
                  background: 'rgba(34,197,94,0.15)',
                  border: '1px solid rgba(34,197,94,0.3)',
                  borderRadius: '12px',
                  padding: '16px',
                  textAlign: 'center',
                }}>
                  <div style={{ fontSize: '13px', opacity: 0.7 }}>Godkänt avstånd:</div>
                  <div style={{ fontSize: '20px', fontWeight: '700', color: '#30d158' }}>
                    {stickvagSettings.targetDistance - stickvagSettings.tolerance} - {stickvagSettings.targetDistance + stickvagSettings.tolerance} m
                  </div>
                </div>
              </div>
            )}

            {/* === INFO === */}

            {/* === INSTÄLLNINGAR === */}
            {activeCategory === 'settings' && (
              <div style={{ padding: '12px' }}>
                {/* Den här enheten är maskin — iPad/surfplatta utan serial-GPS (lib/enhetMaskinKort). Bara admin sätter det; maskindatorn har sitt val i GPS-källa-kortet. */}
                {!webSerialStott && isAdminRiktig && (
                  <EnhetMaskinKort
                    maskiner={maskinVal(dimMaskiner, idagISOStr)}
                    valdId={enhetMaskinId}
                    registerLaddar={dimMaskinerStatus === 'laddar'}
                    installerad={arStandalone}
                    plats={platsAktiverad || harGpsPos ? 'ok' : gpsStatus?.kind === 'error' && gpsStatus.code === 1 ? 'nekad' : gpsStatus?.kind === 'searching' ? 'soker' : 'okand'}
                    onVal={(id) => { valjEnhetMaskin(id); if (id && !platsAktiverad && !gps.pos()) aktiveraPlats(); }}   // platsfrågan i SAMMA tryck (iOS kräver en gest)
                    onStarta={() => window.location.assign(MASKIN_SIDA)}
                  />
                )}
                {/* GPS-källa — bara på maskindatorn (Web Serial-stöd). Telefonen använder inbyggd GPS automatiskt. */}
                {webSerialStott && (
                  <div id="gps-kalla-kort" style={{ background: '#0a0a0a', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '16px', padding: '16px 20px', marginBottom: '16px' }}>
                    <div style={{ fontSize: '15px', color: '#fff', marginBottom: '4px' }}>GPS-källa</div>
                    <div style={{ fontSize: '13px', opacity: 0.5, marginBottom: '12px' }}>
                      {serialGpsAktiv
                        ? (gpsKallaTyp === 'serial' ? 'Maskindatorns GPS (serieport)' + (gpsFixFarsk ? '' : (gpsFordrojdMs != null ? ` — GPS-data är fördröjd (${formateraFordrojning(gpsFordrojdMs)})` : ' — söker fix…')) : 'Serieport vald (ansluter…)')
                        : 'Inbyggd GPS. Välj serieport för maskindatorns 4G-GPS.'}
                    </div>
                    {portFel && (<div style={{ fontSize: '13px', color: '#ff453a', marginBottom: '10px' }}>{portFel}</div>)}
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      <button type="button" disabled={valjerPort} onClick={valjGpsPort}
                        style={{ padding: '10px 16px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.15)', background: valjerPort ? 'rgba(255,255,255,0.06)' : 'rgba(10,132,255,0.15)', color: '#fff', fontSize: '14px', fontWeight: 600, cursor: valjerPort ? 'default' : 'pointer', fontFamily: 'inherit' }}>
                        {valjerPort ? (provarBaud != null ? `Testar ${provarBaud} baud…` : 'Testar port…') : (serialGpsAktiv ? 'Välj om port' : 'Välj GPS-port')}
                      </button>
                      {serialGpsAktiv && !valjerPort && (
                        <button type="button" onClick={kopplaBortGpsPort}
                          style={{ padding: '10px 16px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.15)', background: 'transparent', color: 'rgba(255,255,255,0.8)', fontSize: '14px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                          Använd inbyggd GPS
                        </button>
                      )}
                    </div>
                    {/* Baudrate för serieporten (per enhet). En mottagare som skickar mer än porten hinner (Rottnes Quectel: GGA/RMC + GSV/GSA
                        för GP/GL/GA/PQ varje sekund) bygger upp en kö → gamla positioner. Högre baudrate hinner med. Auto provar högst först
                        vid portval och sparar den som fungerade; fast val öppnar alltid med den. Byte startar om källan direkt. */}
                    <div style={{ marginTop: '14px', paddingTop: '14px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                      <div style={{ fontSize: '13px', opacity: 0.5, marginBottom: '10px' }}>Baudrate (serieporten):</div>
                      <select
                        data-testid="gps-baud"
                        value={String(gpsBaudVal)}
                        disabled={valjerPort}
                        onChange={(e) => bytGpsBaud(e.target.value === 'auto' ? 'auto' : (Number(e.target.value) as BaudVal))}
                        style={{ width: '100%', padding: '11px 12px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: '14px', fontFamily: 'inherit' }}
                      >
                        <option value="auto" style={{ color: '#000' }}>Auto — prova vid portval (högst först)</option>
                        {BAUDRATER.map((b) => (
                          <option key={b} value={String(b)} style={{ color: '#000' }}>{b}{b === 4800 ? ' (standard)' : ''}</option>
                        ))}
                      </select>
                      <div data-testid="gps-baud-info" style={{ fontSize: '12px', opacity: 0.45, marginTop: '8px' }}>
                        {gpsBaudVal === 'auto'
                          ? (gpsBaudHittad != null
                              ? `Auto: ${gpsBaudHittad} baud hittades vid portvalet. Välj om port för att prova igen.`
                              : 'Auto: provas när du väljer port. Tills dess används 4800 baud.')
                          : `Fast: porten öppnas med ${gpsBaudVal} baud (nu ${effektivBaud()}). Släpar GPS-datat efter — prova ett högre värde.`}
                      </div>
                    </div>
                    {/* Enhet→maskin: vilken maskin ÄR den här datorn? Märker hyttspåret och (steg 2b)
                        driver maskindator-starten. webSerialStott-gated → bara maskindatorn. */}
                    <div style={{ marginTop: '14px', paddingTop: '14px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                      <div style={{ fontSize: '13px', opacity: 0.5, marginBottom: '10px' }}>Den här datorn kör maskin:</div>
                      <select
                        value={enhetMaskinId ?? ''}
                        onChange={(e) => valjEnhetMaskin(e.target.value || null)}
                        style={{ width: '100%', padding: '11px 12px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: '14px', fontFamily: 'inherit' }}
                      >
                        <option value="" style={{ color: '#000' }}>Ingen vald</option>
                        {dimMaskiner
                          .filter((m) => maskinAktiv(m, new Date().toISOString().slice(0, 10)))
                          .slice()
                          .sort((a, b) => maskinModell(a).localeCompare(maskinModell(b), 'sv'))
                          .map((m) => (
                            <option key={m.maskin_id} value={m.maskin_id} style={{ color: '#000' }}>
                              {maskinModell(m)}{m.maskin_typ === 'Harvester' ? ' · skördare' : m.maskin_typ === 'Forwarder' ? ' · skotare' : ''}
                            </option>
                          ))}
                      </select>
                      <div style={{ fontSize: '12px', opacity: 0.45, marginTop: '8px' }}>
                        {enhetMaskinId ? 'Hyttspåret märks med den här maskinen.' : 'Utan val märks skotarspår utan maskin (som förut).'}
                      </div>
                    </div>
                    {/* Installera appen på skrivbordet (Chrome/Edge). Visas bara när webbläsaren
                        erbjuder installation (beforeinstallprompt fångad) och appen inte redan
                        körs installerad. Kortet är webSerialStott-gated → bara maskindatorn. */}
                    {skaVisaInstallera(installPromptFangad, arStandalone) && (
                      <div style={{ marginTop: '14px', paddingTop: '14px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                        <div style={{ fontSize: '13px', opacity: 0.5, marginBottom: '10px' }}>Kör appen som eget fönster på maskindatorn.</div>
                        <button type="button" onClick={installeraApp}
                          style={{ padding: '10px 16px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(10,132,255,0.15)', color: '#fff', fontSize: '14px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                          Installera på skrivbordet
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {/* Notiser i hytten (Windows-notis när appen inte är framme) — bara maskindatorn, som GPS-källa-kortet. */}
                {webSerialStott && <HyttNotiserKort />}
                {/* Lägen */}
                <div style={{
                  background: '#0a0a0a', border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: '16px',
                  padding: '8px',
                  marginBottom: '16px',
                }}>

                  {/* Kompass */}
                  <div
                    onClick={() => toggleCompass()}
                    style={{
                      padding: '16px 20px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '16px',
                      borderRadius: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ opacity: 0.6 }}>
                      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.5">
                        <circle cx="12" cy="12" r="9" />
                        <path d="M16.24 7.76 L14.12 14.12 L7.76 16.24 L9.88 9.88 Z" fill="#fff" />
                      </svg>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '15px', color: '#fff' }}>Kompass</div>
                      <div style={{ fontSize: '13px', opacity: 0.5, marginTop: '2px' }}>Rotera kartan</div>
                    </div>
                    <div style={{
                      width: '44px',
                      height: '26px',
                      borderRadius: '13px',
                      background: compassMode ? '#30d158' : 'rgba(255,255,255,0.1)',
                      padding: '2px',
                      transition: 'background 0.2s ease',
                    }}>
                      <div style={{
                        width: '22px',
                        height: '22px',
                        borderRadius: '50%',
                        background: '#fff',
                        transform: compassMode ? 'translateX(18px)' : 'translateX(0)',
                        transition: 'transform 0.2s ease',
                      }} />
                    </div>
                  </div>
                </div>

                {/* Generellt tillstånd */}
                <div style={{
                  background: '#0a0a0a', border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: '16px',
                  padding: '16px 20px',
                  marginBottom: '16px',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '14px' }}>
                    <div style={{ opacity: 0.6 }}>
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.5">
                        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                        <path d="M14 2v6h6" />
                        <path d="M9 15l2 2 4-4" />
                      </svg>
                    </div>
                    <div>
                      <div style={{ fontSize: '15px', color: '#fff', fontWeight: '600' }}>Generellt tillstånd</div>
                      <div style={{ fontSize: '13px', opacity: 0.5, marginTop: '2px' }}>Avlägg vid allmän väg ≤80 km/h</div>
                    </div>
                  </div>

                  {/* Län */}
                  <div style={{ marginBottom: '10px' }}>
                    <div style={{ fontSize: '13px', color: '#8e8e93', marginBottom: '4px' }}>Län</div>
                    <select
                      value={generelltTillstand?.lan || ''}
                      onChange={(e) => {
                        const lan = e.target.value;
                        if (!lan) {
                          setGenerelltTillstand(null);
                        } else {
                          setGenerelltTillstand(prev => ({ lan, giltigtTom: prev?.giltigtTom || '' }));
                        }
                      }}
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        border: '1px solid rgba(255,255,255,0.15)',
                        background: 'rgba(255,255,255,0.06)',
                        color: '#fff',
                        fontSize: '13px',
                        appearance: 'none',
                        WebkitAppearance: 'none',
                        cursor: 'pointer',
                      }}
                    >
                      <option value="" style={{ background: '#111' }}>Välj län...</option>
                      {[
                        'Blekinge', 'Dalarna', 'Gotland', 'Gävleborg', 'Halland',
                        'Jämtland', 'Jönköping', 'Kalmar', 'Kronoberg', 'Norrbotten',
                        'Skåne', 'Stockholm', 'Södermanland', 'Uppsala', 'Värmland',
                        'Västerbotten', 'Västernorrland', 'Västmanland',
                        'Västra Götaland', 'Örebro', 'Östergötland',
                      ].map(l => (
                        <option key={l} value={l} style={{ background: '#111' }}>{l}</option>
                      ))}
                    </select>
                  </div>

                  {/* Giltig t.o.m. */}
                  <div style={{ marginBottom: '6px' }}>
                    <div style={{ fontSize: '13px', color: '#8e8e93', marginBottom: '4px' }}>Giltig t.o.m.</div>
                    <input
                      type="date"
                      value={generelltTillstand?.giltigtTom || ''}
                      onChange={(e) => {
                        const giltigtTom = e.target.value;
                        setGenerelltTillstand(prev => prev ? { ...prev, giltigtTom } : { lan: '', giltigtTom });
                      }}
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        border: '1px solid rgba(255,255,255,0.15)',
                        background: 'rgba(255,255,255,0.06)',
                        color: '#fff',
                        fontSize: '13px',
                        colorScheme: 'dark',
                      }}
                    />
                  </div>

                  {/* Status */}
                  {generelltTillstand?.lan && generelltTillstand?.giltigtTom && (
                    <div style={{
                      marginTop: '10px',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      fontSize: '13px',
                      fontWeight: '600',
                      textAlign: 'center',
                      background: new Date(generelltTillstand.giltigtTom) >= new Date()
                        ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
                      color: new Date(generelltTillstand.giltigtTom) >= new Date()
                        ? '#30d158' : '#ff453a',
                    }}>
                      {new Date(generelltTillstand.giltigtTom) >= new Date()
                        ? `Giltigt — ${generelltTillstand.lan} län`
                        : `Utgånget ${generelltTillstand.giltigtTom}`}
                    </div>
                  )}
                </div>

                {/* Karta */}
                <div style={{
                  background: '#0a0a0a', border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: '16px',
                  padding: '8px',
                }}>
                  {/* Lager */}
                  <div
                    onClick={() => {
                      setMenuOpen(false);
                      setMenuHeight(0);
                      setActiveCategory(null);
                      oppnaPlusArk('lager');   // Lager bor i plusarkets Lager-flik (den gamla helskärmsmenyn är borta)
                    }}
                    style={{
                      padding: '16px 20px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '16px',
                      borderRadius: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ opacity: 0.6 }}>
                      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.5">
                        <path d="M12 3 L2 8 L12 13 L22 8 Z" />
                        <path d="M2 12 L12 17 L22 12" />
                        <path d="M2 16 L12 21 L22 16" />
                      </svg>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '15px', color: '#fff' }}>Lager</div>
                      <div style={{ fontSize: '13px', opacity: 0.5, marginTop: '2px' }}>Visa/dölj element</div>
                    </div>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.5" style={{ opacity: 0.3 }}>
                      <path d="M9 6 L15 12 L9 18" />
                    </svg>
                  </div>
                  
                  {/* Karttyp — göms i körvyn: där bor lagervalet BARA i + › Alla › Lager (EN plats; vakt: lib/kartlager.vakter.test.ts) */}
                  {!korvyActive && <div
                    onClick={() => {
                      if (mapType === 'lantmateriet') setMapType('satellite');
                      else if (mapType === 'satellite') setMapType('terrain');
                      else if (mapType === 'terrain') setMapType('osm');
                      else if (mapType === 'osm') setMapType('ritad');
                      else if (mapType === 'ritad') setMapType('mork');
                      else setMapType('lantmateriet');
                    }}
                    style={{
                      padding: '16px 20px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '16px',
                      borderRadius: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ opacity: 0.6 }}>
                      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                        <polygon points="3,6 9,3 15,6 21,3 21,18 15,21 9,18 3,21" />
                        <line x1="9" y1="3" x2="9" y2="18" />
                        <line x1="15" y1="6" x2="15" y2="21" />
                      </svg>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '15px', color: '#fff' }}>Karttyp</div>
                      <div style={{ fontSize: '13px', opacity: 0.5, marginTop: '2px' }}>
                        {KARTLAGER_NAMN[mapType]}
                      </div>
                    </div>
                  </div>}

                  {/* Visa karta */}
                  <div
                    onClick={() => setShowMap(!showMap)}
                    style={{
                      padding: '16px 20px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '16px',
                      borderRadius: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ opacity: 0.6 }}>
                      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.5">
                        <circle cx="12" cy="12" r="9" />
                        <ellipse cx="12" cy="12" rx="9" ry="4" />
                        <line x1="12" y1="3" x2="12" y2="21" />
                      </svg>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '15px', color: '#fff' }}>Visa karta</div>
                      <div style={{ fontSize: '13px', opacity: 0.5, marginTop: '2px' }}>{showMap ? 'På' : 'Av'}</div>
                    </div>
                    <div style={{
                      width: '44px',
                      height: '26px',
                      borderRadius: '13px',
                      background: showMap ? '#30d158' : 'rgba(255,255,255,0.1)',
                      padding: '2px',
                      transition: 'background 0.2s ease',
                    }}>
                      <div style={{
                        width: '22px',
                        height: '22px',
                        borderRadius: '50%',
                        background: '#fff',
                        transform: showMap ? 'translateX(18px)' : 'translateX(0)',
                        transition: 'transform 0.2s ease',
                      }} />
                    </div>
                  </div>

                </div>
              </div>
            )}

            {/* === BRANDRISK === */}
            {activeCategory === 'brandrisk' && (
              <PanelErrorBoundary label="Brandrisk">
                <BrandriskPanel
                lat={valtObjekt?.lat ?? mapCenter.lat}
                lon={valtObjekt?.lng ?? mapCenter.lng}
                objektNamn={valtObjekt?.namn}
                koordFranObjekt={!!(valtObjekt?.lat && valtObjekt?.lng)}
                eldningsforbud={brandEldningsforbud}
                onEldningsforbudChange={setBrandEldningsforbud}
                brandKontakter={brandKontakter}
                onKontakterChange={setBrandKontakter}
                brandTillbud={brandTillbud}
                brandNewTillbud={brandNewTillbud}
                onNewTillbudChange={setBrandNewTillbud}
                onSaveTillbud={async () => {
                  if (!valtObjekt?.id || !brandNewTillbud.beskrivning) return;
                  const row = {
                    objekt_id: valtObjekt.id,
                    datum: brandNewTillbud.datum,
                    beskrivning: brandNewTillbud.beskrivning,
                    atgard: brandNewTillbud.atgard,
                    lat: valtObjekt.lat ?? mapCenter.lat, lon: valtObjekt.lng ?? mapCenter.lng,
                    photo_data: brandNewTillbud.photoData || null,
                    rapporterad_till: brandNewTillbud.rapporteradTill || null,
                  };
                  const { error } = await supabase.from('brand_tillbud').insert(row);
                  if (!error) {
                    setBrandTillbud(p => [{ datum: row.datum, beskrivning: row.beskrivning, atgard: row.atgard, lat: row.lat, lon: row.lon, photoData: '', rapporteradTill: row.rapporterad_till || '' }, ...p]);
                    setBrandNewTillbud({ datum: new Date().toISOString().slice(0, 16), beskrivning: '', atgard: '', rapporteradTill: '', photoData: '' });
                  }
                }}
                brandEfterkontroll={brandEfterkontroll}
                onEfterkontrollChange={setBrandEfterkontroll}
                brandUtrustning={brandUtrustning}
                onUtrustningChange={setBrandUtrustning}
                larmLat={infoLarmLat}
                larmLng={infoLarmLng}
                larmBeskrivning={infoLarmBeskrivning}
                larmKalla={infoLarmKalla}
                larmBekraftad={infoLarmBekraftad}
                brandLarmChecklista={brandLarmChecklista}
                onLarmChecklistaChange={setBrandLarmChecklista}
                onStatusChange={(s) => setBrandRisk({ status: s.status, currentFwi: s.currentFwi, currentIdx: s.currentIdx })}
                />
              </PanelErrorBoundary>
            )}

          </div>
        </div>
        </>
      )}


      {/* === REDIGERA-DIALOG === */}
      {editingMarker && (
        <div style={{
          position: 'absolute',
          inset: 0,
          background: 'rgba(0,0,0,0.85)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 300,
        }}
          onClick={() => { flushEditMarker(); setEditingMarker(null); }}
        >
          <div 
            style={{
              background: '#000',
              borderRadius: '24px',
              padding: '28px',
              width: '90%',
              maxWidth: '320px',

              border: '1px solid rgba(255,255,255,0.15)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Foto - klickbart för fullskärm */}
            {(harFoto(editingMarker) || lokalFotoFor(editingMarker)) && (
              <MarkeringFoto
                lokal={lokalFotoFor(editingMarker)}
                photoPath={editingMarker.photoPath}
                photoData={editingMarker.photoData}
                photoTs={editingMarker.photoTs}
                onOpen={setFullscreenPhoto}
                style={{
                  width: '100%',
                  height: '150px',
                  objectFit: 'cover',
                  borderRadius: '16px',
                  marginBottom: '16px',
                  border: '2px solid rgba(255,255,255,0.1)',
                }}
              />
            )}
            
            {/* Antal (miljöhänsyn — bara evighetsträd/högstubbe) */}
            {(editingMarker.type === 'eternitytree' || editingMarker.type === 'naturecorner' || editingMarker.type === 'highstump') && (
              <div style={{ marginBottom: '16px', padding: '16px', borderRadius: '16px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)' }}>
                <div style={{ fontSize: '13px', color: '#8e8e93', marginBottom: '12px', textAlign: 'center' }}>Antal {editingMarker.type === 'highstump' ? 'stubbar' : 'träd'} den här punkten representerar</div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '20px' }}>
                  <button type="button" className="btn-press"
                    onClick={() => setEditingMarker(prev => prev ? { ...prev, antal: Math.max(1, (prev.antal ?? 1) - 1) } : null)}
                    style={{ width: '48px', height: '48px', borderRadius: '24px', border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: '26px', lineHeight: 1, cursor: 'pointer' }}>−</button>
                  <input type="number" inputMode="numeric" min={1}
                    value={editingMarker.antal ?? 1}
                    onChange={(e) => { const n = parseInt(e.target.value, 10); setEditingMarker(prev => prev ? { ...prev, antal: Number.isFinite(n) && n >= 1 ? n : 1 } : null); }}
                    style={{ width: '90px', textAlign: 'center', padding: '12px 0', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: '24px', fontWeight: 700, fontFamily: 'inherit', outline: 'none' }} />
                  <button type="button" className="btn-press"
                    onClick={() => setEditingMarker(prev => prev ? { ...prev, antal: (prev.antal ?? 1) + 1 } : null)}
                    style={{ width: '48px', height: '48px', borderRadius: '24px', border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: '26px', lineHeight: 1, cursor: 'pointer' }}>+</button>
                </div>
              </div>
            )}

            {/* Kommentar */}
            <textarea
              value={editingMarker.comment || ''}
              onChange={(e) => setEditingMarker(prev => prev ? { ...prev, comment: e.target.value } : null)}
              onBlur={() => flushEditMarker()}
              placeholder="Skriv kommentar..."
              autoFocus
              style={{
                width: '100%',
                padding: '16px',
                borderRadius: '16px',
                border: '1px solid rgba(255,255,255,0.1)',
                background: 'rgba(255,255,255,0.06)',
                color: '#fff',
                fontSize: '17px',
                resize: 'none',
                height: '100px',
                fontFamily: 'inherit',
                textAlign: 'center',
                outline: 'none',
              }}
            />

            {/* Röstinspelning */}
            {(() => {
              const isRecThis = isRecordingAudio && recordingMarkerId === editingMarker.id;
              const hasAudio = !!editingMarker.audioData;
              return (
                <div style={{ marginTop: '16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <button
                      onClick={() => toggleMarkerAudioRecording(editingMarker.id)}
                      style={{
                        height: '40px', borderRadius: '20px', border: 'none',
                        padding: isRecThis ? '0 16px 0 12px' : '0 16px',
                        background: isRecThis ? 'rgba(239,68,68,0.3)' : 'rgba(48,209,88,0.12)',
                        cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                        gap: '8px', fontSize: '15px', animation: isRecThis ? 'pulse 1s infinite' : 'none',
                        color: isRecThis ? '#ff453a' : '#30d158',
                      }}
                    >
                      {isRecThis ? '⏹' : '🎤'}
                      <span style={{ fontSize: '13px', fontWeight: '600', fontVariantNumeric: 'tabular-nums' }}>
                        {isRecThis ? `${recordingSeconds}s` : (hasAudio ? 'Spela in ny' : 'Spela in')}
                      </span>
                    </button>
                    {hasAudio && !isRecThis && (
                      <button
                        onClick={() => { if (editingMarker.audioData) deleteAudioFromStorage(editingMarker.audioData); setEditingMarker(prev => prev ? { ...prev, audioData: undefined } : null); setMarkers(prev => prev.map(m => m.id === editingMarker.id ? { ...m, audioData: undefined } : m)); }}
                        style={{ width: '32px', height: '32px', borderRadius: '16px', border: 'none', background: 'rgba(239,68,68,0.1)', color: '#ff453a', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      >🗑</button>
                    )}
                  </div>
                  {hasAudio && !isRecThis && (
                    <div style={{ marginTop: '8px' }}>
                      <LjudSpelare src={editingMarker.audioData} style={{ width: '100%', height: '36px', borderRadius: '8px' }} />
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Knappar */}
            <div style={{
              display: 'flex',
              justifyContent: 'center',
              gap: '16px',
              marginTop: '24px',
              paddingTop: '20px',
              borderTop: '1px solid rgba(255,255,255,0.08)',
            }}>
              <button
                onClick={() => { stopAnyRecording(); flushEditMarker(); setEditingMarker(null); }}
                style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '24px',
                  border: 'none',
                  background: 'rgba(255,255,255,0.08)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="2">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
              <button
                onClick={() => {
                  stopAnyRecording();
                  saveToHistory([...markers]);
                  flushEditMarker();          // commit + omedelbar DB-upsert (samma väg som stängning)
                  // Öppna symbol-menyn igen
                  setMarkerMenuOpen(editingMarker.id);
                  setEditingMarker(null);
                }}
                style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '24px',
                  border: 'none',
                  background: 'rgba(255,255,255,0.08)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#30d158" strokeWidth="2.5">
                  <path d="M20 6L9 17l-5-5" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}


      {/* === GALLRING OVERLAY === */}
      {stickvagMode && !stickvagOversikt && !menuOpen && !isZoneMode && !isDrawMode && !showAvslutaBekraftelse && (() => {
        const target = stickvagSettings?.targetDistance || 25;
        const tol = stickvagSettings?.tolerance || 3;
        const dist = getStickvagKant();
        const harBand = !!snitselBand();
        const vagNr = markers.filter(m => m.isLine && ['sideRoadRed', 'sideRoadYellow', 'sideRoadBlue'].includes(m.lineType || '')).length;

        // MÄTREFERENS-CHIP — visar MOT VILKEN väg (färg = förarens språk) och låser/auto på ETT tryck.
        // Låst ser TYDLIGT annorlunda ut än auto (färgad ram + tint + lås), inte bara ett litet hänglås.
        const matVag = getMatVag();
        const last = matVagId != null;
        const matFarg = matVag ? stickvagFargHex(matVag.lineType) : '#fff';
        const matNamn = matVag ? stickvagFargNamn(matVag.lineType) : '';
        const chip = matVag ? (
          <button type="button" className="btn-press"
            onClick={() => setMatVagId(last ? null : String(matVag.id))}
            aria-label={last ? `Lås upp — mäter mot ${matNamn}` : `Lås mätning mot ${matNamn}`}
            style={{
              pointerEvents: 'auto', display: 'inline-flex', alignItems: 'center', gap: 8,
              padding: last ? '8px 15px' : '6px 12px', borderRadius: 22, cursor: 'pointer', fontFamily: 'inherit',
              border: last ? `2px solid ${matFarg}` : '1px solid rgba(255,255,255,0.16)',
              background: last ? `${matFarg}26` : 'rgba(255,255,255,0.06)',
              animation: refByte && !last ? 'pulse 0.5s ease-in-out 3' : 'none',
            }}>
            <span style={{ width: last ? 15 : 12, height: last ? 15 : 12, borderRadius: 8, background: matFarg, flexShrink: 0, boxShadow: last ? '0 0 0 2px rgba(255,255,255,0.35)' : 'none' }} />
            <span style={{ fontSize: last ? 15 : 13, fontWeight: last ? 700 : 500, color: last ? '#fff' : 'rgba(255,255,255,0.72)', whiteSpace: 'nowrap' }}>
              {last ? `🔒 mäter mot ${matNamn}` : `närmaste · ${matNamn}`}
            </span>
          </button>
        ) : null;

        return (
          <>
            {/* GÅ-LÄGET: meter stort högst upp, kartan under (Martin 2026-11-13). Ingen växel mellan avstånd och karta längre. */}
            <SnitselPanel dist={dist} target={target} tol={tol} gpsNoggrannhetM={gps.noggrannhet()} chip={chip}
              farg={(() => {
                // Snitselfärgen. Mellan två vägar byter ett tryck färg (röd → gul → blå); medan man går visar den bara färgen.
                const f = vagColors.find(c => c.id === lastUsedColorId) || vagColors[0];
                const bytFarg = () => { const i = vagColors.findIndex(c => c.id === f.id); setLastUsedColorId(vagColors[(i + 1) % vagColors.length].id); };
                return (
                  <button type="button" data-testid="snitsel-farg" disabled={!visaFargval} onClick={bytFarg}
                    aria-label={visaFargval ? `Snitselfärg ${f.name} – tryck för att byta` : `Snitselfärg ${f.name}`}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: AVSTAND.s, minHeight: TRAFFYTA.min, padding: `0 ${AVSTAND.m}px`, borderRadius: RADIE.kort,
                      border: 'none', background: FARG.kort, color: FARG.text, fontFamily: 'inherit', ...TYP.meta, fontWeight: VIKT.halvfet, cursor: visaFargval ? 'pointer' : 'default' }}>
                    <span style={{ width: AVSTAND.l, height: AVSTAND.l, borderRadius: '50%', background: f.color }} />
                    {f.name}
                  </button>
                );
              })()}
              onBytSida={harBand ? () => setBandSida(s => { const nu = snitselBand()?.sida ?? s ?? 1; return nu === 1 ? -1 : 1; }) : undefined}
              bytt={refByte && !last ? refByte.namn : null} onHojd={setSnitselPanelH} />

            {/* Kort bekräftelse — försvinner själv, kräver ingen kvittering */}
            {sparadToast && (
              <div data-testid="snitsel-sparad" style={{
                position: 'fixed', top: snitselPanelH + AVSTAND.m, left: '50%', transform: 'translateX(-50%)', zIndex: 610, pointerEvents: 'none',
                background: FARG.kort, borderRadius: RADIE.kort, padding: `${AVSTAND.s}px ${AVSTAND.l}px`, ...TYP.meta, fontWeight: VIKT.halvfet, color: FARG.gron, whiteSpace: 'nowrap',
              }}>
                Väg {vagNr} sparad
              </div>
            )}

            {/* BOTTEN — EN knapp (Martin 2026-11-13). Medan man går: Klar. Efter en sparad väg: Nästa väg (samma färg; pillen överst byter)
                och Avsluta som text. Ingen paus: går man runt en sten är det den gångna vägen som sparas. */}
            <div style={{
              position: 'fixed', bottom: `calc(env(safe-area-inset-bottom, 0px) + ${AVSTAND.xl}px)`, left: 0, right: 0, zIndex: 600,
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: AVSTAND.s, padding: `0 ${AVSTAND.xl}px`, pointerEvents: 'none',
            }}>
              <button type="button" className="btn-press" data-testid="snitsel-klar"
                onClick={() => (visaFargval ? continueWithColor(lastUsedColorId) : saveAndShowPopup())}
                style={{ ...KNAPP.primar, width: 'min(260px, 100%)', pointerEvents: 'auto' }}>
                {visaFargval ? 'Nästa väg' : 'Klar'}
              </button>
              {visaFargval && (
                <button type="button" data-testid="snitsel-avsluta" onClick={() => { setVisaFargval(false); setShowAvslutaBekraftelse(true); }}
                  style={{ ...KNAPP.tertiar, pointerEvents: 'auto', background: FARG.kort, borderRadius: RADIE.kort, padding: `0 ${AVSTAND.l}px`, color: FARG.text }}>
                  Avsluta
                </button>
              )}
            </div>
          </>
        );
      })()}

      {/* === BEKRÄFTA AVSLUTA SNITSLING === */}      {/* === BEKRÄFTA AVSLUTA SNITSLING === */}
      {showAvslutaBekraftelse && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, right: 0, bottom: 0,
          background: '#000',
          zIndex: 520,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
        }}>
          <div style={{
            width: '64px', height: '64px', borderRadius: '50%',
            background: 'rgba(255,255,255,0.1)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            marginBottom: '20px',
          }}>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.5">
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/>
              <polyline points="17 21 17 13 7 13 7 21"/>
              <polyline points="7 3 7 8 15 8"/>
            </svg>
          </div>
          
          <div style={{ fontSize: '17px', fontWeight: '500', marginBottom: '8px', color: '#fff' }}>
            Avsluta snitsling?
          </div>
          <div style={{ fontSize: '13px', opacity: 0.5, textAlign: 'center', marginBottom: '32px', lineHeight: 1.5, color: '#fff' }}>
            Allt ditt arbete sparas automatiskt.<br/>
            Du kan fortsätta när som helst.
          </div>

          <div style={{
            background: '#0a0a0a', border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: '16px', padding: '16px', width: '100%', maxWidth: '260px',
            marginBottom: '12px', color: '#fff',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ opacity: 0.5, fontSize: '13px' }}>Sparade vägar</span>
              <span style={{ fontSize: '13px' }}>{markers.filter(m => m.isLine && ['sideRoadRed', 'sideRoadYellow', 'sideRoadBlue'].includes(m.lineType || '')).length} st</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ opacity: 0.5, fontSize: '13px' }}>Symboler</span>
              <span style={{ fontSize: '13px' }}>{markers.filter(m => m.isMarker).length} st</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ opacity: 0.5, fontSize: '13px' }}>Zoner</span>
              <span style={{ fontSize: '13px' }}>{markers.filter(m => m.isZone).length} st</span>
            </div>
          </div>

          <button
            onClick={() => {
              setShowAvslutaBekraftelse(false);
              setVisaFargval(false);
              setSparadToast(false);
              setMatVagId(null);
              setAutoRefId(null);
              setStickvagMode(false);
              setStickvagOversikt(false);
              setMenuOpen(true);
              setMenuHeight(window.innerHeight * 0.7);
            }}
            style={{
              width: '100%',
              maxWidth: '260px',
              padding: '16px',
              borderRadius: '14px',
              border: 'none',
              background: '#30d158',
              color: '#fff',
              fontSize: '15px',
              fontWeight: '500',
              cursor: 'pointer',
              marginBottom: '12px',
            }}
          >
            Spara och avsluta
          </button>

          <button
            onClick={() => setShowAvslutaBekraftelse(false)}
            style={{
              padding: '12px 24px',
              background: 'none',
              border: 'none',
              color: '#fff',
              fontSize: '13px',
              opacity: 0.5,
              cursor: 'pointer',
            }}
          >
            Fortsätt snitsla
          </button>
        </div>
      )}

      {/* === STICKVÄGSVY ÖVERSIKT (TESLA-STIL) === */}
      {stickvagOversikt && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, right: 0, bottom: 0,
          background: 'transparent',
          zIndex: 100,
          display: 'flex',
          flexDirection: 'column',
          pointerEvents: 'none',
        }}>

          {/* GPS vänster */}
          <div style={{ position: 'absolute', top: '50px', left: '14px', zIndex: 110, pointerEvents: 'auto' }}>
            <div style={{
              display: 'flex', alignItems: 'center', gap: '6px',
              padding: '8px 12px', borderRadius: '10px', background: 'rgba(0,0,0,0.5)',
            }}>
              <div style={{ width: '6px', height: '6px', background: gpsPaused ? '#666' : '#30d158', borderRadius: '50%' }} />
              <span style={{ fontSize: '13px', color: '#fff', opacity: 0.6 }}>GPS</span>
            </div>
          </div>

          {/* Zoom */}
          <div style={{
            position: 'absolute', bottom: '100px', right: '14px',
            display: 'flex', flexDirection: 'column', gap: '4px', zIndex: 110,
            pointerEvents: 'auto',
          }}>
            <button
              onClick={() => setZoom(z => Math.min(2.5, z + 0.25))}
              style={{
                width: '40px', height: '40px', borderRadius: '10px',
                border: 'none', background: 'rgba(0,0,0,0.4)',
                color: '#fff', fontSize: '17px', fontWeight: '400',
                cursor: 'pointer', display: 'flex',
                alignItems: 'center', justifyContent: 'center',
                opacity: 0.3,
              }}
            >
              +
            </button>
            <button
              onClick={() => setZoom(z => Math.max(0.5, z - 0.25))}
              style={{
                width: '40px', height: '40px', borderRadius: '10px',
                border: 'none', background: 'rgba(0,0,0,0.4)',
                color: '#fff', fontSize: '17px', fontWeight: '400',
                cursor: 'pointer', display: 'flex',
                alignItems: 'center', justifyContent: 'center',
                opacity: 0.3,
              }}
            >
              −
            </button>
          </div>

          {/* Stats + Stäng länk längst ner (när inget är valt) */}
          {!selectedOversiktVag && !selectedOversiktItem && (
            <div style={{
              position: 'absolute',
              bottom: '100px',
              left: 0,
              right: 0,
              textAlign: 'center',
              zIndex: 110,
              pointerEvents: 'auto',
            }}>
              <div style={{ fontSize: '13px', color: '#fff', opacity: 0.4, marginBottom: '16px' }}>
                {markers.filter(m => m.isLine && ['sideRoadRed', 'sideRoadYellow', 'sideRoadBlue'].includes(m.lineType || '')).length} vägar • {markers.filter(m => m.isMarker).length} symboler
              </div>
              <button
                onClick={() => {
                  setStickvagOversikt(false);
                  setStickvagMode(true);
                  setVisaFargval(true);
                }}
                style={{
                  background: 'rgba(255,255,255,0.15)',
                  border: 'none',
                  color: '#fff',
                  fontSize: '15px',
                  padding: '12px 24px',
                  borderRadius: '12px',
                  cursor: 'pointer',
                }}
              >
                ← Tillbaka till gallring
              </button>
            </div>
          )}

          {/* Info-panel för vald väg */}
          <div style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            background: '#0a0a0a',
            borderTop: '1px solid rgba(255,255,255,0.08)',
            borderRadius: '24px 24px 0 0',
            padding: '20px',
            paddingBottom: '60px',
            transform: selectedOversiktVag ? 'translateY(0)' : 'translateY(100%)',
            transition: 'transform 0.3s ease-out',
            zIndex: 520,
            pointerEvents: 'auto',
          }}>
            {selectedOversiktVag && (() => {
              const lineType = lineTypes.find(t => t.id === selectedOversiktVag.lineType);
              const color = lineType?.color || '#888';
              const colorName = selectedOversiktVag.lineType === 'sideRoadRed' ? 'Röd' : 
                              selectedOversiktVag.lineType === 'sideRoadYellow' ? 'Gul' : 
                              selectedOversiktVag.lineType === 'sideRoadBlue' ? 'Blå' : 'Stickväg';
              const stickvägar = markers.filter(m => m.isLine && ['sideRoadRed', 'sideRoadYellow', 'sideRoadBlue'].includes(m.lineType || ''));
              const vägNummer = stickvägar.findIndex(v => v.id === selectedOversiktVag.id) + 1;
              
              // Beräkna längd
              let längd = 0;
              if (selectedOversiktVag.path && selectedOversiktVag.path.length > 1) {
                for (let i = 1; i < selectedOversiktVag.path.length; i++) {
                  const dx = selectedOversiktVag.path[i].x - selectedOversiktVag.path[i-1].x;
                  const dy = selectedOversiktVag.path[i].y - selectedOversiktVag.path[i-1].y;
                  längd += Math.sqrt(dx*dx + dy*dy);
                }
              }
              
              return (
                <>
                  {/* Drag-indikator */}
                  <div style={{
                    width: '40px', height: '4px',
                    background: 'rgba(255,255,255,0.2)',
                    borderRadius: '2px',
                    margin: '0 auto 16px',
                  }}/>
                  
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px',
                  }}>
                    <div style={{
                      width: '40px', height: '40px', borderRadius: '12px',
                      background: color,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2">
                        <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/>
                        <line x1="4" y1="22" x2="4" y2="15"/>
                      </svg>
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '17px', fontWeight: '500', color: '#fff' }}>
                        Väg {vägNummer}
                      </div>
                      <div style={{ fontSize: '13px', opacity: 0.5, color: '#fff' }}>
                        {colorName} stickväg
                      </div>
                    </div>
                  </div>

                  <div style={{
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    borderRadius: '16px',
                    padding: '16px',
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
                      <span style={{ opacity: 0.5, fontSize: '13px', color: '#fff' }}>Längd</span>
                      <span style={{ fontSize: '13px', color: '#fff' }}>{Math.round(längd)} m</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ opacity: 0.5, fontSize: '13px', color: '#fff' }}>Kommentar</span>
                      <span style={{ fontSize: '13px', opacity: 0.5, color: '#fff' }}>
                        {selectedOversiktVag.comment || 'Ingen'}
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={() => setSelectedOversiktVag(null)}
                    style={{
                      marginTop: '16px',
                      width: '100%',
                      padding: '14px',
                      borderRadius: '12px',
                      border: 'none',
                      background: 'rgba(255,255,255,0.08)',
                      color: '#fff',
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    Stäng
                  </button>

                  <button
                    onClick={() => medKommentarFraga(selectedOversiktVag, () => {
                      visaBorttagen(selectedOversiktVag);
                      deleteMarkerFromDb(selectedOversiktVag.id);
                      setMarkers(prev => prev.filter(m => m.id !== selectedOversiktVag.id));
                      setSelectedOversiktVag(null);
                    })}
                    style={{
                      marginTop: '8px',
                      width: '100%',
                      padding: '14px',
                      borderRadius: '12px',
                      border: 'none',
                      background: 'rgba(239,68,68,0.2)',
                      color: '#ff453a',
                      fontSize: '13px',
                      cursor: 'pointer',
                      pointerEvents: 'auto',
                    }}
                  >
                    Ta bort väg
                  </button>
                </>
              );
            })()}
          </div>

          {/* Info-panel för vald symbol/zon */}
          <div style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            background: '#0a0a0a',
            borderTop: '1px solid rgba(255,255,255,0.08)',
            borderRadius: '24px 24px 0 0',
            padding: '20px',
            paddingBottom: '60px',
            transform: selectedOversiktItem ? 'translateY(0)' : 'translateY(100%)',
            transition: 'transform 0.3s ease-out',
            zIndex: 521,
            pointerEvents: 'auto',
          }}>
            {selectedOversiktItem && (() => {
              const isSymbol = selectedOversiktItem.isMarker;
              const isZone = selectedOversiktItem.isZone;
              const symbolType = isSymbol ? markerTypes.find(t => t.id === selectedOversiktItem.type) : null;
              const zoneTypeDef = isZone ? zoneTypes.find(t => t.id === selectedOversiktItem.zoneType) : null;
              const name = symbolType?.name || zoneTypeDef?.name || 'Okänd';
              const color = zoneTypeDef?.color || getIconBackground(selectedOversiktItem.type || '');
              
              return (
                <>
                  {/* Drag-indikator */}
                  <div style={{
                    width: '40px', height: '4px',
                    background: 'rgba(255,255,255,0.2)',
                    borderRadius: '2px',
                    margin: '0 auto 16px',
                  }}/>
                  
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px',
                  }}>
                    <div style={{
                      width: '40px', height: '40px', borderRadius: '12px',
                      background: color,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                      {isZone ? (
                        <span style={{ fontSize: '17px', color: '#fff' }}>▢</span>
                      ) : (
                        <span style={{ fontSize: '17px', color: '#fff' }}>◉</span>
                      )}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '17px', fontWeight: '500', color: '#fff' }}>
                        {name}
                      </div>
                      <div style={{ fontSize: '13px', opacity: 0.5, color: '#fff' }}>
                        {isZone ? 'Zon' : 'Symbol'}
                      </div>
                    </div>
                  </div>

                  {selectedOversiktItem.comment && (
                    <div style={{
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.08)',
                      borderRadius: '16px',
                      padding: '16px',
                      marginBottom: '16px',
                    }}>
                      <div style={{ opacity: 0.5, fontSize: '13px', color: '#fff', marginBottom: '8px' }}>Kommentar</div>
                      <div style={{ fontSize: '13px', color: '#fff' }}>{selectedOversiktItem.comment}</div>
                    </div>
                  )}

                  <button
                    onClick={() => setSelectedOversiktItem(null)}
                    style={{
                      width: '100%',
                      padding: '14px',
                      borderRadius: '12px',
                      border: 'none',
                      background: 'rgba(255,255,255,0.08)',
                      color: '#fff',
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    Stäng
                  </button>

                  <button
                    onClick={() => medKommentarFraga(selectedOversiktItem, () => {
                      visaBorttagen(selectedOversiktItem);
                      deleteMarkerFromDb(selectedOversiktItem.id);
                      setMarkers(prev => prev.filter(m => m.id !== selectedOversiktItem.id));
                      setSelectedOversiktItem(null);
                    })}
                    style={{
                      marginTop: '8px',
                      width: '100%',
                      padding: '14px',
                      borderRadius: '12px',
                      border: 'none',
                      background: 'rgba(239,68,68,0.2)',
                      color: '#ff453a',
                      fontSize: '13px',
                      cursor: 'pointer',
                      pointerEvents: 'auto',
                    }}
                  >
                    Ta bort {isZone ? 'zon' : 'symbol'}
                  </button>
                </>
              );
            })()}
          </div>
        </div>
      )}


      {/* Brandrisk: knapp på kartan vid nivå 3 eller mer, eller vid eldningsförbud. Färgen är nivåns (lib/brandriskVy), ordet står i panelen den öppnar. */}
      {(brandRisk?.status === 'done' && ((brandRisk.currentIdx ?? 0) >= 3 || brandEldningsforbud)) && activeCategory !== 'brandrisk' && (
        <button type="button" data-testid="brandrisk-kartknapp" aria-label={`${nivaKort(brandRisk.currentIdx ?? 0)} brandrisk – öppna`}
          onClick={() => { setActiveCategory('brandrisk'); setMenuOpen(true); }}
          style={{ position: 'absolute', right: AVSTAND.l, top: 80, width: TRAFFYTA.min, height: TRAFFYTA.min, padding: 0, border: 'none', borderRadius: RADIE.kort, background: FARG.kort, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', zIndex: 100, pointerEvents: 'auto' }}>
          <span className="material-symbols-outlined" aria-hidden="true" style={{ fontSize: IKON.rad, lineHeight: 1, color: brandEldningsforbud ? FARG.rod : nivaFarg(brandRisk.currentIdx ?? 0) }}>local_fire_department</span>
        </button>
      )}

      {/* TMA: Varning visas som pulserande röd linje på kartan (MapLibre layer, klickbar) */}

      {/* === TMA / VÄG-PANEL === */}
      {tmaOpen && tmaResults[tmaOpen] && tmaResults[tmaOpen].status === 'done' && tmaResults[tmaOpen].roads.length > 0 && (() => {
        const boundaryId = tmaOpen;
        const mainRoad = tmaResults[boundaryId].roads[0];
        const isRed = ['trunk', 'trunk_link', 'primary', 'primary_link'].includes(mainRoad.type) || (mainRoad.maxspeed || 0) >= 80;
        const roadLabel = mainRoad.ref ? `${mainRoad.ref} · ${mainRoad.name}` : mainRoad.name;
        const speedLabel = mainRoad.maxspeed ? `${mainRoad.maxspeed} km/h` : '';

        // Traktnummer baserat på ordning bland boundaries med vägvarning
        const boundaryIds = markers.filter(m => m.isLine && m.lineType === 'boundary' && m.path && m.path.length > 1).map(m => String(m.id));
        const traktIndex = boundaryIds.indexOf(boundaryId) + 1;
        const traktLabel = traktIndex > 0 ? `Trakt ${traktIndex}` : 'Trakt';

        // Per-boundary risk och samråd
        const bRisk = tmaRisk[boundaryId] || [null, null, null, null, null, null, null];
        const bSamrad = tmaSamrad[boundaryId] || { fallare: '', tmaBil: null, checkboxes: [false, false, false, false, false, false], datum: new Date().toISOString().split('T')[0], kvitterad: false, kvitteradDatum: '' };

        // Styles – identiska med avläggspanelen
        const secStyle = { marginTop: '24px', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '20px' };
        const headStyle: React.CSSProperties = { fontSize: '13px', fontWeight: '600', color: '#fff', marginBottom: '12px' };
        const summaryStyle: React.CSSProperties = { ...headStyle, cursor: 'pointer', listStyle: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0' };
        const textStyle = { fontSize: '13px', color: '#8e8e93', lineHeight: '1.7' as const };
        const linkStyle = { fontSize: '13px', color: '#0a84ff', textDecoration: 'none' as const };

        // Riskbedömning (7 frågor: 0-3 original, 4-6 väder)
        const riskLabels = [
          'Kan träd falla mot vägen?',
          'Behöver maskiner korsa eller stå på vägen?',
          'Kommer personal att arbeta inom 20m från vägkant?',
          'Behövs manuell fällning nära vägen?',
          'Blåser det mot vägen?',
          'Är träden snötyngda eller istyngda?',
          'Finns det synligt rötskadade träd nära vägen?',
        ];
        const answeredCount = bRisk.filter(v => v !== null).length;
        const jaCount = bRisk.filter(v => v === true).length;
        // "Blåser mot vägen" (index 4) = Ja höjer risken ett steg
        const windBoost = bRisk[4] === true ? 1 : 0;
        const baseLevel = answeredCount < 7 ? null : (jaCount >= 3 || bRisk[1] === true) ? 'high' : jaCount >= 1 ? 'medium' : 'low';
        const riskLevel = baseLevel === null ? null : windBoost > 0 ? (baseLevel === 'low' ? 'medium' : baseLevel === 'medium' ? 'high' : 'high') : baseLevel;

        // Vädervarningar
        const wWind = tmaWeather?.windSpeed;
        const wTemp = tmaWeather?.temp;
        const wPrecip = tmaWeather?.precip;
        const windWarningRed = wWind != null && wWind > 15;
        const windWarningYellow = wWind != null && wWind > 10 && !windWarningRed;
        const snowWarning = (wPrecip === 1 || wPrecip === 2) && wTemp != null && wTemp >= -2 && wTemp <= 2;

        // Samråd checkboxar
        const samradLabels = [
          'Vilka träd ska fällas och var',
          'Fallriktning bestämd (bort från väg)',
          'TMA-bilens placering',
          'Kommunikation (radio/telefon)',
          'Vem avbryter vid fara',
          'Säkerhetsavstånd mellan maskin och fällare',
        ];

        return (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.85)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 600,
            }}
            onClick={() => setTmaOpen(null)}
          >
            <div
              style={{
                background: '#000',
                borderRadius: '24px',
                padding: '28px',
                width: '90%',
                maxWidth: '500px',
                maxHeight: '85vh',
                overflowY: 'auto',

                border: '1px solid rgba(255,255,255,0.15)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header med ikon och titel */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '14px',
                marginBottom: '8px',
              }}>
                <div style={{
                  width: '52px',
                  height: '52px',
                  background: isRed ? 'rgba(239,68,68,0.15)' : 'rgba(234,179,8,0.15)',
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  border: `2px solid ${isRed ? 'rgba(239,68,68,0.3)' : 'rgba(234,179,8,0.3)'}`,
                  fontSize: '24px',
                }}>
                  ⚠
                </div>
                <span style={{ fontSize: '20px', fontWeight: '600', color: '#fff' }}>Avverkning nära väg – {traktLabel}</span>
              </div>

              {/* Samråd-status (diskret vit text, centrerad) */}
              <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.7)', marginBottom: '20px', textAlign: 'center' }}>
                {bSamrad.kvitterad
                  ? `Samråd genomfört ${bSamrad.kvitteradDatum}`
                  : 'Samråd ej genomfört'
                }
              </div>

              {/* Rubrik + Väg + Avstånd – allt på en rad */}
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-end',
                paddingBottom: '20px',
                borderBottom: '1px solid rgba(255,255,255,0.08)',
              }}>
                <div>
                  <div style={{ fontSize: '15px', fontWeight: '700', color: isRed ? '#ff453a' : '#eab308', marginBottom: '4px' }}>
                    {isRed ? 'Avverkning nära skyddsklassad väg' : 'Allmän väg nära avverkning'}
                  </div>
                  <div style={{ fontSize: '13px', color: '#8e8e93' }}>
                    {roadLabel}{speedLabel ? ` · ${speedLabel}` : ''}
                  </div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0, marginLeft: '20px' }}>
                  <div style={{ fontSize: '28px', fontWeight: '700', color: '#fff', lineHeight: '1' }}>
                    {mainRoad.distance}m
                  </div>
                  <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.35)', marginTop: '4px' }}>
                    till väg
                  </div>
                </div>
              </div>

              {/* ===== VÄDER (SMHI) ===== */}
              {tmaWeather && tmaWeather.status === 'done' && (
                <div style={secStyle}>
                  <div style={headStyle}>Väder just nu</div>
                  <div style={{ display: 'flex', gap: '20px', alignItems: 'baseline' }}>
                    {tmaWeather.windSpeed != null && (
                      <div style={{ fontSize: '13px', color: '#8e8e93' }}>
                        {tmaWeather.windArrow} {tmaWeather.windSpeed} m/s {tmaWeather.windDirLabel}
                      </div>
                    )}
                    {tmaWeather.temp != null && (
                      <div style={{ fontSize: '13px', color: '#8e8e93' }}>
                        {tmaWeather.temp}°C
                      </div>
                    )}
                    {tmaWeather.precipLabel ? (
                      <div style={{ fontSize: '13px', color: '#8e8e93' }}>
                        {tmaWeather.precipLabel}
                      </div>
                    ) : null}
                  </div>

                  {/* Vädervarningar */}
                  {windWarningRed && (
                    <div style={{ marginTop: '10px', fontSize: '13px', fontWeight: '500', color: '#ff453a' }}>
                      Mycket stark vind – avbryt fällning nära väg
                    </div>
                  )}
                  {windWarningYellow && (
                    <div style={{ marginTop: '10px', fontSize: '13px', fontWeight: '500', color: '#eab308' }}>
                      Stark vind – kontrollera fallriktning mot väg
                    </div>
                  )}
                  {snowWarning && (
                    <div style={{ marginTop: '10px', fontSize: '13px', fontWeight: '500', color: '#eab308' }}>
                      Snötyngda träd – ökad risk för oväntad fallriktning
                    </div>
                  )}
                </div>
              )}
              {tmaWeather && tmaWeather.status === 'loading' && (
                <div style={secStyle}>
                  <div style={{ fontSize: '13px', color: '#8e8e93' }}>Hämtar väder...</div>
                </div>
              )}

              {/* ===== SEKTION 1: Riskbedömning ===== */}
              <details open style={secStyle}>
                <summary style={summaryStyle}>
                  <span>Riskbedömning – arbete nära väg</span>
                  {answeredCount === 7 && (
                    <span style={{ fontSize: '13px', fontWeight: '500', letterSpacing: '0', textTransform: 'none' as const, color: riskLevel === 'low' ? '#30d158' : riskLevel === 'medium' ? '#eab308' : '#ff453a' }}>
                      {riskLevel === 'low' ? 'Låg risk' : riskLevel === 'medium' ? 'Förhöjd' : 'Hög risk'}
                    </span>
                  )}
                </summary>
                <div style={{ marginTop: '12px' }}>
                  <div style={{ fontSize: '13px', color: '#8e8e93', lineHeight: '1.7', marginBottom: '16px' }}>
                    Enligt AML 3 kap 2§ ska arbetsgivaren bedöma risker innan arbete påbörjas.
                  </div>

                  {/* Frågor – label och Ja/Nej bredvid varandra */}
                  {riskLabels.map((label, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', marginBottom: '14px' }}>
                      <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.7)', flex: 1, lineHeight: '1.4' }}>{label}</div>
                      <div style={{ display: 'flex', gap: '6px', padding: '4px', background: 'rgba(255,255,255,0.06)', borderRadius: '12px', flexShrink: 0 }}>
                        {([true, false] as const).map(val => {
                          const isActive = bRisk[i] === val;
                          const activeColor = val ? '#eab308' : '#30d158';
                          return (
                            <button key={String(val)} onClick={() => setTmaRisk(prev => { const old = prev[boundaryId] || [null, null, null, null, null, null, null]; const n = [...old]; n[i] = val; return { ...prev, [boundaryId]: n }; })}
                              style={{ flex: 1, minWidth: '50px', padding: '10px 0', borderRadius: '8px', border: 'none', background: isActive ? activeColor : 'transparent', color: isActive ? '#000' : '#8e8e93', fontSize: '13px', fontWeight: isActive ? '700' : '500', cursor: 'pointer', transition: 'all 0.2s' }}>
                              {val ? 'Ja' : 'Nej'}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                  {/* Resultat */}
                  {riskLevel && (
                    <div style={{ marginTop: '8px', fontSize: '13px', fontWeight: '500', lineHeight: '1.5', color: riskLevel === 'low' ? '#30d158' : riskLevel === 'medium' ? '#eab308' : '#ff453a' }}>
                      {riskLevel === 'low' && 'Låg risk – tänk på skyltning vid fällning nära väg'}
                      {riskLevel === 'medium' && 'Förhöjd risk – varningsskyltar och farthinder rekommenderas'}
                      {riskLevel === 'high' && 'Hög risk – TMA-bil eller avstängd vägbana rekommenderas'}
                    </div>
                  )}
                </div>
              </details>

              {/* ===== SEKTION 2: Att tänka på ===== */}
              <details style={secStyle}>
                <summary style={summaryStyle}>
                  <span>Att tänka på</span>
                  <span style={{ fontSize: '13px', color: 'rgba(255,255,255,0.2)' }}>›</span>
                </summary>
                <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {[
                    'Fäll alltid bort från vägen.',
                    'Säkerhetsavstånd minst 1,5 × trädlängd från vägkant.',
                    'Varningsskyltar vid fällning nära väg.',
                    'Maskiner ska inte stå på allmän väg utan tillstånd.',
                    'Kontakta Trafikverket om arbete måste ske på vägbanan.',
                  ].map((t, i) => <div key={i} style={textStyle}>{t}</div>)}
                </div>
              </details>

              {/* ===== SEKTION 3: Samråd ===== */}
              <details open={bRisk[3] === true} style={secStyle}>
                <summary style={summaryStyle}>
                  <span>Samråd – gemensamt arbetsställe</span>
                  {bSamrad.kvitterad ? (
                    <span style={{ fontSize: '13px', fontWeight: '500', letterSpacing: '0', textTransform: 'none' as const, color: '#30d158' }}>Genomfört</span>
                  ) : (
                    <span style={{ fontSize: '13px', color: 'rgba(255,255,255,0.2)' }}>›</span>
                  )}
                </summary>
                <div style={{ marginTop: '12px' }}>
                  <div style={{ fontSize: '13px', color: '#8e8e93', lineHeight: '1.7', marginBottom: '16px' }}>
                    Enligt AML 3 kap 7g§ ska alla som arbetar på samma ställe samråda om skyddsåtgärder. Det finns ingen branschstandard för skogsbruk – denna mall är baserad på lagen.
                  </div>

                  {bSamrad.kvitterad ? (
                    <div style={{ fontSize: '13px', color: '#30d158', fontWeight: '500' }}>
                      Samråd genomfört {bSamrad.kvitteradDatum}
                      <button onClick={() => setTmaSamrad(prev => ({ ...prev, [boundaryId]: { ...bSamrad, kvitterad: false, kvitteradDatum: '' } }))} style={{ marginLeft: '12px', fontSize: '13px', color: '#0a84ff', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>Ändra</button>
                    </div>
                  ) : (
                    <>
                      {/* Fällare + TMA-bil på en rad */}
                      <div style={{ display: 'flex', gap: '16px', marginBottom: '20px' }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: '13px', color: '#8e8e93', marginBottom: '6px' }}>Manuell fällare (namn/företag)</div>
                          <input
                            type="text"
                            value={bSamrad.fallare}
                            onChange={e => { const v = e.target.value; setTmaSamrad(prev => ({ ...prev, [boundaryId]: { ...bSamrad, fallare: v } })); }}
                            placeholder="Ange namn eller företag"
                            style={{
                              width: '100%', padding: '10px 12px', borderRadius: '8px',
                              border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.06)',
                              color: '#fff', fontSize: '13px', outline: 'none', boxSizing: 'border-box',
                            }}
                          />
                        </div>
                        <div style={{ width: '140px', flexShrink: 0 }}>
                          <div style={{ fontSize: '13px', color: '#8e8e93', marginBottom: '6px' }}>TMA-bil beställd?</div>
                          <div style={{ display: 'flex', gap: '6px', padding: '4px', background: 'rgba(255,255,255,0.06)', borderRadius: '12px' }}>
                            {([true, false] as const).map(val => {
                              const isActive = bSamrad.tmaBil === val;
                              const activeColor = val ? '#30d158' : 'rgba(255,255,255,0.3)';
                              return (
                                <button key={String(val)} onClick={() => setTmaSamrad(prev => ({ ...prev, [boundaryId]: { ...bSamrad, tmaBil: val } }))}
                                  style={{ flex: 1, padding: '10px 0', borderRadius: '8px', border: 'none', background: isActive ? activeColor : 'transparent', color: isActive ? '#000' : '#8e8e93', fontSize: '13px', fontWeight: isActive ? '700' : '500', cursor: 'pointer', transition: 'all 0.2s' }}>
                                  {val ? 'Ja' : 'Nej'}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      {/* Checkboxar */}
                      <div style={{ fontSize: '13px', color: '#8e8e93', marginBottom: '8px' }}>Genomgånget tillsammans</div>
                      <div style={{ marginBottom: '20px' }}>
                        {samradLabels.map((label, i) => (
                          <div key={i}
                            onClick={() => setTmaSamrad(prev => { const old = prev[boundaryId] || bSamrad; const cb = [...old.checkboxes]; cb[i] = !cb[i]; return { ...prev, [boundaryId]: { ...old, checkboxes: cb } }; })}
                            style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 0', cursor: 'pointer', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                            <div style={{
                              width: '18px', height: '18px', borderRadius: '4px',
                              border: `1.5px solid ${bSamrad.checkboxes[i] ? '#30d158' : 'rgba(255,255,255,0.15)'}`,
                              background: bSamrad.checkboxes[i] ? 'rgba(34,197,94,0.12)' : 'transparent',
                              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                            }}>
                              {bSamrad.checkboxes[i] && <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#30d158" strokeWidth="3"><path d="M5 13l4 4L19 7" /></svg>}
                            </div>
                            <span style={{ fontSize: '13px', color: bSamrad.checkboxes[i] ? 'rgba(255,255,255,0.3)' : '#8e8e93', textDecoration: bSamrad.checkboxes[i] ? 'line-through' : 'none', lineHeight: '1.4' }}>
                              {label}
                            </span>
                          </div>
                        ))}
                      </div>

                      {/* Datum + Kvittera på en rad */}
                      <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end' }}>
                        <div style={{ width: '160px', flexShrink: 0 }}>
                          <div style={{ fontSize: '13px', color: '#8e8e93', marginBottom: '6px' }}>Datum</div>
                          <input
                            type="date"
                            value={bSamrad.datum}
                            onChange={e => { const v = e.target.value; setTmaSamrad(prev => ({ ...prev, [boundaryId]: { ...bSamrad, datum: v } })); }}
                            style={{
                              width: '100%', padding: '10px 12px', borderRadius: '8px',
                              border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.06)',
                              color: '#fff', fontSize: '13px', outline: 'none', boxSizing: 'border-box',
                              colorScheme: 'dark',
                            }}
                          />
                        </div>
                        <button
                          onClick={() => setTmaSamrad(prev => ({ ...prev, [boundaryId]: { ...bSamrad, kvitterad: true, kvitteradDatum: bSamrad.datum } }))}
                          style={{
                            flex: 1, padding: '14px', borderRadius: '12px', border: 'none',
                            background: '#30d158', color: '#000', fontSize: '13px', fontWeight: '600',
                            cursor: 'pointer',
                          }}
                        >
                          Samråd genomfört
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </details>

              {/* ===== SEKTION 4: TMA-leverantörer ===== */}
              <details style={secStyle}>
                <summary style={summaryStyle}>
                  <span>TMA-leverantörer</span>
                  <span style={{ fontSize: '13px', color: 'rgba(255,255,255,0.2)' }}>›</span>
                </summary>
                <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div>
                    <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.7)', marginBottom: '2px' }}>Ramudden: 010-303 50 00</div>
                    <a href="https://www.ramudden.se/tjanster/trafiktjanster/tma" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.preventDefault(); openExternal(e.currentTarget.href); }} style={linkStyle}>ramudden.se →</a>
                  </div>
                  <div>
                    <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.7)', marginBottom: '2px' }}>Assistancekåren</div>
                    <a href="https://assistancekaren.se" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.preventDefault(); openExternal(e.currentTarget.href); }} style={linkStyle}>assistancekaren.se →</a>
                  </div>
                  <div>
                    <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.7)' }}>Trafikverket (frågor om krav): 0771-921 921</div>
                  </div>
                </div>
              </details>

              {/* ===== LÄNKAR ===== */}
              <div style={{ ...secStyle, borderBottom: 'none' }}>
                <div style={headStyle}>Mer information</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <a href="https://www.skogforsk.se/rad--stod/filmer--publikationer/avverkning-av-trad-nara-trafikerade-vagar/" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.preventDefault(); openExternal(e.currentTarget.href); }} style={linkStyle}>
                    Skogforsk – Avverkning nära vägar →
                  </a>
                  <a href="https://bransch.trafikverket.se/for-dig-i-branschen/Arbetsmiljo-och-sakerhet/Arbete-pa-vag/" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.preventDefault(); openExternal(e.currentTarget.href); }} style={linkStyle}>
                    Trafikverket – Arbete på väg →
                  </a>
                  <a href="https://www.riksdagen.se/sv/dokument-och-lagar/dokument/svensk-forfattningssamling/arbetsmiljolag-19771160_sfs-1977-1160/" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.preventDefault(); openExternal(e.currentTarget.href); }} style={linkStyle}>
                    Arbetsmiljölagen 3 kap →
                  </a>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* === PROGNOS === */}
      {traktOpen && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: '#000',
            zIndex: 300,
            overflowY: 'auto',
          }}
        >
          {/* Header */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '20px 24px',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
          }}>
            <div style={{ fontSize: '17px', fontWeight: '500', color: '#fff' }}>
              Larmkoordinat
            </div>
            <button
              onClick={() => setTraktOpen(false)}
              style={{ width: '36px', height: '36px', borderRadius: '18px', border: 'none', background: 'rgba(255,255,255,0.08)', color: '#8e8e93', fontSize: '17px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              ×
            </button>
          </div>

          {infoLaddFel && (
            <div style={{ margin: '16px 24px 0', padding: '12px 14px', borderRadius: '10px', background: 'rgba(255,69,58,0.1)', border: '1px solid rgba(255,69,58,0.3)', color: '#ff453a', fontSize: '13px', fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
              <span>Objektets uppgifter kunde inte läsas. Ändringar sparas inte förrän de lästs in.</span>
              <button onClick={() => setInfoLaddOm(n => n + 1)} style={{ flexShrink: 0, padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#ff453a', color: '#fff', fontSize: '13px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>Försök igen</button>
            </div>
          )}

          {/* Trakt-panelen har bara Larm kvar: allt annat (maskin, bärighet, terräng, skotningsavstånd, band, ved, trailer, prognos, volym, areal …) bor i
              Klar med trakten? (ⓘ › Klar med trakten?). Larmeditorn flyttas senare till kortet. */}
          {/* LARM-flik */}
          {traktTab === 'larm' && (
              <div style={{ padding: '12px' }}>
                {/* LARMKOORDINAT / MÖTESPLATS — manuellt, sätts vid rekning (aldrig auto) */}
                <div style={{
                  background: '#0a0a0a', border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: '16px', padding: '16px', marginBottom: '16px',
                }}>
                  <div style={{ fontSize: '13px', opacity: 0.4, marginBottom: '4px' }}>Larmkoordinat / mötesplats</div>
                  <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.3)', marginBottom: '14px', lineHeight: 1.4 }}>Där räddningstjänsten möts vid larm</div>
                  {(() => {
                    const _lat = parseFloat((infoLarmLat || '').replace(',', '.'));
                    const _lng = parseFloat((infoLarmLng || '').replace(',', '.'));
                    const _satt = Number.isFinite(_lat) && Number.isFinite(_lng);
                    return _satt ? (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', padding: '10px 12px', borderRadius: '10px', background: 'rgba(10,132,255,0.1)', border: '1px solid rgba(10,132,255,0.25)', marginBottom: '14px' }}>
                        <div>
                          <div style={{ fontSize: '13px', color: '#fff', fontFamily: 'monospace' }}>{_lat.toFixed(5)}, {_lng.toFixed(5)}</div>
                          <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.4)', marginTop: '2px' }}>{infoLarmKalla === 'td' ? 'Från traktdirektivet' : infoLarmKalla === 'egen' ? 'Egen (satt vid rekning)' : infoLarmKalla === 'envz' ? 'Från traktfil (envz)' : 'Källa ej angiven'}</div>
                        </div>
                        <button onClick={() => { setInfoLarmLat(''); setInfoLarmLng(''); setInfoLarmKalla(null); setInfoLarmBekraftad(false); }} style={{ flexShrink: 0, padding: '6px 12px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.15)', background: 'transparent', color: '#8e8e93', fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit' }}>Rensa</button>
                      </div>
                    ) : (
                      <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(255,159,10,0.1)', border: '1px solid rgba(255,159,10,0.25)', color: '#FF9F0A', fontSize: '13px', marginBottom: '14px' }}>Larmkoordinat ej satt</div>
                    );
                  })()}
                  <button onClick={() => {
                    // Telefonen: medelvärde av några sekunders bra fixar. Maskindatorn (serial): en fix som förut.
                    if (gpsKallaTyp === 'geolocation') {
                      if (larmSoker) return;
                      setLarmSoker(true);
                      samlaTelefonPosition().then((r) => {
                        setLarmSoker(false);
                        if (!r) return;
                        setInfoLarmLat(r.lat.toFixed(6));
                        setInfoLarmLng(r.lng.toFixed(6));
                        setInfoLarmKalla('egen');
                      });
                      return;
                    }
                    // Via GPS-KÄLLAN (delad hub) — aldrig navigator.geolocation direkt.
                    hamtaEnGpsFix(12000).then((fix) => {
                      if (!fix || !fix.giltig || fix.lat == null || fix.lng == null) return;
                      setInfoLarmLat(fix.lat.toFixed(6));
                      setInfoLarmLng(fix.lng.toFixed(6));
                      setInfoLarmKalla('egen');
                    });
                  }} style={{ width: '100%', padding: '12px', borderRadius: '10px', border: 'none', background: '#0a84ff', color: '#fff', fontSize: '14px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', marginBottom: '8px' }}>
                    {larmSoker ? 'Söker position…' : 'Använd min GPS-position'}
                  </button>
                  <button onClick={() => { larmPlaceringFromRef.current = 'trakt'; setTraktOpen(false); setLarmPlacering(true); }} style={{ width: '100%', padding: '12px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: '14px', fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit', marginBottom: '8px' }}>
                    Peka på karta
                  </button>
                  <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
                    <input value={infoLarmLat} onChange={e => { setInfoLarmLat(e.target.value); if (!infoLarmKalla) setInfoLarmKalla('egen'); }} placeholder="Lat (56.5712)" inputMode="decimal"
                      style={{ flex: 1, minWidth: 0, padding: '12px', borderRadius: '10px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', fontSize: '13px', outline: 'none' }} />
                    <input value={infoLarmLng} onChange={e => { setInfoLarmLng(e.target.value); if (!infoLarmKalla) setInfoLarmKalla('egen'); }} placeholder="Lng (14.7433)" inputMode="decimal"
                      style={{ flex: 1, minWidth: 0, padding: '12px', borderRadius: '10px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', fontSize: '13px', outline: 'none' }} />
                  </div>
                  <div style={{ fontSize: '13px', color: '#fff', marginBottom: '8px' }}>Beskriv tillfartsväg och mötesplats</div>
                  <textarea value={infoLarmBeskrivning} onChange={e => setInfoLarmBeskrivning(e.target.value)} placeholder="Frivilligt — t.ex. möt vid bommen på skogsbilvägen"
                    style={{ width: '100%', minHeight: '60px', padding: '12px', borderRadius: '10px', marginBottom: '16px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', fontSize: '13px', outline: 'none', resize: 'vertical', fontFamily: 'inherit' }} />
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '13px', color: '#fff' }}>Mötesplats verifierad på plats</span>
                    <div onClick={() => setInfoLarmBekraftad(!infoLarmBekraftad)} style={{ width: '44px', height: '26px', borderRadius: '13px', padding: '2px', cursor: 'pointer', background: infoLarmBekraftad ? '#30d158' : 'rgba(255,255,255,0.1)', transition: 'background 0.2s ease' }}>
                      <div style={{ width: '22px', height: '22px', borderRadius: '50%', background: '#fff', transform: infoLarmBekraftad ? 'translateX(18px)' : 'translateX(0)', transition: 'transform 0.2s ease' }} />
                    </div>
                  </div>
                </div>
              </div>
          )}
        </div>
      )}

      {/* === DOLD KAMERA INPUT === */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handlePhotoCapture}
        style={{ display: 'none' }}
      />

      {/* === DOLD FOTO-INPUT för yt-media (ytkortets foton) === */}
      <input
        ref={ytaFotoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleYtaFotoCapture}
        style={{ display: 'none' }}
      />

      {/* === FULLSKÄRM FOTO === */}
      {fullscreenPhoto && (
        <div 
          onClick={() => setFullscreenPhoto(null)}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            width: '100vw',
            height: '100vh',
            background: 'rgba(0,0,0,0.95)',
            zIndex: 10000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <img 
            src={fullscreenPhoto} 
            alt="Foto" 
            style={{
              maxWidth: '95vw',
              maxHeight: '90vh',
              objectFit: 'contain',
              borderRadius: '8px',
            }}
          />
          <div style={{
            position: 'absolute',
            top: '50px',
            right: '20px',
            color: '#fff',
            fontSize: '15px',
            opacity: 0.6,
          }}>
            Tryck för att stänga
          </div>
        </div>
      )}


      {/* === ANIMATIONS === */}
      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(-10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes warningFlash {
          0% { background: #ff453a; }
          100% { background: #991b1b; }
        }
        @keyframes simPulse {
          0% { r: 20; opacity: 0.4; }
          50% { r: 30; opacity: 0.1; }
          100% { r: 20; opacity: 0.4; }
        }
        @keyframes markerPulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.3); }
        }
        @keyframes warningGlow {
          0%, 100% { box-shadow: 0 0 10px 4px rgba(239,68,68,0.6); }
          50% { box-shadow: 0 0 25px 10px rgba(239,68,68,0.9); }
        }
        /* Dölja number input spinners */
        input[type=number]::-webkit-inner-spin-button,
        input[type=number]::-webkit-outer-spin-button {
          -webkit-appearance: none;
          margin: 0;
        }
        input[type=number] {
          -moz-appearance: textfield;
        }
        /* Range slider thumb styling */
        input[type=range]::-webkit-slider-thumb {
          -webkit-appearance: none;
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background: #fff;
          cursor: pointer;
          margin-top: -6px;
        }
        input[type=range]::-moz-range-thumb {
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background: #fff;
          cursor: pointer;
          border: none;
        }
      `}</style>

      {/* Autospar av avlägg/brand/TMA kunde inte läsa sparade uppgifter → ändringar där sparas inte; säg det och låt föraren försöka igen */}
      {valtObjekt?.id && delarSomText(autosparFel) !== '' && (
        <div data-testid="autospar-fel" style={{
          position: 'fixed', top: '76px', left: '50%', transform: 'translateX(-50%)', zIndex: 10000, maxWidth: '92vw',
          display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 14px', borderRadius: '12px',
          background: 'rgba(48,10,8,0.96)', border: '1px solid rgba(255,69,58,0.5)', color: '#ff453a', fontSize: '13px', fontWeight: 500,
        }}>
          <span>Sparade uppgifter om {delarSomText(autosparFel)} kunde inte läsas. Ändringar där sparas inte förrän de lästs in.</span>
          <button onClick={() => setAutosparOm(p => ({ avlagg: p.avlagg + (autosparFel.avlagg ? 1 : 0), brand: p.brand + (autosparFel.brand ? 1 : 0), tma: p.tma + (autosparFel.tma ? 1 : 0) }))}
            style={{ flexShrink: 0, padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#ff453a', color: '#fff', fontSize: '13px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>Försök igen</button>
        </div>
      )}

      {/* Sparat-toast */}
      {showSaveToast && (
        <div style={{
          position: 'fixed',
          top: '80px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 10000,
          background: 'rgba(34,197,94,0.95)',
          color: '#fff',
          padding: '12px 28px',
          borderRadius: '12px',
          fontSize: '15px',
          fontWeight: '600',
          pointerEvents: 'none',
        }}>
          Sparat!
        </div>
      )}

      {/* === Multi-select högar panel (slide-in från höger) === */}
      {multiSelectPanel && !skotningPanel && (() => {
        const features = hogarFeaturesRef.current;
        const getSortColor = sortimentFarg;
        // Summera sortiment från valda högar
        const sortimentMap: Record<string, { volym: number; color: string }> = {};
        let volymUtanSortiment = 0;   // högar med okänt sortiment (t.ex. gamla stockar utan stem_key)
        for (const idx of selectedHogarIdx) {
          if (idx < 0 || idx >= features.length) continue;
          const props = features[idx].properties;
          const sv: Record<string, number> = JSON.parse(props?.sortimentVolymJson || '{}');
          const entries = Object.entries(sv);
          if (entries.length === 0) {
            // Ingen sortimentfördelning → visa volymen ändå, aldrig en tom/0-hög.
            volymUtanSortiment += parseFloat(String(props?.volym)) || 0;
            continue;
          }
          for (const [sort, vol] of entries) {
            const v = typeof vol === 'number' ? vol : parseFloat(String(vol)) || 0;
            if (sortimentMap[sort]) sortimentMap[sort].volym += v;
            else sortimentMap[sort] = { volym: v, color: getSortColor(sort) };
          }
        }
        const grouped = Object.entries(sortimentMap)
          .map(([sortiment, d]) => ({ sortiment, volym: Math.round(d.volym * 10) / 10, color: d.color }))
          .sort((a, b) => b.volym - a.volym);
        volymUtanSortiment = Math.round(volymUtanSortiment * 10) / 10;
        const totalVol = grouped.reduce((s, h) => s + h.volym, 0) + volymUtanSortiment;

        // Initiera checked om tom
        if (grouped.length > 0 && Object.keys(multiSelectChecked).length === 0) {
          const init: Record<number, boolean> = {};
          grouped.forEach((_, i) => { init[i] = true; });
          setTimeout(() => setMultiSelectChecked(init), 0);
        }

        return (
          <div style={{
            position: 'fixed', top: '56px', right: 0, bottom: 0,
            width: '340px', maxWidth: '90vw',
            background: 'rgba(10,12,8,0.96)',
            backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)',
            borderLeft: '1px solid rgba(34,197,94,0.3)',
            zIndex: 500,
            display: 'flex', flexDirection: 'column',
          }}>
            {/* Header */}
            <div style={{
              padding: '20px 56px 16px 20px',
              borderBottom: '1px solid rgba(255,255,255,0.08)',
              display: 'flex', alignItems: 'center', gap: '12px',
              position: 'relative',
            }}>
              <div style={{
                width: '36px', height: '36px', borderRadius: '10px',
                background: 'rgba(34,197,94,0.2)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '17px',
              }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#30d158" strokeWidth="2">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M8 12l3 3 5-5" />
                </svg>
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '15px', fontWeight: '700', color: '#fff' }}>Valda högar</div>
                <div style={{ fontSize: '13px', color: '#8e8e93', marginTop: '2px' }}>
                  {selectedHogarIdx.size} högar · {totalVol.toFixed(1)} m³ totalt
                </div>
              </div>
              <button
                onClick={() => {
                  setMultiSelectPanel(false);
                  setMultiSelectMode(false);
                  setSelectedHogarIdx(new Set());
                  setMultiSelectChecked({});
                  try {
                    const src = mapInstanceRef.current?.getSource('hogar-selected-source') as any;
                    if (src) src.setData({ type: 'FeatureCollection', features: [] });
                  } catch { /* */ }
                }}
                style={{
                  position: 'absolute', top: '12px', right: '12px',
                  width: '36px', height: '36px', borderRadius: '50%',
                  background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.2)',
                  color: '#fff', fontSize: '20px', fontWeight: '600', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}
              >&times;</button>
            </div>

            {/* Hint */}
            {multiSelectMode && (
              <div style={{
                padding: '10px 16px', background: 'rgba(34,197,94,0.08)',
                borderBottom: '1px solid rgba(255,255,255,0.08)',
                fontSize: '13px', color: 'rgba(34,197,94,0.7)', textAlign: 'center',
              }}>
                Tryck på fler högar på kartan för att lägga till
              </div>
            )}

            {/* Sortiment list */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '12px 16px' }}>
              {grouped.length === 0 ? (
                <div style={{ padding: '40px 20px', textAlign: 'center', color: 'rgba(255,255,255,0.4)', fontSize: '13px' }}>
                  Sortiment saknas{volymUtanSortiment > 0 ? ` · ${volymUtanSortiment.toFixed(1)} m³` : ''}
                </div>
              ) : (
                <>
                {grouped.map((h, i) => (
                  <div
                    key={i}
                    onClick={() => setMultiSelectChecked(prev => ({ ...prev, [i]: !prev[i] }))}
                    style={{
                      padding: '14px 12px',
                      display: 'flex', alignItems: 'center', gap: '12px',
                      borderRadius: '10px',
                      background: multiSelectChecked[i] ? 'rgba(34,197,94,0.08)' : 'transparent',
                      cursor: 'pointer',
                      borderBottom: '1px solid rgba(255,255,255,0.08)',
                    }}
                  >
                    <div style={{
                      width: '22px', height: '22px', borderRadius: '6px',
                      border: multiSelectChecked[i] ? 'none' : '2px solid rgba(255,255,255,0.2)',
                      background: multiSelectChecked[i] ? '#30d158' : 'transparent',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      flexShrink: 0,
                    }}>
                      {multiSelectChecked[i] && (
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3">
                          <path d="M5 12 L10 17 L19 8" />
                        </svg>
                      )}
                    </div>
                    <div style={{
                      width: '20px', height: '20px', borderRadius: '50%',
                      background: h.color, flexShrink: 0,
                    }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '13px', color: '#fff', fontWeight: '500', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {h.sortiment}
                      </div>
                    </div>
                    <div style={{ fontSize: '13px', color: '#8e8e93', fontWeight: '500', flexShrink: 0 }}>
                      {h.volym.toFixed(1)} m³
                    </div>
                  </div>
                ))}
                {volymUtanSortiment > 0 && (
                  <div style={{
                    padding: '14px 12px', display: 'flex', alignItems: 'center', gap: '12px',
                    borderBottom: '1px solid rgba(255,255,255,0.08)', opacity: 0.6,
                  }}>
                    <div style={{ width: '22px', flexShrink: 0 }} />
                    <div style={{ width: '20px', height: '20px', borderRadius: '50%', background: '#6b7c3a', flexShrink: 0 }} />
                    <div style={{ flex: 1, minWidth: 0, fontSize: '13px', color: 'rgba(255,255,255,0.6)', fontStyle: 'italic' }}>
                      Sortiment saknas
                    </div>
                    <div style={{ fontSize: '13px', color: '#8e8e93', flexShrink: 0 }}>
                      {volymUtanSortiment.toFixed(1)} m³
                    </div>
                  </div>
                )}
                </>
              )}
            </div>

            {/* Summary + save */}
            {grouped.length > 0 && (
              <div style={{
                padding: '16px 20px',
                paddingBottom: 'max(16px, env(safe-area-inset-bottom))',
                borderTop: '1px solid rgba(255,255,255,0.08)',
                background: 'rgba(0,0,0,0.3)',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px', fontSize: '13px' }}>
                  <span style={{ color: '#8e8e93' }}>
                    {Object.values(multiSelectChecked).filter(Boolean).length} av {grouped.length} sortiment valda
                  </span>
                  <span style={{ color: '#30d158', fontWeight: '600' }}>
                    {grouped.filter((_, i) => multiSelectChecked[i]).reduce((s, h) => s + h.volym, 0).toFixed(1)} m³
                  </span>
                </div>
                {multiSelectSparat ? (
                  <div style={{
                    padding: '14px', borderRadius: '12px',
                    background: 'rgba(34,197,94,0.15)',
                    textAlign: 'center', color: '#30d158',
                    fontSize: '13px', fontWeight: '600',
                  }}>
                    Sparat!
                  </div>
                ) : (
                  <button
                    onClick={async () => {
                      const selected = grouped.filter((_, i) => multiSelectChecked[i]);
                      if (selected.length === 0 || !valtObjekt?.id) return;

                      // Beräkna convex hull av valda högar
                      const pts: [number, number][] = [];
                      for (const idx of selectedHogarIdx) {
                        if (idx >= 0 && idx < features.length) {
                          pts.push(features[idx].geometry.coordinates as [number, number]);
                        }
                      }
                      // Skapa en buffrad polygon runt punkterna (liten offset ~15m)
                      const BUF = 0.00015; // ~15m
                      let polyCoords: [number, number][];
                      if (pts.length === 1) {
                        // Enskild punkt → cirkel-approximation
                        const [cx, cy] = pts[0];
                        polyCoords = Array.from({ length: 8 }, (_, i) => {
                          const a = (i / 8) * 2 * Math.PI;
                          return [cx + BUF * Math.cos(a), cy + BUF * Math.sin(a)] as [number, number];
                        });
                      } else {
                        // Convex hull + buffer
                        const sorted = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
                        const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
                        const lower: number[][] = [];
                        for (const p of sorted) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
                        const upper: number[][] = [];
                        for (const p of sorted.reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
                        lower.pop(); upper.pop();
                        const hull = lower.concat(upper) as [number, number][];
                        // Buffer: flytta varje punkt utåt från centroid
                        const cx = hull.reduce((s, p) => s + p[0], 0) / hull.length;
                        const cy = hull.reduce((s, p) => s + p[1], 0) / hull.length;
                        polyCoords = hull.map(([x, y]) => {
                          const dx = x - cx, dy = y - cy;
                          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
                          return [x + (dx / dist) * BUF, y + (dy / dist) * BUF] as [number, number];
                        });
                      }

                      const cLat = polyCoords.reduce((s, c) => s + c[1], 0) / polyCoords.length;
                      const cLng = polyCoords.reduce((s, c) => s + c[0], 0) / polyCoords.length;

                      const rows = selected.map(h => ({
                        objekt_id: valtObjekt.id,
                        lat: cLat,
                        lng: cLng,
                        tradslag: h.sortiment,
                        volym: h.volym,
                        polygon_coords: polyCoords,
                      }));

                      const { error } = await supabase.from('skotning_uttag').insert(rows);
                      if (error) {
                        console.error('[MultiSelect] Sparfel:', error);
                        visaBesked('Kunde inte spara: ' + error.message);
                      } else {
                        setMultiSelectSparat(true);
                        if (navigator.vibrate) navigator.vibrate(50);

                        // === Direkt lokal uppdatering av kartan ===
                        const checkedSorts = new Set(selected.map(s => s.sortiment));
                        const pipLocal = (pt: [number, number], poly: [number, number][]): boolean => {
                          let inside = false;
                          const [px, py] = pt;
                          for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
                            const [xi, yi] = poly[i]; const [xj, yj] = poly[j];
                            if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
                          }
                          return inside;
                        };
                        // Optimistisk lokal uppdatering (lib/skotat.ts, draAvSparatSortiment) — samma
                        // avdrag som ring-spar-handlern; loadHogar skriver om kanoniskt strax efter.
                        const newFeatures = draAvSparatSortiment(hogarFeaturesRef.current, polyCoords, checkedSorts);
                        for (let i = 0; i < newFeatures.length; i++) newFeatures[i].properties.pieIcon = `pie-${i}`;
                        // Regenerera pie chart-ikoner så tårtdiagrammen speglar kvarvarande sortiment
                        try {
                          const m = mapInstanceRef.current;
                          const genPie = generatePieIconRef.current;
                          if (m && genPie) {
                            for (let i = 0; i < newFeatures.length; i++) {
                              const iconId = `pie-${i}`;
                              const sv = JSON.parse(newFeatures[i].properties.sortimentVolymJson || '{}');
                              const iconData = genPie(sv, 48, newFeatures[i].properties.color);
                              if (m.hasImage(iconId)) m.removeImage(iconId);
                              m.addImage(iconId, { width: 48, height: 48, data: new Uint8ClampedArray(iconData.data) });
                            }
                          }
                        } catch { /* */ }
                        hogarFeaturesRef.current = newFeatures;
                        setHogarVersion(v => v + 1);   // skotarkörvy: räkna om stråk-klumpningen
                        try {
                          const m = mapInstanceRef.current;
                          if (m?.getSource('hogar-source')) {
                            (m.getSource('hogar-source') as any).setData({ type: 'FeatureCollection', features: newFeatures });
                          }
                        } catch { /* */ }
                        if (checkedSorts.has('GROT')) {
                          const newGrot = grotFeaturesRef.current.filter(h => {
                            const [hLng, hLat] = h.geometry.coordinates;
                            return !pipLocal([hLng, hLat], polyCoords);
                          });
                          grotFeaturesRef.current = newGrot;
                          try {
                            const m = mapInstanceRef.current;
                            if (m?.getSource('grot-source')) {
                              (m.getSource('grot-source') as any).setData({ type: 'FeatureCollection', features: newGrot });
                            }
                          } catch { /* */ }
                        }

                        // Uppdatera kvarData (sidebar) — men INTE loadHogar (den skriver över lokala uppdateringen)
                        setSkotningReload(prev => prev + 1);

                        setTimeout(() => {
                          setMultiSelectPanel(false);
                          setMultiSelectMode(false);
                          setSelectedHogarIdx(new Set());
                          setMultiSelectChecked({});
                          setMultiSelectSparat(false);
                          try {
                            const src = mapInstanceRef.current?.getSource('hogar-selected-source') as any;
                            if (src) src.setData({ type: 'FeatureCollection', features: [] });
                          } catch { /* */ }
                        }, 1000);
                      }
                    }}
                    style={{
                      width: '100%', padding: '14px',
                      borderRadius: '12px', border: 'none',
                      background: '#30d158', color: '#fff',
                      fontSize: '15px', fontWeight: '600',
                      cursor: 'pointer',
                    }}
                  >
                    Spara uttag
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* === Vald hög-panel (slide-in från höger) === */}
      {valdHog && !skotningPanel && !multiSelectPanel && (
        <div style={{
          position: 'fixed', top: '56px', right: 0, bottom: 0,
          width: '300px', maxWidth: '85vw',
          background: 'rgba(10,12,8,0.96)',
          backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)',
          borderLeft: '1px solid rgba(29,158,117,0.2)',
          zIndex: 500,
          display: 'flex', flexDirection: 'column',
        }}>
          {/* Rubrik + stäng */}
          <div style={{
            padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
          }}>
            <div style={{ fontSize: '15px', fontWeight: '600', color: valdHog.isGrot ? GROT_FARG : '#1d9e75' }}>
              {valdHog.isGrot ? 'GROT-hög' : 'Produktionshög'}
            </div>
            <button
              onClick={() => setValdHog(null)}
              style={{
                width: '36px', height: '36px', borderRadius: '50%',
                border: 'none', background: 'rgba(255,255,255,0.1)',
                color: '#fff', fontSize: '17px', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >&times;</button>
          </div>

          {/* Innehåll */}
          <div style={{ padding: '20px', flex: 1, overflowY: 'auto' }}>
            {/* Total volym */}
            <div style={{ fontSize: '28px', fontWeight: '700', color: '#fff', marginBottom: '16px' }}>
              {valdHog.volym.toFixed(2)} <span style={{ fontSize: '15px', fontWeight: '400', opacity: 0.5 }}>m³</span>
            </div>

            {/* Sortiment-lista */}
            <div style={{
              background: 'rgba(255,255,255,0.06)', borderRadius: '12px',
              padding: '12px', marginBottom: '16px',
            }}>
              {Object.entries(valdHog.sortimentVolym)
                .sort((a, b) => b[1] - a[1])
                .map(([s, v], i) => {
                  const getCol = sortimentFarg;
                  return (
                    <div key={i} style={{
                      display: 'flex', alignItems: 'center', gap: '10px',
                      padding: '8px 4px',
                      borderBottom: i < Object.keys(valdHog.sortimentVolym).length - 1
                        ? '1px solid rgba(255,255,255,0.08)' : 'none',
                    }}>
                      <div style={{
                        width: '10px', height: '10px', borderRadius: '50%',
                        background: getCol(s), flexShrink: 0,
                      }} />
                      <span style={{ flex: 1, fontSize: '13px', color: '#fff' }}>{s}</span>
                      <span style={{ fontSize: '13px', fontWeight: '600', color: '#fff' }}>
                        {v.toFixed(2)} m³
                      </span>
                    </div>
                  );
                })}
            </div>

            {/* Metadata */}
            <div style={{ fontSize: '13px', color: '#8e8e93', lineHeight: '1.8' }}>
              <div>{valdHog.stammar} stammar</div>
              {valdHog.tradslag && <div>Trädslag: {valdHog.tradslag}</div>}
              {valdHog.datum && <div>Datum: {valdHog.datum}</div>}
            </div>
          </div>
        </div>
      )}

      {/* === Skotning panel (slide-in från höger) === */}
      {!skotarLassAktiv && (
      <div style={{
        position: 'fixed', top: '56px', right: 0, bottom: 0,
        width: '340px', maxWidth: '90vw',
        background: 'rgba(10,12,8,0.96)',
        backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)',
        borderLeft: '1px solid rgba(29,158,117,0.2)',
        zIndex: 500,
        display: 'flex', flexDirection: 'column',
        transform: skotningPanel ? 'translateX(0)' : 'translateX(100%)',
        transition: 'transform 0.3s cubic-bezier(0.4,0,0.2,1)',
        pointerEvents: skotningPanel ? 'auto' : 'none',
      }}>
          {/* Header */}
          <div style={{
            padding: '20px 56px 16px 20px',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            display: 'flex', alignItems: 'center', gap: '12px',
            position: 'relative',
          }}>
            <div style={{
              width: '36px', height: '36px', borderRadius: '10px',
              background: 'rgba(29,158,117,0.2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1d9e75" strokeWidth="2">
                <polygon points="3,3 21,6 18,18 6,21" />
              </svg>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '15px', fontWeight: '700', color: '#fff' }}>Skotningsuttag</div>
              <div style={{ fontSize: '13px', color: '#8e8e93', marginTop: '2px' }}>
                {skotningAntalHogar} högar · {skotningHogar.reduce((s, h) => s + h.volym, 0).toFixed(1)} m³ totalt
              </div>
            </div>
            <button
              onClick={() => {
                setSkotningPanel(false);
                setSkotningPolygon(null);
                setSkotningHogar([]);
                // Clear polygon from map
                const map = mapInstanceRef.current;
                if (map) {
                  try {
                    const src = map.getSource('skotning-source') as any;
                    if (src) src.setData({ type: 'FeatureCollection', features: [] });
                  } catch { /* */ }
                }
              }}
              style={{
                position: 'absolute', top: '12px', right: '12px',
                width: '36px', height: '36px', borderRadius: '50%',
                background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.2)',
                color: '#fff', fontSize: '20px', fontWeight: '600', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexShrink: 0, zIndex: 10,
              }}
            >×</button>
          </div>

          {/* Sortiment list */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '12px 16px' }}>
            {skotningHogar.length === 0 ? (
              <div style={{ padding: '40px 20px', textAlign: 'center', color: 'rgba(255,255,255,0.3)', fontSize: '13px' }}>
                Inga högar hittades inom det markerade området. Kontrollera att lager är aktiverade.
              </div>
            ) : (
              (() => {
                const hasVirke = skotningHogar.some(h => h.typ === 'virke');
                const hasGrot = skotningHogar.some(h => h.typ === 'grot');
                const showHeaders = hasVirke && hasGrot;
                return skotningHogar.map((h, i) => {
                  // Visa sektionsrubrik vid första virke/grot-posten om båda finns
                  const prevTyp = i > 0 ? skotningHogar[i - 1].typ : null;
                  const showHeader = showHeaders && h.typ !== prevTyp;
                  return (
                    <div key={i}>
                      {showHeader && (
                        <div style={{
                          fontSize: '13px', fontWeight: '600',                          color: h.typ === 'grot' ? GROT_FARG : '#8e8e93',
                          padding: '12px 0 6px', marginTop: i > 0 ? '8px' : 0,
                          borderTop: i > 0 ? '1px solid rgba(255,255,255,0.08)' : 'none',
                        }}>
                          {h.typ === 'virke' ? 'Virke' : 'GROT'}
                        </div>
                      )}
                      <div
                        onClick={() => setSkotningChecked(prev => ({ ...prev, [i]: !prev[i] }))}
                        style={{
                          padding: '14px 12px',
                          display: 'flex', alignItems: 'center', gap: '12px',
                          borderRadius: '10px',
                          background: skotningChecked[i] ? 'rgba(29,158,117,0.08)' : 'transparent',
                          cursor: 'pointer',
                          borderBottom: '1px solid rgba(255,255,255,0.08)',
                        }}
                      >
                        <div style={{
                          width: '22px', height: '22px', borderRadius: '6px',
                          border: skotningChecked[i] ? 'none' : '2px solid rgba(255,255,255,0.2)',
                          background: skotningChecked[i] ? '#1d9e75' : 'transparent',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          flexShrink: 0,
                        }}>
                          {skotningChecked[i] && (
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3">
                              <path d="M5 12 L10 17 L19 8" />
                            </svg>
                          )}
                        </div>
                        <div style={{
                          width: '20px', height: '20px', borderRadius: '50%',
                          background: h.color, flexShrink: 0,
                        }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: '13px', color: '#fff', fontWeight: '500', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {h.sortiment}
                          </div>
                        </div>
                        <div style={{ fontSize: '13px', color: '#8e8e93', fontWeight: '500', flexShrink: 0 }}>
                          {h.volym.toFixed(1)} m³
                        </div>
                      </div>
                    </div>
                  );
                });
              })()
            )}
          </div>

          {/* Summary + save */}
          {skotningHogar.length > 0 && (
            <div style={{
              padding: '16px 20px',
              paddingBottom: 'max(16px, env(safe-area-inset-bottom))',
              borderTop: '1px solid rgba(255,255,255,0.08)',
              background: 'rgba(0,0,0,0.3)',
            }}>
              {/* Summary */}
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px', fontSize: '13px' }}>
                <span style={{ color: '#8e8e93' }}>
                  {Object.values(skotningChecked).filter(Boolean).length} av {skotningHogar.length} sortiment valda
                </span>
                <span style={{ color: '#1d9e75', fontWeight: '600' }}>
                  {skotningHogar.filter((_, i) => skotningChecked[i]).reduce((s, h) => s + h.volym, 0).toFixed(1)} m³
                </span>
              </div>
              {skotningSparat ? (
                <div style={{
                  padding: '14px', borderRadius: '12px',
                  background: 'rgba(29,158,117,0.15)',
                  textAlign: 'center', color: '#1d9e75',
                  fontSize: '13px', fontWeight: '600',
                }}>
                  Sparat!
                </div>
              ) : (
                <button
                  onClick={async () => {
                    const selected = skotningHogar.filter((_, i) => skotningChecked[i]);
                    if (selected.length === 0 || !valtObjekt?.id || !skotningPolygon) return;
                    // Centroid av polygonen
                    const polyCoords = skotningPolygon.slice(0, -1); // ta bort stängningspunkten
                    const cLat = polyCoords.reduce((s, c) => s + c[1], 0) / polyCoords.length;
                    const cLng = polyCoords.reduce((s, c) => s + c[0], 0) / polyCoords.length;
                    const rows = selected.map(h => ({
                      objekt_id: valtObjekt.id,
                      lat: cLat,
                      lng: cLng,
                      tradslag: h.sortiment,
                      volym: h.volym,
                      polygon_coords: polyCoords, // Spara polygon för exakt hög-matchning
                    }));
                    const { error } = await supabase.from('skotning_uttag').insert(rows);
                    if (error) {
                      console.error('[Skotning] Sparfel:', error);
                      visaBesked('Kunde inte spara: ' + error.message);
                    } else {
                      setSkotningSparat(true);
                      if (navigator.vibrate) navigator.vibrate(50);

                      // === Direkt lokal uppdatering av kartan ===
                      const checkedSorts = new Set(selected.map(s => s.sortiment));
                      const pipLocal = (pt: [number, number], poly: [number, number][]): boolean => {
                        let inside = false;
                        const [px, py] = pt;
                        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
                          const [xi, yi] = poly[i]; const [xj, yj] = poly[j];
                          if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
                        }
                        return inside;
                      };
                      // Optimistisk lokal uppdatering (lib/skotat.ts, draAvSparatSortiment) — samma
                      // avdrag som multi-select-spar-handlern; loadHogar skriver om kanoniskt strax efter.
                      const newFeatures = draAvSparatSortiment(hogarFeaturesRef.current, polyCoords, checkedSorts);
                      for (let i = 0; i < newFeatures.length; i++) newFeatures[i].properties.pieIcon = `pie-${i}`;
                      // Regenerera pie chart-ikoner så tårtdiagrammen speglar kvarvarande sortiment
                      try {
                        const m = mapInstanceRef.current;
                        const genPie = generatePieIconRef.current;
                        if (m && genPie) {
                          for (let i = 0; i < newFeatures.length; i++) {
                            const iconId = `pie-${i}`;
                            const sv = JSON.parse(newFeatures[i].properties.sortimentVolymJson || '{}');
                            const iconData = genPie(sv, 48);
                            if (m.hasImage(iconId)) m.removeImage(iconId);
                            m.addImage(iconId, { width: 48, height: 48, data: new Uint8ClampedArray(iconData.data) });
                          }
                        }
                      } catch { /* */ }
                      hogarFeaturesRef.current = newFeatures;
                      setHogarVersion(v => v + 1);   // skotarkörvy: räkna om stråk-klumpningen
                      try {
                        const m = mapInstanceRef.current;
                        if (m?.getSource('hogar-source')) {
                          (m.getSource('hogar-source') as any).setData({ type: 'FeatureCollection', features: newFeatures });
                        }
                      } catch { /* */ }
                      // Filtrera GROT-högar
                      if (checkedSorts.has('GROT')) {
                        const newGrot = grotFeaturesRef.current.filter(h => {
                          const [hLng, hLat] = h.geometry.coordinates;
                          return !pipLocal([hLng, hLat], polyCoords);
                        });
                        grotFeaturesRef.current = newGrot;
                        try {
                          const m = mapInstanceRef.current;
                          if (m?.getSource('grot-source')) {
                            (m.getSource('grot-source') as any).setData({ type: 'FeatureCollection', features: newGrot });
                          }
                        } catch { /* */ }
                      }

                      // Uppdatera kvarData (sidebar) — men INTE loadHogar
                      setSkotningReload(prev => prev + 1);

                      // Auto-stäng panel och rensa polygon efter 1s
                      setTimeout(() => {
                        setSkotningPanel(false);
                        setSkotningPolygon(null);
                        try {
                          const m = mapInstanceRef.current;
                          if (m) {
                            const src = m.getSource('skotning-source') as any;
                            if (src) src.setData({ type: 'FeatureCollection', features: [] });
                          }
                        } catch { /* */ }
                      }, 1000);
                    }
                  }}
                  style={{
                    width: '100%', padding: '14px',
                    borderRadius: '12px', border: 'none',
                    background: '#1d9e75', color: '#fff',
                    fontSize: '15px', fontWeight: '600',
                    cursor: 'pointer',
                  }}
                >
                  Spara uttag
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Skotning pulse animation */}
      <style>{`
        @keyframes skotningPulse {
          0% { transform: scale(1); opacity: 0.8; border-color: rgba(29,158,117,0.5); }
          50% { transform: scale(1.4); opacity: 0.3; border-color: rgba(29,158,117,0.2); }
          100% { transform: scale(1); opacity: 0.8; border-color: rgba(29,158,117,0.5); }
        }
      `}</style>

      {/* Finger-indikator ritas nu direkt på canvas overlay */}
      <style>{`
        @keyframes skotningRing {
          0% { transform: scale(0.6); opacity: 0.8; }
          100% { transform: scale(1.6); opacity: 0; }
        }
      `}</style>
    </div>
  );
}
