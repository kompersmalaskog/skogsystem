// Modulklasserna för 4N-0 (delas av klassa.mjs och bundle.mjs). Ändras de ändras utfallet — de är en del av resultatet.
// Modulmönster (substrängar i importvägen). MASKIN = bara körvyn/maskinläget använder det.
export const MASKIN_MONSTER = [
  'components/maskin/', 'components/maskinkonto', 'components/minikarta', 'components/massaved',
  'hooks/useKorvy', 'hooks/useSkotarLass', 'hooks/useBesokHytt', 'hooks/useHyttNotiser', 'hooks/useInstruktioner',
  'hooks/useMinikarta', 'hooks/useGrind', 'hooks/useFallning', 'hooks/useNyttFranPlaneraren', 'hooks/useVaderHytt',
  'hooks/useHyttsparLogg', 'hooks/useAvverkadAreal', 'hooks/useKorordningKarta', 'hooks/useAvlaggKarta',
  'hooks/useMassaLangd', 'hooks/useGpsSaknasLang', 'hooks/useMaskinLada', 'hooks/useMaskinerNu', 'hooks/useLarmKontroll',
  'hooks/useProduktionSiffror', 'hooks/useHogMarkeringar',
  'lib/skotarLass', 'lib/larm/', 'lib/instruktioner', 'lib/besok', 'lib/hytt/', 'lib/minikarta', 'lib/maskinstart',
  'lib/maskindatorStart', 'lib/maskinkonto', 'lib/maskinPlats', 'lib/maskinNamn', 'lib/maskinSom', 'lib/maskinAdress',
  'lib/gpsKalla', 'lib/gpsSaknas', 'lib/gpsTakt', 'lib/massaLangd', 'lib/korvy', 'lib/korordning', 'lib/grind',
  'lib/skotarHogar', 'lib/enhetMaskin', 'lib/senasteObjekt', 'lib/appStart', 'lib/objektKandidater', 'lib/objektAvstamning',
  'lib/avverkad', 'lib/hyttspar', 'lib/vaderHytt', 'lib/kalibrering/vader', 'lib/produktionVy', 'lib/produktionSiffror',
  'lib/omradeFramsteg', 'lib/larmKontroll', 'lib/larmpunkter', 'lib/skarmVaken', 'lib/serverKlocka', 'lib/telefonGps',
];
// PLAN = bara planeraren använder det.
export const PLAN_MONSTER = [
  './brandrisk-panel', './korbarhet-panel', './volym-panel', './PdfLasare', './ObjektValjare', './panel-error-boundary',
  'components/planering/SnitselPanel', 'components/planering/YtaSparLista', 'components/planering/Klar', 'components/planering/Risker',
  'components/planering/BesokPlanerare', 'components/planering/LinjeRedList', 'components/planering/KorordningPanel',
  'components/planering/VagRiskRader', 'components/planering/TraktAnalysRad', 'components/planering/AvvikelseFlode',
  'hooks/useKlarFalt', 'hooks/useLinjeRedigering', 'hooks/useRiskLast', 'hooks/useBesokPlanerare', 'hooks/usePlaneringsObjekt',
  'lib/klar', 'lib/snitsel', 'lib/hornRedigering', 'lib/ringEdit', 'lib/traktTopologi', 'lib/tmaVagar', 'lib/vagRisk',
  'lib/brandrisk', 'lib/smhi-brandrisk', 'lib/gpsSparYta', 'lib/gpsSparLinje', 'lib/linjeRedigering', 'lib/avslutaObjekt',
  'lib/riskbedomning', 'lib/justeradGrans', 'lib/redigering', 'lib/prognos', 'lib/g15Forslag', 'lib/gallring', 'lib/traktAnalys',
  'lib/startaJobb', 'lib/objekt/data', 'lib/ritaPunkter', 'lib/geoMat', 'lib/ritlageSparr', 'lib/figurEtikettBild',
];

export const klassaModul = (spec) => {
  if (MASKIN_MONSTER.some((m) => spec.includes(m))) return 'M';
  if (PLAN_MONSTER.some((m) => spec.includes(m))) return 'P';
  return null;
};

