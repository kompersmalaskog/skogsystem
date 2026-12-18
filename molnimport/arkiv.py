"""Skuggans egen Behandlade-mapp: en kopia av datorns arkiv, så att importen räknar på samma filer som datorn.

Varför (16 dec 2026): importen räknar om en dags tid ur ALLA MOM-filer i Behandlade/<maskin>/mom/, och hoppar över
tim-data när Behandlade redan har en nyare fil. Den kollar också om en fil redan ligger i Behandlade innan den
bestämmer om den ska läsas om. Med en tom Behandlade räknade molnet tiden på färre filer än datorn.

Hur:
  * Vid en ny omgång byggs mappen om från SharePoint (MOM-filer/Behandlade, BARA läsning): filer som fanns där när
    omgången startade, alltså de datorn läst före nattens kopia. MOM-filer laddas ner (importen läser dem); övriga
    filtyper blir tomma platshållare med samma namn (importen kollar bara att de finns).
  * Under omgången flyttar importen själv in molnets filer, precis som på datorn. Efter varje körning töms allt utom
    MOM-filerna till platshållare, så disken inte fylls av HPR-filer.
  * Windows ser inte skillnad på MOM och mom, Linux gör det. Varje maskinmapp har därför en riktig mapp med små
    bokstäver och en länk med stora (MOM → mom), så importens båda stavningar hamnar på samma ställe.
  * Nedladdade MOM-filer sparas i en cache (filens id och version), så en ny omgång bara hämtar det som är nytt.
"""
from __future__ import annotations

import hashlib
import logging
import os
import shutil
from datetime import datetime
from pathlib import Path
from typing import Optional

log = logging.getLogger("skugga")

BEHANDLADE_SOKVAG = "MOM-filer/Behandlade"
FILTYPER = ("mom", "hpr", "hqc", "fpr")


def _tid(s: Optional[str]) -> Optional[datetime]:
    if not s:
        return None
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        return None


def ordna_stavning(maskin_mapp: Path) -> None:
    """Slå ihop MOM/mom (och övriga filtyper) till en riktig mapp med små bokstäver + en länk med stora."""
    for typ in FILTYPER:
        liten, stor = maskin_mapp / typ, maskin_mapp / typ.upper()
        if stor.is_dir() and not stor.is_symlink():
            liten.mkdir(exist_ok=True)
            for f in stor.iterdir():
                mal = liten / f.name
                if mal.exists():
                    # Samma namn i båda stavningarna: behåll båda, som importen själv gör vid namnkrock.
                    mal = liten / f"{f.stem}_{int(f.stat().st_mtime)}{f.suffix}"
                f.rename(mal)
            stor.rmdir()
        liten.mkdir(exist_ok=True)
        if not stor.is_symlink():
            stor.symlink_to(typ)


def tunna_ut(behandlade: Path) -> None:
    """Allt utom MOM blir tomma platshållare (namn och tid kvar). Importen läser bara MOM-filerna här."""
    if not behandlade.is_dir():
        return
    for maskin in behandlade.iterdir():
        if not maskin.is_dir():
            continue
        ordna_stavning(maskin)
        for typ in FILTYPER:
            if typ == "mom":
                continue
            for f in (maskin / typ).iterdir():
                if f.is_file() and f.stat().st_size > 0:
                    st = f.stat()
                    f.write_bytes(b"")
                    os.utime(f, (st.st_atime, st.st_mtime))


class Arkiv:
    def __init__(self, rot: Path, od):
        self.rot = Path(rot)
        self.od = od
        self.mom_mapp = self.rot / "MOM-filer"
        self.inkommande = self.mom_mapp / "Inkommande"
        self.behandlade = self.mom_mapp / "Behandlade"
        self.cache = self.rot / "cache"
        self.markor = self.rot / "omgang.txt"

    def byggd_for(self) -> Optional[str]:
        try:
            return self.markor.read_text().strip() or None
        except OSError:
            return None

    def forbered(self, omgang: int, startad: datetime) -> bool:
        """Se till att Behandlade hör till omgången. True om den byggdes om nu."""
        self.inkommande.mkdir(parents=True, exist_ok=True)
        if self.byggd_for() == str(omgang) and self.behandlade.is_dir():
            return False
        self.bygg(startad)
        self.markor.write_text(str(omgang))
        return True

    def bygg(self, startad: datetime) -> None:
        ny = self.mom_mapp / "Behandlade.ny"
        if ny.exists():
            shutil.rmtree(ny)
        ny.mkdir(parents=True)
        self.cache.mkdir(parents=True, exist_ok=True)
        antal = {"mom": 0, "hamtade": 0, "platshallare": 0, "for_nya": 0}
        rot_id = self.od.mapp_id(BEHANDLADE_SOKVAG)
        anvanda = set()
        for maskin in self.od.barn(rot_id):
            if "folder" not in maskin:
                continue
            maskin_mapp = ny / maskin["name"]
            maskin_mapp.mkdir()
            for typ_mapp in self.od.barn(maskin["id"]):
                typ = typ_mapp["name"].lower()
                if "folder" not in typ_mapp or typ not in FILTYPER:
                    continue
                (maskin_mapp / typ).mkdir(exist_ok=True)
                for f in self.od.barn(typ_mapp["id"]):
                    if "file" not in f:
                        continue
                    skapad = _tid(f.get("createdDateTime"))
                    if skapad and skapad > startad:
                        antal["for_nya"] += 1  # datorn läste den efter nattens kopia: molnet läser den själv
                        continue
                    mal = maskin_mapp / typ / f["name"]
                    if mal.exists():  # samma namn i MOM och mom på SharePoint
                        mal = maskin_mapp / typ / f"{Path(f['name']).stem}_{f['id'][-6:]}{Path(f['name']).suffix}"
                    if typ == "mom":
                        nyckel = hashlib.sha1(f"{f['id']}|{f.get('eTag')}|{f.get('size')}".encode()).hexdigest()
                        cachad = self.cache / nyckel
                        if not cachad.exists():
                            tmp = cachad.with_suffix(".del")
                            with open(tmp, "wb") as ut:
                                self.od.ladda_ner(f["id"], ut)
                            tmp.rename(cachad)
                            antal["hamtade"] += 1
                        anvanda.add(nyckel)
                        shutil.copyfile(cachad, mal)
                        antal["mom"] += 1
                    else:
                        mal.write_bytes(b"")
                        antal["platshallare"] += 1
                    andrad = _tid((f.get("fileSystemInfo") or {}).get("lastModifiedDateTime"))
                    if andrad:
                        os.utime(mal, (andrad.timestamp(), andrad.timestamp()))
            ordna_stavning(maskin_mapp)
        if self.behandlade.exists():
            shutil.rmtree(self.behandlade)
        ny.rename(self.behandlade)
        for gammal in self.cache.iterdir():  # cachen håller bara det arkivet använder
            if gammal.name not in anvanda:
                gammal.unlink()
        log.info("Behandlade byggd från SharePoint: %d MOM-filer (%d nya hämtade), %d platshållare, "
                 "%d nyare filer lämnade åt molnet.", antal["mom"], antal["hamtade"], antal["platshallare"], antal["for_nya"])
