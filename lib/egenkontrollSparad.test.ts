// Rundan utan täckning: nät först, kopian i telefonen bara när läsningen kastar, och bara de senaste objekten sparas.
import { describe, it, expect } from 'vitest';
import { medSparad, nyOrdning, sparadText, MAX_OBJEKT, type SparadLager } from './egenkontrollSparad';

function minne(): SparadLager & { m: Map<string, { data: unknown; sparad: number }> } {
  const m = new Map<string, { data: unknown; sparad: number }>();
  return {
    m,
    las: async (k) => m.get(k) ?? null,
    skriv: async (k, data, sparad) => { m.set(k, { data: structuredClone(data), sparad }); },
    rensaObjekt: async (id) => { for (const k of [...m.keys()]) if (k.startsWith(`${id}|`)) m.delete(k); },
  };
}

describe('medSparad', () => {
  it('nät först: svaret används och sparas, och sidan får veta att det är färskt', async () => {
    const l = minne();
    const r = await medSparad(l, 'ob1', 'runda', async () => ({ v: 1 }), () => 100);
    expect(r).toEqual({ data: { v: 1 }, sparad: null });
    expect(l.m.get('ob1|runda')).toEqual({ data: { v: 1 }, sparad: 100 });
  });

  it('kastar läsningen används kopian, och sidan får veta när den sparades', async () => {
    const l = minne();
    await medSparad(l, 'ob1', 'runda', async () => ({ v: 1 }), () => 100);
    const r = await medSparad(l, 'ob1', 'runda', async () => { throw new Error('Failed to fetch'); });
    expect(r).toEqual({ data: { v: 1 }, sparad: 100 });
  });

  it('ett svar går ALLTID före kopian — också ett tomt svar', async () => {
    const l = minne();
    await medSparad(l, 'ob1', 'noteringar', async () => [1, 2], () => 1);
    expect((await medSparad(l, 'ob1', 'noteringar', async () => [])).data).toEqual([]);
  });

  it('ingen kopia: det ursprungliga felet kastas (aldrig en tom vy som ser ut som "inget")', async () => {
    await expect(medSparad(minne(), 'ob1', 'runda', async () => { throw new Error('Objektet finns inte'); })).rejects.toThrow('Objektet finns inte');
  });

  it('utan lager (privat läge, inget IndexedDB) är det nät som gäller, som förut', async () => {
    expect(await medSparad(null, 'ob1', 'x', async () => 5)).toEqual({ data: 5, sparad: null });
    await expect(medSparad(null, 'ob1', 'x', async () => { throw new Error('nät'); })).rejects.toThrow('nät');
  });

  it('ett fel i lagret fäller aldrig läsningen', async () => {
    const trasigt: SparadLager = { las: async () => { throw new Error('x'); }, skriv: async () => { throw new Error('full'); }, rensaObjekt: async () => {} };
    expect((await medSparad(trasigt, 'ob1', 'x', async () => 5)).data).toBe(5);
    await expect(medSparad(trasigt, 'ob1', 'x', async () => { throw new Error('nät'); })).rejects.toThrow('nät');
  });

  it('olika objekt och olika namn blandas aldrig', async () => {
    const l = minne();
    await medSparad(l, 'ob1', 'runda', async () => 'a');
    await medSparad(l, 'ob2', 'runda', async () => 'b');
    await medSparad(l, 'ob1', 'kontext', async () => 'c');
    const fel = async () => { throw new Error('nät'); };
    expect((await medSparad(l, 'ob1', 'runda', fel)).data).toBe('a');
    expect((await medSparad(l, 'ob2', 'runda', fel)).data).toBe('b');
    expect((await medSparad(l, 'ob1', 'kontext', fel)).data).toBe('c');
  });
});

describe('bara de senaste objekten sparas', () => {
  it('ett öppnat objekt hamnar sist; det äldsta utöver taket ska bort', () => {
    const lista = Array.from({ length: MAX_OBJEKT }, (_, i) => `o${i}`);
    const r = nyOrdning(lista, 'ny');
    expect(r.ordning.length).toBe(MAX_OBJEKT);
    expect(r.ordning.at(-1)).toBe('ny');
    expect(r.bort).toEqual(['o0']);
  });
  it('att öppna ett som redan finns flyttar det sist och tar inte bort något', () => {
    expect(nyOrdning(['a', 'b', 'c'], 'a', 3)).toEqual({ ordning: ['b', 'c', 'a'], bort: [] });
  });
});

describe('texten', () => {
  it('säger att det inte är färskt, när kopian är från, och att det man gör sparas', () => {
    const nu = new Date(2026, 11, 9, 14, 0).getTime();
    expect(sparadText(new Date(2026, 11, 9, 9, 5).getTime(), nu)).toBe('Ingen täckning · visar rundan som den var 09:05. Det du gör sparas i telefonen.');
    expect(sparadText(new Date(2026, 11, 7, 16, 30).getTime(), nu)).toMatch(/som den var 7 dec\.? 16:30\./);
  });
});
