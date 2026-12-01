// Skördardata till markägaren (Martin 2026-12-01: "dom ska inte kunna kolla vår produktion").
//
// HPR-filen är markägarens virke — trädslag, diameter, varje stock, sortiment och var stammen stod —
// men den bär också vår produktion: klockslaget på varje stam (stammar per timme, raster, stillestånd)
// och vem som körde. Den här funktionen tar bort det och lämnar resten orört, så att filen går att
// öppna i vanliga HPR-läsare.
//
// Regler (ren funktion, ingen läsning):
//  1. Varje element vars namn börjar på "Operator" tas bort helt (förare, inloggningar, skift).
//  2. Varje element vars namn slutar på "Date" eller "Time" får avverkningens SISTA dag kl 00:00.
//     Standarden kräver t.ex. HarvestDate, så elementen ligger kvar men säger samma sak överallt.
//  3. Varje tidpunkt någon annanstans i filen (text eller attribut) får samma värde.
//  3b. Datum utan klockslag får också slutdagen.
//  4. Element vars namn slutar på "Duration" tas bort.
//  4b. Vem som ändrat något i maskinen (attribut eller element med "Author" i namnet, t.ex.
//      modificationAuthor="Stefan Karlsson" på sortimentsinställningarna) blir "unknown".
//  5. En kommentar överst säger vad som ändrats — ingen ska tro att tiderna är riktiga.
// Efteråt kontrolleras filen: finns det kvar en tidpunkt med klockslag, eller en förare, kastas ett
// fel. Hellre ingen fil än en fil som visar produktionen.

const TIDPUNKT = /(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?/g;
const DATUM = /\d{4}-\d{2}-\d{2}/;

export type RensadHpr = { xml: string; slutdag: string; bortOperator: number; bortTid: number };

/** Sista dagen i filen (YYYY-MM-DD), ur stammarnas tidpunkter. null om filen saknar tidpunkter. */
export function sistaDag(xml: string): string | null {
  let max: string | null = null;
  for (const m of xml.matchAll(TIDPUNKT)) if (!max || m[1] > max) max = m[1];
  return max;
}

/**
 * `slutdag` ges när avverkningen ligger i flera filer (Ponssen delar en stor avverkning): då ska alla
 * delarna få SAMMA dag — den sista i hela avverkningen, inte varje fils egen.
 */
export function rensaHpr(xml: string, slutdagForAlla?: string): RensadHpr {
  const slutdag = slutdagForAlla ?? sistaDag(xml);
  if (!slutdag) throw new Error('Filen har inga tidpunkter — kan inte avgöra avverkningens slutdag.');
  // Standardens versionsdatum (versionDate="…") är inte vår produktion och lämnas orört.
  const versioner: string[] = [];
  xml = xml.replace(/\bversionDate="([^"]*)"/g, (_m, v: string) => `versionDate="@@VERSIONDATE${versioner.push(v) - 1}@@"`);
  const fast = (offset?: string) => `${slutdag}T00:00:00${offset ?? ''}`;

  let bortOperator = 0;
  let bortTid = 0;
  // 1 + 4. Element som tas bort helt. Namnet får ha prefix (sf:OperatorKey). Samma namn nästlas inte.
  let ut = xml.replace(
    /<((?:[\w.-]+:)?)((?:Operator[\w.-]*)|(?:[\w.-]*Duration))\b[^>]*?(?:\/>|>[\s\S]*?<\/\1\2\s*>)/g,
    () => { bortOperator++; return ''; },
  );
  // 4b. Personnamn i Author-fält (attribut och element).
  ut = ut.replace(/\b([\w.-]*Author[\w.-]*)="[^"]*"/gi, (_m, a: string) => `${a}="unknown"`);
  ut = ut.replace(
    /<((?:[\w.-]+:)?)([\w.-]*Author[\w.-]*)(\b[^>]*)>[^<]*<\/\1\2\s*>/gi,
    (_m, p: string, namn: string, attr: string) => `<${p}${namn}${attr}>unknown</${p}${namn}>`,
  );
  // 2. Element som slutar på Date/Time: hela innehållet blir slutdagen.
  ut = ut.replace(
    /<((?:[\w.-]+:)?)([\w.-]*(?:Date|Time))(\b[^>]*)>([^<]*)<\/\1\2\s*>/g,
    (_m, p: string, namn: string, attr: string, varde: string) => {
      bortTid++;
      const off = /(Z|[+-]\d{2}:?\d{2})\s*$/.exec(varde)?.[1];
      const nytt = DATUM.test(varde) && !/\d{2}:\d{2}/.test(varde) ? slutdag : fast(off);
      return `<${p}${namn}${attr}>${nytt}</${p}${namn}>`;
    },
  );
  // 3. Övriga tidpunkter (attribut, fritext).
  ut = ut.replace(TIDPUNKT, (m, _d, _h, _mi, off?: string) => {
    const nytt = fast(off);
    if (m !== nytt) bortTid++;
    return nytt;
  });

  // 3b. Datum utan klockslag (t.ex. en dag per stam) — samma dag överallt.
  ut = ut.replace(/\b\d{4}-\d{2}-\d{2}\b/g, d => { if (d !== slutdag) bortTid++; return slutdag; });

  // 5. Kommentar efter XML-deklarationen.
  const kommentar = `<!-- Skördardata från Kompersmåla Skog. Förare och tidpunkter är borttagna: alla tider är satta till ${slutdag}. Virket (stammar, stockar, sortiment, positioner) är orört. -->`;
  ut = /^\s*<\?xml[^>]*\?>/.test(ut)
    ? ut.replace(/^(\s*<\?xml[^>]*\?>)/, `$1\n${kommentar}`)
    : `${kommentar}\n${ut}`;

  kontrollera(ut, slutdag);
  ut = ut.replace(/@@VERSIONDATE(\d+)@@/g, (_m, i: string) => versioner[Number(i)]);
  return { xml: ut, slutdag, bortOperator, bortTid };
}

/** Kastar om något som visar produktionen finns kvar. */
export function kontrollera(xml: string, slutdag: string): void {
  for (const m of xml.matchAll(TIDPUNKT)) {
    if (m[1] !== slutdag || m[2] !== '00' || m[3] !== '00') {
      throw new Error(`En tidpunkt finns kvar i filen (${m[0]}) — filen lämnas inte ut.`);
    }
  }
  for (const m of xml.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)) {
    if (m[0] !== slutdag) throw new Error(`Ett datum finns kvar i filen (${m[0]}) — filen lämnas inte ut.`);
  }
  if (/<(?:[\w.-]+:)?Operator/.test(xml)) throw new Error('Förare finns kvar i filen — filen lämnas inte ut.');
  for (const m of xml.matchAll(/\b[\w.-]*Author[\w.-]*="([^"]*)"|<(?:[\w.-]+:)?[\w.-]*Author[\w.-]*\b[^>]*>([^<]*)</gi)) {
    if ((m[1] ?? m[2] ?? '').trim() !== 'unknown') throw new Error('Ett namn finns kvar i filen — filen lämnas inte ut.');
  }
}
