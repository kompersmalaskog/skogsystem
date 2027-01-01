// Mutationskontroll för "Viktigt larmar alltid" (2026-12-04): en markering med en Viktigt-rad larmar vid närmande oavsett typ, visar Viktigt överst, sparar om larmet syntes,
// och knappen heter Uppfattat. Varje regel ska bli RÖD när EN sak ändras tillbaka. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-viktigt-larm.mjs   (EN tung körning åt gången)
import { kor } from "./mutationsmotor.mjs";

const LARM = "lib/larm/larm.ts";
const OBJ = "lib/larm/objekt.ts";
const SYN = "lib/larm/synlighet.ts";
const KO = "lib/larm/visatKo.ts";
const HOOK = "lib/hooks/useKorvyLarm.ts";
const KOMM = "lib/kartkommentar.ts";
const KORT = "components/planering/LarmKort.tsx";
const MINI = "components/minikarta/MiniDelar.tsx";
const BLAD = "components/malbild/Malbild.tsx";
const SIDA = "components/planering/PlannerKarna.tsx";
const INSTR = "components/planering/InstruktionKort.tsx";
const MINILARM = "components/minikarta/MiniDelar.tsx";

const TESTER = [
  "lib/hooks/useKorvyLarm.viktigt.test.tsx",
  "lib/larm/objekt.viktigt.test.ts",
  "lib/larm/larm.viktigt.test.ts",
  "lib/larm/viktigtLarm.vakter.test.ts",
  "lib/larm/synlighet.test.ts",
  "lib/larm/visatKo.test.ts",
  "lib/larm/larm.test.ts",
  "lib/kartkommentar.test.ts",
  "lib/kartkommentar.viktigt.test.ts",
  "components/planering/LarmKort.viktigt.render.test.tsx",
  "components/planering/LarmKort.settrad.render.test.tsx",
  "components/malbild/Malbild.render.test.tsx",
  "components/planering/InstruktionKort.render.test.tsx",
  "lib/hooks/useKorvyLarm.brokamalaVag.test.tsx",
  "lib/larm/larm.ytaNarmande.test.ts",
  "components/minikarta/MiniDelar.render.test.tsx",
];

const M = [
  // ── regeln ──
  ["Viktigt höjer inte 'aldrig' till larm", "return regel === 'aldrig' && o.viktigt ? 'tills_kvitterat' : regel;", "return regel;", LARM],
  ["ringen kräver ingen Viktigt", "(o.forbjuden === true || effektivRegel(o) !== 'aldrig');", "(o.forbjuden === true || larmRegelFor(o) !== 'aldrig');", LARM],
  ["larmar() ser inte Viktigt", "  const regel = effektivRegel(o);\n  if (regel === 'aldrig') return false;", "  const regel = larmRegelFor(o);\n  if (regel === 'aldrig') return false;", LARM],
  ["Viktigt på Info är tyst", "if (arTystSymbol(o) && !o.viktigt) continue;", "if (arTystSymbol(o)) continue;", LARM],
  ["hashen ignorerar Viktigt", "${m.viktigt ? `|viktigt:${m.viktigt}` : ''}", "", LARM],
  ["kortet tappar Viktigt", "      viktigt: o.viktigt || null,\n      kommentar: o.kommentar || null,\n      kommentarer:", "      viktigt: null,\n      kommentar: o.kommentar || null,\n      kommentarer:", LARM],
  ["+-raden tappar Viktigt", "    viktigt: o.viktigt || null,\n    kommentar: o.kommentar || null,\n    avstandM: kortAvstand(o),", "    viktigt: null,\n    kommentar: o.kommentar || null,\n    avstandM: kortAvstand(o),", LARM],
  ["Info med Viktigt får inte orange färg", "return o.viktigt && o.grupp === 'info' ? FARG_VIKTIGT : GRUPPER[o.grupp].farg;", "return GRUPPER[o.grupp].farg;", LARM],

  // ── byggarna ──
  ["larmfri symbol förblir undantagen med Viktigt", "(!!typ && LARMFRIA_SYMBOLER.includes(typ) && !harViktigt)", "(!!typ && LARMFRIA_SYMBOLER.includes(typ))", OBJ],
  ["linje utan grupp larmar inte med Viktigt", "const grupp = gruppForLinje(l.lineType) ?? (viktigt ? linjeKort(l.lineType).grupp : null);", "const grupp = gruppForLinje(l.lineType) ?? null;", OBJ],
  ["traktgränsen blir ett larmobjekt", "const viktigt = l.lineType === 'boundary' ? null : (l.viktigt || null);", "const viktigt = l.viktigt || null;", OBJ],
  ["ytor utan larm larmar inte med Viktigt", "if (!viktigt && (!d || d.larmar === false)) return null;", "if (!d || d.larmar === false) return null;", OBJ],
  ["traktdelen larmar på sitt Viktigt", "const VIDA_UTAN_LARM = new Set(['L_TRAKTDEL', 'SV_FASTIGHET']);", "const VIDA_UTAN_LARM = new Set<string>([]);", OBJ],
  ["Vidas Viktigt slås inte upp", "const viktigt = (nyckel && viktigtPer?.get(nyckel)) || null;", "const viktigt = null;", OBJ],
  ["symbolen får inte Viktigt", "hash: innehallHash({ type: m.type, comment: m.comment, viktigt: m.viktigt }), kommentar: m.comment || null, viktigt: m.viktigt || null,", "hash: innehallHash({ type: m.type, comment: m.comment, viktigt: m.viktigt }), kommentar: m.comment || null, viktigt: null,", OBJ],

  // ── kommentartexten ──
  ["Viktigt-only-rader kommer med som kommentar", "const harOvrigt = (r: Pick<KommentarVy, 'text'>): boolean => r.text.trim() !== '';", "const harOvrigt = (_r: Pick<KommentarVy, 'text'>): boolean => true;", KOMM],

  // ── synlighet ──
  ["kartan i minifönstret räknas inte som sedd", "if (karta_i_mini) app_syntes = true;\n  else if", "if (false) app_syntes = true;\n  else if", SYN],
  ["fokus krävs inte", "else app_syntes = f.synligt && f.fokus;", "else app_syntes = f.synligt;", SYN],
  ["okänt blir ett ja", "app_syntes = f.synligt === false || f.fokus === false ? false : null;", "app_syntes = f.synligt === false || f.fokus === false ? false : true;", SYN],
  ["minikartan 'öppen' ignoreras när kartan är i stora", "const karta_i_mini = i.kartaIMini && i.miniOppen;", "const karta_i_mini = i.kartaIMini;", SYN],
  ["synlighet sparas inte på visningen", "        ...larmSynlighet(lasMini(i)),\n", "", HOOK],
  ["saknade kolumner tappar visningen", "if (error && !utanSynlighet && arKolumnSaknas(error)) {", "if (false) {", KO],
  ["försöket utan kolumner minns inte", "{ utanSynlighet = true; ({ error } =", "{ ({ error } =", KO],

  // ── UI ──
  ["stora kortet saknar Viktigt-rutan", "        {kort.viktigt && (\n          <div data-testid=\"larm-viktigt\"", "        {false && (\n          <div data-testid=\"larm-viktigt\"", KORT],
  ["+-raden visar kommentaren i stället för Viktigt", "{en.viktigt ? <span data-testid=\"larm-fler-viktigt\"", "{false ? <span data-testid=\"larm-fler-viktigt\"", KORT],
  ["stora knappen heter Sett", "          <span>Uppfattat</span>", "          <span>Sett</span>", KORT],
  ["stora knappen bara 112 px bred", "SETT_KNAPP_MIN_PX = 64", "SETT_KNAPP_MIN_PX = 40", KORT],
  ["minirad visar kommentar i stället för Viktigt", "{viktigt ? <span data-testid=\"mini-larm-viktigt\"", "{false ? <span data-testid=\"mini-larm-viktigt\"", MINI],
  ["minirad-knappen heter Sett", "aria-label={`Uppfattat ${kort.namn}`} onClick={(e) => { e.stopPropagation(); sett(); }}", "aria-label={`Sett ${kort.namn}`} onClick={(e) => { e.stopPropagation(); sett(); }}", MINI],
  ["bladet heter Sett", ">✓ Uppfattat</button>", ">✓ Sett</button>", BLAD],

  // ── instruktionskortet och listan (samma knapp som larmets) ──
  ["instruktionsknappen heter Sett", "etikett = 'Uppfattat' }", "etikett = 'Sett' }", INSTR],
  ["Uppfattat alla heter Sett alla", 'etikett="Uppfattat alla"', 'etikett="Sett alla"', INSTR],
  ["instruktionsknappen har egen storlek", "INSTRUKTION_SETT_MIN_PX = SETT_KNAPP_MIN_PX;", "INSTRUKTION_SETT_MIN_PX = 56;", INSTR],
  ["instruktionsknappens ikon har egen storlek", "fontSize: TYP.titel.fontSize }}>check", "fontSize: 26 }}>check", INSTR],

  // ── testläget och minikartan (2026-12-04: "inget larmkort i testläge") ──
  ["testläget glömmer inte 'varnat' när maskinen lämnat hindret", "if (inp.torr) {\n      let ny: VisatKarta | null = null;", "if (false as boolean) {\n      let ny: VisatKarta | null = null;", HOOK],
  ["testläget glömmer inte Uppfattat när maskinen lämnat hindret", "if (Array.from(kvittRef.current.keys()).some((id) => !r.state.steg[id]))", "if (false as boolean)", HOOK],
  ["minirad visar kortets första avstånd i stället för det levande", "{kort.avstandM != null && <MiniMeter id={kort.id} reserv={kort.avstandM} />}", "{kort.avstandM != null && <b data-testid=\"mini-larm-meter\">{kort.avstandM} m</b>}", MINILARM],

  // ── ytor med Viktigt larmar vid närmande utifrån (2026-12-05) ──
  ["ytan larmar inte vid närmande (bara inne)", "    return !!o.viktigt && o.kantM != null && Number.isFinite(o.kantM) && o.kantM <= (prev === 'ute' ? NARA_M : NARA_M + HYSTERES_NARA_M);", "    return false;", LARM],
  ["ytan larmar utan Viktigt-rad vid närmande", "    return !!o.viktigt && o.kantM != null", "    return o.kantM != null", LARM],
  ["ytans radie saknar hysteres", "o.kantM <= (prev === 'ute' ? NARA_M : NARA_M + HYSTERES_NARA_M);", "o.kantM <= NARA_M;", LARM],
  ["ytans radie är dubbelt så stor", "o.kantM <= (prev === 'ute' ? NARA_M : NARA_M + HYSTERES_NARA_M);", "o.kantM <= (prev === 'ute' ? 2 * NARA_M : 2 * NARA_M + HYSTERES_NARA_M);", LARM],
  ["ytan räknas från mitten i stället för kanten i rangordningen", "if (o.kalla === 'yta') return o.inne ? 0 : (o.kantM != null && Number.isFinite(o.kantM) ? o.kantM : 0);", "if (o.kalla === 'yta') return 0;", LARM],
  ["rangordningen ignorerar avståndet", "    || rangAvstand(a.o) - rangAvstand(b.o)\n", "\n", LARM],
  ["Viktigt-hinder tävlar inte med Röd på avstånd", "if ((o.grupp === 'fara' && !o.forbjuden) || o.viktigt) return 0;", "if (o.grupp === 'fara' && !o.forbjuden) return 0;", LARM],
  ["Röd tävlar inte på avstånd med Viktigt", "if ((o.grupp === 'fara' && !o.forbjuden) || o.viktigt) return 0;", "if (o.viktigt) return 0;", LARM],
  ["utanför en redan varnad yta står raden 'Du är i …'", "      if (o.inne) passage = passage ?? { id: o.id, namn: o.bricka ?? o.namn, grupp: o.grupp, farg: larmFarg(o), sedd: true };", "      passage = passage ?? { id: o.id, namn: o.bricka ?? o.namn, grupp: o.grupp, farg: larmFarg(o), sedd: true };", LARM],
  ["fara-ytans röda kant startar vid närmande", "if (nuMs != null && arFaraYta(o) && o.inne) {", "if (nuMs != null && arFaraYta(o)) {", LARM],
  ["kortet säger 'inne i ytan' fast maskinen är utanför", "  if (!o.inne) return o.forbjuden ? 'Du närmar dig ytan, kör inte in' : 'Du närmar dig ytan';\n", "", LARM],
  ["kortet visar inga meter till kanten", "if (o.kalla === 'yta') return !o.inne && o.kantM != null && Number.isFinite(o.kantM) ? Math.round(o.kantM) : null;", "if (o.kalla === 'yta') return null;", LARM],
  ["+-raden säger 'inne i ytan' fast maskinen är utanför", "(o.inne ? 'inne i ytan' : 'intill ytan')", "'inne i ytan'", LARM],
  ["egen yta får inget kantavstånd", "...(viktigt && !inne ? { kantM: avstandTillYtaM(pos, [y.ring]) } : viktigt ? { kantM: 0 } : {}),", "", OBJ],
  ["Vidas yta får inget kantavstånd", "if (viktigt) kant = Math.min(kant, avstandTillYtaM(pos, ringar));", "", OBJ],
  ["Vidas yta tappar kantM på objektet", "...(viktigt ? { kantM: kant } : {}), ", "", OBJ],
  ["kortets 'kvar' räknar bara inne (kortet försvinner under närmandet)", "const kvar = !!o && arNaraNu(o);", "const kvar = !!o && (o.kalla === 'yta' ? !!o.inne : (o.avstandM ?? Infinity) <= 50);", HOOK],
  ["kortet kan inte räkna avståndet till ytans kant", "if (!pos || !o || (o.kalla === 'yta' && (o.inne || !o.viktigt))) return null;", "if (!pos || !o || o.kalla === 'yta') return null;", HOOK],
  ["loggen räknar bara ytor man är inne i", "      const nu = arNaraNu(o);\n", "      const nu = o.kalla === 'yta' ? !!o.inne : arNaraNu(o);\n", HOOK],
  ["loggen saknar ute/inne för ytor", "lage: o.kalla === 'yta' ? (o.inne ? 'inne' : 'ute') : null, ", "", HOOK],
  ["loggen ger inget kantavstånd för ytor", "const d = o.kalla === 'yta' ? (o.inne ? 0 : o.kantM) : o.avstandM;", "const d = o.kalla === 'yta' ? 0 : o.avstandM;", HOOK],

  // ── sidan ──
  ["sidan skickar inte Viktigt till larmet", "    viktigt: viktigtNu,   // Viktigt-raden per nyckel: en markering med Viktigt larmar vid närmande oavsett typ\n", "", SIDA],
  ["sidan skickar inte minifönstrets läge", "    synlighet: () => ({ miniOppen: miniFonsterOppetRef.current, kartaIMini: miniOppenRef.current }),   // larm_visat: syntes larmet för föraren?\n", "", SIDA],
];

kor({ filer: [...new Set(M.map((m) => m[3]))], tester: TESTER, standardFil: LARM, mutationer: M });
