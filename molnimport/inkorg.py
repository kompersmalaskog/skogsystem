"""Inkorgens regler. Ren logik utan nät, så att allt som avgör vad som sparas går att testa.

En fil känns igen på sitt INNEHÅLL (sha256), aldrig på namnet. Samma fil två gånger blir en rad.
"""
from __future__ import annotations

import gzip
import hashlib
import os
from dataclasses import dataclass
from typing import BinaryIO, Iterable, Optional

# StanForD 2010-typerna vi importerar. PRL importeras aldrig (CLAUDE.md: "Filtyper: MOM, HPR, HQC, FPR — aldrig PRL").
# z-varianterna är samma filer packade; inkorgen tar emot dem, importen packar upp dem senare.
FILTYPER = ("mom", "hpr", "hqc", "fpr")
TILLATNA = FILTYPER + tuple(t + "z" for t in FILTYPER)

# Mapparna i OneDrive som molnet läser, under MOM-filer. Datorn flyttar en fil från Inkommande till Behandlade inom
# sekunder, och Microsofts delta-läsning visar filen där den ligger NU — därför läses båda (Behandlade med undermappar).
# Delta-svaret bär INTE mappens sökväg (Microsoft: "track items by id"), så mapparna följs med sina id:n.
MAPPAR = ("MOM-filer/Inkommande", "MOM-filer/Behandlade")

LASBLOCK = 1024 * 1024


def filtyp(filnamn: str) -> Optional[str]:
    """'Skälviken 2026-12-08.HPR' → 'hpr'. Okänd eller saknad ändelse → None. Skiftlägesokänsligt."""
    _, ext = os.path.splitext(filnamn.strip())
    ext = ext.lower().lstrip(".")
    return ext if ext in TILLATNA else None


def sha256_strom(strom: BinaryIO) -> tuple[str, int]:
    """(hex-hash, antal byte) för en ström, läst i block så att en 60 MB-fil aldrig ligger i minnet två gånger."""
    h = hashlib.sha256()
    n = 0
    while True:
        block = strom.read(LASBLOCK)
        if not block:
            break
        h.update(block)
        n += len(block)
    return h.hexdigest(), n


def lagringssokvag(sha: str, typ: str, packad: bool = False) -> str:
    """Bucketens sökväg ur innehållet: 'ab/abcd….hpr' (packad: 'ab/abcd….hpr.gz').
    Samma innehåll → samma sökväg, annat innehåll kan aldrig hamna där. sha är alltid den OPACKADE filens."""
    if len(sha) != 64 or any(c not in "0123456789abcdef" for c in sha):
        raise ValueError(f"inte en sha256: {sha!r}")
    if typ not in TILLATNA:
        raise ValueError(f"okänd filtyp: {typ!r}")
    return f"{sha[:2]}/{sha}.{typ}" + (".gz" if packad else "")


def packa(fran: BinaryIO, till: BinaryIO) -> int:
    """gzip i block, så att en 300 MB-fil aldrig ligger i minnet. Ger antal byte packat.

    Varför: H8E:s HPR-filer i gallring är kumulativa och växer förbi projektets uppladdningsgräns (9 dec 2026: Gallring
    Santhe, 21 265 stammar). StanForD är XML och packas ofta tio gånger mindre; filen packas upp orörd, byte för byte."""
    with gzip.GzipFile(fileobj=till, mode="wb", compresslevel=6, mtime=0) as z:
        while True:
            block = fran.read(LASBLOCK)
            if not block:
                break
            z.write(block)
    return till.tell()


@dataclass(frozen=True)
class Kandidat:
    """En fil som källan säger finns. Inget är nedladdat än."""
    kalla_ref: str
    filnamn: str
    typ: str
    storlek: int


def kandidater_ur_delta(objekt: Iterable[dict], bevakade: set[str]) -> list[Kandidat]:
    """Väljer ut maskinfilerna ur en sida av Microsofts delta-svar.

    `bevakade` är id:n för de bevakade mapparna. En NY mapp vars förälder är bevakad (t.ex. Behandlade/<ny maskin>)
    läggs till i mängden, så att filerna i den också tas med. Mängden ändras alltså på plats.
    Hoppar över borttagna objekt, filer utanför de bevakade mapparna och filer med fel ändelse.
    Samma objekt-id två gånger i samma svar (Graph kan upprepa) blir en kandidat.
    """
    sett: set[str] = set()
    ut: list[Kandidat] = []
    for o in objekt:
        if "deleted" in o:
            continue
        foralder = (o.get("parentReference") or {}).get("id")
        oid = o.get("id")
        if "folder" in o:
            if oid and foralder in bevakade:
                bevakade.add(oid)
            continue
        if "file" not in o or foralder not in bevakade:
            continue
        typ = filtyp(o.get("name", ""))
        if typ is None or not oid or oid in sett:
            continue
        sett.add(oid)
        ut.append(Kandidat(kalla_ref=oid, filnamn=o["name"], typ=typ, storlek=int(o.get("size") or 0)))
    return ut
