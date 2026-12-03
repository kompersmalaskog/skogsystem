import { describe, it, expect } from 'vitest';
import { tidskravDokument, kravManad } from './a4';
import type { Tidskrav } from './tidskrav';

const IDAG = '2026-12-03';
const k = (p: Partial<Tidskrav>): Tidskrav => ({ id: 'k', objekt_id: null, markagare: null, plats_text: null, lat: null, lng: null, vad: 'gallring', nar_typ: 'manad', datum: '2026-12-01', anteckning: null, skapad_av: null, skapad_at: '2026-12-01T00:00:00Z', klar_at: null, ...p });
const TRAKT: Record<string, { namn: string; typ: string; status: string; fas?: string }> = {
  b: { namn: 'Bondeskog', typ: 'gallring', status: 'planerad' },
  l: { namn: 'Lidhem', typ: 'slutavverkning', status: 'planerad' },
  s: { namn: 'Skälviken', typ: 'slutavverkning', status: 'avslutat' },
};
const dok = (krav: Tidskrav[]) => tidskravDokument({
  krav, idag: IDAG,
  trakt: (id) => TRAKT[id] ?? null, traktNamn: (id) => TRAKT[id]?.namn ?? null,
  maskin: (id) => (id === 'b' ? 'Giant · som nr 2' : null),
});

describe('A4: lovat markägarna', () => {
  const KRAV = [
    k({ id: '1', objekt_id: 'b', markagare: 'Anna Berg', vad: 'gallring', nar_typ: 'manad', datum: '2026-12-01' }),
    k({ id: '2', markagare: 'Sven Ek', plats_text: 'Bjällerhult', vad: 'grot', nar_typ: 'senast', datum: '2026-12-02', anteckning: 'ska plantera v. 14' }),
    k({ id: '3', objekt_id: 'l', vad: 'slutavverkning', nar_typ: 'senast', datum: '2027-02-15' }),
    k({ id: '4', objekt_id: 'l', vad: 'slutavverkning', nar_typ: 'tidigast', datum: '2027-01-10' }),
    k({ id: '5', objekt_id: 's', vad: 'slutavverkning', nar_typ: 'senast', datum: '2026-12-20' }),        // klar — inte med
    k({ id: '6', objekt_id: 'b', vad: 'gallring', nar_typ: 'senast', datum: '2027-03-01', klar_at: '2026-12-01T00:00:00Z' }), // avbockad — inte med
  ];
  it('kategori → månad, i appens ordning; klara och avbockade är inte med', () => {
    expect(dok(KRAV).sektioner.map((s) => [s.rubrik, s.rader.map((r) => r.titel)])).toEqual([
      ['Slutavverkning · Januari 2027', ['Lidhem']],
      ['Slutavverkning · Februari 2027', ['Lidhem']],
      ['Gallring · December', ['Bondeskog']],
      ['GROT · December', ['Sven Ek · Bjällerhult']],
    ]);
  });
  it('svaret överst räknar löften, över tiden och det som närmar sig', () => {
    const d = dok(KRAV);
    expect(d.svar).toBe('4 löften · 1 över tiden · 1 närmar sig');
    expect(d.svarTon).toBe('brist');
    expect(d.titel).toBe('Lovat markägarna');
    expect(d.fakta).toEqual([{ etikett: 'Datum', varde: '3 december 2026' }]);
  });
  it('raden: kalenderns ord, markägaren, vem som har trakten, anteckningen', () => {
    const d = dok(KRAV);
    const bonde = d.sektioner[2].rader[0];
    expect(bonde).toEqual({ titel: 'Bondeskog', status: 'Inte påbörjat · 28 dagar kvar', ton: 'brist', text: 'Hela december · Anna Berg\nGiant · som nr 2' });
    const sven = d.sektioner[3].rader[0];
    expect(sven.status).toBe('Tiden gick ut 2 dec');
    expect(sven.text).toBe('Senast 2 dec\nIngen trakt än\n"ska plantera v. 14"');
    expect(d.sektioner[1].rader[0].text).toContain('Ingen maskin');
  });
  it('tiden gått först inom en månad', () => {
    const d = dok([
      k({ id: 'a', objekt_id: 'b', vad: 'gallring', nar_typ: 'senast', datum: '2026-12-20' }),
      k({ id: 'b', markagare: 'Ö', vad: 'gallring', nar_typ: 'senast', datum: '2026-12-02' }),
    ]);
    expect(d.sektioner[0].rader.map((r) => r.status)).toEqual(['Tiden gick ut 2 dec', 'Inte påbörjat']);
  });
  it('inga löften kvar: säger det', () => {
    expect(dok([]).svar).toBe('Inga löften kvar att hålla');
    expect(dok([]).sektioner).toEqual([]);
  });
  it('månaden ett krav hör till: sista dagen, tidigast på sin dag', () => {
    expect(kravManad({ nar_typ: 'manad', datum: '2027-02-01' })).toBe('2027-02');
    expect(kravManad({ nar_typ: 'senast', datum: '2027-03-15' })).toBe('2027-03');
    expect(kravManad({ nar_typ: 'tidigast', datum: '2027-04-01' })).toBe('2027-04');
  });
  it('blir en riktig PDF på en sida', async () => {
    const { skapaArbetsmiljoPdf } = await import('@/lib/arbetsmiljo/pdf');
    const { PDFDocument } = await import('pdf-lib');
    const pdf = await skapaArbetsmiljoPdf(dok(KRAV));
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(1);
  });
});
