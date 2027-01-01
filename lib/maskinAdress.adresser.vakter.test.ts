// Vakten för ADRESSERNA till kartvyn: varje ställe i appen som skriver en bokstavlig '/planering…' är granskat — och granskningen
// är den här listan. Kommer en ny '/planering'-adress in (ny notis, ny länk, ny omdirigering) faller testet tills någon sagt
// vad som händer med den på en maskinenhet. Annars blir det osynligt att en enhet med vald maskin landar fel (steg 1 av
// uppdelningen: maskinen bor på /maskin, planeraren på /planering, lib/maskinAdress).
//
// Två saker avgörs per adress:
//   'vakt'      — adressen kan öppnas på en maskinenhet; layouten under /planering (components/maskin/SidaVakt) skickar den till
//                 /maskin med query och hash orörda. Beviset: beteendetestet nedan.
//   'planerare' — adressen skrivs bara till en planerares enhet (push till admin, länk i planerarens egna vyer) eller är en
//                 plats som aldrig sker med en vald maskin (testläget släpper maskinen först).
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beslutaSida, maskinAdress, MASKIN_SIDA } from '@/lib/maskinAdress';
import { ejSettUrl } from '@/lib/besok/ejsett';
import { besokNotisUrl } from '@/lib/besok/paminnelse';
import { VYER } from '@/lib/vyer';

type Hur = 'vakt' | 'planerare';
const GRANSKAT: Record<string, { antal: number; hur: Hur; varfor: string }> = {
  'app/karta-ritad/page.tsx': { antal: 2, hur: 'vakt', varfor: 'provsida, "Till planeringen"-länken' },
  'app/oversikt/GrotObjektArk.tsx': { antal: 1, hur: 'vakt', varfor: 'Översikten öppnar trakten (?valt=)' },
  'app/oversikt/MinPlan.tsx': { antal: 1, hur: 'vakt', varfor: 'förarens plan i Översikten öppnar trakten (?objekt=&fran=oversikt&plan=)' },
  'app/oversikt/page.tsx': { antal: 1, hur: 'vakt', varfor: 'Översikten öppnar trakten (?valt=)' },
  'components/planering/PlannerKarna.tsx': { antal: 2, hur: 'vakt', varfor: 'testlägets Avsluta och "Välj maskin" (enhetens maskin är släppt först)' },
  'app/starta-jobb/page.tsx': { antal: 2, hur: 'vakt', varfor: 'Starta jobb: "Planera på kartan" och efter skapat jobb' },
  'lib/besok/ejsett.ts': { antal: 1, hur: 'planerare', varfor: 'push till admin: maskinen har inte sett besöket' },
  'lib/besok/paminnelse.ts': { antal: 1, hur: 'planerare', varfor: 'push till admin: skicka besökslänken' },
  'lib/larmKontrollNotis.ts': { antal: 1, hur: 'planerare', varfor: 'push till admin: ambulansen kommer inte fram' },
  'lib/maskinAdress.ts': { antal: 1, hur: 'vakt', varfor: 'konstanten PLANERING_SIDA' },
  'lib/maskinkonto/upplast.ts': { antal: 2, hur: 'vakt', varfor: 'arKartSokvag: båda sidorna räknas som kartvyn' },
  'lib/vyer.ts': { antal: 2, hur: 'vakt', varfor: 'startsidans kort Planering och Inställningar (maskinlådan fångar dem själv, annars vakten)' },
  'components/TopBar.tsx': { antal: 2, hur: 'vakt', varfor: 'sidtitel och "ingen toppbar" gäller båda sidorna' },
  'components/startsida/MaskinMeny.tsx': { antal: 1, hur: 'vakt', varfor: 'maskinlådan fångar länkar till båda sidorna' },
  'next.config.js': { antal: 1, hur: 'vakt', varfor: '/planner → /planering (gammalt bokmärke)' },
};

const BOKSTAVLIG = /\/planering(?=[?'"`#/]|\$)/g;
const SKIPPA = /(\.test\.|\.vakter\.|__fixtures__|node_modules|\.next)/;

function filer(rot: string, ut: string[] = []): string[] {
  for (const n of readdirSync(rot)) {
    const p = join(rot, n);
    if (SKIPPA.test(p)) continue;
    if (statSync(p).isDirectory()) filer(p, ut);
    else if (/\.(tsx?|jsx?|mjs)$/.test(n)) ut.push(p);
  }
  return ut;
}

/** Bokstavliga adresser, utan kommentarrader och utan importvägar (components/planering/… är kodmappar, inte adresser). */
function adresser(fil: string): number {
  const rader = readFileSync(fil, 'utf8').split('\n');
  let n = 0;
  for (const rad of rader) {
    const t = rad.trim();
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) continue;
    if (/^import\b|\bfrom\s+['"`]/.test(t)) continue;
    const utanKodvag = rad.replace(/(components|lib|app|@\/components|\.\.)\/planering\/?/g, '');
    n += (utanKodvag.match(BOKSTAVLIG) || []).length;
  }
  return n;
}

describe('adresser till kartvyn: allt är granskat', () => {
  const funna: Record<string, number> = {};
  for (const rot of ['app', 'lib', 'components', 'public']) {
    for (const f of filer(rot)) {
      const n = adresser(f);
      if (n) funna[f] = n;
    }
  }
  funna['next.config.js'] = adresser('next.config.js');
  if (!funna['next.config.js']) delete funna['next.config.js'];
  funna['middleware.ts'] = adresser('middleware.ts');
  if (!funna['middleware.ts']) delete funna['middleware.ts'];

  it('ingen ogranskad /planering-adress, och inga som försvunnit utan att listan rättats', () => {
    const forvantat = Object.fromEntries(Object.entries(GRANSKAT).map(([f, v]) => [f, v.antal]));
    expect(funna).toEqual(forvantat);
  });
});

describe('en maskinenhet som öppnar en /planering-adress hamnar på /maskin med allt kvar', () => {
  const exempel: string[] = [
    ejSettUrl('abc-123'),
    besokNotisUrl('abc-123'),
    '/planering?objekt=abc-123',
    '/planering?valt=abc-123',
    '/planering?objekt=abc-123&fran=oversikt&plan=R64428',
    '/planering?installningar=1',
    '/planering?valjmaskin=1',
    '/planering?maskinmeny=1',
    '/planering?objekt=abc-123#kommentar',
    ...VYER.filter((v) => v.href.startsWith('/planering')).map((v) => v.href),
  ];
  for (const url of exempel) {
    it(url, () => {
      const [utanHash, hash = ''] = url.split('#');
      const [sokvag, q = ''] = utanHash.split('?');
      const search = q ? `?${q}` : '';
      const maskin = beslutaSida({ sokvag, enhetMaskinId: 'R64428', som: null });
      expect(maskin).toEqual({ typ: 'till', sokvag: MASKIN_SIDA });
      // SidaVakt skriver `${sokvag}${search}${hash}`: samma som maskinAdress.
      expect(maskinAdress(search, hash ? `#${hash}` : '')).toBe(`${MASKIN_SIDA}${search}${hash ? `#${hash}` : ''}`);
      // …och en enhet utan maskin (planerare) stannar.
      expect(beslutaSida({ sokvag, enhetMaskinId: null, som: null })).toEqual({ typ: 'stanna' });
      // …och testläget (admin som maskin) rörs aldrig.
      expect(beslutaSida({ sokvag: MASKIN_SIDA, enhetMaskinId: 'R64428', som: 'R64428' })).toEqual({ typ: 'stanna' });
    });
  }
});
