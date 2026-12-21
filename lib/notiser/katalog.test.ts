// Vakt: varje notistyp appen kan skicka till en person står i katalogen (lib/notiser/katalog.ts).
// Typerna samlas ur flushens källa (n.typ === "…" och de importerade typkonstanterna) och ur varje typ: '…' som
// sparas i notislistan (sparaNotiser / skickaPushTillMedarbetare). En ny notis utan katalograd fäller testet.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { KATALOG, OMRADEN, katalogGrupper } from './katalog'
import * as LEDIGHET from '@/lib/ledighet/notis'
import * as LASS from '@/lib/lastbil/lass/notis'
import * as STICKPROV from '@/lib/egenkontrollStickprovNotis'
import * as LON from '@/lib/lonesystem/granskaNotis'
import * as ATK from '@/lib/admin/atkNotis'
import * as INVENTARIE from '@/lib/inventarier/notis'
import * as BESOK from '@/lib/besok/paminnelse'
import * as GODKANN from '@/lib/lastbil/godkannNotis'
import * as EJSETT from '@/lib/besok/ejsett'
import * as STOPP from '@/lib/arbetsmiljo/stoppNotis'
import * as TILLBUD from '@/lib/arbetsmiljo/tillbudNotis'
import * as KEMIKALIE from '@/lib/arbetsmiljo/kemikalieNotis'
import * as ANMAL from '@/lib/arbetsmiljo/anmalNotis'
import * as LAGAT from '@/lib/arbetsmiljo/lagatBesked'
import * as ARSHJUL from '@/lib/arbetsmiljo/arshjulNotis'
import * as MATDON from '@/lib/kalibrering/matdonNotis'
import * as MASKINKOD from '@/lib/maskinkonto/notis'
import * as LARMPLATS from '@/lib/larmKontrollNotis'
import * as IMPORT from '@/lib/datahalsa/importLarmNotis'
import * as GROT from '@/lib/grotvy/paminnelse'
import * as TIDSKRAV from '@/lib/tidskrav/paminnelse'

const ROT = process.cwd()
const typer = new Set(KATALOG.map(p => p.typ))

function filer(dir: string): string[] {
  return readdirSync(join(ROT, dir)).flatMap(f => {
    const p = join(dir, f)
    if (statSync(join(ROT, p)).isDirectory()) return f === 'node_modules' ? [] : filer(p)
    return /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) ? [p] : []
  })
}

describe('katalogen', () => {
  it('varje n.typ === "…" i flushen står i katalogen', () => {
    const kalla = readFileSync(join(ROT, 'app/api/notis/flush/route.ts'), 'utf8')
    const hittade = [...kalla.matchAll(/n\.typ === "([a-zåäö_]+)"/g)].map(m => m[1])
    expect(hittade.length).toBeGreaterThan(3)
    for (const t of hittade) expect(typer.has(t), `"${t}" saknas i katalogen`).toBe(true)
  })

  it('varje typkonstant flushen skickar står i katalogen', () => {
    const moduler = [LEDIGHET, LASS, STICKPROV, LON, ATK, INVENTARIE, BESOK, GODKANN, EJSETT, STOPP, TILLBUD, KEMIKALIE, ANMAL, LAGAT, ARSHJUL, MATDON, MASKINKOD, LARMPLATS, IMPORT, GROT, TIDSKRAV]
    const konstanter = moduler.flatMap(m => Object.entries(m))
      .filter(([namn, v]) => typeof v === 'string' && /^[A-Z_]+$/.test(namn) && !/(URL|LANK|TAG)$/.test(namn) && /^[a-zåäö_]+$/.test(v as string))
      .map(([, v]) => v as string)
    expect(konstanter.length).toBeGreaterThan(20)
    for (const t of konstanter) expect(typer.has(t), `"${t}" saknas i katalogen`).toBe(true)
    // Konstanter som inte exporteras som strängar.
    for (const t of [...LON.LON_NOTIS_TYPER, ...IMPORT.IMPORT_NOTIS_TYPER]) expect(typer.has(t), `"${t}" saknas i katalogen`).toBe(true)
  })

  it('hemkomst och väder (läses ur källan: modulerna drar in serverkod)', () => {
    for (const [fil, re] of [['lib/hemkomst/larm.ts', /export const HEMKOMST_[A-Z]+ = '([a-z_]+)'/g], ['lib/kalibrering/vaderServer.ts', /export const KALIB_VADER = '([a-z_]+)'/g]] as const) {
      const t = [...readFileSync(join(ROT, fil), 'utf8').matchAll(re)].map(m => m[1])
      expect(t.length).toBeGreaterThan(0)
      for (const x of t) expect(typer.has(x), `"${x}" saknas i katalogen`).toBe(true)
    }
  })

  it('varje typ som sparas i notislistan står i katalogen', () => {
    const skickare = [...filer('app'), ...filer('lib')].filter(f => {
      const s = readFileSync(join(ROT, f), 'utf8')
      return /sparaNotiser\(|skickaPushTillMedarbetare\(/.test(s) && !f.includes('lib/notiser/')
    })
    expect(skickare.length).toBeGreaterThan(4)
    const hittade = skickare.flatMap(f => [...readFileSync(join(ROT, f), 'utf8').matchAll(/typ: ['"]([a-z_]+)['"]/g)].map(m => m[1]))
    for (const t of hittade) expect(typer.has(t), `"${t}" saknas i katalogen`).toBe(true)
  })

  it('varje typ står en gång, och varje post har ett känt område', () => {
    expect(new Set(KATALOG.map(p => p.typ)).size).toBe(KATALOG.length)
    for (const p of KATALOG) expect(OMRADEN).toContain(p.omrade)
    expect(katalogGrupper().flatMap(g => g.poster)).toHaveLength(KATALOG.length)
  })
})
