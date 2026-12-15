import gzip
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from molnimport.skugga import Fil, ett_varv, i_nattpausen, utfall, valj_filer

NU = datetime(2026, 12, 15, 14, 0, tzinfo=timezone.utc)


def fil(i, namn, packad=True):
    return Fil(i, namn, f"x/{i}.gz", packad, "2026-12-15T13:00:00+00:00")


class FalskDatabas:
    def __init__(self, filer, innehall, omgang=1, trasig=None):
        self.filer, self.innehall, self.omg, self.trasig = filer, innehall, [omgang], trasig
        self.metarader, self.korning, self.fragade = {}, [], None

    def omgang(self):
        return self.omg[0] if len(self.omg) == 1 else self.omg.pop(0)

    def nasta_filer(self, antal):
        self.fragade = antal
        return list(self.filer)

    def ladda_ner(self, sokvag, ut):
        if sokvag == self.trasig:
            raise IOError("bucketen svarar inte")
        ut.write(self.innehall[sokvag])

    def meta(self, filnamn):
        return self.metarader.get(filnamn)

    def spara_korning(self, rader):
        self.korning.extend(rader)


class FalskImport:
    """Låtsas vara skogsmaskin_import_version_6.py: läser Inkommande och skriver meta-rader."""

    def __init__(self, db, svar=None, kod=0):
        self.db, self.svar, self.kod, self.sag = db, svar or {}, kod, {}

    def __call__(self, mom_mapp: Path):
        assert (mom_mapp / "Behandlade").is_dir()
        for p in (mom_mapp / "Inkommande").iterdir():
            self.sag[p.name] = (p.read_bytes(), p.stat().st_mtime)
            status, fel = self.svar.get(p.name, ("OK", None))
            if status:
                self.db.metarader[p.name] = {"status": status, "felmeddelande": fel,
                                             "importerad_tid": (NU + timedelta(seconds=5)).isoformat()}
        return subprocess.CompletedProcess([], self.kod, stdout="klar\n", stderr="")


def test_filerna_packas_upp_och_lases_med_mottagningstiden():
    db = FalskDatabas([fil(1, "a.mom"), fil(2, "b.hpr", packad=False)],
                      {"x/1.gz": gzip.compress(b"<mom/>"), "x/2.gz": b"<hpr/>"})
    imp = FalskImport(db)
    r = ett_varv(db, imp, nu=lambda: NU)
    assert r == {"ok": 2, "fel": 0, "hoppad": 0}
    assert imp.sag["a.mom"][0] == b"<mom/>" and imp.sag["b.hpr"][0] == b"<hpr/>"
    assert imp.sag["a.mom"][1] == datetime(2026, 12, 15, 13, 0, tzinfo=timezone.utc).timestamp()
    assert {(k["inkorg_id"], k["status"], k["omgang"]) for k in db.korning} == {(1, "ok", 1), (2, "ok", 1)}


def test_en_version_per_filnamn_och_varv():
    filer = [fil(1, "Santhe.mom"), fil(2, "santhe.MOM"), fil(3, "c.hpr")]
    assert [f.inkorg_id for f in valj_filer(filer)] == [1, 3]
    assert len(valj_filer([fil(i, f"{i}.mom") for i in range(30)], 20)) == 20


def test_fel_och_avvisade_filer_far_orsaken():
    db = FalskDatabas([fil(1, "a.mom"), fil(2, "b.fpr"), fil(3, "c.hpr")], {f"x/{i}.gz": gzip.compress(b"x") for i in (1, 2, 3)})
    imp = FalskImport(db, svar={"a.mom": ("FEL", "Kunde inte spara till databas"),
                                "b.fpr": ("AVVISAD", "datakalla='manuell'"), "c.hpr": (None, None)})
    r = ett_varv(db, imp, nu=lambda: NU)
    assert r == {"ok": 0, "fel": 2, "hoppad": 1}
    per = {k["filnamn"]: k for k in db.korning}
    assert per["a.mom"]["fel"] == "Kunde inte spara till databas"
    assert per["b.fpr"]["status"] == "hoppad"
    assert "ingen rad" in per["c.hpr"]["fel"]


def test_en_fil_som_inte_gar_att_hamta_stoppar_inte_de_andra():
    db = FalskDatabas([fil(1, "a.mom"), fil(2, "b.mom")], {"x/2.gz": gzip.compress(b"x")}, trasig="x/1.gz")
    imp = FalskImport(db)
    ett_varv(db, imp, nu=lambda: NU)
    per = {k["filnamn"]: k for k in db.korning}
    assert per["a.mom"]["status"] == "fel" and "bucketen" in per["a.mom"]["fel"]
    assert per["b.mom"]["status"] == "ok"
    assert list(imp.sag) == ["b.mom"]


def test_kraschad_import_ger_fel_pa_varje_fil():
    db = FalskDatabas([fil(1, "a.mom")], {"x/1.gz": gzip.compress(b"x")})
    imp = FalskImport(db, svar={"a.mom": (None, None)}, kod=1)
    ett_varv(db, imp, nu=lambda: NU)
    assert db.korning[0]["status"] == "fel"


def test_gammal_metarad_ur_kopian_raknas_inte_som_last():
    assert utfall({"status": "OK", "importerad_tid": "2026-12-14T10:00:00+00:00"}, NU)[0] == "fel"
    assert utfall({"status": "OK", "importerad_tid": "2026-12-15T14:00:01Z"}, NU) == ("ok", None)
    assert utfall(None, NU)[0] == "fel"


def test_byttes_omgangen_under_korningen_sparas_inget():
    db = FalskDatabas([fil(1, "a.mom")], {"x/1.gz": gzip.compress(b"x")})
    db.omg = [1, 2]
    r = ett_varv(db, FalskImport(db), nu=lambda: NU)
    assert db.korning == [] and r == {"ok": 0, "fel": 0, "hoppad": 0}


def test_ingen_omgang_gor_ingenting():
    db = FalskDatabas([fil(1, "a.mom")], {})
    db.omg = [None]
    assert ett_varv(db, FalskImport(db), nu=lambda: NU) == {"ok": 0, "fel": 0, "hoppad": 0}
    assert db.fragade is None


@pytest.mark.parametrize("h,m,paus", [(1, 9, False), (1, 10, True), (1, 30, True), (1, 54, True), (1, 55, False), (14, 0, False)])
def test_nattpausen_runt_omstarten(h, m, paus):
    assert i_nattpausen(datetime(2026, 12, 15, h, m, tzinfo=timezone.utc)) is paus


def test_i_nattpausen_startar_inget_varv():
    db = FalskDatabas([fil(1, "a.mom")], {"x/1.gz": gzip.compress(b"x")})
    ett_varv(db, FalskImport(db), nu=lambda: datetime(2026, 12, 15, 1, 30, tzinfo=timezone.utc))
    assert db.fragade is None and db.korning == []
