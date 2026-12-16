"""Läser OneDrive/SharePoint via Microsoft Graph. BARA läsning: molnet flyttar eller raderar aldrig något där.

Behörighet: en app-registrering i Microsoft 365 med `Sites.Selected` (läs), beviljad på just Maskindata-webbplatsen.
Se molnimport/README.md.
"""
from __future__ import annotations

import time
from typing import Iterator, Optional

import requests

GRAPH = "https://graph.microsoft.com/v1.0"


class OneDrive:
    def __init__(self, tenant: str, klient_id: str, hemlighet: str, drive_id: str, session: Optional[requests.Session] = None):
        self.tenant, self.klient_id, self.hemlighet, self.drive_id = tenant, klient_id, hemlighet, drive_id
        self.s = session or requests.Session()
        self._token: Optional[str] = None
        self._token_till = 0.0

    def _hamta_token(self) -> str:
        if self._token and time.time() < self._token_till - 60:
            return self._token
        r = self.s.post(
            f"https://login.microsoftonline.com/{self.tenant}/oauth2/v2.0/token",
            data={
                "client_id": self.klient_id,
                "client_secret": self.hemlighet,
                "scope": "https://graph.microsoft.com/.default",
                "grant_type": "client_credentials",
            },
            timeout=30,
        )
        r.raise_for_status()
        d = r.json()
        self._token, self._token_till = d["access_token"], time.time() + int(d.get("expires_in", 3600))
        return self._token

    def _get(self, url: str, **kw) -> requests.Response:
        for forsok in range(5):
            r = self.s.get(url, headers={"Authorization": f"Bearer {self._hamta_token()}"}, timeout=60, **kw)
            if r.status_code in (429, 503, 504):  # Microsoft ber oss vänta
                time.sleep(int(r.headers.get("Retry-After", 2 ** forsok)))
                continue
            r.raise_for_status()
            return r
        r.raise_for_status()
        return r

    def mapp_id(self, sokvag: str) -> str:
        """Mappens id ur sökvägen i dokumentbiblioteket, t.ex. 'MOM-filer/Inkommande'."""
        return self._get(f"{GRAPH}/drives/{self.drive_id}/root:/{sokvag}", params={"$select": "id"}).json()["id"]

    def undermappar(self, mapp: str) -> list[str]:
        """Alla mappar under en mapp, på alla nivåer (Behandlade/<maskin>/<filtyp>)."""
        ut, ko = [], [mapp]
        while ko:
            url: Optional[str] = f"{GRAPH}/drives/{self.drive_id}/items/{ko.pop()}/children?$select=id,folder&$top=999"
            while url:
                d = self._get(url).json()
                for o in d.get("value", []):
                    if "folder" in o:
                        ut.append(o["id"])
                        ko.append(o["id"])
                url = d.get("@odata.nextLink")
        return ut

    def barn(self, mapp: str) -> Iterator[dict]:
        """Allt direkt under en mapp (filer och mappar), med namn, storlek och tider."""
        url: Optional[str] = (f"{GRAPH}/drives/{self.drive_id}/items/{mapp}/children"
                              "?$select=id,name,size,folder,file,eTag,createdDateTime,fileSystemInfo&$top=999")
        while url:
            d = self._get(url).json()
            yield from d.get("value", [])
            url = d.get("@odata.nextLink")

    def bevakade_mappar(self, sokvagar) -> set[str]:
        """Id:n för de bevakade mapparna och allt under dem. Läses vid start; nya mappar följs sedan i delta-svaren."""
        ut: set[str] = set()
        for s in sokvagar:
            mid = self.mapp_id(s)
            ut.add(mid)
            ut.update(self.undermappar(mid))
        return ut

    def senaste_lage(self) -> str:
        """Ett bokmärke för 'nu': första körningen läser bara det som kommer EFTER start, inte hela historiken."""
        r = self._get(f"{GRAPH}/drives/{self.drive_id}/root/delta", params={"token": "latest"})
        return r.json()["@odata.deltaLink"]

    def andringar(self, lage: str) -> Iterator[tuple[list[dict], Optional[str]]]:
        """Går igenom delta-sidorna från bokmärket. Ger (objekt, nytt_bokmärke); bokmärket finns bara på sista sidan."""
        url: Optional[str] = lage
        while url:
            d = self._get(url).json()
            nasta = d.get("@odata.nextLink")
            yield d.get("value", []), (None if nasta else d.get("@odata.deltaLink"))
            url = nasta

    def ladda_ner(self, objekt_id: str, till) -> None:
        """Strömmar filens innehåll till en öppen fil."""
        r = self._get(f"{GRAPH}/drives/{self.drive_id}/items/{objekt_id}/content", stream=True, allow_redirects=True)
        for block in r.iter_content(1024 * 1024):
            till.write(block)
