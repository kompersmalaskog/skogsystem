// Fotoflödet: reglerna för arket och köns observationspost (observationen först, fotot väntar på raden).
import { describe, it, expect } from 'vitest';
import { fotoSparKrav, rensaFotoText, fotoBesvarar, FOTO_OMDOMEN, FOTO_TEXT_MAX, FOTO_TILL_PUNKT } from './egenkontrollFotoObs';
import { utforandeKatalog } from './egenkontroll';
import { skapaEgenkontrollKo, skapaMinnesKoLager, vantandeObservationer, medVantande, koFil, type KoPost, type NyPost, type Utfall } from './egenkontrollKo';

const POS = { lat: 56.6, lng: 14.9 };
const R = 'runda-1';
const obs = (punktId: string): NyPost => ({
  typ: 'observation', rundaId: R, punktId, ton: 'avvikelse', obsTyp: 'grans', kommentar: 'Skördat över gränsen', lat: 56.6, lng: 14.9, tid: '2026-12-03T10:00:00Z',
});
const foto = (punktId: string): NyPost => ({
  typ: 'foto', rundaId: R, punktId, fotoId: `f-${punktId}`, sokvag: `${R}/${punktId}.jpg`, buf: new ArrayBuffer(4), mime: 'image/jpeg',
  lat: 56.6, lng: 14.9, tagen: '2026-12-03T10:00:00Z', uppladdad: false,
});

describe('arkets regler', () => {
  it('tre omdömen: Bra, Bättre och Dåligt — Bättre är "kan bli bättre", Dåligt är en avvikelse', () => {
    expect(FOTO_OMDOMEN.map((o) => [o.ton, o.etikett])).toEqual([['bra', 'Bra'], ['battre', 'Bättre'], ['avvikelse', 'Dåligt']]);
  });
  it('omdöme, typ och position krävs — i den ordningen', () => {
    expect(fotoSparKrav({ ton: null, typ: 'grans', position: POS, harFoto: true })).toEqual({ kan: false, saknas: 'Välj Bra, Bättre eller Dåligt.' });
    expect(fotoSparKrav({ ton: 'avvikelse', typ: null, position: POS, harFoto: true }).saknas).toBe('Välj vad det gäller.');
    expect(fotoSparKrav({ ton: 'avvikelse', typ: 'grans', position: null, harFoto: true }).kan).toBe(false);
    expect(fotoSparKrav({ ton: 'avvikelse', typ: 'grans', position: POS, harFoto: true })).toEqual({ kan: true, saknas: null });
    expect(fotoSparKrav({ ton: 'bra', typ: 'toppar', position: POS, harFoto: true }).kan).toBe(true);
  });
  it('utan foto: Bra och Bättre går att spara, Dåligt kräver ett foto', () => {
    expect(fotoSparKrav({ ton: 'bra', typ: 'korspar', position: POS, harFoto: false }).kan).toBe(true);
    expect(fotoSparKrav({ ton: 'battre', typ: 'korspar', position: POS, harFoto: false }).kan).toBe(true);
    expect(fotoSparKrav({ ton: 'avvikelse', typ: 'korspar', position: POS, harFoto: false })).toEqual({ kan: false, saknas: 'Dåligt kräver ett foto.' });
  });
  it('raden är en rad och kapas', () => {
    expect(rensaFotoText('a\n\nb   c')).toBe('a b c');
    expect(rensaFotoText('x'.repeat(500))).toHaveLength(FOTO_TEXT_MAX);
  });
});

describe('kön: observationen först, fotot väntar på raden', () => {
  it('observation och foto i olika "filer" men observationen skickas först', async () => {
    const skickade: string[] = [];
    let id = 0;
    const ko = skapaEgenkontrollKo({ lager: skapaMinnesKoLager(), skicka: async (p) => { skickade.push(p.typ); return { typ: 'ok' }; }, id: () => `k${++id}` });
    await ko.laggTill(obs('p1'));
    await ko.laggTill(foto('p1'));
    await ko.kor(true);
    expect(skickade).toEqual(['observation', 'foto']);
    expect(koFil({ typ: 'observation', rundaId: R, punktId: 'p1' })).toBe('punkt:p1');
    expect(await ko.poster(R)).toEqual([]);
  });

  it('fotot som får "igen" (raden finns inte än) ligger kvar och skickas när observationen kommit fram', async () => {
    let obsUppe = false;
    let klocka = 1_000_000;
    const ko = skapaEgenkontrollKo({
      lager: skapaMinnesKoLager(), nu: () => klocka,
      skicka: async (p): Promise<Utfall> => {
        if (p.typ === 'observation') return obsUppe ? { typ: 'ok' } : { typ: 'igen', orsak: 'nät' };
        return obsUppe ? { typ: 'ok' } : { typ: 'igen', orsak: 'punkten är inte sparad än', uppladdad: true };
      },
    });
    await ko.laggTill(obs('p1'));
    await ko.laggTill(foto('p1'));
    await ko.kor(true);
    const vantar = await ko.poster(R);
    expect(vantar.map((p) => p.typ)).toEqual(['observation', 'foto']);
    expect(vantar.every((p) => !p.fel)).toBe(true);
    expect((vantar[1] as Extract<KoPost, { typ: 'foto' }>).uppladdad).toBe(true);
    obsUppe = true; klocka += 10 * 60_000;
    await ko.kor();
    expect(await ko.poster(R)).toEqual([]);
  });

  it('en kommentar på en observation som inte lämnat telefonen skrivs in i observationsposten', async () => {
    const ko = skapaEgenkontrollKo({ lager: skapaMinnesKoLager(), skicka: async () => ({ typ: 'igen' }) });
    await ko.laggTill(obs('p1'));
    await ko.laggTill({ typ: 'kommentar', rundaId: R, punktId: 'p1', kommentar: 'Ny text' });
    const p = await ko.poster(R);
    expect(p).toHaveLength(1);
    expect((p[0] as Extract<KoPost, { typ: 'observation' }>).kommentar).toBe('Ny text');
  });
});

describe('skärmen visar observationen innan servern har den', () => {
  it('vantandeObservationer ger en punktrad, och inte när servern redan har den', async () => {
    const ko = skapaEgenkontrollKo({ lager: skapaMinnesKoLager(), skicka: async () => ({ typ: 'igen' }) });
    await ko.laggTill(obs('p1'));
    const poster = await ko.poster(R);
    const rader = vantandeObservationer(poster, new Set());
    expect(rader).toEqual([expect.objectContaining({ id: 'p1', kalla: 'observation', status: 'avvikelse', avvikelse_typ: 'grans', vantar: true })]);
    expect(vantandeObservationer(poster, new Set(['p1']))).toEqual([]);
    // Och planpunkterna påverkas inte av en observationspost.
    const punkt = { id: 'p1', status: null, avvikelse_typ: null, kommentar: null, lat: null, lng: null, besvarad: null };
    expect(medVantande([punkt], poster)).toEqual([punkt]);
  });
});

describe('ett foto svarar på frågan med samma ämne (fotoBesvarar)', () => {
  const punkt = (id: string, punkt_typ: string, status: string | null = null, del = 'utforande') => ({ id, del, punkt_typ, status });
  const punkter = [punkt('k', 'korspar'), punkt('s', 'stubbhojder', 'godkant'), punkt('pl', 'korspar', null, 'plan')];

  it('Bra-foto ger Bra, Dåligt-foto ger Kan bli bättre — aldrig en avvikelse på en utförandefråga', () => {
    expect(fotoBesvarar('korspar', 'bra', punkter)).toEqual({ punktId: 'k', status: 'bra' });
    expect(fotoBesvarar('korspar', 'avvikelse', punkter)).toEqual({ punktId: 'k', status: 'battre' });
    expect(fotoBesvarar('korspar', 'battre', punkter)).toEqual({ punktId: 'k', status: 'battre' });
  });
  it('en redan besvarad fråga skrivs aldrig över', () => {
    expect(fotoBesvarar('stubbhojd', 'bra', punkter)).toBeNull();
  });
  it('bara utförandefrågor — en planpunkt med samma typ besvaras inte', () => {
    expect(fotoBesvarar('korspar', 'bra', [punkt('pl', 'korspar', null, 'plan')])).toBeNull();
  });
  it('gränser, toppar och annat har ingen fråga', () => {
    expect(fotoBesvarar('grans', 'bra', punkter)).toBeNull();
    expect(fotoBesvarar('toppar', 'bra', punkter)).toBeNull();
    expect(fotoBesvarar('annat', 'avvikelse', punkter)).toBeNull();
  });
  it('varje fråga fotot pekar på finns i katalogen för slutavverkning eller gallring (annars svarar fotot aldrig)', () => {
    const slugs = new Set([...utforandeKatalog('slutavverkning'), ...utforandeKatalog('gallring')].map((m) => m.slug));
    for (const [typ, slug] of Object.entries(FOTO_TILL_PUNKT)) expect(slugs.has(slug as string), `${typ} → ${slug}`).toBe(true);
  });
});
