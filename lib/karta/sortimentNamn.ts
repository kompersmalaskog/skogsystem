// Flyttad ur components/planering/PlannerKarna.tsx (uppdelningen, steg 2B) — ordagrant, ingen ändring av innehållet.
// Kort sortimentsnamn för skotningspanelen: "Björk Massa: BjörkmavFall_V3" → "Björk massa".
// Strippar apt-namnet (efter ':') och gemenar sortimentstypen — ren härledning ur befintlig
// sträng, ingen ny mappning. (Övr_löv/Unclassified härleds som de är.)
export function kortSortiment(raw: string): string {
  const utanApt = (raw || '').split(':')[0].trim();
  const ord = utanApt.split(/\s+/).filter(Boolean);
  if (ord.length <= 1) return utanApt;
  return ord[0] + ' ' + ord.slice(1).map(w => w.toLowerCase()).join(' ');
}
