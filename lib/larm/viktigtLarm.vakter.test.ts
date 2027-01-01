// Sidan MÅSTE skicka Viktigt-raderna och minifönstrets läge till larmet — annars larmar inget Viktigt och larm_visat tappar om larmet syntes (en vakt i sidans egen kod, som resten av kopplingarna).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sida = readFileSync('components/planering/PlannerKarna.tsx', 'utf8');
const larmAnrop = sida.slice(sida.indexOf('const larm = useKorvyLarm({'), sida.indexOf('const larm = useKorvyLarm({') + 2600);

describe('page.tsx → useKorvyLarm', () => {
  it('Viktigt-raderna per nyckel skickas till larmet', () => { expect(larmAnrop).toMatch(/viktigt: viktigtNu,/); });
  it('minifönstrets läge skickas (så larm_visat kan spara om larmet syntes)', () => { expect(larmAnrop).toMatch(/synlighet: \(\) => \(\{ miniOppen: miniFonsterOppetRef\.current, kartaIMini: miniOppenRef\.current \}\)/); });
  it('den gamla separata minifönster-raden för Viktigt är borta (ett enda sätt att visa Viktigt vid närmande)', () => {
    expect(sida).not.toContain('MiniViktigt');
    expect(sida).not.toMatch(/viktigtRad/);
  });
});
