import gzip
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
    def __init__(self, lage="LAGE-0", max_byte=None):
        self.lage, self.rader, self.filer, self.vantar = lage, {}, {}, {}
        self.max_byte = max_byte  # projektets uppladdningsgräns

    def las_lage(self, kalla):
        return self.lage

    def spara_lage(self, kalla, lage):
        self.lage = lage

    def finns(self, sha):
        return sha in self.rader

    def ladda_upp(self, sokvag, fil, packad=False):
        data = fil.read()
        if self.max_byte is not None and len(data) > self.max_byte:
            raise IOError("413 Payload too large")
        self.filer[sokvag] = data

    def las_vantar(self, kalla):
        return [dict(v) for v in self.vantar.values()]

    def spara_vantar(self, kalla, k, fel):
        v = self.vantar.setdefault(k.kalla_ref, {"kalla_ref": k.kalla_ref, "filnamn": k.filnamn, "filtyp": k.typ,
                                                 "storlek_byte": k.storlek, "forsok": 0})
        v["forsok"] += 1
        v["fel"] = fel

    def klar_vantar(self, kalla, kalla_ref):
        del self.vantar[kalla_ref]

    def lagg_i_inkorg(self, rad):
        assert rad["lagring_sokvag"] in self.filer, "raden får aldrig peka på en fil som saknas"
        self.rader.setdefault(rad["sha256"], rad)


BEVAKADE = {"Inkommande", "Behandlade/R64428/hpr"}


def obj(oid, namn, mapp="Inkommande"):
    return {"id": oid, "name": namn, "file": {}, "size": 1, "parentReference": {"id": mapp}}


def test_forsta_start_borjar_vid_nu_och_laser_ingen_historik():
    sb = FalskSupabase(lage=None)
    assert not any(ett_varv(FalskOneDrive([], {}), sb, set(BEVAKADE)).values())
    assert sb.lage == "LAGE-NU" and sb.rader == {}


def test_sparar_ny_fil_och_flyttar_bokmarket():
    od = FalskOneDrive([([obj("1", "a.hpr")], "LAGE-1")], {"1": b"HPR-data"})
    sb = FalskSupabase()
    assert ett_varv(od, sb, set(BEVAKADE))["ny"] == 1
    sha = hashlib.sha256(b"HPR-data").hexdigest()
    assert sb.rader[sha]["filnamn"] == "a.hpr"
    assert sb.rader[sha]["storlek_byte"] == len(b"HPR-data") and sb.rader[sha]["packad"] is True
    # Sparad packad, och packas upp byte för byte till samma fil.
    assert gzip.decompress(sb.filer[lagringssokvag(sha, "hpr", packad=True)]) == b"HPR-data"
    assert sb.lage == "LAGE-1"


def test_samma_fil_flyttad_till_behandlade_blir_en_rad():
    od = FalskOneDrive([([obj("1", "a.hpr"), obj("1b", "a.hpr", "Behandlade/R64428/hpr")], "LAGE-1")],
                       {"1": b"samma", "1b": b"samma"})
    sb = FalskSupabase()
    r = ett_varv(od, sb, set(BEVAKADE))
    assert (r["ny"], r["fanns"]) == (1, 1)
    assert len(sb.rader) == 1


def test_en_fil_som_inte_gar_att_spara_stoppar_inte_de_andra():
    """9 dec 2026: en enda fil höll bokmärket stilla i åtta timmar. Nu väntar den, och resten går in."""
    od = FalskOneDrive([([obj("1", "a.hpr")], None), ([obj("2", "b.mom"), obj("3", "c.mom")], "LAGE-2")],
                       {"1": b"a", "2": b"b", "3": b"c"}, trasig="2")
    sb = FalskSupabase()
    r = ett_varv(od, sb, set(BEVAKADE))
    assert (r["ny"], r["vantar"]) == (2, 1)
    assert sb.lage == "LAGE-2"                       # bokmärket flyttas, ingen omläsning av allt
    assert list(sb.vantar) == ["2"] and sb.vantar["2"]["filnamn"] == "b.mom"
    # Fortfarande trasig: ett försök till, inget tappas, inget dubbelt.
    r = ett_varv(FalskOneDrive([([], "LAGE-3")], od.innehall, trasig="2"), sb, set(BEVAKADE))
    assert (r["ny"], r["vantar"], r["igen"]) == (0, 0, 0) and sb.vantar["2"]["forsok"] == 2
    # Nätet tillbaka: filen sparas ur väntelistan och raden försvinner.
    r = ett_varv(FalskOneDrive([([], "LAGE-4")], od.innehall), sb, set(BEVAKADE))
    assert (r["ny"], r["igen"]) == (1, 1) and sb.vantar == {} and len(sb.rader) == 3


def test_stor_fil_packas_under_uppladdningsgransen():
    """StanForD är XML: en HPR som är större än gränsen opackad ryms packad."""
    stor = b"<Stem><StemKey>1</StemKey><Log><LogVolume>0.123</LogVolume></Log></Stem>\n" * 20000
    sb = FalskSupabase(max_byte=len(stor) // 5)
    r = ett_varv(FalskOneDrive([([obj("1", "Gallring Santhe 2026. 2026-12-09 0757.hpr")], "LAGE-1")], {"1": stor}), sb, set(BEVAKADE))
    assert (r["ny"], r["vantar"]) == (1, 0)
    sha = hashlib.sha256(stor).hexdigest()
    assert gzip.decompress(sb.filer[lagringssokvag(sha, "hpr", packad=True)]) == stor


def test_kan_inte_ens_vantelistan_skrivas_flyttas_inte_bokmarket():
    class TrasigVantelista(FalskSupabase):
        def spara_vantar(self, kalla, k, fel):
            raise IOError("databasen svarar inte")
    od = FalskOneDrive([([obj("1", "a.hpr")], "LAGE-1")], {"1": b"a"}, trasig="1")
    sb = TrasigVantelista()
    with pytest.raises(IOError):
        ett_varv(od, sb, set(BEVAKADE))
    assert sb.lage == "LAGE-0"


def test_bokmarket_bara_fran_sista_sidan():
    od = FalskOneDrive([([], None), ([], None)], {})
    sb = FalskSupabase()
    ett_varv(od, sb, set(BEVAKADE))
    assert sb.lage == "LAGE-0"
