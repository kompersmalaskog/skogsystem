"""Startar datorns import (skogsmaskin_import_version_6.py) i SKUGGLÄGE.

    python -m molnimport.skugga_vakt /app/skogsmaskin_import_version_6.py

Innan importen laddas byts requests ut mot en vakt. Varje anrop till Supabase-värden
  * måste gå till databasens tabeller (/rest/v1/…) — lagring, auth och allt annat stoppas med ett fel, och
  * får schemat skugga i Accept-Profile och Content-Profile, vad importen själv än skickar.
Så kan importen aldrig läsa från eller skriva i appens riktiga tabeller härifrån, inte ens genom en miss i den.
Andra värdar (vädret hos Open-Meteo) går som vanligt.
"""
from __future__ import annotations

import os
import runpy
import sys
from urllib.parse import urlsplit

import requests

SCHEMA = "skugga"


class SkuggVaktFel(RuntimeError):
    """Importen försökte nå något annat i Supabase än skuggans tabeller."""


def _vard(url: str) -> str:
    return (urlsplit(url).hostname or "").lower()


def kontrollera(supabase_url: str, url: str) -> bool:
    """True om anropet går till Supabase (och då MÅSTE vara /rest/v1/). Kastar om det går till något annat där."""
    if _vard(str(url)) != _vard(supabase_url):
        return False
    sokvag = urlsplit(str(url)).path
    if not sokvag.startswith("/rest/v1/"):
        raise SkuggVaktFel(f"skuggläget får bara nå databasens tabeller, inte {sokvag}")
    return True


def installera(supabase_url: str, schema: str = SCHEMA) -> None:
    """Byter Session.request (som requests.get/post/… går genom) mot vakten. Gör det bara en gång."""
    if not _vard(supabase_url):
        raise SkuggVaktFel("SUPABASE_URL saknas — vakten vet inte vilken värd den ska skydda")
    orig = requests.sessions.Session.request
    if getattr(orig, "_skuggvakt", False):
        return

    def request(self, method, url, *args, **kwargs):
        if kontrollera(supabase_url, url):
            if args:
                raise SkuggVaktFel("anropet skickar argument i position; vakten kan inte se rubrikerna")
            rubriker = {k: v for k, v in dict(kwargs.get("headers") or {}).items()
                        if k.lower() not in ("accept-profile", "content-profile")}
            rubriker["Accept-Profile"] = schema
            rubriker["Content-Profile"] = schema
            kwargs["headers"] = rubriker
        return orig(self, method, url, *args, **kwargs)

    request._skuggvakt = True
    requests.sessions.Session.request = request


def main(argv=None) -> None:
    argv = list(sys.argv[1:] if argv is None else argv)
    if not argv:
        sys.exit("Användning: python -m molnimport.skugga_vakt <import.py> [argument]")
    skript = os.path.abspath(argv[0])
    installera(os.environ.get("SUPABASE_URL", ""))
    sys.argv = [skript, *argv[1:]]
    sys.path.insert(0, os.path.dirname(skript))  # så att importen hittar objekt_koppling.py bredvid sig
    runpy.run_path(skript, run_name="__main__")


if __name__ == "__main__":
    main()
