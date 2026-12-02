import { describe, it, expect, vi } from 'vitest';
import { skapaGpsLive } from './gpsLive';

describe('lib/gpsLive — positionsbutiken utanför React', () => {
  it('börjar tom och `satt` ändrar bara det som skickas med (undefined = oförändrad, null = ingen)', () => {
    const g = skapaGpsLive();
    expect([g.pos(), g.noggrannhet(), g.kurs(), g.fixAt(), g.antalFixar()]).toEqual([null, null, null, null, 0]);
    g.satt({ pos: { lat: 1, lon: 2 }, noggrannhet: 5, kurs: 90, fixAt: 1000 });
    g.satt({ noggrannhet: 7 });                                   // bara noggrannheten
    expect([g.pos(), g.noggrannhet(), g.kurs(), g.fixAt()]).toEqual([{ lat: 1, lon: 2 }, 7, 90, 1000]);
    g.satt({ pos: null, kurs: null });                            // null rensar
    expect([g.pos(), g.kurs(), g.noggrannhet()]).toEqual([null, null, 7]);
    expect(g.antalFixar()).toBe(3);
  });

  it('prenumeranterna körs EN gång per `satt`, synkront, med de nya värdena redan på plats', () => {
    const g = skapaGpsLive(); const sett: unknown[] = [];
    g.prenumerera(() => sett.push(g.pos()));
    g.satt({ pos: { lat: 1, lon: 1 } });
    expect(sett).toEqual([{ lat: 1, lon: 1 }]);
  });

  it('avprenumerationen fungerar, och en prenumerant som kastar stoppar varken de andra eller källan', () => {
    const g = skapaGpsLive(); const fel = vi.spyOn(console, 'error').mockImplementation(() => {});
    const a = vi.fn(); const c = vi.fn();
    g.prenumerera(() => { throw new Error('bang'); });
    const av = g.prenumerera(a); g.prenumerera(c);
    g.satt({ pos: { lat: 1, lon: 1 } });
    expect(a).toHaveBeenCalledTimes(1); expect(c).toHaveBeenCalledTimes(1);
    av(); g.satt({ pos: { lat: 2, lon: 2 } });
    expect(a).toHaveBeenCalledTimes(1); expect(c).toHaveBeenCalledTimes(2);
    fel.mockRestore();
  });

  it('två butiker delar aldrig position (en per montering)', () => {
    const a = skapaGpsLive(); const b = skapaGpsLive();
    a.satt({ pos: { lat: 1, lon: 1 } });
    expect(b.pos()).toBeNull();
  });
});
