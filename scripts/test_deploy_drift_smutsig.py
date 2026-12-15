"""Test: vad som räknas som en smutsig drift-katalog i gap_check.py (deploy_drift).

Bakgrund (2026-12-09): `.env.local.bak-20261203` låg ospårad i C:\\skogsystem-import och
fick Datahälsan att larma "Importkoden på datorn" i en vecka, fast koden var byte-identisk
med origin/main. En lös backup eller logg kör ingenting och ska inte larma. En ändrad
spårad fil, eller en lös kodfil som Python kan importera, ska fortfarande larma.

Kör:  python scripts/test_deploy_drift_smutsig.py
"""
import os, sys, unittest, importlib

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, REPO)
os.chdir(REPO)
os.environ.setdefault('SUPABASE_URL', 'https://test.invalid')
os.environ.setdefault('SUPABASE_SERVICE_ROLE_KEY', 'test')

gp = importlib.import_module('gap_check')


class SmutsigaRaderTest(unittest.TestCase):
    def test_los_backup_larmar_inte(self):
        self.assertEqual(gp.smutsiga_rader('?? .env.local.bak-20261203\n'), [])

    def test_los_logg_och_text_larmar_inte(self):
        self.assertEqual(gp.smutsiga_rader('?? anteckning.txt\n?? gammal.log\n'), [])

    def test_andrad_sparad_fil_larmar(self):
        self.assertEqual(gp.smutsiga_rader(' M skogsmaskin_import_version_6.py\n'), ['M skogsmaskin_import_version_6.py'])

    def test_borttagen_sparad_fil_larmar(self):
        self.assertEqual(gp.smutsiga_rader(' D import_hpr.py\n'), ['D import_hpr.py'])

    def test_los_python_larmar(self):
        # Python kan importera en lös .py bredvid importen: den kan ändra vad som körs.
        self.assertEqual(gp.smutsiga_rader('?? json.py\n'), ['?? json.py'])

    def test_los_ps1_och_ts_larmar(self):
        self.assertEqual(len(gp.smutsiga_rader('?? fix.ps1\n?? scripts/x.ts\n')), 2)

    def test_blandat_bara_koden_kommer_med(self):
        ut = gp.smutsiga_rader('?? .env.local.bak-20261203\n M gap_check.py\n?? x.log\n')
        self.assertEqual(ut, ['M gap_check.py'])

    def test_tomt(self):
        self.assertEqual(gp.smutsiga_rader(''), [])
        self.assertEqual(gp.smutsiga_rader(None), [])


if __name__ == '__main__':
    unittest.main()
