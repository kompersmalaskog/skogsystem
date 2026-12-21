'use client';

// /notiser/katalog — varje sorts notis appen skickar: vad den heter, vem som får den och när. Bara admin. Bara text;
// katalogen styr inget utskick (lib/notiser/katalog.ts).

import Link from 'next/link';
import Sektion from '@/components/design/Sektion';
import Ikon from '@/components/design/Ikon';
import { AVSTAND, FARG, FONT, IKON, KOLUMN_CSS, RAD, ROT_MIN_HOJD, TRAFFYTA, TYP, designCss, kolumnRot } from '@/lib/design/tokens';
import { KATALOG, katalogGrupper } from '@/lib/notiser/katalog';

export default function NotisKatalog() {
  const grupper = katalogGrupper();
  return (
    <div style={{ minHeight: ROT_MIN_HOJD, ...kolumnRot('smal'), background: FARG.bg, color: FARG.text, fontFamily: FONT, WebkitFontSmoothing: 'antialiased', padding: `${AVSTAND.l}px ${AVSTAND.sidmarginal}px ${AVSTAND.xxl}px`, boxSizing: 'border-box' }}>
      <style>{designCss + KOLUMN_CSS}</style>
      <Link href="/notiser" style={{ display: 'inline-flex', alignItems: 'center', minHeight: TRAFFYTA.min, color: FARG.bla, textDecoration: 'none', ...TYP.text }}>
        <Ikon namn="chevron_left" storlek={IKON.text} farg={FARG.bla} /> Notiser
      </Link>
      <h1 style={{ ...TYP.titel, margin: `${AVSTAND.s}px 0 0` }}>{KATALOG.length} sorters notiser</h1>
      <p style={{ ...TYP.meta, color: FARG.text2, margin: `${AVSTAND.xs}px 0 ${AVSTAND.xl}px` }}>Vad appen skickar, till vem och när</p>
      {grupper.map(g => (
        <Sektion key={g.omrade} rubrik={g.omrade}>
          {g.poster.map((p, i) => (
            <div key={p.typ} data-katalog={p.typ} style={{ ...RAD, alignItems: 'flex-start', borderBottom: i === g.poster.length - 1 ? 'none' : RAD.borderBottom }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ ...TYP.listtitel, overflowWrap: 'anywhere' }}>{p.namn}</div>
                <div style={{ ...TYP.meta, color: FARG.text2, marginTop: AVSTAND.xs }}>{p.vem}</div>
                <div style={{ ...TYP.meta, color: FARG.text2 }}>{p.nar}{p.inteILista ? ' · syns bara i maskinen' : ''}</div>
              </div>
            </div>
          ))}
        </Sektion>
      ))}
    </div>
  );
}
