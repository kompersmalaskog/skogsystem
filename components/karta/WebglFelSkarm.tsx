'use client'
/**
 * Skärmen när kartans grafik (WebGL) inte fungerar. Ligger över kartan, säger vad man ska göra och har EN knapp.
 * En webbsida kan inte starta om webbläsaren — knappen laddar om sidan, och texten säger att webbläsaren ska stängas helt om det inte hjälper.
 */
import { AVSTAND, FARG, FONT, KNAPP, RADIE, TYP } from '@/lib/design/tokens'
import { webglSkarmText, type WebglOrsak } from '@/lib/karta/webglFel'

export default function WebglFelSkarm({ orsak, onLaddaOm }: { orsak: WebglOrsak; onLaddaOm: () => void }) {
  const t = webglSkarmText(orsak)
  return (
    <div
      role="alert"
      data-testid="webgl-fel"
      style={{
        position: 'absolute', inset: 0, zIndex: 10, background: FARG.bg, color: FARG.text, fontFamily: FONT,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: AVSTAND.l,
      }}
    >
      <div style={{ width: '100%', maxWidth: 360, background: FARG.kort, borderRadius: RADIE.kort, padding: AVSTAND.xl, textAlign: 'center' }}>
        <div style={{ ...TYP.rubrik }}>{t.rubrik}</div>
        <div style={{ ...TYP.meta, color: FARG.text2, margin: `${AVSTAND.s}px 0 ${AVSTAND.l}px` }}>{t.text}</div>
        <button type="button" onClick={onLaddaOm} style={{ ...KNAPP.primar }}>{t.knapp}</button>
      </div>
    </div>
  )
}
