// Minikarta (TESTSIDA): det flytande fönstret (Document Picture-in-Picture). Innehållet byggs med vanlig DOM och inline-stilar direkt i fönstrets dokument —
// ingen React och ingen stylesheet i fönstret (det är billigast på en svag dator, och inget att kopiera över). Fönstret nås bara via metoder här.

export interface PipVal { preferInitialWindowPlacement: boolean; disallowReturnToOpener: boolean }
export const PIP_BREDD = 360;
export const PIP_HOGD = 300;
/** Måttet fönstret krymper till när maskinen står still (tunn rad + status; Chrome lägger till egen titelrad). */
export const PIP_KRYMP_HOGD = 96;

export type PipApi = { requestWindow(o?: Record<string, unknown>): Promise<Window>; window: Window | null };
export const pipApi = (w: Window = window): PipApi | null => { const a = (w as unknown as { documentPictureInPicture?: PipApi }).documentPictureInPicture; return a ?? null; };

export interface PipKnappar { onKor(): void; onFlyg(): void; onResize(): void; onNotera(): void }
export interface PipInnehall {
  canvas: HTMLCanvasElement;
  sattRad(t: string): void;
  sattStatus(t: string): void;
  sattKrympt(k: boolean): void;
  sattKnappar(kor: boolean, flyg: boolean): void;
  /** Canvasens yta i css-pixlar (läses vid varje ritning — fönstret kan ha ändrat storlek). */
  yta(): { w: number; h: number };
  rensa(): void;
}

const knappStil = 'flex:1;min-height:44px;border:0;border-radius:10px;background:rgba(255,255,255,0.12);color:#fff;font:600 12px -apple-system,Segoe UI,sans-serif;padding:0 4px;cursor:pointer;touch-action:manipulation';

export function byggPipInnehall(doc: Document, kb: PipKnappar): PipInnehall {
  doc.title = 'Minikarta';
  const b = doc.body;
  b.style.cssText = 'margin:0;background:#000;color:#fff;font:13px -apple-system,Segoe UI,sans-serif;height:100vh;overflow:hidden;display:flex;flex-direction:column;user-select:none';
  doc.documentElement.style.cssText = 'height:100%;background:#000';

  const rad = doc.createElement('div');
  rad.style.cssText = 'flex:none;padding:6px 10px;font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:#1c1c1e;cursor:pointer';
  rad.textContent = 'Högstubbar 3/8 · Evighetsträd 8/26 · Massa 4,5 m (test)';
  rad.addEventListener('click', kb.onKor);

  const kartYta = doc.createElement('div');
  kartYta.style.cssText = 'flex:1;min-height:0;position:relative';
  const canvas = doc.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  kartYta.appendChild(canvas);

  const status = doc.createElement('div');
  status.style.cssText = 'flex:none;padding:3px 10px;font-size:11px;color:#8e8e93;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:#0a0a0a';

  const verktyg = doc.createElement('div');
  verktyg.style.cssText = 'flex:none;display:flex;gap:4px;padding:4px;background:#0a0a0a';
  const mk = (t: string, f: () => void) => { const k = doc.createElement('button'); k.type = 'button'; k.style.cssText = knappStil; k.textContent = t; k.addEventListener('click', f); verktyg.appendChild(k); return k; };
  const korK = mk('Står still', kb.onKor);
  const flygK = mk('Flygfoto på', kb.onFlyg);
  mk('Prova storlek', kb.onResize);
  mk('Notera', kb.onNotera);

  b.append(rad, kartYta, status, verktyg);

  return {
    canvas,
    sattRad(t) { if (rad.textContent !== t) rad.textContent = t; },
    sattStatus(t) { if (status.textContent !== t) status.textContent = t; },
    sattKrympt(k) { kartYta.style.display = k ? 'none' : 'block'; verktyg.style.display = k ? 'none' : 'flex'; },
    sattKnappar(kor, flyg) { korK.textContent = kor ? 'Står still' : 'Kör'; flygK.textContent = flyg ? 'Flygfoto på' : 'Flygfoto av'; },
    yta() { const r = canvas.getBoundingClientRect(); return { w: Math.max(0, Math.round(r.width)), h: Math.max(0, Math.round(r.height)) }; },
    rensa() { b.replaceChildren(); },
  };
}
