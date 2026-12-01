'use client';
// Markägarrapporten — så att ett barn förstår (Martin 2026-10-21). Varje del är en fråga i vanliga ord och svaret
// står först. All text och alla tal kommer ur byggRapportVy (lib/markagarrapport/vy.ts); här ritas bara.
//
// Bredd: rapporten är en container (container queries), så korten ligger i en kolumn på telefon, två bredvid varandra
// från 640 px rapportbredd (iPad, och iPad liggande med listan bredvid) och tre från 960 px (dator), med kartan över
// hela bredden under.
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { AVSTAND, FARG, KNAPP, KOLUMN, KORT, RADIE, TNUM, TYP } from '@/lib/design/tokens';
import Sektion from '@/components/design/Sektion';
import Rad from '@/components/design/Rad';
import Ikon from '@/components/design/Ikon';
import { tradslagFarg, TRADSLAG_STIL } from '@/lib/tradslag';
import type { RapportVy, Stapeldel, VyRad } from '@/lib/markagarrapport/vy';
import type { MarkagarRapport } from '@/lib/markagarrapport/types';
import SkogenKarta from './SkogenKarta';
import Flikkontroll from '@/components/design/Flikkontroll';
import { KART_LAGE_NAMN, kartLagen, kartText, type KartLage } from '@/lib/markagarrapport/karta';
import PdfForhandsvisning from '@/app/helikopter/_components/PdfForhandsvisning';

/** Rapportbredd där korten går från en till två och från två till tre kolumner. */
export const TVA_KOLUMNER_PX = 640;
export const TRE_KOLUMNER_PX = 960;

const css = `
.mr-rapport { container-type: inline-size; max-width: ${KOLUMN.bred + 2 * AVSTAND.sidmarginal}px; margin: 0 auto; box-sizing: border-box; padding: ${AVSTAND.xl}px ${AVSTAND.sidmarginal}px ${AVSTAND.xxl * 2}px; }
.mr-rutnat { display: grid; grid-template-columns: minmax(0, 1fr); column-gap: ${AVSTAND.xl}px; align-items: start; }
@container (min-width: ${TVA_KOLUMNER_PX}px) { .mr-rutnat { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@container (min-width: ${TRE_KOLUMNER_PX}px) { .mr-rutnat { grid-template-columns: repeat(3, minmax(0, 1fr)); } .mr-karta { grid-column: 1 / -1; } }
`;

export default function Rapport({ vy, stammar }: { vy: RapportVy; stammar: MarkagarRapport['karta']['stammar'] }) {
  const [pdfOppen, setPdfOppen] = useState(false);
  return (
    <div className="mr-rapport" data-rapport="">
      <style>{css}</style>

      <Link href="/admin/markagarrapport" className="mr-bara-smal"
        style={{ ...KNAPP.lank, textDecoration: 'none', marginBottom: AVSTAND.s, gap: AVSTAND.xs }}>
        <Ikon namn="chevron_left" farg={FARG.bla} />
        Alla rapporter
      </Link>

      <header style={{ marginBottom: AVSTAND.xxl }} data-svar="">
        {vy.mottagare && <p style={{ margin: 0, ...TYP.meta, color: FARG.text2 }} data-mottagare="">{vy.mottagare}</p>}
        <p style={{ margin: `${AVSTAND.xs}px 0 0`, ...TYP.text, color: FARG.text2 }}>{vy.huvud}</p>
        <p style={{ margin: `${AVSTAND.s}px 0 0`, ...TYP.tal }}>{vy.svar}</p>
        <p style={{ margin: `${AVSTAND.s}px 0 0`, ...TYP.text, ...TNUM }}>{vy.underSvar}</p>
        {/* Rapportens EN handling: PDF:en (förhandsvisning, sedan Dela → mejl, meddelande, spara). */}
        <button type="button" onClick={() => setPdfOppen(true)} data-pdf=""
          style={{ ...KNAPP.primar, display: 'inline-flex', width: 'auto', marginTop: AVSTAND.xl, gap: AVSTAND.s }}>
          <Ikon namn="ios_share" farg="inherit" />
          {vy.knapp}
        </button>
        {vy.innanSkicka.length > 0 && (
          <div style={{ marginTop: AVSTAND.l }} data-innan-skicka="">
            <p style={{ margin: 0, ...TYP.meta, color: FARG.text2 }}>Innan du skickar</p>
            {vy.innanSkicka.map(t => (
              <p key={t} style={{ margin: `${AVSTAND.xs}px 0 0`, ...TYP.text, display: 'flex', alignItems: 'center', gap: AVSTAND.s }}>
                <Prick farg={FARG.orange} />{t}
              </p>
            ))}
          </div>
        )}
      </header>

      <div className="mr-rutnat">
        {vy.virket && (
          <Sektion rubrik="Vad blev virket?" not={vy.virket.not} inset>
            <Stapel delar={vy.virket.stapel} etikett={vy.virket.rader.map(r => `${r.namn} ${r.hoger}`).join(', ')} />
            <Rader rader={vy.virket.rader} />
            {vy.virket.fakta.length > 0 && (
              <div style={{ borderTop: `1px solid ${FARG.linje}`, padding: `${AVSTAND.m}px 0` }} data-virke-fakta="">
                {vy.virket.fakta.map(t => <p key={t} style={{ margin: `${AVSTAND.xs}px 0`, ...TYP.text }}>{t}</p>)}
              </div>
            )}
          </Sektion>
        )}

        {vy.trad && (
          <Sektion rubrik="Vilka träd växte här?" inset>
            <Stapel delar={vy.trad.stapel} etikett={vy.trad.rader.map(r => `${r.namn} ${r.hoger}`).join(', ')} />
            <Rader rader={vy.trad.rader} />
          </Sektion>
        )}

        {vy.grovlek && (
          <Sektion rubrik="Hur grova var träden?" not={vy.grovlek.not} inset>
            <div style={{ padding: `${AVSTAND.m}px 0` }} data-grovlek="">
              {vy.grovlek.rader.map(r => (
                <div key={r.nyckel} style={{ display: 'grid', gridTemplateColumns: '7.5em 1fr auto', alignItems: 'center', gap: AVSTAND.m, minHeight: 32 }}>
                  <span style={{ ...TYP.meta, color: FARG.text2 }}>{r.namn}</span>
                  <span style={{ height: AVSTAND.m, borderRadius: RADIE.stapel, background: FARG.text2, width: `${Math.max(2, r.andel * 100)}%` }} />
                  <span style={{ ...TYP.meta, ...TNUM }}>{r.hoger}</span>
                </div>
              ))}
            </div>
          </Sektion>
        )}

        {vy.granar && (
          <Sektion rubrik="Var granarna friska?" inset>
            <div style={{ padding: `${AVSTAND.l}px 0` }} data-granar="">
              {vy.granar.bild && <Granar friska={vy.granar.bild.friska} rotade={vy.granar.bild.rotade} />}
              <p style={{ margin: vy.granar.bild ? `${AVSTAND.l}px 0 0` : 0, ...TYP.rubrik }}>{vy.granar.rubrik}</p>
              {vy.granar.text && <p style={{ margin: `${AVSTAND.xs}px 0 0`, ...TYP.text, color: FARG.text2 }}>{vy.granar.text}</p>}
              {vy.granar.avkap && <p style={{ margin: `${AVSTAND.m}px 0 0`, ...TYP.text }}>{vy.granar.avkap}</p>}
            </div>
          </Sektion>
        )}

        {vy.nar && (
          <Sektion rubrik="När avverkades skogen?" inset>
            <Rader rader={vy.nar.rader} />
          </Sektion>
        )}

        {vy.matning && (
          <Sektion rubrik="Mättes virket rätt?" inset>
            <Rader rader={vy.matning.rader} />
          </Sektion>
        )}

        {vy.hansyn && (
          <Sektion rubrik="Vad sparades i skogen?" inset>
            <Rader rader={vy.hansyn.rader} />
            {vy.hansyn.foton.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: AVSTAND.s, padding: `${AVSTAND.s}px 0 ${AVSTAND.m}px` }} data-hansyn-foton="">
                {vy.hansyn.foton.map(f => (
                  <figure key={f.url} style={{ margin: 0 }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={f.url} alt={f.text} style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: RADIE.kort, display: 'block' }} />
                    <figcaption style={{ marginTop: AVSTAND.xs, ...TYP.meta, color: FARG.text2 }}>{f.text}</figcaption>
                  </figure>
                ))}
              </div>
            )}
          </Sektion>
        )}

        {vy.kontakt && (
          <Sektion rubrik="Frågor?" inset>
            <Rader rader={vy.kontakt.rader} />
          </Sektion>
        )}

        <div className="mr-karta">
          <Sektion rubrik="Här växte träden" kort={false} inset>
            {stammar.length > 0 ? (
              <Karta stammar={stammar} etiketter={vy.kartEtiketter} />
            ) : (
              <div style={{ ...KORT }}><p style={{ margin: 0, ...TYP.text, color: FARG.text2 }}>Träden har inga positioner, så kartan kan inte ritas.</p></div>
            )}
          </Sektion>
        </div>
      </div>

      {pdfOppen && (
        <PdfForhandsvisning
          skapa={async () => {
            const [{ skapaMarkagarPdf }, { hamtaFlygfoto, hamtaBild }] = await Promise.all([
              import('@/lib/markagarrapport/pdf'), import('@/lib/markagarrapport/flygfoto'),
            ]);
            return skapaMarkagarPdf(vy, stammar, undefined, hamtaFlygfoto, hamtaBild);
          }}
          filnamn={vy.filnamn}
          titel={`Markägarrapport ${vy.namn}`}
          onStang={() => setPdfOppen(false)}
        />
      )}
    </div>
  );
}

function Prick({ farg, kontur }: { farg: string; kontur?: string | null }) {
  return (
    <span aria-hidden="true" style={{
      display: 'inline-block', width: AVSTAND.m, height: AVSTAND.m, borderRadius: RADIE.cirkel, background: farg, flexShrink: 0,
      boxShadow: kontur ? `0 0 0 1px ${kontur}` : `0 0 0 1px ${FARG.linje}`,
    }} />
  );
}

function Rader({ rader, utanPrick }: { rader: VyRad[]; utanPrick?: boolean }) {
  return (
    <>
      {rader.map((r, i) => (
        <Rad
          key={r.nyckel}
          titel={utanPrick || !r.farg ? r.namn : (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: AVSTAND.m }}>
              <Prick farg={r.farg} kontur={r.kontur} />{r.namn}
            </span>
          )}
          under={r.under && (utanPrick || !r.farg ? r.under : <span style={{ paddingLeft: AVSTAND.m + AVSTAND.m }}>{r.under}</span>)}
          hoger={r.hoger}
          hogerUnder={r.hogerUnder}
          sista={i === rader.length - 1}
        />
      ))}
    </>
  );
}

/** En stapel som visar delarna av en helhet. Färgen bär aldrig ensam: raderna under har ordet och talet. */
function Stapel({ delar, etikett }: { delar: Stapeldel[]; etikett: string }) {
  return (
    <div role="img" aria-label={etikett}
      style={{ display: 'flex', gap: AVSTAND.xs, height: AVSTAND.l, borderRadius: RADIE.stapel, overflow: 'hidden', margin: `${AVSTAND.l}px 0 ${AVSTAND.xs}px`, outline: `1px solid ${FARG.linje}` }}>
      {delar.map(d => <div key={d.nyckel} style={{ flex: `${d.andel} 1 0`, minWidth: AVSTAND.xs, background: d.farg }} />)}
    </div>
  );
}

/** Små granar: de friska i granens färg, de rötade grå med orange stam (röta sitter i roten). */
function Granar({ friska, rotade }: { friska: number; rotade: number }) {
  const gran = tradslagFarg('Gran');
  const lista = [...Array(friska).fill(false), ...Array(rotade).fill(true)] as boolean[];
  return (
    <div role="img" aria-label={`${friska} friska granar och ${rotade} med röta`} style={{ display: 'flex', flexWrap: 'wrap', gap: AVSTAND.s }}>
      {lista.map((rotad, i) => (
        <svg key={i} width="32" height="42" viewBox="0 0 40 52" aria-hidden="true">
          <path d="M20 2 7 22h7L4 38h32l-10-16h7z" fill={rotad ? FARG.text3 : gran} />
          <rect x="17" y="38" width="6" height="12" rx="1" fill={rotad ? FARG.orange : FARG.text2} />
        </svg>
      ))}
    </div>
  );
}

/** Kartan med EN fråga åt gången: var rötan satt (förvalt när det finns röta), eller trädslagen. */
function Karta({ stammar, etiketter }: { stammar: MarkagarRapport['karta']['stammar']; etiketter: RapportVy['kartEtiketter'] }) {
  const lagen = kartLagen(stammar);
  const [lage, setLage] = useState<KartLage>(lagen[0]);
  return (
    <>
      {lagen.length > 1 && (
        <div style={{ marginBottom: AVSTAND.s }}>
          <Flikkontroll flikar={lagen.map(l => [l, KART_LAGE_NAMN[l]] as const)} aktiv={lage} onVal={setLage} />
        </div>
      )}
      <p style={{ margin: `0 ${AVSTAND.xs}px ${AVSTAND.s}px`, ...TYP.meta, color: FARG.text2 }} data-karta-text="">{kartText(lage, stammar)}</p>
      <SkogenKarta stammar={stammar} lage={lage} etiketter={etiketter} />
      <Teckenforklaring lage={lage} />
    </>
  );
}

function Teckenforklaring({ lage }: { lage: KartLage }) {
  const del = (farg: string, text: string, kontur?: string | null): ReactNode => (
    <span key={text} style={{ display: 'inline-flex', alignItems: 'center', gap: AVSTAND.xs }}><Prick farg={farg} kontur={kontur} />{text}</span>
  );
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: `${AVSTAND.s}px ${AVSTAND.l}px`, margin: `${AVSTAND.s}px ${AVSTAND.xs}px 0`, ...TYP.meta, color: FARG.text2 }}>
      {lage === 'rota'
        ? [del(FARG.rod, 'Gran med röta'), del(FARG.text, 'Friskt träd')]
        : [del(tradslagFarg('Gran'), 'Gran'), del(tradslagFarg('Tall'), 'Tall'), del(TRADSLAG_STIL['Björk'].fyll, 'Björk', TRADSLAG_STIL['Björk'].kontur), del(TRADSLAG_STIL['Övrigt löv'].fyll, 'Annat löv')]}
    </div>
  );
}
