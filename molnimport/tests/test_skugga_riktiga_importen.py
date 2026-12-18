"""Datorns riktiga import (skogsmaskin_import_version_6.py) genom vakten, mot en låtsasdatabas på localhost.

Provar rörmokeriet, inte importens regler: att importen hittar filen i den tillfälliga mappen (också med versal
ändelse), att den kör klart utan någon att svara, och att VARJE anrop till databasen bär schemat skugga.
"""
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest

from molnimport.skugga import STANDARD_IMPORT, kor_import

pytest.importorskip("watchdog")


@pytest.fixture
def databas(monkeypatch):
    anrop = []

    class H(BaseHTTPRequestHandler):
        def _svar(self):
            n = int(self.headers.get("content-length") or 0)
            if n:
                self.rfile.read(n)
            anrop.append({"m": self.command, "p": self.path, "ap": self.headers.get("Accept-Profile"),
                          "cp": self.headers.get("Content-Profile")})
            kropp = b'[{"maskin_id":"X"}]' if "dim_maskin" in self.path and self.command == "GET" else b"[]"
            self.send_response(200)
            self.send_header("content-type", "application/json")
            self.end_headers()
            self.wfile.write(kropp)

        do_GET = do_POST = do_PATCH = do_DELETE = _svar

        def log_message(self, *a):
            pass

    srv = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    monkeypatch.setenv("SUPABASE_URL", f"http://127.0.0.1:{srv.server_port}")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "test")
    yield anrop
    srv.shutdown()


def test_importen_hittar_filen_och_pratar_bara_med_skuggan(databas, tmp_path):
    assert STANDARD_IMPORT.exists()
    mom = tmp_path / "MOM-filer"
    (mom / "Inkommande").mkdir(parents=True)
    (mom / "Behandlade").mkdir()
    (mom / "Inkommande" / "Prov.MOM").write_text('<?xml version="1.0"?><x/>')
    res = kor_import(mom)
    assert res.returncode == 0, res.stderr[-2000:]
    assert "Processar: Prov.MOM" in res.stderr  # versal ändelse hittas i Linux
    assert (mom / "import_logg.txt").exists()  # loggen hamnar i den tillfälliga mappen, inte i en Windows-sökväg
    assert databas, "importen anropade aldrig databasen"
    utan = [a for a in databas if a["ap"] != "skugga" or a["cp"] != "skugga"]
    assert utan == []
    assert all(a["p"].startswith("/rest/v1/") for a in databas)
    assert any(a["p"].startswith("/rest/v1/meta_importerade_filer") and a["m"] == "POST" for a in databas)
