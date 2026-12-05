// @vitest-environment jsdom
// "Kommentarer utan symbol" (Martin 2026-12-05): text, vem och när, vad raderingsloggen vet; Återställ symbolen / Ta bort kommentaren.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import ForaldralosaKommentarer from './ForaldralosaKommentarer';
import type { ForaldralosKommentar, RaderingsLogg } from '@/lib/markeringSkydd';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const t = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const alla = (id: string) => Array.from(document.querySelectorAll(`[data-testid="${id}"]`)) as HTMLElement[];
const klick = (el: Element | null) => act(() => { (el as HTMLElement).click(); });

const grupp = (markerId: string, skapadAv = 'm1'): ForaldralosKommentar => ({
  nyckel: `marker:${markerId}`, markerId,
  kommentarer: [{ id: `k${markerId}`, objekt_id: 'o1', yta_nyckel: `marker:${markerId}`, text: 'Här kör vi inte när det är mörkt', viktigt: null, skapad_av: skapadAv, namn: 'Martin Hjert', skapad_at: '2026-11-01T10:00:00Z', andrad_at: '2026-11-01T10:00:00Z', vantar: false }],
});
const logg = (markerId: string, o: Partial<RaderingsLogg> = {}): RaderingsLogg => ({
  marker_id: markerId, typ: 'symbol', data: { id: Number(markerId), type: 'culturemonument', isMarker: true, x: 3, y: 4 }, raderad_at: '2026-11-23T18:48:00Z',
  raderad_av_namn: 'Stefan', raderad_maskin: 'H8E -26', raderad_vy: 'korvy', ...o,
});

function visa(p: Partial<React.ComponentProps<typeof ForaldralosaKommentarer>> = {}) {
  const cont = document.createElement('div'); document.body.appendChild(cont);
  const root = createRoot(cont);
  const fn = { onAterstall: vi.fn(), onTaBort: vi.fn(), onStang: vi.fn() };
  act(() => { root.render(<ForaldralosaKommentarer grupper={[grupp('1795700000001')]} logg={[logg('1795700000001')]} minId="m1" arAdmin={false} {...fn} {...p} />); });
  return fn;
}
beforeEach(() => { document.body.innerHTML = ''; });

describe('ForaldralosaKommentarer', () => {
  it('visar kommentarens text, vem och när, och vad loggen vet om symbolen', () => {
    visa();
    const txt = document.body.textContent ?? '';
    expect(txt).toContain('Här kör vi inte när det är mörkt');
    expect(txt).toContain('Martin');
    expect(t('foraldralos-raderad')!.textContent).toContain('av Stefan');
    expect(t('foraldralos-raderad')!.textContent).toContain('från körvyn');
  });
  it('Återställ symbolen lämnar loggraden; Ta bort kommentaren lämnar gruppen', () => {
    const f = visa({ arAdmin: true });
    klick(t('foraldralos-aterstall')); expect(f.onAterstall).toHaveBeenCalledTimes(1);
    expect(f.onAterstall.mock.calls[0][0].markerId).toBe('1795700000001'); expect(f.onAterstall.mock.calls[0][1].marker_id).toBe('1795700000001');
    klick(t('foraldralos-ta-bort')); expect(f.onTaBort).toHaveBeenCalledTimes(1);
  });
  it('utan data i loggen finns ingen Återställ (symbolen går inte att lägga tillbaka); loggen läses/fel sägs', () => {
    visa({ logg: [logg('1795700000001', { data: null })] });
    expect(t('foraldralos-aterstall')).toBeNull();
    document.body.innerHTML = ''; visa({ logg: null });
    expect(t('foraldralos-raderad')!.textContent).toContain('Läser raderingsloggen');
    document.body.innerHTML = ''; visa({ logg: 'fel' });
    expect(t('foraldralos-raderad')!.textContent).toContain('kunde inte läsas');
    expect(t('foraldralos-aterstall')).toBeNull();
  });
  it('Ta bort kommentaren finns bara för den som får radera den (egen, eller admin)', () => {
    visa({ grupper: [grupp('1795700000002', 'm9')], logg: [logg('1795700000002')], minId: 'm1', arAdmin: false });
    expect(t('foraldralos-ta-bort')).toBeNull();
    document.body.innerHTML = ''; visa({ grupper: [grupp('1795700000002', 'm9')], logg: [logg('1795700000002')], minId: 'm1', arAdmin: true });
    expect(t('foraldralos-ta-bort')).not.toBeNull();
  });
  it('flera grupper ger en rad var; en tom lista säger det', () => {
    visa({ grupper: [grupp('1795700000001'), grupp('1795700000002')], logg: [logg('1795700000001'), logg('1795700000002')] });
    expect(alla('foraldralos-grupp')).toHaveLength(2);
    document.body.innerHTML = ''; visa({ grupper: [] });
    expect(t('foraldralos-tom')).not.toBeNull();
  });
});
