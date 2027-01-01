// Steg 3A (uppdelningen av components/planering/PlannerKarna.tsx): körvyns kortstapel bor i components/maskin/KorvyKort.tsx.
// Bara flytt — sidan äger allt tillstånd och skickar in det; komponenterna har inget eget.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const las = (f: string) => fs.readFileSync(path.join(process.cwd(), f), 'utf8');
const sida = las('components/planering/PlannerKarna.tsx');
const kort = las('components/maskin/KorvyKort.tsx');

describe('KorvyKort — bara flytt', () => {
  it('sidan monterar de två delarna, i den ordning korten alltid legat i DOM', () => {
    const a = sida.indexOf('<KorvyKortOverst');
    const b = sida.indexOf('<KorvyKortStapel');
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(sida).toContain("from '@/components/maskin/KorvyKort'");
  });

  it('de flyttade korten ritas inte längre direkt i sidan', () => {
    for (const t of ['<LarmKortVy', '<BesokKortHytt', '<RiskKortHytt', '<VaderKortHytt', '<InstruktionKortVy', '<YtaPaminnelseVy', '<PassageRad', '<GrindKortVy', '<LarmKontrollKort', '<FastighetsgransKortVy', '<NyttFranRad', '<VidaSaknasRad', '<HyttNotisTillat']) {
      expect(sida, t).not.toContain(t);
      expect(kort, t).toContain(t);
    }
  });

  it('komponenterna har inget eget tillstånd, ingen effekt och ingen databas', () => {
    expect(kort).not.toMatch(/\buse(State|Effect|Ref|Memo|Callback|Reducer)\s*\(/);
    expect(kort).not.toMatch(/supabase|fetch\(/);
  });
});
