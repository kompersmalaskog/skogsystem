"""Molnimportens huvudloop, steg 1: TA EMOT. Läser nya maskinfiler i OneDrive och lägger dem orörda i inkorgen.

    python -m molnimport.kor            # kör för alltid, ett varv i minuten
    python -m molnimport.kor --en-gang  # ett varv, sedan slut (för test och för en cron)

Regeln som aldrig bryts: ingen fil tappas. Bokmärket flyttas fram först när varje fil i varvet antingen är sparad
eller står i väntelistan (maskinfil_kalla_vantar). Väntelistan provas först i varje varv tills filen är sparad.
Kan inte ens väntelistan skrivas avbryts varvet och samma ändringar läses om nästa varv.

Varför väntelistan (9 dec 2026): en enda fil som inte gick att spara (H8E:s HPR, större än uppladdningsgränsen) höll
bokmärket stilla i åtta timmar. Varje varv laddade då ner allt sedan morgonen igen, och nya filer slutade komma in.

Miljövariabler: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GRAPH_TENANT_ID, GRAPH_CLIENT_ID, GRAPH_CLIENT_SECRET, GRAPH_DRIVE_ID.
"""
from __future__ import annotations

import argparse
import logging
import os
import sys
import tempfile
import time

from .inkorg import MAPPAR, Kandidat, kandidater_ur_delta, lagringssokvag, packa, sha256_strom
from .onedrive import OneDrive
from .supabase_klient import Supabase

KALLA = "onedrive"
VARV_SEK = 60

log = logging.getLogger("molnimport")


def ta_emot(od, sb, kandidat) -> str:
    """Laddar ner EN fil, sparar den packad om innehållet är nytt. Ger 'ny' eller 'fanns'.
    sha256 och storlek_byte gäller den OPACKADE filen, så samma fil känns igen oavsett hur den sparats."""
    with tempfile.TemporaryFile() as tmp, tempfile.TemporaryFile() as packad:
        od.ladda_ner(kandidat.kalla_ref, tmp)
        tmp.seek(0)
        sha, storlek = sha256_strom(tmp)
        if sb.finns(sha):
            return "fanns"
        tmp.seek(0)
        packat = packa(tmp, packad)
        packad.seek(0)
        sokvag = lagringssokvag(sha, kandidat.typ, packad=True)
        sb.ladda_upp(sokvag, packad, packad=True)  # råfilen FÖRST: en rad i inkorgen pekar aldrig på en fil som saknas
        sb.lagg_i_inkorg({
            "sha256": sha, "filnamn": kandidat.filnamn, "filtyp": kandidat.typ, "storlek_byte": storlek,
            "kalla": KALLA, "kalla_ref": kandidat.kalla_ref, "lagring_sokvag": sokvag, "packad": True,
        })
        log.info("%s: %.1f MB, packad %.1f MB", kandidat.filnamn, storlek / 1e6, packat / 1e6)
        return "ny"


def forsok(od, sb, kandidat, raknare: dict) -> None:
    """Tar emot en fil. Går det inte hamnar den i väntelistan i stället för att stoppa varvet."""
    try:
        utfall = ta_emot(od, sb, kandidat)
    except Exception as e:  # noqa: BLE001 — varje fel på EN fil ska bara gälla den filen
        log.warning("Väntar: %s (%s byte): %s", kandidat.filnamn, kandidat.storlek, e)
        sb.spara_vantar(KALLA, kandidat, f"{type(e).__name__}: {e}"[:1000])  # kastar den här är varvet avbrutet
        raknare["vantar"] += 1
        return
    raknare[utfall] += 1
    log.info("%s: %s (%s)", "Sparad" if utfall == "ny" else "Fanns redan", kandidat.filnamn, kandidat.typ)


def ett_varv(od, sb, bevakade: set) -> dict:
    """Ett varv. Ger räknare för loggen. Kastar om något gick fel (då flyttas inte bokmärket)."""
    raknare = {"ny": 0, "fanns": 0, "vantar": 0, "igen": 0}
    lage = sb.las_lage(KALLA)
    if lage is None:
        # Första gången: börja vid 'nu'. Historiken finns redan i databasen via datorns import.
        lage = od.senaste_lage()
        sb.spara_lage(KALLA, lage)
        log.info("Första start: läser filer som kommer från och med nu.")
        return raknare

    # Väntelistan först: filer som inte gick att spara förra gången.
    for v in sb.las_vantar(KALLA):
        k = Kandidat(kalla_ref=v["kalla_ref"], filnamn=v["filnamn"], typ=v["filtyp"], storlek=int(v.get("storlek_byte") or 0))
        fore = raknare["vantar"]
        forsok(od, sb, k, raknare)
        if raknare["vantar"] == fore:
            sb.klar_vantar(KALLA, k.kalla_ref)
            raknare["igen"] += 1
        else:
            raknare["vantar"] = fore  # räknas bara en gång: den stod redan där

    nytt_lage = None
    for objekt, slutlage in od.andringar(lage):
        for k in kandidater_ur_delta(objekt, bevakade):
            forsok(od, sb, k, raknare)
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
            if any(r.values()):
                log.info("Varv klart: %d nya, %d fanns redan, %d sparade ur väntelistan, %d nya i väntelistan.",
                         r["ny"], r["fanns"], r["igen"], r["vantar"])
        except Exception:
            log.exception("Varvet avbröts. Bokmärket står kvar, samma filer läses om nästa varv.")
            if a.en_gang:
                sys.exit(1)
        if a.en_gang:
            return
        time.sleep(VARV_SEK)


if __name__ == "__main__":
    main()
