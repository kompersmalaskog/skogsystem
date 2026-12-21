// Webbläsarens rapportör: ett databasfel skickas till /api/db-fel (servern sparar det). Högst ett per fel och minut,
// alltid med webbläsarens egen fetch (aldrig Supabase-klienten, som skulle rapportera sig själv).
import { Strypare, type DbFel } from './regel'

const strypare = new Strypare()

export function rapporteraKlient(f: DbFel): void {
  if (typeof window === 'undefined' || !strypare.slapp(f)) return
  try {
    void window.fetch('/api/db-fel', {
      method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(f),
    }).catch(() => {})
  } catch { /* tyst */ }
}
