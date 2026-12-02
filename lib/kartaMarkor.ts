// HTML-markörer (maplibregl.Marker) på en karta med 3D-terräng läser terrängens djupbuffert (gl.readPixels) EFTER VARJE kartrörelse för att avgöra om markören skyms av en kulle
// (Marker._updateOpacity → terrain.depthAtPoint, två läsningar per markör, högst var 100 ms). readPixels väntar in GPU:n: på maskindatorn (H8 2026-12-02) låg kartan i stora fönstret med
// körvyns hela tid pågående easeTo, varje bild fick en synkron GPU-väntan, och huvudtråden stod 43–49 s av 60.
// En varnings-⚠ ska ALDRIG tonas ner av terrängen — den är en varning, och den ligger på en väg man kör på. Därför stängs läsningen av på just de markörerna.
// Gäller alla markörer som är små varningar/knappar utan behov av terrängskymning. Lägg ALDRIG tillbaka läsningen på dem.

/** Stänger av terrängens skymningskontroll (depthAtPoint) för en markör: den visas alltid med full styrka. Returnerar samma markör. */
export function utanDjupLasning<T>(marker: T): T {
  const m = marker as any;
  m._updateOpacity = () => { /* ingen readPixels; markören skyms aldrig av terrängen */ };
  return marker;
}
