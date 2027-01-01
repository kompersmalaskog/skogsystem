// Regeln för den DIREKTA jämförelsen FÖRE↔EFTER i paritet.mjs (Martin 2026-12-31): en rad räknas som NY (eller BORTA) skillnad mellan lägena
// bara om den är STABIL — med i varje par — på BÅDA sidor. En rad som flimrar i något par på någon sida är brus:
// symbolklippets z/lay beror på om traktgränsen hunnit läsas, och då kan samma kod ge raden i ett par och inte i nästa,
// även när FÖRE och EFTER är identisk kod (uppmätt: #1436, FÖRE mot FÖRE gav 10 + 2 "nya" rader).
//
//   f, e = { rader: Set  (rader som finns i ALLA par),  brus: Set  (rader som finns i något par men inte alla) }
//
//   NY    = stabil i EFTER, finns inte alls i FÖRE (varken stabil eller flimrande)
//   BORTA = stabil i FÖRE, finns inte alls i EFTER
//   brus  = allt som flimrar på någon sida och därför inte kan avgöras
//
// Baslinjekontrollen (mot paritet-baslinje.json) rörs inte av detta: den är en egen spärr.
export function klassaDirekt(f, e) {
  const fBrus = f.brus || new Set(), eBrus = e.brus || new Set();
  const ny = [...e.rader].filter((r) => !f.rader.has(r) && !fBrus.has(r)).sort();
  const borta = [...f.rader].filter((r) => !e.rader.has(r) && !eBrus.has(r)).sort();
  // en rad som är stabil på ena sidan men flimrar på andra sidan är brus; en rad som flimrar på båda sidor också
  const brus = [...new Set([...fBrus, ...eBrus])].sort();
  return { ny, borta, brus };
}
