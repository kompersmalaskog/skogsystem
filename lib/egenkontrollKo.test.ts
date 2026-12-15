// Egenkontrollens kö: ren logik (lib/egenkontrollKo.ts) — ordning, senaste vinner, väntar och försöker igen, ger upp, och vad skärmen visar.
import { describe, it, expect } from 'vitest';
import {
  skapaEgenkontrollKo, skapaMinnesKoLager, medVantande, vantandeRundKommentar, koLage, vantarText, backoffMs, tomtEllerNull,
  medVantandeObservationer, medVantandeProvytor, medVantandeNoteringar, vantandeStubbar,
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

// ── 2026-12-09: det sista som skrevs direkt mot servern går också via kön ─────────────────────────────────────────
describe('observationer som ändras och tas bort', () => {
  const ny: NyPost = { typ: 'observation', rundaId: R, punktId: 'o1', ton: 'bra', obsTyp: 'korspar', kommentar: 'a', lat: 1, lng: 2, tid: 't' };
  const andra = (kommentar: string): NyPost => ({ typ: 'obsandra', rundaId: R, punktId: 'o1', ton: 'battre', obsTyp: 'korspar', kommentar });

  it('en ändring av en observation som inte lämnat telefonen ändrar den väntande — ingen andra post', async () => {
    const { ko } = rigg(async () => ({ typ: 'igen' }));
    await ko.laggTill(ny);
    await ko.laggTill(andra('b'));
    const p = await ko.poster(R);
    expect(p.map((x) => x.typ)).toEqual(['observation']);
    expect((p[0] as any).kommentar).toBe('b');
    expect((p[0] as any).ton).toBe('battre');
  });

  it('borttagen innan den lämnat telefonen: allt om den försvinner, inget skickas', async () => {
    const { ko, skickade } = rigg(async () => ({ typ: 'igen' }));
    await ko.laggTill(ny);
    await ko.laggTill({ typ: 'foto', rundaId: R, punktId: 'o1', fotoId: 'f', sokvag: 's', buf: new ArrayBuffer(1), mime: 'image/jpeg', lat: null, lng: null, tagen: 't', uppladdad: false });
    skickade.length = 0;
    const behovs = await ko.laggTill({ typ: 'obsbort', rundaId: R, punktId: 'o1' });
    expect(behovs).toBe(false);
    expect(await ko.poster(R)).toEqual([]);
  });

  it('två ändringar av en observation på servern: bara den senaste skickas', async () => {
    const { ko } = rigg(async () => ({ typ: 'igen' }));
    await ko.laggTill(andra('b'));
    await ko.laggTill(andra('c'));
    expect((await ko.poster(R)).map((p) => (p as any).kommentar)).toEqual(['c']);
  });

  it('skärmen: en ändrad observation visar den nya texten, en borttagen syns inte', () => {
    const obs = [{ id: 'o1', status: 'bra', avvikelse_typ: 'korspar', kommentar: 'a' }, { id: 'o2', status: 'bra', avvikelse_typ: 'natur', kommentar: null }];
    const poster = [
      { ...andra('ny text'), nyckel: 'k1', seq: 1, skapad: 1, forsok: 0, nastaForsok: 0, fel: null },
      { typ: 'obsbort', rundaId: R, punktId: 'o2', nyckel: 'k2', seq: 2, skapad: 1, forsok: 0, nastaForsok: 0, fel: null },
    ] as KoPost[];
    const r = medVantandeObservationer(obs, poster);
    expect(r.map((o) => [o.id, o.status, o.kommentar])).toEqual([['o1', 'battre', 'ny text']]);
  });
});

describe('provytor', () => {
  const matning = (frisk: number): NyPost => ({
    typ: 'provyta', rundaId: R, provytaId: 'y1', tid: 't',
    matning: { antalFrisk: frisk, antalSkadad: 1, stickvagsbreddM: 4, stickvagsavstandM: 20, grundytaM2Ha: null, markessnitslad: false, noggrannhetM: 5, kommentar: '  ' },
  });

  it('en ny mätning ersätter den väntande, och hoppa över ersätter mätningen', async () => {
    const { ko } = rigg(async () => ({ typ: 'igen' }));
    await ko.laggTill(matning(10));
    await ko.laggTill(matning(12));
    expect((await ko.poster(R)).map((p) => (p as any).matning?.antalFrisk)).toEqual([12]);
    await ko.laggTill({ typ: 'provytahopp', rundaId: R, provytaId: 'y1', skal: 'blött', tid: 't' });
    expect((await ko.poster(R)).map((p) => p.typ)).toEqual(['provytahopp']);
  });

  it('skärmen visar den väntande mätningen; tom kommentar blir ingen kommentar', () => {
    const yta = { id: 'y1', antal_frisk: null, antal_skadad: null, stickvagsbredd_m: null, stickvagsavstand_m: null, grundyta_m2_ha: null, markt_i_falt: null, noggrannhet_m: null, kommentar: null, overhoppad: false, overhoppad_skal: null, matt: null } as any;
    const p = [{ ...matning(9), nyckel: 'k', seq: 1, skapad: 1, forsok: 0, nastaForsok: 0, fel: null }] as KoPost[];
    const [r] = medVantandeProvytor([yta], p);
    expect([r.antal_frisk, r.antal_skadad, r.kommentar, r.matt]).toEqual([9, 1, null, 't']);
  });

  it('två provytor skickas oberoende — en som väntar blockerar inte den andra', async () => {
    const { ko, skickade } = rigg(async (p) => ((p as any).provytaId === 'y1' ? { typ: 'igen' } : { typ: 'ok' }));
    await ko.laggTill(matning(1));
    await ko.laggTill({ ...(matning(2) as any), provytaId: 'y2' });
    await ko.kor(true);
    expect(skickade.filter((p) => (p as any).provytaId === 'y2').length).toBe(1);
    expect((await ko.poster(R)).map((p) => (p as any).provytaId)).toEqual(['y1']);
  });
});

describe('noteringar på kartan', () => {
  const ny: NyPost = { typ: 'notering', rundaId: R, noteringId: 'n1', fotoId: null, ntyp: 'linje', pil: false, etikett: 'Stenmur', avsikt: 'blev', koordinater: [[14, 56], [14.1, 56.1]], dx: null, dy: null };

  it('en ändrad text på en väntande notering ändrar den — ingen andra post', async () => {
    const { ko } = rigg(async () => ({ typ: 'igen' }));
    await ko.laggTill(ny);
    await ko.laggTill({ typ: 'noteringandra', rundaId: R, noteringId: 'n1', fotoId: null, etikett: 'Stenmur, skadad', avsikt: 'skulle', dx: null, dy: null });
    const p = await ko.poster(R);
    expect(p.map((x) => [x.typ, (x as any).etikett, (x as any).avsikt])).toEqual([['notering', 'Stenmur, skadad', 'skulle']]);
  });

  it('borttagen innan den lämnat telefonen: försvinner helt', async () => {
    const { ko } = rigg(async () => ({ typ: 'igen' }));
    await ko.laggTill(ny);
    expect(await ko.laggTill({ typ: 'noteringbort', rundaId: R, noteringId: 'n1', fotoId: null })).toBe(false);
    expect(await ko.poster(R)).toEqual([]);
  });

  it('skärmen: en ny notering syns som väntande, en ändrad med sin nya text, en borttagen inte alls', () => {
    const pa = (p: object, seq: number) => ({ ...p, nyckel: `k${seq}`, seq, skapad: 1_700_000_000_000, forsok: 0, nastaForsok: 0, fel: null });
    const server = [
      { id: 'a', egenkontroll_id: R, underlag: 'karta', foto_id: null, typ: 'punkt', pil: false, etikett: 'A', avsikt: 'blev', koordinater: [[1, 1]], etikett_dx: null, etikett_dy: null, skapad: 'x', andrad: 'x' },
      { id: 'b', egenkontroll_id: R, underlag: 'karta', foto_id: null, typ: 'punkt', pil: false, etikett: 'B', avsikt: 'blev', koordinater: [[2, 2]], etikett_dx: null, etikett_dy: null, skapad: 'x', andrad: 'x' },
    ] as any[];
    const poster = [
      pa(ny, 1),
      pa({ typ: 'noteringandra', rundaId: R, noteringId: 'a', fotoId: null, etikett: 'A2', avsikt: 'blev', dx: null, dy: null }, 2),
      pa({ typ: 'noteringbort', rundaId: R, noteringId: 'b', fotoId: null }, 3),
      pa({ ...ny, rundaId: 'annan', noteringId: 'x' }, 4),
    ] as KoPost[];
    const r = medVantandeNoteringar(server, poster, R);
    expect(r.map((n: any) => [n.id, n.etikett, !!n.vantar])).toEqual([['a', 'A2', false], ['n1', 'Stenmur', true]]);
  });
});

describe('stubbehandlingen', () => {
  const stubbe = (fotoId: string, t: number): NyPost => ({
    typ: 'stubbe', rundaId: R, punktId: 'm1', fotoId, sokvag: `${R}/m1-${fotoId}.jpg`, buf: new ArrayBuffer(2), mime: 'image/jpeg',
    tackningsgrad: t, lat: null, lng: null, tagen: 't', uppladdad: false,
  });

  it('varje stubbe är ett eget foto — två stubbar på samma punkt slås aldrig ihop', async () => {
    const { ko } = rigg(async () => ({ typ: 'igen' }));
    await ko.laggTill(stubbe('a', 80));
    await ko.laggTill(stubbe('b', 90));
    expect((await ko.poster(R)).length).toBe(2);
    expect(vantandeStubbar(await ko.poster(R))).toEqual({ m1: [80, 90] });
  });

  it('ett svar på mätpunkten tar inte bort en väntande stubbe', async () => {
    const { ko } = rigg(async () => ({ typ: 'igen' }));
    await ko.laggTill(stubbe('a', 80));
    await ko.laggTill(svar('m1', 'bra'));
    expect((await ko.poster(R)).map((p) => p.typ).sort()).toEqual(['stubbe', 'svar']);
  });

  it('en stubbe räknas som ett foto som väntar', async () => {
    const { ko } = rigg(async () => ({ typ: 'igen' }));
    await ko.laggTill(stubbe('a', 80));
    expect(koLage(await ko.poster(R)).fotoVantar).toBe(1);
  });
});
