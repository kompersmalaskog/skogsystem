import gzip
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from molnimport.arkiv import Arkiv
from molnimport.skugga import Fil, basnamn, ett_varv, i_nattpausen, redan_i_kopian, utfall, valj_filer

NU = datetime(2026, 12, 15, 14, 0, tzinfo=timezone.utc)


def fil(i, namn, packad=True):
    return Fil(i, namn, f"x/{i}.gz", packad, "2026-12-15T13:00:00+00:00")


class FalskDatabas:
    def __init__(self, filer, innehall, omgang=1, trasig=None):
        self.filer, self.innehall, self.omg, self.trasig = filer, innehall, [omgang], trasig
        self.metarader, self.korning, self.fragade = {}, [], None

    def omgang(self):
        return self.omg[0] if len(self.omg) == 1 else self.omg.pop(0)

    def omgang_start(self, omgang):
        return getattr(self, "start", NU - timedelta(hours=12))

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


class FalskArkiv(Arkiv):
    """Arkivet utan SharePoint: Behandlade byggs tom."""

    def __init__(self, rot):
        super().__init__(rot, od=None)
        self.byggen = []

    def bygg(self, startad):
        self.behandlade.mkdir(parents=True, exist_ok=True)
        self.byggen.append(startad)


class FalskImport:
    """Låtsas vara skogsmaskin_import_version_6.py: läser Inkommande, skriver meta-rader och flyttar till Behandlade."""

    def __init__(self, db, svar=None, kod=0):
        self.db, self.svar, self.kod, self.sag, self.per_korning = db, svar or {}, kod, {}, []

    def __call__(self, mom_mapp: Path):
        assert (mom_mapp / "Behandlade").is_dir()
        filer = list((mom_mapp / "Inkommande").iterdir())
        self.per_korning.append(sorted(p.name for p in filer))
        for p in filer:
            self.sag[p.name] = (p.read_bytes(), p.stat().st_mtime)
            status, fel = self.svar.get(p.name, ("OK", None))
            if status:
                self.db.metarader[p.name] = {"status": status, "felmeddelande": fel,
                                             "importerad_tid": (NU + timedelta(seconds=5)).isoformat()}
            if status == "OK":
                typ = p.suffix[1:].upper()
                (mom_mapp / "Behandlade" / "R1" / typ).mkdir(parents=True, exist_ok=True)
                p.rename(mom_mapp / "Behandlade" / "R1" / typ / p.name)
        return subprocess.CompletedProcess([], self.kod, stdout="klar\n", stderr="")


@pytest.fixture
def arkiv(tmp_path):
    return FalskArkiv(tmp_path / "skugga")


def test_filerna_packas_upp_och_lases_med_mottagningstiden(arkiv):
    db = FalskDatabas([fil(1, "a.mom"), fil(2, "b.hpr", packad=False)],
                      {"x/1.gz": gzip.compress(b"<mom/>"), "x/2.gz": b"<hpr/>"})
    imp = FalskImport(db)
    r = ett_varv(db, arkiv, imp, nu=lambda: NU)
    assert r == {"ok": 2, "fel": 0, "hoppad": 0, "i_kopian": 0}
    assert imp.sag["a.mom"][0] == b"<mom/>" and imp.sag["b.hpr"][0] == b"<hpr/>"
    assert imp.sag["a.mom"][1] == datetime(2026, 12, 15, 13, 0, tzinfo=timezone.utc).timestamp()
    assert {(k["inkorg_id"], k["status"], k["omgang"]) for k in db.korning} == {(1, "ok", 1), (2, "ok", 1)}


def test_en_version_per_filnamn_och_varv():
    filer = [fil(1, "Santhe.mom"), fil(2, "santhe.MOM"), fil(3, "c.hpr")]
    assert [f.inkorg_id for f in valj_filer(filer)] == [1, 3]
    assert len(valj_filer([fil(i, f"{i}.mom") for i in range(30)], 20)) == 20


def test_fel_och_avvisade_filer_far_orsaken(arkiv):
    db = FalskDatabas([fil(1, "a.mom"), fil(2, "b.fpr"), fil(3, "c.hpr")], {f"x/{i}.gz": gzip.compress(b"x") for i in (1, 2, 3)})
    imp = FalskImport(db, svar={"a.mom": ("FEL", "Kunde inte spara till databas"),
                                "b.fpr": ("AVVISAD", "datakalla='manuell'"), "c.hpr": (None, None)})
    r = ett_varv(db, arkiv, imp, nu=lambda: NU)
    assert r == {"ok": 0, "fel": 2, "hoppad": 1, "i_kopian": 0}
    per = {k["filnamn"]: k for k in db.korning}
    assert per["a.mom"]["fel"] == "Kunde inte spara till databas"
    assert per["b.fpr"]["status"] == "hoppad"
    assert "ingen rad" in per["c.hpr"]["fel"]


def test_en_fil_som_inte_gar_att_hamta_stoppar_inte_de_andra(arkiv):
    db = FalskDatabas([fil(1, "a.mom"), fil(2, "b.mom")], {"x/2.gz": gzip.compress(b"x")}, trasig="x/1.gz")
    imp = FalskImport(db)
    ett_varv(db, arkiv, imp, nu=lambda: NU)
    per = {k["filnamn"]: k for k in db.korning}
    assert per["a.mom"]["status"] == "fel" and "bucketen" in per["a.mom"]["fel"]
    assert per["b.mom"]["status"] == "ok"
    assert list(imp.sag) == ["b.mom"]


def test_kraschad_import_ger_fel_pa_varje_fil(arkiv):
    db = FalskDatabas([fil(1, "a.mom")], {"x/1.gz": gzip.compress(b"x")})
    imp = FalskImport(db, svar={"a.mom": (None, None)}, kod=1)
    ett_varv(db, arkiv, imp, nu=lambda: NU)
    assert db.korning[0]["status"] == "fel"


def test_gammal_metarad_ur_kopian_raknas_inte_som_last():
    assert utfall({"status": "OK", "importerad_tid": "2026-12-14T10:00:00+00:00"}, NU)[0] == "fel"
    assert utfall({"status": "OK", "importerad_tid": "2026-12-15T14:00:01Z"}, NU) == ("ok", None)
    assert utfall(None, NU)[0] == "fel"


def test_byttes_omgangen_under_korningen_sparas_inget(arkiv):
    db = FalskDatabas([fil(1, "a.mom")], {"x/1.gz": gzip.compress(b"x")})
    db.omg = [1, 2]
    r = ett_varv(db, arkiv, FalskImport(db), nu=lambda: NU)
    assert db.korning == [] and r == {"ok": 0, "fel": 0, "hoppad": 0, "i_kopian": 0}


def test_ingen_omgang_gor_ingenting(arkiv):
    db = FalskDatabas([fil(1, "a.mom")], {})
    db.omg = [None]
    assert ett_varv(db, arkiv, FalskImport(db), nu=lambda: NU) == {"ok": 0, "fel": 0, "hoppad": 0, "i_kopian": 0}
    assert db.fragade is None


@pytest.mark.parametrize("h,m,paus", [(1, 9, False), (1, 10, True), (1, 30, True), (1, 54, True), (1, 55, False), (14, 0, False)])
def test_nattpausen_runt_omstarten(h, m, paus):
    assert i_nattpausen(datetime(2026, 12, 15, h, m, tzinfo=timezone.utc)) is paus


def test_i_nattpausen_startar_inget_varv(arkiv):
    db = FalskDatabas([fil(1, "a.mom")], {"x/1.gz": gzip.compress(b"x")})
    ett_varv(db, arkiv, FalskImport(db), nu=lambda: datetime(2026, 12, 15, 1, 30, tzinfo=timezone.utc))
    assert db.fragade is None and db.korning == []


def test_en_fil_i_taget_som_datorn(arkiv):
    db = FalskDatabas([fil(1, "a.mom"), fil(2, "b.mom"), fil(3, "c.hpr")], {f"x/{i}.gz": gzip.compress(b"x") for i in (1, 2, 3)})
    imp = FalskImport(db)
    ett_varv(db, arkiv, imp, nu=lambda: NU)
    assert imp.per_korning == [["a.mom"], ["b.mom"], ["c.hpr"]]
    # importen flyttade dem till skuggans Behandlade, som finns kvar till nästa fil och nästa varv
    assert (arkiv.behandlade / "R1" / "mom" / "a.mom").read_bytes() == b"x"
    assert (arkiv.behandlade / "R1" / "MOM").is_symlink()
    assert (arkiv.behandlade / "R1" / "hpr" / "c.hpr").read_bytes() == b""  # platshållare, inte hela HPR:en


def test_kopia_ur_behandlade_lases_under_datorns_namn(arkiv):
    db = FalskDatabas([fil(1, "Brokamåla_1_5-041226-093857_20261215_154256.mom")], {"x/1.gz": gzip.compress(b"x")})
    imp = FalskImport(db)
    ett_varv(db, arkiv, imp, nu=lambda: NU)
    assert list(imp.sag) == ["Brokamåla_1_5-041226-093857.mom"]
    assert db.korning[0]["status"] == "ok" and db.korning[0]["inkorg_id"] == 1


def test_basnamn():
    assert basnamn("a_20261215_154256.mom") == "a.mom"
    assert basnamn("a_20261215_154256_2.fpr") == "a.fpr"
    assert basnamn("Brokamåla 15 V-H -26_PONS20SDJAA270231_20261130075650.hpr") == \
        "Brokamåla 15 V-H -26_PONS20SDJAA270231_20261130075650.hpr"  # maskinens egen tidsstämpel står kvar
    assert basnamn("Mossbrohult gallring 2026 2026-12-16 0948.hpr") == "Mossbrohult gallring 2026 2026-12-16 0948.hpr"


def test_samma_fil_med_och_utan_suffix_en_per_varv():
    assert [f.inkorg_id for f in valj_filer([fil(1, "a.mom"), fil(2, "a_20261215_154256.mom")])] == [1]


def test_kvarlamnad_fil_i_inkommande_tas_bort(arkiv):
    db = FalskDatabas([fil(1, "a.mom"), fil(2, "b.mom")], {f"x/{i}.gz": gzip.compress(b"x") for i in (1, 2)})
    imp = FalskImport(db, svar={"a.mom": ("FEL", "trasig")})  # FEL: importen lämnar filen kvar
    ett_varv(db, arkiv, imp, nu=lambda: NU)
    assert imp.per_korning == [["a.mom"], ["b.mom"]]


def test_arkivet_byggs_en_gang_per_omgang(arkiv):
    db = FalskDatabas([fil(1, "a.mom")], {"x/1.gz": gzip.compress(b"x")})
    ett_varv(db, arkiv, FalskImport(db), nu=lambda: NU)
    db.korning.clear()
    ett_varv(db, arkiv, FalskImport(db), nu=lambda: NU)
    assert len(arkiv.byggen) == 1
    db.omg = [2]
    ett_varv(db, arkiv, FalskImport(db), nu=lambda: NU)
    assert len(arkiv.byggen) == 2


def test_behandlade_kopia_som_datorn_last_fore_kopian_kors_inte(arkiv):
    # Datorn läste Brokamåla.mom 14:42 (med i nattens kopia); kopian ur Behandlade kom till inkorgen 14:43.
    f = Fil(1, "Brokamåla_20261215_154256.mom", "x/1.gz", True, "2026-12-15T14:43:01+00:00")
    db = FalskDatabas([f], {"x/1.gz": gzip.compress(b"x")})
    db.start = NU + timedelta(hours=11)  # nattens kopia gjordes efter datorns import
    db.metarader["Brokamåla.mom"] = {"status": "OK", "felmeddelande": None, "importerad_tid": "2026-12-15T14:42:57+00:00"}
    imp = FalskImport(db)
    r = ett_varv(db, arkiv, imp, nu=lambda: NU)
    assert r["i_kopian"] == 1 and imp.per_korning == []
    assert db.korning[0]["status"] == "i_kopian"


def test_behandlade_kopia_som_datorn_inte_last_lases():
    start = datetime(2026, 12, 18, 1, 30, tzinfo=timezone.utc)
    ok = {"status": "OK", "importerad_tid": "2026-12-17T18:01:00Z"}
    assert redan_i_kopian(ok, "2026-12-17T18:01:20Z", start)
    assert not redan_i_kopian(ok, "2026-12-17T19:00:00Z", start)  # en senare version: läses
    assert not redan_i_kopian({"status": "OK", "importerad_tid": "2026-12-18T02:00:00Z"}, "2026-12-18T02:00:10Z", start)
    assert not redan_i_kopian({"status": "FEL", "importerad_tid": "2026-12-17T18:01:00Z"}, "2026-12-17T18:01:20Z", start)
    assert not redan_i_kopian(None, "2026-12-17T18:01:20Z", start)
