"""Molnimportens steg 2, SKUGGLÄGET: molnet läser in inkorgens filer med datorns egen import, men skriver bara i skugga.

    python -m molnimport.skugga            # kör för alltid, ett varv varannan minut
    python -m molnimport.skugga --en-gang  # ett varv, sedan slut

Ett varv:
  1. Fråga databasen vilka inkorgsfiler omgången inte läst (skugga.nasta_filer). Datorns redan lästa filer är med i
     nattens kopia och kommer inte hit.
  2. Se till att skuggans egen Behandlade hör till omgången (molnimport/arkiv.py: kopia av datorns arkiv från
     SharePoint — importen räknar om tiden ur alla gamla MOM-filer där).
  3. En fil i taget, som datorn: lägg den i MOM-filer/Inkommande under namnet datorn läste den (utan Behandlade-
     suffixet), kör skogsmaskin_import_version_6.py genom vakten (molnimport/skugga_vakt.py). Importen flyttar
     själv filen till Behandlade. En version per filnamn och varv, eftersom kumulativa filer heter likadant.
  4. Läs skuggans meta_importerade_filer och skriv utfallet per fil i skugga.korning (ok, fel med orsak, hoppad).

Natten (jämförelsen och omstarten) sköts av pg_cron i databasen, 01:30 UTC. Runt den tiden startar inget varv,
så att en körning inte delas av omstarten. Byttes omgången ändå under en körning skrivs inget utfall; filerna läses
då om i den nya omgången.

Appens riktiga data rörs aldrig: databasen svarar bara i schemat skugga, och vakten stoppar allt annat.

Miljövariabler: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GRAPH_TENANT_ID, GRAPH_CLIENT_ID, GRAPH_CLIENT_SECRET,
GRAPH_DRIVE_ID (samma som mottagningen). Valfria: SKUGGA_MAPP (arbetsmapp, standard /tmp/skugga).
"""
from __future__ import annotations

import argparse
import re
import gzip
import logging
import os
import shutil
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Callable, Optional

import requests

from .arkiv import Arkiv, tunna_ut
from .onedrive import OneDrive

SCHEMA = "skugga"
BUCKET = "maskinfiler"
VARV_SEK = 120
MAX_FILER = 20
IMPORT_TIMEOUT_SEK = 3600
# pg_cron kör skugga.natt() 01:30 UTC. Inget varv startar 01:10–01:55 UTC.
NATT_PAUS_UTC = ((1, 10), (1, 55))
STANDARD_IMPORT = Path(__file__).resolve().parent.parent / "skogsmaskin_import_version_6.py"

log = logging.getLogger("skugga")


class SkuggaSaknas(RuntimeError):
    """Databasen visar inte schemat skugga (migrationen ej körd, eller skugga saknas under Exposed schemas)."""


@dataclass(frozen=True)
class Fil:
    inkorg_id: int
    filnamn: str
    lagring_sokvag: str
    packad: bool
    mottagen_tid: str


class Databas:
    """Skuggans fönster mot Supabase. Läser inkorgens bucket; skriver bara i schemat skugga."""

    def __init__(self, url: str, nyckel: str, session: Optional[requests.Session] = None):
        self.url = url.rstrip("/")
        self.s = session or requests.Session()
        self.h = {"apikey": nyckel, "Authorization": f"Bearer {nyckel}",
                  "Accept-Profile": SCHEMA, "Content-Profile": SCHEMA}

    def _kolla(self, r: requests.Response) -> None:
        if r.status_code in (404, 406) and ("schema" in r.text.lower() or "PGRST" in r.text):
            raise SkuggaSaknas(r.text[:300])
        r.raise_for_status()

    def omgang(self) -> Optional[int]:
        r = self.s.get(f"{self.url}/rest/v1/omgang", headers=self.h,
                       params={"select": "id", "order": "id.desc", "limit": "1"}, timeout=30)
        self._kolla(r)
        d = r.json()
        return int(d[0]["id"]) if d else None

    def omgang_start(self, omgang: int) -> datetime:
        r = self.s.get(f"{self.url}/rest/v1/omgang", headers=self.h,
                       params={"select": "startad", "id": f"eq.{omgang}"}, timeout=30)
        self._kolla(r)
        return datetime.fromisoformat(r.json()[0]["startad"].replace("Z", "+00:00"))

    def nasta_filer(self, antal: int) -> list:
        r = self.s.post(f"{self.url}/rest/v1/rpc/nasta_filer", headers=self.h, json={"p_max": antal}, timeout=30)
        self._kolla(r)
        return [Fil(int(f["inkorg_id"]), f["filnamn"], f["lagring_sokvag"], bool(f["packad"]), f["mottagen_tid"])
                for f in r.json()]

    def ladda_ner(self, sokvag: str, ut) -> None:
        h = {k: v for k, v in self.h.items() if k in ("apikey", "Authorization")}
        with self.s.get(f"{self.url}/storage/v1/object/{BUCKET}/{sokvag}", headers=h, stream=True, timeout=600) as r:
            r.raise_for_status()
            for bit in r.iter_content(1 << 20):
                ut.write(bit)

    def meta(self, filnamn: str) -> Optional[dict]:
        r = self.s.get(f"{self.url}/rest/v1/meta_importerade_filer", headers=self.h,
                       params={"filnamn": f"eq.{filnamn}", "select": "status,felmeddelande,importerad_tid",
                               "order": "importerad_tid.desc", "limit": "1"}, timeout=30)
        self._kolla(r)
        d = r.json()
        return d[0] if d else None

    def spara_korning(self, rader: list) -> None:
        if not rader:
            return
        r = self.s.post(f"{self.url}/rest/v1/korning", headers={**self.h, "Prefer": "resolution=ignore-duplicates,return=minimal"},
                        params={"on_conflict": "omgang,inkorg_id"}, json=rader, timeout=30)
        self._kolla(r)


def basnamn(filnamn: str) -> str:
    """Filens namn som datorn läste den. Kopior ur Behandlade bär datorns namnkrocks-suffix _YYYYMMDD_HHMMSS (ibland
    _2, _3 …); datorn läste samma fil under namnet utan suffix, och så måste molnet också göra för att jämföras."""
    return re.sub(r"_\d{8}_\d{6}(?:_\d+)?(?=\.[^.]+$)", "", Path(filnamn).name)


def _tid(s) -> Optional[datetime]:
    try:
        return datetime.fromisoformat(str(s).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None


def redan_i_kopian(meta: Optional[dict], mottagen_tid: str, startad: datetime) -> bool:
    """Samma regel som skugga.aterstall(): datorn läste filen (OK) tidigast 30 min före att den kom till inkorgen,
    och det var före nattens kopia."""
    if not meta or (meta.get("status") or "").upper() != "OK":
        return False
    importerad, mottagen = _tid(meta.get("importerad_tid")), _tid(mottagen_tid)
    if importerad is None or mottagen is None:
        return False
    return mottagen - timedelta(minutes=30) <= importerad <= startad


def valj_filer(filer: list, max_antal: int = MAX_FILER) -> list:
    """En version per filnamn (den äldsta först — nästa varv tar nästa version), högst max_antal."""
    valda, sedda = [], set()
    for f in filer:
        nyckel = basnamn(f.filnamn).lower()
        if nyckel in sedda:
            continue
        sedda.add(nyckel)
        valda.append(f)
        if len(valda) >= max_antal:
            break
    return valda


def i_nattpausen(nu: datetime) -> bool:
    nu = nu.astimezone(timezone.utc)
    (fh, fm), (th, tm) = NATT_PAUS_UTC
    return (fh, fm) <= (nu.hour, nu.minute) < (th, tm)


def utfall(meta: Optional[dict], start: datetime) -> tuple:
    """Vad skuggans meta-rad säger om filen efter körningen: (status, fel)."""
    if not meta:
        return "fel", "importen skrev ingen rad i meta_importerade_filer"
    tid = meta.get("importerad_tid")
    ny = False
    if tid:
        try:
            ny = datetime.fromisoformat(str(tid).replace("Z", "+00:00")) >= start
        except ValueError:
            ny = False
    status = (meta.get("status") or "").upper()
    if not ny:
        return "fel", "importen skrev ingen ny rad i meta_importerade_filer (filen lästes inte)"
    if status == "OK":
        return "ok", None
    if status == "AVVISAD":
        return "hoppad", meta.get("felmeddelande")
    return "fel", meta.get("felmeddelande") or f"status {status}"


def kor_import(mom_mapp: Path, importfil: Path = STANDARD_IMPORT) -> subprocess.CompletedProcess:
    """Kör importen som datorn gör (egen process, svarar nej på frågan om övervakning), genom vakten."""
    env = {**os.environ, "SKOGSYSTEM_MOM_MAPP": str(mom_mapp), "PYTHONUTF8": "1"}
    return subprocess.run([sys.executable, "-m", "molnimport.skugga_vakt", str(importfil)],
                          cwd=str(importfil.parent), env=env, input="n\n", capture_output=True, text=True,
                          encoding="utf-8", errors="replace", timeout=IMPORT_TIMEOUT_SEK)


def ett_varv(db: Databas, arkiv: Arkiv, kor: Callable[[Path], subprocess.CompletedProcess] = kor_import,
             nu: Callable[[], datetime] = lambda: datetime.now(timezone.utc)) -> dict:
    """Ett varv: en fil i taget, som datorn (den kör importen en gång per fil som kommer). Ger räknare för loggen."""
    raknare = {"ok": 0, "fel": 0, "hoppad": 0, "i_kopian": 0}
    if i_nattpausen(nu()):
        return raknare
    omgang = db.omgang()
    if omgang is None:
        log.info("Ingen omgång än — väntar på att databasen startar den.")
        return raknare
    filer = valj_filer(db.nasta_filer(MAX_FILER * 3))
    if not filer:
        return raknare
    startad = db.omgang_start(omgang)
    arkiv.forbered(omgang, startad)

    for f in filer:
        if i_nattpausen(nu()):
            break
        for gammal in arkiv.inkommande.iterdir():  # en fil som inte gick att läsa ligger kvar: bort med den
            if gammal.is_file():
                gammal.unlink()
        namn = basnamn(f.filnamn)
        mal = arkiv.inkommande / namn
        if namn != Path(f.filnamn).name and redan_i_kopian(db.meta(namn), f.mottagen_tid, startad):
            # Kopia ur datorns Behandlade av en fil datorn läste före nattens kopia: den finns redan i skuggan.
            rad = {"omgang": omgang, "inkorg_id": f.inkorg_id, "filnamn": f.filnamn, "status": "i_kopian"}
            if db.omgang() != omgang:
                return raknare
            db.spara_korning([rad])
            raknare["i_kopian"] += 1
            continue
        try:
            with tempfile.TemporaryFile() as ra:
                db.ladda_ner(f.lagring_sokvag, ra)
                ra.seek(0)
                with open(mal, "wb") as ut:
                    shutil.copyfileobj(gzip.GzipFile(fileobj=ra) if f.packad else ra, ut, 1 << 20)
            try:
                t = datetime.fromisoformat(f.mottagen_tid.replace("Z", "+00:00")).timestamp()
                os.utime(mal, (t, t))  # som OneDrive: filens tid = när den kom
            except ValueError:
                pass
        except Exception as e:  # noqa: BLE001 — en fil som inte går att hämta ska bara gälla den filen
            rad = {"omgang": omgang, "inkorg_id": f.inkorg_id, "filnamn": f.filnamn, "status": "fel",
                   "fel": f"kunde inte hämtas ur bucketen: {type(e).__name__}: {e}"[:1000]}
        else:
            start = nu()
            t0 = time.monotonic()
            try:
                res = kor(arkiv.mom_mapp)
                # Importens logg går till stderr (logging), dess utskrifter till stdout.
                svans = "\n".join(((res.stderr or "") or (res.stdout or "")).strip().splitlines()[-20:])
                if res.returncode != 0:
                    log.warning("Importen slutade med kod %s för %s:\n%s", res.returncode, namn, svans)
                else:
                    log.info("Importen klar för %s:\n%s", namn, svans)
            except subprocess.TimeoutExpired:
                log.error("Importen av %s tog mer än %s s och stoppades.", namn, IMPORT_TIMEOUT_SEK)
            tunna_ut(arkiv.behandlade)
            status, fel = utfall(db.meta(namn), start)
            rad = {"omgang": omgang, "inkorg_id": f.inkorg_id, "filnamn": f.filnamn, "status": status,
                   "fel": (fel or None) and str(fel)[:1000], "sekunder": round(time.monotonic() - t0, 1)}

        if db.omgang() != omgang:
            log.warning("Omgången byttes under körningen — utfallet sparas inte; filerna läses om i den nya omgången.")
            return raknare
        db.spara_korning([rad])
        raknare[rad["status"]] += 1
        if rad["status"] == "fel":
            log.warning("Fel i skuggan: %s: %s", rad["filnamn"], rad["fel"])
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
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s [skugga] %(message)s")
    db = Databas(miljo("SUPABASE_URL"), miljo("SUPABASE_SERVICE_ROLE_KEY"))
    od = OneDrive(miljo("GRAPH_TENANT_ID"), miljo("GRAPH_CLIENT_ID"), miljo("GRAPH_CLIENT_SECRET"), miljo("GRAPH_DRIVE_ID"))
    arkiv = Arkiv(Path(os.environ.get("SKUGGA_MAPP", "/tmp/skugga")), od)
    senast_saknas = 0.0
    while True:
        try:
            r = ett_varv(db, arkiv)
            if any(r.values()):
                log.info("Varv klart: %d ok, %d fel, %d hoppade, %d redan i kopian.",
                         r["ok"], r["fel"], r["hoppad"], r["i_kopian"])
        except SkuggaSaknas as e:
            if time.monotonic() - senast_saknas > 600:
                log.warning("Väntar: databasen visar inte schemat skugga än (migrationen och Exposed schemas). %s", e)
                senast_saknas = time.monotonic()
        except Exception:
            log.exception("Varvet avbröts. Inget utfall sparades; samma filer provas nästa varv.")
            if a.en_gang:
                sys.exit(1)
        if a.en_gang:
            return
        time.sleep(VARV_SEK)


if __name__ == "__main__":
    main()
