import { describe, it, expect } from 'vitest';
import { byggRapportVy, procentSomSummerar, enkeltBrak, heltal, datumSpann, kortDatum, omgangDelar } from './vy';
import type { MarkagarRapport, Slutdata } from './types';

// Husjönäs (objekt 11124938) — siffrorna ur prod 2026-10-21 och STATUS.md (Markägarrapport — verifierade siffror).
// Fördelningen är aggregate.ts:s grupper; volymerna är detalj_stock per grupp.
function husjonas(over: Partial<MarkagarRapport> = {}): MarkagarRapport {
  return {
    objekt: {
      objekt_id: '11124938', namn: 'Husjönäs 1:18 JE-G LRK -25', skogsagare: null, atgard: null,
      forsta_datum: '2026-02-16', operator: '–', maskin: '–',
    },
    oversikt: { yta_ha: null, yta_kalla: null, stammar: 1349, volym_m3sub: 678.4, virkesvarde_kr: 433163.2 },
    karta: { stammar: [] },
    tradslag: [
      { namn: 'Gran', volym_m3sub: 424.8, andel_pct: 62.6, stammar: 924, medeldiameter_cm: 25.2 },
      { namn: 'Tall', volym_m3sub: 239.4, andel_pct: 35.3, stammar: 359, medeldiameter_cm: 31.1 },
      { namn: 'Björk', volym_m3sub: 14.0, andel_pct: 2.1, stammar: 65, medeldiameter_cm: 20.1 },
      { namn: 'Övr löv', volym_m3sub: 0.1, andel_pct: 0, stammar: 1, medeldiameter_cm: 13 },
    ],
    rotrota: {
      stammar_med_rot: 235, bmav_count: 207, avkap_count: 28, grade9_count: 0,
      gran_stammar: 924, gran_med_rot: 235, pct_av_gran: (235 / 924) * 100,
      rotpaverkad_volym_m3: 0, rotpaverkad_pct: 0, vardeforlust_kr: -26382, vardeforlust_pct: 0, rotandel_pct: 0,
    },
    avkap_skicklighet: {
      totalt: 28, lyckade: 23, raddat_kr: 2597.4, raddad_volym_m3: 0,
      utfall: { lyckad: 23, misslyckad: 0, avkap_igen: 0, ovrigt: 5 },
    },
    fordelning: [
      { grupp: 'Timmer', volym_m3sub: 378.8, volym_andel_pct: 0, varde_kr: 0, varde_andel_pct: 0 },
      { grupp: 'Kubb', volym_m3sub: 138.6, volym_andel_pct: 0, varde_kr: 0, varde_andel_pct: 0 },
      { grupp: 'Massa', volym_m3sub: 146.8, volym_andel_pct: 0, varde_kr: 0, varde_andel_pct: 0 },
      { grupp: 'Energi', volym_m3sub: 12.4, volym_andel_pct: 0, varde_kr: 0, varde_andel_pct: 0 },
      { grupp: 'Övrigt', volym_m3sub: 1.8, volym_andel_pct: 0, varde_kr: 0, varde_andel_pct: 0 },
    ],
    timmer_top2: [],
    stubbar: { behandlade: 0, totalt: 0 },
    sortiment: [],
    ...over,
  };
}

describe('Husjönäs — facit (utan slutdata)', () => {
  const vy = byggRapportVy(husjonas());

  it('svaret: inga kronor, inga volymer', () => {
    expect(vy.huvud).toBe('Husjönäs 1:18 JE-G LRK -25');
    expect(vy.svar).toBe('Så gick avverkningen');
    expect(vy.underSvar).toBe('1 349 träd');
    expect(JSON.stringify(vy)).not.toMatch(/kr\b|m³|kubikmeter/);
  });

  it('virket: fyra grupper mörkast först, bara ungefärlig procent som summerar till 100', () => {
    const r = vy.virket!.rader;
    expect(r.map(x => x.namn)).toEqual(['Timmer', 'Kubb', 'Massaved', 'Övrigt']);
    expect(r.map(x => x.hoger)).toEqual(['ca 56 %', 'ca 20 %', 'ca 22 %', 'ca 2 %']);
    expect(r.every(x => x.hogerUnder === undefined)).toBe(true);
    expect(vy.virket!.not).toBe('Ungefärligt – skördarens mätning. Det officiella är Vidas mätbesked.');
  });

  it('träden: räknat i träd, björk och övrigt löv ihop', () => {
    const r = vy.trad!.rader;
    expect(r.map(x => `${x.namn}|${x.hoger}|${x.under}`)).toEqual([
      'Gran|924 träd|25 cm tjock i snitt',
      'Tall|359 träd|31 cm tjock i snitt',
      'Björk och annat löv|66 träd|20 cm tjock i snitt',
    ]);
  });

  it('granarna: 3 av 4 friska, ingen jämförelse med Sverige, rötan som kapades bort i ord', () => {
    const g = vy.granar!;
    expect(g.bild).toEqual({ friska: 3, rotade: 1 });
    expect(g.rubrik).toBe('3 av 4 granar var friska');
    expect(g.text).toBe('1 av 4 var rutten i roten.');
    expect(g.avkap).toBe('På 23 granar kapade föraren bort den ruttna biten, så att resten av stammen blev timmer.');
  });

  it('utan slutdata: inga av de nya delarna', () => {
    expect([vy.nar, vy.matning, vy.hansyn, vy.kontakt, vy.grovlek]).toEqual([null, null, null, null, null]);
    expect(vy.mottagare).toBeNull();
    expect(vy.knapp).toBe('Skicka till markägaren');
  });
});

// Akelius Tåget (11208196) — siffrorna ur prod 2026-12-01 (detalj_stam, kalibrering_kontroller, apteringsfönstret).
const TAGET_SLUT: Slutdata = {
  omgangar: [
    { fran: '2026-08-11', till: '2026-08-13', stammar: 1563, lat: 56.5669, lng: 14.98 },
    { fran: '2026-09-01', till: '2026-09-08', stammar: 3920, lat: 56.5731, lng: 14.98 },
  ],
  grovlek: [
    { fran_cm: 0, till_cm: 20, stammar: 2172 }, { fran_cm: 20, till_cm: 30, stammar: 2220 },
    { fran_cm: 30, till_cm: 40, stammar: 933 }, { fran_cm: 40, till_cm: 50, stammar: 142 }, { fran_cm: 50, till_cm: null, stammar: 16 },
  ],
  grova_barr: { totalt: 1030, timmer: 981 },
  bjork: { Massa: 105.7, Övrigt: 1.8 },
  kontroller: 7,
  langder: { bedomda: 19511, utanfor: 34 },
  grot: { anpassad: true, hamtad: null },
  hansyn: [{ typ: 'Kulturlämning', antal: 3 }, { typ: 'Kulturstubbe', antal: 1 }, { typ: 'Naturhänsyn', antal: 1 }],
  foton: [{ url: 'https://x/foto.jpg', typ: 'Kulturlämning', kommentar: null }],
  avlagg: 3,
  skotning_klar: '2026-09-21',
  skordning_klar: '2026-08-12',
  bolag: 'Vida',
  inkopare: { namn: 'Jan-Erik Gustafsson', tel: null },
  kontakt: { namn: 'Martin', tel: '070-000 00 00' },
  egenkontroll: 'pagaende',
};

describe('Akelius Tåget — slutrapporten', () => {
  const d = husjonas({
    objekt: { objekt_id: '11208196', namn: '400763 Akelius Tåget SA -26', skogsagare: 'Akelius', atgard: null, forsta_datum: '2026-08-11', operator: '–', maskin: '–' },
    oversikt: { yta_ha: 9.5, yta_kalla: 'objekt.areal', stammar: 5483, volym_m3sub: 2189, virkesvarde_kr: 1300000 },
    slut: TAGET_SLUT,
  });
  const vy = byggRapportVy(d);

  it('mottagaren och svaret', () => {
    expect(vy.mottagare).toBe('Till Vida inför mötet med Akelius');
    expect(vy.knapp).toBe('Skicka till Vida');
    expect(vy.svar).toBe('Avverkningen är klar');
    expect(vy.underSvar).toBe('5 483 träd på 9,5 hektar');
  });

  it('aldrig kronor eller volymer, aldrig "vanligt i Sverige" eller "avverkad i"', () => {
    const allt = JSON.stringify(vy);
    expect(allt).not.toMatch(/\bkr\b|m³|kubikmeter|vanligt i Sverige|avverkad i/);
  });

  it('två omgångar: södra i augusti, norra i september, med månaden på kartan', () => {
    expect(vy.nar!.rader.map(r => `${r.namn}|${r.under ?? ''}|${r.hoger}`)).toEqual([
      'Avverkat 11–13 aug|södra delen|1 563 träd',
      'Avverkat 1–8 sep|norra delen|3 920 träd',
      'Allt virke är framkört|till 3 avlägg vid vägen|21 sep',
      'Riset ligger i högar|tas ut som bränsle (GROT)|',
    ]);
    expect(vy.kartEtiketter.map(e => e.text)).toEqual(['Augusti', 'September']);
  });

  it('virket: grova barrträd och björken i ord', () => {
    expect(vy.virket!.fakta).toEqual([
      '95 % av de grova granarna och tallarna gav timmer. Grova = minst 30 cm tjocka.',
      'Björken blev massaved.',
    ]);
  });

  it('mätningen: kontrollerna räknas, längderna säger hur många som låg utanför', () => {
    expect(vy.matning!.rader.map(r => `${r.namn}|${r.hoger}|${r.hogerUnder ?? ''}`)).toEqual([
      'Skördarens mätning kontrollerades|7 gånger|',
      'Stockarnas längd|99,8 %|34 av 19 511 utanför',
    ]);
    // Aldrig "godkänd" — en enskild kontroll godkänns inte.
    expect(JSON.stringify(vy.matning)).not.toMatch(/godkän/i);
  });

  it('grovleken: fem klasser, längsta stapeln = den största klassen', () => {
    const g = vy.grovlek!.rader;
    expect(g.map(r => `${r.namn}|${r.hoger}`)).toEqual([
      'under 20 cm|2 172 träd', '20–30 cm|2 220 träd', '30–40 cm|933 träd', '40–50 cm|142 träd', '50 cm och grövre|16 träd',
    ]);
    expect(g[1].andel).toBe(1);
  });

  it('hänsynen, foto och kontakt — ingen certifieringstext', () => {
    expect(vy.hansyn!.rader.map(r => `${r.namn}|${r.hoger}`)).toEqual(['Kulturlämning|3 st', 'Kulturstubbe|1 st', 'Naturhänsyn|1 st']);
    expect(vy.hansyn!.foton).toEqual([{ url: 'https://x/foto.jpg', text: 'Kulturlämning' }]);
    expect(JSON.stringify(vy)).not.toMatch(/certifi|PEFC|FSC/i);
    expect(vy.kontakt!.rader.map(r => `${r.namn}|${r.under}|${r.hoger}`)).toEqual([
      'Kompersmåla Skog|Martin|070-000 00 00', 'Vida|Jan-Erik Gustafsson|',
    ]);
  });

  it('innan du skickar: egenkontrollen och GROT-avtalet', () => {
    expect(vy.innanSkicka).toEqual(['Egenkontrollen är inte klar.', 'Vida ska bekräfta GROT-avtalet skriftligt.']);
  });

  it('alla längder inom fönstret: "alla"', () => {
    const v = byggRapportVy({ ...d, slut: { ...TAGET_SLUT, langder: { bedomda: 100, utanfor: 0 } } });
    expect(v.matning!.rader[1].hoger).toBe('alla');
  });

  it('inte framkört: "pågår", aldrig ett påhittat datum; ingen kontroll = ingen rad', () => {
    const v = byggRapportVy({ ...d, slut: { ...TAGET_SLUT, skotning_klar: null, kontroller: null, egenkontroll: 'klar', grot: { anpassad: false, hamtad: null } } });
    expect(v.nar!.rader.find(r => r.nyckel === 'framkort')!.hoger).toBe('pågår');
    expect(v.matning!.rader.map(r => r.nyckel)).toEqual(['langder']);
    expect(v.innanSkicka).toEqual([]);
  });
});

describe('datum och delar', () => {
  it('datumspann', () => {
    expect(datumSpann('2026-08-11', '2026-08-13')).toBe('11–13 aug');
    expect(datumSpann('2026-08-28', '2026-09-02')).toBe('28 aug – 2 sep');
    expect(datumSpann('2026-08-11', '2026-08-11')).toBe('11 aug');
    expect(kortDatum('2026-09-21')).toBe('21 sep');
  });
  it('omgångarnas läge: bara när varje omgång får ett eget ord', () => {
    expect(omgangDelar([{ lat: 56.0, lng: 15 }, { lat: 56.01, lng: 15 }])).toEqual(['södra', 'norra']);
    expect(omgangDelar([{ lat: 56.0, lng: 15 }, { lat: 56.0, lng: 15.05 }])).toEqual(['västra', 'östra']);
    expect(omgangDelar([{ lat: 56.0, lng: 15 }])).toEqual([null]);
    expect(omgangDelar([{ lat: null, lng: null }, { lat: 56, lng: 15 }])).toEqual([null, null]);
  });
});

describe('procentSomSummerar', () => {
  it('summerar alltid till 100', () => {
    for (const v of [[1, 1, 1], [56, 20, 22, 2], [378.8, 138.6, 146.8, 14.2], [10, 0, 0], [3, 3, 3, 1]]) {
      expect(procentSomSummerar(v).reduce((s, x) => s + x, 0)).toBe(100);
    }
  });
  it('nollsumma ger nollor', () => {
    expect(procentSomSummerar([0, 0])).toEqual([0, 0]);
  });
});

describe('enkeltBrak', () => {
  it('väljer minsta nämnare inom 3 procentenheter', () => {
    expect(enkeltBrak(0.746)).toEqual({ friska: 3, av: 4 });
    expect(enkeltBrak(0.5)).toEqual({ friska: 1, av: 2 });
    expect(enkeltBrak(0.9)).toEqual({ friska: 9, av: 10 });
  });
  it('ingen röta eller bara röta är inget bråk', () => {
    expect(enkeltBrak(1)).toBeNull();
    expect(enkeltBrak(0)).toBeNull();
  });
  it('nästan alla friska ger aldrig "alla friska" som bild', () => {
    // 0,99: 2/2, 3/3 … skulle betyda inga rötade; inget bråk passar → procent i stället.
    expect(enkeltBrak(0.99)).toBeNull();
  });
});

describe('fallen runt', () => {
  it('ingen röta: alla granar friska, inga rader', () => {
    const d = husjonas();
    d.rotrota = { ...d.rotrota, gran_med_rot: 0, pct_av_gran: 0, vardeforlust_kr: 0 };
    d.avkap_skicklighet = { ...d.avkap_skicklighet, totalt: 0, raddat_kr: 0 };
    const g = byggRapportVy(d).granar!;
    expect(g.rubrik).toBe('Alla granar var friska');
    expect(g.bild).toBeNull();
    expect(g.text).toBeNull();
  });

  it('inga granar: ingen granfråga alls', () => {
    const d = husjonas();
    d.rotrota = { ...d.rotrota, gran_stammar: 0, gran_med_rot: 0 };
    expect(byggRapportVy(d).granar).toBeNull();
  });

  it('nästan alla friska: procent i stället för bild', () => {
    const d = husjonas();
    d.rotrota = { ...d.rotrota, gran_stammar: 1000, gran_med_rot: 10 };
    const g = byggRapportVy(d).granar!;
    expect(g.bild).toBeNull();
    expect(g.rubrik).toBe('99 % av granarna var friska');
    expect(g.text).toBe('1 % var rutten i roten.');
  });

  it('en grupp med 0 m³ visas inte', () => {
    const d = husjonas();
    d.fordelning = d.fordelning.filter(f => f.grupp !== 'Kubb');
    const r = byggRapportVy(d).virket!.rader;
    expect(r.map(x => x.namn)).toEqual(['Timmer', 'Massaved', 'Övrigt']);
    expect(r.reduce((s, x) => s + Number(x.hoger.replace('ca ', '').replace(' %', '')), 0)).toBe(100);
  });

  it('bara björk eller bara annat löv får rätt namn', () => {
    const d = husjonas();
    d.tradslag = d.tradslag.filter(t => t.namn !== 'Björk');
    expect(byggRapportVy(d).trad!.rader.map(r => r.namn)).toContain('Annat löv');
    const e = husjonas();
    e.tradslag = e.tradslag.filter(t => t.namn !== 'Övr löv');
    expect(byggRapportVy(e).trad!.rader.map(r => r.namn)).toContain('Björk');
  });
});

describe('format', () => {
  it('heltal med mellanslag och riktigt minustecken', () => {
    expect(heltal(433163.2)).toBe('433 163');
    expect(heltal(-26382)).toBe('−26 382');
    expect(heltal(0.4)).toBe('0');
  });
});
