// @vitest-environment jsdom
// Kartans riktning i förarens körvy (Daniel/Elefanten 2026-12-01): Följ riktning (standard, som förut) eller Norr uppåt. Sparas per maskin.
import { describe, it, expect, beforeEach } from 'vitest';
import { hamtaKartlage, kartaBearing, kartlageNyckel, sparaKartlage, tolkaKartlage } from './korvyKartlage';
import { valjKorvyHeading } from './korvyHeading';

describe('lagring per maskin', () => {
  beforeEach(() => { localStorage.clear(); });
  it('standard är Följ riktning', () => { expect(hamtaKartlage('A130743')).toBe('folj'); });
  it('Norr uppåt gäller bara den maskin valet gjordes för och består', () => {
    sparaKartlage('A130743', 'norr');
    expect(hamtaKartlage('A130743')).toBe('norr');
    expect(hamtaKartlage('A030353')).toBe('folj');
  });
  it('tillbaka till Följ riktning tar bort nyckeln', () => {
    sparaKartlage('A130743', 'norr');
    sparaKartlage('A130743', 'folj');
    expect(localStorage.getItem(kartlageNyckel('A130743'))).toBeNull();
  });
  it('trasigt värde ger standard', () => { for (const r of [null, undefined, '', 'syd', 'NORR', '1']) expect(tolkaKartlage(r as any)).toBe('folj'); });
});

describe('kartans riktning', () => {
  it('Följ riktning är exakt som förut: roterar kartan får den den vridna riktningen, annars 0', () => {
    expect(kartaBearing('folj', true, 137)).toBe(137);
    expect(kartaBearing('folj', false, 137)).toBe(0);
  });
  it('Norr uppåt vrids aldrig, oavsett riktning och rotationsläge', () => {
    for (const h of [0, 45, 137, 270, 359.9]) for (const r of [true, false]) expect(kartaBearing('norr', r, h)).toBe(0);
  });
  it('maskinens pil får kursen i båda lägena (maskinläget: GPS-kursen styr, aldrig kompassen)', () => {
    expect(valjKorvyHeading({ serialAktiv: true, kompassAktiv: true, gpsKurs: 212, deviceHeading: 40 })).toBe(212);
    expect(valjKorvyHeading({ serialAktiv: true, kompassAktiv: false, gpsKurs: 212, deviceHeading: 40 })).toBe(212);
  });
});
