// @vitest-environment jsdom
// Trakt-kortet (steg 4K-2: flyttat ur components/planering/PlannerKarna.tsx): ett kort för Vidas yta/avlägg, eget område eller rågång. Komponenten äger inget tillstånd.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import TraktInfoKort from './TraktInfoKort';
import { byggTraktKort } from '@/lib/traktGeometri';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const hansyn = () => byggTraktKort({ _lager: 'L_TILLAGGSYTOR', _typ: 'hänsynsyta', LOPNR: 3, FLBESKR: 'Kant mot vatten O', ATGARD: 'Lämna kantzon mot sjön', 'SHAPE.STAr': 2400 });
const avlagg = () => byggTraktKort({ _lager: 'L_TILLAGGSPUNKTER', _typ: 'punkt', FLBESKR: 'Virkesavlägg', EXTRA_LABE: '01-1' });

function props(over: Record<string, any> = {}) {
  return {
    traktInfo: hansyn(), traktStapel: { for: null, extra: [] }, traktKortNyckel: 'hansyn:3', traktKortVida: null, kortPortal: (n: any) => n,
    ytaMedia: {}, ytaMediaFel: null, ytaMediaSparar: false, tractAnalysis: {}, tmaResults: {}, markers: [], vidaAvverkas: { avverkas: new Set(), kanMarkera: false },
    kk: { rader: [], viktigtStod: false, lagg: vi.fn(), andra: vi.fn(), radera: vi.fn() }, linjeRed: { dolt: {}, visaVidaOriginal: vi.fn() },
    objektNumrering: { visaGransNummer: false, gransNr: new Map(), visaZonNummer: false, zonNr: new Map() }, objektListaVal: true, isAdminRiktig: false,
    currentMedarbetare: { id: 'p1' }, valtObjekt: { id: 'o1', namn: 'Trakten' }, skotarLass: { avlagg: [], lass: [], avslut: null }, skotarLassAktiv: false,
    isRecordingAudio: false, recordingSeconds: 0, recordingYtaNyckel: null, pendingFotoNyckelRef: { current: null }, ytaFotoInputRef: { current: null },
    stangTraktKort: vi.fn(), tillbakaTillLista: undefined, deleteMarker: vi.fn(), raderaJusterade: vi.fn(), raderaFraga: false, setRaderaFraga: vi.fn(), setFullscreenPhoto: vi.fn(),
    raderaYtaMedia: vi.fn(), sparaYtaMediaText: vi.fn(), toggleYtaAudioRecording: vi.fn(), justeraGrans: vi.fn(), startaHornEdit: vi.fn(), redigeraGransNummer: vi.fn(),
    runVolymBerakning: vi.fn(), korTraktAnalysPolygon: vi.fn(), malbildRoll: 'skordare', ...over,
  };
}
function visa(over: Record<string, any> = {}) {
  const cont = document.createElement('div'); document.body.appendChild(cont);
  const p = props(over);
  act(() => { createRoot(cont).render(<TraktInfoKort {...(p as any)} />); });
  return { cont, p };
}
const t = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
beforeEach(() => { document.body.innerHTML = ''; });

describe('TraktInfoKort', () => {
  it('ritar inget när inget kort är öppet', () => {
    expect(visa({ traktInfo: null }).cont.innerHTML).toBe('');
  });

  it('Vidas hänsynsyta: ett kort med ytans brickrubrik och Vidas kommentar, och ✕ anropar sidans stangTraktKort', () => {
    const { p } = visa();
    expect(t('trakt-kort')).not.toBeNull();
    expect(document.body.textContent).toContain('Hänsyn 3');
    expect(document.body.textContent).toContain('Lämna kantzon mot sjön');
    act(() => { (t('kartkort-stang') ?? document.querySelector('[aria-label="Stäng"]') as HTMLElement).click(); });
    expect(p.stangTraktKort).toHaveBeenCalled();
  });

  it('ett avlägg: kortet heter Avlägg med Vidas nummer', () => {
    visa({ traktInfo: avlagg(), traktKortNyckel: null });
    expect(t('trakt-kort')).not.toBeNull();
    expect(document.body.textContent).toContain('Avlägg');
  });

  it('överlappande ytor staplas i samma kort: stapeln gäller bara när den hör till just det kortet', () => {
    const huvud = hansyn();
    const andra = byggTraktKort({ _lager: 'L_TILLAGGSYTOR', _typ: 'hänsynsyta', LOPNR: 4, FLBESKR: 'Sumpskog O', 'SHAPE.STAr': 900 });
    visa({ traktInfo: huvud, traktStapel: { for: huvud, extra: [{ kort: andra, nyckel: 'hansyn:4' }] } });
    expect(document.querySelectorAll('[data-testid="kartkort-stapel-del"]').length).toBe(1);
    document.body.innerHTML = '';
    visa({ traktInfo: huvud, traktStapel: { for: hansyn(), extra: [{ kort: andra, nyckel: 'hansyn:4' }] } });   // annat kort = ingen stapel
    expect(document.querySelectorAll('[data-testid="kartkort-stapel-del"]').length).toBe(0);
  });

  it('kortet går genom kortPortal (minikartan flyttar det till fönstret)', () => {
    const portal = vi.fn((n: any) => n);
    visa({ kortPortal: portal });
    expect(portal).toHaveBeenCalled();
  });
});

const traktdel = () => byggTraktKort({ _lager: 'L_TRAKTDEL', TRDEL_NR_K: '0526', FLBESKR: 'Första gallring', 'SHAPE.STAr': 55000 });
const vidaDel = { key: 'traktdel:0526', synthId: 'vida-td:1', ringLatLon: [{ lat: 56.3, lon: 14.4 }, { lat: 56.31, lon: 14.4 }, { lat: 56.31, lon: 14.41 }] };
const egetOmrade = () => ({ ...traktdel(), kategori: 'omrade', rubrik: 'Område 1', nr: '1', kalla: 'Kompersmåla Skog' } as any);
const gransMarkor = [{ id: 'b1', isLine: true, lineType: 'boundary', fromVidaTd: 'a' }, { id: 'b2', isLine: true, lineType: 'boundary', fromVidaTd: 'b' }];
const klick = (id: string) => act(() => { t(id)!.click(); });

describe('TraktInfoKort — planerarens knappar och brytare', () => {
  it('Vidas traktdel: Beräkna volym och (bara för riktig admin) Justera gräns finns bara i planeringsläget', () => {
    const { p } = visa({ traktInfo: traktdel(), traktKortNyckel: null, traktKortVida: vidaDel, isAdminRiktig: true });
    expect(t('trakt-kort-berakna-volym')).not.toBeNull();
    klick('trakt-kort-justera-gran');
    expect(p.justeraGrans).toHaveBeenCalledWith('traktdel:0526');
    document.body.innerHTML = '';
    visa({ traktInfo: traktdel(), traktKortNyckel: null, traktKortVida: vidaDel, isAdminRiktig: false });
    expect(t('trakt-kort-berakna-volym')).not.toBeNull();
    expect(t('trakt-kort-justera-gran')).toBeNull();
    document.body.innerHTML = '';
    visa({ traktInfo: traktdel(), traktKortNyckel: null, traktKortVida: vidaDel, isAdminRiktig: true, objektListaVal: false });   // maskinläge: inga planeringsknappar
    expect(t('trakt-kort-berakna-volym')).toBeNull();
    expect(t('trakt-kort-justera-gran')).toBeNull();
  });

  it('Avverkas – larma inte: bara på en hänsynsyta (inte på en annan yta med en hänsynsnyckel), bara för admin i planeringsläget', () => {
    const avv = { avverkas: new Set(['hansyn:3']), tillganglig: true, sparar: null, fel: null, satt: vi.fn() };
    visa({ traktInfo: hansyn(), traktKortNyckel: 'hansyn:3', vidaAvverkas: avv, isAdminRiktig: true });
    expect(t('trakt-kort-avverkas')).not.toBeNull();
    document.body.innerHTML = '';
    visa({ traktInfo: traktdel(), traktKortNyckel: 'hansyn:3', vidaAvverkas: avv, isAdminRiktig: true });
    expect(t('trakt-kort-avverkas')).toBeNull();
    document.body.innerHTML = '';
    visa({ traktInfo: hansyn(), traktKortNyckel: 'hansyn:3', vidaAvverkas: avv, isAdminRiktig: false });
    expect(t('trakt-kort-avverkas')).toBeNull();
  });

  it('eget område: Radera frågar när fler justerade delar finns, och svaret går till sidans raderaJusterade (Bara den här = false, Alla = true)', () => {
    const vida = { ...vidaDel, boundaryMarkerId: 'b1' };
    const { p } = visa({ traktInfo: egetOmrade(), traktKortNyckel: null, traktKortVida: vida, isAdminRiktig: true, markers: gransMarkor });
    klick('trakt-kort-radera');
    expect(p.setRaderaFraga).toHaveBeenCalledWith(true);
    expect(p.deleteMarker).not.toHaveBeenCalled();
    document.body.innerHTML = '';
    const b = visa({ traktInfo: egetOmrade(), traktKortNyckel: null, traktKortVida: vida, isAdminRiktig: true, markers: gransMarkor, raderaFraga: true });
    klick('trakt-kort-radera-denna');
    expect(b.p.raderaJusterade).toHaveBeenLastCalledWith('b1', false);
    klick('trakt-kort-radera-alla');
    expect(b.p.raderaJusterade).toHaveBeenLastCalledWith('b1', true);
    klick('trakt-kort-radera-avbryt');
    expect(b.p.setRaderaFraga).toHaveBeenCalledWith(false);
  });

  it('eget område med bara en justerad del: Radera raderar direkt och stänger kortet (ingen fråga)', () => {
    const vida = { ...vidaDel, boundaryMarkerId: 'b1' };
    const { p } = visa({ traktInfo: egetOmrade(), traktKortNyckel: null, traktKortVida: vida, isAdminRiktig: true, markers: [gransMarkor[0]] });
    klick('trakt-kort-radera');
    expect(p.deleteMarker).toHaveBeenCalledWith('b1');
    expect(p.stangTraktKort).toHaveBeenCalled();
    expect(p.setRaderaFraga).not.toHaveBeenCalled();
  });
});
