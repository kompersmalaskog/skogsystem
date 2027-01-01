// Körvyns kamera och följ (kamerasetup, närhetskö, följ per fix, paus vid drag/zoom, Centrera, Spara zoomen) och minikartans koppling bor sedan uppdelningen (steg 3E-3) i
// lib/hooks/useKorvyKamera.ts och lib/hooks/useMinikartaKoppling.ts, inte i components/planering/PlannerKarna.tsx. Källvakter som tidigare sökte raderna i sidan läser sidan + denna text.
import fs from 'node:fs';
import path from 'node:path';

export const KORVY_KAMERA_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'lib/hooks/useKorvyKamera.ts'), 'utf8');
export const MINIKARTA_KOPPLING_KALLA: string = fs.readFileSync(path.join(process.cwd(), 'lib/hooks/useMinikartaKoppling.ts'), 'utf8');
