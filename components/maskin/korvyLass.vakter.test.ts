// Steg 3C (uppdelningen av components/planering/PlannerKarna.tsx): skotarlägets lass-UI bor i components/maskin/KorvyLass.tsx.
// Bara flytt — sidan äger allt tillstånd (useSkotarLass, useInstruktioner, gps, skotarKvarOppet/skotarFardigOppet) och skickar in det; komponenten har inget eget.
import { MASKIN_VY_KALLA } from '@/lib/testStod/maskinVyKalla';
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const las = (f: string) => fs.readFileSync(path.join(process.cwd(), f), 'utf8');
const sida = las('components/planering/PlannerKarna.tsx') + '\n' + MASKIN_VY_KALLA;
const lass = las('components/maskin/KorvyLass.tsx');

describe('KorvyLass — bara flytt', () => {
  it('sidan monterar lass-UI:t mellan morgonkortet och larmraderna, där blocket alltid legat i DOM', () => {
    const morgon = sida.indexOf('<SkotarMorgonKort');
    const lassPos = sida.indexOf('<KorvyLass');
    const overst = sida.indexOf('<KorvyKortOverst');
    expect(morgon).toBeGreaterThan(0);
    expect(lassPos).toBeGreaterThan(morgon);
    expect(overst).toBeGreaterThan(lassPos);
    expect(sida).toContain("from '@/components/maskin/KorvyLass'");
  });

  it('de flyttade delarna ritas inte längre direkt i sidan', () => {
    for (const t of ['<AvlaggForstaLasset', '<NyttAvlaggKort', '<LossaKnapp', '<AndraLassArk', '<KvarArk', '<FardigskotadKort']) {
      expect(sida, t).not.toContain(t);
      expect(lass, t).toContain(t);
    }
  });

  it('komponenten har inget eget tillstånd, ingen effekt och ingen databas', () => {
    expect(lass).not.toMatch(/\buse(State|Effect|Ref|Memo|Callback|Reducer)\s*\(/);
    expect(lass).not.toMatch(/supabase|fetch\(/);
  });
});
