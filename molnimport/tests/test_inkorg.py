import io
import hashlib

import pytest

from molnimport.inkorg import filtyp, kandidater_ur_delta, lagringssokvag, sha256_strom


def test_filtyp():
    assert filtyp("Skälviken 2026-12-08.HPR") == "hpr"
    assert filtyp("a.mom") == "mom"
    assert filtyp("a.hqcz") == "hqcz"
    assert filtyp("a.prl") is None          # PRL importeras aldrig
    assert filtyp("a.hpr.tmp") is None
    assert filtyp("utan_andelse") is None


def test_sha256_strom_som_hashlib():
    data = b"x" * (3 * 1024 * 1024 + 7)
    assert sha256_strom(io.BytesIO(data)) == (hashlib.sha256(data).hexdigest(), len(data))


def test_lagringssokvag():
    sha = "ab" + "0" * 62
    assert lagringssokvag(sha, "hpr") == f"ab/{sha}.hpr"
    assert lagringssokvag(sha, "hpr", packad=True) == f"ab/{sha}.hpr.gz"
    with pytest.raises(ValueError):
        lagringssokvag("../../x", "hpr")
    with pytest.raises(ValueError):
        lagringssokvag(sha, "exe")


def _obj(oid, namn, foralder="INK", **extra):
    return {"id": oid, "name": namn, "file": {}, "size": 10, "parentReference": {"id": foralder}, **extra}


def test_kandidater_ur_delta_valjer_bara_maskinfiler():
    bevakade = {"INK", "BEH"}
    svar = [
        _obj("1", "a.hpr"),
        _obj("1", "a.hpr"),                                     # upprepad i samma svar
        _obj("3", "c.pdf"),                                     # fel typ
        _obj("4", "d.hpr", "ANNAN"),                            # fel mapp
        _obj("5", "e.hpr", deleted={}),                         # borttagen
        {"id": "M1", "name": "R99999", "folder": {}, "parentReference": {"id": "BEH"}},   # ny maskinmapp
        {"id": "M2", "name": "hpr", "folder": {}, "parentReference": {"id": "M1"}},
        _obj("2", "b.hpr", "M2"),                               # i den nya mappen
        {"id": "X", "name": "Annat", "folder": {}, "parentReference": {"id": "ANNAN"}},
    ]
    assert [k.kalla_ref for k in kandidater_ur_delta(svar, bevakade)] == ["1", "2"]
    assert bevakade == {"INK", "BEH", "M1", "M2"}
