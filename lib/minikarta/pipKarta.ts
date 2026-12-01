// MINIKARTAN (steg 2): det flytande fönstret (Chromes Document Picture-in-Picture) med den RIKTIGA kartan i.
//
// Så här: sidan har EN MapLibre-karta. När minikartan öppnas flyttas kartans behållare (DOM-noden, med canvasen, symbolerna och allt sidan lagt på) in i fönstret,
// och en miniversion av utseendet läggs över lagren (lib/minikarta/miniStil). Det är samma karta — samma lager, samma regler, samma data, samma följning — så det
// som sätts ut syns direkt i stora kartan och tvärtom (det finns bara en). MapLibre 5 har stöd för att ligga i ett annat fönster: lyssnare och ritning går via
// behållarens ÄGARE-fönster, så ritningen drivs av det synliga fönstrets egen bildruta (inte av huvudfönstret, som Windows/Chrome slutar rita när Dasa täcker det).
//
// När fönstret stängs (dubbeltryck, krysset, menyn, att kartan försvinner) flyttas behållaren tillbaka exakt där den satt och sidan får sitt utseende åter.
// Laddas appen om stänger Chrome fönstret själv (det kan inte öppnas igen utan ett tryck) — då minns vi det och sidan visar "Öppna minikartan igen".
//
// Det här är all kod som rör fönstret. Sidan får bara ett handtag (`PipHandtag`) med platser att rita sin rad, sina varningar och sina kort i (React-portaler).

import type { Logg } from './logg';
import { MiniStil, kartaLas } from './miniStil';
import { klamStorlek, lasPipPlats, lasPipStorlek, markeraVarOppen, sparaPipPlats, sparaPipStorlek, type MiniLage, PIP_MIN } from './pa';
import { PlatsMinne } from './plats';
import { nyRorelse, stegaRorelse, type RorelseState } from './rorelse';
import { pipApi, type PipApi } from './pipFonster';
import { setMiniFonster } from './fonster';

export type StangOrsak = 'dubbeltryck' | 'menyn' | 'krysset' | 'omladdning' | 'kartan-borta' | 'okand';
export const STANG_TEXT: Record<StangOrsak, string> = {
  dubbeltryck: 'dubbeltryck på kartan', menyn: 'stängdes i menyn', krysset: 'krysset (eller Chrome)', omladdning: 'sidan laddades om/lämnades', 'kartan-borta': 'kartan togs bort', okand: 'okänd orsak',
};

/** Platserna sidan ritar i. Alla ligger i fönstrets eget dokument. */
export interface PipHandtag { win: Window; doc: Document; rad: HTMLElement; over: HTMLElement }

export interface MiniBehov {
  karta(): any | null;
  maskinId: string | null;
  logg: Logg;
  fartLogg?: (handelse: string, ms: number, detalj?: Record<string, number | string | null>) => void;
  /** Fönstret är öppet och kartan ligger i det: sidan ritar sin rad och sina varningar (portaler). */
  paOppnad(h: PipHandtag): void;
  paStangd(orsak: StangOrsak): void;
  /** Dubbeltryck i kartan: sidan tar fram stora kartan (centrerad på samma vy). Anropas EFTER att fönstret stängts och kartan flyttats tillbaka. */
  dubbeltryck(): void;
  /** Padding/pitch för minikartan (maskinen i mitten, platt) — sidans följ-effekter läser det. */
  flaggor(oppen: boolean): void;
  /** Maskinen började köra efter att ha stått still: sidan stänger kortet i minifönstret så det inte skymmer kartan. */
  borjadeKora?(): void;
  nu?: () => number;
  api?: () => PipApi | null;
}

export const DUBBELTRYCK_MS = 380;
export const DUBBELTRYCK_PX = 48;
export const TRYCK_RORELSE_PX = 14;
/** Tunn rad i "Följer maskinen" när maskinen står still och fönstret inte får ändra storlek. */
export const KRYMP_HOGD = 72;

const stil = (el: HTMLElement, css: string) => { el.style.cssText = css; return el; };

export function kopieraStilar(fran: Document, till: Document): number {
  let n = 0;
  for (const ss of Array.from(fran.styleSheets)) {
    try {
      const css = Array.from(ss.cssRules).map((r) => r.cssText).join('\n');
      const s = till.createElement('style'); s.textContent = css; till.head.appendChild(s); n++;
    } catch {
      // Ett stilark från annan källa går inte att läsa regelvis: länka det i stället.
      if (ss.href) { const l = till.createElement('link'); l.rel = 'stylesheet'; l.href = ss.href; till.head.appendChild(l); n++; }
    }
  }
  return n;
}

/** Se kommentaren ovan: medan en musknapp är nere som började på kartytan skickas fönstrets mousemove/mouseup vidare till huvuddokumentet. Ger en städfunktion. */
export function kopplaMusTillHuvuddokument(w: Window, yta: HTMLElement, tillDok: Document = document): () => void {
  let nere = false;
  const skicka = (e: MouseEvent) => {
    try {
      tillDok.dispatchEvent(new MouseEvent(e.type, {
        bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY,
        button: e.button, buttons: e.buttons, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey, detail: e.detail, view: tillDok === document ? window : undefined,
      }));
    } catch { /* */ }
  };
  const ned = () => { nere = true; };
  const flytt = (e: MouseEvent) => { if (nere) skicka(e); };
  const upp = (e: MouseEvent) => { if (nere) { nere = false; skicka(e); } };
  yta.addEventListener('mousedown', ned, true);
  w.document.addEventListener('mousemove', flytt, true);
  w.document.addEventListener('mouseup', upp, true);
  return () => { yta.removeEventListener('mousedown', ned, true); w.document.removeEventListener('mousemove', flytt, true); w.document.removeEventListener('mouseup', upp, true); };
}

export class MiniFonster {
  private pip: Window | null = null;
  private handtag: PipHandtag | null = null;
  private orig: { container: HTMLElement; parent: Node; next: Node | null; dubbelZoom: boolean; pitch: number } | null = null;
  private stil = new MiniStil();
  private sonder: Array<() => void> = [];
  private stangerSjalv = false;
  private oppnareLamnar = false;
  private karta_: any = null;
  private oppnadVid = 0;
  private lage: MiniLage = 'alltid';
  private rorelse: RorelseState;
  private krympt = false;
  private kartYta: HTMLElement | null = null;
  private stillRad: HTMLElement | null = null;
  private storKartaHogd = 0;
  // mätning
  private renderAntal = 0; private fixAntal = 0; private langaMs = 0; private langaAntal = 0; private glappMax = 0;
  private storlekTimer: ReturnType<typeof setTimeout> | null = null;
  private plats: PlatsMinne | null = null;

  constructor(private b: MiniBehov) { this.rorelse = nyRorelse('kor', this.nu()); }

  private nu() { return this.b.nu ? this.b.nu() : Date.now(); }
  private api(): PipApi | null { return this.b.api ? this.b.api() : pipApi(); }
  oppen(): boolean { return !!this.pip; }
  handtagNu(): PipHandtag | null { return this.handtag; }
  private fart(h: string, ms: number, d?: Record<string, number | string | null>) { try { this.b.fartLogg?.(h, ms, d); } catch { /* */ } }
  private loggaRad(t: string) { this.b.logg.add(t); }

  /** Måste anropas direkt ur ett tryck (Chrome kräver det). Ger null och loggar när det inte går. */
  async oppna(lage: MiniLage): Promise<boolean> {
    if (this.pip) return true;
    const api = this.api();
    const karta = this.b.karta();
    if (!api) { this.loggaRad('Går inte att öppna: webbläsaren saknar Document Picture-in-Picture'); this.fart('oppna-fel', 0, { fel: 'saknas' }); return false; }
    if (!karta) { this.loggaRad('Går inte att öppna: kartan är inte klar'); this.fart('oppna-fel', 0, { fel: 'ingen-karta' }); return false; }
    const lagrad = lasPipStorlek(this.b.maskinId);
    const aktiv = (navigator as unknown as { userActivation?: { isActive: boolean } }).userActivation?.isActive;
    let w: Window;
    try {
      w = await api.requestWindow({ width: lagrad.b, height: lagrad.h, disallowReturnToOpener: true });
    } catch (e) {
      const fel = (e as Error)?.name ?? 'fel';
      this.loggaRad(`Öppningen nekades: ${fel}${aktiv === false ? ' (inget tryck räknades just då)' : ''}`);
      this.fart('oppna-fel', 0, { fel, aktiv: String(aktiv) });
      return false;
    }
    this.karta_ = karta; this.pip = w; this.lage = lage; this.krympt = false;
    this.stangerSjalv = false; this.oppnareLamnar = false; this.oppnadVid = this.nu();
    this.rorelse = nyRorelse('kor', this.nu());
    this.renderAntal = 0; this.fixAntal = 0; this.langaMs = 0; this.langaAntal = 0; this.glappMax = 0;
    markeraVarOppen(true);
    this.bygg(w, karta);
    // Platsminnet: lägg fönstret där föraren senast lade det (om Chrome låter) och lär in en ny plats när hen flyttar det. Se lib/minikarta/plats.ts.
    this.plats = new PlatsMinne(w, {
      las: () => lasPipPlats(this.b.maskinId), spara: (p) => sparaPipPlats(this.b.maskinId, p),
      logg: (t) => this.loggaRad(t), fart: (h, ms, d) => this.fart(h, ms, d),
    });
    try { this.plats.start(); } catch { /* platsminnet får aldrig fälla öppningen */ }
    this.loggaRad(`Öppnad ${w.innerWidth}×${w.innerHeight} på ${w.screenX},${w.screenY} · läge ${lage === 'alltid' ? 'Alltid uppe' : 'Följer maskinen'} · aktivitet ${aktiv === undefined ? '?' : aktiv ? 'ja' : 'nej'}`);
    this.fart('oppnad', 0, { b: w.innerWidth, h: w.innerHeight, x: w.screenX, y: w.screenY, lage });
    return true;
  }

  private bygg(w: Window, karta: any): void {
    const doc = w.document;
    doc.title = 'Minikarta';
    kopieraStilar(document, doc);
    doc.documentElement.style.cssText = 'height:100%;background:#000';
    // Kortet (kommentar, foto) ligger direkt på body och ska gå att rulla och skriva i: `touch-action: none` på body spärrade fingerrullning i kortet (Spara hamnade under kanten i det låga fönstret),
    // och `user-select: none` ska inte gälla fälten man skriver i. Kartytan sköter sina egna gester (MapLibre sätter touch-action på sin behållare).
    const fait = doc.createElement('style');
    fait.textContent = 'input,textarea{user-select:text;-webkit-user-select:text}';
    doc.head.appendChild(fait);
    stil(doc.body, 'margin:0;background:#000;color:#fff;height:100vh;overflow:hidden;display:flex;flex-direction:column;user-select:none;-webkit-user-select:none;touch-action:manipulation;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI",system-ui,sans-serif');
    const rad = stil(doc.createElement('div'), 'flex:none;position:relative;z-index:3');
    const kartYta = stil(doc.createElement('div'), 'flex:1;min-height:0;position:relative;overflow:hidden;background:#000');
    const over = stil(doc.createElement('div'), 'position:absolute;inset:0;z-index:2;pointer-events:none');
    const still = stil(doc.createElement('div'), 'display:none;flex:none;padding:10px 12px;font-size:14px;color:#8e8e93;background:#0a0a0a');
    still.textContent = 'Står still – kartan kommer när maskinen rör sig';
    doc.body.append(rad, kartYta, still);
    this.kartYta = kartYta; this.stillRad = still;

    // Själva kartan flyttas in. Behållaren är React-ägd (ligger i sidans kartkomponent); vi minns var den satt och sätter tillbaka den exakt dit.
    const container: HTMLElement = karta.getContainer();
    this.orig = { container, parent: container.parentNode as Node, next: container.nextSibling, dubbelZoom: !!karta.doubleClickZoom?.isEnabled?.(), pitch: karta.getPitch?.() ?? 0 };
    kartYta.appendChild(container);
    kartYta.appendChild(over);
    setMiniFonster(w);
    this.b.flaggor(true);
    try { karta.doubleClickZoom?.disable?.(); } catch { /* */ }
    try { karta.setPitch?.(0); } catch { /* */ }   // platt: i ett litet fönster slösar lutningen yta
    const lagg = () => { try { karta.resize(); } catch { /* */ } };
    lagg();
    this.stil.tillampa(kartaLas(karta));

    // — mätning och hållning: allt i fönstrets egna händelser (det är synligt; huvudfönstret kan vara täckt och får gärna sova) —
    const pa = <T extends Event>(mal: EventTarget, typ: string, f: (e: T) => void, o?: AddEventListenerOptions) => { mal.addEventListener(typ, f as EventListener, o); this.sonder.push(() => mal.removeEventListener(typ, f as EventListener, o)); };
    pa(w, 'resize', () => { lagg(); this.minnStorlek(); });
    pa(w, 'pagehide', () => this.paFonsterStangt());
    pa(w.document, 'visibilitychange', () => { this.loggaRad(`Synlighet: ${this.synText()}`); this.fart('synlighet', 0, { huvud: document.visibilityState, pip: w.document.visibilityState }); });
    pa(document, 'visibilitychange', () => { this.loggaRad(`Synlighet: ${this.synText()}`); this.fart('synlighet', 0, { huvud: document.visibilityState, pip: w.document.visibilityState }); });
    pa(window, 'pagehide', () => { this.oppnareLamnar = true; });
    pa(window, 'beforeunload', () => { this.oppnareLamnar = true; });
    const paRender = () => { this.renderAntal++; };
    karta.on?.('render', paRender); this.sonder.push(() => { try { karta.off?.('render', paRender); } catch { /* */ } });
    const paStyle = () => { this.stil.tillampa(kartaLas(karta)); };
    karta.on?.('styledata', paStyle); this.sonder.push(() => { try { karta.off?.('styledata', paStyle); } catch { /* */ } });
    const iv = w.setInterval(() => { try { this.stil.tillampa(kartaLas(karta)); } catch { /* */ } }, 2000);
    this.sonder.push(() => w.clearInterval(iv));
    this.mataLangaUppgifter();
    this.startaMinutlogg(w);
    this.dubbeltryckLyssnare(w, kartYta);
    this.musTillHuvuddokument(w, kartYta);

    this.handtag = { win: w, doc, rad, over };
    this.b.paOppnad(this.handtag);
    // Kartan landar på maskinen direkt (följ-effekten tar över vid nästa fix).
    window.requestAnimationFrame?.(() => lagg());
    w.setTimeout(lagg, 150); w.setTimeout(lagg, 600);
  }

  private synText(): string { return `huvud ${document.visibilityState}${document.hasFocus() ? '/fokus' : ''} · fönster ${this.pip?.document.visibilityState ?? '–'}${this.pip?.document.hasFocus?.() ? '/fokus' : ''}`; }

  private mataLangaUppgifter(): void {
    try {
      const obs = new PerformanceObserver((l) => { for (const e of l.getEntries()) { this.langaAntal++; this.langaMs += e.duration; } });
      obs.observe({ entryTypes: ['longtask'] });
      this.sonder.push(() => obs.disconnect());
    } catch { /* longtask stöds inte */ }
    let senast = performance.now();
    const iv = setInterval(() => { const n = performance.now(); this.glappMax = Math.max(this.glappMax, n - senast - 1000); senast = n; }, 1000);
    this.sonder.push(() => clearInterval(iv));
  }

  private startaMinutlogg(w: Window): void {
    const iv = w.setInterval(() => {
      const m = Math.max(1, Math.round((this.nu() - this.oppnadVid) / 60000));
      const rad = `MINUT ${m}: ritningar ${this.renderAntal}/min · fixar ${this.fixAntal} · långa uppgifter ${this.langaAntal} (${Math.round(this.langaMs)} ms) · timerglapp max ${Math.round(this.glappMax)} ms · ${this.synText()}`;
      this.loggaRad(rad);
      this.fart('minut', this.renderAntal, { fixar: this.fixAntal, lang: this.langaAntal, langMs: Math.round(this.langaMs), glappMs: Math.round(this.glappMax), huvud: document.visibilityState, pip: w.document.visibilityState });
      this.renderAntal = 0; this.fixAntal = 0; this.langaAntal = 0; this.langaMs = 0; this.glappMax = 0;
    }, 60_000);
    this.sonder.push(() => w.clearInterval(iv));
  }

  private minnStorlek(): void {
    if (!this.pip || this.krympt) return;
    if (this.storlekTimer) clearTimeout(this.storlekTimer);
    this.storlekTimer = setTimeout(() => { if (this.pip && !this.krympt) sparaPipStorlek(this.b.maskinId, { b: this.pip.innerWidth, h: this.pip.innerHeight }); }, 600);
  }

  // ── Dubbeltryck: stäng minifönstret och ta fram stora kartan. Ingen synlig knapp. ──
  private dubbeltryckLyssnare(w: Window, yta: HTMLElement): void {
    let sist: { t: number; x: number; y: number } | null = null;
    let ned: { x: number; y: number } | null = null;
    const nedF = (e: PointerEvent) => { ned = { x: e.clientX, y: e.clientY }; };
    const uppF = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const tapp = !ned || Math.hypot(e.clientX - ned.x, e.clientY - ned.y) <= TRYCK_RORELSE_PX;   // ett drag (panorering) är inget tryck
      ned = null;
      if (!tapp) { sist = null; return; }
      const t = performance.now();
      if (sist && t - sist.t <= DUBBELTRYCK_MS && Math.hypot(e.clientX - sist.x, e.clientY - sist.y) <= DUBBELTRYCK_PX) { sist = null; this.dubbeltryckNu(); return; }
      sist = { t, x: e.clientX, y: e.clientY };
    };
    yta.addEventListener('pointerdown', nedF, true); yta.addEventListener('pointerup', uppF, true);
    this.sonder.push(() => { yta.removeEventListener('pointerdown', nedF, true); yta.removeEventListener('pointerup', uppF, true); });
    void w;
  }

  // ── Musen: dra och släpp. MapLibre lyssnar på mousemove/mouseup på dokumentet som ägde kartan NÄR DEN SKAPADES (huvuddokumentet), inte på det dokument
  //    behållaren ligger i nu. Med en mus i minifönstret kom därför dragets mousemove/mouseup aldrig fram (finger och scrollhjul går på behållaren själv
  //    och fungerade). Medan en musknapp är nere som började på kartytan skickar vi därför fönstrets mousemove/mouseup vidare till huvuddokumentet — samma
  //    koordinater, så kartans egen räkning (mot behållaren) stämmer. Bara mus; pekarhändelser och touch rörs inte. ──
  private musTillHuvuddokument(w: Window, yta: HTMLElement): void { this.sonder.push(kopplaMusTillHuvuddokument(w, yta)); }

  /** "Ta tillbaka kartan": samma som dubbeltryck (stäng fönstret, ta fram stora kartan). */
  taTillbaka(): void { if (this.pip) this.dubbeltryckNu(); }

  private dubbeltryckNu(): void {
    this.loggaRad('Dubbeltryck → stora kartan');
    this.fart('dubbeltryck', 0);
    this.stang('dubbeltryck');
    // Försök ta fram stora fönstret. Chrome tillåter det bara i vissa lägen — resultatet loggas så att det syns i hytten.
    try { window.focus(); } catch { /* */ }
    setTimeout(() => {
      const fokus = document.hasFocus(), syn = document.visibilityState;
      this.loggaRad(`Stora fönstret efter dubbeltryck: ${syn}${fokus ? ', har fokus' : ', har INTE fokus (ligger kvar bakom)'}`);
      this.fart('stora-fram', fokus ? 1 : 0, { synlighet: syn });
    }, 600);
    this.b.dubbeltryck();
  }

  // ── Kör / står still ("Följer maskinen") ──
  sattLage(l: MiniLage): void { this.lage = l; if (l === 'alltid' && this.krympt) this.visaKarta('lage'); }
  /** En GPS-fix: räkna rörelsen. I läget Följer maskinen krymper det när maskinen stått still en stund och kommer tillbaka när den kör. */
  paFix(fartKmh: number | null): void {
    if (!this.pip) return;
    this.fixAntal++;
    const fore = this.rorelse.lage;
    this.rorelse = stegaRorelse(this.rorelse, fartKmh, this.nu());
    if (this.rorelse.lage === fore) return;
    this.loggaRad(`Maskinen ${this.rorelse.lage === 'kor' ? 'kör' : 'står still'}${this.lage === 'foljer' ? '' : ' (läget Alltid uppe — inget görs)'}`);
    if (this.rorelse.lage === 'kor') { try { this.b.borjadeKora?.(); } catch { /* */ } }
    if (this.lage !== 'foljer') return;
    if (this.rorelse.lage === 'still') this.doljKarta(); else this.visaKarta('kor');
  }

  /** Karta bort: först försöker vi krympa fönstret (kräver oftast ett tryck — loggas), annars bara innehållet. */
  private doljKarta(): void {
    const w = this.pip, ya = this.kartYta, st = this.stillRad;
    if (!w || !ya || !st || this.krympt) return;
    this.krympt = true; this.storKartaHogd = w.innerHeight;
    ya.style.display = 'none'; st.style.display = 'block';
    const fore = `${w.innerWidth}×${w.innerHeight}`;
    let fel = '';
    try { w.resizeTo(w.outerWidth, Math.max(PIP_MIN.h / 4, KRYMP_HOGD + (w.outerHeight - w.innerHeight) + 36)); } catch (e) { fel = ` · FEL ${(e as Error)?.name}`; }
    setTimeout(() => {
      const gick = this.pip ? this.pip.innerHeight < this.storKartaHogd - 20 : false;
      this.loggaRad(`Krympt: ${fore} → ${this.pip ? `${this.pip.innerWidth}×${this.pip.innerHeight}` : '–'} · ${gick ? 'FÖNSTRET ÄNDRADE STORLEK' : 'fönstret behöll sin storlek (bara innehållet växlade)'}${fel}`);
      this.fart('krymp', gick ? 1 : 0, { fore, fel: fel ? 1 : 0 });
    }, 400);
  }
  private visaKarta(orsak: string): void {
    const w = this.pip, ya = this.kartYta, st = this.stillRad;
    if (!w || !ya || !st || !this.krympt) return;
    this.krympt = false;
    ya.style.display = 'block'; st.style.display = 'none';
    const fore = `${w.innerWidth}×${w.innerHeight}`;
    let fel = '';
    if (this.storKartaHogd && w.innerHeight < this.storKartaHogd - 20) { try { w.resizeTo(w.outerWidth, this.storKartaHogd + (w.outerHeight - w.innerHeight)); } catch (e) { fel = ` · FEL ${(e as Error)?.name}`; } }
    try { this.karta_?.resize(); } catch { /* */ }
    setTimeout(() => { try { this.karta_?.resize(); } catch { /* */ } this.loggaRad(`Karta tillbaka (${orsak}): ${fore} → ${this.pip ? `${this.pip.innerWidth}×${this.pip.innerHeight}` : '–'}${fel}`); }, 400);
  }

  // ── Stänga ──
  stang(orsak: StangOrsak = 'menyn'): void {
    const w = this.pip;
    if (!w) return;
    this.stangerSjalv = orsak !== 'krysset';
    this.avsluta(orsak);
    try { w.close(); } catch { /* */ }
  }

  private paFonsterStangt(): void {
    if (!this.pip) return;
    this.avsluta(this.stangerSjalv ? 'menyn' : this.oppnareLamnar ? 'omladdning' : 'krysset');
  }

  private avsluta(orsak: StangOrsak): void {
    const w = this.pip;
    if (!w) return;
    const tid = this.nu() - this.oppnadVid;
    const b = w.innerWidth, h = w.innerHeight, x = w.screenX, y = w.screenY;
    if (!this.krympt) sparaPipStorlek(this.b.maskinId, { b, h });
    try { this.plats?.stopp(); } catch { /* */ }
    this.plats = null;
    this.pip = null; this.handtag = null;
    for (const s of this.sonder.splice(0)) { try { s(); } catch { /* */ } }
    if (this.storlekTimer) { clearTimeout(this.storlekTimer); this.storlekTimer = null; }
    const karta = this.karta_;
    // Tillbaka med kartan — exakt där den satt.
    try { if (karta) this.stil.aterstall(kartaLas(karta)); } catch { /* */ }
    const o = this.orig; this.orig = null;
    // Hela sidan kan vara på väg att laddas om (orsak 'omladdning'): då finns inget att sätta tillbaka kartan i.
    if (o && orsak !== 'omladdning') {
      try { o.parent.insertBefore(o.container, o.next && o.next.parentNode === o.parent ? o.next : null); } catch { /* */ }
      try { karta?.resize(); if (o.dubbelZoom) karta?.doubleClickZoom?.enable?.(); karta?.setPitch?.(o.pitch); } catch { /* */ }
    }
    setMiniFonster(null);
    this.b.flaggor(false);
    // En avsiktlig stängning (dubbeltryck, menyn) behöver ingen "Öppna igen". Krysset, en omladdning och en borttagen karta kan vara olyckor: flaggan ligger kvar
    // och stora vyn visar "Öppna minikartan igen" (Martin 2026-11-30).
    if (orsak === 'menyn' || orsak === 'dubbeltryck') markeraVarOppen(false);
    this.loggaRad(`STÄNGD efter ${Math.round(tid / 1000)} s: ${STANG_TEXT[orsak]} · ${b}×${h} på ${x},${y}`);
    this.fart('stangd', tid, { orsak, b, h, x, y });
    this.b.paStangd(orsak);
    this.karta_ = null;
  }
}
