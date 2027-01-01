// Steg 3B (uppdelningen av components/planering/PlannerKarna.tsx): Produktion-arket och Massa-arket bor i components/maskin/KorvyArk.tsx.
// Bara flytt — sidan äger allt tillstånd (useSkotarLass, useProduktionSiffror, useMassaLangd, omradeNu) och skickar in det; komponenterna har inget eget.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const las = (f: string) => fs.readFileSync(path.join(process.cwd(), f), 'utf8');
const sida = las('components/planering/PlannerKarna.tsx');
const ark = las('components/maskin/KorvyArk.tsx');

describe('KorvyArk — bara flytt', () => {
  it('sidan monterar arken mellan de två kortdelarna, i den ordning de alltid legat i DOM', () => {
    const overst = sida.indexOf('<KorvyKortOverst');
    const prod = sida.indexOf('<KorvyProduktionArk');
    const massa = sida.indexOf('<KorvyMassaArk');
    const stapel = sida.indexOf('<KorvyKortStapel');
    expect(overst).toBeGreaterThan(0);
    expect(prod).toBeGreaterThan(overst);
    expect(massa).toBeGreaterThan(prod);
    expect(stapel).toBeGreaterThan(massa);
    expect(sida).toContain("from '@/components/maskin/KorvyArk'");
  });

  it('de flyttade arken ritas inte längre direkt i sidan', () => {
    for (const t of ['<Produktion ', '<MassaArk ']) {
      expect(sida, t).not.toContain(t);
      expect(ark, t).toContain(t);
    }
  });

  it('komponenterna har inget eget tillstånd, ingen effekt och ingen databas', () => {
    expect(ark).not.toMatch(/\buse(State|Effect|Ref|Memo|Callback|Reducer)\s*\(/);
    expect(ark).not.toMatch(/supabase|fetch\(/);
  });
});
