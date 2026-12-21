import { createBrowserClient } from '@supabase/ssr'
import { medDbFelLogg } from './dbFel/regel'
import { rapporteraKlient } from './dbFel/klient'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

// Databasfel (status 300, 400, 5xx) rapporteras vid sidan av, så en sida som tyst visar ingenting syns i Datahälsa
// (lib/dbFel). Svaret till appen är orört.
export const supabase = createBrowserClient(supabaseUrl, supabaseAnonKey, {
  global: { fetch: typeof window !== 'undefined' ? medDbFelLogg(window.fetch.bind(window), rapporteraKlient) : undefined },
})
