// Flyttad ur components/planering/PlannerKarna.tsx (uppdelningen, steg 2A) — ordagrant, ingen ändring av innehållet.

// Öppna extern länk utan att döda iOS standalone-PWA:n. Ett <a target="_blank"> navigerar
// där ofta IN-PLACE → appen kall-startar vid retur (kastas till objektväljaren, tappar vald
// trakt + GPS). window.open startar systembrowsern OVANPÅ och lämnar PWA:n levande; blockeras
// den no-op:ar den istället för att navigera bort. Ankaret behålls (href/target/rel) som
// fallback om JS fejlar. Anropas via onClick + preventDefault på varje extern länk.
export function openExternal(url: string) {
  if (url) window.open(url, '_blank', 'noopener,noreferrer');
}
