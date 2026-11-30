// MINIKARTAN: vilket fönster kort och paneler ritas i just nu. Ett kort som mäter "är skärmen bred nog för en sidopanel" ska fråga det fönster det ligger i —
// ett kort i det lilla fönstret är alltid ett blad nerifrån, hur bred huvudskärmen än är.

let aktivt: Window | null = null;

export function setMiniFonster(w: Window | null): void { aktivt = w; }
export function miniFonster(): Window | null { return aktivt; }

/** Bredden på fönstret kort och ark ritas i (minifönstret när det är öppet, annars huvudfönstret). */
export function vyBredd(): number {
  try { return (aktivt ?? (typeof window === 'undefined' ? null : window))?.innerWidth ?? 0; } catch { return 0; }
}
