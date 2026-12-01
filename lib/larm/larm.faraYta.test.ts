// FARA-YTOR: ett kort per inkörning (Martin 2026-12-01). Brant-ytan 1795709070601 på Brokamåla gav Giant ~40 kort 1 dec när GPS:en gick in och ut över kanten.
import { describe, expect, it } from 'vitest';
import { FARAYTA_UTE_MS, TOMT_LARM, arFaraYta, stegaLarm, type FaraYtaMinne, type LarmObjekt, type LarmState } from './larm';

const MIN = 60_000;
const brant = (inne: boolean, extra: Partial<LarmObjekt> = {}): LarmObjekt => ({ id: 'brant', kalla: 'yta', grupp: 'fara', namn: 'Brant', hash: 'h', avstandM: null, inne, ...extra });
const ledning = (d: number): LarmObjekt => ({ id: 'led', kalla: 'linje', grupp: 'fara', namn: 'El-ledning', hash: 'h', avstandM: d });
const varning = (d: number): LarmObjekt => ({ id: 'varn', kalla: 'symbol', grupp: 'fara', namn: 'Varning', hash: 'h', avstandM: d });

/** Kör en följd (tid i minuter, objekt) och ger utfallet per steg. */
function kor(foljd: [number, LarmObjekt[]][]) {
  let state: LarmState = TOMT_LARM; let minne: FaraYtaMinne = {};
  return foljd.map(([min, objekt]) => {
    const u = stegaLarm({ objekt, kvitt: new Map(), forareId: 'F', state, nuMs: min * MIN, faraYta: minne });
    state = u.state; minne = u.faraYta;
    return u;
  });
}

describe('fara-yta: ett kort per inkörning', () => {
  it('första inkörningen: kort och ljud som förut', () => {
    const [u] = kor([[0, [brant(true)]]]);
    expect(u.kort?.id).toBe('brant'); expect(u.ljud).toBe('nara'); expect(u.faraYtaInne).toBe(true);
  });

  it('kortet står kvar så länge maskinen är inne (ett sammanhängande besök)', () => {
    const r = kor([[0, [brant(true)]], [1, [brant(true)]], [2, [brant(true)]]]);
    for (const u of r) expect(u.kort?.id).toBe('brant');
    expect(r[1].ljud).toBeNull(); expect(r[2].ljud).toBeNull();   // ljudet bara vid inkörningen
  });

  it('GPS:en hoppar ut och in över kanten: ingen ny varning inom 30 min (Giants 40 kort)', () => {
    const r = kor([[0, [brant(true)]], [0.1, [brant(false)]], [0.2, [brant(true)]], [0.3, [brant(false)]], [0.4, [brant(true)]], [5, [brant(false)]], [6, [brant(true)]]]);
    expect(r[0].kort).not.toBeNull();
    expect(r[1].kort).toBeNull();
    expect(r[2].kort).toBeNull(); expect(r[2].ljud).toBeNull(); expect(r[2].faraYtaInne).toBe(true);   // inne igen: bara kanten
    expect(r[4].kort).toBeNull(); expect(r[6].kort).toBeNull(); expect(r[6].ljud).toBeNull();
    expect(r.filter((u) => u.kort).length).toBe(1);
  });

  it('ute minst 30 min (räknat från när maskinen senast var inne): ny inkörning ger kort och ljud igen', () => {
    const r = kor([[0, [brant(true)]], [1, [brant(false)]], [FARAYTA_UTE_MS / MIN, [brant(true)]]]);
    expect(r[2].kort?.id).toBe('brant'); expect(r[2].ljud).toBe('nara');
  });

  it('precis under 30 min ute: fortfarande dämpad', () => {
    const r = kor([[0, [brant(true)]], [1, [brant(false)]], [FARAYTA_UTE_MS / MIN - 0.5, [brant(true)]]]);
    expect(r[2].kort).toBeNull();
  });

  it('30 min räknas från när maskinen SENAST var inne, inte från första besöket', () => {
    const r = kor([[0, [brant(true)]], [20, [brant(true)]], [21, [brant(false)]], [40, [brant(true)]]]);   // senast inne 20 → ute 20 min
    expect(r[3].kort).toBeNull();
  });

  it('en ny inkörning inom 30 min förlänger tystnaden (varje besök räknas som senast inne)', () => {
    const r = kor([[0, [brant(true)]], [1, [brant(false)]], [25, [brant(true)]], [26, [brant(false)]], [50, [brant(true)]]]);   // 24 min sedan 26 → tyst
    expect(r[2].kort).toBeNull(); expect(r[4].kort).toBeNull();
  });

  it('fast röd kant så länge maskinen är inne, borta när den är ute', () => {
    const r = kor([[0, [brant(true)]], [1, [brant(false)]], [2, [brant(true)]], [3, [brant(false)]]]);
    expect(r.map((u) => u.faraYtaInne)).toEqual([true, false, true, false]);
  });

  it('två fara-ytor: var och en har sitt eget minne', () => {
    const andra = (inne: boolean) => brant(inne, { id: 'ejfram', namn: 'Ej framkomlig' });
    const r = kor([[0, [brant(true), andra(false)]], [1, [brant(false), andra(true)]], [2, [brant(true), andra(false)]]]);
    expect(r[1].kort?.id).toBe('ejfram');   // en annan yta: nytt kort
    expect(r[2].kort).toBeNull();            // samma brant som förut: dämpad
  });

  it('ledningar, linjer och punktfaror larmar som förut — alltid, varje närmande', () => {
    expect(arFaraYta(ledning(10))).toBe(false); expect(arFaraYta(varning(10))).toBe(false); expect(arFaraYta(brant(true))).toBe(true);
    const r = kor([[0, [ledning(30)]], [1, [ledning(80)]], [2, [ledning(30)]]]);
    expect(r[0].kort).not.toBeNull(); expect(r[2].kort).not.toBeNull(); expect(r[2].ljud).toBe('nara');
    const v = kor([[0, [varning(30)]], [1, [varning(80)]], [2, [varning(30)]]]);
    expect(v[2].kort).not.toBeNull();
  });

  it('en yta i en annan färggrupp (hänsyn, blött) påverkas inte av regeln', () => {
    const hansyn = (inne: boolean): LarmObjekt => ({ id: 'h', kalla: 'yta', grupp: 'natur', namn: 'Hänsyn', hash: 'h', avstandM: null, inne, forbjuden: true });
    const r = kor([[0, [hansyn(true)]]]);
    expect(r[0].faraYtaInne).toBe(false);
  });

  it('minnet glöms efter 30 min ute (inget växer för alltid)', () => {
    const r = kor([[0, [brant(true)]], [1, [brant(false)]], [40, [brant(false)]]]);
    expect(Object.keys(r[2].faraYta)).toEqual([]);
  });

  it('utan klocka (nuMs saknas) gäller den gamla regeln: kort vid varje inkörning', () => {
    let state: LarmState = TOMT_LARM; const ut: (string | null)[] = [];
    for (const inne of [true, false, true]) { const u = stegaLarm({ objekt: [brant(inne)], kvitt: new Map(), forareId: 'F', state }); state = u.state; ut.push(u.kort?.id ?? null); }
    expect(ut).toEqual(['brant', null, 'brant']);
  });

  it('Ej framkomlig (Röd yta) räknas som fara-yta; passage på väg rörs inte', () => {
    const ej = brant(true, { id: 'ej', namn: 'Ej framkomlig', forbjuden: true });
    const r = kor([[0, [ej]], [0.1, [{ ...ej, inne: false }]], [0.2, [ej]]]);
    expect(r[0].kort).not.toBeNull(); expect(r[2].kort).toBeNull();
  });
});

// Giants riktiga kort på brant-ytan 1795709070601 (Brokamåla), ur fart_logg `larm:visat`, svensk tid. Varje loggat kort = maskinen var inne vid den tiden;
// mellan dem antas den ute (20 s). Det är en UPPSKATTNING av efter: har maskinen i verkligheten varit inne mellan korten blir det färre, aldrig fler.
describe('Giants brant yta 30 nov och 1 dec (fart_logg)', () => {
  const tid = (hms: string) => { const [h, m, s] = hms.split(':').map(Number); return h * 60 + m + s / 60; };
  const dagen = (tider: string) => {
    const t = Array.from(new Set(tider.split(' '))).map(tid);   // kort i samma sekund är en batch, inte två inkörningar
    const foljd: [number, LarmObjekt[]][] = [];
    for (const m of t) { foljd.push([m, [brant(true)]]); foljd.push([m + 20 / 60, [brant(false)]]); }
    return kor(foljd).filter((u) => u.kort).length;
  };
  it('1 dec: 15 loggade kort blir högst 4', () => {
    expect(dagen('15:28:59 15:28:59 15:29:58 15:29:58 16:03:00 16:03:00 16:35:01 16:35:01 16:36:00 16:40:00 16:41:01 17:22:24 17:23:53 17:27:35 17:27:35')).toBe(4);
  });
  it('30 nov: 27 loggade kort blir högst 5', () => {
    expect(dagen('09:11:52 09:12:52 09:43:52 09:58:51 09:58:51 09:59:52 10:00:52 10:02:52 10:12:51 10:12:51 10:13:51 10:46:52 10:46:52 10:46:52 10:50:52 10:50:52 10:55:52 10:56:52 10:59:52 11:02:52 11:03:52 11:03:52 11:03:52 11:05:52 11:05:52 17:51:16 19:44:42')).toBe(5);
  });
});

