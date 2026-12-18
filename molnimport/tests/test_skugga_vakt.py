import subprocess
import sys
import textwrap

import pytest
import requests

from molnimport import skugga_vakt
from molnimport.skugga_vakt import SkuggVaktFel, installera, kontrollera

URL = "https://abc.supabase.co"


@pytest.fixture
def anrop(monkeypatch):
    """Byter requests egen sändning mot en inspelare, så vakten kan provas utan nät."""
    sedda = []

    def falsk(self, method, url, *args, **kwargs):
        sedda.append((method, url, kwargs.get("headers")))
        r = requests.Response()
        r.status_code = 200
        r._content = b"[]"
        return r

    monkeypatch.setattr(requests.sessions.Session, "request", falsk)
    installera(URL)
    return sedda


def test_tabellanrop_far_skugga_som_schema(anrop):
    requests.get(f"{URL}/rest/v1/fakt_tid?datum=eq.2026-12-15", headers={"apikey": "k"})
    requests.post(f"{URL}/rest/v1/fakt_tid", headers={"apikey": "k"}, json=[{}])
    for _, _, h in anrop:
        assert h["Accept-Profile"] == "skugga" and h["Content-Profile"] == "skugga"
        assert h["apikey"] == "k"


def test_importens_egna_schemarubriker_skrivs_over(anrop):
    requests.patch(f"{URL}/rest/v1/objekt?id=eq.1", headers={"content-profile": "public", "Accept-Profile": "public"}, json={})
    h = anrop[0][2]
    assert {k.lower(): v for k, v in h.items()} == {"accept-profile": "skugga", "content-profile": "skugga"}


def test_rpc_far_skugga(anrop):
    requests.post(f"{URL}/rest/v1/rpc/exec_sql", json={"query": "delete from fakt_avbrott"})
    assert anrop[0][2]["Content-Profile"] == "skugga"


def test_anrop_utan_rubriker_far_skugga(anrop):
    requests.delete(f"{URL}/rest/v1/meta_importerade_filer?filnamn=eq.x")
    assert anrop[0][2]["Content-Profile"] == "skugga"


@pytest.mark.parametrize("sokvag", ["/storage/v1/object/maskinfiler/a.hpr", "/auth/v1/admin/users", "/functions/v1/x", "/rest/v2/x", "/"])
def test_allt_annat_i_supabase_stoppas(anrop, sokvag):
    with pytest.raises(SkuggVaktFel):
        requests.get(URL + sokvag)
    assert anrop == []


def test_samma_vard_med_annan_stavning_skyddas(anrop):
    with pytest.raises(SkuggVaktFel):
        requests.get("https://ABC.supabase.co:443/storage/v1/object/x")
    requests.get("https://ABC.SUPABASE.CO/rest/v1/fakt_tid")
    assert anrop[0][2]["Accept-Profile"] == "skugga"


def test_andra_varder_gar_som_vanligt(anrop):
    requests.get("https://archive-api.open-meteo.com/v1/archive", headers={"x": "1"})
    assert anrop[0][2] == {"x": "1"}


def test_installera_tva_ganger_lagger_inte_tva_vakter(anrop):
    installera(URL)
    requests.get(f"{URL}/rest/v1/fakt_tid")
    assert len(anrop) == 1


def test_utan_supabase_url_vagrar_vakten():
    with pytest.raises(SkuggVaktFel):
        installera("")


def test_kontrollera():
    assert kontrollera(URL, f"{URL}/rest/v1/x") is True
    assert kontrollera(URL, "https://example.com/storage/v1/x") is False


def test_main_kor_skriptet_med_vakten(tmp_path):
    """Hela vägen i en egen process: skriptet ser vakten och sitt eget namn, och sin mapp på sys.path."""
    (tmp_path / "granne.py").write_text("VARDE = 7\n")
    skript = tmp_path / "imp.py"
    skript.write_text(textwrap.dedent("""
        import sys, requests, granne
        assert granne.VARDE == 7
        assert getattr(requests.sessions.Session.request, "_skuggvakt", False)
        assert __name__ == "__main__"
        try:
            requests.get("https://abc.supabase.co/storage/v1/object/x")
        except Exception as e:
            print("STOPPAD", type(e).__name__)
    """))
    res = subprocess.run([sys.executable, "-m", "molnimport.skugga_vakt", str(skript)],
                         env={"SUPABASE_URL": URL, "PATH": ""}, capture_output=True, text=True,
                         cwd=str(skugga_vakt.__file__).rsplit("/molnimport/", 1)[0])
    assert res.returncode == 0, res.stderr
    assert "STOPPAD SkuggVaktFel" in res.stdout
