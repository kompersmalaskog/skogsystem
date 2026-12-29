#!/usr/bin/env python3
"""Läs om klavmåtten i HQC-filernas mätpunkter efter fixen 2026-12-29.

Rottne (Dasa) skriver per mätpunkt tre värden: medel (Average), första och andra klavmåttet (First, Second).
Importen skilde inte på dem, så detalj_kontroll_stock_matpunkt fick operatörens ANDRA klavmått och maskinens
First i stället för medlen, och klave_first_mm/klave_second_mm blev tomma. Koden är lagad för nya filer;
det här skriptet rättar raderna som redan finns.

Skriptet rör BARA fyra kolumner i detalj_kontroll_stock_matpunkt: diameter_maskin_mm, diameter_operator_mm,
klave_first_mm och klave_second_mm, och bara på rader som redan finns (inga nya rader, ingen radering,
meta_importerade_filer och detalj_kontroll_stock rörs inte).

    python scripts/omimport-hqc-klavmatt.py                     # TORRKÖRNING: Rottne-maskinerna, skriver inget
    python scripts/omimport-hqc-klavmatt.py --maskin R64428     # bara en maskin
    python scripts/omimport-hqc-klavmatt.py --alla-maskiner     # också Ponsse (ska ge 0 ändringar)
    python scripts/omimport-hqc-klavmatt.py --skriv             # skriv, efter att torrkörningen granskats

Torrkörningen visar per maskin och kvartal: antal mätpunkter, andel inom ±4 mm och snittfel (maskin − klave),
FÖRE (det som står i databasen) och EFTER (det filen säger). Efter --skriv läses varje ändrad rad tillbaka.
"""
import argparse
import importlib.util
import os
import sys
from collections import defaultdict

import requests

ROT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BEHANDLADE = r"C:\Users\lindq\Kompersmåla Skog\Maskindata - Dokument\MOM-filer\Behandlade"
KOLUMNER = ('diameter_maskin_mm', 'diameter_operator_mm', 'klave_first_mm', 'klave_second_mm')
TOLERANS_MM = 4


def ladda_importmodul():
    spec = importlib.util.spec_from_file_location('imp6', os.path.join(ROT, 'skogsmaskin_import_version_6.py'))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    if not mod.init_supabase():
        raise SystemExit('FEL: kunde inte ansluta till Supabase — avbryter utan att röra något')
    return mod


def hqc_filer(maskiner):
    ut = []
    if not os.path.isdir(BEHANDLADE):
        raise SystemExit(f'FEL: hittar inte {BEHANDLADE}')
    for maskin in sorted(os.listdir(BEHANDLADE)):
        if maskiner is not None and maskin not in maskiner:
            continue
        for sub in ('HQC', 'hqc'):
            d = os.path.join(BEHANDLADE, maskin, sub)
            if os.path.isdir(d):
                ut += [os.path.join(d, f) for f in sorted(os.listdir(d)) if f.lower().endswith('.hqc')]
                break
    return ut


def hamta(mod, sokvag):
    r = requests.get(f'{mod.SUPABASE_URL}/rest/v1/{sokvag}', headers=mod.SUPABASE_HEADERS, timeout=60)
    if r.status_code != 200:
        raise SystemExit(f'FEL vid läsning ({r.status_code}): {r.text[:200]} — avbryter')
    return r.json()


def kvartal(datum):
    if not datum:
        return 'okänt'
    ar, man = str(datum)[:4], int(str(datum)[5:7])
    return f'{ar} K{(man - 1) // 3 + 1}'


class Stat:
    def __init__(self):
        self.n = 0
        self.inom = 0
        self.summa = 0

    def lagg(self, maskin, operator):
        if maskin is None or operator is None:
            return
        d = maskin - operator
        self.n += 1
        self.inom += abs(d) <= TOLERANS_MM
        self.summa += d

    def text(self):
        if not self.n:
            return '–'
        return f'{100 * self.inom / self.n:5.1f} % inom ±{TOLERANS_MM}, snitt {self.summa / self.n:+.2f} mm'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--maskin', action='append', help='maskin_id (kan anges flera gånger)')
    ap.add_argument('--alla-maskiner', action='store_true')
    ap.add_argument('--skriv', action='store_true', help='skriv ändringarna (annars torrkörning)')
    a = ap.parse_args()

    mod = ladda_importmodul()
    if a.maskin:
        maskiner = set(a.maskin)
    elif a.alla_maskiner:
        maskiner = None
    else:
        maskiner = {m for m in os.listdir(BEHANDLADE) if m.upper().startswith('R')}  # Rottne
    filer = hqc_filer(maskiner)
    print(f'{len(filer)} HQC-filer att läsa ({"SKRIVER" if a.skriv else "torrkörning"})')

    fore = defaultdict(Stat)
    efter = defaultdict(Stat)
    andringar = []          # (id, {kolumn: nytt})
    rorda = set()
    ej_i_db = 0
    for f in filer:
        data = mod.parse_hqc_file(f)
        filnamn = os.path.basename(f)
        stockar = hamta(mod, 'detalj_kontroll_stock?filnamn=eq.' + requests.utils.quote(filnamn, safe='')
                        + '&select=id,maskin_id,kontroll_datum,stam_nummer,stock_nummer')
        if not stockar:
            continue  # stockarna ligger under en tidigare fil (ackumulerande export) och rättas där
        per_stock = {(s['stam_nummer'], s['stock_nummer']): s for s in stockar}
        ids = ','.join(str(s['id']) for s in stockar)
        befintliga = hamta(mod, f'detalj_kontroll_stock_matpunkt?detalj_kontroll_stock_id=in.({ids})'
                           '&select=id,detalj_kontroll_stock_id,position_cm,' + ','.join(KOLUMNER))
        db = {(r['detalj_kontroll_stock_id'], r['position_cm']): r for r in befintliga}
        for mp in data['kontroll_matpunkter']:
            s = per_stock.get((mp['stam_nummer'], mp['stock_nummer']))
            if s is None:
                continue
            rad = db.get((s['id'], mp['position_cm']))
            if rad is None:
                ej_i_db += 1
                continue
            if rad['id'] in rorda:
                continue
            rorda.add(rad['id'])
            nyckel = (s['maskin_id'], kvartal(s['kontroll_datum']))
            fore[nyckel].lagg(rad['diameter_maskin_mm'], rad['diameter_operator_mm'])
            efter[nyckel].lagg(mp['diameter_maskin_mm'], mp['diameter_operator_mm'])
            diff = {k: mp[k] for k in KOLUMNER if mp[k] != rad[k]}
            if diff:
                andringar.append((rad['id'], diff))

    print()
    print(f'{"maskin":20} {"kvartal":9} {"punkter":>7}  före                                efter')
    for nyckel in sorted(fore):
        print(f'{nyckel[0]:20} {nyckel[1]:9} {fore[nyckel].n:7}  {fore[nyckel].text():35} {efter[nyckel].text()}')
    print()
    print(f'{len(rorda)} mätpunkter jämförda, {len(andringar)} ändras, {ej_i_db} i filerna saknar rad i databasen')

    if not a.skriv:
        print('Torrkörning: inget skrivet. Kör med --skriv när siffrorna ovan är granskade.')
        return

    h = dict(mod.SUPABASE_HEADERS)
    h['Prefer'] = 'return=representation'
    for rad_id, diff in andringar:
        r = requests.patch(f'{mod.SUPABASE_URL}/rest/v1/detalj_kontroll_stock_matpunkt?id=eq.{rad_id}',
                           headers=h, json=diff, timeout=60)
        if r.status_code not in (200, 204) or not r.json():
            raise SystemExit(f'FEL: rad {rad_id} skrevs inte ({r.status_code}): {r.text[:200]} — avbryter')
        tillbaka = r.json()[0]
        if any(tillbaka[k] != v for k, v in diff.items()):
            raise SystemExit(f'FEL: rad {rad_id} läste tillbaka {tillbaka}, väntade {diff} — avbryter')
    print(f'Skrivet och kontrollerat: {len(andringar)} rader.')


if __name__ == '__main__':
    sys.exit(main())
