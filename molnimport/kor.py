"""Molnimportens huvudloop, steg 1: TA EMOT. Läser nya maskinfiler i OneDrive och lägger dem orörda i inkorgen.

    python -m molnimport.kor            # kör för alltid, ett varv i minuten
    python -m molnimport.kor --en-gang  # ett varv, sedan slut (för test och för en cron)

Regeln som aldrig bryts: bokmärket flyttas fram först när VARJE fil i varvet är sparad. Går något fel läses samma
ändringar om nästa varv, och eftersom en fil känns igen på sitt innehåll blir det ändå bara en rad. Ingen fil tappas.

Miljövariabler: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GRAPH_TENANT_ID, GRAPH_CLIENT_ID, GRAPH_CLIENT_SECRET, GRAPH_DRIVE_ID.
"""
from __future__ import annotations

import argparse
import logging
import os
import sys
import tempfile
import time

from .inkorg import MAPPAR, kandidater_ur_delta, lagringssokvag, sha256_strom
from .onedrive import OneDrive
from .supabase_klient import Supabase

KALLA = "onedrive"
VARV_SEK = 60

log = logging.getLogger("molnimport")


def ta_emot(od, sb, kandidat) -> str:
    """Laddar ner EN fil, sparar den om innehållet är nytt. Ger 'ny' eller 'fanns'."""
    with tempfile.TemporaryFile() as tmp:
        od.ladda_ner(kandidat.kalla_ref, tmp)
        tmp.seek(0)
        sha, storlek = sha256_strom(tmp)
        if sb.finns(sha):
            return "fanns"
        sokvag = lagringssokvag(sha, kandidat.typ)
        tmp.seek(0)
        sb.ladda_upp(sokvag, tmp)  # råfilen FÖRST: en rad i inkorgen pekar aldrig på en fil som saknas
        sb.lagg_i_inkorg({
            "sha256": sha, "filnamn": kandidat.filnamn, "filtyp": kandidat.typ, "storlek_byte": storlek,
            "kalla": KALLA, "kalla_ref": kandidat.kalla_ref, "lagring_sokvag": sokvag,
        })
        return "ny"


def ett_varv(od, sb, bevakade: set) -> dict:
    """Ett varv. Ger räknare för loggen. Kastar om något gick fel (då flyttas inte bokmärket)."""
    lage = sb.las_lage(KALLA)
    if lage is None:
        # Första gången: börja vid 'nu'. Historiken finns redan i databasen via datorns import.
        lage = od.senaste_lage()
        sb.spara_lage(KALLA, lage)
        log.info("Första start: läser filer som kommer från och med nu.")
        return {"ny": 0, "fanns": 0}
    raknare = {"ny": 0, "fanns": 0}
    nytt_lage = None
    for objekt, slutlage in od.andringar(lage):
        for k in kandidater_ur_delta(objekt, bevakade):
            utfall = ta_emot(od, sb, k)
            raknare[utfall] += 1
            log.info("%s: %s (%s)", "Sparad" if utfall == "ny" else "Fanns redan", k.filnamn, k.typ)
        nytt_lage = slutlage or nytt_lage
    if nytt_lage:
        sb.spara_lage(KALLA, nytt_lage)
    return raknare


def miljo(namn: str) -> str:
    v = os.environ.get(namn, "").strip()
    if not v:
        sys.exit(f"Saknar {namn}. Se molnimport/README.md.")
    return v


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--en-gang", action="store_true", help="ett varv, sedan slut")
    a = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    od = OneDrive(miljo("GRAPH_TENANT_ID"), miljo("GRAPH_CLIENT_ID"), miljo("GRAPH_CLIENT_SECRET"), miljo("GRAPH_DRIVE_ID"))
    sb = Supabase(miljo("SUPABASE_URL"), miljo("SUPABASE_SERVICE_ROLE_KEY"))
    bevakade: set = set()
    while True:
        try:
            if not bevakade:
                bevakade = od.bevakade_mappar(MAPPAR)
                log.info("Bevakar %d mappar under MOM-filer.", len(bevakade))
            r = ett_varv(od, sb, bevakade)
            if r["ny"] or r["fanns"]:
                log.info("Varv klart: %d nya, %d fanns redan.", r["ny"], r["fanns"])
        except Exception:
            log.exception("Varvet avbröts. Bokmärket står kvar, samma filer läses om nästa varv.")
            if a.en_gang:
                sys.exit(1)
        if a.en_gang:
            return
        time.sleep(VARV_SEK)


if __name__ == "__main__":
    main()
