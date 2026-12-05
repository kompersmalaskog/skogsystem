// Egenkontrollens kö: ren logik (lib/egenkontrollKo.ts) — ordning, senaste vinner, väntar och försöker igen, ger upp, och vad skärmen visar.
import { describe, it, expect } from 'vitest';
import {
  skapaEgenkontrollKo, skapaMinnesKoLager, medVantande, vantandeRundKommentar, koLage, vantarText, backoffMs, tomtEllerNull,
  type KoPost, type Utfall, type NyPost,
} from './egenkontrollKo';

const R = 'runda-1';
const svar = (punktId: string, status: string): NyPost => ({ typ: 'svar', rundaId: R, punktId, del: 'utforande', status, tid: '2026-12-02T10:00:00Z' });

function rigg(skicka: (p: KoPost) => Promise<Utfall> = async () => ({ typ: 'ok' })) {
  let klocka = 1_000_000;
  let id = 0;
  const skickade: KoPost[] = [];
  const ko = skapaEgenkontrollKo({
    lager: skapaMinnesKoLager(),
    skicka: async (p) => { skickade.push(p); return skicka(p); },
    nu: () => klocka,
    id: () => `id${++id}`,
  });
  return { ko, skickade, tick: (ms: number) => { klocka += ms; } };
}

describe('senaste vinner i telefonen', () => {
  it('två svar på samma punkt innan nätet kommer: bara det senaste skickas', async () => {
    const { ko, skickade } = rigg(async () => ({ typ: 'igen' }));
    await ko.laggTill(svar('p1', 'bra'));
    await ko.laggTill(svar('p1', 'godkant'));
    const poster = await ko.poster(R);
    expect(poster.map((p) => (p as any).status)).toEqual(['godkant']);
    expect(skickade).toEqual([]);
  });

  it('Ångra på ett svar som aldrig lämnade telefonen: båda försvinner, inget skickas', async () => {
    const { ko } = rigg();
    await ko.laggTill(svar('p1', 'bra'));
    const behovs = await ko.laggTill({ typ: 'angra', rundaId: R, punktId: 'p1', del: 'utforande', svar: 'bra' });
    expect(behovs).toBe(false);
    expect(await ko.poster(R)).toEqual([]);
  });

  it('svar på OLIKA punkter rör inte varandra', async () => {
    const { ko } = rigg();
    await ko.laggTill(svar('p1', 'bra'));
    await ko.laggTill(svar('p2', 'battre'));
    expect((await ko.poster(R)).length).toBe(2);
  });

  it('en avvikelse ersätter en väntande kommentar på samma punkt (avvikelsen bär kommentaren)', async () => {
    const { ko } = rigg();
    await ko.laggTill({ typ: 'kommentar', rundaId: R, punktId: 'p1', kommentar: 'gammal' });
    await ko.laggTill({ typ: 'avvikelse', rundaId: R, punktId: 'p1', avvikelseTyp: 'korspar', kommentar: 'ny', lat: null, lng: null, tid: 't' });
    expect((await ko.poster(R)).map((p) => p.typ)).toEqual(['avvikelse']);
  });

  it('foton slås aldrig ihop — två foton på samma punkt är två foton', async () => {
    const { ko } = rigg();
    const foto = (fotoId: string): NyPost => ({ typ: 'foto', rundaId: R, punktId: 'p1', fotoId, sokvag: `${R}/p1-${fotoId}.jpg`, buf: new ArrayBuffer(4), mime: 'image/jpeg', lat: null, lng: null, tagen: 't', uppladdad: false });
    await ko.laggTill(foto('a'));
    await ko.laggTill(foto('b'));
    expect((await ko.poster(R)).length).toBe(2);
  });

  it('kommentarer sparas som i databasen: tom text och mellanslag = ingen kommentar', async () => {
    const { ko } = rigg();
    await ko.laggTill({ typ: 'rundkommentar', rundaId: R, kommentar: '   ' });
    expect((await ko.poster(R))[0]).toMatchObject({ kommentar: null });
    expect(tomtEllerNull('  hej ')).toBe('hej');
  });
});

describe('skickas i ordning, och väntar när nätet saknas', () => {
  it('ok: posten skickas och försvinner ur telefonen, i den ordning den lades', async () => {
    const { ko, skickade } = rigg();
    await ko.laggTill(svar('p1', 'bra'));
    await ko.laggTill(svar('p2', 'bra'));
    await ko.kor(true);
    expect(skickade.map((p) => (p as any).punktId)).toEqual(['p1', 'p2']);
    expect(await ko.poster(R)).toEqual([]);
  });

  it('utan nät: posten ligger kvar, får väntetid, och nästa post i SAMMA punkt väntar bakom den', async () => {
    let natet = false;
    const { ko, skickade, tick } = rigg(async () => (natet ? { typ: 'ok' } : { typ: 'igen' }));
    await ko.laggTill(svar('p1', 'bra'));
    await ko.laggTill({ typ: 'kommentar', rundaId: R, punktId: 'p1', kommentar: 'text' });
    await ko.laggTill(svar('p2', 'bra'));
    await ko.kor(true);
    // p1:s svar försökte och väntar; kommentaren på p1 fick inte gå före. p2 är en annan fil och försökte själv.
    expect(skickade.map((p) => `${p.typ}:${(p as any).punktId}`)).toEqual(['svar:p1', 'svar:p2']);
    expect((await ko.poster(R)).every((p) => !p.fel)).toBe(true);
    // Inom väntetiden händer inget utan tvång.
    skickade.length = 0;
    await ko.kor(false);
    expect(skickade).toEqual([]);
    // Nätet kommer, väntetiden har gått: allt kommer fram, i ordning.
    natet = true;
    tick(backoffMs(1) + 1);
    await ko.kor(false);
    expect(skickade.map((p) => `${p.typ}:${(p as any).punktId}`)).toEqual(['svar:p1', 'kommentar:p1', 'svar:p2']);
    expect(await ko.poster(R)).toEqual([]);
  });

  it('ett fotos uppladdning som gick fram minns, så bilden inte laddas upp igen', async () => {
    const { ko } = rigg(async () => ({ typ: 'igen', uppladdad: true }));
    await ko.laggTill({ typ: 'foto', rundaId: R, punktId: 'p1', fotoId: 'f', sokvag: 's', buf: new ArrayBuffer(1), mime: 'image/jpeg', lat: null, lng: null, tagen: 't', uppladdad: false });
    await ko.kor(true);
    expect((await ko.poster(R))[0]).toMatchObject({ uppladdad: true, forsok: 1 });
  });

  it('servern säger nej: posten ger upp med texten, de andra går vidare', async () => {
    const { ko } = rigg(async (p) => ((p as any).punktId === 'p1' ? { typ: 'ge_upp', fel: 'Rundan är avslutad' } : { typ: 'ok' }));
    await ko.laggTill(svar('p1', 'bra'));
    await ko.laggTill(svar('p2', 'bra'));
    await ko.kor(true);
    const kvar = await ko.poster(R);
    expect(kvar.length).toBe(1);
    expect(kvar[0].fel).toBe('Rundan är avslutad');
    expect(koLage(kvar).fel[0].text).toBe('Ett svar: Rundan är avslutad');
    await ko.slang(kvar[0].nyckel);
    expect(await ko.poster(R)).toEqual([]);
  });

  it('en post som läggs till MEDAN ett varv pågår skickas i samma omgång — inte först vid nästa trigger', async () => {
    let slapp: () => void = () => {};
    const forsta = new Promise<void>((r) => { slapp = r; });
    let n = 0;
    const { ko, skickade } = rigg(async () => { if (n++ === 0) await forsta; return { typ: 'ok' }; });
    await ko.laggTill(svar('p1', 'bra'));
    const varv = ko.kor(true);
    await Promise.resolve();
    await ko.laggTill(svar('p2', 'bra'));
    void ko.kor(true);
    slapp();
    await varv;
    expect(skickade.map((p) => (p as any).punktId)).toEqual(['p1', 'p2']);
  });

  it('posten som skickas just nu tas aldrig bort av ett nytt svar — det nya läggs efter och skickas sedan', async () => {
    let slapp: () => void = () => {};
    const forsta = new Promise<void>((r) => { slapp = r; });
    let n = 0;
    const { ko, skickade } = rigg(async () => { if (n++ === 0) await forsta; return { typ: 'ok' }; });
    await ko.laggTill(svar('p1', 'bra'));
    const varv = ko.kor(true);
    await Promise.resolve();
    await ko.laggTill(svar('p1', 'battre'));
    void ko.kor(true);
    slapp();
    await varv;
    expect(skickade.map((p) => (p as any).status)).toEqual(['bra', 'battre']);
  });

  it('utan session väntar kön och rör ingenting', async () => {
    const skickade: KoPost[] = [];
    const ko = skapaEgenkontrollKo({ lager: skapaMinnesKoLager(), skicka: async (p) => { skickade.push(p); return { typ: 'ok' }; }, kanSkicka: async () => false });
    await ko.laggTill(svar('p1', 'bra'));
    await ko.kor(true);
    expect(skickade).toEqual([]);
    expect((await ko.poster(R)).length).toBe(1);
  });
});

describe('det skärmen visar', () => {
  const punkt = { id: 'p1', status: null, avvikelse_typ: null, kommentar: null, lat: null, lng: null, besvarad: null };

  it('ett väntande svar syns på punkten direkt; ett som gett upp gör det inte', async () => {
    const { ko } = rigg(async () => ({ typ: 'igen' }));
    await ko.laggTill(svar('p1', 'bra'));
    await ko.kor(true);
    expect(medVantande([punkt], await ko.poster(R))[0]).toMatchObject({ status: 'bra' });
    const gav = (await ko.poster(R)).map((p) => ({ ...p, fel: 'nej' }));
    expect(medVantande([punkt], gav)[0]).toMatchObject({ status: null });
  });

  it('Ångra som väntar visar punkten obesvarad', async () => {
    const { ko } = rigg(async () => ({ typ: 'igen' }));
    await ko.laggTill({ typ: 'angra', rundaId: R, punktId: 'p1', del: 'utforande', svar: 'bra' });
    expect(medVantande([{ ...punkt, status: 'bra', besvarad: 't' }], await ko.poster(R))[0]).toMatchObject({ status: null, besvarad: null });
  });

  it('rundans väntande kommentar går före serverns; ingen väntande = undefined', async () => {
    const { ko } = rigg(async () => ({ typ: 'igen' }));
    expect(vantandeRundKommentar([])).toBeUndefined();
    await ko.laggTill({ typ: 'rundkommentar', rundaId: R, kommentar: 'ny' });
    expect(vantandeRundKommentar(await ko.poster(R))).toBe('ny');
  });

  it('raden säger lugnt vad som väntar, i ord', () => {
    expect(vantarText(0, 0)).toBeNull();
    expect(vantarText(1, 0)).toBe('Sparat i telefonen · 1 ändring väntar på nät');
    expect(vantarText(2, 2)).toBe('Sparat i telefonen · 2 foton väntar på nät');
    expect(vantarText(3, 1)).toBe('Sparat i telefonen · 3 ändringar (varav 1 foto) väntar på nät');
  });
});

describe('notering ritad på ett foto', () => {
  const foto: NyPost = { typ: 'foto', rundaId: R, fotoId: 'f1', punktId: 'p1', sokvag: 's', buf: new ArrayBuffer(1), mime: 'image/jpeg', lat: 1, lng: 2, tagen: 't', uppladdad: false };
  const not: NyPost = { typ: 'notering', rundaId: R, noteringId: 'n1', fotoId: 'f1', ntyp: 'punkt', pil: false, etikett: 'X', avsikt: 'blev', koordinater: [[0.5, 0.5]], dx: 0, dy: 0 };
  it('väntar på fotot: så länge fotot inte kommit fram skickas inte noteringen', async () => {
    const { ko, skickade } = rigg(async (p) => (p.typ === 'foto' ? { typ: 'igen' } : { typ: 'ok' }));
    await ko.laggTill(foto);
    await ko.laggTill(not);
    await ko.kor(true);
    expect(skickade.map((p) => p.typ)).toEqual(['foto']);
  });
  it('efter fotot skickas noteringen i samma varv', async () => {
    const { ko, skickade } = rigg();
    await ko.laggTill(foto);
    await ko.laggTill(not);
    await ko.kor(true);
    expect(skickade.map((p) => p.typ)).toEqual(['foto', 'notering']);
  });
  it('räknas inte som ett svar på en punkt', () => {
    expect(medVantande([{ id: 'p1', status: null, avvikelse_typ: null, kommentar: null, lat: null, lng: null, besvarad: null }], [{ ...not, nyckel: 'k', seq: 1, skapad: 0, forsok: 0, nastaForsok: 0, fel: null } as KoPost])[0].status).toBeNull();
  });
});

describe('orsaken på ett Dåligt foto', () => {
  const obs: NyPost = { typ: 'observation', rundaId: R, punktId: 'o1', ton: 'avvikelse', obsTyp: 'korspar', kommentar: null, lat: 56, lng: 14, tid: 't' };
  const orsak = (orsaker: string[]): NyPost => ({ typ: 'orsak', rundaId: R, punktId: 'o1', orsaker, foreslaget: ['skotare'], atgard: null });
  it('skickas efter observationen och väntar när den inte kommit fram', async () => {
    const { ko, skickade } = rigg(async (p) => (p.typ === 'observation' ? { typ: 'igen' } : { typ: 'ok' }));
    await ko.laggTill(obs);
    await ko.laggTill(orsak(['skotare']));
    await ko.kor(true);
    expect(skickade.map((p) => p.typ)).toEqual(['observation']);
  });
  it('ett nytt val ersätter det väntande, observationen står kvar', async () => {
    const { ko } = rigg(async () => ({ typ: 'igen' }));
    await ko.laggTill(obs);
    await ko.laggTill(orsak(['skotare']));
    await ko.laggTill(orsak(['planering', 'skotare']));
    const poster = await ko.poster(R);
    expect(poster.map((p) => p.typ)).toEqual(['observation', 'orsak']);
    expect((poster[1] as any).orsaker).toEqual(['planering', 'skotare']);
  });
  it('räknas inte som ett svar på punkten', () => {
    const p = { ...orsak(['skotare']), nyckel: 'k', seq: 1, skapad: 0, forsok: 0, nastaForsok: 0, fel: null } as KoPost;
    expect(medVantande([{ id: 'o1', status: null, avvikelse_typ: null, kommentar: null, lat: null, lng: null, besvarad: null }], [p])[0].status).toBeNull();
  });
});
