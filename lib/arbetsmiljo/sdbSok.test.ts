import { describe, it, expect } from 'vitest';
import { arPdf, hamtaPdf, kontrolleraText, lasEtikett, namnOrd, sakerUrl, sokUrler, tolkaEtikett, tolkaUrler, valjBlad, type KlientLike } from './sdbSok';
import { mejlLank } from './kemikalier';

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]); // %PDF-1
const svar = (status: number, body: Uint8Array | string, headers: Record<string, string> = {}) =>
  new Response(typeof body === 'string' ? body : new Blob([body as BlobPart]), { status, headers });

describe('länkar appen får hämta', () => {
  it('bara https till vanliga värdnamn', () => {
    expect(sakerUrl('https://www.statoil.se/sdb/hydraway.pdf')).toBe('https://www.statoil.se/sdb/hydraway.pdf');
    for (const u of ['http://statoil.se/a.pdf', 'https://127.0.0.1/a.pdf', 'https://10.0.0.5/a', 'https://[::1]/a', 'https://localhost/a',
      'https://intranet/a', 'https://router.local/a', 'https://user:pw@statoil.se/a', 'https://statoil.se:8443/a',
      'https://mxydghzfacbenbgpodex.supabase.co/x', 'https://skogsystem.vercel.app/api', 'file:///etc/passwd', 'inte en adress']) {
      expect(sakerUrl(u), u).toBeNull();
    }
  });
  it('modellens svar: bara säkra länkar, högst tre, inga dubbletter', () => {
    const t = 'Här: ```json\n{"urler":["https://a.se/1.pdf","http://b.se/2.pdf","https://a.se/1.pdf","https://c.se/3.pdf","https://d.se/4.pdf","https://e.se/5.pdf"]}\n```';
    expect(tolkaUrler(t)).toEqual(['https://a.se/1.pdf', 'https://c.se/3.pdf', 'https://d.se/4.pdf']);
    expect(tolkaUrler('inget json')).toEqual([]);
  });
});

describe('etiketten', () => {
  it('namn och tillverkare, eller inget', () => {
    expect(tolkaEtikett('{"namn":" Hydraway  HVXA 46 ","tillverkare":"Statoil"}')).toEqual({ namn: 'Hydraway HVXA 46', tillverkare: 'Statoil' });
    expect(tolkaEtikett('{"namn":null,"tillverkare":"Statoil"}')).toBeNull();
    expect(tolkaEtikett('{"namn":"X-Guard","tillverkare":""}')).toEqual({ namn: 'X-Guard', tillverkare: null });
  });
  it('utan nyckel försöker den inte', async () => {
    expect(await lasEtikett('x', 'image/jpeg', null)).toEqual({ ok: false, skal: 'nyckel' });
  });
});

describe('är det ett säkerhetsblad för produkten?', () => {
  it('rubriken på svenska eller engelska, och ett ord ur namnet', () => {
    expect(kontrolleraText('SÄKERHETSDATABLAD Hydraway HVXA 46 AVSNITT 1', 'Hydraway HVXA 46')).toEqual({ arSdb: true, namnStammer: true });
    expect(kontrolleraText('Safety Data Sheet – Other product', 'Hydraway HVXA 46')).toEqual({ arSdb: true, namnStammer: false });
    expect(kontrolleraText('Produktblad Hydraway', 'Hydraway')).toEqual({ arSdb: false, namnStammer: true });
  });
  it('vanliga ord räknas inte som namn', () => {
    expect(namnOrd('Kedje olja 5 liter')).toEqual(['kedje']);
  });
  it('en PDF känns igen på sina första byte', () => {
    expect(arPdf(PDF)).toBe(true);
    expect(arPdf(new TextEncoder().encode('<html>'))).toBe(false);
  });
});

describe('hämtningen', () => {
  it('följer omdirigeringar för hand och kontrollerar varje adress', async () => {
    const besokt: string[] = [];
    const hamta = async (u: string) => {
      besokt.push(u);
      if (u === 'https://a.se/1') return svar(302, '', { location: '/2.pdf' });
      if (u === 'https://a.se/2.pdf') return svar(200, PDF);
      return svar(404, '');
    };
    expect(await hamtaPdf('https://a.se/1', hamta)).toEqual(PDF);
    expect(besokt).toEqual(['https://a.se/1', 'https://a.se/2.pdf']);
  });
  it('en omdirigering till en intern adress följs aldrig', async () => {
    const besokt: string[] = [];
    const hamta = async (u: string) => { besokt.push(u); return svar(302, '', { location: 'https://169.254.169.254/latest' }); };
    expect(await hamtaPdf('https://a.se/1', hamta)).toBeNull();
    expect(besokt).toEqual(['https://a.se/1']);
  });
  it('en webbsida eller en för stor fil är inget blad', async () => {
    expect(await hamtaPdf('https://a.se/1', async () => svar(200, '<html>'))).toBeNull();
    expect(await hamtaPdf('https://a.se/1', async () => svar(200, PDF, { 'content-length': String(50 * 1024 * 1024) }))).toBeNull();
  });
  it('väljer bladet där namnet syns före ett annat blad', async () => {
    const texter: Record<string, string> = { 1: 'Safety data sheet Other', 2: 'Säkerhetsdatablad Hydraway' };
    const pdfer: Record<string, Uint8Array> = { 'https://a.se/1.pdf': new Uint8Array([...PDF, 1]), 'https://a.se/2.pdf': new Uint8Array([...PDF, 2]) };
    const f = await valjBlad(Object.keys(pdfer), 'Hydraway', async u => svar(200, pdfer[u]), async b => texter[b[b.length - 1]]);
    expect(f).toMatchObject({ url: 'https://a.se/2.pdf', namnStammer: true });
    const bara = await valjBlad(['https://a.se/1.pdf'], 'Hydraway', async u => svar(200, pdfer[u]), async b => texter[b[b.length - 1]]);
    expect(bara).toMatchObject({ url: 'https://a.se/1.pdf', namnStammer: false });
    expect(await valjBlad(['https://a.se/1.pdf'], 'Hydraway', async u => svar(200, pdfer[u]), async () => 'Produktblad')).toBeNull();
  });
});

describe('sökningen', () => {
  it('fortsätter när svaret pausar, och provar nästa modell om en saknas', async () => {
    const anrop: Record<string, unknown>[] = [];
    const k: KlientLike = { messages: { create: async p => {
      anrop.push(p);
      if (p.model === 'claude-sonnet-5-5') throw Object.assign(new Error('model not found'), { status: 404 });
      if (anrop.filter(a => a.model !== 'claude-sonnet-5-5').length === 1) return { stop_reason: 'pause_turn', content: [{ type: 'text', text: '' }] };
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: '{"urler":["https://statoil.se/a.pdf"]}' }] };
    } } };
    expect(await sokUrler({ namn: 'Hydraway', tillverkare: 'Statoil' }, k)).toEqual({ ok: true, urler: ['https://statoil.se/a.pdf'] });
    const sista = anrop[anrop.length - 1];
    expect((sista.tools as { type: string }[])[0].type).toBe('web_search_20250305');
    expect((sista.messages as unknown[]).length).toBe(2); // pausade svaret skickades med
  });
  it('ett annat fel än saknad modell är ett fel', async () => {
    const k: KlientLike = { messages: { create: async () => { throw Object.assign(new Error('overloaded'), { status: 529 }); } } };
    expect(await sokUrler({ namn: 'X', tillverkare: null }, k)).toEqual({ ok: false, skal: 'fel' });
  });
});

describe('mejlet till leverantören', () => {
  it('ämne och text är ifyllda, mottagaren fyller man i själv', () => {
    const l = mejlLank('HVXA 46', 'Statoil', 'Martin Lindqvist');
    expect(l.startsWith('mailto:?subject=')).toBe(true);
    const u = new URLSearchParams(l.slice('mailto:?'.length));
    expect(u.get('subject')).toBe('Säkerhetsdatablad för Statoil HVXA 46');
    expect(u.get('body')).toContain('Martin Lindqvist, Kompersmåla Skog AB');
    expect(new URLSearchParams(mejlLank('Statoil Hydraway', 'Statoil', null).slice(8)).get('subject')).toBe('Säkerhetsdatablad för Statoil Hydraway');
  });
});

import { avsnitt2, faraRad, faror, hKoder } from './kemikalier';
describe('farorna ur bladet', () => {
  it('H-koderna läses ur texten, en gång var, i nummerordning', () => {
    const t = 'AVSNITT 2: H225 Mycket brandfarlig. H 350 Kan orsaka cancer. H340, H304+H336, H360FD. EUH066. H411. H2O 1234 H999';
    expect(hKoder(t)).toEqual(['H225', 'H304', 'H336', 'H340', 'H350', 'H360FD', 'H411']);
    expect(hKoder('Klassificering: H350i')).toEqual(['H350i']);
  });
  it('BARA AVSNITT 2: ämnenas koder i avsnitt 3 och listan i avsnitt 16 räknas inte (svenska)', () => {
    const t = 'AVSNITT 1: Namnet på ämnet/blandningen Märkfärg för träd. ' +
      'AVSNITT 2: Farliga egenskaper 2.1 Klassificering Aerosol 1; H222, H229. Eye Irrit. 2; H319. 2.2 Märkningsuppgifter Varning. 2.3 Andra faror Inga kända. ' +
      'AVSNITT 3: Sammansättning/information om beståndsdelar Xylen 1–5 % Acute Tox. 4; H312, H332. Toluen <1 % Repr. 2; H361d. Kobolt Carc. 1B; H350. ' +
      'AVSNITT 16: Annan information H312 Skadligt vid hudkontakt. H331 Giftigt vid inandning. H350 Kan orsaka cancer.';
    expect(hKoder(t)).toEqual(['H222', 'H229', 'H319']);
  });
  it('engelska och tyska rubriker', () => {
    const en = 'SECTION 2: Hazards identification 2.1 Classification of the substance or mixture: not classified as hazardous according to Regulation (EC) No 1272/2008. 2.2 Label elements: none. ' +
      'SECTION 3: Composition/information on ingredients Urea 32.5 % … H314 H400';
    expect(hKoder(en)).toEqual([]);
    const de = 'ABSCHNITT 2: Mögliche Gefahren 2.1 Einstufung des Stoffs oder Gemischs Flam. Aerosol 1 H222 H229 STOT SE 3 H336 Aquatic Chronic 2 H411. ' +
      'ABSCHNITT 3: Zusammensetzung/Angaben zu Bestandteilen n-Hexan H225 H304 H361f H373';
    expect(hKoder(de)).toEqual(['H222', 'H229', 'H336', 'H411']);
  });
  it('gammal uppställning utan ordet "avsnitt"', () => {
    const t = '1. NAMN 2. FARLIGA EGENSKAPER Produkten är brandfarlig. Klassificering: Flam. Liq. 3; H226. Asp. Tox. 1; H304. 3. SAMMANSÄTTNING/INFORMATION OM BESTÅNDSDELAR Nafta H225 H350';
    expect(hKoder(t)).toEqual(['H226', 'H304']);
  });
  it('en innehållsförteckning hoppas över', () => {
    const t = 'Innehåll: 1 Namn 2 Farliga egenskaper 3 Sammansättning 4 Första hjälpen. ' +
      'AVSNITT 2: Farliga egenskaper 2.1 Klassificering Skin Sens. 1; H317. Aquatic Chronic 3; H412. Ytterligare text om märkningen. ' +
      'AVSNITT 3: Sammansättning H331 H350';
    expect(hKoder(t)).toEqual(['H317', 'H412']);
  });
  it('hittas inte avsnitt 2 läses hela bladet, som förut (hellre för många faror än för få)', () => {
    expect(avsnitt2('Skannat blad utan rubriker H225 H350')).toBeNull();
    expect(hKoder('Skannat blad utan rubriker H225 H350')).toEqual(['H225', 'H350']);
    expect(hKoder('AVSNITT 2: Farliga egenskaper H225 men avsnitt 3 saknas H350')).toEqual(['H225', 'H350']);
  });
  it('"2.3" och "se avsnitt 2" är ingen rubrik', () => {
    expect(avsnitt2('2.3 Andra faror och 12.3 sammansättning')).toBeNull();
  });
  it('bensin: cancer först, sedan lungorna, brandfarlig och miljö', () => {
    const f = faror(['H225', 'H304', 'H340', 'H350', 'H411']);
    expect(f.map(x => x.slag)).toEqual(['cancer', 'lungor', 'brand', 'miljo']);
    expect(f[0].koder).toEqual(['H340', 'H350']);
    expect(faraRad({ hKoder: ['H225', 'H340'] })).toBe('Kan ge cancer eller skada arvsmassan');
  });
  it('en vanlig hydraulolja har inget allvarligt; ett olästa blad säger inget', () => {
    expect(faraRad({ hKoder: ['H304', 'H412'] })).toBeNull();
    expect(faraRad({ hKoder: null })).toBeNull();
    expect(faraRad({ hKoder: ['H317', 'H334'] })).toBe('Kan ge allergi');
  });
  it('hydraulolja (H304) och spray (H336) står i produkten men är inte allvarliga i listan', () => {
    expect(faror(['H304']).map(f => [f.slag, f.allvarlig])).toEqual([['lungor', false]]);
    expect(faror(['H222', 'H336']).map(f => [f.slag, f.allvarlig])).toEqual([['brand', false], ['dasig', false]]);
    expect(faraRad({ hKoder: ['H304', 'H336'] })).toBeNull();
  });
  it('frätande (H314, H318) är allvarligt', () => {
    expect(faror(['H314']).map(f => [f.slag, f.allvarlig])).toEqual([['fratande', true]]);
    expect(faror(['H318'])[0].koder).toEqual(['H318']);
    expect(faraRad({ hKoder: ['H290', 'H314'] })).toBe('Frätande – skadar hud och ögon');
    expect(faraRad({ hKoder: ['H317', 'H314'] })).toBe('Kan ge allergi · Frätande – skadar hud och ögon');
  });
});
