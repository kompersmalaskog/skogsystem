"""Skriver till inkorgen och bucketen med service-nyckeln. Inget annat i databasen rörs."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

import requests

BUCKET = "maskinfiler"


class Supabase:
    def __init__(self, url: str, nyckel: str, session: Optional[requests.Session] = None):
        self.url = url.rstrip("/")
        self.s = session or requests.Session()
        self.h = {"apikey": nyckel, "Authorization": f"Bearer {nyckel}"}

    def finns(self, sha: str) -> bool:
        r = self.s.get(f"{self.url}/rest/v1/maskinfil_inkorg", headers=self.h,
                       params={"sha256": f"eq.{sha}", "select": "id"}, timeout=30)
        r.raise_for_status()
        return bool(r.json())

    def ladda_upp(self, sokvag: str, fil, packad: bool = False) -> None:
        """Lägger råfilen i bucketen. Finns den redan (409) är det samma innehåll — sökvägen är hashen."""
        typ = "application/gzip" if packad else "application/octet-stream"
        r = self.s.post(f"{self.url}/storage/v1/object/{BUCKET}/{sokvag}",
                        headers={**self.h, "x-upsert": "false", "content-type": typ},
                        data=fil, timeout=600)
        if r.status_code == 409 or (r.status_code == 400 and "Duplicate" in r.text):
            return
        r.raise_for_status()

    def lagg_i_inkorg(self, rad: dict) -> None:
        """Ny rad; finns hashen redan händer ingenting (ignore-duplicates)."""
        r = self.s.post(f"{self.url}/rest/v1/maskinfil_inkorg",
                        headers={**self.h, "Prefer": "resolution=ignore-duplicates,return=minimal"},
                        params={"on_conflict": "sha256"}, json=rad, timeout=30)
        r.raise_for_status()

    def las_lage(self, kalla: str) -> Optional[str]:
        r = self.s.get(f"{self.url}/rest/v1/maskinfil_kalla_lage", headers=self.h,
                       params={"kalla": f"eq.{kalla}", "select": "lage"}, timeout=30)
        r.raise_for_status()
        d = r.json()
        return d[0]["lage"] if d else None

    def spara_lage(self, kalla: str, lage: str) -> None:
        r = self.s.post(f"{self.url}/rest/v1/maskinfil_kalla_lage",
                        headers={**self.h, "Prefer": "resolution=merge-duplicates,return=minimal"},
                        params={"on_conflict": "kalla"}, json={"kalla": kalla, "lage": lage, "uppdaterad": datetime.now(timezone.utc).isoformat()}, timeout=30)
        r.raise_for_status()

    # ── Väntelistan: filer som inte gick att spara. Provas igen varje varv tills de är sparade. ──

    def las_vantar(self, kalla: str) -> list:
        r = self.s.get(f"{self.url}/rest/v1/maskinfil_kalla_vantar", headers=self.h,
                       params={"kalla": f"eq.{kalla}", "select": "kalla_ref,filnamn,filtyp,storlek_byte,forsok",
                               "order": "forst_sedd"}, timeout=30)
        r.raise_for_status()
        return r.json()

    def spara_vantar(self, kalla: str, kandidat, fel: str) -> None:
        """Ny rad, eller ett försök till på samma fil (räknaren och tiden ökas i databasen)."""
        r = self.s.post(f"{self.url}/rest/v1/rpc/maskinfil_vantar_spara", headers=self.h, json={
            "p_kalla": kalla, "p_kalla_ref": kandidat.kalla_ref, "p_filnamn": kandidat.filnamn,
            "p_filtyp": kandidat.typ, "p_storlek_byte": kandidat.storlek, "p_fel": fel,
        }, timeout=30)
        r.raise_for_status()

    def klar_vantar(self, kalla: str, kalla_ref: str) -> None:
        r = self.s.delete(f"{self.url}/rest/v1/maskinfil_kalla_vantar", headers=self.h,
                          params={"kalla": f"eq.{kalla}", "kalla_ref": f"eq.{kalla_ref}"}, timeout=30)
        r.raise_for_status()
