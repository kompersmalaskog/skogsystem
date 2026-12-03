// Skivor på huvudtråden: kör ett arbete i små delar (några ms var) med ett uppehåll emellan, så sidan, kartan och GPS-läsningen aldrig väntar på en lång uppgift.
//
// Uppehållet görs med MessageChannel, inte setTimeout(0): Chrome stryper timers i ett dolt fönster (högst en per sekund, sedan en per minut) och H8:s huvudfönster
// ligger bakom Dasa/Opti större delen av dagen. Ett meddelande på en MessageChannel är en vanlig uppgift som inte stryps på samma sätt (mätt för GPS-läsningen
// i lib/gpsKalla: en timer kom 30 s sent dolt, ett meddelande kom direkt).

/** Kör `f` i en egen uppgift efter att webbläsaren fått andas. */
export function yielda(f: () => void): void {
  try {
    if (typeof MessageChannel !== 'undefined') {
      const kanal = new MessageChannel();
      kanal.port1.onmessage = () => { kanal.port1.close(); f(); };
      kanal.port2.postMessage(0);
      return;
    }
  } catch { /* faller till timer */ }
  setTimeout(f, 0);
}

/**
 * Kör `skiva()` om och om igen (med uppehåll) tills den svarar att allt är klart, och anropar då `klart()` EN gång. `starta()` när något nytt kommit: går en körning
 * redan fortsätter den och tar med det nya (inga dubbla körningar). Ett kast ur `skiva` avslutar körningen och lämnar felet åt konsolen — sidan faller aldrig.
 */
export class SkivKorare {
  private kor = false;
  private stoppad = false;
  constructor(private skiva: () => boolean, private klart: () => void, private ide: (f: () => void) => void = yielda) {}
  get kaor(): boolean { return this.kor; }
  starta(): void {
    if (this.kor || this.stoppad) return;
    this.kor = true;
    this.nasta();
  }
  stoppa(): void { this.stoppad = true; this.kor = false; }
  private nasta(): void {
    this.ide(() => {
      if (this.stoppad) return;
      let klar = true;
      try { klar = this.skiva(); } catch (e) { console.error('[Avverkat] skiva:', e); klar = true; }
      if (klar) { this.kor = false; try { this.klart(); } catch (e) { console.error('[Avverkat] klart:', e); } }
      else this.nasta();
    });
  }
}
