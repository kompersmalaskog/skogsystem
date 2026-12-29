"""Test: HQC-mätpunkternas klavmått — medel, första och andra (2026-12-29).

    python scripts/test_hqc_klavmatt.py

Bakgrund: Rottne (Dasa, Forester H70) skriver per mätpunkt TRE syskon ControlLogDiameter med samma
diameterPosition: diameterMeasurementCategory Average, First och Second (korsklavningens två mått).
Maskinens mätning har Average och First. Importen skilde inte på dem, så det sist lästa skrev över
medlet: R64428 bar operatörens ANDRA klavmått och maskinens First i stället för medlen
(Toftåsa gallring 2026-10-12, stock 1 vid 189 cm: medel 238, i databasen 237).
Ponsse (Opti5G) skriver bara Average på mätpunkterna och First/Second bara för toppen
(LogDiameter Top ob) — den filen ska ge exakt samma resultat som förut.

Filerna här är påhittade och små, men elementen och ordningen är de riktiga filernas.
"""
import os, sys, tempfile, unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_vader_vid_skord import M  # noqa: E402  (laddar importskriptet utan nät)

HUVUD = ('<?xml version="1.0" encoding="utf-8"?><HarvestingQualityControl version="3.5" '
         'xmlns="urn:skogforsk:stanford2010"><HarvestingQualityControlHeader>'
         '<CreationDate>2026-10-12T12:27:55+02:00</CreationDate></HarvestingQualityControlHeader>'
         '<Machine machineCategory="Harvester"><BaseMachineManufacturerID>{maskin}</BaseMachineManufacturerID>'
         '<MachineBaseManufacturer>{tillv}</MachineBaseManufacturer><ControlValues>'
         '<Stem><StemKey>1</StemKey><ObjectKey>49</ObjectKey><HarvestDate>2026-10-12T12:17:46+02:00</HarvestDate>'
         '<StemNumber>909</StemNumber><SingleTreeProcessedStem><DBH>253</DBH>'
         '<Log><LogKey>1</LogKey><ProductKey>888</ProductKey>')
SLUT = '<CalibrationUseLog>true</CalibrationUseLog></Log></SingleTreeProcessedStem></Stem></ControlValues></Machine></HarvestingQualityControl>'


def cld(pos, kat, v):
    return (f'<ControlLogDiameter diameterPosition="{pos}" controlLogDiameterCategory="ob" '
            f'diameterMeasurementCategory="{kat}">{v}</ControlLogDiameter>')


def topp(kat, v):
    return f'<LogDiameter logDiameterCategory="Top ob" diameterMeasurementCategory="{kat}">{v}</LogDiameter>'


def matning(kat, inre):
    return (f'<LogMeasurement logMeasurementCategory="{kat}">{inre}<LogLength>357</LogLength>'
            f'<MeasurementDate>2026-10-12T13:24:56+02:00</MeasurementDate></LogMeasurement>')


# Rottne: samma ordning som i Toftåsa-filen (maskinen: alla Average, sedan alla First;
# operatören: Average, First, Second per position).
ROTTNE = (HUVUD.format(maskin='R64428', tillv='Rottne')
          + matning('Machine', topp('Average', 221) + cld(189, 'Average', 241) + cld(287, 'Average', 227)
                    + cld(189, 'First', 243) + cld(287, 'First', 226))
          + matning('Operator', topp('Average', 225) + topp('First', 224) + topp('Second', 226)
                    + cld(189, 'Average', 238) + cld(189, 'First', 239) + cld(189, 'Second', 237)
                    + cld(287, 'Average', 229) + cld(287, 'First', 230) + cld(287, 'Second', 227))
          + SLUT)

# Ponsse: bara medel på punkterna, First/Second bara för toppen.
PONSSE = (HUVUD.format(maskin='PONS20SDJAA270231', tillv='Ponsse')
          + matning('Machine', topp('Average', 109) + cld(100, 'Average', 158) + cld(200, 'Average', 148))
          + matning('Operator', topp('Average', 108) + topp('First', 107) + topp('Second', 108)
                    + cld(100, 'Average', 161) + cld(200, 'Average', 151))
          + SLUT)

# Äldre form utan kategori på punkterna: värdet är punktens diameter.
UTAN_KATEGORI = (HUVUD.format(maskin='R64101', tillv='Rottne')
                 + matning('Machine', topp('Average', 200)
                           + '<ControlLogDiameter diameterPosition="100" controlLogDiameterCategory="ob">210</ControlLogDiameter>')
                 + matning('Operator', topp('Average', 201)
                           + '<ControlLogDiameter diameterPosition="100" controlLogDiameterCategory="ob">212</ControlLogDiameter>')
                 + SLUT)

# Bara första och andra måttet, inget medel: medlet räknas som klaven gör (halvt uppåt).
UTAN_MEDEL = (HUVUD.format(maskin='R64428', tillv='Rottne')
              + matning('Machine', topp('Average', 200) + cld(100, 'First', 205))
              + matning('Operator', topp('Average', 201) + cld(100, 'First', 186) + cld(100, 'Second', 183))
              + SLUT)


def parsa(xml):
    with tempfile.NamedTemporaryFile('w', suffix='.hqc', delete=False, encoding='utf-8') as f:
        f.write(xml)
    try:
        return M.parse_hqc_file(f.name)
    finally:
        os.unlink(f.name)


def punkter(d):
    return {mp['position_cm']: mp for mp in d['kontroll_matpunkter']}


class Rottne(unittest.TestCase):
    def test_medlet_ar_punktens_diameter(self):
        p = punkter(parsa(ROTTNE))
        self.assertEqual(p[189]['diameter_operator_mm'], 238)   # inte 237 (andra måttet)
        self.assertEqual(p[287]['diameter_operator_mm'], 229)   # inte 227
        self.assertEqual(p[189]['diameter_maskin_mm'], 241)     # inte 243 (maskinens First)
        self.assertEqual(p[287]['diameter_maskin_mm'], 227)     # inte 226

    def test_bada_klavmatten_sparas(self):
        p = punkter(parsa(ROTTNE))
        self.assertEqual((p[189]['klave_first_mm'], p[189]['klave_second_mm']), (239, 237))
        self.assertEqual((p[287]['klave_first_mm'], p[287]['klave_second_mm']), (230, 227))

    def test_toppen_ar_medlet(self):
        s = parsa(ROTTNE)['kontroll_stockar'][0]
        self.assertEqual(s['operator_toppdia_mm'], 225)
        self.assertEqual(s['maskin_toppdia_mm'], 221)


class Ponsse(unittest.TestCase):
    def test_punkterna_som_forut(self):
        p = punkter(parsa(PONSSE))
        self.assertEqual((p[100]['diameter_maskin_mm'], p[100]['diameter_operator_mm']), (158, 161))
        self.assertEqual((p[200]['diameter_maskin_mm'], p[200]['diameter_operator_mm']), (148, 151))
        self.assertIsNone(p[100]['klave_first_mm'])
        self.assertIsNone(p[100]['klave_second_mm'])

    def test_toppen_ar_medlet_inte_forsta_maattet(self):
        s = parsa(PONSSE)['kontroll_stockar'][0]
        self.assertEqual(s['operator_toppdia_mm'], 108)


class AndraFormer(unittest.TestCase):
    def test_utan_kategori_ar_medel(self):
        p = punkter(parsa(UTAN_KATEGORI))
        self.assertEqual((p[100]['diameter_maskin_mm'], p[100]['diameter_operator_mm']), (210, 212))

    def test_utan_medel_raknas_medlet_av_klavmatten(self):
        p = punkter(parsa(UTAN_MEDEL))
        self.assertEqual(p[100]['diameter_operator_mm'], 185)   # (186 + 183) / 2 = 184,5 → 185
        self.assertEqual(p[100]['diameter_maskin_mm'], 205)     # enda måttet
        self.assertNotIn('_maskin_reserv', p[100])


if __name__ == '__main__':
    unittest.main()
