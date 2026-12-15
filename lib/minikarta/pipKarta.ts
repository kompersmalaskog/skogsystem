// MINIKARTAN (steg 2): det flytande fönstret (Chromes Document Picture-in-Picture) med den RIKTIGA kartan i.
//
// Så här: sidan har EN MapLibre-karta. När minikartan öppnas flyttas kartans behållare (DOM-noden, med canvasen, symbolerna och allt sidan lagt på) in i fönstret,
// och en miniversion av utseendet läggs över lagren (lib/minikarta/miniStil). Det är samma karta — samma lager, samma regler, samma data, samma följning — så det
// som sätts ut syns direkt i stora kartan och tvärtom (det finns bara en). MapLibre 5 har stöd för att ligga i ett annat fönster: lyssnare och ritning går via
// behållarens ÄGARE-fönster, så ritningen drivs av det synliga fönstrets egen bildruta (inte av huvudfönstret, som Windows/Chrome slutar rita när Dasa täcker det).
//
// KNAPPEN "Stora kartan" (Martin 2026-12-01, ersätter dubbeltrycket): ett tryck flyttar kartan till stora fönstret och krymper minifönstret till raden — det ligger kvar på samma plats;
// samma knapp ("Visa karta") flyttar kartan tillbaka. Ett tryck på själva kartan gör alltid samma sak: öppnar kortet för det man trycker på.
// När fönstret stängs (menyn, krysset, att kartan försvinner) flyttas behållaren tillbaka exakt där den satt och sidan får sitt utseende åter.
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
import { rakna, sattMatt, taMinut, tid, tidsText } from '../fart/matt';
import { LoafSamlare, startaHamtningsRaknare } from '../fart/mattObs';
import { minneOchDom } from '../fart/mattVaxer';

export type StangOrsak = 'menyn' | 'krysset' | 'omladdning' | 'kartan-borta' | 'okand';
export const STANG_TEXT: Record<StangOrsak, string> = {
  menyn: 'stängdes i menyn', krysset: 'krysset (eller Chrome)', omladdning: 'sidan laddades om/lämnades', 'kartan-borta': 'kartan togs bort', okand: 'okänd orsak',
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
  /** Kartan bytte fönster (knappen i raden): `stora` = den ligger nu i stora fönstret och minifönstret är bara raden. Anropas EFTER att kartan flyttats och flaggorna satts. */
  paKartaByte(stora: boolean): void;
  /** Padding/pitch för minikartan (maskinen i mitten, platt) — sidans följ-effekter läser det. */
  flaggor(oppen: boolean): void;
  /** Maskinen började köra efter att ha stått still: sidan stänger kortet i minifönstret så det inte skymmer kartan. */
  borjadeKora?(): void;
  /** Förarens spårtjocklek (lib/korsparTjocklek): minikartan ritar spåren i samma tjocklek men i sin tunnare skala. */
  tjocklek?(): import('../korsparTjocklek').SparTjocklek | null;
  nu?: () => number;
  api?: () => PipApi | null;
}

/** Fönstrets höjd när bara raden är kvar (räknare + knapp). Chrome lägger till sin egen titelrad. */
/** Fönstrets inre storlek när bara knappen "Visa karta" visas: knappens egen storlek. Chrome klämmer det till sitt minsta (loggas som `krymp` med min_b/min_h). */
export const KNAPP_FONSTER = { b: 56, h: 48 };
/** Så mycket får fönstret flyttas av vår egen storleksändring innan vi lägger tillbaka det på platsen det hade. */
export const PLATS_SKJUT_PX = 6;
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
  private stil = new MiniStil(() => this.b.tjocklek?.() ?? null);
  private sonder: Array<() => void> = [];
  private stangerSjalv = false;
  private oppnareLamnar = false;
  private karta_: any = null;
  private oppnadVid = 0;
  private lage: MiniLage = 'alltid';
  private rorelse: RorelseState;
  private krympt = false;
  private kartaStora = false;   // kartan ligger i stora fönstret och minifönstret är bara raden
  private kartYta: HTMLElement | null = null;
  private stillRad: HTMLElement | null = null;
  private storKartaHogd = 0;
  private storKartaBreddYtter = 0;   // yttre bredden innan fönstret krympte till knappen (Visa karta ger tillbaka både bredd och höjd)
  private storKartaYtter = 0;   // fönstrets yttre höjd innan det krympte till raden (att växa tillbaka mäts på den: en yttre höjd följer alltid med, en inre inte i alla miljöer)
  // mätning
  private renderAntal = 0; private fixAntal = 0; private langaMs = 0; private langaAntal = 0; private glappMax = 0;
  // H8-mätningen (2026-12-02): kartbilder uppdelade på var kartan låg (huvudfönstret = stora, minifönstret), och LoAF-skripten. Resten samlas i lib/fart/matt.
  private renderHuvud = 0; private renderMini = 0; private loafStod = false;
  private loaf = new LoafSamlare();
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
    this.karta_ = karta; this.pip = w; this.lage = lage; this.krympt = false; this.kartaStora = false;
    this.stangerSjalv = false; this.oppnareLamnar = false; this.oppnadVid = this.nu();
    this.rorelse = nyRorelse('kor', this.nu());
    this.renderAntal = 0; this.fixAntal = 0; this.langaMs = 0; this.langaAntal = 0; this.glappMax = 0; this.renderHuvud = 0; this.renderMini = 0;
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
    const lagg = () => { if (this.kartaStora) return; try { karta.resize(); } catch { /* */ } };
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
    const paRender = () => { this.renderAntal++; if (this.kartaStora) this.renderHuvud++; else this.renderMini++; };
    karta.on?.('render', paRender); this.sonder.push(() => { try { karta.off?.('render', paRender); } catch { /* */ } });
    const paStyle = () => { rakna('styledata'); if (!this.kartaStora) tid('miniStil', () => this.stil.tillampa(kartaLas(karta))); };   // ligger kartan i stora fönstret ska den ha sitt eget utseende
    karta.on?.('styledata', paStyle); this.sonder.push(() => { try { karta.off?.('styledata', paStyle); } catch { /* */ } });
    const iv = w.setInterval(() => { try { if (!this.kartaStora) tid('miniStil', () => this.stil.tillampa(kartaLas(karta))); } catch { /* */ } }, 2000);
    this.sonder.push(() => w.clearInterval(iv));
    this.mataLangaUppgifter();
    this.startaMinutlogg(w);
    this.musTillHuvuddokument(w, kartYta);

    this.handtag = { win: w, doc, rad, over };
    this.b.paOppnad(this.handtag);
    // Kartan landar på maskinen direkt (följ-effekten tar över vid nästa fix).
    window.requestAnimationFrame?.(() => lagg());
    w.setTimeout(lagg, 150); w.setTimeout(lagg, 600);
  }

  private synText(): string { return `huvud ${document.visibilityState}${document.hasFocus() ? '/fokus' : ''} · fönster ${this.pip?.document.visibilityState ?? '–'}${this.pip?.document.hasFocus?.() ? '/fokus' : ''}`; }

  private mataLangaUppgifter(): void {
    // Mätningen (lib/fart/matt) är AV tills det här fönstret öppnats och av igen när det stängts (avsluta städar `sonder`).
    sattMatt(true);
    this.sonder.push(() => sattMatt(false));
    this.sonder.push(startaHamtningsRaknare());
    this.loafStod = this.loaf.start();
    this.sonder.push(() => this.loaf.stop());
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
    const iv = w.setInterval(() => { void this.minutRad(w); }, 60_000);
    this.sonder.push(() => w.clearInterval(iv));
  }

  /**
   * EN rad per minut (loggen i fönstret + `fart_logg` `minikarta:minut`). Förut bara hur segt det var; nu också VAD som tog tiden.
   * Läs så här (alla tal gäller den gångna minuten, utom `v_*` som är storlekar just nu):
   *   kartaHuvud / kartaMini  kartbilder ritade medan kartan låg i stora (huvud-) fönstret resp. minifönstret — ett dolt huvudfönster ritar inga, så kartaHuvud ska då vara ~0
   *   styledata               stilhändelser (varje ändring av ett lagers utseende från sidan sätter om miniutseendet — se tid `miniStil`)
   *   react                   renderingar av planeringssidan (körvyn). Många fler än fixar = något annat än GPS triggar dem
   *   fixIn / fixSida / fixar GPS-fixar som kom ur hubben / nådde sidan (giltiga) / blev en effekt i minikartan (paFix). fixIn − fixar = sammanslagna eller tappade av en upptagen huvudtråd
   *   fixTagen / fixSlappt / fixDubblett  GPS-takten (lib/gpsTakt): behandlade fixar / kastade för att de kom för tidigt eller flyttat < 0,5 m / dubbletter. fixSida = fixTagen + fixSlappt + fixDubblett. fixSpolad = kastad fix som släpptes av sekund-timern.
   *   pulsStart / pulsMs / pulsStilla  kartans larmpuls: hur många andningar som startade, hur många millisekunder kartan andades (summa av de som slutade i minuten) och hur många gånger den stannade av tiden (eller stod stilla direkt). v_pulsNu = fanns ett stort larmobjekt just nu (1) — pulsMs 0 med v_pulsNu 1 = det stod stilla.
   *   foljAnimation / foljHoppad  kameran: hur många easeTo som startades / hur många som hoppades över av intervallspärren (ska vara ≤ 2 per sekund resp. nära 0)
   *   hamtDb/Api/Lagring/Ovr  anrop som slutat (databas, appens /api, lagring, annat)
   *   tid                     de delar som tog mest tid: "namn summa ms×antal (max ms)" — larm, hyttspar, syncMarkers, sparRitning …
   *   tidSumma                summan av de mätta delarna (jämför med langMs: skillnaden är sådant som inte mäts)
   *   loaf*                   Long Animation Frames: antal, tid, skripttid, stil/layout-tid och de tre skript som tog mest (funktion@fil:position). Tom när huvudfönstret är dolt (ingen ritning).
   *   v_*                     växer något? spårpunkter, kartans källor, köer, lagring, heap, DOM-noder. Går en siffra uppåt timme efter timme är det den som växer.
   */
  /** Skriver minutraden nu (annars var 60:e sekund). Exponerad för test och för felsökning i hytten. */
  async minutNu(): Promise<void> { if (this.pip) await this.minutRad(this.pip); }

  private async minutRad(w: Window): Promise<void> {
    try {
      const m = Math.max(1, Math.round((this.nu() - this.oppnadVid) / 60000));
      const matt = await taMinut();
      const loaf = this.loaf.taMinut();
      const n = (k: string): number => matt.n[k] ?? 0;
      const tidSumma = Object.values(matt.tid).reduce((a, [, ms]) => a + ms, 0);
      const tidTopp = tidsText(matt.tid, 6);
      const hamtn = n('hamtDb') + n('hamtApi') + n('hamtLagring') + n('hamtOvr');
      const rad = `MINUT ${m}: ritningar ${this.renderAntal}/min (huvud ${this.renderHuvud} · mini ${this.renderMini}) · react ${n('react')} · fixar in ${n('fixIn')} → sida ${n('fixSida')} → tagna ${n('fixTagen')} (kastade ${n('fixSlappt')} · dubbletter ${n('fixDubblett')}) → beh. ${this.fixAntal} · kamera ${n('foljAnimation')} · puls ${n('pulsStart')} st/${Math.round(n('pulsMs') / 1000)} s/stilla ${n('pulsStilla')} · hämtn ${hamtn} (db ${n('hamtDb')}) · långa uppgifter ${this.langaAntal} (${Math.round(this.langaMs)} ms) · timerglapp max ${Math.round(this.glappMax)} ms · tid ${tidSumma} ms: ${tidTopp || '–'} · LoAF ${this.loafStod ? `${loaf.n} (${loaf.ms} ms)` : 'saknas'} · ${this.synText()}`;
      this.loggaRad(rad);
      const d: Record<string, number | string | null> = {
        fixar: this.fixAntal, lang: this.langaAntal, langMs: Math.round(this.langaMs), glappMs: Math.round(this.glappMax), huvud: document.visibilityState, pip: w.document.visibilityState,
        kartaHuvud: this.renderHuvud, kartaMini: this.renderMini, styledata: n('styledata'), react: n('react'), fixIn: n('fixIn'), fixSida: n('fixSida'), fixTagen: n('fixTagen'), fixSlappt: n('fixSlappt'), fixDubblett: n('fixDubblett'), fixSpolad: n('fixSpolad'), foljAnimation: n('foljAnimation'), foljHoppad: n('foljHoppad'), sparRitn: n('sparRitn'),
        pulsStart: n('pulsStart'), pulsMs: n('pulsMs'), pulsStilla: n('pulsStilla'),
        hamtDb: n('hamtDb'), hamtApi: n('hamtApi'), hamtLagring: n('hamtLagring'), hamtOvr: n('hamtOvr'),
        tidSumma, tid: tidTopp.slice(0, 380),
        loafStod: this.loafStod ? 1 : 0, loaf: loaf.n, loafMs: loaf.ms, loafBlock: loaf.blockMs, loafSkript: loaf.skriptMs, loafStil: loaf.stilMs, loafMax: loaf.maxMs,
        loaf1: loaf.topp[0] ?? null, loaf2: loaf.topp[1] ?? null, loaf3: loaf.topp[2] ?? null,
      };
      for (const [k, v] of Object.entries(matt.vaxer)) d[`v_${k}`] = v;
      for (const [k, v] of Object.entries(minneOchDom(document, w.document))) d[`v_${k}`] = v;
      this.fart('minut', this.renderAntal, d);
      this.renderAntal = 0; this.fixAntal = 0; this.langaAntal = 0; this.langaMs = 0; this.glappMax = 0; this.renderHuvud = 0; this.renderMini = 0;
    } catch { /* minutraden får aldrig fälla något */ }
  }

  private minnStorlek(): void {
    if (!this.pip || this.krympt) return;
    if (this.storlekTimer) clearTimeout(this.storlekTimer);
    this.storlekTimer = setTimeout(() => { if (this.pip && !this.krympt) sparaPipStorlek(this.b.maskinId, { b: this.pip.innerWidth, h: this.pip.innerHeight }); }, 600);
  }

  // ── Musen: dra och släpp. MapLibre lyssnar på mousemove/mouseup på dokumentet som ägde kartan NÄR DEN SKAPADES (huvuddokumentet), inte på det dokument
  //    behållaren ligger i nu. Med en mus i minifönstret kom därför dragets mousemove/mouseup aldrig fram (finger och scrollhjul går på behållaren själv
  //    och fungerade). Medan en musknapp är nere som började på kartytan skickar vi därför fönstrets mousemove/mouseup vidare till huvuddokumentet — samma
  //    koordinater, så kartans egen räkning (mot behållaren) stämmer. Bara mus; pekarhändelser och touch rörs inte. ──
  private musTillHuvuddokument(w: Window, yta: HTMLElement): void { this.sonder.push(kopplaMusTillHuvuddokument(w, yta)); }

  // ── Kartan till stora fönstret och tillbaka (knappen i raden) ──
  kartaIStora(): boolean { return this.kartaStora; }
  /** Ett tryck på knappen: kartan till stora fönstret (minifönstret krymper till raden) eller tillbaka. */
  vaxlaKarta(): void { if (!this.pip) return; if (this.kartaStora) this.kartaTillMini(); else this.kartaTillStora(); }
  /** "Ta tillbaka kartan" ur stora fönstret: samma sak som knappen "Stora kartan". */
  taTillbaka(): void { if (this.pip && !this.kartaStora) this.kartaTillStora(); }

  /** Flytta fönstret tillbaka dit det stod om vår egen storleksändring knuffade det (Chrome kan förankra ett nytt mått i ett annat hörn). Loggas, alltid. */
  private halllPlats(w: Window, fore: { x: number; y: number }, vad: string): void {
    this.plats?.egenRorelse(900);
    w.setTimeout(() => {
      if (this.pip !== w) return;
      const nu = { x: w.screenX, y: w.screenY };
      if (Math.max(Math.abs(nu.x - fore.x), Math.abs(nu.y - fore.y)) <= PLATS_SKJUT_PX) { this.loggaRad(`${vad}: fönstret ligger kvar på ${nu.x},${nu.y}`); this.fart('byte-plats', 1, { vad, x: nu.x, y: nu.y }); return; }
      let fel = '';
      try { w.moveTo(fore.x, fore.y); } catch (e) { fel = ` · FEL ${(e as Error)?.name}`; }
      w.setTimeout(() => {
        if (this.pip !== w) return;
        const efter = { x: w.screenX, y: w.screenY };
        const ok = Math.max(Math.abs(efter.x - fore.x), Math.abs(efter.y - fore.y)) <= PLATS_SKJUT_PX;
        this.loggaRad(`${vad}: fönstret hamnade på ${nu.x},${nu.y} (var ${fore.x},${fore.y}) · lades tillbaka → ${ok ? 'OK' : `står på ${efter.x},${efter.y}`}${fel}`);
        this.fart('byte-plats', ok ? 1 : 0, { vad, x: efter.x, y: efter.y, fore_x: fore.x, fore_y: fore.y, skjut_x: nu.x, skjut_y: nu.y, fel: fel ? 1 : 0 });
      }, 300);
    }, 450);
  }

  private kartaTillStora(): void {
    const w = this.pip, karta = this.karta_, o = this.orig, ya = this.kartYta, st = this.stillRad;
    if (!w || !karta || !o || !ya || !st || this.kartaStora) return;
    const fore = { x: w.screenX, y: w.screenY };
    const storHogd = this.krympt ? this.storKartaHogd : w.innerHeight;
    if (storHogd > 0) this.storKartaHogd = storHogd;
    const storYtter = this.krympt && this.storKartaYtter ? this.storKartaYtter : w.outerHeight;
    if (storYtter > 0) this.storKartaYtter = storYtter;
    const storBredd = this.krympt && this.storKartaBreddYtter ? this.storKartaBreddYtter : w.outerWidth;
    if (storBredd > 0) this.storKartaBreddYtter = storBredd;
    this.kartaStora = true; this.krympt = true;
    // Kartan tillbaka dit den satt, med sidans eget utseende.
    try { this.stil.aterstall(kartaLas(karta)); } catch { /* */ }
    try { o.parent.insertBefore(o.container, o.next && o.next.parentNode === o.parent ? o.next : null); } catch { /* */ }
    try { karta.resize(); if (o.dubbelZoom) karta.doubleClickZoom?.enable?.(); karta.setPitch?.(o.pitch); } catch { /* */ }
    setMiniFonster(null);
    this.b.flaggor(false);
    ya.style.display = 'none'; st.style.display = 'none';   // bara knappen "Visa karta" syns i fönstret: ingen statustext, inga räknare
    let fel = '';
    const fore_storlek = `${w.innerWidth}×${w.innerHeight}`;
    // Så smalt och lågt som Chrome tillåter: be om knappens egen storlek (som regel under Chromes minimum) — Chrome klämmer till sitt minsta, och vi mäter vad det blev.
    const ramB = w.outerWidth - w.innerWidth, ramH = w.outerHeight - w.innerHeight;
    try { w.resizeTo(KNAPP_FONSTER.b + ramB, KNAPP_FONSTER.h + ramH); } catch (e) { fel = ` · FEL ${(e as Error)?.name}`; }
    this.loggaRad(`Stora kartan: kartan flyttad till stora fönstret · ${fore_storlek} → krymper till knappen (begärt ${KNAPP_FONSTER.b}×${KNAPP_FONSTER.h})${fel}`);
    this.fart('stora-karta', 0, { fore: fore_storlek, fel: fel ? 1 : 0 });
    setTimeout(() => {
      const p = this.pip;
      const gick = p ? p.innerHeight < storHogd - 20 || p.outerHeight < storYtter - 20 || p.outerWidth < storBredd - 20 : false;
      const min = p ? { b: p.innerWidth, h: p.innerHeight, ob: p.outerWidth, oh: p.outerHeight } : null;
      this.loggaRad(`Raden: ${min ? `${min.b}×${min.h} (yttre ${min.ob}×${min.oh})` : '–'} · begärt ${KNAPP_FONSTER.b}×${KNAPP_FONSTER.h} · ${gick ? 'FÖNSTRET KRYMPTE – minsta storlek Chrome gav: ' + (min ? `${min.b}×${min.h}` : '–') : 'fönstret behöll sin storlek (Chrome nekade, kartan ligger ändå i stora fönstret)'}`);
      this.fart('krymp', gick ? 1 : 0, { fore: fore_storlek, fel: fel ? 1 : 0, vad: 'stora-karta', min_b: min?.b ?? null, min_h: min?.h ?? null, min_ob: min?.ob ?? null, min_oh: min?.oh ?? null, bad_b: KNAPP_FONSTER.b, bad_h: KNAPP_FONSTER.h });
    }, 400);
    this.halllPlats(w, fore, 'Stora kartan');
    // Försök ta fram stora fönstret. Chrome tillåter det bara i vissa lägen — resultatet loggas så att det syns i hytten.
    try { window.focus(); } catch { /* */ }
    setTimeout(() => {
      const fokus = document.hasFocus(), syn = document.visibilityState;
      this.loggaRad(`Stora fönstret efter knappen: ${syn}${fokus ? ', har fokus' : ', har INTE fokus (ligger kvar bakom)'}`);
      this.fart('stora-fram', fokus ? 1 : 0, { synlighet: syn });
    }, 600);
    this.b.paKartaByte(true);
  }

  private kartaTillMini(): void {
    const w = this.pip, karta = this.b.karta() ?? this.karta_, o = this.orig, ya = this.kartYta, st = this.stillRad;
    if (!w || !karta || !o || !ya || !st || !this.kartaStora) return;
    const fore = { x: w.screenX, y: w.screenY };
    this.karta_ = karta;
    // Kartans plats i sidan kan ha ändrats sedan den flyttades ut: minns den på nytt innan den flyttas in.
    const container: HTMLElement = karta.getContainer();
    this.orig = { container, parent: container.parentNode as Node, next: container.nextSibling, dubbelZoom: !!karta.doubleClickZoom?.isEnabled?.(), pitch: karta.getPitch?.() ?? 0 };
    const over = ya.lastElementChild;
    try { ya.insertBefore(container, over && over !== container ? over : null); } catch { /* */ }
    this.kartaStora = false; this.krympt = false;
    ya.style.display = 'block'; st.style.display = 'none'; st.textContent = 'Står still – kartan kommer när maskinen rör sig';
    setMiniFonster(w);
    this.b.flaggor(true);
    try { karta.doubleClickZoom?.disable?.(); } catch { /* */ }
    try { karta.setPitch?.(0); } catch { /* */ }
    let fel = '';
    const fore_storlek = `${w.innerWidth}×${w.innerHeight}`;
    const krympt = (this.storKartaYtter && w.outerHeight < this.storKartaYtter - 20) || (this.storKartaHogd && w.innerHeight < this.storKartaHogd - 20) || (this.storKartaBreddYtter && w.outerWidth < this.storKartaBreddYtter - 20);
    if (krympt) { try { w.resizeTo(this.storKartaBreddYtter || w.outerWidth, this.storKartaYtter || this.storKartaHogd + (w.outerHeight - w.innerHeight)); } catch (e) { fel = ` · FEL ${(e as Error)?.name}`; } }
    this.storKartaBreddYtter = 0;
    const lagg = () => { try { karta.resize(); } catch { /* */ } };
    lagg(); this.stil.tillampa(kartaLas(karta));
    w.setTimeout(lagg, 150); w.setTimeout(lagg, 600);
    this.rorelse = nyRorelse('kor', this.nu());
    this.loggaRad(`Visa karta: kartan tillbaka i minifönstret · ${fore_storlek} → växer${fel}`);
    this.fart('visa-karta', 0, { fore: fore_storlek, fel: fel ? 1 : 0 });
    this.halllPlats(w, fore, 'Visa karta');
    this.b.paKartaByte(false);
  }

  // ── Kör / står still ("Följer maskinen") ──
  sattLage(l: MiniLage): void { this.lage = l; if (l === 'alltid' && this.krympt && !this.kartaStora) this.visaKarta('lage'); }
  /** En GPS-fix: räkna rörelsen. I läget Följer maskinen krymper det när maskinen stått still en stund och kommer tillbaka när den kör. */
  paFix(fartKmh: number | null): void {
    if (!this.pip) return;
    this.fixAntal++;
    if (this.kartaStora) return;   // kartan ligger i stora fönstret: rörelsen styr ingenting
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
    if (!w || !ya || !st || this.krympt || this.kartaStora) return;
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
    if (!w || !ya || !st || !this.krympt || this.kartaStora) return;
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
    // Ligger kartan redan i stora fönstret (knappen "Stora kartan") är den redan tillbaka och har sitt eget utseende.
    const stora = this.kartaStora; this.kartaStora = false;
    try { if (karta && !stora) this.stil.aterstall(kartaLas(karta)); } catch { /* */ }
    const o = this.orig; this.orig = null;
    // Hela sidan kan vara på väg att laddas om (orsak 'omladdning'): då finns inget att sätta tillbaka kartan i.
    if (o && orsak !== 'omladdning' && !stora) {
      try { o.parent.insertBefore(o.container, o.next && o.next.parentNode === o.parent ? o.next : null); } catch { /* */ }
      try { karta?.resize(); if (o.dubbelZoom) karta?.doubleClickZoom?.enable?.(); karta?.setPitch?.(o.pitch); } catch { /* */ }
    }
    setMiniFonster(null);
    this.b.flaggor(false);
    // En avsiktlig stängning (menyn) behöver ingen "Öppna igen". Krysset, en omladdning och en borttagen karta kan vara olyckor: flaggan ligger kvar
    // och stora vyn visar "Öppna minikartan igen" (Martin 2026-11-30).
    if (orsak === 'menyn') markeraVarOppen(false);
    this.loggaRad(`STÄNGD efter ${Math.round(tid / 1000)} s: ${STANG_TEXT[orsak]} · ${b}×${h} på ${x},${y}`);
    this.fart('stangd', tid, { orsak, b, h, x, y });
    this.b.paStangd(orsak);
    this.karta_ = null;
  }
}
