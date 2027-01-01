// Mutationskontroll för MaskinVy/PlaneringsVy (steg 4N-3b/c: lib/hooks/useMaskinVy.ts, lib/hooks/usePlaneringsVy.ts, components/maskin/MaskinVyDelar.tsx + sidans anrop):
// varje beteende ska bli RÖTT när EN sak ändras. Motorn: scripts/mutationsmotor.mjs.
//
// Kör:  node scripts/mutationskontroll-maskinvy.mjs   (EN tung körning åt gången; rör components/planering/PlannerKarna.tsx — kör aldrig medan en golden-körning pågår)
import { kor } from "./mutationsmotor.mjs";

const H = "lib/hooks/useMaskinVy.ts";
const P = "lib/hooks/usePlaneringsVy.ts";
const J = "components/maskin/MaskinVyDelar.tsx";
const SIDA = "components/planering/PlannerKarna.tsx";
const TESTER = ["lib/hooks/useMaskinVy.test.tsx", "lib/hooks/maskinVy.vakter.test.ts", "components/maskin/MaskinVyDelar.render.test.tsx"];

// Utelämnad med skäl: "Start: testfliken minns startobjekt" (`!arTestflik && kalla === 'fix'` → `kalla === 'fix'`) är en ekvivalent mutant — i testfliken är live-fixen alltid null
// (`arTestflik ? null : senasteGiltigaGpsFix()`), så kalla kan aldrig vara 'fix' där; villkoret är ett dubbelt skydd.
const M = [
  // useMaskindatorJa
  ["Ja: tilldelar inte maskinen", "          .update({ [col]: enhetMaskinId, status: 'pagaende', pagaende_startad_timestamp: nowIso })", "          .update({ status: 'pagaende', pagaende_startad_timestamp: nowIso })", H],
  ["Ja: sätter inte pågående", "          .update({ [col]: enhetMaskinId, status: 'pagaende', pagaende_startad_timestamp: nowIso })", "          .update({ [col]: enhetMaskinId, pagaende_startad_timestamp: nowIso })", H],
  ["Ja: skotare får skördarens fält", "const col = kort.roll === 'skordare' ? 'skordare_maskin_id' : 'skotare_maskin_id';", "const col = 'skordare_maskin_id';", H],
  ["Ja: skriver i databasen också i testläget", "      if (!testlageAktivRef.current) {   // TESTLÄGE: simulera starten, skriv INGET i DB", "      if (true) {   // TESTLÄGE: simulera starten, skriv INGET i DB", H],
  ["Ja: ett databasfel stoppar inte", "        if (error) { visaBesked('Kunde inte starta: ' + error.message); return; }", "        if (error) { visaBesked('Kunde inte starta: ' + error.message); }", H],
  ["Ja: startobjektet minns i testläget", "      if (!testlageAktivRef.current) sattSenasteObjekt(enhetMaskinId, kort.objektId);   // föraren bekräftade", "      sattSenasteObjekt(enhetMaskinId, kort.objektId);   // föraren bekräftade", H],
  ["Ja: kandidaterna hålls inte i synk", "      if (idx >= 0) maskindatorObjektRef.current[idx] = { ...maskindatorObjektRef.current[idx], [col]: enhetMaskinId, status: 'pagaende' };", "", H],
  ["Ja: kortet stängs inte", "      setMaskindatorKort(null);\n    } finally {", "    } finally {", H],
  ["Ja: sparar-flaggan släpps inte", "    } finally {\n      setMaskindatorSparar(false);", "    } finally {", H],
  ["Ja: dubbeltryck under pågående sparning", "if (!kort || maskindatorSparar || !enhetMaskinId) return;", "if (!kort || !enhetMaskinId) return;", H],
  ["Ja: utan maskin", "if (!kort || maskindatorSparar || !enhetMaskinId) return;", "if (!kort || maskindatorSparar) return;", H],
  // useMaskindatorStart
  ["Start: utan maskinläge", "    if (!maskinlage || !enhetMaskinId) return;        // maskinläge", "    if (!enhetMaskinId) return;        // maskinläge", H],
  ["Start: utan vald maskin", "    if (!maskinlage || !enhetMaskinId) return;        // maskinläge", "    if (!maskinlage) return;        // maskinläge", H],
  ["Start: rör ett redan valt objekt", "    if (valtObjekt) return;                           // ett objekt är redan valt", "", H],
  ["Start: väntar inte på maskinregistret", "    if (dimMaskiner.length === 0) return;", "", H],
  ["Start: skottet tas inte", "    maskindatorStartGjordRef.current = true;\n", "", H],
  ["Start: skottet kollas inte", "    if (maskindatorStartGjordRef.current) return;\n", "", H],
  ["Start: förar-auto-select tystas inte", "    autoValjGjordRef.current = true;", "", H],
  ["Start: roll ur fel fält", "      const enhetRoll = rollAvMaskintyp(dm?.maskin_typ);", "      const enhetRoll = rollAvMaskintyp(dm?.klarar_typ);", H],
  ["Start: gammal laddare stoppas inte", "      if (kandidatStoppRef.current) kandidatStoppRef.current();\n", "", H],
  ["Start: klar-flaggan sätts alltid", "            if (r.ok) { maskindatorObjektRef.current = r.kandidater; setMaskindatorGeoKlar(true); }", "            { maskindatorObjektRef.current = r.kandidater; setMaskindatorGeoKlar(true); }", H],
  ["Start: ett kast släpper inte svart", "      setStartIngenKarta(true);\n    });", "    });", H],
  ["Start: förarlistan släpper inte svart", "if (atgard.typ === 'lista' || !objektRad) { setStartIngenKarta(true); return; }", "if (atgard.typ === 'lista' || !objektRad) { return; }", H],
  ["Start: tilldelat objekt öppnas inte", "      } else if (atgard.typ === 'tilldelat') {\n        oppnaKorvyPa(objektRad, atgard.roll);", "      } else if (atgard.typ === 'tilldelat') {", H],
  // useMaskindatorAvstamning
  ["Avstämning: 200 m-regeln räknar utanför objektet", "      if (o && objektTraffPunkt(o, pos.lat, pos.lon)) {", "      if (o) {", H],
  ["Avstämning: 200 m-regeln gör aldrig ja", "        if (implicitJa(acc.km)) { maskindatorJa(); }", "", H],
  ["Avstämning: A4-bytet körs medan kortet visas", "      return;   // medan kortet visas gör vi inte A4-bytet", "", H],
  ["Avstämning: körs i testfliken", "if (testlageAktivRef.current || !valtObjekt?.id || !maskindatorGeoKlar || avstamningPagarRef.current) return;", "if (!valtObjekt?.id || !maskindatorGeoKlar || avstamningPagarRef.current) return;", H],
  ["Avstämning: körs utan öppet objekt", "if (testlageAktivRef.current || !valtObjekt?.id || !maskindatorGeoKlar || avstamningPagarRef.current) return;", "if (testlageAktivRef.current || !maskindatorGeoKlar || avstamningPagarRef.current) return;", H],
  ["Avstämning: körs innan kandidaterna laddats", "if (testlageAktivRef.current || !valtObjekt?.id || !maskindatorGeoKlar || avstamningPagarRef.current) return;", "if (testlageAktivRef.current || !valtObjekt?.id || avstamningPagarRef.current) return;", H],
  ["Avstämning: körs medan ett byte hämtas", "if (testlageAktivRef.current || !valtObjekt?.id || !maskindatorGeoKlar || avstamningPagarRef.current) return;", "if (testlageAktivRef.current || !valtObjekt?.id || !maskindatorGeoKlar) return;", H],
  ["Avstämning: körs utan roll ur registret", "    const roll = enhetRollRef.current;\n    if (!roll) return;\n    const r = stegaAvstamning({", "    const roll = enhetRollRef.current || 'skotare';\n    const r = stegaAvstamning({", H],
  ["Avstämning: ett avböjt kort glöms", "      redanFragat: (id) => maskindatorFragatRef.current.has(id),\n    });\n    avstamningsMinneRef.current = r.minne;", "      redanFragat: () => false,\n    });\n    avstamningsMinneRef.current = r.minne;", H],
  ["Avstämning: minnet sparas inte", "    avstamningsMinneRef.current = r.minne;\n    if (r.atgard", "    if (r.atgard", H],
  ["Avstämning: ett byte låser aldrig upp", "      } finally { avstamningPagarRef.current = false; }", "      } finally { }", H],
  ["Avstämning: byte utan notis", "          setMaskindatorBesked(`Bytte till ${traff.namn ?? 'objektet'}`);", "", H],
  ["Avstämning: ej tilldelat visar inte kortet", "          visaMaskindatorKort(rad, roll);", "", H],
  ["Avstämning: bytet minns objektet i testfliken", "          if (!testlageAktivRef.current) sattSenasteObjekt(enhetMaskinId, traff.id);   // avstämningen sker bara mot en RIKTIG fix", "          sattSenasteObjekt(enhetMaskinId, traff.id);   // avstämningen sker bara mot en RIKTIG fix", H],
  // useIngetObjektFraga
  ["Inget objekt: frågar flera gånger", "    ingetObjektFragatRef.current = true;\n", "", H],
  ["Inget objekt: frågar i testfliken", "    if (testlageAktivRef.current || !maskinlage || !enhetMaskinId || !maskindatorGeoKlar || !gpsFixFarsk) return;", "    if (!maskinlage || !enhetMaskinId || !maskindatorGeoKlar || !gpsFixFarsk) return;", H],
  ["Inget objekt: frågar på gammal fix", "    if (testlageAktivRef.current || !maskinlage || !enhetMaskinId || !maskindatorGeoKlar || !gpsFixFarsk) return;", "    if (testlageAktivRef.current || !maskinlage || !enhetMaskinId || !maskindatorGeoKlar) return;", H],
  ["Inget objekt: frågar innan kandidaterna laddats", "    if (testlageAktivRef.current || !maskinlage || !enhetMaskinId || !maskindatorGeoKlar || !gpsFixFarsk) return;", "    if (testlageAktivRef.current || !maskinlage || !enhetMaskinId || !gpsFixFarsk) return;", H],
  ["Inget objekt: frågar trots att ett objekt ligger här", "    if (traff) return;   // något ligger här", "", H],
  ["Inget objekt: frågar när starten gav karta", "if (ingetObjektFragatRef.current || ingetObjektKort || valtObjekt || !startIngenKarta) return;", "if (ingetObjektFragatRef.current || ingetObjektKort || valtObjekt) return;", H],
  ["Inget objekt: frågar med ett objekt valt", "if (ingetObjektFragatRef.current || ingetObjektKort || valtObjekt || !startIngenKarta) return;", "if (ingetObjektFragatRef.current || ingetObjektKort || !startIngenKarta) return;", H],
  ["Inget objekt: frågar utan roll", "    if (!pos || !roll) return;\n    const traff", "    if (!pos) return;\n    const traff", H],
  ["Inget objekt: spåret loggas inte", "    setUtanObjektLogg({ roll });", "", H],
  // väder och GPS-notis
  ["Väder: aktivt för skotare", "aktiv: instruktionerAktiv && !skotarKorvy,", "aktiv: instruktionerAktiv,", H],
  ["Väder: aktivt utanför maskinläget", "aktiv: instruktionerAktiv && !skotarKorvy,", "aktiv: !skotarKorvy,", H],
  ["Väder: inte torrt i testläget", "torr: !!testlage", "torr: false", H],
  ["GPS-notis: aktiv i testläget", "useGpsSaknasLang(instruktionerAktiv && hyttNotiserPa && !testlage)", "useGpsSaknasLang(instruktionerAktiv && hyttNotiserPa)", H],
  ["GPS-notis: aktiv med notiserna av", "useGpsSaknasLang(instruktionerAktiv && hyttNotiserPa && !testlage)", "useGpsSaknasLang(instruktionerAktiv && !testlage)", H],
  ["GPS-notis: aktiv utanför maskinläget", "useGpsSaknasLang(instruktionerAktiv && hyttNotiserPa && !testlage)", "useGpsSaknasLang(hyttNotiserPa && !testlage)", H],
  // PlaneringsVy
  ["Planering: sparar utanför planeringsläget", "    if (!klarGaller || !klarDataKlart || testlage) return;", "    if (!klarDataKlart || testlage) return;", P],
  ["Planering: sparar innan datan är läst", "    if (!klarGaller || !klarDataKlart || testlage) return;", "    if (!klarGaller || testlage) return;", P],
  ["Planering: sparar i testläget", "    if (!klarGaller || !klarDataKlart || testlage) return;", "    if (!klarGaller || !klarDataKlart) return;", P],
  ["Planering: sparar samma antal igen", "    if (klarFalt.klarKvarAntal === klarStatus.antalKvar) return;\n", "", P],
  ["Planering: sparar direkt utan väntan", "}, 1500);", "}, 0);", P],
  ["Planering: sparar inte tyst", "klarHook.spara({ klarKvarAntal: klarStatus.antalKvar }, true)", "klarHook.spara({ klarKvarAntal: klarStatus.antalKvar }, false)", P],
  ["Planering: timern städas inte", "    return () => clearTimeout(t);\n", "", P],
  // JSX-delarna
  ["Morgonkort: visas för skördare", "{skotarKorvy && skotarVader.kort && <MorgonKortVy", "{skotarVader.kort && <MorgonKortVy", J],
  ["Morgonkort: OK stänger inte", "onOk={skotarVader.stangKort}", "onOk={() => {}}", J],
  ["Prick: Klar utan dämpning", "...(dampaPa && kanDampas(", "...(true && kanDampas(", J],
  ["Prick: Klar på symboler som aldrig dämpas", "kanDampas(prickValt.typ, viktigtNycklar.has(markerNyckel(prickValt.id)))", "true", J],
  ["Prick: Klar trots Viktigt-rad", "kanDampas(prickValt.typ, viktigtNycklar.has(markerNyckel(prickValt.id)))", "kanDampas(prickValt.typ, false)", J],
  ["Prick: kortet visas utan körvy", "{korvyActive && prickValt && (", "{prickValt && (", J],
  ["Prick: Klar stänger inte kortet", "vaxlaKlarSymbol(prickValt.id); setPrickValt(null); }", "vaxlaKlarSymbol(prickValt.id); }", J],
  ["Prick: okänd typ saknar namn", "PRICK_NAMN[prickValt.typ] || 'Markering'", "PRICK_NAMN[prickValt.typ] || ''", J],
  ["GPS-kort: visas utan Web Serial", "{webSerialStott && (", "{true && (", J],
  ["GPS-kort: baudbyte skickas som text", "onChange={(e) => bytGpsBaud(e.target.value === 'auto' ? 'auto' : (Number(e.target.value) as BaudVal))}", "onChange={(e) => bytGpsBaud(e.target.value as any)}", J],
  ["GPS-kort: tomt maskinval sparas inte som ingen", "valjEnhetMaskin(e.target.value || null)", "valjEnhetMaskin(e.target.value)", J],
  ["GPS-kort: maskiner ur drift listas", ".filter((m) => maskinAktiv(m, new Date().toISOString().slice(0, 10)))", "", J],
  ["GPS-kort: installera erbjuds alltid", "{skaVisaInstallera(installPromptFangad, arStandalone) && (", "{true && (", J],
  // sidan
  ["Sidan: anropar inte vädret", "const vaderHytt = useMaskinVader({ instruktionerAktiv, skotarKorvy, besokMaskinId, testlage });", "const vaderHytt = { kort: null } as any;", SIDA],
  ["Sidan: ritar morgonkortet utanför komponenten", "<SkotarMorgonKort skotarKorvy={skotarKorvy} skotarVader={skotarVader} />", "<></>", SIDA],
  ["Sidan: ritar inte prick-kortet", "<PrickKort ", "<PrickKortX ", SIDA],
];

kor({ filer: [H, P, J, SIDA], tester: TESTER, standardFil: H, mutationer: M });
