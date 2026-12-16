import os
from datetime import datetime, timezone

from molnimport.arkiv import Arkiv, ordna_stavning, tunna_ut

START = datetime(2026, 12, 16, 1, 30, tzinfo=timezone.utc)


class FalskOneDrive:
    """Behandlade på SharePoint: Behandlade/<maskin>/<MOM|mom|HPR>/filer."""

    def __init__(self, trad, innehall):
        self.trad, self.innehall, self.hamtade = trad, innehall, []

    def mapp_id(self, sokvag):
        assert sokvag == "MOM-filer/Behandlade"
        return "rot"

    def barn(self, mapp):
        return self.trad.get(mapp, [])

    def ladda_ner(self, objekt_id, till):
        self.hamtade.append(objekt_id)
        till.write(self.innehall[objekt_id])


def mapp(i, namn):
    return {"id": i, "name": namn, "folder": {}}


def fil(i, namn, skapad="2026-12-15T10:00:00Z", andrad="2026-12-15T09:00:00Z", etag="1"):
    return {"id": i, "name": namn, "file": {}, "eTag": etag, "size": 1, "createdDateTime": skapad,
            "fileSystemInfo": {"lastModifiedDateTime": andrad}}


def trad():
    return {
        "rot": [mapp("m1", "R64428"), fil("lös", "ligger_i_roten.mom")],
        "m1": [mapp("t1", "MOM"), mapp("t2", "HPR"), mapp("t3", "mom"), mapp("t4", "_gammalt")],
        "t1": [fil("f1", "a.mom"), fil("f2", "a_20261215_154256.mom"), fil("f3", "ny.mom", skapad="2026-12-16T06:00:00Z")],
        "t2": [fil("f4", "stor.hpr")],
        "t3": [fil("f5", "a.mom", andrad="2026-12-14T09:00:00Z")],
        "t4": [fil("f6", "x.mom")],
    }


def test_bygg_fran_sharepoint(tmp_path):
    od = FalskOneDrive(trad(), {"f1": b"A", "f2": b"A2", "f5": b"A-gammal"})
    a = Arkiv(tmp_path, od)
    assert a.forbered(7, START) is True
    mom = a.behandlade / "R64428" / "mom"
    namn = sorted(p.name for p in mom.iterdir())
    assert "a.mom" in namn and "a_20261215_154256.mom" in namn and len(namn) == 3  # båda stavningarna, inget tappat
    assert "ny.mom" not in namn  # kom efter nattens kopia: molnet läser den själv
    assert (mom / "a_20261215_154256.mom").read_bytes() == b"A2"
    assert os.path.getmtime(mom / "a_20261215_154256.mom") == datetime(2026, 12, 15, 9, tzinfo=timezone.utc).timestamp()
    assert (a.behandlade / "R64428" / "hpr" / "stor.hpr").read_bytes() == b""
    assert "f4" not in od.hamtade  # HPR laddas aldrig ner
    assert (a.behandlade / "R64428" / "MOM").is_symlink() and (a.behandlade / "R64428" / "HPR").is_symlink()
    assert not (a.behandlade / "R64428" / "_gammalt").exists()
    assert a.inkommande.is_dir()


def test_samma_omgang_byggs_inte_om_och_cachen_anvands(tmp_path):
    od = FalskOneDrive(trad(), {"f1": b"A", "f2": b"A2", "f5": b"A-gammal"})
    a = Arkiv(tmp_path, od)
    a.forbered(7, START)
    assert a.forbered(7, START) is False
    n = len(od.hamtade)
    assert a.forbered(8, START) is True
    assert len(od.hamtade) == n  # inget nytt att hämta: allt ur cachen
    od.trad["t1"][0] = fil("f1", "a.mom", etag="2")
    od.innehall["f1"] = b"A-ny"
    a.forbered(9, START)
    assert od.hamtade[-1] == "f1"
    assert any(p.read_bytes() == b"A-ny" for p in (a.behandlade / "R64428" / "mom").iterdir())


def test_tunna_ut_och_stavning(tmp_path):
    b = tmp_path / "Behandlade"
    (b / "NY" / "MOM").mkdir(parents=True)
    (b / "NY" / "MOM" / "x.mom").write_bytes(b"mom")
    (b / "NY" / "HPR").mkdir()
    (b / "NY" / "HPR" / "y.hpr").write_bytes(b"stor")
    os.utime(b / "NY" / "HPR" / "y.hpr", (1000, 1000))
    tunna_ut(b)
    assert (b / "NY" / "mom" / "x.mom").read_bytes() == b"mom"
    assert (b / "NY" / "MOM" / "x.mom").read_bytes() == b"mom"  # via länken, som importen läser
    assert (b / "NY" / "hpr" / "y.hpr").read_bytes() == b""
    assert os.path.getmtime(b / "NY" / "hpr" / "y.hpr") == 1000
    # Importen skapar MOM igen (makedirs exist_ok) — länken håller
    os.makedirs(b / "NY" / "MOM", exist_ok=True)
    (b / "NY" / "MOM" / "z.mom").write_bytes(b"z")
    ordna_stavning(b / "NY")
    assert (b / "NY" / "mom" / "z.mom").exists()
