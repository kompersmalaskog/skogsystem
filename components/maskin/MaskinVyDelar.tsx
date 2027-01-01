'use client'

// MaskinVy — JSX-delar som bara finns i maskinen (steg 4N-3b/c, bara flytt ur components/planering/PlannerKarna.tsx): skotarens morgonkort, körvyns prick-kort och GPS-källa-kortet i Inställningar.
// Ren JSX ordagrant ur sidan — inget eget tillstånd, ingen databas. Sidan äger allt och skickar in det som props; blocken är kvar på sina platser i DOM-ordningen.
import type React from 'react'
import { KorvyNertillList, AVBRYT_KNAPP } from '../planering/KorvyNertillList'
import { MorgonKortVy } from '../planering/skotar/VaderMorgon'
import { BAUDRATER, effektivBaud } from '../../lib/gpsBaud'
import type { BaudVal } from '../../lib/gpsBaud'
import { formateraFordrojning } from '../../lib/gpsKalla'
import { skaVisaInstallera } from '../../lib/installPrompt'
import { maskinAktiv, maskinModell } from '../../lib/karta/maskinHjalp'
import { markerNyckel } from '../../lib/kartkommentar'
import { kanDampas } from '../../lib/korvyKlar'
import { PRICK_NAMN } from '../../lib/miljokrav'

export interface SkotarMorgonKortProps {
  skotarKorvy: boolean
  skotarVader: any
}
export function SkotarMorgonKort({ skotarKorvy, skotarVader }: SkotarMorgonKortProps) {
  return (
    <>
      {skotarKorvy && skotarVader.kort && <MorgonKortVy kort={skotarVader.kort} onOk={skotarVader.stangKort} />}
    </>
  )
}

export interface PrickKortProps {
  dampaPa: boolean
  klaraSymboler: any
  korvyActive: boolean
  prickValt: any
  setPrickValt: (...a: any[]) => any
  smalSkarm: boolean
  taBortPrick: (...a: any[]) => any
  vaxlaKlarSymbol: (...a: any[]) => any
  viktigtNycklar: any
}
export function PrickKort({ dampaPa, klaraSymboler, korvyActive, prickValt, setPrickValt, smalSkarm, taBortPrick, vaxlaKlarSymbol, viktigtNycklar }: PrickKortProps) {
  return (
    <>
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
    </>
  )
}

export interface GpsKallaKortProps {
  arStandalone: boolean
  bytGpsBaud: (...a: any[]) => any
  dimMaskiner: any[]
  enhetMaskinId: string | null
  gpsBaudHittad: any
  gpsBaudVal: any
  gpsFixFarsk: boolean
  gpsFordrojdMs: any
  gpsKallaTyp: any
  installPromptFangad: boolean
  installeraApp: (...a: any[]) => any
  kopplaBortGpsPort: (...a: any[]) => any
  portFel: any
  provarBaud: any
  serialGpsAktiv: boolean
  valjEnhetMaskin: (...a: any[]) => any
  valjGpsPort: (...a: any[]) => any
  valjerPort: boolean
  webSerialStott: boolean
}
export function GpsKallaKort({ arStandalone, bytGpsBaud, dimMaskiner, enhetMaskinId, gpsBaudHittad, gpsBaudVal, gpsFixFarsk, gpsFordrojdMs, gpsKallaTyp, installPromptFangad, installeraApp, kopplaBortGpsPort, portFel, provarBaud, serialGpsAktiv, valjEnhetMaskin, valjGpsPort, valjerPort, webSerialStott }: GpsKallaKortProps) {
  return (
    <>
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
    </>
  )
}
