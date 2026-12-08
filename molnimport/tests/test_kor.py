import hashlib

import pytest

from molnimport.inkorg import lagringssokvag
from molnimport.kor import ett_varv


class FalskOneDrive:
    def __init__(self, sidor, innehall, trasig=None):
        self.sidor, self.innehall, self.trasig = sidor, innehall, trasig

    def senaste_lage(self):
        return "LAGE-NU"

    def andringar(self, lage):
        yield from self.sidor

    def ladda_ner(self, oid, till):
        if oid == self.trasig:
            raise IOError("nätet föll")
        till.write(self.innehall[oid])


class FalskSupabase:
    def __init__(self, lage="LAGE-0"):
        self.lage, self.rader, self.filer = lage, {}, {}

    def las_lage(self, kalla):
        return self.lage

    def spara_lage(self, kalla, lage):
        self.lage = lage

    def finns(self, sha):
        return sha in self.rader

    def ladda_upp(self, sokvag, fil):
        self.filer[sokvag] = fil.read()

    def lagg_i_inkorg(self, rad):
        assert rad["lagring_sokvag"] in self.filer, "raden får aldrig peka på en fil som saknas"
        self.rader.setdefault(rad["sha256"], rad)


BEVAKADE = {"Inkommande", "Behandlade/R64428/hpr"}


def obj(oid, namn, mapp="Inkommande"):
    return {"id": oid, "name": namn, "file": {}, "size": 1, "parentReference": {"id": mapp}}


def test_forsta_start_borjar_vid_nu_och_laser_ingen_historik():
    sb = FalskSupabase(lage=None)
    assert ett_varv(FalskOneDrive([], {}), sb, set(BEVAKADE)) == {"ny": 0, "fanns": 0}
    assert sb.lage == "LAGE-NU" and sb.rader == {}


def test_sparar_ny_fil_och_flyttar_bokmarket():
    od = FalskOneDrive([([obj("1", "a.hpr")], "LAGE-1")], {"1": b"HPR-data"})
    sb = FalskSupabase()
    assert ett_varv(od, sb, set(BEVAKADE)) == {"ny": 1, "fanns": 0}
    sha = hashlib.sha256(b"HPR-data").hexdigest()
    assert sb.rader[sha]["filnamn"] == "a.hpr"
    assert sb.filer[lagringssokvag(sha, "hpr")] == b"HPR-data"
    assert sb.lage == "LAGE-1"


def test_samma_fil_flyttad_till_behandlade_blir_en_rad():
    od = FalskOneDrive([([obj("1", "a.hpr"), obj("1b", "a.hpr", "Behandlade/R64428/hpr")], "LAGE-1")],
                       {"1": b"samma", "1b": b"samma"})
    sb = FalskSupabase()
    assert ett_varv(od, sb, set(BEVAKADE)) == {"ny": 1, "fanns": 1}
    assert len(sb.rader) == 1


def test_fel_mitt_i_varvet_flyttar_inte_bokmarket():
    od = FalskOneDrive([([obj("1", "a.hpr")], None), ([obj("2", "b.mom")], "LAGE-2")],
                       {"1": b"a", "2": b"b"}, trasig="2")
    sb = FalskSupabase()
    with pytest.raises(IOError):
        ett_varv(od, sb, set(BEVAKADE))
    assert sb.lage == "LAGE-0"          # samma ändringar läses om nästa varv
    # Nästa varv, nätet tillbaka: a fanns redan, b sparas, inget dubbelt.
    od.trasig = None
    assert ett_varv(od, sb, set(BEVAKADE)) == {"ny": 1, "fanns": 1}
    assert len(sb.rader) == 2 and sb.lage == "LAGE-2"


def test_bokmarket_bara_fran_sista_sidan():
    od = FalskOneDrive([([], None), ([], None)], {})
    sb = FalskSupabase()
    ett_varv(od, sb, set(BEVAKADE))
    assert sb.lage == "LAGE-0"
