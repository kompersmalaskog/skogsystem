// Serverns rapportör: skriver raden direkt i db_fel med service-nyckeln, med den vanliga fetch (aldrig den inslagna),
// så ett fel när raden skrivs aldrig rapporterar sig självt. Högst ett per fel och minut per serverinstans.
import { DB_FEL_TABELL, Strypare, type DbFel } from './regel'

const strypare = new Strypare()

export function rapporteraServer(url: string, nyckel: string, kalla: 'server' | 'klient' = 'server') {
  return (f: DbFel): void => {
    if (!url || !nyckel || !strypare.slapp(f)) return
    void fetch(`${url}/rest/v1/${DB_FEL_TABELL}`, {
      method: 'POST',
      headers: { apikey: nyckel, authorization: `Bearer ${nyckel}`, 'content-type': 'application/json', prefer: 'return=minimal' },
      body: JSON.stringify({ kalla, tabell: f.tabell, status: f.status, kod: f.kod, meddelande: f.meddelande }),
    }).catch(() => {})
  }
}
