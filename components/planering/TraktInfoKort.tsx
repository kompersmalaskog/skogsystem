'use client';

// Trakt-kortet (Vidas ytor, avlägg, egna områden och rågång): ett KartKort per yta, överlappande ytor staplade. Flyttat ordagrant ur components/planering/PlannerKarna.tsx (steg 4K-2) — ritar bara det sidan skickar in.
import { LarmIkon } from '../../components/SymbolIkon';
import { MalbildRad } from '../../components/malbild/Malbild';
import { KartKort, KartKortNederst, KortAtgarder, KortKnapp } from '../../components/planering/KartKort';
import type { KartKortFoto } from '../../components/planering/KartKort';
import KortRader from '../../components/planering/KortRader';
import { TraktAnalysRad } from '../../components/planering/TraktAnalysRad';
import type { Kontroll } from '../../components/planering/TraktAnalysRad';
import { AvlaggSkotatSektion } from '../../components/planering/skotar/AvlaggSkotatSektion';
import { Brytare } from '../../components/redigering/ObjektOversikt';
import { AVSTAND, FARG, KNAPP, TRAFFYTA, TYP } from '../../lib/design/tokens';
import { LARMA_INTE } from '../../lib/egenYtaLarm';
import { openExternal } from '../../lib/karta/extern';
import { forfattarText, kortKommentarer } from '../../lib/kartkommentar';
import { larmRegelText } from '../../lib/larm/grupper';
import { malbildNyckel } from '../../lib/malbilder';
import { svTal } from '../../lib/objektKort';
import { visaNummer as visaAvlaggNummer } from '../../lib/skotarLass/avlagg';
import { skotatTillAvlagg } from '../../lib/skotarLass/avlaggStat';
import { traktKortBetydelse } from '../../lib/symboler';
import type { TraktKategori, TraktKort } from '../../lib/traktGeometri';
import { kanMarkeraAvverkas } from '../../lib/vidaAvverkas';
import { LjudSpelare } from '@/components/LjudSpelare';
import type { TmaCheckResult, TraktAnalysisResult } from '../../lib/karta/objektTyper';
import type { Marker } from '../../lib/karta/typer';
import type { useSkotarLass } from '../../lib/hooks/useSkotarLass';

// Allt kortet läser kommer från sidan som props; bara de som ger kontext åt callbackparametrar är typade, resten är fria (as any i sidan oförändrat).
type YtaMediaRad = { id: string; typ: 'audio' | 'foto'; url: string; text: string | null; namn: string | null; skapad_at: string; skapad_av: string | null };
type Props = { [namn: string]: any } & {
  traktInfo: TraktKort | null;
  ytaMedia: Record<string, YtaMediaRad[]>;
  tractAnalysis: Record<string, TraktAnalysisResult>;
  tmaResults: Record<string, TmaCheckResult>;
  traktStapel: { for: TraktKort | null; extra: { kort: TraktKort; nyckel: string | null }[] };
  markers: Marker[];
  skotarLass: ReturnType<typeof useSkotarLass>;
};

export default function TraktInfoKort({
  currentMedarbetare,
  deleteMarker,
  isAdminRiktig,
  isRecordingAudio,
  justeraGrans,
  kk,
  korTraktAnalysPolygon,
  kortPortal,
  linjeRed,
  malbildRoll,
  markers,
  objektListaVal,
  objektNumrering,
  pendingFotoNyckelRef,
  raderaFraga,
  raderaJusterade,
  raderaYtaMedia,
  recordingSeconds,
  recordingYtaNyckel,
  redigeraGransNummer,
  runVolymBerakning,
  setFullscreenPhoto,
  setRaderaFraga,
  skotarLass,
  skotarLassAktiv,
  sparaYtaMediaText,
  stangTraktKort,
  startaHornEdit,
  tillbakaTillLista,
  tmaResults,
  toggleYtaAudioRecording,
  tractAnalysis,
  traktInfo,
  traktKortNyckel,
  traktKortVida,
  traktStapel,
  valtObjekt,
  vidaAvverkas,
  ytaFotoInputRef,
  ytaMedia,
  ytaMediaFel,
  ytaMediaSparar,
}: Props) {
  return (
    <>
        {traktInfo && (() => {
          // Ett kort för EN yta. Ligger flera ytor över varandra under trycket (Hänsyn 3 och en fornlämningsyta) staplas de i SAMMA blad (KartKort `fler`): huvudkortet först, sedan övriga
          // med eget huvud, kommentarer och åtgärder — samma kortkomponent, samma innehåll som när ytan öppnas ensam.
          const bygg = (traktInfo: TraktKort, nyckel: string | null, vida: typeof traktKortVida, fler?: any[]) => {
            const TYP_NAMN: Record<TraktKategori, string> = {
              traktdel: 'Traktdel', hansyn: 'Hänsynsyta', ovrigt: 'Övrigt', punkt: 'Avlägg',
              nyckelbiotop: 'Nyckelbiotop', lamning: 'Fornlämning', omrade: 'Område', linje: 'Linje', fastighetsgrans: 'Fastighetsgräns', ignorera: '',
            };
            const typNamn = TYP_NAMN[traktInfo.kategori] || 'Trakt-objekt';
            // Numrerade ytor (hänsyn/traktdel/område): rubriken bär redan typ+nummer → undertexten = bara källan
            // (t.ex. "Vida", "Traktdel 0526", "Kompersmåla Skog"). Övriga: "<Typ> · <källa>" som förr.
            const arNumrerad = traktInfo.kategori === 'hansyn' || traktInfo.kategori === 'ovrigt' || traktInfo.kategori === 'traktdel' || traktInfo.kategori === 'omrade' || traktInfo.kategori === 'fastighetsgrans';
            // RAÄ-lämning som INTE är en fornlämning (Övrig kulturhistorisk lämning, Möjlig fornlämning) kallas inte fornlämning — bara "RAÄ-lämning".
            const raaOvrig = traktInfo.kategori === 'lamning' && traktInfo.raaFornlamning === false;
            const typKalla = raaOvrig ? 'RAÄ-lämning' : arNumrerad ? (traktInfo.kalla || typNamn) : (traktInfo.kalla ? `${typNamn} · ${traktInfo.kalla}` : typNamn);
            // Egen boundary-markör: titeln räknas LIVE ur numreringen → följer med när numret ändras och
            // visar rätt siffra även direkt efter "Justera gräns" (kopian numreras vid nästa render). Ensam
            // yta (visaGransNummer=false) → ingen siffra ("Traktgräns").
            const boundaryId = vida?.boundaryMarkerId;
            const rubrikVisad = boundaryId != null
              ? ((objektNumrering.visaGransNummer && objektNumrering.gransNr.get(String(boundaryId)) != null)
                  ? `Område ${objektNumrering.gransNr.get(String(boundaryId))}` : 'Traktgräns')
              : traktInfo.rubrik;
            const kontext: string[] = [];
            if (traktInfo.nr) kontext.push(`Nr ${traktInfo.nr}`);
            if (traktInfo.arealHa != null) kontext.push(`${svTal(traktInfo.arealHa, 2)} ha`);
                    // Alla med en medarbetarrad får kommentera och fota Vidas objekt (kräver en stabil nyckel); ändra och ta bort gäller bara det man själv lagt till (admin får ta bort andras).
            const minId = currentMedarbetare?.id ?? null;
            const kanLagga = !!nyckel && !!minId;
            const arMitt = (mm: { skapad_av: string | null }) => !!minId && mm.skapad_av === minId;
            const media = nyckel ? (ytaMedia[nyckel] || []) : [];   // ljud + foto för ytan, i skapelseordning
            const isRecYta = isRecordingAudio && recordingYtaNyckel === nyckel;
            const bet = traktKortBetydelse(traktInfo);
            // Hänsynsyta markerad "Avverkas – larma inte" (lib/vidaAvverkas): kortet säger att den inte larmar.
            const kanAvverkas = traktInfo.kategori === 'hansyn' && kanMarkeraAvverkas(nyckel);
            const avverkasPa = kanAvverkas && vidaAvverkas.avverkas.has(nyckel!);
            const ljudRader = media.filter((mm) => mm.typ === 'audio');
            const fotoRader: KartKortFoto[] = media.filter((mm) => mm.typ === 'foto').map((mm) => ({
              id: mm.id,
              node: <img src={mm.url} alt="Foto" onClick={() => setFullscreenPhoto(mm.url)} style={{ maxHeight: '180px', width: '100%', objectFit: 'cover', cursor: 'pointer', display: 'block' }} />,
              av: forfattarText(mm.namn, mm.skapad_at),
              text: mm.text,
              onSparaText: arMitt(mm) ? (t: string) => { sparaYtaMediaText(nyckel!, mm.id, t); } : undefined,
              onTaBort: (arMitt(mm) || isAdminRiktig) ? () => { raderaYtaMedia(nyckel!, mm); } : undefined,
            }));
            return kortPortal(
              <KartKort
                key={nyckel || traktInfo.rubrik}
                testid="trakt-kort"
                tillbaka={tillbakaTillLista}
                ikon={<LarmIkon kalla={bet.ikon.kalla} typ={bet.ikon.typ} grupp={bet.grupp} storlek={52} />}
                // Vidas ATGARD på ett AVLÄGG är ett namn/en plats ("skbv betet", "byvägen"), aldrig en instruktion: den visas i namnraden ("Virkesavlägg · Vida: skbv betet"), inte som kommentar.
                namn={traktInfo.kategori === 'punkt' && traktInfo.vidaKommentar ? `${rubrikVisad} · Vida: ${traktInfo.vidaKommentar}` : rubrikVisad}
                grupp={bet.grupp}
                larmRegel={larmRegelText({ grupp: bet.grupp, forbjuden: bet.forbjuden, avverkas: avverkasPa })}
                mening={bet.forklaring}
                kalla={[typKalla, ...kontext].filter(Boolean).join(' · ')}
                vidaKommentar={traktInfo.kategori === 'punkt' ? undefined : traktInfo.vidaKommentar}
                malbild={<MalbildRad nyckel={malbildNyckel(bet.ikon.kalla, bet.ikon.typ)} roll={malbildRoll} />}
                // Vidas data ändras aldrig: kommentarerna (kartkommentar, en rad per kommentar) och fotona (objekt_yta_media) sparas hos oss, kopplade till objekt_id + objektets nyckel.
                kommentarer={nyckel && valtObjekt ? kortKommentarer({ rader: kk.rader, nyckel, objektId: valtObjekt.id, minId, arAdmin: isAdminRiktig }) : null}
                kanKommentera={kanLagga}
                kanViktigt={kk.viktigtStod}
                onLaggKommentar={(t, v) => kk.lagg(nyckel!, t, v)}
                onAndraKommentar={(id, t, v) => kk.andra(id, t, v)}
                onRaderaKommentar={(id) => kk.radera(id)}
                foton={nyckel ? fotoRader : []}
                onLaggTillFoto={kanLagga ? () => { pendingFotoNyckelRef.current = nyckel; ytaFotoInputRef.current?.click(); } : undefined}
                fotoSparar={ytaMediaSparar}
                fotoFel={ytaMediaFel}
                rost={nyckel && kanLagga ? { onToggle: () => toggleYtaAudioRecording(nyckel), spelar: isRecYta, sekunder: recordingSeconds, disabled: ytaMediaSparar } : undefined}
                fler={fler}
                onStang={stangTraktKort}
              >
                {/* Skotarläget: vad som skotats HIT överst; Vidas eget innehåll ligger oförändrat under "Från Vida" */}
                    {skotarLassAktiv && traktInfo.kategori === 'punkt' && traktInfo.nr && valtObjekt && (
                      <AvlaggSkotatSektion nummer={visaAvlaggNummer(traktInfo.nr)} objektNamn={valtObjekt.namn} kalla="vida"
                        stat={skotatTillAvlagg(skotarLass.lass, `vida:${visaAvlaggNummer(traktInfo.nr)}`, skotarLass.avslut?.faktorer)} />
                    )}
                {/* Planeraren (planeringsläget, admin): Vidas hänsynsyta där det avverkas larmar inte. Bara när markeringarna gick att läsa — en brytare som inte sparar vore värre än ingen. */}
                {kanAvverkas && objektListaVal && isAdminRiktig && vidaAvverkas.tillganglig && (
                  <div data-testid="trakt-kort-avverkas" style={{ marginBottom: AVSTAND.l }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: AVSTAND.m, minHeight: TRAFFYTA.min }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ ...TYP.listtitel, color: FARG.text }}>{LARMA_INTE.titel}</div>
                        <div style={{ ...TYP.meta, color: FARG.text2 }}>{avverkasPa ? LARMA_INTE.pa : LARMA_INTE.av}</div>
                      </div>
                      <Brytare pa={avverkasPa} etikett={LARMA_INTE.titel} upptagen={vidaAvverkas.sparar === nyckel} onByt={(v) => { vidaAvverkas.satt(nyckel!, v); }} />
                    </div>
                    {vidaAvverkas.fel && <div style={{ ...TYP.meta, color: FARG.orange }}>{vidaAvverkas.fel}</div>}
                  </div>
                )}
                {/* Vidas linje med dolda delar (suddade i Redigera linjer): Vidas data är orörd — en knapp tar tillbaka originalet. */}
                {traktInfo.kategori === 'linje' && nyckel && isAdminRiktig && linjeRed.dolt[nyckel]?.length ? (
                  <button type="button" data-testid="visa-vidas-original" onClick={() => { linjeRed.visaVidaOriginal(nyckel); stangTraktKort(); }} className="press-dim"
                    style={{ ...KNAPP.sekundar, width: '100%', marginBottom: AVSTAND.l }}>
                    Visa Vidas original
                  </button>
                ) : null}
                    {/* Källans egen text (Vida/SKS/RAÄ) */}
                    <KortRader rader={traktInfo.rader} lank={traktInfo.lank} onLank={openExternal} />
                    {/* Vidas traktdel = traktgräns: traktanalys på EN rad + vägkontroll. Planeringsknapparna (volym, justera gräns, hörn, radera) finns bara i planeringsläget — aldrig i maskinen. */}
                    {vida && (() => {
                      const vA = tractAnalysis[vida.synthId];
                      const vT = tmaResults[vida.synthId];
                      const vagar = vT?.status === 'done' ? vT.roads : [];
                      // De SJU delkontrollerna i tract-analysis (samma ordning som API:t kör dem). felPrefix
                      // = check-namnet API:t sätter framför felmeddelandet → en kontroll som FELADE visar
                      // "Kunde inte kontrollera", ALDRIG "Ingen träff" (0 får bara betyda 0, aldrig ett tyst fel).
                      const KONTROLLER: { type: string; label: string; felPrefix: string }[] = [
                        { type: 'vattenskydd', label: 'Vatten', felPrefix: 'Vattenskyddsområde' },
                        { type: 'naturreservat', label: 'Reservat', felPrefix: 'Naturreservat' },
                        { type: 'natura2000', label: 'Natura 2000', felPrefix: 'Natura 2000' },
                        { type: 'fornlamning', label: 'Fornlämning', felPrefix: 'Fornlämningar' },
                        { type: 'nyckelbiotop', label: 'Nyckelbiotop', felPrefix: 'Nyckelbiotoper' },
                        { type: 'biotopskydd', label: 'Biotopskydd', felPrefix: 'Biotopskydd' },
                        { type: 'skogochhistoria', label: 'Skog & historia', felPrefix: 'Skog och Historia' },
                      ];
                      const analysStatus = (!vA || vA.status === 'loading') ? 'laddar' as const : vA.status === 'error' ? 'fel' as const : 'klar' as const;
                      const kontroller: Kontroll[] = analysStatus !== 'klar' || !vA ? [] : KONTROLLER.map((k) => {
                        const felad = (vA.errors || []).some(e => e.startsWith(k.felPrefix));
                        const traffar = vA.hits.filter(h => h.type === k.type);
                        return { type: k.type, label: k.label, lage: felad ? 'osaker' as const : traffar.length > 0 ? 'traff' as const : 'ingen' as const, traffar: traffar.map(h => ({ name: h.name, details: h.details, warning: h.warning, url: h.url })) };
                      });
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.l, paddingTop: AVSTAND.m, borderTop: `1px solid ${FARG.linje}` }}>
                          <TraktAnalysRad status={analysStatus} kontroller={kontroller} onOppnaLank={openExternal} onForsokIgen={() => korTraktAnalysPolygon(vida.synthId, vida.ringLatLon, boundaryId == null ? vida.key : undefined)} />
                          {vagar.length > 0 && (
                            <div>
                              <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px', color: 'rgba(255,255,255,0.35)', marginBottom: '6px' }}>Vägkontroll (TMA)</div>
                              <div style={{ fontSize: '14px', color: '#fff' }}>Väg nära gränsen: {vagar.map(r => r.ref ? `${r.ref} ${r.name}` : r.name).filter(Boolean).slice(0, 3).join(', ')}</div>
                            </div>
                          )}
                          {/* Egen boundary-markör: ändra serienummer (planerare) — bara när ytan faktiskt numreras
                              (ensam yta = visaGransNummer=false → ingen siffra, ingen editor). Följer live i titeln. */}
                          {objektListaVal && boundaryId != null && isAdminRiktig && objektNumrering.visaGransNummer && (() => {
                            const nr = objektNumrering.gransNr.get(String(boundaryId));
                            return (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <label style={{ fontSize: '13px', color: 'rgba(255,255,255,0.5)' }}>Nummer</label>
                                <input type="number" min={1} defaultValue={nr != null ? String(nr) : ''} key={`grnr-sheet-${boundaryId}-${nr}`}
                                  onBlur={(e) => redigeraGransNummer(boundaryId, parseInt(e.target.value, 10))}
                                  style={{ width: '72px', padding: '8px 10px', borderRadius: '10px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', color: '#fff', fontSize: '15px', outline: 'none', textAlign: 'center', fontFamily: 'inherit' }} />
                              </div>
                            );
                          })()}
                          {objektListaVal && (
                            <KortAtgarder>
                              <KortKnapp testid="trakt-kort-berakna-volym" text="Beräkna volym" onClick={() => runVolymBerakning(vida.ringLatLon)} />
                              {/* Vida-bit → "Justera gräns" (skapar en egen redigerbar kopia). Egen boundary → redigera hörn direkt. */}
                              {isAdminRiktig && boundaryId == null && <KortKnapp testid="trakt-kort-justera-gran" text="Justera gräns" onClick={() => justeraGrans(vida.key)} />}
                              {isAdminRiktig && boundaryId != null && (() => {
                                const bMarker: any = markers.find((mm: any) => String(mm.id) === String(boundaryId));
                                return (
                                  <>
                                    <KortKnapp testid="trakt-kort-redigera-horn" text="Redigera hörn" onClick={() => startaHornEdit(bMarker)} />
                                    <KortKnapp testid="trakt-kort-radera" text="Radera" destruktiv onClick={() => {
                                      const antalJusterade = (markers as any[]).filter((mm: any) => mm.isLine && mm.lineType === 'boundary' && mm.fromVidaTd).length;
                                      if (bMarker?.fromVidaTd && antalJusterade > 1) setRaderaFraga(true);   // fler justerade delar: fråga om bara den här eller alla
                                      else { deleteMarker(boundaryId); stangTraktKort(); }
                                    }} />
                                  </>
                                );
                              })()}
                            </KortAtgarder>
                          )}
                          {objektListaVal && raderaFraga && boundaryId != null && (
                            <div data-testid="trakt-kort-radera-fraga" style={{ display: 'flex', flexDirection: 'column', gap: AVSTAND.s }}>
                              <div style={{ ...TYP.text, color: FARG.text }}>Radera bara den här delen, eller alla justerade delar (tillbaka till Vidas)?</div>
                              <KortAtgarder>
                                <KortKnapp testid="trakt-kort-radera-denna" text="Bara den här" destruktiv onClick={() => raderaJusterade(boundaryId, false)} />
                                <KortKnapp testid="trakt-kort-radera-alla" text="Alla justerade delar" destruktiv onClick={() => raderaJusterade(boundaryId, true)} />
                                <KortKnapp testid="trakt-kort-radera-avbryt" text="Avbryt" onClick={() => setRaderaFraga(false)} />
                              </KortAtgarder>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                {nyckel && ljudRader.length > 0 && (
                  <KartKortNederst>
                    <div data-testid="kartkort-ljud" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {ljudRader.map((mm) => (
                        <div key={mm.id} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.4)' }}>{forfattarText(mm.namn, mm.skapad_at)}</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <LjudSpelare src={mm.url} style={{ flex: 1, height: '36px', borderRadius: '8px' }} />
                            {(arMitt(mm) || isAdminRiktig) && (
                              <button onClick={() => raderaYtaMedia(nyckel, mm)} aria-label="Ta bort"
                                style={{ width: '30px', height: '30px', flexShrink: 0, borderRadius: '15px', border: 'none', background: 'rgba(239,68,68,0.12)', color: '#ff6961', fontSize: '14px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </KartKortNederst>
                )}
              </KartKort>
            );
  
          };
          const extra = traktStapel.for === traktInfo ? traktStapel.extra : [];
          const fler = extra.map((x) => (bygg(x.kort, x.nyckel, null) as any).props);
          return bygg(traktInfo, traktKortNyckel, traktKortVida, fler.length ? fler : undefined);
        })()}
    </>
  );
}
