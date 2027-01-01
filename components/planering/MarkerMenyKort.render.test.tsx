// @vitest-environment jsdom
// Markeringsmenyn (steg 4K-2: flyttad ur components/planering/PlannerKarna.tsx): kortet för en egen symbol, linje, zon eller pil. Komponenten äger inget tillstånd — allt kommer som props
// från sidan. Här prövas att den ritar rätt kort för rätt markering, och att knapparna anropar sidans funktioner (inte något eget).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import MarkerMenyKort from './MarkerMenyKort';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const symbol = { id: 'm1', isMarker: true, type: 'highstump', x: 10, y: 10, lat: 56.1, lng: 15.1 };
const linje = { id: 'l1', isLine: true, lineType: 'mainRoad', path: [{ x: 0, y: 0 }, { x: 5, y: 5 }] };
const grans = { id: 'b1', isLine: true, lineType: 'boundary', path: [{ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 5, y: 0 }] };

function props(over: Record<string, any> = {}) {
  const gemensamt: Record<string, any> = {
    GALLRING_TRADSLAG: [], arrowTypes: [], zoneTypes: [], lineTypes: [{ id: 'mainRoad', name: 'Basväg' }],
    markerTypes: [{ id: 'highstump', name: 'Högstubbe' }],
    markers: [symbol, linje, grans], markerMenuOpen: 'm1',
    objektNumrering: { visaGransNummer: false, gransNr: new Map(), visaZonNummer: false, zonNr: new Map() },
    kk: { rader: [], viktigtStod: false, lagg: vi.fn(), andra: vi.fn(), radera: vi.fn() },
    kortPortal: (n: any) => n, valtObjekt: { id: 'o1', namn: 'Trakten' }, currentMedarbetare: { id: 'p1' }, isAdminRiktig: false,
    objektListaVal: true, skotarLassAktiv: false, skotarLass: { avlagg: [], lass: [], avslut: null },
    viktigtNycklar: new Set<string>(), klaraSymboler: new Set<string>(), dampaPa: false,
    lokalFotoFor: () => null, fileInputRef: { current: null }, renderIcon: () => null, getIconBackground: () => '#000', getIconBorder: () => '#fff',
    gallringFarg: () => '#0f0', formatLength: () => '0 m', pathMeters: () => 0, svgToLatLon: () => ({ lat: 0, lng: 0 }),
    editingNoteId: null, newNoteText: '', pendingNewNoteId: null, recordingMarkerId: null, recordingNoteId: null, recordingSeconds: 0, isRecordingAudio: false,
    setMarkerMenuOpen: vi.fn(), setMarkers: vi.fn(), setEditingMarker: vi.fn(), setEditingNoteId: vi.fn(), setNewNoteText: vi.fn(), setPendingNewNoteId: vi.fn(),
    setPendingPhotoMarkerId: vi.fn(), setFullscreenPhoto: vi.fn(), setCurrentDrawCoords: vi.fn(), setCurrentPath: vi.fn(), setDrawPaused: vi.fn(), setDrawType: vi.fn(), setIsDrawMode: vi.fn(),
    deleteMarker: vi.fn(), deleteMarkerFromDb: vi.fn(), deleteAudioFromStorage: vi.fn(), saveMarkerToDb: vi.fn(), saveToHistory: vi.fn(), medKommentarFraga: vi.fn(),
    checkRoadSafety: vi.fn(), getEdgeDistance: vi.fn(), getIntersectionDistance: vi.fn(), numreraOmBasvagar: vi.fn(), redigeraGransNummer: vi.fn(), startaRisaMarkering: vi.fn(),
    taBortRisaDel: vi.fn(), stopAnyRecording: vi.fn(), toggleMarkerAudioRecording: vi.fn(), toggleNoteAudioRecording: vi.fn(), vaxlaKlarSymbol: vi.fn(), tillbakaTillLista: undefined,
  };
  return { ...gemensamt, ...over };
}
function visa(over: Record<string, any> = {}) {
  const cont = document.createElement('div'); document.body.appendChild(cont);
  const p = props(over);
  act(() => { createRoot(cont).render(<MarkerMenyKort {...(p as any)} />); });
  return { cont, p };
}
const t = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
beforeEach(() => { document.body.innerHTML = ''; });

describe('MarkerMenyKort', () => {
  it('ritar inget när ingen markering är öppen, markeringen saknas eller är en egen traktgräns (den öppnas i trakt-kortet)', () => {
    expect(visa({ markerMenuOpen: null }).cont.innerHTML).toBe('');
    expect(visa({ markerMenuOpen: 'finns-inte' }).cont.innerHTML).toBe('');
    expect(visa({ markerMenuOpen: 'b1' }).cont.innerHTML).toBe('');
  });

  it('en egen symbol: kortet har symbolens namn och grupp, och Ta bort anropar sidans deleteMarker med markeringens id', () => {
    const { p } = visa();
    expect(t('marker-kort')).not.toBeNull();
    expect(t('kartkort-namn')!.textContent).toBe('Högstubbe · Natur');
    act(() => { t('marker-kort-ta-bort')!.click(); });
    expect(p.deleteMarker).toHaveBeenCalledWith('m1');
  });

  it('stäng-knappen anropar setMarkerMenuOpen(null) (kortet äger inte sin egen synlighet)', () => {
    const { p } = visa();
    act(() => { (t('kartkort-stang') ?? document.querySelector('[aria-label="Stäng"]') as HTMLElement).click(); });
    expect(p.setMarkerMenuOpen).toHaveBeenCalledWith(null);
  });

  it('en väg (basväg) visar vägens namn, och Numrera om basvägar finns bara i planeringsläget', () => {
    visa({ markerMenuOpen: 'l1' });
    expect(t('kartkort-namn')!.textContent).toContain('Basväg');
    expect(t('marker-kort-numrera-om')).not.toBeNull();
    document.body.innerHTML = '';
    visa({ markerMenuOpen: 'l1', objektListaVal: false });
    expect(t('marker-kort-numrera-om')).toBeNull();
  });

  it('kortet går genom kortPortal (minikartan flyttar det till fönstret)', () => {
    const portal = vi.fn((n: any) => n);
    visa({ kortPortal: portal });
    expect(portal).toHaveBeenCalled();
  });
});

describe('MarkerMenyKort — kommentarsfältet', () => {
  const oppnaKommentar = () => { act(() => { t('kartkort-kommentar-ny')!.click(); }); };
  it('Viktigt-fältet finns bara när databasen har kolumnen (kk.viktigtStod)', () => {
    visa({ kk: { rader: [], viktigtStod: false, lagg: vi.fn(), andra: vi.fn(), radera: vi.fn() } });
    oppnaKommentar();
    expect(document.querySelector('[data-testid^="kartkort-kommentar-viktigt"]')).toBeNull();
    document.body.innerHTML = '';
    visa({ kk: { rader: [], viktigtStod: true, lagg: vi.fn(), andra: vi.fn(), radera: vi.fn() } });
    oppnaKommentar();
    expect(document.querySelector('[data-testid^="kartkort-kommentar-viktigt"]')).not.toBeNull();
  });
});
