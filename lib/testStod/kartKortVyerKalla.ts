// Trakt-kortet och markeringsmenyn (kortet vid tryck på en symbol, linje, zon, pil, Vidas yta eller avlägg) bor sedan uppdelningen (steg 4K-2) i
// components/planering/TraktInfoKort.tsx och MarkerMenyKort.tsx, inte i components/planering/PlannerKarna.tsx. Källvakter som tidigare sökte raderna i sidan läser sidan + denna text.
import fs from 'node:fs';
import path from 'node:path';

export const TRAKT_INFO_KORT_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'components/planering/TraktInfoKort.tsx'), 'utf8');
export const MARKER_MENY_KORT_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'components/planering/MarkerMenyKort.tsx'), 'utf8');
export const KART_KORT_VYER_KALLA: string = TRAKT_INFO_KORT_KALLA + '\n' + MARKER_MENY_KORT_KALLA;
