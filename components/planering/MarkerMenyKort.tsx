'use client';

// Markeringsmenyn (kortet vid tryck på en egen symbol, linje, zon eller pil). Flyttat ordagrant ur components/planering/PlannerKarna.tsx (steg 4K-2) — ritar bara det sidan skickar in.
import { SymbolIkon } from '../../components/SymbolIkon';
import { ArrowRotationControl } from '../../components/karta/ArrowRotationControl';
import { MalbildRad } from '../../components/malbild/Malbild';
import { BackvagVal } from '../../components/planering/BackvagVal';
import { BasvagFargVal } from '../../components/planering/BasvagFargVal';
import { KartKort, KartKortNederst, KortAtgarder, KortKnapp } from '../../components/planering/KartKort';
import type { KartKortFoto } from '../../components/planering/KartKort';
import { AvlaggSkotatSektion } from '../../components/planering/skotar/AvlaggSkotatSektion';
import { Brytare } from '../../components/redigering/ObjektOversikt';
import { arVagTyp, lasBackvag, medBackvag } from '../../lib/backvag';
import type { Backvag } from '../../lib/backvag';
import { BASVAG_FARGER, fargTillVal, medBasvagVal } from '../../lib/basvag';
import { AVSTAND, FARG, RADIE, TRAFFYTA, TYP } from '../../lib/design/tokens';
import { LARMA_INTE, kanStangaAvLarm, larmarInte, medLarmaInte } from '../../lib/egenYtaLarm';
import { GRIND_TYP, rensaGrindKod } from '../../lib/grind';
import { openExternal } from '../../lib/karta/extern';
import { harXY } from '../../lib/karta/typer';
import type { Point } from '../../lib/karta/typer';
import { forfattarText, kortKommentarer, markerNyckel } from '../../lib/kartkommentar';
import { KORUPP_SKAL, arKorUpp } from '../../lib/korUpp';
import { kanDampas } from '../../lib/korvyKlar';
import { larmRegelText } from '../../lib/larm/grupper';
import type { FargGrupp } from '../../lib/larm/grupper';
import { malbildNyckel } from '../../lib/malbilder';
import { skotatTillAvlagg } from '../../lib/skotarLass/avlaggStat';
import { linjeKort, symbolDef, ytaForklaring } from '../../lib/symboler';
import MarkeringFoto from '../../app/planering/MarkeringFoto';
import { LjudSpelare } from '@/components/LjudSpelare';
import { harFoto } from '@/lib/markeringFoto';
import type { RoadCheckResult, Marker } from '../../lib/karta/typer';
import type { useSkotarLass } from '../../lib/hooks/useSkotarLass';

// Allt kortet läser kommer från sidan som props; bara de som ger kontext åt callbackparametrar är typade, resten är fria.
type TypRad = { id: string; name: string; color?: string; icon?: string; [k: string]: any };
type Props = { [namn: string]: any } & {
  markers: Marker[];
  setMarkers: React.Dispatch<React.SetStateAction<Marker[]>>;
  markerTypes: TypRad[];
  lineTypes: TypRad[];
  zoneTypes: TypRad[];
  arrowTypes: TypRad[];
  GALLRING_TRADSLAG: TypRad[];
  checkRoadSafety: (lat: number, lon: number) => Promise<RoadCheckResult>;
  skotarLass: ReturnType<typeof useSkotarLass>;
};

export default function MarkerMenyKort({
  GALLRING_TRADSLAG,
  arrowTypes,
  checkRoadSafety,
  currentMedarbetare,
  dampaPa,
  deleteAudioFromStorage,
  deleteMarker,
  deleteMarkerFromDb,
  editingNoteId,
  fileInputRef,
  formatLength,
  gallringFarg,
  getEdgeDistance,
  getIconBackground,
  getIconBorder,
  getIntersectionDistance,
  isAdminRiktig,
  isRecordingAudio,
  kk,
  klaraSymboler,
  kortPortal,
  lineTypes,
  lokalFotoFor,
  malbildRoll,
  markerMenuOpen,
  markerTypes,
  markers,
  medKommentarFraga,
  newNoteText,
  numreraOmBasvagar,
  objektListaVal,
  objektNumrering,
  pathMeters,
  pendingNewNoteId,
  recordingMarkerId,
  recordingNoteId,
  recordingSeconds,
  redigeraGransNummer,
  renderIcon,
  saveMarkerToDb,
  saveToHistory,
  setCurrentDrawCoords,
  setCurrentPath,
  setDrawPaused,
  setDrawType,
  setEditingMarker,
  setEditingNoteId,
  setFullscreenPhoto,
  setIsDrawMode,
  setMarkerMenuOpen,
  setMarkers,
  setNewNoteText,
  setPendingNewNoteId,
  setPendingPhotoMarkerId,
  skotarLass,
  skotarLassAktiv,
  startaRisaMarkering,
  stopAnyRecording,
  svgToLatLon,
  taBortRisaDel,
  tillbakaTillLista,
  toggleMarkerAudioRecording,
  toggleNoteAudioRecording,
  valtObjekt,
  vaxlaKlarSymbol,
  viktigtNycklar,
  zoneTypes,
}: Props) {
  return (
    <>
        {markerMenuOpen && (() => {
          const marker = markers.find(m => m.id === markerMenuOpen);
          if (!marker) return null;
          // Egna områden/traktgränser (boundary) visas ALDRIG i markörkortet — de öppnas i traktInfo-sheeten
          // via oppnaGranskort ("ett kort, inte två"). Defensiv vakt ifall en gammal väg sätter markerMenuOpen.
          if (marker.isLine && marker.lineType === 'boundary') return null;
  
          const getMarkerName = () => {
            if (marker.isMarker) return markerTypes.find(t => t.id === marker.type)?.name || 'Markering';
            if (marker.isLine) {
              // Egna områden + traktgränser = boundary-markörer → titel "Område <serienr>" (ur numreringen).
              // Ensam yta (visaGransNummer=false) → ingen siffra, bara "Traktgräns".
              if (marker.lineType === 'boundary') { const nr = objektNumrering.visaGransNummer ? objektNumrering.gransNr.get(String(marker.id)) : null; return nr != null ? `Område ${nr}` : 'Traktgräns'; }
              return lineTypes.find(t => t.id === marker.lineType)?.name || 'Linje';
            }
            if (marker.isZone) { const namn = zoneTypes.find(t => t.id === marker.zoneType)?.name || 'Zon'; const nr = objektNumrering.visaZonNummer ? objektNumrering.zonNr.get(String(marker.id)) : null; return nr != null ? `${namn} ${nr}` : namn; }
            if (marker.isArrow) return arrowTypes.find(t => t.id === marker.arrowType)?.name || 'Pil';
            return 'Objekt';
          };
          
          const getMarkerIconId = () => {
            if (marker.isMarker) return marker.type || 'default';
            if (marker.isZone) return zoneTypes.find(t => t.id === marker.zoneType)?.icon || 'default';
            if (marker.isArrow) return marker.arrowType || 'default';
            return 'default';
          };
  
          const getMarkerBgColor = () => {
            if (marker.isMarker) return getIconBackground(marker.type || '');
            if (marker.isZone && marker.zoneType === 'gallring') return gallringFarg(marker.tradslag);
            if (marker.isZone) return zoneTypes.find(t => t.id === marker.zoneType)?.color || 'rgba(0,0,0,0.6)';
            if (marker.isArrow) return arrowTypes.find(t => t.id === marker.arrowType)?.color || 'rgba(0,0,0,0.6)';
            return 'rgba(0,0,0,0.6)';
          };
          
          // Vad det är och om det larmar — SAMMA kort som för Vidas objekt (components/planering/KartKort): namn · grupp, larmregeln i klartext, EN mening, kommentar, foto.
          const betydelse: { grupp: FargGrupp; mening: string | null; forbjuden: boolean } | null =
            marker.isMarker ? (() => { const d = symbolDef(marker.type); return { grupp: d.grupp, mening: d.forklaring || null, forbjuden: false }; })()
            : marker.isZone ? (() => { const y = ytaForklaring(marker.zoneType || ''); return y ? { grupp: y.grupp, mening: y.forklaring || null, forbjuden: y.forbjuden } : null; })()
            : marker.isLine ? (() => { const k = linjeKort(marker.lineType); return { grupp: k.grupp, mening: k.forklaring || null, forbjuden: false }; })()
            : null;
          const kortGrupp: FargGrupp = betydelse?.grupp ?? 'info';
          const markerFoton: KartKortFoto[] = (harFoto(marker) || lokalFotoFor(marker)) ? [{
            id: 'foto',
            // Vem som tog fotot och när (nya foton); ett äldre foto har ingen fotograf.
            av: marker.photoAv ? forfattarText(marker.photoAvNamn, marker.photoTaget ?? (typeof marker.photoTs === 'number' ? new Date(marker.photoTs).toISOString() : null)) : 'Äldre foto',
            node: (
              <MarkeringFoto lokal={lokalFotoFor(marker)} photoPath={marker.photoPath} photoData={marker.photoData} photoTs={marker.photoTs} onOpen={setFullscreenPhoto}
                style={{ width: '100%', maxHeight: '220px', minHeight: 120, objectFit: 'cover', display: 'block' }} />
            ),
          }] : [];
  
          return kortPortal(
            <KartKort
              testid="marker-kort"
              tillbaka={tillbakaTillLista}
              ikon={marker.isMarker ? (
                // Symbolen som på kartan: gruppens form och färg med vit kant och glyf (lib/symboler) — ikonrutan har alltid gruppens färg.
                <SymbolIkon typ={marker.type} storlek={52} />
              ) : (
                <div style={{ width: '52px', height: '52px', background: getMarkerBgColor(), borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', border: `2px solid ${getIconBorder(marker.type || '')}` }}>
                  {renderIcon(getMarkerIconId(), 28, '#fff')}
                </div>
              )}
              namn={getMarkerName()}
              grupp={kortGrupp}
              larmRegel={larmRegelText({ grupp: kortGrupp, typ: marker.isMarker ? marker.type : null, forbjuden: betydelse?.forbjuden, avverkas: larmarInte(marker) })}
              mening={betydelse?.mening ?? null}
              malbild={<MalbildRad nyckel={marker.isMarker ? malbildNyckel('symbol', marker.type) : marker.isZone ? malbildNyckel('yta', marker.zoneType) : marker.isLine ? malbildNyckel('linje', marker.lineType) : null} roll={malbildRoll} />}
              kommentarer={valtObjekt ? kortKommentarer({ rader: kk.rader, nyckel: markerNyckel(marker.id), objektId: valtObjekt.id, aldreText: marker.comment, minId: currentMedarbetare?.id, arAdmin: isAdminRiktig }) : null}
              kanKommentera={!!currentMedarbetare?.id}
              kanViktigt={kk.viktigtStod}
              onLaggKommentar={(t, v) => kk.lagg(markerNyckel(marker.id), t, v)}
              onAndraKommentar={(id, t, v) => kk.andra(id, t, v)}
              onRaderaKommentar={(id) => {
                // Markeringens äldre kommentarfält (före författare sparades) tas bort ur markeringen; övriga är rader i kartkommentar.
                if (id.startsWith('aldre:')) {
                  setMarkers((prev: any[]) => prev.map((m: any) => (String(m.id) === String(marker.id) ? { ...m, comment: undefined } : m)));
                  saveMarkerToDb({ ...marker, comment: undefined } as any);
                } else kk.radera(id);
              }}
              foton={markerFoton}
              fotoKnapp={markerFoton.length ? 'Byt foto' : undefined}
              // Ett foto per markering: bara den som tog det (eller admin) byter det. Ett äldre foto utan fotograf kan bara admin byta.
              onLaggTillFoto={(!markerFoton.length || isAdminRiktig || (!!currentMedarbetare?.id && marker.photoAv === currentMedarbetare.id)) ? () => { setPendingPhotoMarkerId(marker.id); fileInputRef.current?.click(); } : undefined}
              rost={{ onToggle: () => toggleMarkerAudioRecording(marker.id), spelar: isRecordingAudio && recordingMarkerId === marker.id, sekunder: recordingSeconds }}
              onStang={() => setMarkerMenuOpen(null)}
            >
                {/* Skotarläget: vad som skotats HIT överst; kortets vanliga innehåll ligger oförändrat under avdelaren */}
                {skotarLassAktiv && marker.isMarker && marker.type === 'landing' && valtObjekt && (
                  <AvlaggSkotatSektion
                    nummer={String(marker.avlaggNummer ?? skotarLass.avlagg.find((a) => a.id === `egen:${marker.id}`)?.nummer ?? '')}
                    objektNamn={valtObjekt.namn} kalla="egen"
                    stat={skotatTillAvlagg(skotarLass.lass, `egen:${marker.id}`, skotarLass.avslut?.faktorer)}
                  />
                )}
  
                {/* Egen yta (planeraren, planeringsläget): stäng av larmet när det avverkas inne i ytan. Instruktionen (kommentaren) och målbilden visas som förut. */}
                {kanStangaAvLarm(marker) && objektListaVal && isAdminRiktig && (
                  <div data-testid="marker-kort-larma-inte" style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.m, minHeight: TRAFFYTA.min, marginBottom: AVSTAND.l }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ ...TYP.listtitel, color: FARG.text }}>{LARMA_INTE.titel}</div>
                      <div style={{ ...TYP.meta, color: FARG.text2 }}>{larmarInte(marker) ? LARMA_INTE.pa : LARMA_INTE.av}</div>
                    </div>
                    <Brytare pa={larmarInte(marker)} etikett={LARMA_INTE.titel}
                      onByt={(v) => setMarkers((prev: any[]) => prev.map((m: any) => (String(m.id) === String(marker.id) ? medLarmaInte(m, v) : m)))} />
                  </div>
                )}
  
                {/* Gallringszon: valt huvudträdslag (färgar zonen) */}
                {marker.isZone && marker.zoneType === 'gallring' && (
                  <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
                    <span style={{
                      display: 'inline-flex', alignItems: 'center', gap: '8px',
                      padding: '7px 14px', borderRadius: '999px',
                      background: `${gallringFarg(marker.tradslag)}22`,
                      border: `1px solid ${gallringFarg(marker.tradslag)}66`,
                      color: '#fff', fontSize: '14px', fontWeight: 600,
                    }}>
                      <span style={{
                        width: '13px', height: '13px', borderRadius: '4px',
                        background: gallringFarg(marker.tradslag),
                        border: '1px solid rgba(0,0,0,0.5)',
                      }} />
                      {GALLRING_TRADSLAG.find(t => t.id === marker.tradslag)?.name || 'Trädslag ej valt'}
                    </span>
                  </div>
                )}
  
                {/* Basväg: nummer + längd (+ ev. RISA-del) */}
                {marker.isLine && marker.lineType === 'mainRoad' && (() => {
                  const coords = (marker.path || []).map((p: any) => { const ll = svgToLatLon(p.x, p.y); return [ll.lon, ll.lat] as [number, number]; });
                  return (
                    <div style={{ fontSize: '15px', color: '#8e8e93', textAlign: 'center', marginBottom: '16px' }}>
                      {typeof marker.nummer === 'number' ? `Basväg ${marker.nummer}` : 'Basväg'}{marker.farg ? ` ${BASVAG_FARGER.find(f => f.id === marker.farg)?.namn ?? ''}` : ''} · {formatLength(pathMeters(coords))}
                      {marker.risaPath && marker.risaPath.length >= 2 && <span style={{ color: '#3b82f6', fontWeight: 600 }}> · RISA-del</span>}
                    </div>
                  );
                })()}
  
                {/* Basväg: utseende — Blå/gul (dagens: blå med gula streck, lagras som ingen färg), röd, gul eller blå (heldragna). En basväg utan färg visas som Blå/gul. */}
                {marker.isLine && marker.lineType === 'mainRoad' && (
                  <div style={{ marginBottom: AVSTAND.l }}>
                    <BasvagFargVal valt={fargTillVal(marker.farg)}
                      onVal={(v) => setMarkers((prev: any[]) => prev.map((m: any) => (m.id === marker.id ? medBasvagVal(m, v) : m)))} />
                  </div>
                )}
  
                {/* Backväg: en EGENSKAP på vägen (basväg, stickväg) — man kör in och måste backa ut. Vägens färg rörs inte; dubbla tvärstreck ritas i hinderänden. */}
                {marker.isLine && arVagTyp(marker.lineType) && (
                  <div style={{ marginBottom: AVSTAND.l }}>
                    <BackvagVal backvag={lasBackvag(marker)}
                      onAndra={(bv: Backvag | null) => setMarkers((prev: any[]) => prev.map((m: any) => (m.id === marker.id ? medBackvag(m, bv) : m)))} />
                  </div>
                )}
  
                {/* Eget område / traktgräns: redigera serienummer (planerare). Titeln visar "Område <nr>".
                    Döljs när ytan är ensam (visaGransNummer=false → ingen siffra visas ändå). */}
                {marker.isLine && marker.lineType === 'boundary' && isAdminRiktig && objektNumrering.visaGransNummer && (() => {
                  const nr = objektNumrering.gransNr.get(String(marker.id));
                  return (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', marginBottom: '16px' }}>
                      <label style={{ fontSize: '14px', color: '#8e8e93' }}>Nummer</label>
                      <input type="number" min={1} defaultValue={nr != null ? String(nr) : ''} key={`grnr-${marker.id}-${nr}`}
                        onBlur={(e) => redigeraGransNummer(marker.id, parseInt(e.target.value, 10))}
                        style={{ width: '72px', padding: '8px 10px', borderRadius: '10px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', color: '#fff', fontSize: '15px', outline: 'none', textAlign: 'center', fontFamily: 'inherit' }} />
                    </div>
                  );
                })()}
  
              {/* Grind: hänglåskoden. Planeraren ändrar den i planeringsläget; i maskinen visas den men fältet är låst (förarna läser koden, de ändrar den inte). */}
              {marker.type === GRIND_TYP && (
                <div style={{ textAlign: 'center', marginBottom: '14px' }}>
                  <div style={{ fontSize: '13px', color: '#8e8e93', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '6px' }}>Hänglåskod{!objektListaVal ? ' · låst' : ''}</div>
                  <input data-testid="grind-kod-kort" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={String(marker.kod ?? '')} placeholder="Ingen kod"
                    readOnly={!objektListaVal} aria-readonly={!objektListaVal}
                    onChange={ev => { if (!objektListaVal) return; const v = rensaGrindKod(ev.target.value); setMarkers(prev => prev.map(mm => String(mm.id) === String(marker.id) ? { ...mm, kod: v } : mm)); }}
                    style={{ width: '60%', boxSizing: 'border-box', textAlign: 'center', padding: '10px 0', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)', background: objektListaVal ? 'rgba(255,255,255,0.06)' : 'transparent', color: '#fff', fontSize: '24px', fontWeight: 700, letterSpacing: '3px', fontFamily: 'inherit', outline: objektListaVal ? undefined : 'none' }} />
                </div>
              )}
  
              {/* Antal (miljöhänsyn) */}
              {(marker.type === 'eternitytree' || marker.type === 'naturecorner' || marker.type === 'highstump') && (
                <div style={{ fontSize: '15px', color: '#8e8e93', textAlign: 'center', marginBottom: '12px' }}>
                  Antal: <span style={{ color: '#fff', fontWeight: 600 }}>{marker.antal ?? 1}</span> {marker.type === 'highstump' ? 'stubbar' : 'träd'}
                </div>
              )}
  
              <KartKortNederst>
              {/* Vägkontroll för avlägg */}
              {marker.type === 'landing' && marker.roadCheck && (() => {
                const rc = marker.roadCheck;
                const cat = rc.roadCategory;
                const isAllmanOrOklar = cat === 'allman' || cat === 'kan_vara_allman';
                const speed = rc.nearestRoad?.maxspeed;
                const edgeDist = speed ? getEdgeDistance(speed) : undefined;
                const intDist = speed ? getIntersectionDistance(speed) : undefined;
                const checklistLabels = [
                  'Inte i kurva med skymd sikt',
                  'Inte vid backkrön',
                  'Inte vid heldragen mittlinje',
                  'Inte vid busshållplats',
                  'Inte vid plankorsning med järnväg',
                  'Lossning kan ske från skogssidan',
                  'Skotare kan lossa utan att köra upp på vägen',
                  'Lastbil kan stå plant',
                  'Utryckningsfordon kan passera',
                  'Ingen kraftledning ovanför',
                  'Vattenavrinning och diken inte blockerade',
                ];
                const checkedCount = rc.checklist ? rc.checklist.filter(Boolean).length : 0;
  
                // Style-helpers
                const sectionStyle = { marginTop: '24px', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '20px' };
                const sectionHeadingStyle = { fontSize: '13px', fontWeight: '600' as const, color: 'rgba(255,255,255,0.35)', marginBottom: '12px' };
                const ruleStyle = { fontSize: '13px', color: '#8e8e93', lineHeight: '1.7', margin: 0 as const };
                const bulletStyle = { fontSize: '13px', color: '#8e8e93', lineHeight: '1.8', margin: 0 as const, paddingLeft: '4px' };
  
                return (
                <div style={{
                  marginTop: '16px',
                  maxHeight: '55vh',
                  overflowY: 'auto',
                  WebkitOverflowScrolling: 'touch',
                  paddingTop: '4px',
                }}>
                  {/* Loading */}
                  {rc.status === 'loading' && (
                    <div style={{ textAlign: 'center', color: '#8e8e93', fontSize: '13px', padding: '14px' }}>
                      <div style={{
                        display: 'inline-block', width: '16px', height: '16px',
                        border: '2px solid rgba(255,255,255,0.2)', borderTopColor: '#fff',
                        borderRadius: '50%', animation: 'spin 0.8s linear infinite',
                        marginRight: '8px', verticalAlign: 'middle',
                      }} />
                      Kontrollerar vägdata...
                      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
                    </div>
                  )}
  
                  {/* Error */}
                  {rc.status === 'error' && (
                    <div style={{ textAlign: 'center', padding: '14px' }}>
                      <div style={{ color: '#8e8e93', fontSize: '13px', marginBottom: '8px' }}>{rc.message}</div>
                      <button
                        onClick={() => {
                          if (!harXY(marker)) return;
                          const { lat, lon } = svgToLatLon(marker.x, marker.y);
                          setMarkers(prev => prev.map(m => m.id === marker.id ? { ...m, roadCheck: { ...m.roadCheck!, status: 'loading' as const } } : m));
                          checkRoadSafety(lat, lon).then(result => {
                            setMarkers(prev => prev.map(m => m.id === marker.id ? { ...m, roadCheck: result } : m));
                          }).catch(() => {
                            setMarkers(prev => prev.map(m => m.id === marker.id ? { ...m, roadCheck: { status: 'error', tillstand: 'ej_sokt', message: 'Kunde inte hämta vägdata' } } : m));
                          });
                        }}
                        style={{ padding: '6px 14px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(255,255,255,0.1)', color: '#fff', fontSize: '13px', cursor: 'pointer' }}
                      >Försök igen</button>
                    </div>
                  )}
  
                  {/* Resultat */}
                  {(rc.status === 'ok' || rc.status === 'warning') && (
                    <div style={{ padding: '16px', background: cat === 'enskild' ? 'rgba(255,255,255,0.06)' : 'transparent', borderRadius: '16px', border: cat === 'enskild' ? '1px solid rgba(34,197,94,0.3)' : 'none' }}>
  
                      {/* ===== RUBRIK ===== */}
                      <div style={{ fontSize: '15px', fontWeight: '700', textAlign: 'center', marginBottom: '4px', color: cat === 'enskild' ? '#30d158' : cat === 'allman' ? '#ff453a' : '#eab308' }}>
                        {cat === 'enskild' ? 'Enskild väg' : cat === 'kan_vara_allman' ? 'Kontrollera om vägen är allmän' : 'Allmän väg – tillstånd krävs'}
                      </div>
  
                      {/* Vägnamn */}
                      {rc.nearestRoad && (
                        <div style={{ fontSize: '13px', color: '#8e8e93', textAlign: 'center', marginBottom: '16px' }}>
                          {rc.nearestRoad.ref ? `${rc.nearestRoad.ref} — ` : ''}{rc.nearestRoad.name}
                          {speed ? ` · ${speed} km/h` : ''}
                        </div>
                      )}
  
                      {/* ===== ENSKILD VÄG ===== */}
                      {cat === 'enskild' && (
                        <div style={ruleStyle}>Kontakta väghållaren</div>
                      )}
  
                      {/* ===== OKLAR VÄG ===== */}
                      {cat === 'kan_vara_allman' && (
                        <div style={{ ...ruleStyle, marginBottom: '6px' }}>Kontrollera vägtyp med kommunen</div>
                      )}
  
                      {/* ===== TILLSTÅND (allmän + oklar) ===== */}
                      {isAllmanOrOklar && (
                        <div style={sectionStyle}>
                          <div style={sectionHeadingStyle}>Tillstånd</div>
  
                          {rc.generelltTillstandApplied && (
                            <div style={{ fontSize: '13px', color: '#8e8e93', marginBottom: '4px' }}>Generellt tillstånd gäller</div>
                          )}
  
                          {rc.requiresSpecialPermit && (
                            <div style={{ fontSize: '13px', color: '#ff453a', marginBottom: '4px' }}>Särskilt tillstånd krävs</div>
                          )}
  
                          {!rc.generelltTillstandApplied && (
                            <>
                              <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.35)', marginBottom: '12px' }}>Väglagen 43§</div>
  
                              {/* Tillstånd-toggle */}
                              <div style={{ display: 'flex', gap: '6px', padding: '4px', background: 'rgba(255,255,255,0.06)', borderRadius: '12px' }}>
                                {(['ej_sokt', 'sokt', 'beviljat'] as const).map(t => {
                                  const isActive = rc.tillstand === t;
                                  const label = t === 'ej_sokt' ? 'Ej sökt' : t === 'sokt' ? 'Sökt' : 'Beviljat';
                                  const activeColor = t === 'ej_sokt' ? '#ff453a' : t === 'sokt' ? '#eab308' : '#30d158';
                                  return (
                                    <button key={t} onClick={() => { setMarkers(prev => prev.map(m => m.id === marker.id && m.roadCheck ? { ...m, roadCheck: { ...m.roadCheck, tillstand: t } } : m)); }}
                                      style={{ flex: 1, padding: '10px 0', borderRadius: '8px', border: 'none', background: isActive ? activeColor : 'transparent', color: isActive ? '#000' : '#8e8e93', fontSize: '13px', fontWeight: isActive ? '700' : '500', cursor: 'pointer', transition: 'all 0.2s' }}>
                                      {label}
                                    </button>
                                  );
                                })}
                              </div>
  
                              <a href="https://www.trafikverket.se/e-tjanster/upplag-av-virke-eller-skogsbransle-vid-vag/" target="_blank" rel="noopener noreferrer"
                                onClick={(e) => { e.preventDefault(); openExternal(e.currentTarget.href); }}
                                style={{ display: 'block', textAlign: 'center', marginTop: '16px', fontSize: '13px', color: '#0a84ff', textDecoration: 'none' }}>
                                Sök tillstånd hos Trafikverket →
                              </a>
                            </>
                          )}
  
                          {speed && speed <= 80 && !rc.generelltTillstandApplied && (
                            <div style={{ marginTop: '14px', fontSize: '13px', color: 'rgba(255,255,255,0.35)', lineHeight: '1.5' }}>
                              Generellt tillstånd kan sökas per län – gäller 2 år
                            </div>
                          )}
                        </div>
                      )}
  
                      {/* ===== PLACERING (allmän + oklar) ===== */}
                      {isAllmanOrOklar && speed && (
                        <div style={sectionStyle}>
                          <div style={sectionHeadingStyle}>Placering</div>
                          <div style={{ display: 'flex', gap: '24px' }}>
                            <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px' }}>
                              <div style={{ fontSize: '28px', fontWeight: '700', color: '#fff', lineHeight: '1' }}>{edgeDist}m</div>
                              <div style={{ fontSize: '13px', color: '#8e8e93' }}>vägkant → välta</div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px' }}>
                              <div style={{ fontSize: '28px', fontWeight: '700', color: '#fff', lineHeight: '1' }}>{intDist}m</div>
                              <div style={{ fontSize: '13px', color: '#8e8e93' }}>till korsning/krön/kurva</div>
                            </div>
                          </div>
  
                          {/* Korsningsvarning borttagen – avstånd visas redan i placerings-siffran */}
                        </div>
                      )}
  
                      {/* ===== CHECKLISTA (allmän + oklar) ===== */}
                      {isAllmanOrOklar && rc.checklist && (
                        <details style={sectionStyle}>
                          <summary style={{ ...sectionHeadingStyle, cursor: 'pointer', listStyle: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0' }}>
                            <span>Checklista</span>
                            <span style={{ fontSize: '13px', fontWeight: '500', color: checkedCount === 11 ? '#30d158' : 'rgba(255,255,255,0.3)', letterSpacing: '0', textTransform: 'none' as const }}>{checkedCount}/11</span>
                          </summary>
                          <div style={{ marginTop: '12px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 20px' }}>
                            {checklistLabels.map((label, i) => (
                              <div key={i}
                                onClick={() => {
                                  setMarkers(prev => prev.map(m => {
                                    if (m.id !== marker.id || !m.roadCheck?.checklist) return m;
                                    const newCl = [...m.roadCheck.checklist!];
                                    newCl[i] = !newCl[i];
                                    return { ...m, roadCheck: { ...m.roadCheck, checklist: newCl } };
                                  }));
                                }}
                                style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', padding: '7px 0', cursor: 'pointer', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                                <div style={{ width: '18px', height: '18px', borderRadius: '4px', border: `1.5px solid ${rc.checklist![i] ? '#30d158' : 'rgba(255,255,255,0.15)'}`, background: rc.checklist![i] ? 'rgba(34,197,94,0.12)' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: '1px' }}>
                                  {rc.checklist![i] && <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#30d158" strokeWidth="3"><path d="M5 13l4 4L19 7" /></svg>}
                                </div>
                                <span style={{ fontSize: '13px', color: rc.checklist![i] ? 'rgba(255,255,255,0.3)' : '#8e8e93', textDecoration: rc.checklist![i] ? 'line-through' : 'none', lineHeight: '1.4' }}>{label}</span>
                              </div>
                            ))}
                          </div>
                        </details>
                      )}
  
                      {/* ===== VÄLTAN (alla vägar) ===== */}
                      <details style={sectionStyle}>
                        <summary style={{ ...sectionHeadingStyle, cursor: 'pointer', listStyle: 'none', marginBottom: '0' }}>Regler för vältan</summary>
                        <div style={{ marginTop: '10px' }}>
                          {[
                            'Max höjd: 4,5m',
                            'Jämndragen mot vägen upp till 1,5m höjd',
                            'Första vältan mot trafiken ska vara sluttande',
                            'Stockändarna ska peka mot vägen',
                            'Alla vältor ska märkas med ägarens namn',
                            'Inga utstickande stamdelar under 1,5m höjd',
                            'Virke får inte riskera att rasa in på vägbanan',
                          ].map((t, i) => <div key={i} style={bulletStyle}>• {t}</div>)}
                        </div>
                      </details>
  
                      {/* ===== LASTNING & SÄKERHET (alla vägar) ===== */}
                      <details style={sectionStyle}>
                        <summary style={{ ...sectionHeadingStyle, cursor: 'pointer', listStyle: 'none', marginBottom: '0' }}>Lastning & säkerhet</summary>
                        <div style={{ marginTop: '10px' }}>
                          {[
                            'Lastbil/maskin får inte blockera vägen – utryckningsfordon måste kunna passera',
                            'Använd varningstriangel och varningslykta vid lastning',
                            'Skylt X6 "Lastning" ska användas',
                            'Ta bort skyltning när lastning är klar',
                            'Min 2–6m från kraftledningar',
                          ].map((t, i) => <div key={i} style={bulletStyle}>• {t}</div>)}
                        </div>
                      </details>
  
                      {/* ===== LIGGTIDER (alla vägar) ===== */}
                      <div style={sectionStyle}>
                        <div style={sectionHeadingStyle}>Liggtider</div>
                        <div style={bulletStyle}>• Rundvirke: max 60 dagar</div>
                        <div style={bulletStyle}>• Skogsbränsle: max 18 månader</div>
                      </div>
  
                      {/* ===== EFTER AVHÄMTNING (alla vägar) ===== */}
                      <details style={{ ...sectionStyle, borderBottom: 'none' }}>
                        <summary style={{ ...sectionHeadingStyle, cursor: 'pointer', listStyle: 'none', marginBottom: '0' }}>Efter avhämtning</summary>
                        <div style={{ marginTop: '10px' }}>
                          {[
                            'Städa vägen, slänter och diken',
                            'Anmäl vägskador till väghållaren',
                            'Den som skadat vägen har betalningsansvar',
                            'Får EJ blockera vattenavrinning, diken eller vägtrummor',
                            'Får EJ hindra snöplogning',
                          ].map((t, i) => <div key={i} style={bulletStyle}>• {t}</div>)}
                        </div>
                      </details>
  
                      {/* ===== LÄNK TILL DOKUMENT (alla vägar) ===== */}
                      <div style={{ marginTop: '20px', textAlign: 'center' as const }}>
                        <a href="https://www.skogforsk.se/cd_20200406123332/contentassets/8431ded2d08246c69be60fa9eb35b7fb/100401_upplag_av_virke_och_skogsbransle_vid_allman_och_enskild_vag_utg_6.pdf"
                          target="_blank" rel="noopener noreferrer"
                          onClick={(e) => { e.preventDefault(); openExternal(e.currentTarget.href); }}
                          style={{ fontSize: '13px', color: '#0a84ff', textDecoration: 'none' }}>
                          Trafikverket & Skogforsk instruktion (PDF) →
                        </a>
                      </div>
                    </div>
                  )}
                </div>
                );
              })()}
  
              {/* Pil-rotation: ratt + ⟲/⟳ I KORTET (rör aldrig kartan). Skriver 'angle' → live på
                  kartan + omedelbar DB-upsert vid commit. Ersätter det gamla dra-på-kartan-sättet. */}
              {/* Kör upp och backa: skälet med ETT tryck. Ordet står vid pilen på kartan och i instruktionskortet vid inkörning. */}
              {arKorUpp(marker) && (
                <div data-testid="korupp-skal" style={{ display: 'flex', flexWrap: 'wrap', gap: AVSTAND.s, marginTop: AVSTAND.l }}>
                  {KORUPP_SKAL.map((k) => {
                    const vald = ((marker as any).skal ?? 'inget') === k.id;
                    return (
                      <button key={k.id} type="button" data-testid={`korupp-skal-${k.id}`} aria-pressed={vald}
                        onClick={() => { const ny = { ...(marker as any), skal: k.id }; setMarkers((prev: any[]) => prev.map((m) => (m.id === marker.id ? ny : m))); saveMarkerToDb(ny); }}
                        style={{ minHeight: TRAFFYTA.min, padding: `0 ${AVSTAND.l}px`, border: 'none', borderRadius: RADIE.knapp, background: vald ? FARG.text : FARG.upphojt, color: vald ? FARG.bg : FARG.text, fontFamily: 'inherit', ...TYP.listtitel, cursor: 'pointer', touchAction: 'manipulation' }}>
                        {k.namn}
                      </button>
                    );
                  })}
                </div>
              )}
              {/* Rattens kort: de gamla pilarna OCH fällträden vrids här (samma gest). Kör upp och backa har ingen riktning att vrida — den ritas. */}
              {marker.isArrow && !arKorUpp(marker) && (
                <div style={{ marginTop: '24px', paddingTop: '20px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ fontSize: '13px', color: '#8e8e93', textAlign: 'center', marginBottom: '12px' }}>Vrid pilen dit den ska peka</div>
                  <ArrowRotationControl
                    angle={(marker as any).angle ?? marker.rotation ?? 0}
                    color={getMarkerBgColor()}
                    onAngle={(a, commit) => {
                      setMarkers(prev => prev.map(m => m.id === marker.id ? { ...m, angle: a } : m));
                      if (commit) saveMarkerToDb({ ...marker, angle: a } as any);
                    }}
                  />
                </div>
              )}
  
              {/* Åtgärder: ORD på knappar, samma rad för symboler, linjer och ytor. Kommentar, Foto och Röst ligger i åtgärdsraden högre upp; här bara det som ändrar markeringen själv. */}
              <KortAtgarder>
                {/* LUGNARE KÖRVY: Klar dämpar symbolen (halvgenomskinlig), Visa igen tar tillbaka den. Aldrig fara, kultur eller något med Viktigt (lib/korvyKlar). */}
                {dampaPa && marker.isMarker && kanDampas(marker.type, viktigtNycklar.has(markerNyckel(marker.id))) && (
                  <KortKnapp testid={klaraSymboler.has(String(marker.id)) ? 'marker-kort-visa-igen' : 'marker-kort-klar'} text={klaraSymboler.has(String(marker.id)) ? 'Visa igen' : 'Klar'}
                    onClick={() => { vaxlaKlarSymbol(String(marker.id)); setMarkerMenuOpen(null); }} />
                )}
                {marker.isLine && (
                  <KortKnapp testid="marker-kort-forlang" text="Förläng" onClick={() => {
                    const linjePath = marker.path ?? [];
                    setCurrentPath([...linjePath]);
                    // Convert SVG path to [lng, lat] for MapLibre drawing
                    const lngLatCoords: [number, number][] = linjePath.map((p: Point) => {
                      const { lat, lon } = svgToLatLon(p.x, p.y);
                      return [lon, lat] as [number, number];
                    });
                    setCurrentDrawCoords(lngLatCoords);
                    setDrawType(marker.lineType ?? null);
                    setIsDrawMode(true);
                    setDrawPaused(true);
                    medKommentarFraga(marker, () => {   // linjen ritas om som en NY: har den en kommentar får man välja att den följer med den nya
                      saveToHistory([...markers]);
                      deleteMarkerFromDb(marker.id);
                      setMarkers(prev => prev.filter(m => m.id !== marker.id));
                      setMarkerMenuOpen(null);
                    });
                  }} />
                )}
                {(marker.type === 'eternitytree' || marker.type === 'naturecorner' || marker.type === 'highstump') && (
                  <KortKnapp testid="marker-kort-andra-antal" text="Ändra antal" onClick={() => { stopAnyRecording(); setEditingMarker({ ...marker }); setMarkerMenuOpen(null); }} />
                )}
                {/* RISA-del på basväg — markera (två tapp) eller ta bort */}
                {marker.isLine && marker.lineType === 'mainRoad' && (
                  <KortKnapp testid="marker-kort-risa" text={(marker.risaPath && marker.risaPath.length >= 2) ? 'Ta bort RISA-del' : 'Markera RISA-del'}
                    onClick={() => { if (marker.risaPath && marker.risaPath.length >= 2) { taBortRisaDel(marker.id); setMarkerMenuOpen(null); } else { startaRisaMarkering(marker.id); } }} />
                )}
                {/* Numrera om alla basvägar — MANUELL (radering lämnar fortsatt luckor). Global planeringsåtgärd; bekräftas. Finns inte i maskinen. */}
                {objektListaVal && marker.isLine && marker.lineType === 'mainRoad' && (
                  <KortKnapp testid="marker-kort-numrera-om" text="Numrera om basvägar" onClick={numreraOmBasvagar} />
                )}
                <KortKnapp testid="marker-kort-ta-bort" text="Ta bort" destruktiv onClick={() => deleteMarker(marker.id)} />
              </KortAtgarder>
  
                {/* Inspelat ljud (visas under knapparna) */}
                {marker.audioData && !isRecordingAudio && (
                  <div style={{ marginTop: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <LjudSpelare src={marker.audioData} style={{ flex: 1, height: '32px', borderRadius: '6px' }} />
                    <button onClick={() => { if (marker.audioData) deleteAudioFromStorage(marker.audioData); setMarkers(prev => prev.map(m => m.id === marker.id ? { ...m, audioData: undefined } : m)); }} style={{ width: '26px', height: '26px', borderRadius: '13px', border: 'none', background: 'rgba(239,68,68,0.1)', color: '#ff453a', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                  </div>
                )}
  
                {/* === OM TRAKTEN — anteckningslista, bara för boundary === */}
                {marker.isLine && marker.lineType === 'boundary' && (() => {
                  const notes = marker.notes || [];
                  const fmtDate = (iso: string) => { const d = new Date(iso); return `${d.getDate()} ${['jan','feb','mar','apr','maj','jun','jul','aug','sep','okt','nov','dec'][d.getMonth()]}`; };
                  return (
                    <div style={{ marginTop: '20px', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '20px' }}>
                      <div style={{ fontSize: '13px', fontWeight: '700', color: '#fff', marginBottom: '12px' }}>📝 Om trakten</div>
  
                      {/* Befintliga anteckningar */}
                      {notes.map((note, idx) => {
                        const isEditing = editingNoteId === note.id;
                        const isRecThis = isRecordingAudio && recordingNoteId === note.id;
                        return (
                          <div key={note.id} style={{ marginBottom: '10px', padding: '10px 12px', borderRadius: '10px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.08)' }}>
                            {/* Rad: nummer + datum + förhandsvisning */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: isEditing ? '8px' : 0 }}>
                              <div style={{ width: '22px', height: '22px', borderRadius: '11px', background: 'rgba(48,209,88,0.15)', color: '#30d158', fontSize: '13px', fontWeight: '700', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{idx + 1}</div>
                              <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.3)', flexShrink: 0 }}>{fmtDate(note.date)}</div>
                              {!isEditing && (
                                <div style={{ flex: 1, fontSize: '13px', color: 'rgba(232,240,224,0.6)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {note.audioData && !note.text ? '🎤 Röstmeddelande' : (note.text || '')}
                                  {note.audioData && note.text ? ' 🎤' : ''}
                                </div>
                              )}
                              {!isEditing && (
                                <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                                  <button onClick={() => { setEditingNoteId(note.id); setNewNoteText(note.text || ''); }} style={{ width: '26px', height: '26px', borderRadius: '13px', border: 'none', background: 'rgba(255,255,255,0.06)', color: '#8e8e93', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✎</button>
                                  <button onClick={() => setMarkers(prev => prev.map(m => m.id === marker.id ? { ...m, notes: (m.notes || []).filter(n => n.id !== note.id) } : m))} style={{ width: '26px', height: '26px', borderRadius: '13px', border: 'none', background: 'rgba(239,68,68,0.1)', color: '#ff453a', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                                </div>
                              )}
                            </div>
                            {/* Redigeringsläge */}
                            {isEditing && (
                              <div>
                                <textarea
                                  value={newNoteText}
                                  onChange={(e) => setNewNoteText(e.target.value)}
                                  autoFocus
                                  rows={2}
                                  style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid rgba(48,209,88,0.2)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: '13px', lineHeight: '1.4', resize: 'none', outline: 'none', fontFamily: 'inherit', marginBottom: '8px' }}
                                />
                                {/* Ljud för denna anteckning */}
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                                  <button
                                    onClick={() => toggleNoteAudioRecording(marker.id, note.id)}
                                    style={{ height: '36px', borderRadius: '18px', border: 'none', padding: isRecThis ? '0 14px 0 10px' : '0', width: isRecThis ? 'auto' : '36px', background: isRecThis ? 'rgba(239,68,68,0.3)' : 'rgba(48,209,88,0.12)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontSize: '15px', animation: isRecThis ? 'pulse 1s infinite' : 'none' }}
                                  >{isRecThis ? '⏹' : '🎤'}{isRecThis && <span style={{ fontSize: '13px', color: '#ff453a', fontWeight: '600', fontVariantNumeric: 'tabular-nums' }}>{recordingSeconds}s</span>}</button>
                                  {note.audioData && !isRecThis && (
                                    <>
                                      <LjudSpelare src={note.audioData} style={{ flex: 1, height: '32px', borderRadius: '6px' }} />
                                      <button onClick={() => { if (note.audioData) deleteAudioFromStorage(note.audioData); setMarkers(prev => prev.map(m => m.id === marker.id ? { ...m, notes: (m.notes || []).map(n => n.id === note.id ? { ...n, audioData: undefined } : n) } : m)); }} style={{ width: '24px', height: '24px', borderRadius: '12px', border: 'none', background: 'rgba(239,68,68,0.1)', color: '#ff453a', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                                    </>
                                  )}
                                  {!note.audioData && !isRecThis && <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.2)' }}>Tryck för att spela in</div>}
                                </div>
                                <div style={{ display: 'flex', gap: '6px' }}>
                                  <button onClick={() => { setMarkers(prev => prev.map(m => m.id === marker.id ? { ...m, notes: (m.notes || []).map(n => n.id === note.id ? { ...n, text: newNoteText } : n) } : m)); setEditingNoteId(null); setNewNoteText(''); }} style={{ flex: 1, padding: '8px', borderRadius: '8px', border: 'none', background: '#30d158', color: '#0a0f08', fontSize: '13px', fontWeight: '600', cursor: 'pointer' }}>Spara</button>
                                  <button onClick={() => { setEditingNoteId(null); setNewNoteText(''); }} style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.08)', background: 'transparent', color: '#8e8e93', fontSize: '13px', cursor: 'pointer' }}>Avbryt</button>
                                </div>
                              </div>
                            )}
                            {/* Visa ljud (ej redigering) */}
                            {!isEditing && note.audioData && (
                              <div style={{ marginTop: '6px' }}>
                                <LjudSpelare src={note.audioData} style={{ width: '100%', height: '32px', borderRadius: '6px' }} />
                              </div>
                            )}
                          </div>
                        );
                      })}
  
                      {/* Ny anteckning */}
                      {editingNoteId === 'new' && pendingNewNoteId ? (() => {
                        const newId = pendingNewNoteId;
                        const isRecNew = isRecordingAudio && recordingNoteId === newId;
                        const pendingAudio = markers.find(m => m.id === marker.id)?.notes?.find(n => n.id === newId)?.audioData;
                        return (
                          <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'rgba(48,209,88,0.06)', border: '1px solid rgba(48,209,88,0.15)' }}>
                            <textarea
                              value={newNoteText}
                              onChange={(e) => setNewNoteText(e.target.value)}
                              autoFocus
                              placeholder="Skriv anteckning..."
                              rows={2}
                              style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid rgba(48,209,88,0.2)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: '13px', lineHeight: '1.4', resize: 'none', outline: 'none', fontFamily: 'inherit', marginBottom: '8px' }}
                            />
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                              <button
                                onClick={() => toggleNoteAudioRecording(marker.id, newId)}
                                style={{ height: '36px', borderRadius: '18px', border: 'none', padding: isRecNew ? '0 14px 0 10px' : '0', width: isRecNew ? 'auto' : '36px', background: isRecNew ? 'rgba(239,68,68,0.3)' : 'rgba(48,209,88,0.12)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontSize: '15px', animation: isRecNew ? 'pulse 1s infinite' : 'none' }}
                              >{isRecNew ? '⏹' : '🎤'}{isRecNew && <span style={{ fontSize: '13px', color: '#ff453a', fontWeight: '600', fontVariantNumeric: 'tabular-nums' }}>{recordingSeconds}s</span>}</button>
                              {pendingAudio && !isRecNew && (
                                <>
                                  <LjudSpelare src={pendingAudio} style={{ flex: 1, height: '32px', borderRadius: '6px' }} />
                                  <button onClick={() => { if (pendingAudio) deleteAudioFromStorage(pendingAudio); setMarkers(prev => prev.map(m => m.id === marker.id ? { ...m, notes: (m.notes || []).map(n => n.id === newId ? { ...n, audioData: undefined } : n) } : m)); }} style={{ width: '24px', height: '24px', borderRadius: '12px', border: 'none', background: 'rgba(239,68,68,0.1)', color: '#ff453a', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                                </>
                              )}
                              {!pendingAudio && !isRecNew && <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.2)' }}>Tryck för att spela in</div>}
                            </div>
                            <div style={{ display: 'flex', gap: '6px' }}>
                              <button onClick={() => {
                                const audio = markers.find(m => m.id === marker.id)?.notes?.find(n => n.id === newId)?.audioData;
                                if (newNoteText.trim() || audio) {
                                  setMarkers(prev => prev.map(m => m.id === marker.id ? { ...m, notes: [...(m.notes || []).filter(n => n.id !== newId), { id: newId, date: new Date().toISOString(), text: newNoteText.trim() || undefined, audioData: audio }] } : m));
                                } else {
                                  // Inget innehåll — ta bort placeholder
                                  setMarkers(prev => prev.map(m => m.id === marker.id ? { ...m, notes: (m.notes || []).filter(n => n.id !== newId) } : m));
                                }
                                setEditingNoteId(null); setNewNoteText(''); setPendingNewNoteId(null);
                              }} style={{ flex: 1, padding: '8px', borderRadius: '8px', border: 'none', background: '#30d158', color: '#0a0f08', fontSize: '13px', fontWeight: '600', cursor: 'pointer' }}>Spara</button>
                              <button onClick={() => {
                                setMarkers(prev => prev.map(m => m.id === marker.id ? { ...m, notes: (m.notes || []).filter(n => n.id !== newId) } : m));
                                setEditingNoteId(null); setNewNoteText(''); setPendingNewNoteId(null);
                              }} style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.08)', background: 'transparent', color: '#8e8e93', fontSize: '13px', cursor: 'pointer' }}>Avbryt</button>
                            </div>
                          </div>
                        );
                      })() : (
                        <button
                          onClick={() => { const id = `note-${Date.now()}`; setPendingNewNoteId(id); setEditingNoteId('new'); setNewNoteText(''); }}
                          style={{ width: '100%', padding: '10px', borderRadius: '10px', border: '1px dashed rgba(48,209,88,0.25)', background: 'transparent', color: '#30d158', fontSize: '13px', fontWeight: '600', cursor: 'pointer', marginTop: notes.length > 0 ? '4px' : 0 }}
                        >+ Ny anteckning</button>
                      )}
  
                      {notes.length === 0 && editingNoteId !== 'new' && (
                        <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.2)', marginTop: '6px', textAlign: 'center' }}>Inga anteckningar ännu</div>
                      )}
                    </div>
                  );
                })()}
  
              </KartKortNederst>
            </KartKort>
          );
        })()}
    </>
  );
}
