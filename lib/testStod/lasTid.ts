// Låser klockan (bara Date) för ett testfil, så ett test som bygger på fasta datum i 2026 inte beror på vilket år det körs.
// Appen skriver "21 okt" för innevarande år och "21 okt 2026" för andra år; testdatan är från hösten 2026.
// Bara `Date` fejkas — timers och promises går som vanligt, så render-testerna väntar som förut.
import { afterEach, beforeEach, vi } from 'vitest';

export const TESTDAG = '2026-11-05T10:00:00+01:00';

export function lasTid(iso: string = TESTDAG) {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(iso)); });
  afterEach(() => { vi.useRealTimers(); });
}
