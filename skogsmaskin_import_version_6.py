#!/usr/bin/env python3
"""
SKOGSMASKIN IMPORT v1.0
=======================
Importerar Stanford2010-filer (MOM, HPR, HQC, FPR) till Supabase.
Stödjer Ponsse och Rottne maskiner.

Funktioner:
- Automatisk övervakning av Inkommande-mapp
- Parsar alla filtyper: MOM, HPR, HQC, FPR
- Sparar till Supabase
- Sorterar behandlade filer per maskin och filtyp
- Loggar all aktivitet

Författare: Skogsystem
Version: 1.0
"""

import os
import sys
import shutil
import time
import json
import logging
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from datetime import date as _date_typ
from pathlib import Path
import re
from urllib.parse import quote
from collections import defaultdict, Counter

# UUID pattern — Rottne machines sometimes put UUIDs instead of operator names
_UUID_RE = re.compile(r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', re.IGNORECASE)
from typing import Dict, List, Optional, Any
import hashlib
import uuid

try:
    import objekt_koppling   # HPR-fil → objekt när ordernumret inte matchar (delas med import_hpr.py)
except ImportError:           # driftklonen utan filen: importen går som förut, okopplade filer loggas inte
    objekt_koppling = None

# Tredjepartsbibliotek
try:
    import requests
    from watchdog.observers import Observer
    from watchdog.events import FileSystemEventHandler
except ImportError:
    print("Saknade bibliotek. Kör: py -m pip install requests watchdog")
    sys.exit(1)

# UUID-namespace för deterministisk mom_event_id (uuid5).
# Får ALDRIG ändras — gör vi det krockar inte uppslag, men varje
# omimporterat repair-event blir en NY rad istället för en dedup.
NS_SKOGSYSTEM_MOM = uuid.UUID('5e08e95e-4b6a-5e8b-9e07-d0e7e0e7e0e7')

def _strip_ns(tag: str) -> str:
    """Strippa '{namespace}'-prefix från ett ElementTree-taggnamn."""
    if tag and tag.startswith('{'):
        return tag.split('}', 1)[1]
    return tag

def _compute_mom_event_id(maskin_id: str, monitoring_start_iso: str) -> str:
    """Deterministisk uuid5 för ett repair-event. Samma input = samma uuid."""
    return str(uuid.uuid5(NS_SKOGSYSTEM_MOM, f"{maskin_id}|{monitoring_start_iso}"))

def _map_repair_to_kategori(delsystem: str, underorsak: Optional[str]) -> str:
    """Mappa Stanford repair-orsakskategori till maskin_service.kategori
    (CHECK: service|hydraulik|slang|punktering|motor|kran|aggregat|elektrisk|ovrigt)."""
    if delsystem == 'LoaderLinkage' and underorsak == 'Hydraulics':
        return 'hydraulik'
    if delsystem == 'LoaderLinkage':
        return 'kran'
    if delsystem == 'Engine':
        return 'motor'
    if delsystem == 'Electrical':
        return 'elektrisk'
    if delsystem in ('Assortment', 'Sawing', 'Measuring', 'Feeding', 'Cutting'):
        return 'aggregat'
    return 'ovrigt'

# ============================================================
# KONFIGURATION
# ============================================================

# Läs Supabase-credentials från .env.local
def _load_env_local():
    env = {}
    env_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.env.local')
    if not os.path.exists(env_path):
        return env
    with open(env_path, encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            k, v = line.split('=', 1)
            env[k.strip()] = v.strip()
    return env

_env = _load_env_local()
SUPABASE_URL = _env.get('NEXT_PUBLIC_SUPABASE_URL') or os.getenv('SUPABASE_URL', '')
SUPABASE_KEY = _env.get('SUPABASE_SERVICE_ROLE_KEY') or os.getenv('SUPABASE_SERVICE_ROLE_KEY', '')
if not SUPABASE_URL or not SUPABASE_KEY:
    print("FEL: SUPABASE_URL och SUPABASE_SERVICE_ROLE_KEY måste finnas i .env.local")
    sys.exit(1)

# Nedre gräns för arbetsdag-bygget — SAMMA sanning som Vercel-routens
# SYNK_FRAN i app/api/mom-import/route.ts. Två runtimes kan inte dela en
# konstant, så de delar env-nyckel (MOM_SYNK_FRAN) och default — flyttas
# gränsen görs det ALLTID i par (rutten + här).
# Bakgrund: fakt_skift-rader före gränsen bär pre-#145-felattribution
# (OperatorKey), och historiska arbetsdagar är redan manuellt rättade.
# Utan gränsen återskapade omimporten av Lärk-filen (2026-07-22) 30h
# arbetsdagar för 7–9 juli på FEL person — exakt det Vercel-routens
# gräns fanns för att hindra, fast via den här andra skrivvägen.
MOM_SYNK_FRAN = _env.get('MOM_SYNK_FRAN') or os.getenv('MOM_SYNK_FRAN') or '2026-07-14'

# Steg B-läge: 'logga' (DEFAULT) kör hela regeln men SKRIVER INGET till objekt/nycklar —
# produktionen importeras under samma nycklar som före #579, och varje beslut loggas som
# "Steg B [logga] skulle …". 'skriv' gör det på riktigt (samma loggrader utan [logga]).
# Läses ur .env.local (STEG_B_LAGE=logga|skriv) i driftklonen; saknas → 'logga'.
STEG_B_LAGE = (_env.get('STEG_B_LAGE') or os.getenv('STEG_B_LAGE') or 'logga').strip().lower()

# Auto-status-läge: en inkommande prod-fil (HPR/FPR) för ett 'planerad'-objekt flippar det till
# 'pagaende' och matar av filens maskins kö-rad. 'logga' (DEFAULT) kör regeln men SKRIVER INGET —
# loggar "Auto-status [logga] skulle …". 'skriv' gör det på riktigt. Aldrig avslutade objekt.
# Samma mönster som STEG_B_LAGE. Läses ur .env.local (AUTO_STATUS_LAGE=logga|skriv); saknas → 'logga'.
AUTO_STATUS_LAGE = (_env.get('AUTO_STATUS_LAGE') or os.getenv('AUTO_STATUS_LAGE') or 'logga').strip().lower()

# Auto-avslut-läge: en inkommande prod-fil sätter skordning_avslutad / skotning_avslutad automatiskt
# när maskinen flyttat vidare (filerna vet). Båda satta → samma avslut som lib/avslutaObjekt
# (status='avslutat', ur ALLA maskin_ko). 'logga' (DEFAULT) loggar "Auto-avslut [logga] skulle …",
# 'skriv' gör det. En människas satta flaggor rörs aldrig. Läses ur .env.local; saknas → 'logga'.
AUTO_AVSLUT_LAGE = (_env.get('AUTO_AVSLUT_LAGE') or os.getenv('AUTO_AVSLUT_LAGE') or 'logga').strip().lower()

# OneDrive-mappar
ONEDRIVE_BASE = r"C:\Users\lindq\Kompersmåla Skog\Maskindata - Dokument\MOM-filer"
INKOMMANDE = os.path.join(ONEDRIVE_BASE, "Inkommande")
BEHANDLADE = os.path.join(ONEDRIVE_BASE, "Behandlade")

# Loggning
LOG_FILE = os.path.join(ONEDRIVE_BASE, "import_logg.txt")

# ============================================================
# LOGGNING
# ============================================================

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s',
    handlers=[
        logging.FileHandler(LOG_FILE, encoding='utf-8'),
        logging.StreamHandler()
    ]
)
logger = logging.getLogger(__name__)


def _git_commit_short():
    """Kort git-hash för katalogen skriptet ligger i. 'unknown' om ej git-repo
    (t.ex. en lös kopia utanför repot — avslöjar att fel skript kört)."""
    try:
        import subprocess
        here = os.path.dirname(os.path.abspath(__file__))
        out = subprocess.run(['git', '-C', here, 'rev-parse', '--short', 'HEAD'],
                             capture_output=True, text=True, timeout=5)
        return out.stdout.strip() or 'unknown'
    except Exception:
        return 'unknown'


# ============================================================
# SUPABASE-ANSLUTNING (via REST API)
# ============================================================

SUPABASE_HEADERS = {}

# Global entry-level registry för korrekt deduplicering av fakt_tid
# över filer. Nyckel: (start_time_str, maskin_id, objekt_id) → entry dict.
# Operator-mappning: (datum, maskin_id, objekt_id) → operator_id.
_GLOBAL_TID_ENTRIES = {}
_GLOBAL_TID_OPERATORS = {}

# ── Operator email-cache ─────────────────────────────────────────────────────
# Nyckel: (maskin_id, email_lowercase) → kanoniskt operator_id.
# Laddas lättjefullt från dim_operator första gången resolve anropas.
# Uppdateras in-session när ett nytt id skapas, så FPR-filer som
# kommer efter MOM i samma körning redan hittar rätt id.
_op_email_cache: Dict[tuple, str] = {}
_op_cache_loaded: bool = False

def _ensure_op_cache() -> None:
    """Ladda dim_operator-emailar från Supabase en gång per skriptkörning."""
    global _op_cache_loaded
    if _op_cache_loaded:
        return
    _op_cache_loaded = True
    try:
        resp = requests.get(
            f"{SUPABASE_URL}/rest/v1/dim_operator"
            "?select=operator_id,maskin_id,email&email=not.is.null",
            headers=SUPABASE_HEADERS, timeout=15
        )
        if resp.status_code == 200:
            for row in resp.json():
                mid = row.get('maskin_id') or ''
                em  = (row.get('email') or '').strip().lower()
                oid = row.get('operator_id') or ''
                if mid and em and oid:
                    _op_email_cache[(mid, em)] = oid
            logger.debug(f"Operator-cache laddad: {len(_op_email_cache)} poster")
    except Exception as e:
        logger.warning(f"Kunde inte ladda operator email-cache: {e}")


def resolve_operator_id(maskin_id: str, op_key: str, email: str, namn: str = '') -> str:
    """
    Returnera kanoniskt operator_id.

    Fallback-ordning:
      1. email finns + träff i dim_operator → återanvänd befintligt id
      2. annars → f"{maskin_id}_{op_key}"  (= nuvarande beteende, säker separat rad)

    Loggar WARNING om föraren har ett riktigt namn men saknar e-post —
    det är ett maskin-konfigurationsproblem. Rottne (inget namn, inget e-post)
    loggas bara på DEBUG-nivå.
    """
    if email:
        _ensure_op_cache()
        em_key = (maskin_id, email.strip().lower())
        if em_key in _op_email_cache:
            logger.debug(
                f"  Operator normaliserad: {maskin_id}_{op_key} -> "
                f"{_op_email_cache[em_key]} (email: {email})"
            )
            return _op_email_cache[em_key]
    else:
        har_riktigt_namn = namn and not namn.startswith('Operator ')
        if har_riktigt_namn:
            logger.warning(
                f"  OPERATOR SAKNAR E-POST: '{namn}' pa {maskin_id} "
                f"(key={op_key}) -- skapar {maskin_id}_{op_key}. "
                f"Lagg in e-post i maskinen for automatisk normalisering."
            )
        else:
            logger.debug(
                f"  Operator {maskin_id}_{op_key} har inget namn/e-post "
                f"(forvanta for Rottne)"
            )

    op_id = f"{maskin_id}_{op_key}"
    if email:
        # Registrera i session-cache: efterföljande filer i samma körning
        # normaliserar direkt mot detta id utan att behöva träffa DB.
        _op_email_cache[(maskin_id, email.strip().lower())] = op_id
    return op_id

# ─────────────────────────────────────────────────────────────────────────────

def init_supabase():
    """Initierar headers för Supabase REST API"""
    global SUPABASE_HEADERS
    try:
        SUPABASE_HEADERS = {
            "apikey": SUPABASE_KEY,
            "Authorization": f"Bearer {SUPABASE_KEY}",
            "Content-Type": "application/json",
            "Prefer": "return=minimal"
        }
        # Testa anslutning
        response = requests.get(
            f"{SUPABASE_URL}/rest/v1/dim_maskin?select=maskin_id&limit=1",
            headers=SUPABASE_HEADERS,
            timeout=30
        )
        if response.status_code in [200, 406]:  # 406 = tom tabell, OK
            logger.info("✓ Ansluten till Supabase")
            return True
        else:
            logger.error(f"✗ Supabase svarade med: {response.status_code}")
            return False
    except Exception as e:
        logger.error(f"✗ Kunde inte ansluta till Supabase: {e}")
        return False

# ============================================================
# HJÄLPFUNKTIONER
# ============================================================

def get_namespace(root) -> str:
    """Extrahera namespace från root-elementet"""
    if root.tag.startswith('{'):
        return root.tag.split('}')[0] + '}'
    return ''

def find_element(parent, tag, ns=''):
    """Hitta element med eller utan namespace"""
    if ns:
        elem = parent.find(f'{ns}{tag}')
        if elem is not None:
            return elem
    return parent.find(tag)

def find_all_elements(parent, tag, ns=''):
    """Hitta alla element med eller utan namespace"""
    if ns:
        elems = parent.findall(f'{ns}{tag}')
        if elems:
            return elems
    return parent.findall(tag)

def get_text(parent, tag, ns='', default='') -> str:
    """Hämta text från ett child-element"""
    elem = find_element(parent, tag, ns)
    if elem is not None and elem.text:
        return elem.text.strip()
    return default

def get_attr(elem, attr, default='') -> str:
    """Hämta attribut från element"""
    if elem is not None:
        return elem.get(attr, default)
    return default

def safe_float(val, default=0.0) -> float:
    try:
        return float(val) if val else default
    except:
        return default

def safe_int(val, default=0) -> int:
    try:
        return int(float(val)) if val else default
    except:
        return default

def mm_eller_none(elem):
    """Heltal ur ett element, eller None när elementet saknas eller är tomt/ogiltigt. safe_int ger 0 för saknat — men en
    saknad justering är okänd, inte 0 mm."""
    if elem is None or not (elem.text or '').strip():
        return None
    try:
        return int(float(elem.text.strip()))
    except ValueError:
        return None

def nullif_empty(s):
    """Konvertera tom eller whitespace-sträng till None. Behåller andra värden oförändrade."""
    if s is None:
        return None
    if isinstance(s, str) and s.strip() == '':
        return None
    return s

def normalize_bolag(b):
    """Kanoniskt bolagsnamn ur XML:ns BusinessName. Speglar frontendens normalizeBolag
    (app/helikopter-v2): trimmar och slår ihop kända skiftlägesvarianter så att
    dim_objekt.bolag matchar bestallningar.bolag och helikoptervyerna (som joinar
    bolag skiftlägeskänsligt). Utan detta blir 'VIDA' och 'Vida' skilda bolag och
    beställd produktion räknas fel. Tom sträng lämnas tom — 'Okänt' är en
    visningsetikett i frontend, aldrig ett DB-värde."""
    t = (b or '').strip()
    low = t.lower()
    if low == 'vida':
        return 'Vida'
    if low == 'ata':
        return 'ATA'
    return t

# ── Historiska vo-byten ───────────────────────────
# En trakt kan få ett NYTT vo efter en dags körning; gamla vo:t ligger kvar i de äldre
# filernas innehåll. Utan remap återskapar en re-import av de gamla filerna produktionen
# under gamla vo:t = ett dubbelräknat spöke i uppföljningen (nya kumulativa filer bär redan
# nya vo:t, så dedup slår ihop det som ska finnas). MÅSTE hållas identisk i båda importörerna.
VO_REMAP = {
    '11077137': '11240372',  # Rössmåla Ga 2026 — vo-byte efter 2026-08-05 (utrett + migrerat 2026-08-18)
}


def remap_vo(vo_nummer):
    """Mappa historiskt utbytt vo → gällande vo (annars oförändrat)."""
    return VO_REMAP.get((vo_nummer or '').strip(), (vo_nummer or '').strip())


def make_objekt_id(vo_nummer: str, maskin_id: str, obj_key: str) -> str:
    """Bygg objekt_id: använd vo_nummer om det är numeriskt, annars maskin_id_obj_key"""
    vo = remap_vo(vo_nummer)
    if vo.isdigit():
        return vo
    return f"{maskin_id}_{obj_key}"

# ── Steg B: koppla en fil UTAN kontraktsnr till ett redan planerat/skapat objekt ──
# SNÄV namnmatchning: gemener + splitta på mellanslag/skiljetecken + synonymerna
# vindf/VF/vindfällen. ALDRIG hela-ord-strykning, ALDRIG tvetydig koppling. Exakt EN
# träff (samma skördare, produktionsdatum inom 30 dgr) → använd det objektets vo_nummer,
# annars make_objekt_id som förr (produktionen förblir hemlös). Verifierat i dry-run.
_OBJEKT_SYN = {'vindf': 'vf', 'vindfällen': 'vf', 'vf': 'vf'}
def _norm_objektnamn(s) -> str:
    import re
    toks = [t for t in re.split(r'[^a-zåäö0-9]+', (s or '').lower()) if t]
    return ''.join(_OBJEKT_SYN.get(t, t) for t in toks)

def _har_kontraktsnr(vo_nummer) -> bool:
    v = str(vo_nummer or '')
    return v.isdigit() and len(v) >= 6

_objekt_koppling_cache = None
def _objekt_for_koppling():
    """Objekt-tabellen läst EN gång per körning (namn, vo, skördare, datum)."""
    global _objekt_koppling_cache
    if _objekt_koppling_cache is None:
        _objekt_koppling_cache = []
        try:
            resp = requests.get(f"{SUPABASE_URL}/rest/v1/objekt",
                params={'select': 'namn,vo_nummer,skordare_maskin_id,created_at,ar,manad'},
                headers=SUPABASE_HEADERS, timeout=30)
            if resp.status_code == 200:
                _objekt_koppling_cache = [o for o in (resp.json() or []) if o.get('vo_nummer')]
        except Exception as e:
            logger.warning(f"  Steg B koppling: kunde inte läsa objekt ({e})")
    return _objekt_koppling_cache

def _objekt_datum(o):
    if o.get('ar') and o.get('manad'):
        return f"{int(o['ar'])}-{int(o['manad']):02d}-15"
    c = o.get('created_at')
    return c[:10] if c else None

def _datum_iso(datum):
    if datum is None:
        return None
    try:
        return datum.date().isoformat() if hasattr(datum, 'date') else str(datum)[:10]
    except Exception:
        return None

def los_upp_objekt_id(vo_nummer, maskin_id, obj_key, object_name=None, datum=None, filnamn=None) -> str:
    """Normalt make_objekt_id. Men SAKNAR filen kontraktsnr och namnet matchar (snävt)
    exakt ETT befintligt objekt (samma skördare, datum inom 30 dgr) → returnera det
    objektets vo_nummer så produktionen hamnar under rätt objekt. Tvetydigt → hemlös."""
    if _har_kontraktsnr(vo_nummer) or not object_name:
        return make_objekt_id(vo_nummer, maskin_id, obj_key)
    n = _norm_objektnamn(object_name)
    if not n:
        return make_objekt_id(vo_nummer, maskin_id, obj_key)
    d0 = _datum_iso(datum)
    traffar = set()
    for o in _objekt_for_koppling():
        if _norm_objektnamn(o.get('namn')) != n:
            continue
        if o.get('skordare_maskin_id') and maskin_id and o['skordare_maskin_id'] != maskin_id:
            continue
        od = _objekt_datum(o)
        if d0 and od:
            try:
                from datetime import date as _date
                if abs((_date.fromisoformat(d0) - _date.fromisoformat(od)).days) > 30:
                    continue
            except Exception:
                pass
        traffar.add(o['vo_nummer'])
    tagg = '' if STEG_B_LAGE == 'skriv' else '[logga] '
    fil = filnamn or object_name
    if len(traffar) == 1:
        matchat = next(iter(traffar))
        logger.info(f"Steg B {'kopplade' if STEG_B_LAGE == 'skriv' else '[logga] skulle kopplat'}: {fil} → {matchat}")
        if STEG_B_LAGE == 'skriv':
            return matchat
        return make_objekt_id(vo_nummer, maskin_id, obj_key)  # logga: nyckeln oförändrad (som före #579)
    orsak = 'flera träffar' if len(traffar) > 1 else 'ingen träff'
    logger.info(f"Steg B {tagg}hemlös: {fil} ({orsak})")
    return make_objekt_id(vo_nummer, maskin_id, obj_key)

def ar_tidsstampelnamn(namn) -> bool:
    """True om 'namnet' bara är siffror/datumskiljetecken — ett autogenererat
    klockslag ('260325091142', '20250731', '2026-04-30 0753') eller tomt.
    Sådana värden är ALDRIG riktiga objektnamn."""
    if namn is None:
        return True
    s = str(namn).strip()
    if not s:
        return True
    return re.fullmatch(r'[\d\s\-_:.]+', s) is not None

# Suffixmönster i maskinernas filnamn, strippas iterativt bakifrån:
#   _YYYYMMDD_HHMMSS        ominläst kopia (kan vara staplade)
#   _MASKINID_YYYYMMDDHHMMSS  Ponsse skördare (HPR/MOM)
#   -DDMMYY-HHMMSS          Ponsse skotare (FPR/MOM), även _DDMMYY-HHMMSS
#   " YYYY-MM-DD[ HHMM]"    Rottne (MOM/HPR)
_FILNAMN_SUFFIX = [
    re.compile(r'_20\d{6}_\d{6}$'),
    re.compile(r'_[A-Za-z0-9]+_20\d{12}$'),
    re.compile(r'[-_]\d{6}-\d{6}$'),
    re.compile(r'\s+\d{4}-\d{2}-\d{2}(\s+\d{4})?$'),
]

def harled_objektnamn(filnamn: str, object_name_xml: str = '') -> Optional[str]:
    """ENDA namnhärledningen för dim_objekt — används av alla parsrar.

    Maskinen stoppar förarens objektnamn i FILNAMNET vid export, medan
    XML:ens <ObjectName> för självstartade objekt bara är en tidsstämpel
    (verifierat: 'Rödby_2_6_S_P_RP__25-250326-091255.fpr' har
    ObjectName=260325091142). Därför:
      1) filnamnet utan ändelse och suffixmönster
      2) tidsstämpel/tomt -> ObjectName om det inte också är tidsstämpel
      3) annars None — hellre ärligt namnlöst än ett datum som låtsas
         vara ett namn (vyer får visa 'namnlöst', aldrig ett klockslag).
    """
    base = os.path.basename(filnamn or '').rsplit('.', 1)[0]
    andrat = True
    while andrat:
        andrat = False
        for pat in _FILNAMN_SUFFIX:
            nytt = pat.sub('', base)
            if nytt != base:
                base = nytt
                andrat = True
    namn = ' '.join(base.replace('_', ' ').split())
    if not ar_tidsstampelnamn(namn):
        return namn
    if not ar_tidsstampelnamn(object_name_xml):
        return str(object_name_xml).strip()
    return None

def las_produktfalt(prod_def, ns: str = '') -> Dict[str, str]:
    """De fyra ProductDefinition-fälten vi tidigare kastade.

    Verifierat mot Ulfsnäs AU 2026 (Opti5G 3.1.12, StanForD 3.6):
        <ProductGroupName>Kubb</ProductGroupName>
        <ProductInfo modificationRestricted="false">262-VAL</ProductInfo>
        <ProductDestination>
          <BusinessName>Vida Alvesta</BusinessName>
          <BusinessID>89303</BusinessID>
        </ProductDestination>

    Returnerar BARA nycklar som har ett värde — aldrig None. Ett explicit
    None hade raderat ett värde en tidigare fil skrivit, eftersom
    dim_sortiment upsertas med merge på sortiment_id. Saknas fältet i filen
    utelämnas nyckeln och kolumnen förblir NULL tills någon fil bär den.

    Massaved saknar normalt ProductDestination — Vida styr destinationen per
    leverans. Det är inte ett fel och ska inte gissas.
    """
    ut: Dict[str, str] = {}
    if prod_def is None:
        return ut
    # Fälten sitter under Classified/UnclassifiedProductDefinition, men fall
    # tillbaka på prod_def för exportörer som lägger dem en nivå upp.
    inre = (find_element(prod_def, 'ClassifiedProductDefinition', ns)
            or find_element(prod_def, 'UnclassifiedProductDefinition', ns))

    def _text(tag: str) -> str:
        v = get_text(inre, tag, ns) if inre is not None else ''
        return (v or get_text(prod_def, tag, ns) or '').strip()

    grupp = _text('ProductGroupName')
    if grupp:
        ut['produktgrupp'] = grupp
    kundkod = _text('ProductInfo')
    if kundkod:
        ut['kundkod'] = kundkod

    dest = None
    if inre is not None:
        dest = find_element(inre, 'ProductDestination', ns)
    if dest is None:
        dest = find_element(prod_def, 'ProductDestination', ns)
    if dest is not None:
        namn = (get_text(dest, 'BusinessName', ns) or '').strip()
        bid = (get_text(dest, 'BusinessID', ns) or '').strip()
        if namn:
            ut['destination_namn'] = namn
        if bid:
            ut['destination_id'] = bid
    return ut


def las_apteringsfonster(prod_def, ns: str = '') -> Dict[str, Any]:
    """Maskinens apteringsfönster — både undre OCH övre gränser.

    dim_sortiment_pris bär bara undre trösklar, så det övre taket har
    härletts ur högsta prisklassens undre gräns. Det är fel. HPR-filen har
    de riktiga gränserna (verifierat mot Åbogen RP 2026, Opti5G):

        <DiameterDefinition>
          <DiameterClasses diameterClassCategory="Top">
            <DiameterClass><DiameterClassLowerLimit>123</...>
            ...
            <DiameterClassMAX>260</DiameterClassMAX>
            <DiameterUnderBark>true</DiameterUnderBark>
          </DiameterClasses>
          <DiameterMINTop>123</DiameterMINTop>
          <DiameterMAXButt>340</DiameterMAXButt>
        </DiameterDefinition>
        <LengthDefinition>
          <LengthClass><LengthClassLowerLimit>305</...>
          <LengthClassMAX>325</LengthClassMAX>
        </LengthDefinition>

    Kubb visade sig vara en FASTLÄNGDSPRODUKT: 305-325 cm. Den härledda
    modellen saknade längdtak helt och räknade fyrametersbitar som
    kubbdimension.

    Returnerar BARA nycklar som har ett värde, aldrig None — samma skäl som
    las_produktfalt: en merge-upsert med None raderar det en tidigare fil
    skrivit.
    """
    ut: Dict[str, Any] = {}
    if prod_def is None:
        return ut
    inre = (find_element(prod_def, 'ClassifiedProductDefinition', ns)
            or find_element(prod_def, 'UnclassifiedProductDefinition', ns))
    if inre is None:
        return ut

    dia_def = find_element(inre, 'DiameterDefinition', ns)
    if dia_def is not None:
        v = safe_int(get_text(dia_def, 'DiameterMINTop', ns))
        if v:
            ut['dia_min_top_mm'] = v
        v = safe_int(get_text(dia_def, 'DiameterMAXButt', ns))
        if v:
            ut['dia_max_butt_mm'] = v
        klasser = find_element(dia_def, 'DiameterClasses', ns)
        if klasser is not None:
            v = safe_int(get_text(klasser, 'DiameterClassMAX', ns))
            if v:
                ut['dia_max_mm'] = v
            ub = (get_text(klasser, 'DiameterUnderBark', ns) or '').strip().lower()
            if ub in ('true', 'false'):
                ut['dia_under_bark'] = ub == 'true'
            # Undre gränsen kan ligga som lägsta klass i stället för MINTop.
            # OBS nivån: LowerLimit sitter i DiameterClass, inte direkt i
            # DiameterClasses — find_all_elements tittar bara på barn.
            if 'dia_min_top_mm' not in ut:
                undre = [safe_int(get_text(dc, 'DiameterClassLowerLimit', ns))
                         for dc in find_all_elements(klasser, 'DiameterClass', ns)]
                undre = [x for x in undre if x]
                if undre:
                    ut['dia_min_top_mm'] = min(undre)

    langd_def = find_element(inre, 'LengthDefinition', ns)
    if langd_def is not None:
        v = safe_int(get_text(langd_def, 'LengthClassMAX', ns))
        if v:
            ut['langd_max_cm'] = v
        undre = [safe_int(get_text(lc, 'LengthClassLowerLimit', ns))
                 for lc in find_all_elements(langd_def, 'LengthClass', ns)]
        undre = [x for x in undre if x]
        if undre:
            ut['langd_min_cm'] = min(undre)
    return ut


def upsert_nyckelgrupperat(table: str, rows: List[Dict], unique_columns: List[str]) -> int:
    """upsert_data men grupperat på vilka nycklar raderna faktiskt har.

    upsert_data normaliserar en batch till UNIONEN av allas nycklar och
    skickar None för de som saknar en nyckel. Med merge-duplicates blir det
    en radering: en rad utan 'produktgrupp' nollar kolumnen för ett sortiment
    där en tidigare fil satt den.

    Samma fälla fanns redan för 'fargmarkning', som bara sätts när Color1
    finns i filen.

    Genom att gruppera på nyckel-signaturen skickas aldrig en None som betyder
    "vet ej". Rader utan fältet rör inte kolumnen alls.
    """
    if not rows:
        return 0
    grupper: Dict[frozenset, List[Dict]] = defaultdict(list)
    for r in rows:
        grupper[frozenset(r.keys())].append(r)
    sparade = 0
    for _, grupp in grupper.items():
        sparade += upsert_data(table, grupp, unique_columns)
    return sparade


def normalize_maskin_id(maskin_id: str, tillverkare: str = '') -> str:
    """Normalisera maskin-ID för konsekvent format"""
    if not maskin_id:
        return maskin_id
    
    # Om Rottne och ID är bara siffror, lägg till R
    if tillverkare and 'rottne' in tillverkare.lower():
        if maskin_id.isdigit():
            return f"R{maskin_id}"
    
    # Om ID är bara siffror och 5 tecken (Rottne-format), lägg till R
    if maskin_id.isdigit() and len(maskin_id) == 5:
        return f"R{maskin_id}"
    
    return maskin_id

def normalisera_sekundbrak(dt_str: str) -> str:
    """Sekundbråket till exakt 6 siffror ("…44.80883" → "…44.808830"; fler än 6 klipps). Python före 3.11 tolkar bara 3
    eller 6 i fromisoformat. Egen funktion så att den går att testa även på en Python som själv klarar alla längder."""
    return re.sub(r'\.(\d+)', lambda m: '.' + m.group(1)[:6].ljust(6, '0'), dt_str, count=1)


def parse_datetime(dt_str) -> Optional[datetime]:
    """Parsa datetime-sträng"""
    if not dt_str:
        return None
    try:
        dt_str = re.sub(r'[+-]\d{2}:\d{2}$', '', dt_str)
        # PostgREST klipper bort avslutande nollor i sekundbråket ("13:49:44.808830" kommer tillbaka som ".80883"), och
        # Python före 3.11 kräver exakt 3 eller 6 siffror i fromisoformat. Utan normaliseringen gav ~var tionde befintlig
        # tidsstämpel None — och då hoppade skiftsammanslagningen över sin jämförelse och den nya filen skrev över.
        dt_str = normalisera_sekundbrak(dt_str)
        return datetime.fromisoformat(dt_str)
    except:
        return None

# ============================================================
# VERKLIG TID (UTC) UR OPTI-FILERNAS KLOCKSLAG
# ============================================================
# Opti-filerna (Ponsse) skriver maskinens LOKALA klocka med offset: "2026-04-30T17:28:54+02:00". parse_datetime() klipper
# offseten och ger en naiv lokal tid — som PostgREST sedan tolkar som UTC i en timestamptz-kolumn. Resultat: lossnings_tid
# stod 2 h (sommar) eller 1 h (vinter) FÖR SEN i databasen (uppmätt mot hyttspåret 2026-10: 125 min, varav ca 5 min är
# maskinklockans drift — den rättas INTE här).
#
# parse_tid_utc() ger det verkliga ögonblicket:
#   * med offset eller Z  → offseten gäller (maskinens egen uppgift)
#   * utan offset         → lokal svensk tid (Europe/Stockholm, sommar-/vintertid enligt EU:s regel)
# Svensk tid räknas här med EU:s regel i stället för zoneinfo: Windows saknar tidszonsdatabas om inte paketet tzdata är
# installerat, och ett fast tillägg vore fel hälften av året.
#
# Datumet (fakt_lass.datum, dagsnycklar) tas fortfarande ur den LOKALA tiden via parse_datetime — en kväll efter 22:00
# ska höra till samma dag som maskinen själv räknar.

def _sista_sondag(ar: int, manad: int) -> datetime:
    sista = datetime(ar, manad, 31)   # mars och oktober har 31 dagar
    return sista - timedelta(days=(sista.weekday() + 1) % 7)


def stockholm_lokal_till_utc(lokal: datetime) -> datetime:
    """Naiv lokal svensk tid → UTC-ögonblick (tidszonsmedveten, UTC). Sommartid 01:00 UTC sista söndagen i mars till
    01:00 UTC sista söndagen i oktober. Den dubbla timmen i oktober tolkas som sommartid (första förekomsten), den
    obefintliga i mars som vintertid — samma som zoneinfo med fold=0."""
    sommar_start = _sista_sondag(lokal.year, 3).replace(hour=1)
    sommar_slut = _sista_sondag(lokal.year, 10).replace(hour=1)
    som_utc = lokal - timedelta(hours=2)
    if sommar_start <= som_utc < sommar_slut:
        return (som_utc).replace(tzinfo=timezone.utc)
    return (lokal - timedelta(hours=1)).replace(tzinfo=timezone.utc)


def parse_tid_utc(dt_str) -> Optional[datetime]:
    """Opti-tidsstämpel → verkligt UTC-ögonblick (se blocket ovan). None om tomt eller otolkbart."""
    if not dt_str:
        return None
    try:
        dt_str = str(dt_str).strip()
        m = re.search(r'(Z|[+-]\d{2}:?\d{2})$', dt_str)
        rest = dt_str[:m.start()] if m else dt_str
        dt = datetime.fromisoformat(normalisera_sekundbrak(rest))
        if dt.tzinfo is not None:
            return dt.astimezone(timezone.utc)
        if m is None:
            return stockholm_lokal_till_utc(dt)
        tz = m.group(1)
        if tz == 'Z':
            return dt.replace(tzinfo=timezone.utc)
        tz = tz.replace(':', '')
        sek = (int(tz[1:3]) * 3600 + int(tz[3:5]) * 60) * (1 if tz[0] == '+' else -1)
        return (dt - timedelta(seconds=sek)).replace(tzinfo=timezone.utc)
    except Exception:
        return None


# ============================================================
# OPTI-TIDER I DATABASEN — väggklocka internt, verkligt UTC i databasen
# ============================================================
# Importen räknar internt med NAIV SVENSK VÄGGKLOCKA (parse_datetime): datum, HH:MM, jämförelser och kuvert-sammanslagningen
# bygger på den och rörs inte. I GRÄNSEN mot databasen konverteras: det som skrivs är det verkliga ögonblicket, det som
# läses tillbaka görs om till väggklocka igen. Kolumnen `tid_ar_utc` på varje rad säger vilken konvention raden har
# (true = verkligt UTC, false = äldre rad där väggklockan lagrats som UTC) — se supabase/migrations/…_opti_tider_utc_1_schema.sql.
#
# Tabeller där tiden ingår i den unika nyckeln (fakt_produktion.monitoring_start, fakt_kalibrering_historik.datum) står
# MEDVETET utanför: ändrad konvention där ger dubbletter när gammal och ny import blandas, och ingen läsare behöver dem.
# dim_objekt.start_date/end_date är en NAIV kolumn (utan tidszon) och är lokal tid redan.
OPTI_TIDSKOLUMNER = {
    'fakt_skift': ('inloggning_tid', 'utloggning_tid', 'maskin_inloggning_tid'),
    'detalj_stam': ('tidpunkt',),
    'detalj_gps_spar': ('tidpunkt',),
    'detalj_kontroll_stock': ('machine_measurement_date', 'operator_measurement_date', 'harvest_date'),
    'hpr_filer': ('fil_datum',),
}


def utc_till_stockholm_lokal(dt_utc: datetime) -> datetime:
    """Verkligt UTC-ögonblick → naiv svensk väggklocka (omvänd mot stockholm_lokal_till_utc)."""
    if dt_utc.tzinfo is not None:
        dt_utc = dt_utc.astimezone(timezone.utc).replace(tzinfo=None)
    sommar_start = _sista_sondag(dt_utc.year, 3).replace(hour=1)
    sommar_slut = _sista_sondag(dt_utc.year, 10).replace(hour=1)
    return dt_utc + timedelta(hours=2 if sommar_start <= dt_utc < sommar_slut else 1)


def db_tid_till_lokal(varde, ar_utc=False) -> Optional[datetime]:
    """En tid ur databasen (sträng från PostgREST eller datetime) → naiv svensk väggklocka. `ar_utc` är radens tid_ar_utc:
    true = verkligt UTC (omräknas), false/saknas = äldre rad där väggklockan ligger som UTC (tas som den är). None om tomt
    eller otolkbart — den som anropar avgör vad det betyder (aldrig en påhittad tid)."""
    if varde is None or varde == '':
        return None
    try:
        if isinstance(varde, datetime):
            dt = varde
        else:
            txt = str(varde).strip().replace(' ', 'T', 1)
            m = re.search(r'(Z|[+-]\d{2}(?::?\d{2})?)$', txt)
            rest = txt[:m.start()] if m else txt
            dt = datetime.fromisoformat(normalisera_sekundbrak(rest))
            if m and m.group(1) != 'Z':
                tz = m.group(1).replace(':', '')
                sek = (int(tz[1:3]) * 3600 + (int(tz[3:5]) * 60 if len(tz) >= 5 else 0)) * (1 if tz[0] == '+' else -1)
                dt = dt - timedelta(seconds=sek)
            dt = dt.replace(tzinfo=timezone.utc)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        dt = dt.astimezone(timezone.utc)
        return utc_till_stockholm_lokal(dt) if ar_utc else dt.replace(tzinfo=None)
    except Exception:
        return None


def lokal_tid_till_db_iso(lokal: datetime, ar_utc: bool) -> str:
    """Naiv väggklocka → det som ska skrivas i en rad med den konventionen (se db_tid_till_lokal)."""
    return stockholm_lokal_till_utc(lokal).isoformat() if ar_utc else lokal.isoformat()


def konvertera_opti_tider(table: str, data: List[Dict]) -> List[Dict]:
    """Rader till en tabell med Opti-tider: väggklockan blir verkligt UTC och raden märks tid_ar_utc = true. Ger NYA
    dictar — anroparens rader rörs inte. En tid som redan är tidszonsmedveten (datetime med tzinfo) görs bara till UTC."""
    kolumner = OPTI_TIDSKOLUMNER.get(table)
    if not kolumner or not data:
        return data
    ut = []
    for row in data:
        ny = dict(row)
        for k in kolumner:
            v = ny.get(k)
            if isinstance(v, datetime):
                ny[k] = (v.astimezone(timezone.utc) if v.tzinfo is not None else stockholm_lokal_till_utc(v)).isoformat()
            elif isinstance(v, str) and v.strip():
                # En sträng är antingen redan ett absolut ögonblick (har offset/Z) eller naiv väggklocka. Raden märks true,
                # så en naiv sträng MÅSTE konverteras här — annars vore flaggan en osanning.
                d = parse_tid_utc(v)   # med offset/Z: absolut; utan: svensk väggklocka → UTC (se parse_tid_utc)
                if d is None:
                    raise ValueError(f"{table}.{k}: otolkbar tid {v!r}")
                ny[k] = d.isoformat()
        ny['tid_ar_utc'] = True
        ut.append(ny)
    return ut


# ============================================================
# SYNTETISKA SKIFT (Rottne) — slutar när nästa förare loggar in
# ============================================================
# Rottne saknar OperatorShiftDefinition: parsern bygger syntetiska skift (shift_key "SYN_<datum>_<operator>") av WorkTime
# och fyller utloggningen ut till filens ReportEndTime. Förr gällde fyllnaden ALLA förare den dagen — R64428 2026-10-07 fick
# Oskar (slutade 16:50) och Martin (16:50-20:50) exakt samma utloggning 20:50:51.132817, och Oskars arbetsdag blev
# 06:59-20:50. Dessutom slår kuvert-sammanslagningen ihop utloggning med GREATEST, så ett för långt slut kunde aldrig
# krympa igen.
#
# Regeln (Martin 2026-10-08): ett SYNTETISKT pass slutar när en ANNAN förare loggar in på samma maskin medan passet är
# öppet. Äkta skift (Ponsse, ShifKey) rörs ALDRIG — där är utloggningen maskinens egen uppgift, inte en gissning.
# Samma regel finns i /api/mom-import (lib/skiftKapning.ts) som skydd — håll dem i synk.
# Testas i scripts/test_skift_overlapp.py.

def arsyntetiskt_skift(rad: Dict) -> bool:
    return str(rad.get('shift_key') or '').startswith('SYN_')


def kapa_syntetiska_skift(rader: List[Dict]) -> List[Dict]:
    """Kapa varje syntetiskt pass till den inloggning en annan förare gör på samma maskin och dag medan passet är
    öppet (strikt efter passets egen inloggning, strikt före dess utloggning). langd_sek räknas om (int(), som resten
    av importen). Ren: indatan ändras inte, ett redan kapat pass kapas inte igen."""
    grupper = defaultdict(list)
    for r in rader:
        grupper[(r.get('maskin_id'), str(r.get('datum')))].append(r)
    ut = []
    for r in rader:
        inn, slut = r.get('inloggning_tid'), r.get('utloggning_tid')
        if not arsyntetiskt_skift(r) or not inn or not slut:
            ut.append(r)
            continue
        kap = None
        for o in grupper[(r.get('maskin_id'), str(r.get('datum')))]:
            if o.get('operator_id') == r.get('operator_id'):
                continue
            oin = o.get('inloggning_tid')
            if oin and inn < oin < slut and (kap is None or oin < kap):
                kap = oin
        if kap is None:
            ut.append(r)
            continue
        ny = dict(r)
        ny['utloggning_tid'] = kap
        ny['langd_sek'] = int((kap - inn).total_seconds())
        ut.append(ny)
    return ut


def bygg_syntetiska_skift(op_dag_times, report_end_dt, maskin_id: str, filnamn: str, maskin_login) -> List[Dict]:
    """Bygg syntetiska skift ur WorkTime-poster: {(operator_id, datum): [(start_dt, duration_sek), ...]}.

    Sluttid = senaste postens start + dess duration. ReportEndTime = rapportens sanna slut = den SISTA förarens
    utloggning: den fyller bara ut för den förare som slutar sist den maskindagen (inte alla), och bara för filens
    sista dag. OBS: ReportStartTime används ALDRIG — den är KUMULATIV (arkivets början), inte dagens start. max()-
    semantiken: förlänger aldrig bakåt, kortar aldrig. Slutligen kapas pass som överlappar en annan förares inloggning."""
    per_op = {}
    for (op_id, datum), entries in op_dag_times.items():
        if not entries:
            continue
        latest_entry = max(entries, key=lambda e: e[0])
        per_op[(op_id, datum)] = {
            'earliest': min(e[0] for e in entries),
            'latest_end': latest_entry[0] + timedelta(seconds=latest_entry[1]),
            'total_sek': sum(e[1] for e in entries),
        }
    sista_slut = {}
    for (op_id, datum), v in per_op.items():
        if datum not in sista_slut or v['latest_end'] > sista_slut[datum]:
            sista_slut[datum] = v['latest_end']

    skift = []
    for (op_id, datum), v in per_op.items():
        utloggning = v['latest_end']
        if (report_end_dt and report_end_dt.date() == datum and report_end_dt > v['latest_end']
                and v['latest_end'] == sista_slut[datum]):
            utloggning = report_end_dt
        skift.append({
            'datum': datum,
            'maskin_id': maskin_id,
            'operator_id': op_id,
            'inloggning_tid': v['earliest'],
            'maskin_inloggning_tid': maskin_login.get((op_id, datum)),
            'utloggning_tid': utloggning,
            'langd_sek': v['total_sek'],
            'gps_lat': None,
            'gps_long': None,
            'logout_lat': None,
            'logout_lon': None,
            'filnamn': filnamn,
            # Rottne saknar ShifKey — deterministisk nyckel per (dag, operator) så timvisa snapshot-filer
            # upsert:ar samma rad i stället för att stapla dubbletter
            'shift_key': f"SYN_{datum}_{op_id}",
        })
    return kapa_syntetiska_skift(skift)


def kapa_syntetiska_skift_i_db(maskin_id: str, datum) -> int:
    """Efter upserten: kapa maskindagens syntetiska pass i DATABASEN (GREATEST-sammanslagningen krymper inget av sig
    själv). Läser ALLA dagens skift på maskinen, PATCH:ar bara de pass som ändras. Best effort — ett fel loggas och
    stoppar aldrig importen (/api/mom-import kapar samma sak för arbetsdagen). Returnerar antal ändrade rader."""
    try:
        resp = requests.get(
            f"{SUPABASE_URL}/rest/v1/fakt_skift",
            params={'maskin_id': f"eq.{maskin_id}", 'datum': f"eq.{datum}",
                    'select': 'id,maskin_id,datum,operator_id,shift_key,inloggning_tid,utloggning_tid,langd_sek,tid_ar_utc'},
            headers=SUPABASE_HEADERS, timeout=30)
        if not resp.ok:
            logger.warning(f"  Skiftkapning: kunde inte läsa fakt_skift {maskin_id} {datum} ({resp.status_code})")
            return 0
        lasta = resp.json()
    except Exception as e:
        logger.warning(f"  Skiftkapning: kunde inte läsa fakt_skift {maskin_id} {datum} ({e})")
        return 0
    rader = []
    for r in lasta:
        p = dict(r)
        p['inloggning_tid'] = db_tid_till_lokal(r.get('inloggning_tid'), r.get('tid_ar_utc'))
        p['utloggning_tid'] = db_tid_till_lokal(r.get('utloggning_tid'), r.get('tid_ar_utc'))
        rader.append(p)
    n = 0
    for orig, ny in zip(rader, kapa_syntetiska_skift(rader)):
        if ny is orig or ny['utloggning_tid'] == orig['utloggning_tid']:
            continue
        try:
            pr = requests.patch(
                f"{SUPABASE_URL}/rest/v1/fakt_skift?id=eq.{orig['id']}",
                headers=SUPABASE_HEADERS,
                # skrivs i RADENS konvention — de andra tiderna på raden rörs inte, så flaggan får inte ändras
                data=json.dumps({'utloggning_tid': lokal_tid_till_db_iso(ny['utloggning_tid'], bool(orig.get('tid_ar_utc'))),
                                 'langd_sek': ny['langd_sek']}),
                timeout=30)
            if pr.status_code in (200, 204):
                n += 1
                logger.info(
                    f"  Skiftkapning: {maskin_id} {datum} {orig.get('operator_id')} slutar nu "
                    f"{ny['utloggning_tid'].strftime('%H:%M:%S')} (var {orig['utloggning_tid'].strftime('%H:%M:%S')}) "
                    f"— nästa förare loggade in då")
            else:
                logger.warning(f"  Skiftkapning: PATCH fakt_skift id={orig['id']} gav {pr.status_code}")
        except Exception as e:
            logger.warning(f"  Skiftkapning: PATCH fakt_skift id={orig['id']} misslyckades ({e})")
    return n


# ============================================================
# SKIFT-KUVERT — ett befintligt pass kan bara UTÖKAS av en ny fil
# ============================================================
# R64428 2026-10-12 (Oskar): passet 07:04–15:14 blev 13:49–14:52 när Sandåsen-filen (exporterad 2026-10-14) importerades.
# Den filen bär bara Sandåsens del av dagen. Sammanslagningen "inloggning = min, utloggning = max" finns sedan juli, men var
# BEST EFFORT: kunde den befintliga raden inte läsas (timeout, 5xx, ett sekundbråk Python <3.11 inte tolkar) blev den tyst
# ingen sammanslagning alls — och upserten skrev sedan filens egna tider rakt över. Arbetsdagen blev 45 min i stället för
# 471, och ingenting i loggen sa något.
#
# Regeln nu: kan den befintliga raden inte LÄSAS skrivs raden INTE — ett mätt pass skrivs aldrig över på gissning. Felet
# loggas och rapporteras till import_fel (syns i datahälsan); omimport av filen rättar det. Testas i
# scripts/test_skift_kuvert.py. Databasens trigger (migration 20261014122108) är andra spärren.
SKIFT_LAS_FORSOK = 3
SKIFT_LAS_PAUS_SEK = 1.0


def rast_min_fran_sek(sek) -> int:
    """Rastminuter ur sekunder: närmaste hela minut, halv minut uppåt (1139 s = 18,98 min -> 19).

    EN regel med appen (lib/rastMin.ts); båda testas mot lib/__fixtures__/rast_avrundning.json (scripts/test_rast_min.py).
    Förut trunkerade importen (1139 s blev 18) medan /api/mom-import avrundade (19) - samma dag kunde få olika
    rast beroende på vem som skrev raden. Pythons round() duger inte: den avrundar 18,5 till 18 (jämna tal).
    Saknat eller ogiltigt värde är 0.
    """
    try:
        s = float(sek)
    except (TypeError, ValueError):
        return 0
    if not (s > 0) or s == float('inf'):
        return 0
    return int((s + 30) // 60)


def sla_ihop_skift_kuvert(rad: Dict, befintlig: Optional[Dict]) -> Dict:
    """Pass kan bara utökas: tidigaste inloggning, senaste utloggning, tidigaste maskininloggning. `befintlig` är raden i
    databasen med tidsfälten redan tolkade (datetime) eller None när passet inte finns än. Ren: `rad` ändras inte.
    langd_sek = spännet (som importen alltid räknat det)."""
    ny = dict(rad)
    if befintlig:
        b_in, b_ut = befintlig.get('inloggning_tid'), befintlig.get('utloggning_tid')
        b_mask = befintlig.get('maskin_inloggning_tid')
        if b_in and (not ny.get('inloggning_tid') or b_in < ny['inloggning_tid']):
            ny['inloggning_tid'] = b_in
        if b_ut and (not ny.get('utloggning_tid') or b_ut > ny['utloggning_tid']):
            ny['utloggning_tid'] = b_ut
        if b_mask and (not ny.get('maskin_inloggning_tid') or b_mask < ny['maskin_inloggning_tid']):
            ny['maskin_inloggning_tid'] = b_mask
    if ny.get('inloggning_tid') and ny.get('utloggning_tid'):
        ny['langd_sek'] = int((ny['utloggning_tid'] - ny['inloggning_tid']).total_seconds())
    return ny


def hamta_befintligt_skift(rad: Dict):
    """Läs passets befintliga rad (nyckel maskin, datum, shift_key). Returnerar ('ok', None) = passet finns inte,
    ('ok', {tolkade tider}) = finns, ('fel', orsak) = kunde inte läsas eller tolkas. Försöker SKIFT_LAS_FORSOK gånger."""
    orsak = 'okänt fel'
    for forsok in range(SKIFT_LAS_FORSOK):
        if forsok:
            time.sleep(SKIFT_LAS_PAUS_SEK * forsok)
        try:
            resp = requests.get(
                f"{SUPABASE_URL}/rest/v1/fakt_skift",
                params={'maskin_id': f"eq.{rad['maskin_id']}",
                        'datum': f"eq.{rad['datum']}",
                        'shift_key': f"eq.{rad['shift_key']}",
                        'select': 'inloggning_tid,utloggning_tid,maskin_inloggning_tid,tid_ar_utc'},
                headers=SUPABASE_HEADERS, timeout=30)
            if not resp.ok:
                orsak = f"HTTP {resp.status_code}"
                continue
            rader = resp.json()
        except Exception as e:
            orsak = f"{type(e).__name__}: {e}"
            continue
        if not rader:
            return 'ok', None
        r = rader[0]
        tolkad = {k: db_tid_till_lokal(r.get(k), r.get('tid_ar_utc')) for k in ('inloggning_tid', 'utloggning_tid', 'maskin_inloggning_tid')}
        # En tid som FINNS i databasen men inte går att tolka får aldrig tolkas som "saknas".
        for k, v in tolkad.items():
            if r.get(k) and v is None:
                return 'fel', f"{k} '{r.get(k)}' kunde inte tolkas"
        return 'ok', tolkad
    return 'fel', orsak


# ============================================================
# FAKT_TID — SAMMANSLAGNING AV SEGMENT ÖVER EXPORTVERSIONER
# Modulnivå så att omräkningsskriptet (scripts/omrakna_fakt_tid_delat_segment.py)
# använder EXAKT samma regel som importen — en sanning, aldrig en kopia.
# ============================================================

TID_FIELDS = ['processing_sek', 'terrain_sek', 'other_work_sek',
              'maintenance_sek', 'disturbance_sek', 'rast_sek',
              'avbrott_sek', 'kort_stopp_sek', 'bransle_liter',
              'engine_time_sek', 'korstracka_m',
              'terrain_korstracka_m', 'terrain_bransle_liter']


def fil_recency(namn_eller_path) -> float:
    """Exportversionens ålder: maskinens _YYYYMMDDHHMMSS i filnamnet, annars
    Behandlade-suffixet _YYYYMMDD_HHMMSS (sätts vid namnkrock), annars mtime,
    annars 0. OBS: suffix och mtime är olika klockor — en suffixlös basfil vars
    mtime bumpas i efterhand (OneDrive-omsynk) kan tillfälligt rankas före
    senare suffixade versioner; byten loggas alltid och nästa export rättar."""
    bas = os.path.basename(namn_eller_path)
    m14 = re.search(r'_(\d{14})(?=\.|_|$)', bas)
    if m14:
        try:
            return datetime.strptime(m14.group(1), '%Y%m%d%H%M%S').timestamp()
        except ValueError:
            pass
    m = re.findall(r'_(\d{8})_(\d{6})', bas)
    if m:
        try:
            return datetime.strptime(m[-1][0] + m[-1][1], '%Y%m%d%H%M%S').timestamp()
        except ValueError:
            pass
    try:
        return os.path.getmtime(namn_eller_path)
    except OSError:
        return 0.0


def tid_vikt(entry: Dict) -> int:
    """Segmentets hela duration oavsett klass (RUN/DOWN/UNUT) — P+T räcker inte:
    DOWN-/rast-varianter har P+T = 0."""
    return sum((entry.get(f) or 0) for f in (
        'processing_sek', 'terrain_sek', 'other_work_sek',
        'maintenance_sek', 'disturbance_sek', 'rast_sek', 'avbrott_sek'))


def samla_tid_variant(varianter: Dict, ek, entry: Dict, recency: float) -> None:
    """Samla en variant av segmentet (identitet = (start_time, maskin)). ek är
    importens 4-tupel (start_time, maskin, objekt, operator)."""
    ident = (ek[0], ek[1])
    varianter.setdefault(ident, []).append((tid_vikt(entry), recency, entry, ek[2], ek[3]))


def avgor_tid_vinnare(varianter: Dict):
    """Per identitet (start_time, maskin) över ALLA exportversioner:

      VÄRDE       = varianten med STÖRST vikt (tie → högst recency). Ponsse
                    exporterar ibland samma starttid med olika durationer; en
                    senare, kortare variant får inte klubba den mest kompletta
                    (#40-skyddet, PONS 2026-03-17: fem varianter 4987–13015 s).
                    UTOM vid DELAT SEGMENT (2026-10-01): de timvisa exporterna
                    skriver ett pågående segment med full längd, nästa export har
                    delat det (kortare + nytt segment som börjar inuti spannet).
                    Då vinner den senare (kortare) — annars räknas överlappet
                    dubbelt (+6–13 min/dag, 3,7 h Scorpion / 4,2 h Rottne sedan
                    aug 2026; verifierat 11/11 dagar mot Ponsses Skift-PDF).
      ATTRIBUTION = versionen med högst recency (tie → störst vikt) äger
                    (objekt, operator) — senaste exportversionens bokföring gäller.

    Returnerar (merged_entries, merged_attr, delade) där
    merged_entries[ident] = entry, merged_attr[ident] = (recency, objekt, operator, vikt)."""
    merged_entries, merged_attr = {}, {}
    starter_per_maskin: Dict[str, List[datetime]] = {}
    for (start_str, maskin) in varianter:
        dt = parse_datetime(start_str)
        if dt:
            starter_per_maskin.setdefault(maskin, []).append(dt)
    delade = 0
    for ident, lista in varianter.items():
        start_str, maskin = ident
        storst = max(lista, key=lambda v: (v[0], v[1]))
        senaste = max(lista, key=lambda v: (v[1], v[0]))
        vinnare = storst
        if senaste is not storst and senaste[0] < storst[0]:
            t0 = parse_datetime(start_str)
            if t0 is not None:
                t1 = t0 + timedelta(seconds=storst[0])
                if any(t0 < s < t1 for s in starter_per_maskin.get(maskin, [])):
                    vinnare = senaste
                    delade += 1
                    logger.info(f"  Delat segment {start_str} ({maskin}): {storst[0]} s -> {senaste[0]} s "
                                f"— senare export delade det, kortare varianten vinner")
        merged_entries[ident] = vinnare[2]
        attr = senaste
        andra = {(v[3], v[4]) for v in lista} - {(attr[3], attr[4])}
        if andra:
            logger.info(f"  Attribution för segment {start_str} ({maskin}): {sorted(andra)} -> "
                        f"({attr[3]}, {attr[4]}) — senaste exportversion vinner")
        merged_attr[ident] = (attr[1], attr[3], attr[4], attr[0])
    if delade:
        logger.info(f"  Delade segment: {delade} (kortare senare variant vann)")
    return merged_entries, merged_attr, delade


def bygg_fakt_tid_rader(merged_entries: Dict, merged_attr: Dict, filnamn: str,
                        dates_by_maskin: Optional[Dict[str, set]] = None) -> List[Dict]:
    """Aggregera vinnande segment per (datum, maskin, objekt, operator) till
    fakt_tid-rader — attributionen ur merged_attr, tomgång härledd.
    dates_by_maskin begränsar till berörda dagar.

    INGEN FALLBACK. P = T = 0 med motortid > 0 är ÄRLIG data: motorn gick
    utan arbete (lastning på trailer, rast med motorn på). Fallbacken
    "processing = 88 % av motortiden" (2026-04-07 → 2026-10-01) hittade på
    15 h arbete på 68 flyttdagar. Saknas mätningen skrivs noll; datahälsan
    visar dagen under "Motortid utan arbetstid"."""
    agg = defaultdict(lambda: {**{f: 0 for f in TID_FIELDS}, 'other_work_kategorier': {}})
    for ident, entry in merged_entries.items():
        _, maskin = ident
        _, objekt, operator, _ = merged_attr[ident]
        datum = str(entry.get('datum') or '')
        if not datum:
            continue
        if dates_by_maskin is not None and datum not in dates_by_maskin.get(maskin, ()):
            continue
        dag_key = (datum, maskin, objekt, operator)
        for f in TID_FIELDS:
            agg[dag_key][f] += (entry.get(f) or 0)
        okat = agg[dag_key]['other_work_kategorier']
        for k, v in (entry.get('other_work_kategorier') or {}).items():
            okat[k] = okat.get(k, 0) + v
    rows = []
    for dag_key, values in agg.items():
        datum, maskin, objekt, operator = dag_key
        runtime = values['processing_sek'] + values['terrain_sek'] + values['other_work_sek']
        g0 = runtime - values['kort_stopp_sek']
        tomgang = max(0, values['engine_time_sek'] - g0)
        rows.append({
            'datum': datum, 'maskin_id': maskin, 'operator_id': operator, 'objekt_id': objekt,
            **values, 'tomgang_sek': tomgang, 'filnamn': filnamn,
        })
        if runtime == 0 and values['engine_time_sek'] > 0:
            logger.info(f"  Motortid utan arbetstid: {maskin} {datum} obj={objekt} "
                        f"(engine={values['engine_time_sek']}s, ingen RUN-kategori — skrivs som noll)")
    return rows


# ─── fakt_avbrott: senaste exportversion vinner per starttid ────────────────
# SAMMA FAMILJ SOM DELAT SEGMENT (#630): de timvisa exporterna visar ett
# pågående stopp i olika skepnad i olika filer. Så länge stoppet pågår skriver
# Ponsse OtherMachineDownTime "Default" (Rottne: "Other") — föraren väljer orsak
# först när stoppet avslutas, och nästa fil bär samma starttid med slutlig
# kategori och full längd (eller som rast/arbete, utan avbrottsrad alls).
# fakt_avbrott:s nyckel (maskin, datum, klockslag, kategori_kod) + ignore-
# duplicates lät ögonblicksbilden stå kvar bredvid slutversionen: Scorpion 27
# rader / 18,0 h "Default", Rottne 27 / 11,8 h "Other" sedan aug 2026, varav
# 3,7 + 4,1 h i själva verket raster (dubbelräknade mot rast_sek).
# Regeln: per (maskin, datum, klockslag) gäller SENASTE exportversionens
# kategori; är segmentet inte längre ett avbrott finns ingen rad. Delas med
# scripts/omrakna_fakt_avbrott_ogonblicksbilder.py — EN implementation.

def avbrott_vinnare_ur_fil(data: Dict) -> Dict:
    """Slutversionen av varje segment i EN exportfil:
    {(maskin, 'YYYY-MM-DD', 'HH:MM:SS'): kategori_kod | None}.
    None = segmentet är arbete eller rast i den här filen → ingen avbrottsrad ska finnas."""
    vinnare: Dict = {}
    for ek in (data.get('tid_entries') or {}):
        if len(ek) != 4:
            continue
        dt = parse_datetime(ek[0])
        if dt is None:
            continue
        vinnare[(ek[1], dt.date().isoformat(), dt.strftime('%H:%M:%S'))] = None
    for a in (data.get('avbrott') or []):
        if a.get('datum') is None or a.get('klockslag') is None:
            continue
        vinnare[(a['maskin_id'], str(a['datum']), str(a['klockslag'])[:8])] = a.get('kategori_kod')
    return vinnare


def avbrott_att_radera(befintliga: List[Dict], vinnare: Dict, fil_rec: Optional[float] = None) -> List[Dict]:
    """Rader i fakt_avbrott som är ÖGONBLICKSBILDER: samma (maskin, datum, klockslag)
    som ett segment i vinnare men annan kategori, eller segmentet är inte längre ett
    avbrott (None). fil_rec: rader ur en NYARE exportversion (rad.filnamn) rörs inte,
    så en omimport av en gammal fil inte kan klubba slutversionen."""
    ut = []
    for r in befintliga:
        key = (r.get('maskin_id'), str(r.get('datum')), str(r.get('klockslag') or '')[:8])
        if key not in vinnare:
            continue
        slutlig = vinnare[key]
        if slutlig is not None and slutlig == r.get('kategori_kod'):
            continue
        if fil_rec is not None and fil_recency(r.get('filnamn') or '') > fil_rec:
            continue
        ut.append(r)
    return ut


def hamta_avbrott_rader(maskin: str, datum_lista: List[str]) -> List[Dict]:
    """Befintliga fakt_avbrott-rader för en maskin och ett antal datum (chunkat)."""
    rader: List[Dict] = []
    datum_lista = sorted({str(d) for d in datum_lista if d})
    for i in range(0, len(datum_lista), 50):
        chunk = ','.join(datum_lista[i:i + 50])
        r = requests.get(
            f"{SUPABASE_URL}/rest/v1/fakt_avbrott?maskin_id=eq.{maskin}&datum=in.({chunk})"
            f"&select=id,maskin_id,datum,klockslag,kategori_kod,langd_sek,filnamn&limit=5000",
            headers=SUPABASE_HEADERS, timeout=60)
        r.raise_for_status()
        rader.extend(r.json())
    return rader


def radera_avbrott_rader(rader: List[Dict]) -> int:
    """DELETE på id, chunkat. Returnerar antal raderade (verifierat: svaret räknas)."""
    raderade = 0
    ids = [r['id'] for r in rader if r.get('id') is not None]
    for i in range(0, len(ids), 100):
        chunk = ','.join(str(x) for x in ids[i:i + 100])
        r = requests.delete(f"{SUPABASE_URL}/rest/v1/fakt_avbrott?id=in.({chunk})",
                            headers={**SUPABASE_HEADERS, 'Prefer': 'return=representation'}, timeout=60)
        r.raise_for_status()
        raderade += len(r.json())
    return raderade


def get_file_hash(filepath: str) -> str:
    """Beräkna MD5-hash för fil"""
    hash_md5 = hashlib.md5()
    with open(filepath, "rb") as f:
        for chunk in iter(lambda: f.read(4096), b""):
            hash_md5.update(chunk)
    return hash_md5.hexdigest()


# ============================================================
# INNEHÅLLS-HASH för kalibreringskontroller
# ------------------------------------------------------------
# Samma HQC-mätning exporteras som flera filer med olika tidsstämpel i
# namnet. Unikhet får därför avgöras på INNEHÅLL, inte filnamn. Hashen
# beräknas över maskin- OCH operatörsvärden per stock (så en omklavning av
# samma maskinmätta stam räknas som en ny kontroll).
#
# Måste bli IDENTISK oavsett om den räknas ur parserns dict (naiv datetime,
# heltal) eller ur DB-rader (aware ISO-sträng, JSON-tal). Därför normaliseras:
#   • datum → UTC-epoch-sekunder (parsern strippar tz → naiv = UTC).
#   • tal   → kanonisk form ("442" == "442.0").
def _hash_epoch(v):
    """Datum/tidsvärde → UTC-epoch-sekunder som str (eller '' för tomt)."""
    if v is None or v == '':
        return ''
    if isinstance(v, str):
        try:
            v = datetime.fromisoformat(v)
        except Exception:
            return v
    if isinstance(v, datetime):
        if v.tzinfo is None:
            v = v.replace(tzinfo=timezone.utc)  # naiv (parsern) tolkas som UTC
        return str(int(v.astimezone(timezone.utc).timestamp()))
    return str(v)


def _hash_num(v):
    """Tal → kanonisk sträng (heltal utan decimal, '' för None)."""
    if v is None:
        return ''
    try:
        f = float(v)
        return str(int(f)) if f == int(f) else repr(f)
    except (TypeError, ValueError):
        return str(v)


def kontroll_innehalls_hash(stockar):
    """sha1 över sorterade per-stock-tuplar. None om inga stockar (tom kontroll)."""
    rows = sorted(
        '|'.join([
            _hash_num(s.get('stam_nummer')), _hash_num(s.get('stock_nummer')),
            _hash_epoch(s.get('machine_measurement_date')),
            _hash_epoch(s.get('operator_measurement_date')),
            _hash_num(s.get('maskin_langd_cm')), _hash_num(s.get('maskin_toppdia_mm')),
            _hash_num(s.get('operator_langd_cm')), _hash_num(s.get('operator_toppdia_mm')),
            _hash_num(s.get('stem_dbh_mm')),
        ])
        for s in stockar
    )
    if not rows:
        return None
    return hashlib.sha1('\n'.join(rows).encode()).hexdigest()

# ============================================================
# MOM-PARSER
# ============================================================

def parse_mom_file(filepath: str) -> Dict[str, Any]:
    """Parsa MOM-fil (Machine Operational Monitoring)"""
    
    tree = ET.parse(filepath)
    root = tree.getroot()
    ns = get_namespace(root)
    filnamn = os.path.basename(filepath)
    
    data = {
        'maskin': {},
        'operatorer': [],
        'objekt': [],
        'tradslag': [],
        'tid': [],
        'produktion': [],
        'skift': [],
        'avbrott': [],
        'maskin_service': [],
        'gps_spar': [],
        'filnamn': filnamn,
        'filtyp': 'MOM'
    }
    obj_key_map = {}  # {obj_key: objekt_id} för uppslaging i WorkTime-sektioner
    
    machine = find_element(root, 'Machine', ns)
    if machine is None:
        logger.warning(f"  Kunde inte hitta Machine-element i {filnamn}")
        return data
    
    # === MASKINDATA ===
    maskin_id = get_text(machine, 'BaseMachineManufacturerID', ns)
    if not maskin_id:
        maskin_id = get_text(machine, 'MachineKey', ns)
    
    model_elem = find_element(machine, 'MachineBaseModel', ns)
    head_elem = find_element(machine, 'MachineHeadModel', ns)
    
    # Ägare
    owner = find_element(machine, 'MachineOwner', ns)
    agare = ''
    if owner is not None:
        agare = get_text(owner, 'BusinessName', ns)
    
    # maskin_typ för MOM: läs från XML-metadata (machineCategory-attribut)
    mom_maskin_typ = get_attr(machine, 'machineCategory')
    if not mom_maskin_typ:
        mom_maskin_typ = 'Okänd'
        logger.warning(f"  ⚠ Kunde inte avgöra maskin_typ för {maskin_id} — sätts till 'Okänd', uppdatera manuellt i dim_maskin")
    data['maskin'] = {
        'maskin_id': maskin_id,
        'tillverkare': get_text(machine, 'MachineBaseManufacturer', ns),
        'modell': get_text(machine, 'MachineBaseModel', ns),
        'modell_ar': get_attr(model_elem, 'baseModelYear'),
        'aggregat_tillverkare': get_text(machine, 'MachineHeadManufacturer', ns),
        'aggregat': get_text(machine, 'MachineHeadModel', ns),
        'aggregat_ar': get_attr(head_elem, 'headModelYear'),
        'maskin_typ': mom_maskin_typ,
        'chassi': maskin_id,
        'agare': agare
    }
    
    # Normalisera maskin-ID (Rottne får R framför)
    maskin_id = normalize_maskin_id(maskin_id, data['maskin']['tillverkare'])
    data['maskin']['maskin_id'] = maskin_id
    data['maskin']['chassi'] = maskin_id
    
    logger.info(f"  Maskin: {maskin_id} ({data['maskin']['tillverkare']} {data['maskin']['modell']})")
    
    # === OPERATÖRER ===
    for op_def in find_all_elements(machine, 'OperatorDefinition', ns):
        op_key = get_text(op_def, 'OperatorKey', ns)
        contact = find_element(op_def, 'ContactInformation', ns)

        namn = ''
        email = ''
        if contact is not None:
            fname = get_text(contact, 'FirstName', ns)
            lname = get_text(contact, 'LastName', ns)
            candidate = f"{fname} {lname}".strip()
            # Skip UUID-like names (Rottne sometimes puts UUIDs instead of real names)
            if candidate and not _UUID_RE.match(candidate):
                namn = candidate
            email = (get_text(contact, 'Email', ns) or '').strip()
        if not namn:
            candidate = get_text(op_def, 'OperatorUserID', ns)
            if candidate and not _UUID_RE.match(candidate):
                namn = candidate
        if not namn:
            namn = f"Operatör {op_key}"

        if op_key:
            op_id = resolve_operator_id(maskin_id, op_key, email, namn)
            entry = {
                'operator_id': op_id,
                'operator_key': op_key,
                'operator_namn': namn,
                'maskin_id': maskin_id,
            }
            if email:
                entry['email'] = email
            data['operatorer'].append(entry)

    # === PER-FIL OPERATORKEY-KARTA ===
    # OperatorKey är FIL-LOKAL: maskinen skapar ny MOM-fil vid objektbyte och
    # numrerar om — första föraren i den nya filen får key 1, oavsett vem det är.
    # Identiteten ligger i ContactInformation (e-post) som resolve_operator_id
    # normaliserar till kanoniskt operator_id. ALLA radtyper måste gå via denna
    # karta — rå f"{maskin_id}_{op_key}" som identitet var rotorsaken till att
    # ~92h attribuerades på fel förare (jun/jul 2026).
    op_id_by_key = {o['operator_key']: o['operator_id'] for o in data['operatorer']}

    def op_id_for_key(op_key: str, kontext: str):
        """Kanoniskt operator_id för en fil-lokal OperatorKey.

        INGEN tyst rå-fallback: saknas OperatorDefinition för nyckeln loggas
        VARNING och raden lämnas oattribuerad (None) — hellre oattribuerad än
        bokförd på fel förare. Tyst gissning var det som skapade felet.
        """
        if not op_key:
            return None
        oid = op_id_by_key.get(op_key)
        if oid is None:
            logger.warning(
                f"  OPERATORKEY {op_key} SAKNAR OperatorDefinition i {filnamn} "
                f"({kontext}) -- raden lamnas oattribuerad (operator_id=None)"
            )
        return oid

    # === OBJEKT ===
    for obj_def in find_all_elements(machine, 'ObjectDefinition', ns):
        obj_key = get_text(obj_def, 'ObjectKey', ns)
        contract_number = get_text(obj_def, 'ContractNumber', ns)
        vo_nummer = contract_number if contract_number else get_text(obj_def, 'ObjectUserID', ns)
        # Namn: gemensam härledning (filnamn primärt — XML:ens ObjectName är
        # en tidsstämpel för självstartade objekt). Kan bli None = namnlöst.
        obj_name = harled_objektnamn(filnamn, get_text(obj_def, 'ObjectName', ns))

        # Skogsägare
        forest_owner = find_element(obj_def, 'ForestOwner', ns)
        skogsagare = ''
        if forest_owner is not None:
            skogsagare = get_text(forest_owner, 'LastName', ns)

        # Bolag fran LoggingOrganisation
        logging_org = find_element(obj_def, 'LoggingOrganisation', ns)
        bolag = ''
        if logging_org is not None:
            contact = find_element(logging_org, 'ContactInformation', ns)
            if contact is not None:
                bolag = get_text(contact, 'BusinessName', ns)
        
        # Avverkningsform
        logging_form = find_element(obj_def, 'LoggingForm', ns)
        avverkningsform = ''
        avverkningsform_kod = ''
        if logging_form is not None:
            avverkningsform_kod = get_text(logging_form, 'LoggingFormCode', ns)
            avverkningsform = get_text(logging_form, 'LoggingFormDescription', ns)
        
        # Certifiering
        certifiering = get_text(obj_def, 'ForestCertification', ns)
        
        # Avverkningsmetod (Ponsse-extension)
        cutting_method = ''
        ext = find_element(obj_def, 'Extension', ns)
        if ext is not None:
            ponsse = find_element(ext, 'Ponsse', ns)
            if ponsse is None:
                # Testa utan namespace
                for child in ext:
                    if 'Ponsse' in child.tag:
                        ponsse = child
                        break
            if ponsse is not None:
                cutting_method = get_text(ponsse, 'CuttingMethod', ns) or ponsse.findtext('.//{http://www.ponsse.com}CuttingMethod') or ''
        
        # Start- och slutdatum for objektet
        start_date = parse_datetime(get_text(obj_def, 'StartDate', ns))
        end_date = parse_datetime(get_text(obj_def, 'EndDate', ns))
        
        objekt_id = los_upp_objekt_id(vo_nummer, maskin_id, obj_key, obj_name, start_date, filnamn)
        obj_key_map[obj_key] = objekt_id
        objektnr = get_text(obj_def, 'ObjectUserID', ns)

        data['objekt'].append({
            'objekt_id': objekt_id,
            'object_key': obj_key,
            'object_name': obj_name,
            'vo_nummer': vo_nummer,
            'objektnr': objektnr,
            'bolag': normalize_bolag(bolag),
            'areal_ha': safe_float(get_text(obj_def, 'ObjectArea', ns)),
            'maskin_id': maskin_id,
            'skogsagare': skogsagare,
            'avverkningsform': avverkningsform,
            'certifiering': certifiering,
            'cutting_method': cutting_method,
            'start_date': start_date,
            'end_date': end_date
        })
    
    # === TRÄDSLAG ===
    for sp_def in find_all_elements(machine, 'SpeciesGroupDefinition', ns):
        sp_key = get_text(sp_def, 'SpeciesGroupKey', ns)
        if sp_key:
            data['tradslag'].append({
                'tradslag_id': f"{maskin_id}_{sp_key}",
                'species_key': sp_key,
                'namn': get_text(sp_def, 'SpeciesGroupName', ns),
                'maskin_id': maskin_id
            })
    
    # === GPS-SPÅR (alla positioner) ===
    for track in find_all_elements(machine, 'Tracking', ns):
        for coords in find_all_elements(track, 'TrackCoordinates', ns):
            lat = safe_float(get_text(coords, 'Latitude', ns))
            lon = safe_float(get_text(coords, 'Longitude', ns))
            
            if lat and lon:
                coord_date = get_text(coords, 'CoordinateDate', ns)
                obj_key = get_text(coords, 'ObjectKey', ns)
                
                data['gps_spar'].append({
                    'maskin_id': maskin_id,
                    'objekt_id': obj_key_map.get(obj_key, f"{maskin_id}_{obj_key}") if obj_key else None,
                    'tidpunkt': parse_datetime(coord_date),
                    'latitude': lat,
                    'longitude': lon,
                    'altitude': safe_float(get_text(coords, 'Altitude', ns)),
                    'tracking_key': get_text(coords, 'TrackingKey', ns),
                    'filnamn': filnamn
                })
    
    logger.info(f"  GPS-punkter: {len(data['gps_spar'])}")

    # === MASKININLOGGNING (OperatorLoginTime) ===
    # Maskinens EGEN login-registrering, vid sidan av skiftets angivna start.
    # Läses in som eget fält (maskin_inloggning_tid) och ändrar ALDRIG
    # inloggning_tid (som styr arbetsdag/lön). Tidigaste login per (operator,
    # datum) = dagens maskinstart. Gör synligt när en förare angav en TIDIGARE
    # start än maskinen registrerade — uppföljning, inte korrigering.
    maskin_login = {}  # (operator_id, date) -> tidigaste login-datetime
    for login_time in find_all_elements(machine, 'OperatorLoginTime', ns):
        _lk = get_text(login_time, 'OperatorKey', ns)
        _ldt = parse_datetime(get_text(login_time, 'MonitoringStartTime', ns))
        if not _ldt:
            continue
        _loid = op_id_for_key(_lk, 'maskin_login')
        if not _loid:
            continue
        _mk = (_loid, _ldt.date())
        if _mk not in maskin_login or _ldt < maskin_login[_mk]:
            maskin_login[_mk] = _ldt

    # === SKIFT (inloggning + utloggning) ===
    for shift_def in find_all_elements(machine, 'OperatorShiftDefinition', ns):
        op_key = get_text(shift_def, 'OperatorKey', ns)
        start_time = get_text(shift_def, 'ShiftStartTime', ns)
        end_time = get_text(shift_def, 'ShiftEndTime', ns)
        # ShifKey (StanForD:s stavning) = maskinens EGET skift-id, stabilt
        # genom skiftets hela livscykel. Timvisa MOM-filer rapporterar samma
        # skift som växande ögonblicksbilder där BÅDE start och slut glider
        # (07:00 -> 07:57 -> 13:18 -> 06:00 för samma skift observerat) —
        # ShifKey är enda stabila identiteten. Verifierat 2026-07-21 över
        # 1031 keys/3 maskiner: en key = ett skift = ett startdatum, alltid.
        shift_key = get_text(shift_def, 'ShifKey', ns)
        
        start_dt = parse_datetime(start_time)
        end_dt = parse_datetime(end_time)
        
        langd_sek = 0
        if start_dt and end_dt:
            langd_sek = int((end_dt - start_dt).total_seconds())
        
        # GPS vid inloggning
        login_lat = None
        login_lon = None
        login_coords = find_element(shift_def, 'OperatorLogInCoordinates', ns)
        if login_coords is not None:
            login_lat = safe_float(get_text(login_coords, 'Latitude', ns))
            login_lon = safe_float(get_text(login_coords, 'Longitude', ns))
        
        # GPS vid utloggning
        logout_lat = None
        logout_lon = None
        logout_coords = find_element(shift_def, 'OperatorLogOutCoordinates', ns)
        if logout_coords is not None:
            logout_lat = safe_float(get_text(logout_coords, 'Latitude', ns))
            logout_lon = safe_float(get_text(logout_coords, 'Longitude', ns))
        
        # Fallback: första GPS-punkt om login-coords saknas
        if not login_lat and data['gps_spar']:
            login_lat = data['gps_spar'][0]['latitude']
            login_lon = data['gps_spar'][0]['longitude']
        
        skift_op_id = op_id_for_key(op_key, 'skift')
        data['skift'].append({
            'datum': start_dt.date() if start_dt else None,
            'maskin_id': maskin_id,
            'operator_id': skift_op_id,
            'inloggning_tid': start_dt,
            'maskin_inloggning_tid': maskin_login.get((op_id_for_key(op_key, 'skift'), start_dt.date())) if start_dt else None,
            'utloggning_tid': end_dt,
            'langd_sek': langd_sek,
            'gps_lat': login_lat,
            'gps_long': login_lon,
            'logout_lat': logout_lat,
            'logout_lon': logout_lon,
            'filnamn': filnamn,
            # Fallback om ShifKey mot förmodan saknas (alla kända maskiner med
            # ShiftDefinitions HAR ShifKey — Ponsse Scorpion/Wisent/Elephant
            # verifierade 2026-07-22): deterministisk nyckel som inkluderar
            # STARTTIDEN, annars slår två äkta skift samma dag (Wisent 20/7:
            # 11:33–17:01 + 17:02–18:53) ihop till en rad — eller värre,
            # krockar i samma upsert-batch så HELA filens skift tappas.
            # KÄND BEGRÄNSNING: skulle en framtida maskin BÅDE sakna ShifKey
            # OCH skicka timvisa ögonblicksbilder med glidande start håller
            # ingen tidsbaserad nyckel — då krävs överlappsmerge vid upsert.
            # (Verifierat: Wisent-stil-filer bär FÄRDIGA skift med stabila
            # tider mellan filer, så starttiden är säker som nyckel där.)
            'shift_key': shift_key if shift_key else
                f"SYN_{start_dt.date() if start_dt else 'okand'}_{skift_op_id or op_key or 'okand'}_{start_dt.strftime('%H%M') if start_dt else 'x'}"
        })
    
    # === ARBETSTID & PRODUKTION ===
    # Nyckla per individuell entry (MonitoringStartTime) så att överlappande entries
    # mellan sessioner/filer dedupliceras korrekt. Entries som förekommer i flera
    # filer (med uppdaterad duration) skrivs över med senaste filens värde.
    raw_tid_entries = {}  # (start_time_str, maskin_id, objekt_id) -> {category_field: duration, ...}
    tid_operator = {}  # (datum, maskin_id, objekt_id) -> senaste operator_id
    
    raw_produktion = defaultdict(lambda: {
        'stammar': 0, 'volym_m3sob': 0, 'volym_m3sub': 0
    })
    
    for work_time in find_all_elements(machine, 'IndividualMachineWorkTime', ns):
        op_key = get_text(work_time, 'OperatorKey', ns)
        obj_key = get_text(work_time, 'ObjectKey', ns)
        start_time = get_text(work_time, 'MonitoringStartTime', ns)
        duration = safe_int(get_text(work_time, 'MonitoringTimeLength', ns))

        start_dt = parse_datetime(start_time)
        datum = start_dt.date() if start_dt else None

        objekt_id_wt = obj_key_map.get(obj_key, f"{maskin_id}_{obj_key}")
        dag_key = (datum, maskin_id, objekt_id_wt)

        # Nyckla per unik entry (MonitoringStartTime + operator) för dedup.
        # Om samma entry (t.ex. en pågående arbetsperiod) förekommer i
        # flera filer, SKRIVS den över med senaste filens värde.
        # Operator-ID i nyckeln krävs för att per-förare rast/tid ska
        # bevaras när samma maskin körs av två förare samma dag/objekt.
        entry_operator = op_id_for_key(op_key, 'arbetstid')
        if entry_operator:
            tid_operator[dag_key] = entry_operator
        entry_key = (start_time, maskin_id, objekt_id_wt, entry_operator)
        entry = {
            'datum': datum,
            'operator_id': entry_operator,
            'processing_sek': 0, 'terrain_sek': 0, 'other_work_sek': 0,
            'maintenance_sek': 0, 'disturbance_sek': 0, 'rast_sek': 0,
            'avbrott_sek': 0, 'kort_stopp_sek': 0, 'bransle_liter': 0,
            'engine_time_sek': 0, 'korstracka_m': 0,
            'terrain_korstracka_m': 0, 'terrain_bransle_liter': 0.0
        }

        other_data = find_element(work_time, 'OtherMachineData', ns)

        if other_data is not None:
            fuel = safe_float(get_text(other_data, 'FuelConsumption', ns))
            if fuel < 10000:  # Rimlighetskontroll
                entry['bransle_liter'] = fuel

            engine_time = safe_int(get_text(other_data, 'EngineTime', ns))
            entry['engine_time_sek'] = engine_time

            distance = safe_int(get_text(other_data, 'DrivenDistance', ns))
            entry['korstracka_m'] = distance

            # Produktionsdata (skördare)
            for harvester_data in find_all_elements(other_data, 'HarvesterData', ns):
                sp_key = get_text(harvester_data, 'SpeciesGroupKey', ns)
                stems = safe_int(get_text(harvester_data, 'NumberOfHarvestedStems', ns))
                proc_cat = get_text(harvester_data, 'ProcessingCategory', ns)

                # Normalisera processtyp
                processtyp = 'Single'
                if proc_cat and 'Multi' in proc_cat:
                    processtyp = 'MTH'

                volym_sob = 0.0
                volym_sub = 0.0

                for vol_elem in find_all_elements(harvester_data, 'TotalVolumeOfHarvestedLogs', ns):
                    cat = get_attr(vol_elem, 'harvestedLogsVolumeCategory')
                    val = safe_float(vol_elem.text)

                    # MTH rapporterar uppskattad volym - ta med den, hoppa bara over estimated for Single
                    if 'estimated' in cat.lower() and processtyp == 'Single':
                        continue
                    if 'sob' in cat.lower():
                        if volym_sob == 0.0:  # Ta forsta sob-volymen, inte skriv over
                            volym_sob = val
                    elif 'sub' in cat.lower():
                        if volym_sub == 0.0:
                            volym_sub = val

                if stems > 0 or volym_sub > 0:
                    prod_key = (start_dt, maskin_id, entry_operator,
                               objekt_id_wt, f"{maskin_id}_{sp_key}", processtyp)
                    raw_produktion[prod_key]['stammar'] += stems
                    raw_produktion[prod_key]['volym_m3sob'] += volym_sob
                    raw_produktion[prod_key]['volym_m3sub'] += volym_sub

        # Tidskategorier
        run_cat = find_element(work_time, 'IndividualMachineRunTimeCategory', ns)
        down_time = find_element(work_time, 'IndividualMachineDownTime', ns)
        unutilized = find_element(work_time, 'IndividualUnutilizedTimeCategory', ns)

        if run_cat is not None and run_cat.text:
            cat = run_cat.text
            if cat == 'Processing':
                entry['processing_sek'] = duration
            elif cat == 'Terrain travel':
                entry['terrain_sek'] = duration
                # Körsträcka och bränsle specifikt för terrängkörning
                if other_data is not None:
                    t_dist = safe_int(get_text(other_data, 'DrivenDistance', ns))
                    t_fuel = safe_float(get_text(other_data, 'FuelConsumption', ns))
                    entry['terrain_korstracka_m'] = t_dist
                    if t_fuel < 10000:
                        entry['terrain_bransle_liter'] = t_fuel
            else:
                entry['other_work_sek'] = duration
                # StanForD lägger under-kategorin i attributet otherWorkCategory
                # när run-time-värdet är "Other work" (Road travel / Preparing
                # strip roads / Towing other machine / Roadside loading of truck /
                # Unspecified). Fånga sekunder per kategori.
                if cat == 'Other work':
                    owc = get_attr(run_cat, 'otherWorkCategory') or 'Unspecified'
                else:
                    # Genuint okänt run-time-VÄRDE — bokförs i other_work men LOGGA;
                    # en catch-all som tiger döljer nya StanForD-kategorier.
                    logger.warning(f"  Okänd IndividualMachineRunTimeCategory '{cat}' i {filnamn} — bokförd som other_work")
                    owc = f'OKÄND:{cat}'
                entry['other_work_kategorier'] = {owc: duration}
        elif down_time is not None:
            maint = find_element(down_time, 'Maintenance', ns)
            dist = find_element(down_time, 'Disturbance', ns)
            repair = find_element(down_time, 'Repair', ns)
            other = find_element(down_time, 'OtherMachineDownTimeCategory', ns)

            if maint is not None:
                entry['maintenance_sek'] = duration
                maint_code = get_text(maint, 'MaintenanceStandardCode', ns)
                data['avbrott'].append({
                    'datum': datum,
                    'klockslag': start_dt.time() if start_dt else None,
                    'maskin_id': maskin_id,
                    'operator_id': entry_operator,
                    'objekt_id': objekt_id_wt,
                    'typ': 'Underhåll',
                    'kategori_kod': maint_code,
                    'langd_sek': duration,
                    'filnamn': filnamn
                })
            elif dist is not None:
                entry['disturbance_sek'] = duration
                dist_code = get_text(dist, 'DisturbanceStandardCode', ns)
                data['avbrott'].append({
                    'datum': datum,
                    'klockslag': start_dt.time() if start_dt else None,
                    'maskin_id': maskin_id,
                    'operator_id': entry_operator,
                    'objekt_id': objekt_id_wt,
                    'typ': 'Störning',
                    'kategori_kod': dist_code,
                    'langd_sek': duration,
                    'filnamn': filnamn
                })
            elif other is not None:
                # Stanford v3.6 enum: "Waiting for repair", "Trailer transportation",
                # "Unproductive terrain work", "Waiting for other machine production",
                # "Other", "Default". Tid bokförs i avbrott_sek (regel A — konsekvent
                # med Repair). Ingen maskin_service-rad — operativt avbrott, ej service.
                entry['avbrott_sek'] = duration
                other_code = get_text(other, 'OtherMachineDownTimeStandardCode', ns) or None
                mfg = find_element(other, 'OtherMachineDownTimeManufacturerCode', ns)
                mfg_desc = get_text(mfg, 'CodeDescription', ns) if mfg is not None else None
                data['avbrott'].append({
                    'datum': datum,
                    'klockslag': start_dt.time() if start_dt else None,
                    'maskin_id': maskin_id,
                    'operator_id': entry_operator,
                    'objekt_id': objekt_id_wt,
                    'typ': 'Övrigt',
                    'kategori_kod': other_code,
                    'delsystem': None,
                    'underorsak': None,
                    'detalj': mfg_desc or None,
                    'langd_sek': duration,
                    'filnamn': filnamn
                })
            else:
                # Tid landar i avbrott_sek oavsett om Repair-element finns.
                # Uppföljningsvyns "Avbrott Xh" räknas från fakt_tid.avbrott_sek
                # (regel A) — strukturerade rader till fakt_avbrott + maskin_service
                # är ADDITION, inte ERSÄTTNING.
                entry['avbrott_sek'] = duration

                if repair is not None:
                    repair_children = list(repair)
                    if repair_children:
                        # <Repair> har exakt ett barn = orsakskategori (LoaderLinkageRepairReason etc).
                        orsakskategori_elem = repair_children[0]
                        kat_tag = _strip_ns(orsakskategori_elem.tag)
                        delsystem = kat_tag[:-len('RepairReason')] if kat_tag.endswith('RepairReason') else kat_tag

                        # Underorsak = första barn till orsakskategorin (taggnamnet),
                        # detalj = textinnehållet.
                        underorsak = None
                        detalj = None
                        underorsak_children = list(orsakskategori_elem)
                        if underorsak_children:
                            uo_elem = underorsak_children[0]
                            underorsak = _strip_ns(uo_elem.tag)
                            detalj = (uo_elem.text or '').strip() or None

                        # SpareParts kan finnas i 0..N block (alt c: konkatenera + summera).
                        sp_namn_list, sp_beskr_list, sp_antal_total = [], [], 0
                        for sp in find_all_elements(down_time, 'SpareParts', ns):
                            sp_id = get_text(sp, 'SparePartIdentity', ns)
                            sp_desc = get_text(sp, 'SparePartDescription', ns)
                            sp_n = safe_int(get_text(sp, 'SparePartsNoOfItems', ns))
                            if sp_id: sp_namn_list.append(sp_id)
                            if sp_desc: sp_beskr_list.append(sp_desc)
                            if sp_n: sp_antal_total += sp_n
                        reservdel_namn = '; '.join(sp_namn_list) or None
                        reservdel_beskrivning = '; '.join(sp_beskr_list) or None
                        reservdel_antal = sp_antal_total or None

                        mom_event_id = _compute_mom_event_id(maskin_id, start_time)

                        kategori_kod_parts = ['REPAIR', delsystem.upper()]
                        if underorsak:
                            kategori_kod_parts.append(underorsak.upper())
                        kategori_kod = '_'.join(kategori_kod_parts)

                        ms_kategori = _map_repair_to_kategori(delsystem, underorsak)
                        ms_del = reservdel_namn or ms_kategori
                        if reservdel_beskrivning:
                            ms_beskrivning = reservdel_beskrivning
                        elif delsystem and detalj:
                            ms_beskrivning = f"{delsystem}: {detalj}"
                        else:
                            ms_beskrivning = None

                        data['avbrott'].append({
                            'datum': datum,
                            'klockslag': start_dt.time() if start_dt else None,
                            'maskin_id': maskin_id,
                            'operator_id': entry_operator,
                            'objekt_id': objekt_id_wt,
                            'typ': 'Reparation',
                            'kategori_kod': kategori_kod,
                            'langd_sek': duration,
                            'mom_event_id': mom_event_id,
                            'delsystem': delsystem,
                            'underorsak': underorsak,
                            'detalj': detalj,
                            'filnamn': filnamn
                        })

                        data['maskin_service'].append({
                            'mom_event_id': mom_event_id,
                            'maskin_stanford_id': maskin_id,
                            'operator_key': op_key,
                            'kategori': ms_kategori,
                            'del': ms_del,
                            'beskrivning': ms_beskrivning,
                            'datum': datum,
                            'kalla': 'mom',
                            'delsystem': delsystem,
                            'underorsak': underorsak,
                            'detalj': detalj,
                            'reservdel_namn': reservdel_namn,
                            'reservdel_beskrivning': reservdel_beskrivning,
                            'reservdel_antal': reservdel_antal,
                            'langd_sek': duration,
                        })
        elif unutilized is not None:
            entry['rast_sek'] = duration

        # Spara/skriv över entryn — senaste filens version vinner
        raw_tid_entries[entry_key] = entry

    # Korta stopp (IndividualShortDownTime) – nyckling per entry (MonitoringStartTime + operator).
    # SEMANTIK: dessa är annoteringar av pauser INUTI G15-runtime (processing/terrain/other work)
    # — INTE additiva segment; kort_stopp_sek får aldrig summeras med P/T/OW som "total tid".
    # G15-gränsen (15 min = 900 s) tillämpas av MASKINEN när MOM skrivs. DownTime-segment
    # UNDER gränsen (hamnar i fakt_avbrott) är maskingenererade övergångsglapp — appen räknar
    # dem till "Korta pauser" ihop med kort_stopp_sek via lib/g15.ts (G15_GRANS_SEK = 900);
    # väggklocke-separata mot ShortDownTime → adderbara. Ändras gränsen: uppdatera båda ställena.
    for short_down in find_all_elements(machine, 'IndividualShortDownTime', ns):
        duration = safe_int(get_text(short_down, 'MonitoringTimeLength', ns))
        start_time = get_text(short_down, 'MonitoringStartTime', ns)
        start_dt = parse_datetime(start_time)
        op_key = get_text(short_down, 'OperatorKey', ns)
        obj_key = get_text(short_down, 'ObjectKey', ns)

        datum = start_dt.date() if start_dt else None
        short_objekt_id = obj_key_map.get(obj_key, f"{maskin_id}_{obj_key}")
        dag_key = (datum, maskin_id, short_objekt_id)

        short_operator = op_id_for_key(op_key, 'kort stopp')
        if short_operator:
            tid_operator[dag_key] = short_operator
        entry_key = (start_time, maskin_id, short_objekt_id, short_operator)
        entry = raw_tid_entries.get(entry_key, {
            'datum': datum,
            'operator_id': short_operator,
            'processing_sek': 0, 'terrain_sek': 0, 'other_work_sek': 0,
            'maintenance_sek': 0, 'disturbance_sek': 0, 'rast_sek': 0,
            'avbrott_sek': 0, 'kort_stopp_sek': 0, 'bransle_liter': 0,
            'engine_time_sek': 0, 'korstracka_m': 0,
            'terrain_korstracka_m': 0, 'terrain_bransle_liter': 0.0
        })
        entry['kort_stopp_sek'] = duration
        raw_tid_entries[entry_key] = entry

    # Aggregera dedupade entries per (datum, maskin_id, objekt_id, operator_id)
    # — operator i nyckeln så att rast/tid stannar per förare när samma maskin
    # delas av flera. Tidigare slogs allt ihop och "senaste operator" fick hela
    # summan.
    raw_tid_agg = defaultdict(lambda: {
        'processing_sek': 0, 'terrain_sek': 0, 'other_work_sek': 0,
        'maintenance_sek': 0, 'disturbance_sek': 0, 'rast_sek': 0,
        'avbrott_sek': 0, 'kort_stopp_sek': 0, 'bransle_liter': 0,
        'engine_time_sek': 0, 'korstracka_m': 0,
        'terrain_korstracka_m': 0, 'terrain_bransle_liter': 0.0
    })
    for entry_key, entry in raw_tid_entries.items():
        # entry_key kan vara (start_time, maskin, objekt, operator) eller
        # gammal form (start_time, maskin, objekt) — tolerant mot båda.
        if len(entry_key) == 4:
            start_time_str, maskin, objekt, operator = entry_key
        else:
            start_time_str, maskin, objekt = entry_key
            operator = entry.get('operator_id') or tid_operator.get((entry['datum'], maskin, objekt))
        datum = entry['datum']
        dag_key = (datum, maskin, objekt, operator)
        for field in raw_tid_agg[dag_key]:
            raw_tid_agg[dag_key][field] += entry.get(field, 0) or 0

    # Konvertera till listor
    for key, values in raw_tid_agg.items():
        datum, maskin, objekt, operator = key

        # Beräkna tomgång: G0 = runtime - kort_stopp (MOM runtime är G15-inklusiv)
        runtime = values['processing_sek'] + values['terrain_sek'] + values['other_work_sek']
        g0 = runtime - values['kort_stopp_sek']
        tomgang = max(0, values['engine_time_sek'] - g0)

        data['tid'].append({
            'datum': datum,
            'maskin_id': maskin,
            'operator_id': operator,
            'objekt_id': objekt,
            **values,
            'tomgang_sek': tomgang,
            'filnamn': filnamn
        })
    
    # Spara entry-level data för korrekt deduplicering över filer
    data['tid_entries'] = raw_tid_entries
    data['tid_operator'] = tid_operator

    for key, values in raw_produktion.items():
        start_dt_key, maskin, operator, objekt, tradslag, processtyp = key
        datum_key = start_dt_key.date() if start_dt_key else None
        data['produktion'].append({
            'datum': datum_key,
            'maskin_id': maskin,
            'operator_id': operator,
            'objekt_id': objekt,
            'tradslag_id': tradslag,
            'processtyp': processtyp,
            'monitoring_start': start_dt_key,
            **values,
            'filnamn': filnamn
        })
    
    # === MASKINSTATISTIK (totaler per fil) ===
    op_mon = find_element(machine, 'OperationalMonitoring', ns)
    if op_mon is not None:
        total_engine = safe_int(get_text(op_mon, 'MachineEngineTime', ns))
        total_fuel = safe_float(get_text(op_mon, 'MachineFuelConsumption', ns))
        total_distance = safe_float(get_text(op_mon, 'MachineDrivenDistance', ns))
        if total_engine or total_fuel or total_distance:
            data['maskin_statistik'] = {
                'maskin_id': maskin_id,
                'filnamn': filnamn,
                'total_engine_time_sek': total_engine,
                'total_bransle_liter': total_fuel if total_fuel < 100000 else 0,
                'total_korstracka_m': total_distance
            }

    logger.info(f"  Tid: {len(data['tid'])} poster, Produktion: {len(data['produktion'])} poster")
    ovrigt_count = sum(1 for a in data['avbrott'] if a.get('typ') == 'Övrigt')
    logger.info(f"  Avbrott: {len(data['avbrott'])}, Skift: {len(data['skift'])}, Repair-events: {len(data['maskin_service'])}, Övrigt: {ovrigt_count}")

    # === SYNTETISKA SKIFT för maskiner utan OperatorShiftDefinition (t.ex. Rottne) ===
    # Beräkna min/max MonitoringStartTime per (operator, datum) från WorkTime-entries
    if not data['skift'] and raw_tid_entries:
        op_dag_times = defaultdict(list)  # (operator_id, datum) -> [datetime, ...]
        for ek, entry in raw_tid_entries.items():
            if len(ek) == 4:
                start_time_str, mid, oid, op_from_key = ek
            else:
                start_time_str, mid, oid = ek
                op_from_key = None
            dt = parse_datetime(start_time_str)
            if not dt:
                continue
            op_id = op_from_key or entry.get('operator_id') or tid_operator.get((dt.date(), mid, oid))
            if op_id:
                duration_sek = 0
                for f in ['processing_sek', 'terrain_sek', 'other_work_sek',
                           'maintenance_sek', 'disturbance_sek', 'rast_sek', 'avbrott_sek']:
                    duration_sek += entry.get(f, 0)
                op_dag_times[(op_id, dt.date())].append((dt, duration_sek))

        # ReportEndTime = rapportens sanna slut = den SISTA förarens utloggning (se bygg_syntetiska_skift).
        report_end_dt = None
        report_interval = find_element(machine, 'ReportInterval', ns)
        if report_interval is not None:
            report_end_dt = parse_datetime(get_text(report_interval, 'ReportEndTime', ns))

        data['skift'].extend(bygg_syntetiska_skift(op_dag_times, report_end_dt, maskin_id, filnamn, maskin_login))

        if data['skift']:
            logger.info(f"  Syntetiska skift: {len(data['skift'])} (från WorkTime)")

    return data

# ============================================================
# HPR-PARSER
# ============================================================

def parse_hpr_file(filepath: str) -> Dict[str, Any]:
    """Parsa HPR-fil (Harvested Production Report)"""
    
    tree = ET.parse(filepath)
    root = tree.getroot()
    ns = get_namespace(root)
    filnamn = os.path.basename(filepath)
    
    data = {
        'maskin': {},
        'objekt': [],
        'sortiment': [],
        'sortiment_pris': [],
        'tradslag': [],
        'stammar': [],
        'stockar': [],
        'sortiment_summering': [],
        'sortiment_fonster': [],
        'gps_spar': [],
        'objekt_cert_updates': [],   # [(objekt_id, cert)]
        'filnamn': filnamn,
        'filtyp': 'HPR'
    }
    obj_key_map = {}  # {obj_key: objekt_id}
    
    machine = find_element(root, 'Machine', ns)
    if machine is None:
        logger.warning(f"  Kunde inte hitta Machine-element i {filnamn}")
        return data
    
    # === MASKINDATA ===
    maskin_id = get_text(machine, 'BaseMachineManufacturerID', ns)
    if not maskin_id:
        maskin_id = get_text(machine, 'MachineKey', ns)
    
    tillverkare = get_text(machine, 'MachineBaseManufacturer', ns)
    maskin_id = normalize_maskin_id(maskin_id, tillverkare)
    
    # HPR = Harvester
    data['maskin'] = {
        'maskin_id': maskin_id,
        'tillverkare': tillverkare,
        'modell': get_text(machine, 'MachineBaseModel', ns),
        'maskin_typ': 'Harvester',
    }

    logger.info(f"  Maskin: {maskin_id}")
    
    # === OBJEKT ===
    # Fönstret ska skrivas per objekt, så objekten samlas uttryckligen.
    # Produktloopen nedan låg tidigare och läste objekt_id ur den här
    # loopens sista varv — det fungerar bara så länge filen har ETT objekt.
    hpr_objekt_ids: List[str] = []
    for obj_def in find_all_elements(machine, 'ObjectDefinition', ns):
        obj_key = get_text(obj_def, 'ObjectKey', ns)
        contract_number = get_text(obj_def, 'ContractNumber', ns)
        vo_nummer = contract_number if contract_number else get_text(obj_def, 'ObjectUserID', ns)
        
        # Avverkningsform
        logging_form = find_element(obj_def, 'LoggingForm', ns)
        avverkningsform = ''
        avverkningsform_kod = ''
        if logging_form is not None:
            avverkningsform_kod = get_text(logging_form, 'LoggingFormCode', ns)
            avverkningsform = get_text(logging_form, 'LoggingFormDescription', ns)
        
        certifiering = get_text(obj_def, 'ForestCertification', ns)
        
        # Skogsagare
        forest_owner = find_element(obj_def, 'ForestOwner', ns)
        skogsagare = ''
        if forest_owner is not None:
            skogsagare = get_text(forest_owner, 'LastName', ns)
        
        # Bolag
        logging_org = find_element(obj_def, 'LoggingOrganisation', ns)
        bolag = ''
        if logging_org is not None:
            contact = find_element(logging_org, 'ContactInformation', ns)
            if contact is not None:
                bolag = get_text(contact, 'BusinessName', ns)
        
        # Fastighetsnummer
        # fastighet_id kolumn finns ej i dim_objekt – utelämnad
        
        # Start- och slutdatum för objektet
        start_date = parse_datetime(get_text(obj_def, 'StartDate', ns))
        end_date = parse_datetime(get_text(obj_def, 'EndDate', ns))
        
        objekt_id = los_upp_objekt_id(vo_nummer, maskin_id, obj_key,
                                      harled_objektnamn(filnamn, get_text(obj_def, 'ObjectName', ns)), start_date, filnamn)
        if objekt_id and objekt_id not in hpr_objekt_ids:
            hpr_objekt_ids.append(objekt_id)
        obj_key_map[obj_key] = objekt_id

        data['objekt'].append({
            'objekt_id': objekt_id,
            'object_key': obj_key,
            # Gemensam härledning — HPR-filnamn bär namnet ("Göljahult RP
            # 2025_PONS..._20260310150612.hpr"), rå ObjectName gjorde det inte.
            'object_name': harled_objektnamn(filnamn, get_text(obj_def, 'ObjectName', ns)),
            'vo_nummer': vo_nummer,
            'maskin_id': maskin_id,
            'skogsagare': skogsagare,
            'bolag': normalize_bolag(bolag),
            'avverkningsform': avverkningsform,
            'certifiering': certifiering,
            'start_date': start_date,
            'end_date': end_date
        })

        # För UPDATE objekt SET cert = ... WHERE dim_objekt_id = obj_key
        if certifiering:
            data['objekt_cert_updates'].append((objekt_id, certifiering))
    
    # === SORTIMENT/PRODUKTER ===
    product_names = {}
    for prod_def in find_all_elements(machine, 'ProductDefinition', ns):
        prod_key = get_text(prod_def, 'ProductKey', ns)
        prod_name = get_text(prod_def, 'ProductName', ns)
        # Rottne/Ponsse: ProductName kan ligga i ClassifiedProductDefinition
        if not prod_name:
            for sub_tag in ['ClassifiedProductDefinition', 'UnclassifiedProductDefinition']:
                sub = find_element(prod_def, sub_tag, ns)
                if sub is not None:
                    prod_name = get_text(sub, 'ProductName', ns)
                    prod_group = get_text(sub, 'ProductGroupName', ns)
                    if prod_name and prod_group and prod_group not in prod_name:
                        prod_name = f"{prod_group}: {prod_name}"
                    break
        product_names[prod_key] = prod_name

        # Color1 (färgmärkning) från ClassifiedProductDefinition.
        # Pris hanteras separat per dimensionsklass via ProductMatrixItem nedan.
        fargmarkning = None
        for sub_tag in ['ClassifiedProductDefinition', 'UnclassifiedProductDefinition']:
            sub = find_element(prod_def, sub_tag, ns)
            if sub is not None:
                color_txt = (get_text(sub, 'Color1', ns) or '').strip().lower()
                if color_txt in ('true', 'false'):
                    fargmarkning = color_txt == 'true'
                break

        sort_row = {
            'sortiment_id': f"{maskin_id}_{prod_key}",
            'product_key': prod_key,
            'namn': prod_name,
            'maskin_id': maskin_id,
        }
        if fargmarkning is not None:
            sort_row['fargmarkning'] = fargmarkning
        # Produktgrupp, kundkod och destination till egna kolumner.
        # OBS: prod_group ovan läses bara inne i "if not prod_name" — har filen
        # ProductName på toppnivå hämtas gruppen aldrig där. las_produktfalt
        # läser den ovillkorligt. Konkateneringen till 'namn' lämnas oförändrad;
        # vyer i drift läser den strängen.
        sort_row.update(las_produktfalt(prod_def, ns))
        data['sortiment'].append(sort_row)

        # Apteringsfönstret per objekt. Undre OCH övre gränser, till skillnad
        # från dim_sortiment_pris som bara bär undre trösklar.
        fonster = las_apteringsfonster(prod_def, ns)
        if fonster:
            for _oid in hpr_objekt_ids:
                rad = {'objekt_id': _oid,
                       'sortiment_id': f"{maskin_id}_{prod_key}",
                       'filnamn': filnamn}
                rad.update(fonster)
                data['sortiment_fonster'].append(rad)

        # === PRIS-MATRIS (ProductMatrixItem) ===
        # Verifierat StanForD-2010-nesting:
        #   ClassifiedProductDefinition
        #     └── ProductMatrixes (container)
        #          └── ProductMatrixItem (en per [lengthClass, diameterClass]-tröskel)
        #               @lengthClassLowerLimit, @diameterClassLowerLimit (attribut)
        #               <Price>...</Price> (sub-element)
        # Inga upper-limits — övre gränser är implicita (nästa rads lower-limit).
        # Lookup görs som "find largest threshold not exceeding stockens dim".
        classified = find_element(prod_def, 'ClassifiedProductDefinition', ns) \
                     or find_element(prod_def, 'UnclassifiedProductDefinition', ns)
        if classified is not None:
            sortiment_id = f"{maskin_id}_{prod_key}"
            matrixes = find_element(classified, 'ProductMatrixes', ns)
            if matrixes is not None:
                for matrix_item in find_all_elements(matrixes, 'ProductMatrixItem', ns):
                    lc_lower = safe_int(matrix_item.get('lengthClassLowerLimit'))
                    dc_lower = safe_int(matrix_item.get('diameterClassLowerLimit'))
                    pris_txt = get_text(matrix_item, 'Price', ns)
                    pris = safe_float(pris_txt) if pris_txt else None
                    # pris > 0 — många matrix-items har Price=0 för otillåtna kombinationer
                    if pris is not None and pris > 0 and lc_lower and dc_lower:
                        data['sortiment_pris'].append({
                            'sortiment_id': sortiment_id,
                            'langd_min_cm': lc_lower,
                            'dia_min_mm': dc_lower,
                            'pris_per_m3': pris,
                        })
    
    # === TRÄDSLAG ===
    species_names = {}
    for sp_def in find_all_elements(machine, 'SpeciesGroupDefinition', ns):
        sp_key = get_text(sp_def, 'SpeciesGroupKey', ns)
        sp_name = get_text(sp_def, 'SpeciesGroupName', ns)
        species_names[sp_key] = sp_name
        
        data['tradslag'].append({
            'tradslag_id': f"{maskin_id}_{sp_key}",
            'species_key': sp_key,
            'namn': sp_name,
            'maskin_id': maskin_id
        })
    
    # === KÖRSPÅR (TrackCoordinates) ===
    for track in find_all_elements(machine, 'Tracking', ns):
        for coords in find_all_elements(track, 'TrackCoordinates', ns):
            lat = safe_float(get_text(coords, 'Latitude', ns))
            lon = safe_float(get_text(coords, 'Longitude', ns))
            if lat and lon:
                coord_date = get_text(coords, 'CoordinateDate', ns)
                obj_key = get_text(coords, 'ObjectKey', ns)
                data['gps_spar'].append({
                    'maskin_id': maskin_id,
                    'objekt_id': obj_key_map.get(obj_key, f"{maskin_id}_{obj_key}") if obj_key else None,
                    'tidpunkt': parse_datetime(coord_date),
                    'latitude': lat,
                    'longitude': lon,
                    'altitude': safe_float(get_text(coords, 'Altitude', ns)),
                    'tracking_key': get_text(coords, 'TrackingKey', ns),
                    'filnamn': filnamn,
                })

    # === STAMMAR OCH STOCKAR ===
    sortiment_volymer = defaultdict(lambda: {'stockar': 0, 'volym_m3sob': 0, 'volym_m3sub': 0,
                                              'total_langd': 0, 'total_dia': 0})
    hpr_stam_nummer = 0

    for stem in find_all_elements(machine, 'Stem', ns):
        # Enträds- ELLER flerträdshanterad stam.
        #
        # Flerträdshantering (MultiTreeProcessedStem) = skördaren griper flera
        # klena stammar samtidigt. Tidigare hoppade den här loopen tyst över
        # dem, vilket tappade upp till 24,5 % av stammarna på hårt flerträdade
        # gallringstrakter. Se STATUS.md, IMPORTUTREDNING 2026-08-23.
        #
        # Varje träd i bunten har en EGEN <Stem> med egen StemKey, egna
        # koordinater, egen HarvestDate och EGEN volym — de summerar till
        # maskinens totala dagsproduktion, så de ska in som separata rader.
        #
        # DIAMETERN är dock mätt en gång för hela bunten och står identisk på
        # alla träd i den. stam_bunt_nyckel bär StemBunchKey så att
        # diameterstatistik kan vikta bunten som EN mätning i stället för tre.
        processed = find_element(stem, 'SingleTreeProcessedStem', ns)
        bunt_nyckel = None
        if processed is None:
            processed = find_element(stem, 'MultiTreeProcessedStem', ns)
            if processed is None:
                continue
            bunt_nyckel = get_text(processed, 'StemBunchKey', ns)

        hpr_stam_nummer += 1

        # BioEnergyAdaption (GROT)
        bio_energy = get_text(stem, 'BioEnergyAdaption', ns)

        # StemKey och ObjectKey ligger på Stem-nivå i Ponsse-filer
        stem_key = get_text(stem, 'StemKey', ns)
        if not stem_key:
            stem_key = get_text(processed, 'StemKey', ns)
        sp_key = get_text(stem, 'SpeciesGroupKey', ns) or get_text(processed, 'SpeciesGroupKey', ns)
        obj_key = get_text(stem, 'ObjectKey', ns) or get_text(processed, 'ObjectKey', ns)
        
        # Generera stam-nyckel om StemKey saknas
        if not stem_key:
            stem_key = f"auto_{len(data['stammar'])+1}"  
        
        # DBH
        dbh = safe_int(get_text(processed, 'DBH', ns))
        
        # GPS för stam - Rottne: StemCoordinates på Stem-nivå, Ponsse: Coordinates i SingleTree
        stem_lat = None
        stem_lon = None
        stem_alt = None
        stem_coords = find_element(stem, 'StemCoordinates', ns)
        if stem_coords is None:
            stem_coords = find_element(processed, 'Coordinates', ns)
        if stem_coords is None:
            stem_coords = find_element(processed, 'StemCoordinates', ns)
        if stem_coords is not None:
            stem_lat = safe_float(get_text(stem_coords, 'Latitude', ns))
            stem_lon = safe_float(get_text(stem_coords, 'Longitude', ns))
            stem_alt = safe_float(get_text(stem_coords, 'Altitude', ns))

        # StemGrade (1-4)
        stem_grade = None
        grade_elem = find_element(stem, 'StemGrade', ns) or find_element(processed, 'StemGrade', ns)
        if grade_elem is not None:
            stem_grade = safe_int(get_text(grade_elem, 'GradeValue', ns))

        # StumpTreatment (boolean)
        stump_treat_txt = (get_text(stem, 'StumpTreatment', ns) or
                           get_text(processed, 'StumpTreatment', ns) or '').strip().lower()
        stubbbehandling = True if stump_treat_txt == 'true' else (False if stump_treat_txt == 'false' else None)

        # ManualFreeBuck (boolean) — manuell frikap
        free_buck_txt = (get_text(stem, 'ManualFreeBuck', ns) or
                         get_text(processed, 'ManualFreeBuck', ns) or '').strip().lower()
        manuell_frikap = True if free_buck_txt == 'true' else (False if free_buck_txt == 'false' else None)
        
        # Tidpunkt - Rottne: HarvestDate på Stem-nivå, Ponsse: ProcessingDate i SingleTree
        processing_date = get_text(processed, 'ProcessingDate', ns) or get_text(stem, 'HarvestDate', ns)
        tidpunkt = parse_datetime(processing_date)
        datum = tidpunkt.date() if tidpunkt else None
        if datum is None:
            # Försök hämta datum från filnamnet (format YYYYMMDD)
            import re
            date_match = re.search(r'(\d{8})', filnamn)
            if date_match:
                try:
                    from datetime import date
                    ds = date_match.group(1)
                    datum = date(int(ds[:4]), int(ds[4:6]), int(ds[6:8]))
                except:
                    pass
        
        stam_data = {
            'stam_key': stem_key,
            'maskin_id': maskin_id,
            'objekt_id': obj_key_map.get(obj_key, f"{maskin_id}_{obj_key}") if obj_key else None,
            'tradslag_id': f"{maskin_id}_{sp_key}" if sp_key else None,
            'dbh_mm': dbh,
            'latitude': stem_lat,
            'longitude': stem_lon,
            'altitude': stem_alt,
            'stem_grade': stem_grade,
            'stubbbehandling': stubbbehandling,
            'manuell_frikap': manuell_frikap,
            'tidpunkt': tidpunkt,
            'stam_bunt_nyckel': bunt_nyckel,
            'filnamn': filnamn
        }
        data['stammar'].append(stam_data)

        # Per-stam aggregat för hpr_stammar
        hpr_antal_stockar = 0
        hpr_total_volym = 0.0
        hpr_sortiment_list = []

        # Stockar från denna stam
        for log in find_all_elements(processed, 'Log', ns):
            log_key = get_text(log, 'LogKey', ns)
            prod_key = get_text(log, 'ProductKey', ns)
            
            # Längd och diameter (ob = on bark, ub = under bark)
            log_meas = find_element(log, 'LogMeasurement', ns)
            langd = 0
            toppdia_ob = 0
            toppdia_ub = 0
            if log_meas is not None:
                langd = safe_int(get_text(log_meas, 'LogLength', ns))
                for dia_elem in find_all_elements(log_meas, 'LogDiameter', ns):
                    cat = get_attr(dia_elem, 'logDiameterCategory').lower()
                    val = safe_int(dia_elem.text) if dia_elem.text else 0
                    if 'top ob' in cat or cat == 'top':
                        toppdia_ob = val
                    elif 'top ub' in cat:
                        toppdia_ub = val
                # Fallback: if only one value exists, use it as ob
                if toppdia_ob == 0 and toppdia_ub > 0:
                    toppdia_ob = toppdia_ub
            toppdia = toppdia_ob  # used below for sortiment_volymer summary
            
            # Volymer
            volym_sob = 0
            volym_sub = 0
            volym_price = 0
            for vol_elem in find_all_elements(log, 'LogVolume', ns):
                cat = get_attr(vol_elem, 'logVolumeCategory')
                val = safe_float(vol_elem.text)
                if 'm3sob' in cat.lower():
                    volym_sob = val
                elif 'm3sub' in cat.lower():
                    volym_sub = val
                elif 'm3' in cat.lower() and 'price' in cat.lower():
                    volym_price = val  # m3 (price) = prisvolym, används som m3sub-fallback
            # Fallback: om m3sub saknas, använd prisvolym
            if volym_sub == 0 and volym_price > 0:
                volym_sub = volym_price
            
            # Kaporsak
            cutting_cat = find_element(log, 'CuttingCategory', ns)
            kaporsak = ''
            if cutting_cat is not None:
                kaporsak = get_text(cutting_cat, 'CuttingReason', ns)
            
            _stock_objekt_id = obj_key_map.get(obj_key) if obj_key else None
            stock_data = {
                # Filnamn borta — HPR är kumulativa, dedupe sker på (maskin_id, stem_key, log_key)
                'stock_key': f"{stem_key}_{log_key}",
                'stem_key': stem_key,
                'log_key': safe_int(log_key),
                'maskin_id': maskin_id,
                'objekt_id': _stock_objekt_id,
                'sortiment_id': f"{maskin_id}_{prod_key}" if prod_key else None,
                'sortiment_namn': product_names.get(prod_key, ''),
                'langd_cm': langd,
                'toppdia_ob_mm': toppdia_ob,
                'toppdia_ub_mm': toppdia_ub,
                'volym_m3sob': volym_sob,
                'volym_m3sub': volym_sub,
                'kaporsak': kaporsak,
                'latitude': stem_lat,
                'longitude': stem_lon,
                'filnamn': filnamn,
            }
            data['stockar'].append(stock_data)

            # Aggregera för hpr_stammar
            hpr_antal_stockar += 1
            hpr_total_volym += volym_sub
            prod_namn = product_names.get(prod_key, '')
            if prod_namn:
                hpr_sortiment_list.append(prod_namn)

            # Summera per sortiment - hoppa om obj_key saknas i kartan
            _objekt_id = obj_key_map.get(obj_key) if obj_key else None
            if not _objekt_id:
                continue
            sort_key = (datum, maskin_id, _objekt_id, f"{maskin_id}_{prod_key}")
            sortiment_volymer[sort_key]['stockar'] += 1
            sortiment_volymer[sort_key]['volym_m3sob'] += volym_sob
            sortiment_volymer[sort_key]['volym_m3sub'] += volym_sub
            sortiment_volymer[sort_key]['total_langd'] += langd
            sortiment_volymer[sort_key]['total_dia'] += toppdia

        # Lägg till hpr_stammar-fält i stam_data (efter log-loopen)
        tradslag_namn = species_names.get(sp_key, sp_key or '')
        hpr_sortiment = None
        if hpr_sortiment_list:
            dominant_group = Counter(hpr_sortiment_list).most_common(1)[0][0]
            if dominant_group:
                ts_cap = tradslag_namn.capitalize() if tradslag_namn else ''
                hpr_sortiment = f"{ts_cap} {dominant_group}".strip() or None
        stam_data['hpr_stam_nummer'] = hpr_stam_nummer
        stam_data['hpr_tradslag_namn'] = tradslag_namn
        stam_data['hpr_antal_stockar'] = hpr_antal_stockar
        stam_data['hpr_total_volym'] = round(hpr_total_volym, 6) if hpr_total_volym > 0 else None
        stam_data['hpr_bio_energy_adaption'] = bio_energy if bio_energy else None
        stam_data['hpr_sortiment'] = hpr_sortiment

    # Konvertera sortiment-summering - hoppa over rader med null objekt_id
    for key, values in sortiment_volymer.items():
        datum, maskin, objekt, sortiment = key
        if not objekt or objekt.endswith('_'):
            continue  # Hoppa over rader utan giltig objekt_id
        medel_langd = values['total_langd'] / values['stockar'] if values['stockar'] > 0 else 0
        medel_dia = values['total_dia'] / values['stockar'] if values['stockar'] > 0 else 0
        
        data['sortiment_summering'].append({
            'datum': datum,
            'maskin_id': maskin,
            'objekt_id': objekt,
            'sortiment_id': sortiment,
            'stockar': values['stockar'],
            'volym_m3sob': values['volym_m3sob'],
            'volym_m3sub': values['volym_m3sub'],
            'medel_langd_cm': medel_langd,
            'medel_toppdia_mm': medel_dia,
            'filnamn': filnamn
        })
    
    logger.info(f"  Stammar: {len(data['stammar'])}, Stockar: {len(data['stockar'])}")
    logger.info(f"  Sortiment: {len(data['sortiment_summering'])} olika")
    
    return data

# ============================================================
# HQC-PARSER
# ============================================================

def parse_hqc_file(filepath: str) -> Dict[str, Any]:
    """Parsa HQC-fil (Harvesting Quality Control)"""
    
    tree = ET.parse(filepath)
    root = tree.getroot()
    ns = get_namespace(root)
    filnamn = os.path.basename(filepath)
    
    data = {
        'maskin': {},
        'kalibrering': [],
        'kalibrering_historik': [],
        'kontroll_stockar': [],
        'kontroll_stammar': [],
        'kontroll_matpunkter': [],
        'filnamn': filnamn,
        'filtyp': 'HQC'
    }
    
    machine = find_element(root, 'Machine', ns)
    if machine is None:
        logger.warning(f"  Kunde inte hitta Machine-element i {filnamn}")
        return data
    
    # === MASKINDATA ===
    maskin_id = get_text(machine, 'BaseMachineManufacturerID', ns)
    if not maskin_id:
        maskin_id = get_text(machine, 'MachineKey', ns)
    
    tillverkare = get_text(machine, 'MachineBaseManufacturer', ns)
    maskin_id = normalize_maskin_id(maskin_id, tillverkare)
    
    # HQC = Harvester
    data['maskin'] = {'maskin_id': maskin_id, 'maskin_typ': 'Harvester'}
    
    # Hämta datum från header
    header = find_element(root, 'HarvestingQualityControlHeader', ns)
    creation_date = None
    if header is not None:
        creation_date = parse_datetime(get_text(header, 'CreationDate', ns))
    
    logger.info(f"  Maskin: {maskin_id}")

    # === KONTROLLSTAMMAR ===
    control_values = find_element(machine, 'ControlValues', ns)

    # === PER-FIL-DATA (Stanford 2010) ===
    application_version = get_text(header, 'ApplicationVersionCreated', ns) if header is not None else None

    butt_log_length_adjustment_mm = None
    calib_values_early = find_element(machine, 'CalibrationValues', ns)
    if calib_values_early is not None:
        butt_log_length_adjustment_mm = safe_int(get_text(calib_values_early, 'LengthCalibrationAdjustmentButtLog', ns))

    object_name = None
    object_area_ha = None
    cutting_method = None
    forest_certification = None
    contract_number = None
    first_obj = None
    if control_values is not None:
        first_obj = find_element(control_values, 'ObjectDefinition', ns)
    if first_obj is None:
        first_obj = find_element(machine, 'ObjectDefinition', ns)
    if first_obj is not None:
        object_name = get_text(first_obj, 'ObjectName', ns)
        object_area_ha = safe_float(get_text(first_obj, 'ObjectArea', ns))
        cutting_method = get_text(first_obj, 'CuttingMethod', ns)
        forest_certification = get_text(first_obj, 'ForestCertification', ns)
        contract_number = get_text(first_obj, 'ContractNumber', ns)

    # === PRODUCT-DEFINITION LOOKUP ===
    # ProductDefinition är nästlat djupt (under ObjectDefinition), så använd
    # rekursiv search. ProductName/ProductGroupName/ProductUserID ligger inuti
    # ClassifiedProductDefinition-subelementet.
    product_lookup = {}
    pd_path = (f'.//{ns}ProductDefinition' if ns else './/ProductDefinition')
    for prod in root.findall(pd_path):
        product_key = get_text(prod, 'ProductKey', ns)
        if not product_key:
            continue
        classified = find_element(prod, 'ClassifiedProductDefinition', ns) or prod
        product_lookup[product_key] = {
            'sortiment_namn': get_text(classified, 'ProductName', ns) or None,
            'sortiment_grupp': get_text(classified, 'ProductGroupName', ns) or None,
            'sortiment_kod': get_text(classified, 'ProductUserID', ns) or None,
        }

    langd_avvikelser = []
    dia_avvikelser = []
    antal_stammar = 0
    antal_stockar = 0
    tradslag = ''
    
    if control_values is not None:
        # Bygg obj_key_map från ObjectDefinition
        obj_key_map_hqc = {}
        for obj_def in find_all_elements(control_values, 'ObjectDefinition', ns):
            ok = get_text(obj_def, 'ObjectKey', ns)
            vo = get_text(obj_def, 'ContractNumber', ns)
            if ok:
                obj_key_map_hqc[ok] = make_objekt_id(vo, maskin_id, ok)
        # Fallback till maskin-nivå ObjectDefinition
        for obj_def in find_all_elements(machine, 'ObjectDefinition', ns):
            ok = get_text(obj_def, 'ObjectKey', ns)
            vo = get_text(obj_def, 'ContractNumber', ns)
            if ok and ok not in obj_key_map_hqc:
                obj_key_map_hqc[ok] = make_objekt_id(vo, maskin_id, ok)

        for stem in find_all_elements(control_values, 'Stem', ns):
            antal_stammar += 1
            # AVSIKTLIGT KVAR — till skillnad från HPR-parsern ovan.
            #
            # Det här är HQC, kontrollstammarna, alltså kvalitetsregelverket
            # mot Vida. En kontrollmätning görs genom att en ENSKILD stam
            # klavas för hand, så flerträdshanterade stammar förekommer inte
            # som kontrollstammar (verifierat 2026-08-23: 629 HQC-filer,
            # 1039 kontrollstammar, noll MultiTreeProcessedStem).
            #
            # Skulle skippet tas bort här skulle buntdelad DBH kunna nå
            # fakt_kalibrering. Tre stammar med identisk diameter räknas då
            # som tre oberoende mätningar och krymper standardavvikelsen
            # artificiellt — kalibreringen skulle se BÄTTRE ut än den är.
            #
            # Släpp alltså inte in flerträd här utan att först lösa hur
            # buntar ska vägas i kalibreringsstatistiken.
            single_tree = find_element(stem, 'SingleTreeProcessedStem', ns)
            if single_tree is None:
                continue
            
            # ObjectKey och SpeciesGroupKey sitter på Stem-nivå i Ponsse
            obj_key_hqc = get_text(stem, 'ObjectKey', ns)
            sp_key = get_text(stem, 'SpeciesGroupKey', ns) or get_text(single_tree, 'SpeciesGroupKey', ns)
            stam_nummer = antal_stammar

            # === PER-STAM-FÄLT (Stanford 2010) ===
            ctrl_stem_info = find_element(stem, 'ControlStemInfo', ns)
            stem_selection = None
            measurement_mode = None
            rejected_reason = None
            if ctrl_stem_info is not None:
                stem_selection = get_text(ctrl_stem_info, 'RandomControlStemSelection', ns)
                measurement_mode = get_text(ctrl_stem_info, 'RandomControlStemMeasurementMode', ns)
                rejected_reason = get_text(ctrl_stem_info, 'RandomControlStemRejectedReason', ns)

            ctrl_meas_def = find_element(stem, 'ControlMeasurementDefinition', ns)
            measurer_name = None
            caliper_id = None
            if ctrl_meas_def is not None:
                measurer = find_element(ctrl_meas_def, 'Measurer', ns)
                if measurer is not None:
                    measurer_name = get_text(measurer, 'FirstName', ns)
                caliper_id = get_text(ctrl_meas_def, 'CaliperID', ns)

            stem_sc = find_element(stem, 'StemCoordinates', ns)
            if stem_sc is None:
                stem_sc = find_element(single_tree, 'StemCoordinates', ns)
            stem_lat = None
            stem_lon = None
            stem_alt = None
            if stem_sc is not None:
                stem_lat = safe_float(get_text(stem_sc, 'Latitude', ns))
                stem_lon = safe_float(get_text(stem_sc, 'Longitude', ns))
                stem_alt = safe_float(get_text(stem_sc, 'Altitude', ns))

            harvest_date = parse_datetime(get_text(stem, 'HarvestDate', ns)) or \
                           parse_datetime(get_text(single_tree, 'HarvestDate', ns))

            processing_category = get_text(stem, 'ProcessingCategory', ns) or \
                                  get_text(single_tree, 'ProcessingCategory', ns)

            stem_dbh_mm = safe_int(get_text(single_tree, 'DBH', ns))

            # StemDiameters → JSONB-profil (positioner i cm, diameter i mm)
            # Stöder två format:
            #   Ponsse: <DiameterValue diameterPosition="0">306</DiameterValue> (positioner i cm)
            #   Spec:   <Diameter>306</Diameter> + DiameterStartHeight + DiameterMeasurementGap (mm)
            stem_diameter_profile = []
            sd = find_element(single_tree, 'StemDiameters', ns)
            if sd is not None:
                dvs = find_all_elements(sd, 'DiameterValue', ns)
                if dvs:
                    for d_elem in dvs:
                        pos_attr = get_attr(d_elem, 'diameterPosition')
                        pos_cm = safe_int(pos_attr) if pos_attr else None
                        d_mm = safe_int(d_elem.text) if d_elem.text else None
                        if pos_cm is None or d_mm is None:
                            continue
                        stem_diameter_profile.append({
                            'position_cm': pos_cm,
                            'diameter_mm': d_mm,
                        })
                else:
                    d_start = safe_int(get_text(sd, 'DiameterStartHeight', ns)) or 0
                    d_gap = safe_int(get_text(sd, 'DiameterMeasurementGap', ns)) or 100
                    for i, d_elem in enumerate(find_all_elements(sd, 'Diameter', ns)):
                        d_mm = safe_int(d_elem.text) if d_elem.text else None
                        if d_mm is None:
                            continue
                        pos_mm = d_start + i * d_gap
                        stem_diameter_profile.append({
                            'position_cm': pos_mm // 10,
                            'diameter_mm': d_mm,
                        })

            data['kontroll_stammar'].append({
                'filnamn': filnamn,
                'stam_nummer': stam_nummer,
                'maskin_id': maskin_id,
                'kontroll_datum': creation_date.date() if creation_date else None,
                'stem_diameter_profile': stem_diameter_profile or None,
            })

            for log in find_all_elements(single_tree, 'Log', ns):
                antal_stockar += 1
                log_key = get_text(log, 'LogKey', ns)
                
                # Maskinmätning
                maskin_langd = 0
                maskin_dia = 0
                maskin_volym = 0

                # Operatörsmätning
                operator_langd = 0
                operator_dia = 0
                operator_volym = 0

                # Per-stock extra fält (Stanford 2010)
                mid_ob_mm = None
                butt_ob_mm = None
                machine_measurement_date = None
                operator_measurement_date = None
                cutting_reason = get_text(log, 'CuttingReason', ns)
                product_key_log = get_text(log, 'ProductKey', ns)
                sortiment_log = product_lookup.get(product_key_log, {
                    'sortiment_namn': None,
                    'sortiment_grupp': None,
                    'sortiment_kod': None,
                })

                for log_meas in find_all_elements(log, 'LogMeasurement', ns):
                    cat = get_attr(log_meas, 'logMeasurementCategory')

                    langd = safe_int(get_text(log_meas, 'LogLength', ns))

                    # Iterera alla LogDiameter-element (Top/Mid/Butt) — Ponsse-format har
                    # kategori "Top ob"/"Mid ob"/"Butt ob" med värdet i .text, äldre format
                    # kan ha kategori "Top" med LogDiameterOb-child. Hoppa över UB och HKS.
                    dia = 0
                    for ld in find_all_elements(log_meas, 'LogDiameter', ns):
                        ld_cat_raw = (get_attr(ld, 'logDiameterCategory') or '').strip()
                        ld_cat_low = ld_cat_raw.lower()
                        if 'ub' in ld_cat_low or 'hks' in ld_cat_low:
                            continue
                        # Toppens korsklavning (First/Second) står bredvid medlet; bara
                        # medlet (eller ett värde utan kategori) är stockens diameter.
                        if (get_attr(ld, 'diameterMeasurementCategory') or '').strip() in ('First', 'Second'):
                            continue
                        ob_text = get_text(ld, 'LogDiameterOb', ns)
                        ob_val = safe_int(ob_text) if ob_text else None
                        if ob_val is None and ld.text and ld.text.strip().lstrip('-').isdigit():
                            ob_val = safe_int(ld.text)
                        if ob_val is None or ob_val == 0:
                            continue
                        if ld_cat_low.startswith('top') or not ld_cat_raw:
                            if not dia:
                                dia = ob_val
                        elif ld_cat_low.startswith('mid') and mid_ob_mm is None:
                            mid_ob_mm = ob_val
                        elif ld_cat_low.startswith('butt') and butt_ob_mm is None:
                            butt_ob_mm = ob_val

                    mdate = parse_datetime(get_text(log_meas, 'MeasurementDate', ns))

                    if cat == 'Machine':
                        maskin_langd = langd
                        maskin_dia = dia
                        machine_measurement_date = mdate
                    elif cat == 'Operator':
                        operator_langd = langd
                        # Toppdia läses bara från LogDiameter-Top. Toppstockar där
                        # operatören bara har ControlLogDiameter (ingen LogDiameter)
                        # → dia=0 → NULL (inte falsk 0). Matpunkterna bär den
                        # riktiga per-position-jämförelsen.
                        operator_dia = dia if dia else None
                        operator_measurement_date = mdate
                
                # Beräkna avvikelser
                if maskin_langd and operator_langd:
                    langd_avvikelse = maskin_langd - operator_langd
                    langd_avvikelser.append(langd_avvikelse)
                
                if maskin_dia and operator_dia:
                    dia_avvikelse = maskin_dia - operator_dia
                    dia_avvikelser.append(dia_avvikelse)
                
                # Volymer
                maskin_volym_sub = 0.0
                operator_volym_sub = 0.0
                vols = list(find_all_elements(log, 'LogVolume', ns))
                # Maskin = forsta sub, Operator = andra (kontrollmatt)
                sub_vols = [v for v in vols if 'sub' in get_attr(v, 'logVolumeCategory').lower() or 'price' in get_attr(v, 'logVolumeCategory').lower()]
                if len(sub_vols) >= 1:
                    maskin_volym_sub = safe_float(sub_vols[0].text)
                if len(sub_vols) >= 2:
                    operator_volym_sub = safe_float(sub_vols[1].text)
                
                # GPS for kontrollstam - Ponsse: StemCoordinates på Stem-nivå
                ctrl_lat = None
                ctrl_lon = None
                sc = find_element(stem, 'StemCoordinates', ns)
                if sc is None:
                    sc = find_element(single_tree, 'StemCoordinates', ns)
                if sc is None:
                    sc = find_element(single_tree, 'Coordinates', ns)
                if sc is not None:
                    ctrl_lat = safe_float(get_text(sc, 'Latitude', ns))
                    ctrl_lon = safe_float(get_text(sc, 'Longitude', ns))
                
                # === PER-MÄTPUNKT-DATA (Stanford 2010 ControlLogDiameter) ===
                stock_nummer = safe_int(log_key)
                matpunkter_per_position = {}
                for log_meas2 in find_all_elements(log, 'LogMeasurement', ns):
                    category = get_attr(log_meas2, 'logMeasurementCategory')
                    for cld in find_all_elements(log_meas2, 'ControlLogDiameter', ns):
                        # Hoppa över UB-mätpunkter (vi sparar bara OB)
                        cld_cat_low = (get_attr(cld, 'controlLogDiameterCategory') or '').strip().lower()
                        if cld_cat_low == 'ub':
                            continue
                        pos_attr = get_attr(cld, 'diameterPosition')
                        pos_cm = safe_int(pos_attr) if pos_attr else None
                        if pos_cm is None:
                            continue
                        # diameterPosition är redan i cm (verifierat 2026-05-21
                        # mot Ponsse + Rottne: 100/200/300/400 = jämna meter,
                        # 130 = brösthöjd). Ingen division.

                        # Värdet ligger antingen i LogDiameterOb-child eller cld.text direkt
                        ob_text = get_text(cld, 'LogDiameterOb', ns)
                        ob = safe_int(ob_text) if ob_text else None
                        if ob is None and cld.text and cld.text.strip().lstrip('-').isdigit():
                            ob = safe_int(cld.text)

                        # Rottne (Dasa) skriver TRE syskon per position: Average, First och
                        # Second (korsklavningens två mått). Ponsse skriver bara Average.
                        # Bara Average är punktens diameter; First/Second är klavmåtten.
                        # Förut lästes alla tre som diameter och det sista skrev över medlet
                        # (2026-12-29: R64428 bar operatörens andra mått och maskinens
                        # First i stället för medlet). Saknar kategorin = äldre format = medel.
                        mcat = (get_attr(cld, 'diameterMeasurementCategory') or 'Average').strip()

                        first_mm = None
                        second_mm = None
                        if mcat == 'First':
                            first_mm = ob
                        elif mcat == 'Second':
                            second_mm = ob
                        for ld in find_all_elements(cld, 'LogDiameter', ns):
                            vc = get_attr(ld, 'diameterMeasurementCategory')
                            v = safe_int(ld.text) if ld.text else None
                            if vc == 'First':
                                first_mm = v
                            elif vc == 'Second':
                                second_mm = v

                        if pos_cm not in matpunkter_per_position:
                            matpunkter_per_position[pos_cm] = {
                                'filnamn': filnamn,
                                'stam_nummer': stam_nummer,
                                'stock_nummer': stock_nummer,
                                'position_cm': pos_cm,
                                'diameter_maskin_mm': None,
                                'diameter_operator_mm': None,
                                'klave_first_mm': None,
                                'klave_second_mm': None,
                            }
                        rec = matpunkter_per_position[pos_cm]
                        ar_medel = mcat not in ('First', 'Second')
                        if category == 'Machine':
                            if ar_medel:
                                rec['diameter_maskin_mm'] = ob
                            elif rec['diameter_maskin_mm'] is None:
                                # Bara ett enskilt mått på punkten (inget medel än):
                                # använd det tills ett medel läses. Ett medel skriver över.
                                rec['_maskin_reserv'] = ob
                        elif category == 'Operator':
                            if ar_medel:
                                rec['diameter_operator_mm'] = ob
                            if first_mm is not None:
                                rec['klave_first_mm'] = first_mm
                            if second_mm is not None:
                                rec['klave_second_mm'] = second_mm

                for rec in matpunkter_per_position.values():
                    # En punkt utan medel men med ETT enskilt mått: det måttet är punktens
                    # diameter. Med två mått (första och andra) utan medel räknas medlet
                    # så som klaven gör (avrundat halvt uppåt). Aldrig en gissning till.
                    reserv = rec.pop('_maskin_reserv', None)
                    if rec['diameter_maskin_mm'] is None and reserv is not None:
                        rec['diameter_maskin_mm'] = reserv
                    if rec['diameter_operator_mm'] is None:
                        f1, f2 = rec['klave_first_mm'], rec['klave_second_mm']
                        if f1 is not None and f2 is not None:
                            rec['diameter_operator_mm'] = (f1 + f2 + 1) // 2
                        elif f1 is not None or f2 is not None:
                            rec['diameter_operator_mm'] = f1 if f1 is not None else f2

                for pos_cm in sorted(matpunkter_per_position):
                    data['kontroll_matpunkter'].append(matpunkter_per_position[pos_cm])

                data['kontroll_stockar'].append({
                    'maskin_id': maskin_id,
                    'objekt_id': obj_key_map_hqc.get(obj_key_hqc, f"{maskin_id}_{obj_key_hqc}") if obj_key_hqc else None,
                    'kontroll_datum': creation_date.date() if creation_date else None,
                    'stam_nummer': stam_nummer,
                    'stock_nummer': stock_nummer,
                    'maskin_langd_cm': maskin_langd,
                    'maskin_toppdia_mm': maskin_dia,
                    'maskin_volym_sub': maskin_volym_sub,
                    'operator_langd_cm': operator_langd,
                    'operator_toppdia_mm': operator_dia,
                    'operator_volym_sub': operator_volym_sub,
                    'langd_avvikelse_cm': maskin_langd - operator_langd if maskin_langd and operator_langd else None,
                    'dia_avvikelse_mm': maskin_dia - operator_dia if maskin_dia and operator_dia else None,
                    'volym_avvikelse': round(maskin_volym_sub - operator_volym_sub, 4) if maskin_volym_sub and operator_volym_sub else None,
                    'latitude': ctrl_lat,
                    'longitude': ctrl_lon,
                    'filnamn': filnamn,
                    # Per-stam-metadata (redundant på varje stock)
                    'stem_lat': stem_lat,
                    'stem_lon': stem_lon,
                    'stem_alt': stem_alt,
                    'harvest_date': harvest_date,
                    'stem_dbh_mm': stem_dbh_mm,
                    'stem_selection': nullif_empty(stem_selection),
                    'measurement_mode': nullif_empty(measurement_mode),
                    'rejected_reason': nullif_empty(rejected_reason),
                    'measurer_name': nullif_empty(measurer_name),
                    'caliper_id': nullif_empty(caliper_id),
                    'processing_category': nullif_empty(processing_category),
                    # Per-stock-egna
                    'sortiment_namn': nullif_empty(sortiment_log['sortiment_namn']),
                    'sortiment_grupp': nullif_empty(sortiment_log['sortiment_grupp']),
                    'sortiment_kod': nullif_empty(sortiment_log['sortiment_kod']),
                    'cutting_reason': nullif_empty(cutting_reason),
                    'log_diameter_mid_ob_mm': mid_ob_mm,
                    'log_diameter_butt_ob_mm': butt_ob_mm,
                    'machine_measurement_date': machine_measurement_date,
                    'operator_measurement_date': operator_measurement_date,
                })
    
    # Beräkna statistik
    if langd_avvikelser:
        langd_snitt = sum(langd_avvikelser) / len(langd_avvikelser)
        langd_min = min(langd_avvikelser)
        langd_max = max(langd_avvikelser)
    else:
        langd_snitt = langd_min = langd_max = 0
    
    if dia_avvikelser:
        dia_snitt = sum(dia_avvikelser) / len(dia_avvikelser)
        dia_min = min(dia_avvikelser)
        dia_max = max(dia_avvikelser)
    else:
        dia_snitt = dia_min = dia_max = 0
    
    # Status baserat på avvikelser
    status = 'OK'
    if abs(langd_snitt) > 2 or abs(dia_snitt) > 4:
        status = 'VARNING'
    if abs(langd_snitt) > 4 or abs(dia_snitt) > 6:
        status = 'FEL'
    
    # Hämta trädslag från första SpeciesGroupDefinition
    sp_def = find_element(machine, 'SpeciesGroupDefinition', ns)
    if sp_def is not None:
        tradslag = get_text(sp_def, 'SpeciesGroupName', ns)
    
    data['kalibrering'].append({
        'datum': creation_date.date() if creation_date else None,
        'maskin_id': maskin_id,
        'tradslag': tradslag,
        'antal_kontrollstammar': antal_stammar,
        'antal_kontrollstockar': antal_stockar,
        'langd_avvikelse_snitt_cm': langd_snitt,
        'langd_avvikelse_min_cm': langd_min,
        'langd_avvikelse_max_cm': langd_max,
        'dia_avvikelse_snitt_mm': dia_snitt,
        'dia_avvikelse_min_mm': dia_min,
        'dia_avvikelse_max_mm': dia_max,
        'status': status,
        'filnamn': filnamn,
        # Per-fil-fält (Stanford 2010)
        'application_version': nullif_empty(application_version),
        'object_name': nullif_empty(object_name),
        'object_area_ha': object_area_ha,
        'cutting_method': nullif_empty(cutting_method),
        'forest_certification': nullif_empty(forest_certification),
        'contract_number': nullif_empty(contract_number),
        'butt_log_length_adjustment_mm': butt_log_length_adjustment_mm,
        # Innehålls-hash för dedup (samma mätning, olika exportfilnamn)
        'innehalls_hash': kontroll_innehalls_hash(data['kontroll_stockar']),
    })

    logger.info(f"  Kontrollstammar: {antal_stammar}, Stockar: {antal_stockar}")
    logger.info(f"  Längdavvikelse: {langd_snitt:.1f} cm, Diameteravvikelse: {dia_snitt:.1f} mm")
    logger.info(f"  Status: {status}")
    
    # === KALIBRERINGSHISTORIK ===
    calib_values = find_element(machine, 'CalibrationValues', ns)
    if calib_values is not None:
        # Längdkalibreringar
        for length_cal in find_all_elements(calib_values, 'LengthCalibration', ns):
            sp_id = get_text(length_cal, 'SpeciesGroupUserID', ns)
            cal_date = parse_datetime(get_text(length_cal, 'CalibrationDate', ns))
            reason = get_text(length_cal, 'LengthCalibrationReason', ns)
            desc = get_text(length_cal, 'LengthCalibrationDescription', ns)
            
            adj_elem = find_element(length_cal, 'LengthCalibrationAdjustment', ns)
            adjustment = safe_int(adj_elem.text) if adj_elem is not None else 0
            position = safe_int(get_attr(adj_elem, 'lengthCalibrationPosition')) if adj_elem is not None else 0
            
            data['kalibrering_historik'].append({
                'datum': cal_date,
                'maskin_id': maskin_id,
                'typ': 'langd',
                'tradslag': sp_id.replace('SE1_', '') if sp_id else '',
                'orsak': reason,
                'beskrivning': desc,
                'langd_justering_mm': adjustment,
                # Rotstockens längdjustering. Står den inte i blocket är den NULL, aldrig 0 (0 vore ett mått).
                'langd_justering_rot_mm': mm_eller_none(find_element(length_cal, 'LengthCalibrationAdjustmentButtLog', ns)),
                'dia_justering_mm': None,
                'position_cm': position,
                'filnamn': filnamn
            })
        
        # Diameterkalibreringar
        for dia_cal in find_all_elements(calib_values, 'DiameterCalibration', ns):
            sp_id = get_text(dia_cal, 'SpeciesGroupUserID', ns)
            cal_date = parse_datetime(get_text(dia_cal, 'CalibrationDate', ns))
            reason = get_text(dia_cal, 'DiameterCalibrationReason', ns)
            desc = get_text(dia_cal, 'DiameterCalibrationDescription', ns)
            
            adj_elem = find_element(dia_cal, 'DiameterCalibrationAdjustment', ns)
            adjustment = safe_int(adj_elem.text) if adj_elem is not None else 0
            position = safe_int(get_attr(adj_elem, 'diameterCalibrationPosition')) if adj_elem is not None else 0
            
            data['kalibrering_historik'].append({
                'datum': cal_date,
                'maskin_id': maskin_id,
                'typ': 'diameter',
                'tradslag': sp_id.replace('SE1_', '') if sp_id else '',
                'orsak': reason,
                'beskrivning': nullif_empty(desc),
                'langd_justering_mm': None,
                'langd_justering_rot_mm': None,
                'dia_justering_mm': adjustment,
                'position_cm': position,
                'filnamn': filnamn
            })
    
    logger.info(f"  Kalibreringshistorik: {len(data['kalibrering_historik'])} poster")
    
    return data

# ============================================================
# FPR-PARSER
# ============================================================

def parse_fpr_file(filepath: str) -> Dict[str, Any]:
    """Parsa FPR-fil (Forwarded Production Report)"""
    
    tree = ET.parse(filepath)
    root = tree.getroot()
    ns = get_namespace(root)
    filnamn = os.path.basename(filepath)
    
    data = {
        'maskin': {},
        'operatorer': [],
        'objekt': [],
        'sortiment': [],
        'destinationer': [],
        'lass': [],
        'lass_sortiment': [],
        'skotning_status': [],
        'filnamn': filnamn,
        'filtyp': 'FPR'
    }
    obj_key_map = {}  # {obj_key: objekt_id}
    
    machine = find_element(root, 'Machine', ns)
    if machine is None:
        logger.warning(f"  Kunde inte hitta Machine-element i {filnamn}")
        return data
    
    # === MASKINDATA ===
    maskin_id = get_text(machine, 'BaseMachineManufacturerID', ns)
    if not maskin_id:
        maskin_id = get_text(machine, 'MachineOwnerID', ns)
    if not maskin_id:
        maskin_id = get_text(machine, 'MachineKey', ns)
    
    tillverkare = get_text(machine, 'MachineBaseManufacturer', ns)
    maskin_id = normalize_maskin_id(maskin_id, tillverkare)
    
    # FPR = Forwarder
    data['maskin'] = {
        'maskin_id': maskin_id,
        'tillverkare': tillverkare,
        'modell': get_text(machine, 'MachineBaseModel', ns),
        'maskin_typ': 'Forwarder'
    }

    logger.info(f"  Maskin: {maskin_id} (Skotare)")
    
    # === OPERATÖRER ===
    for op_def in find_all_elements(machine, 'OperatorDefinition', ns):
        op_key = get_text(op_def, 'OperatorKey', ns)
        contact = find_element(op_def, 'ContactInformation', ns)

        namn = ''
        email = ''
        if contact is not None:
            fname = get_text(contact, 'FirstName', ns)
            lname = get_text(contact, 'LastName', ns)
            candidate = f"{fname} {lname}".strip()
            if candidate and not _UUID_RE.match(candidate):
                namn = candidate
            email = (get_text(contact, 'Email', ns) or '').strip()
        if not namn:
            namn = f"Operatör {op_key}"

        if op_key:
            op_id = resolve_operator_id(maskin_id, op_key, email, namn)
            entry = {
                'operator_id': op_id,
                'operator_key': op_key,
                'operator_namn': namn,
                'maskin_id': maskin_id,
            }
            if email:
                entry['email'] = email
            data['operatorer'].append(entry)

    # Per-fil OperatorKey-karta — samma princip som MOM-parsen: OperatorKey är
    # fil-lokal, identiteten normaliseras via e-post. Ingen tyst rå-fallback.
    op_id_by_key = {o['operator_key']: o['operator_id'] for o in data['operatorer']}

    def op_id_for_key(op_key: str, kontext: str):
        if not op_key:
            return None
        oid = op_id_by_key.get(op_key)
        if oid is None:
            logger.warning(
                f"  OPERATORKEY {op_key} SAKNAR OperatorDefinition i {filnamn} "
                f"({kontext}) -- raden lamnas oattribuerad (operator_id=None)"
            )
        return oid

    # Bygg location_coords_map tidigt så det är tillgängligt för objekt-parsning.
    # FÖRSTA LocationDefinition per objekt vinner (primärt avlägg, vid vägen) —
    # inte sista. Rössmåla 2026-09-03: Max la upp en andra plats INNE i beståndet,
    # "sista vinner" gjorde den till objektets koordinat och ingen väg fanns dit.
    location_coords_map = {}
    for loc_def_pre in find_all_elements(machine, 'LocationDefinition', ns):
        obj_key_pre = get_text(loc_def_pre, 'ObjectKey', ns)
        loc_coords_pre = find_element(loc_def_pre, 'LocationCoordinates', ns)
        if loc_coords_pre is not None and obj_key_pre and obj_key_pre not in location_coords_map:
            lat_pre = safe_float(get_text(loc_coords_pre, 'Latitude', ns))
            lon_pre = safe_float(get_text(loc_coords_pre, 'Longitude', ns))
            if lat_pre and lon_pre:
                location_coords_map[obj_key_pre] = (lat_pre, lon_pre)

    # === OBJEKT ===
    for obj_def in find_all_elements(machine, 'ObjectDefinition', ns):
        obj_key = get_text(obj_def, 'ObjectKey', ns)
        contract_number = get_text(obj_def, 'ContractNumber', ns)
        vo_nummer = contract_number if contract_number else get_text(obj_def, 'ObjectUserID', ns)
        
        forest_owner = find_element(obj_def, 'ForestOwner', ns)
        # Namn: gemensam härledning (filnamn primärt, hanterar även ominlästa
        # kopiors _YYYYMMDD_HHMMSS-suffix som gamla regexen missade)
        object_name = harled_objektnamn(filnamn, get_text(obj_def, 'ObjectName', ns))
        
        # Bolag från LoggingOrganisation
        logging_org = find_element(obj_def, 'LoggingOrganisation', ns)
        bolag = ''
        if logging_org is not None:
            contact = find_element(logging_org, 'ContactInformation', ns)
            if contact is not None:
                bolag = get_text(contact, 'BusinessName', ns)
                if not bolag:
                    bolag = get_text(contact, 'LastName', ns)
        
        # GPS
        lat = None
        lon = None
        coords = find_element(obj_def, 'Coordinates', ns)
        if coords is not None:
            lat = safe_float(get_text(coords, 'Latitude', ns))
            lon = safe_float(get_text(coords, 'Longitude', ns))
        
        # Start- och slutdatum för objektet
        start_date = parse_datetime(get_text(obj_def, 'StartDate', ns))
        end_date = parse_datetime(get_text(obj_def, 'EndDate', ns))
        
        # Avverkningsform
        logging_form = find_element(obj_def, 'LoggingForm', ns)
        avverkningsform = ''
        avverkningsform_kod = ''
        if logging_form is not None:
            avverkningsform_kod = get_text(logging_form, 'LoggingFormCode', ns)
            avverkningsform = get_text(logging_form, 'LoggingFormDescription', ns)
        
        certifiering = get_text(obj_def, 'ForestCertification', ns)
        fastighetsnummer = get_text(obj_def, 'RealEstateIDObject', ns)
        
        # Skogsagare/säljare (ForestOwner)
        skogsagare = ''
        saljare = ''
        if forest_owner is not None:
            skogsagare = get_text(forest_owner, 'LastName', ns) or get_text(forest_owner, 'BusinessName', ns)
            saljare = get_text(forest_owner, 'FirstName', ns) or ''
        
        # CuttingMethod
        cutting_method = ''
        ext = find_element(obj_def, 'Extension', ns)
        if ext is not None:
            for child in ext:
                if 'Ponsse' in child.tag:
                    cm = child.find('{http://www.ponsse.com}CuttingMethod')
                    if cm is not None:
                        cutting_method = cm.text or ''
                    break
        
        objekt_id = los_upp_objekt_id(vo_nummer, maskin_id, obj_key, object_name, start_date, filnamn)
        obj_key_map[obj_key] = objekt_id

        # Koordinater: försök från ObjectDefinition, annars från LocationCoordinates
        if not lat or not lon:
            loc_coord = location_coords_map.get(obj_key)
            if loc_coord:
                lat, lon = loc_coord

        objektnr = get_text(obj_def, 'ObjectUserID', ns)
        data['objekt'].append({
            'objekt_id': objekt_id,
            'object_key': obj_key,
            'object_name': object_name,
            'vo_nummer': vo_nummer,
            'objektnr': objektnr,
            'bolag': normalize_bolag(bolag),
            'maskin_id': maskin_id,
            'skogsagare': skogsagare,
            'saljare': saljare,
            'fastighetsnummer': fastighetsnummer,
            'latitude': lat,
            'longitude': lon,
            'avverkningsform': avverkningsform,
            'certifiering': certifiering,
            'cutting_method': cutting_method,
            'start_date': start_date,
            'end_date': end_date
        })
    
    # === SORTIMENT/PRODUKTER ===
    fpr_product_names = {}
    for prod_def in find_all_elements(machine, 'ProductDefinition', ns):
        prod_key = get_text(prod_def, 'ProductKey', ns)
        # ProductName sitter inne i ClassifiedProductDefinition i FPR
        classified = find_element(prod_def, 'ClassifiedProductDefinition', ns)
        prod_name = ''
        if classified is not None:
            prod_name = get_text(classified, 'ProductName', ns)
        if not prod_name:
            prod_name = get_text(prod_def, 'ProductName', ns)
        if prod_key and prod_name:
            fpr_product_names[prod_key] = prod_name
            fpr_sort_row = {
                'sortiment_id': f"{maskin_id}_{prod_key}",
                'product_key': prod_key,
                'namn': prod_name,
                'maskin_id': maskin_id
            }
            # Samma fält som HPR-vägen. dim_sortiment delas av båda filtyperna
            # — läses de bara på ena hållet blir innehållet beroende av vilken
            # fil som kom sist.
            fpr_sort_row.update(las_produktfalt(prod_def, ns))
            data['sortiment'].append(fpr_sort_row)

    # Bygg location -> obj_key lookup + avlägg-destinationer från LocationDefinition
    location_obj_map = {}
    for loc_def in find_all_elements(machine, 'LocationDefinition', ns):
        loc_key = get_text(loc_def, 'LocationKey', ns)
        obj_key_loc = get_text(loc_def, 'ObjectKey', ns)
        if loc_key and obj_key_loc:
            location_obj_map[loc_key] = obj_key_loc
        # Avlägg-koordinater till dim_destination
        if loc_key:
            loc_name = get_text(loc_def, 'LocationName', ns) or ''
            loc_lat = None
            loc_lon = None
            loc_coords = find_element(loc_def, 'LocationCoordinates', ns)
            if loc_coords is not None:
                loc_lat = safe_float(get_text(loc_coords, 'Latitude', ns))
                loc_lon = safe_float(get_text(loc_coords, 'Longitude', ns))
            # fallback: direkt under LocationDefinition
            if loc_lat is None:
                loc_lat = safe_float(get_text(loc_def, 'Latitude', ns))
            if loc_lon is None:
                loc_lon = safe_float(get_text(loc_def, 'Longitude', ns))
            data['destinationer'].append({
                'destination_id': loc_key,
                'namn': loc_name,
                'latitude': loc_lat,
                'longitude': loc_lon,
            })

    # Bygg DeliveryKey -> ProductKey lookup
    delivery_product_map = {}
    for del_def in find_all_elements(machine, 'DeliveryDefinition', ns):
        del_key = get_text(del_def, 'DeliveryKey', ns)
        prod_key_del = get_text(del_def, 'ProductKey', ns)
        if del_key and prod_key_del:
            delivery_product_map[del_key] = prod_key_del

    # === DESTINATIONER ===
    # FPR-filer har destinationer inuti DeliveryDefinition/DeliveryDestination,
    # inte som separata DestinationDefinition-element.
    seen_dest_keys = set()
    for del_def in find_all_elements(machine, 'DeliveryDefinition', ns):
        del_dest = find_element(del_def, 'DeliveryDestination', ns)
        if del_dest is not None:
            dest_key = get_text(del_dest, 'DestinationKey', ns)
            if dest_key and dest_key not in seen_dest_keys:
                seen_dest_keys.add(dest_key)
                data['destinationer'].append({
                    'destination_id': f"{maskin_id}_{dest_key}",
                    'namn': get_text(del_dest, 'DestinationName', ns) or '',
                    'mottagningsnummer': get_text(del_dest, 'DestinationUserID', ns) or ''
                })

    # Fallback: sök även DestinationDefinition (äldre format)
    for dest_def in find_all_elements(machine, 'DestinationDefinition', ns):
        dest_key = get_text(dest_def, 'DestinationKey', ns)
        if dest_key and dest_key not in seen_dest_keys:
            seen_dest_keys.add(dest_key)
            data['destinationer'].append({
                'destination_id': f"{maskin_id}_{dest_key}",
                'namn': get_text(dest_def, 'DestinationName', ns) or '',
                'mottagningsnummer': get_text(dest_def, 'DestinationUserID', ns) or ''
            })

    # Skapa lookup för dest_key -> namn (utan maskin_id-prefix)
    dest_names = {}
    for d in data['destinationer']:
        # destination_id = "maskin_id_dest_key", plocka ut sista delen
        parts = d['destination_id'].split('_')
        dk = parts[-1] if parts else ''
        dest_names[dk] = d['namn']
    
    # === LASS ===
    for load in find_all_elements(machine, 'Load', ns):
        load_num = safe_int(get_text(load, 'LoadNumber', ns))
        op_key = get_text(load, 'OperatorKey', ns)
        distance = safe_int(get_text(load, 'DistanceFromLastUnloading', ns))
        
        # Tider
        loading_time_str = get_text(load, 'LoadingTime', ns)
        unloading_time_str = get_text(load, 'UnloadingTime', ns)
        loading_dt = parse_datetime(loading_time_str)
        unloading_dt = parse_datetime(unloading_time_str)
        
        # Hämta volym och objekt från PartialLoad
        total_volym = 0.0
        obj_key = None
        dest_key = None
        
        lass_sortiment = []
        
        for partial in find_all_elements(load, 'PartialLoad', ns):
            location_key = get_text(partial, 'LocationKey', ns)
            delivery_key_partial = get_text(partial, 'DeliveryKey', ns)
            # ProductKey via DeliveryKey -> ProductKey mapping (Ponsse FPR)
            product_key = get_text(partial, 'ProductKey', ns)
            if not product_key and delivery_key_partial:
                product_key = delivery_product_map.get(delivery_key_partial)
            product_name = fpr_product_names.get(product_key, get_text(partial, 'ProductName', ns))
            # Hämta obj_key via LocationKey -> ObjectKey
            if not obj_key and location_key:
                obj_key = location_obj_map.get(location_key)
            
            # Destination
            dest_key_temp = get_text(partial, 'DestinationKey', ns) or delivery_key_partial
            if dest_key_temp:
                dest_key = dest_key_temp
            
            # Volym. Verifierat 2026-08-22 mot 60 skarpa FPR-filer (1 338
            # volymtripplar): varje PartialLoad har loadVolumeCategory på
            # samtliga LoadVolume — "Volume, m3sob", "Volume, m3sub" och
            # "Solid volume of bundles ..., m3". Kategorigrenen nedan är alltså
            # den som körs, och den läser rätt fält.
            #
            # (Att m3sob och m3sub innehåller samma tal i de filerna är hur
            # maskinen rapporterar, inte något parsern gör. Rör inte det här.)
            load_volumes = [safe_float(v.text) for v in find_all_elements(partial, 'LoadVolume', ns)]
            volym_sob = 0.0
            volym_sub = 0.0
            if load_volumes:
                # Kolla om kategori finns
                has_category = any(get_attr(v, 'loadVolumeCategory') 
                                   for v in find_all_elements(partial, 'LoadVolume', ns))
                if has_category:
                    for vol_elem in find_all_elements(partial, 'LoadVolume', ns):
                        cat = get_attr(vol_elem, 'loadVolumeCategory').lower()
                        val = safe_float(vol_elem.text)
                        if 'm3sob' in cat:
                            volym_sob = val
                        elif 'm3sub' in cat:
                            volym_sub = val
                else:
                    # Ingen kategori — ska inte hända. Gissa INTE.
                    #
                    # Den gamla koden tog index 0 som sob, index 1 som sub, och
                    # vid ett enda värde skrev den samma tal i BÅDA. Det är ett
                    # påhittat värde i en namngiven kolumn: ingen läsare kan se
                    # att m3sub egentligen var okänd.
                    #
                    # Nu: sob får första värdet (lasset ska inte försvinna),
                    # sub lämnas None = okänd. None skiljer sig från 0.0, som
                    # skulle betyda "noll under bark" — ett annat påstående.
                    volym_sob = load_volumes[0]
                    volym_sub = None
                    logger.error(
                        f"  {filnamn}: LoadVolume utan loadVolumeCategory "
                        f"({len(load_volumes)} värden) — m3sub lämnas okänd. "
                        f"Maskinen exporterar i ett format parsern inte känner igen.")
                total_volym += volym_sob

            # (volym_sub or 0): fallbacken kan ge None, och None > 0 kastar.
            if (volym_sob > 0 or (volym_sub or 0) > 0) and product_key:
                lass_sortiment.append({
                    'sortiment_id': f"{maskin_id}_{product_key}",
                    'sortiment_namn': product_name,
                    'volym_m3sob': volym_sob,
                    'volym_m3sub': volym_sub
                })
        
        # Hitta ObjectKey via LocationDefinition
        if not obj_key:
            for loc_def in find_all_elements(machine, 'LocationDefinition', ns):
                obj_key_from_loc = get_text(loc_def, 'ObjectKey', ns)
                if obj_key_from_loc:
                    obj_key = obj_key_from_loc
                    break
        
        datum = unloading_dt.date() if unloading_dt else (loading_dt.date() if loading_dt else None)
        
        total_volym_sub = sum(s['volym_m3sub'] for s in lass_sortiment if s.get('volym_m3sub'))
        objekt_id_lass = obj_key_map.get(obj_key) if obj_key else None

        lass_data = {
            'datum': datum,
            'maskin_id': maskin_id,
            'operator_id': op_id_for_key(op_key, 'lass'),
            'objekt_id': objekt_id_lass,
            'lass_nummer': load_num,
            'volym_m3sob': total_volym,
            'volym_m3sub': total_volym_sub,
            'korstracka_m': distance,
            # Verkligt UTC-ögonblick (offseten ur filen), inte maskinens lokala klockslag lagrat som UTC. datum ovan är
            # fortfarande den lokala dagen. tid_ar_utc skiljer nya rader från de äldre (migration 20261019073645_fpr_tider_utc).
            'lastnings_tid': parse_tid_utc(loading_time_str),
            'lossnings_tid': parse_tid_utc(unloading_time_str),
            'tid_ar_utc': True,
            'destination_id': f"{maskin_id}_{dest_key}" if dest_key else None,
            'destination_namn': dest_names.get(dest_key, ''),
            'filnamn': filnamn,
            'sortiment': lass_sortiment
        }
        data['lass'].append(lass_data)
    
    total_volym = sum(l['volym_m3sob'] for l in data['lass'])
    logger.info(f"  Lass: {len(data['lass'])} st, Total volym: {total_volym:.1f} m³")

    # === FORWARDING STATUS (total skotnings tid per sortiment) ===
    for fs in find_all_elements(machine, 'ForwardingStatus', ns):
        loc_key_fs = get_text(fs, 'LocationKey', ns)
        del_key_fs = get_text(fs, 'DeliveryKey', ns)
        start_str = get_text(fs, 'ForwardStartDate', ns)
        end_str = get_text(fs, 'ForwardEndDate', ns)
        
        obj_key_fs = location_obj_map.get(loc_key_fs) if loc_key_fs else None
        objekt_id_fs = obj_key_map.get(obj_key_fs) if obj_key_fs else None
        prod_key_fs = delivery_product_map.get(del_key_fs) if del_key_fs else None
        sortiment_namn_fs = fpr_product_names.get(prod_key_fs, '') if prod_key_fs else ''
        
        if objekt_id_fs and start_str:
            data['skotning_status'].append({
                'maskin_id': maskin_id,
                'objekt_id': objekt_id_fs,
                'sortiment_id': f"{maskin_id}_{prod_key_fs}" if prod_key_fs else None,
                'sortiment_namn': sortiment_namn_fs,
                'start_tid': parse_tid_utc(start_str),
                'slut_tid': parse_tid_utc(end_str) if end_str else None,
                'tid_ar_utc': True,
                'filnamn': filnamn
            })

    return data

# ============================================================
# SPARA TILL SUPABASE
# ============================================================

def insert_if_not_exists(table: str, data: List[Dict], filnamn_key: str = 'filnamn'):
    """Insert rader om filnamnet inte redan finns i tabellen"""
    if not data:
        return 0
    
    try:
        # Hämta filnamn från första raden
        filnamn = data[0].get(filnamn_key)
        if not filnamn:
            return upsert_data(table, data)
        
        # Kolla om filnamnet redan finns
        check_response = requests.get(
            f"{SUPABASE_URL}/rest/v1/{table}?{filnamn_key}=eq.{filnamn}&select={filnamn_key}&limit=1",
            headers=SUPABASE_HEADERS,
            timeout=10
        )
        if check_response.status_code == 200 and check_response.json():
            logger.info(f"  {table}: filnamn redan finns, hoppar över")
            return len(data)  # Räknas som OK
        
        # Gör vanlig insert utan on_conflict
        return upsert_data(table, data)
    except Exception as e:
        logger.error(f"  Fel vid insert_if_not_exists för {table}: {e}")
        return 0


FONSTER_FALT = ('dia_min_top_mm', 'dia_max_mm', 'dia_max_butt_mm',
                'dia_under_bark', 'langd_min_cm', 'langd_max_cm')


def _fonster_text(v):
    """Värde som text — historiken lagrar både heltal och boolean i samma kolumn."""
    return None if v is None else str(v)


def planera_fonsterbyten(rader: List[Dict], befintliga: Dict[tuple, Dict],
                         historik: Dict[tuple, List[Dict]]) -> Dict[str, Any]:
    """Ren funktion: vad ska skrivas, vad är oförändrat, vad har bytt fönster.

    byten[i] = {'rad', 'gammal', 'forandringar': [(falt, fran, till)], 'flipflop': [falt]}.
    Ett fält 'hoppar fram och tillbaka' när det nya värdet är ett värde som fältet
    redan har lämnat tidigare (står som fran_varde i historiken för samma
    objekt, sortiment och fält).
    """
    nya, byten, oforandrade = [], [], 0
    for r in rader:
        nyckel = (r['objekt_id'], r['sortiment_id'])
        gammal = befintliga.get(nyckel)
        if gammal is None:
            nya.append(r)
            continue
        forandringar = [(f, gammal.get(f), r.get(f)) for f in FONSTER_FALT
                        if f in r and gammal.get(f) != r.get(f)]
        if not forandringar:
            oforandrade += 1
            continue
        lamnade: Dict[str, set] = defaultdict(set)
        for h in historik.get(nyckel, []):
            lamnade[h.get('falt')].add(h.get('fran_varde'))
        flipflop = [f for f, _, till in forandringar if _fonster_text(till) in lamnade.get(f, ())]
        byten.append({'rad': r, 'gammal': gammal, 'forandringar': forandringar, 'flipflop': flipflop})
    return {'nya': nya, 'byten': byten, 'oforandrade': oforandrade}


def _las_fonsterhistorik(objekt_ids: List[str]) -> Dict[tuple, List[Dict]]:
    """Historiken för objekten, per (objekt, sortiment). Tom vid fel — då kan
    en pendling inte upptäckas, men bytet i sig hanteras ändå."""
    historik: Dict[tuple, List[Dict]] = defaultdict(list)
    try:
        for i in range(0, len(objekt_ids), 50):
            grupp = ','.join('"%s"' % o.replace('"', '') for o in objekt_ids[i:i + 50])
            resp = requests.get(
                f"{SUPABASE_URL}/rest/v1/dim_objekt_sortiment_fonster_historik"
                f"?select=objekt_id,sortiment_id,falt,fran_varde&objekt_id=in.({grupp})",
                headers=SUPABASE_HEADERS, timeout=20)
            if resp.status_code == 200:
                for h in resp.json():
                    historik[(h['objekt_id'], h['sortiment_id'])].append(h)
    except Exception as e:
        logger.warning("Kunde inte läsa apteringsfönstrets historik: %s", e)
    return historik


def _skriv_fonsterhistorik(byte: Dict[str, Any], filnamn: str) -> bool:
    """Sparar det gamla värdet. True bara om raderna verkligen nådde tabellen —
    annars får fönstret inte bytas (då försvinner det gamla värdet spårlöst)."""
    r = byte['rad']
    rader = [{'objekt_id': r['objekt_id'], 'sortiment_id': r['sortiment_id'],
              'falt': f, 'fran_varde': _fonster_text(fran), 'till_varde': _fonster_text(till),
              'filnamn': filnamn} for f, fran, till in byte['forandringar']]
    try:
        resp = requests.post(
            f"{SUPABASE_URL}/rest/v1/dim_objekt_sortiment_fonster_historik",
            headers=SUPABASE_HEADERS, json=rader, timeout=20)
        return 200 <= resp.status_code < 300
    except Exception as e:
        logger.warning("Kunde inte skriva apteringsfönstrets historik: %s", e)
        return False


def spara_apteringsfonster(rader: List[Dict], filnamn: str):
    """Skriver fönstret per (objekt, sortiment). Maskinens fil gäller.

    Ändras ett fönster som redan står där (prislistbyte, maskinens egen
    justering) skrivs det nya värdet, men först sparas det gamla i
    dim_objekt_sortiment_fonster_historik (vad, från, till, fil, tid) och bytet
    loggas som INFO — inte som importfel, så datahälsan inte larmar på varje
    timfil. Larm (felkod FONSTER_FLIPFLOP) bara när ett fält går tillbaka till
    ett värde det redan lämnat.

    Går historiken inte att skriva (tabellen saknas) byts INTE fönstret: det
    gamla värdet får aldrig försvinna spårlöst. Då gäller den gamla regeln —
    avvikelsen går till import_fel som FONSTER_BYTTE.
    """
    if not rader:
        return (0, 0, 0)
    objekt_ids = sorted({r['objekt_id'] for r in rader})
    befintliga: Dict[tuple, Dict] = {}
    try:
        for i in range(0, len(objekt_ids), 50):
            grupp = ','.join('"%s"' % o.replace('"', '') for o in objekt_ids[i:i + 50])
            resp = requests.get(
                f"{SUPABASE_URL}/rest/v1/dim_objekt_sortiment_fonster"
                f"?select=*&objekt_id=in.({grupp})",
                headers=SUPABASE_HEADERS, timeout=20)
            if resp.status_code == 200:
                for rad in resp.json():
                    befintliga[(rad['objekt_id'], rad['sortiment_id'])] = rad
    except Exception as e:
        logger.warning("Kunde inte läsa befintliga apteringsfönster: %s", e)

    historik = _las_fonsterhistorik(objekt_ids) if befintliga else {}
    plan = planera_fonsterbyten(rader, befintliga, historik)
    att_skriva = list(plan['nya'])
    bytten = 0
    for b in plan['byten']:
        r = b['rad']
        bytten += 1
        beskrivning = f"{r['objekt_id']} / {r['sortiment_id']}: " + '; '.join(
            f"{f}: {fran} -> {till}" for f, fran, till in b['forandringar'])
        if not _skriv_fonsterhistorik(b, filnamn):
            _rapportera_import_fel(
                'dim_objekt_sortiment_fonster', filnamn, 1, 'FONSTER_BYTTE',
                beskrivning + ' (historiktabellen kunde inte skrivas — fönstret byttes inte)')
            logger.warning("Apteringsfönstret bytte för %s men historiken kunde inte skrivas: %s",
                           r['sortiment_id'], beskrivning)
            continue
        logger.info("Apteringsfönstret ändrat enligt %s — %s", filnamn, beskrivning)
        att_skriva.append(dict(r, uppdaterad=datetime.now(timezone.utc).isoformat()))
        if b['flipflop']:
            _rapportera_import_fel(
                'dim_objekt_sortiment_fonster', filnamn, 1, 'FONSTER_FLIPFLOP',
                beskrivning + ' — går tillbaka till ett värde som fältet redan lämnat ('
                + ', '.join(b['flipflop']) + ')')
            logger.warning("Apteringsfönstret pendlar för %s / %s: %s",
                           r['objekt_id'], r['sortiment_id'], ', '.join(b['flipflop']))
    # Tre tal, inte ett. "0 skrivna" betyder antingen att allt redan stod där
    # eller att skrivningen dog — och de två får aldrig se likadana ut för den
    # som läser utfallet.
    if not att_skriva:
        return (0, plan['oforandrade'], bytten)
    return (upsert_nyckelgrupperat('dim_objekt_sortiment_fonster', att_skriva,
                                   ['objekt_id', 'sortiment_id']),
            plan['oforandrade'], bytten)


def _rapportera_import_fel(tabell: str, filnamn, antal: int, felkod, feltext):
    """Skriv ett tabellskrivfel till import_fel — så datatapp SYNS i
    datahälsan och gap_check i stället för att dö i en oläst logg
    (Wisent-läxan 21/7: felet loggades men ingen såg det).
    Fail-soft: fel-rapportering får ALDRIG fälla importen, och aldrig
    rekursera på sig själv."""
    if tabell == 'import_fel':
        return
    try:
        requests.post(
            f"{SUPABASE_URL}/rest/v1/import_fel",
            headers=SUPABASE_HEADERS,
            json={'tabell': tabell,
                  'filnamn': filnamn,
                  'antal_rader': antal,
                  'felkod': str(felkod)[:50],
                  'feltext': str(feltext)[:500]},
            timeout=15)
    except Exception:
        pass


def upsert_data(table: str, data: List[Dict], unique_columns: List[str] = None, on_conflict: str = 'merge'):
    """Upsert data till Supabase via REST API. on_conflict: 'merge' or 'ignore'"""
    if not data:
        return 0
    
    try:
        # Opti-tider: väggklocka → verkligt UTC + tid_ar_utc = true (nya dictar, anroparens rader rörs inte)
        data = konvertera_opti_tider(table, data)
        # Konvertera datetime till ISO-format och ersätt None med null-kompatibelt
        for row in data:
            for key, value in list(row.items()):
                if isinstance(value, datetime):
                    row[key] = value.isoformat()
                elif hasattr(value, 'isoformat'):
                    row[key] = str(value)

        # Normalisera alla rader till samma kolumner (Supabase kräver detta)
        # Samla alla unika nycklar från alla rader
        all_keys = set()
        for row in data:
            all_keys.update(row.keys())
        
        # Se till att alla rader har samma nycklar, sätt None för saknade
        normalized = []
        for row in data:
            normalized_row = {k: row.get(k, None) for k in all_keys}
            # Behåll alla nycklar - ta INTE bort None, Supabase kräver identiska nycklar per batch
            normalized.append(normalized_row)
        
        # Kontrollera att alla rader nu har samma nycklar
        if normalized:
            first_keys = set(normalized[0].keys())
            for i, row in enumerate(normalized):
                if set(row.keys()) != first_keys:
                    # Fyll på med None för saknade nycklar
                    for k in first_keys:
                        if k not in row:
                            row[k] = None

        headers = dict(SUPABASE_HEADERS)
        
        if unique_columns:
            url = f"{SUPABASE_URL}/rest/v1/{table}?on_conflict={','.join(unique_columns)}"
            headers["Prefer"] = f"resolution={'ignore-duplicates' if on_conflict == 'ignore' else 'merge-duplicates'}"
        else:
            url = f"{SUPABASE_URL}/rest/v1/{table}"
        
        response = requests.post(
            url,
            json=normalized,
            headers=headers,
            timeout=30
        )
        
        if response.status_code in [200, 201, 204]:
            return len(normalized)
        else:
            logger.error(f"  Fel vid sparande till {table}: {response.status_code} - {response.text[:200]}")
            if table in OPTI_TIDSKOLUMNER and 'tid_ar_utc' in (response.text or ''):
                logger.error("  → Databasen saknar kolumnen tid_ar_utc: migrationerna …_opti_tider_utc_*.sql ska köras FÖRE den här importen.")
            _rapportera_import_fel(
                table,
                normalized[0].get('filnamn') if normalized else None,
                len(normalized), response.status_code, response.text)
            return 0
    except Exception as e:
        logger.error(f"  Fel vid sparande till {table}: {e}")
        fil = None
        try:
            fil = data[0].get('filnamn') if data and isinstance(data[0], dict) else None
        except Exception:
            pass
        _rapportera_import_fel(table, fil, len(data), type(e).__name__, e)
        return 0

# ── dim_objekt-skrivpolicy ────────────────────────────────────────────────
# GRUNDREGEL: maskindata FYLLER LUCKOR — den skriver aldrig över mänsklig
# kunskap. Martin rättade namn manuellt och nästa kumulativa fil skrev över
# dem, om och om igen. Aldrig mer.
#
# Skyddade fält (import får bara fylla tomma):
#   bolag, skogsagare, saljare, vo_nummer, latitude, longitude
# latitude/longitude: koordinaten importen bär är skotarens registrerade avlägg
# (FPR LocationDefinition) — bra som FÖRSTA värde för ett nytt objekt, men
# Martins handsatta avläggskoordinat (Rössmåla 14 aug) skrevs över varje timme
# när skotarfilen importerades om. Nu: fyll bara tom koordinat, aldrig ersätt.
# vo_nummer: Martin sätter egna VO (t.ex. "P-1013") som limmar ihop
# skördare+skotare på privata objekt — de får aldrig skrivas över av
# maskinens ContractNumber/ObjectUserID. OBS: vo ingår i objekt_id-BYGGET
# för NYA rader, men en befintlig rads objekt_id muteras aldrig — skyddet
# bryter inga kopplingar (fakta pekar på objekt_id, inte vo).
# object_name har en extra regel: ett befintligt TIDSSTÄMPEL-namn får
# ersättas av ett riktigt namn (uppgradering), men ett riktigt namn rörs
# aldrig. (huvudtyp/inkopare/atgard/exkludera skickas aldrig av importen —
# de är redan helt manuella.)
# Fält importen äger fritt: start_date, end_date, areal_ha, certifiering,
# cutting_method, objektnr m.fl. (INTE koordinater eller avverkningsform längre.)
#
# REGEL FÖR OBJEKTETS KOORDINAT (beslutad 2026-09-04, Rössmåla-fallet):
#   Skotarens FÖRSTA avlägg är objektets koordinat.
#   En människa får ändra den.
#   Importen får aldrig.
# Varför: koordinaten används för km-beräkning (hem → avlägg → hem) och måste
# vara en punkt man kan köra bil till. Skotarens första avlägg ligger vid vägen;
# senare platser kan ligga inne i beståndet (ingen väg → ORS "ej routbar" → 0 km
# för föraren). Martins handsatta rättelse (14 aug) skrevs över varje timme av
# omimporterade skotarfiler. Därför är latitude/longitude skyddade: importen
# fyller bara när koordinat saknas helt.
# avverkningsform sedan A' (#499): fylls av trakt-importen/auto-ifyllning (B) och
# rättas för hand — ett maskinvärde får aldrig skriva över det. Utan skyddet vann
# nästa HPR/FPR-fil (bara tomt filtrerades, inte överskrivning).
SKYDDADE_OBJEKTFALT = ('bolag', 'skogsagare', 'saljare', 'vo_nummer', 'latitude', 'longitude', 'avverkningsform')
def _arv_skotartilldelning(nyfodda: List[str]):
    """Nyfödda dim_objekt-rader ärver Martins planerade skotare EN gång.

    objekt.skotare_maskin_id (planeringen) -> dim_objekt.tilldelad_skotare.
    Matchar på dim_objekt_id (FK = sanningskällan) eller exakt vo_nummer.

    Skriver ALDRIG över ett satt tilldelad_skotare — filtret
    tilldelad_skotare=is.null gör det i databasen, så en mänsklig ändring
    vinner även om den skedde mellan läsning och skrivning.

    Engångshändelse vid födsel. Ingen läs-tid-fallback: vyerna läser bara
    dim_objekt.tilldelad_skotare (ett begrepp = ett ställe). Misslyckas arvet
    loggas det — objektet hamnar under "Ej tilldelad" tills någon tilldelar.
    """
    if not nyfodda:
        return
    try:
        # Planeringsrader med skotare satt
        resp = requests.get(
            f"{SUPABASE_URL}/rest/v1/objekt",
            params={'skotare_maskin_id': 'not.is.null',
                    'select': 'dim_objekt_id,vo_nummer,skotare_maskin_id'},
            headers=SUPABASE_HEADERS, timeout=30)
        if resp.status_code != 200:
            logger.warning("  tilldelad_skotare: kunde inte lasa planeringen — arv hoppas over")
            return
        plan = resp.json() or []
        per_fk = {p['dim_objekt_id']: p['skotare_maskin_id']
                  for p in plan if p.get('dim_objekt_id')}
        per_vo = {p['vo_nummer']: p['skotare_maskin_id']
                  for p in plan if p.get('vo_nummer') and not p.get('dim_objekt_id')}
        if not per_fk and not per_vo:
            return

        # VO för de nyfödda raderna (behovs for vo-fallbacken)
        id_list = ','.join(f'"{i}"' for i in nyfodda)
        r2 = requests.get(
            f"{SUPABASE_URL}/rest/v1/dim_objekt",
            params={'objekt_id': f'in.({id_list})', 'select': 'objekt_id,vo_nummer'},
            headers=SUPABASE_HEADERS, timeout=30)
        vo_per_id = {r['objekt_id']: r.get('vo_nummer')
                     for r in (r2.json() or [])} if r2.status_code == 200 else {}

        for oid in nyfodda:
            skotare = per_fk.get(oid) or per_vo.get(vo_per_id.get(oid))
            if not skotare:
                continue
            enc = requests.utils.quote(str(oid), safe='')
            resp3 = requests.patch(
                f"{SUPABASE_URL}/rest/v1/dim_objekt"
                f"?objekt_id=eq.{enc}&tilldelad_skotare=is.null",
                headers={**SUPABASE_HEADERS, 'Prefer': 'return=representation'},
                json={'tilldelad_skotare': skotare}, timeout=30)
            if resp3.status_code == 200 and (resp3.json() or []):
                logger.info(f"  tilldelad_skotare: {oid} arvde {skotare} fran planeringen")
    except Exception as e:
        logger.warning(f"  tilldelad_skotare: arv hoppades over ({e})")

def _kopplas_till_befintligt_objekt(vo, maskin_id, namn) -> bool:
    """True om ett nummer utan egen objekt-rad ändå hör till ett befintligt objekt (extra nummer, eller namnet
    träffar exakt ett objekt) — då skapas ingen ny stub-rad, som annars skulle bli en dubblett med samma namn
    och göra namnmatchningen tvetydig. Läsfel → False (som förut)."""
    if objekt_koppling is None:
        return False
    try:
        if objekt_koppling.hitta_alias(objekt_koppling.las_alias(requests, SUPABASE_URL, SUPABASE_HEADERS), vo, None):
            logger.info(f"Steg B skapar inget objekt för {vo}: numret är ett extra nummer på ett befintligt objekt")
            return True
        traff, orsak = objekt_koppling.hitta_objekt_via_namn(
            namn, objekt_koppling.las_objekt(requests, SUPABASE_URL, SUPABASE_HEADERS))
        if traff is not None:
            logger.info(f"Steg B skapar inget objekt för {vo}: namnet hör till ett befintligt objekt ({orsak})")
            return True
    except Exception as e:
        logger.warning(f"  Steg B: kopplingskontroll för {vo} misslyckades ({e}) — fortsätter som förut")
    return False

def _sakerstall_objekt_rad(nyfodda, objekt_rows):
    """Steg B: en NYFÖDD dim_objekt-rad MED kontraktsnr och UTAN objekt-rad → skapa en
    objekt-rad (status 'pagaende', saknar_planering=true) så filens produktion får ett
    hem. Kör bara på nyfödda (aldrig historiska objekt → inga historiska stubbar) och
    ÄNDRAR aldrig en befintlig objekt-rad. Utan kontraktsnr skapas inget (koppling sker
    redan vid nyckel-upplägget via los_upp_objekt_id; annars förblir produktionen hemlös)."""
    if not nyfodda:
        return
    by_id = {o['objekt_id']: o for o in objekt_rows if o.get('objekt_id')}
    for oid in nyfodda:
        o = by_id.get(oid)
        if not o or not _har_kontraktsnr(o.get('vo_nummer')):
            continue
        vo = str(o['vo_nummer'])
        try:
            enc = requests.utils.quote(vo, safe='')
            r = requests.get(
                f"{SUPABASE_URL}/rest/v1/objekt"
                f"?or=(vo_nummer.eq.{enc},kontraktsnummer.eq.{enc})&select=id&limit=1",
                headers=SUPABASE_HEADERS, timeout=30)
            if r.status_code == 200 and (r.json() or []):
                continue  # objekt-rad finns redan → rör aldrig
            if _kopplas_till_befintligt_objekt(vo, o.get('maskin_id'), o.get('object_name')):
                continue  # numret är ett extra nummer på, eller namnet träffar exakt ETT, befintligt objekt → ingen dubblett
            namn = o.get('object_name')
            if ar_tidsstampelnamn(namn):
                namn = None  # aldrig ett klockslag som namn
            ar = manad = None
            sd = o.get('start_date')
            if sd is not None:
                try:
                    d = sd.date() if hasattr(sd, 'date') else None
                    if d:
                        ar, manad = d.year, d.month
                except Exception:
                    pass
            rad = {'vo_nummer': vo, 'kontraktsnummer': vo, 'namn': namn,
                   'status': 'pagaende', 'saknar_planering': True,
                   'skordare_maskin_id': o.get('maskin_id'), 'dim_objekt_id': oid,
                   'ar': ar, 'manad': manad}
            dstr = f"{ar}-{manad:02d}" if (ar and manad) else (_datum_iso(sd) or '?')
            logger.info(f"Steg B {'skapade' if STEG_B_LAGE == 'skriv' else '[logga] skulle skapat'} objekt: {namn} {vo} {o.get('maskin_id')} {dstr}")
            if STEG_B_LAGE != 'skriv':
                continue  # logga: skriv inget till objekt
            resp = requests.post(
                f"{SUPABASE_URL}/rest/v1/objekt",
                headers={**SUPABASE_HEADERS, 'Prefer': 'return=minimal'},
                json={k: v for k, v in rad.items() if v is not None}, timeout=30)
            if resp.status_code not in (200, 201):
                logger.warning(f"Steg B: POST objekt {vo} misslyckades: {resp.status_code} {resp.text[:120]}")
        except Exception as e:
            logger.warning(f"  Steg B: skapa objekt {vo} hoppades över ({e})")

def upsert_dim_objekt(objekt_rows: List[Dict]) -> int:
    """ALL skrivning till dim_objekt går genom denna (MOM/HPR/FPR).
    Upsertar per rad (aldrig batch — batch-normalisering fyller None som
    skulle nolla kolumner). Returnerar antal sparade rader."""
    if not objekt_rows:
        return 0

    # Hämta befintliga rader för skydds-jämförelsen
    ids = sorted({o['objekt_id'] for o in objekt_rows if o.get('objekt_id')})
    befintliga = {}
    hamtning_ok = True
    try:
        id_list = ','.join(f'"{i}"' for i in ids)
        resp = requests.get(
            f"{SUPABASE_URL}/rest/v1/dim_objekt",
            params={'objekt_id': f'in.({id_list})',
                    # MÅSTE innehålla varje fält i SKYDDADE_OBJEKTFALT — ett fält
                    # som inte läses ser alltid tomt ut och skyddet blir verkningslöst.
                    'select': 'objekt_id,object_name,bolag,skogsagare,saljare,vo_nummer,latitude,longitude,avverkningsform'},
            headers=SUPABASE_HEADERS, timeout=30)
        if resp.status_code == 200:
            for rad in resp.json():
                befintliga[rad['objekt_id']] = rad
        else:
            hamtning_ok = False
    except Exception:
        hamtning_ok = False
    if not hamtning_ok:
        # Kan vi inte läsa befintligt kan vi inte veta vad som är mänskligt
        # underhållet -> skicka INGA skyddade fält alls (fail-safe: hellre
        # missad uppdatering än överskriven rättning). Larm i loggen.
        logger.warning("  dim_objekt: kunde inte läsa befintliga rader — "
                       "skyddade fält (namn/bolag/skogsägare) hoppas över denna körning")

    sparade = 0
    # Nyfodda rader (fanns inte fore denna korning). Kraver att lasningen av
    # befintliga lyckades — annars vet vi inte vad som ar nytt och avstar.
    nyfodda: List[str] = []
    for obj in objekt_rows:
        # Nulla aldrig: skicka bara fält med värde
        clean = {k: v for k, v in obj.items() if v not in (None, '')}
        clean['objekt_id'] = obj['objekt_id']
        clean['maskin_id'] = obj.get('maskin_id', '')

        ex = befintliga.get(obj.get('objekt_id'))
        if ex is not None:
            for falt in SKYDDADE_OBJEKTFALT:
                if falt in clean and ex.get(falt) not in (None, ''):
                    clean.pop(falt)  # fyll bara luckor
            if 'object_name' in clean:
                if not ar_tidsstampelnamn(ex.get('object_name')):
                    clean.pop('object_name')  # riktigt namn — rörs aldrig
                elif ar_tidsstampelnamn(clean['object_name']):
                    clean.pop('object_name')  # nytt är inte bättre
        elif not hamtning_ok:
            for falt in SKYDDADE_OBJEKTFALT + ('object_name',):
                clean.pop(falt, None)

        if upsert_data('dim_objekt', [clean], ['objekt_id']) > 0:
            sparade += 1
            if ex is None and hamtning_ok:
                nyfodda.append(obj['objekt_id'])

    # Skotartilldelning foljer med fran planeringen vid FODSEL — sa Martins
    # planering inte tappas nar maskindatan skapar objektets dim_objekt-rad.
    _arv_skotartilldelning(nyfodda)
    _sakerstall_objekt_rad(nyfodda, objekt_rows)
    return sparade

# Fält som en ombyggnad ALDRIG får röra på en skyddad dag (tid + bekräftelse).
# arbetad_min är genererad i DB men listas för tydlighet — vi PATCHar den aldrig.
_ARBETSDAG_TIDSFALT = ('start_tid', 'slut_tid', 'rast_min', 'arbetad_min')
# Tomma fält som FÅR kompletteras även på en skyddad dag (ifyllnad, ej
# överskrivning — bevarar #312: bekräftelse med maskin_id=NULL läks i efterhand).
_ARBETSDAG_KOMPLETTFALT = ('maskin_id', 'objekt_id')


def upsert_arbetsdag(rows: List[Dict]) -> int:
    """Central, skyddad skrivväg för arbetsdag — ETT ställe för skyddet.

    Regel (samma oavsett anropspunkt): en rad vars BEFINTLIGA DB-rad har
    redigerad=true ELLER bekraftad=true är SKYDDAD. På en skyddad dag rörs
    ALDRIG tider (start_tid/slut_tid/rast_min/arbetad_min) eller bekräftelse.
    MEN tomma fält (maskin_id/objekt_id = NULL) får kompletteras — det är
    ifyllnad, inte överskrivning (#312: en dag kan bekräftas innan skiftet
    importerats och då sakna maskin). Oskyddade/nya rader upsert:as fullt ut.

    MASKIN OCH OBJEKT ÄR IFYLLNAD, ALDRIG ERSÄTTNING — på ALLA befintliga rader,
    skyddade eller inte (Martin 2026-10-02). Joacims 2 okt: skalraden från
    "Arbete" 07:47 (planering, perioder i extra_tid) var oskyddad och skrevs
    över helt när Scorpion loggade in 09:52 — dagen fick maskinens objekt och
    planeringstimmarna såg ut att höra till skördarens trakt. Regeln nu:
      - maskin_id/objekt_id sätts bara där DB-raden har NULL;
      - en dag vars perioder (extra_tid) redan bär ett objekt räknas som
        ifylld — objekt_id lämnas då orörd (perioderna är dagens objekt,
        maskindelens objekt finns i fakt_tid).
    Tider (start/slut/rast) på en OSKYDDAD rad fylls fortfarande ur maskinen.

    Loggar (INFO) varje gång skyddet hindrar en tid-överskrivning, så att man
    kan se i drift att det verkar — tyst skydd går inte att verifiera.

    Bakgrund: Vercel-synken (app/api/mom-import/route.ts) hade skyddet via sin
    delete-väg, men Python-importern (_create_arbetsdag -> upsert_data) skrev
    ALLTID över tider oavsett flaggor. Python kör oftare = gjorde skadan
    (Oskars 3 aug: rättade 16:23 -> skiftets 14:59, om och om)."""
    if not rows:
        return 0

    by_key = {(r['medarbetare_id'], str(r['datum'])): r for r in rows}
    medarb_ids = sorted({r['medarbetare_id'] for r in rows})

    # Hämta befintliga rader (flaggor + tider + kompletterbara fält)
    befintliga = {}
    for mid in medarb_ids:
        resp = requests.get(
            f"{SUPABASE_URL}/rest/v1/arbetsdag?medarbetare_id=eq.{mid}"
            f"&select=id,medarbetare_id,datum,start_tid,slut_tid,rast_min,"
            f"maskin_id,objekt_id,redigerad,bekraftad",
            headers=SUPABASE_HEADERS, timeout=30)
        if resp.status_code == 200:
            for row in resp.json():
                befintliga[(row['medarbetare_id'], str(row['datum']))] = row

    def _hhmm(v):
        return (v or '')[:5]

    # Dagar vars perioder (extra_tid) redan bär ett objekt — objekt_id på
    # arbetsdag-raden lämnas orörd där (ifylld via perioderna).
    perioder_med_objekt = set()
    for mid in medarb_ids:
        pr = requests.get(
            f"{SUPABASE_URL}/rest/v1/extra_tid?medarbetare_id=eq.{mid}&objekt_id=not.is.null"
            f"&select=medarbetare_id,datum&limit=5000",
            headers=SUPABASE_HEADERS, timeout=30)
        if pr.status_code == 200:
            for row in pr.json():
                perioder_med_objekt.add((row['medarbetare_id'], str(row['datum'])))

    def _ifyllnad(key, bef, ny):
        """maskin_id/objekt_id: behåll DB-värdet om satt; objekt_id aldrig när
        dagens perioder redan har objekt. Returnerar raden att skriva."""
        ut = dict(ny)
        if bef.get('maskin_id'):
            ut['maskin_id'] = bef['maskin_id']
        if bef.get('objekt_id'):
            ut['objekt_id'] = bef['objekt_id']
        elif key in perioder_med_objekt:
            ut['objekt_id'] = None
        for fld in _ARBETSDAG_KOMPLETTFALT:
            if (ny.get(fld) or None) != (ut.get(fld) or None):
                logger.info(
                    f"  Ifyllnad: arbetsdag {key[0]} {key[1]} behåller {fld}="
                    f"{ut.get(fld)} (maskinen sa {ny.get(fld)}) — maskin/objekt ersätts aldrig")
        return ut

    oskyddade = []  # full upsert (tider ur maskinen; maskin/objekt bara ifyllnad)
    for key, ny in by_key.items():
        bef = befintliga.get(key)
        skyddad = bool(bef) and (bef.get('redigerad') is True or bef.get('bekraftad') is True)
        if not skyddad:
            oskyddade.append(_ifyllnad(key, bef, ny) if bef else ny)
            continue

        # SKYDDAD dag: rör aldrig tider. Logga om en tid SKULLE ha ändrats.
        tid_andrad = (
            _hhmm(bef.get('start_tid')) != _hhmm(ny.get('start_tid')) or
            _hhmm(bef.get('slut_tid')) != _hhmm(ny.get('slut_tid')) or
            int(bef.get('rast_min') or 0) != int(ny.get('rast_min') or 0))
        if tid_andrad:
            flagga = 'redigerad' if bef.get('redigerad') else 'bekräftad'
            logger.info(
                f"  Skydd: arbetsdag {key[0]} {key[1]} är {flagga} — hindrade "
                f"tid-överskrivning (slut {_hhmm(bef.get('slut_tid'))}->"
                f"{_hhmm(ny.get('slut_tid'))}, rast {bef.get('rast_min')}->"
                f"{ny.get('rast_min')})")

        # Komplettering: fyll BARA fält som är NULL i DB. is.null-guard gör
        # PATCHen idempotent och ofarlig vid samtidig ifyllnad (Vercel 5e).
        for fld in _ARBETSDAG_KOMPLETTFALT:
            if fld == 'objekt_id' and key in perioder_med_objekt:
                continue  # perioderna bär dagens objekt — fyll inte maskinens
            if not bef.get(fld) and ny.get(fld):
                pr = requests.patch(
                    f"{SUPABASE_URL}/rest/v1/arbetsdag?id=eq.{bef['id']}&{fld}=is.null",
                    headers=SUPABASE_HEADERS, data=json.dumps({fld: ny[fld]}), timeout=30)
                if pr.status_code in (200, 204):
                    logger.info(
                        f"  Komplettering: arbetsdag {key[0]} {key[1]} "
                        f"fyllde tomt {fld}={ny[fld]} (skyddad dag, tider orörda)")

    n = 0
    if oskyddade:
        n = upsert_data('arbetsdag', oskyddade, ['medarbetare_id', 'datum'])
    return n


def _create_arbetsdag(tid_rows: List[Dict], skift: List[Dict]):
    """Skapa arbetsdag-rader från fakt_skift (start/slut) + fakt_tid (rast).

    BUGGFIX 2026-05-21: tidigare aggregerades bara den AKTUELLA FILENS skift,
    vilket gjorde att multi-skift-dagar kollapsade vid varje fil-import (UPSERT
    skrev över raden, senaste filen vann). Nu hämtas ALLA fakt_skift och fakt_tid
    från DB för berörda datum, så aggregeringen ser hela dagen oavsett hur många
    filer den är fördelad på.

    Parameter `skift`/`tid_rows` används bara för att identifiera vilka
    (medarbetare, datum) som påverkas av denna import — själva aggregeringen
    läser från DB.

    Skift under 300 sek (5 min) filtreras som artefakter.
    slut_tid = NULL om utloggning saknas (tidigare default '16:00' gav negativa
    pass när skiftet började efter 16:00).

    Skriver inte över rader där bekraftad = true — separat rebuild-skript
    hanterar bekräftade rader selektivt vid behov.
    Aggregerar per (medarbetare_id, datum) — en person som kör flera maskiner
    samma dag får en rad med huvudmaskinen (den med mest tid)."""
    try:
        # 1. Hämta operator_id → medarbetare_id
        resp = requests.get(
            f"{SUPABASE_URL}/rest/v1/operator_medarbetare?select=operator_id,medarbetare_id",
            headers=SUPABASE_HEADERS, timeout=30
        )
        if resp.status_code != 200:
            return
        op_to_medarb = {}
        for row in resp.json():
            if row.get('operator_id') and row.get('medarbetare_id'):
                op_to_medarb[row['operator_id']] = row['medarbetare_id']

        # 2. Hämta operatörsnamn från dim_operator (för loggning)
        op_resp = requests.get(
            f"{SUPABASE_URL}/rest/v1/dim_operator?select=operator_id,operator_namn",
            headers=SUPABASE_HEADERS, timeout=30
        )
        op_namn = {}
        if op_resp.status_code == 200:
            for row in op_resp.json():
                if row.get('operator_id') and row.get('operator_namn'):
                    op_namn[row['operator_id']] = row['operator_namn']

        # 3. Identifiera berörda datum från filens skift + tid_rows.
        # Vi aggregerar bara för dessa dagar, inte hela DB:n.
        beforda_datum = set()
        for s in skift:
            datum = s.get('datum')
            op_id = s.get('operator_id')
            if datum and op_id and op_to_medarb.get(op_id):
                beforda_datum.add(str(datum))
        for row in tid_rows:
            datum = str(row.get('datum', ''))
            op_id = row.get('operator_id')
            if datum and op_id and op_to_medarb.get(op_id):
                beforda_datum.add(datum)

        if not beforda_datum:
            return

        # Synk-gränsen (se MOM_SYNK_FRAN vid env-inläsningen): bygg ALDRIG
        # arbetsdagar bakåt förbi gränsen — gamla fakt_skift bär pre-#145-
        # felattribution och historiska dagar är manuellt rättade.
        fore_grans = {d for d in beforda_datum if d < MOM_SYNK_FRAN}
        if fore_grans:
            logger.info(
                f"  Arbetsdag: hoppar {len(fore_grans)} datum före synk-gränsen "
                f"{MOM_SYNK_FRAN}: {', '.join(sorted(fore_grans))} — rätta "
                f"fakt_skift-attributionen först och flytta gränsen medvetet "
                f"via MOM_SYNK_FRAN om bakåtbygge verkligen behövs")
            beforda_datum -= fore_grans
        if not beforda_datum:
            return

        datum_in = ','.join(beforda_datum)

        # 4. Hämta ALLA fakt_skift för berörda datum (inte bara filens egna).
        # Detta är scope-fixen — multi-fil-dagar aggregeras nu korrekt.
        skift_resp = requests.get(
            f"{SUPABASE_URL}/rest/v1/fakt_skift?datum=in.({datum_in})"
            f"&select=operator_id,maskin_id,datum,inloggning_tid,utloggning_tid,langd_sek,tid_ar_utc",
            headers=SUPABASE_HEADERS, timeout=30
        )
        if skift_resp.status_code != 200:
            logger.warning(f"  Arbetsdag: kunde inte hämta fakt_skift ({skift_resp.status_code})")
            return
        alla_skift = skift_resp.json()

        # 5. Hämta ALLA fakt_tid för rast-summering över hela dagen.
        tid_resp = requests.get(
            f"{SUPABASE_URL}/rest/v1/fakt_tid?datum=in.({datum_in})"
            f"&select=operator_id,datum,rast_sek,objekt_id",
            headers=SUPABASE_HEADERS, timeout=30
        )
        if tid_resp.status_code != 200:
            logger.warning(f"  Arbetsdag: kunde inte hämta fakt_tid ({tid_resp.status_code})")
            return
        alla_tid = tid_resp.json()

        # 6. Bygg rast-lookup + objekt-lookup från DB-datat.
        rast_lookup = {}
        objekt_lookup = {}
        # Förarens EGEN rast = summan över ALLA hans operatör-id (en person kan ha flera, t.ex. Max på A030353).
        ops_per_forare = defaultdict(set)
        for _op, _med in op_to_medarb.items():
            ops_per_forare[_med].add(_op)
        for row in alla_tid:
            op_id = row.get('operator_id')
            datum = str(row.get('datum', ''))
            if op_id and datum:
                key = (op_id, datum)
                rast_lookup[key] = rast_lookup.get(key, 0) + (row.get('rast_sek', 0) or 0)
                if not objekt_lookup.get(key) and row.get('objekt_id'):
                    objekt_lookup[key] = row['objekt_id']

        # 7. Aggregera skift per (medarbetare_id, datum) — MIN(start), MAX(slut)
        # över ALLA dagens skift. Skräpfilter < 300 sek.
        dag_agg = {}
        logged_unknown = set()
        for s in alla_skift:
            op_id = s.get('operator_id')
            maskin = s.get('maskin_id')
            datum = s.get('datum')
            inl = s.get('inloggning_tid')
            utl = s.get('utloggning_tid')
            if not op_id or not maskin or not datum or not inl:
                continue

            medarb_id = op_to_medarb.get(op_id)
            if not medarb_id:
                if op_id not in logged_unknown:
                    namn = op_namn.get(op_id, '?')
                    logger.info(f"  Ny operatör: {op_id} {namn} på {maskin} — behöver kopplas")
                    logged_unknown.add(op_id)
                continue

            datum_str = str(datum)
            inl_dt = db_tid_till_lokal(inl, s.get('tid_ar_utc')) if inl else None
            utl_dt = db_tid_till_lokal(utl, s.get('tid_ar_utc')) if utl else None
            if not inl_dt:
                continue

            # Skräpfilter: skift under 5 min är artefakter (motorn startad
            # men inget riktigt pass). Hoppa över denna skift-rad — andra
            # skift för samma dag aggregeras fortfarande.
            if utl_dt:
                sek = int((utl_dt - inl_dt).total_seconds())
                if sek < 300:
                    continue
            else:
                sek = 0

            key = (medarb_id, datum_str)
            if key not in dag_agg:
                dag_agg[key] = {'start': inl_dt, 'end': utl_dt, 'op_id': op_id, 'maskin_sek': {}}
            else:
                if inl_dt and (not dag_agg[key]['start'] or inl_dt < dag_agg[key]['start']):
                    dag_agg[key]['start'] = inl_dt
                if utl_dt and (not dag_agg[key]['end'] or utl_dt > dag_agg[key]['end']):
                    dag_agg[key]['end'] = utl_dt
            dag_agg[key]['maskin_sek'][maskin] = dag_agg[key]['maskin_sek'].get(maskin, 0) + sek

        # 8. Bygg arbetsdag-rader (en per medarbetare+datum)
        arbetsdag_rows = []
        for (medarb_id, datum_str), agg in dag_agg.items():
            if not agg['start']:
                continue

            start_tid = agg['start'].strftime('%H:%M')
            # NULL om utloggning saknas — tidigare default '16:00' gav negativa
            # pass och dolde att data var ofullständig.
            slut_tid = agg['end'].strftime('%H:%M') if agg['end'] else None
            maskin = max(agg['maskin_sek'], key=agg['maskin_sek'].get) if agg['maskin_sek'] else None

            # RAST kommer ur fakt_tid.rast_sek = summan av MOM-block med
            # IndividualUnutilizedTimeCategory (alltid "Meal break"; kategorin
            # särskiljs inte). OBS: Ponsse-SKOTARNA (A110148, A030353) skriver
            # ALDRIG Meal break, kort stopp eller tomgång i sina filer — deras
            # dagar får därför alltid rast 0 här (Martin 45/47, Max 48/54 dagar
            # våren 2026). Det är INTE ett saknat värde: skotarförarna kör i regel
            # hela dagar utan rast (Martin 2026-09-15), så noll är korrekt.
            # Skördarna (Scorpion, Rottne) loggar rasten. Utred inte om igen.
            rast_sek = sum(rast_lookup.get((o, datum_str), 0) for o in ops_per_forare[medarb_id])
            rast_min = rast_min_fran_sek(rast_sek)
            objekt_id = objekt_lookup.get((agg['op_id'], datum_str))

            arbetsdag_rows.append({
                'medarbetare_id': medarb_id,
                'datum': datum_str,
                'maskin_id': maskin,
                'dagtyp': 'Produktion',
                'start_tid': start_tid,
                'slut_tid': slut_tid,
                'rast_min': max(rast_min, 0),
                'bekraftad': False,
                'objekt_id': objekt_id,
            })

        if not arbetsdag_rows:
            return

        # 9. Skriv via den centrala skyddade upsert-vägen. Skyddet (redigerad/
        # bekraftad fredar tider, tomma fält kompletteras ändå) bor i
        # upsert_arbetsdag — ETT ställe — så ingen framtida anropspunkt kan
        # glömma det (vilket var exakt hur denna läcka uppstod: Vercel-synken
        # fick skyddet, Python-vägen glömdes).
        n = upsert_arbetsdag(arbetsdag_rows)
        if n > 0:
            logger.info(f"  Arbetsdag: {n} dagar skapade/uppdaterade")
    except Exception as e:
        logger.warning(f"  Arbetsdag: kunde inte skapa ({e})")

def save_mom_to_supabase(data: Dict) -> bool:
    """Spara MOM-data till Supabase"""
    try:
        fel = []

        # Maskin
        if data.get('maskin'):
            log_if_new_maskin(data['maskin'].get('maskin_id', ''), data['maskin'].get('maskin_typ', 'Okänd'))
            if upsert_maskin(data['maskin']) == 0:
                fel.append('dim_maskin')

        # Operatörer
        if data.get('operatorer'):
            if upsert_data('dim_operator', data['operatorer'], ['operator_id']) == 0:
                fel.append('dim_operator')

        # Objekt — gemensam skrivpolicy (fyller luckor, skriver aldrig över
        # mänskligt underhållna fält)
        if data.get('objekt'):
            upsert_dim_objekt(data['objekt'])

        # Trädslag
        if data.get('tradslag'):
            if upsert_data('dim_tradslag', data['tradslag'], ['tradslag_id']) == 0:
                fel.append('dim_tradslag')

        # GPS-spår (ej kritiskt – logga bara fel)
        if data.get('gps_spar'):
            batch_size = 500
            for i in range(0, len(data['gps_spar']), batch_size):
                batch = data['gps_spar'][i:i+batch_size]
                upsert_data('detalj_gps_spar', batch)

        # Skift — nyckel (maskin_id, datum, shift_key), INTE filnamn/inloggning_tid:
        # timvisa MOM-filer gav en NY rad per fil (filnamn i gamla nyckeln) och
        # starttiden glider mellan ögonblicksbilder. ShifKey är skiftets äkta
        # identitet; datum i nyckeln = billig försäkring mot framtida
        # ShifKey-reset (maskindatorbyte); startdatum är verifierat stabilt.
        #
        # KUVERT-MERGE — ren överskrivning räcker inte: timfilernas fönster
        # GLIDER (19 juli key 625: 08:01→09:02 ... 14:05→14:46), så sista
        # rapporten täcker inte fragmenterade dagar. Raden slås ihop med
        # befintlig: inloggning = min, utloggning = max, langd = spännet.
        # Ordningsoberoende — omimport och kumulativa arkivfiler ger samma
        # kuvert oavsett i vilken ordning filerna kommer.
        #
        # OBS: läs-ändra-skriv (GET + upsert) — säkert ENDAST för att importen
        # är serialiserad (en fil i taget). Parallelliseras importen någon gång
        # måste kuvertet flyttas in i databasen: ON CONFLICT DO UPDATE med
        # LEAST(inloggning_tid)/GREATEST(utloggning_tid).
        #
        # 2026-10-14: kuvertet var "best effort" — kunde den befintliga raden inte läsas skrevs filens egna tider rakt över
        # (R64428 2026-10-12: 07:04–15:14 blev 13:49–14:52). Nu skrivs ett pass ALDRIG utan att den befintliga raden
        # setts: se sla_ihop_skift_kuvert / hamta_befintligt_skift.
        if data.get('skift'):
            skift_att_skriva = []
            hoppade = []
            for rad in data['skift']:
                if not rad.get('datum') or not rad.get('shift_key'):
                    # Ska inte kunna hända (alla rader får shift_key i parsern)
                    # — men om det gör det ska det SYNAS, inte tappas tyst.
                    logger.warning(
                        f"  SKIFT UTAN NYCKEL hoppar kuvert-merge: "
                        f"{rad.get('maskin_id')} {rad.get('inloggning_tid')} "
                        f"(datum={rad.get('datum')}, shift_key={rad.get('shift_key')})")
                    skift_att_skriva.append(rad)
                    continue
                status, bef = hamta_befintligt_skift(rad)
                if status == 'fel':
                    hoppade.append((rad, bef))
                    continue
                skift_att_skriva.append(sla_ihop_skift_kuvert(rad, bef))
            if hoppade:
                lista = '; '.join(
                    f"{r.get('maskin_id')}/{r.get('datum')}/key={r.get('shift_key')} ({orsak})" for r, orsak in hoppade)
                logger.error(
                    f"  SKIFT EJ SKRIVET ({len(hoppade)} rader ur {hoppade[0][0].get('filnamn', 'okänd fil')}): {lista} — "
                    f"det befintliga passet kunde inte läsas, så det lämnas orört. Omimportera filen.")
                _rapportera_import_fel('fakt_skift', hoppade[0][0].get('filnamn'), len(hoppade),
                                       'skift_kuvert_las', f"Befintligt pass kunde inte läsas, ej skrivet: {lista}")
            if not skift_att_skriva:
                pass  # inget att skriva — de rader som fanns kunde inte läsas (rapporterat ovan)
            elif upsert_data('fakt_skift', skift_att_skriva, ['maskin_id', 'datum', 'shift_key']) == 0:
                # Detta ÄR kritiskt — skiftrader bär lönedata (arbetsdagens
                # start/slut). Wisent-regressionen 21/7 upptäcktes bara för
                # att Martin råkade kolla sin dag: gamla constrainten
                # fakt_skift_unik låg kvar och fällde hela batchen tyst.
                forlorade = '; '.join(
                    f"{r.get('maskin_id')}/{r.get('datum')}/key={r.get('shift_key')}"
                    for r in skift_att_skriva)
                skift_fil = skift_att_skriva[0].get('filnamn', 'okänd fil')
                logger.error(
                    f"  SKIFT-DATA FÖRLORAD ({len(skift_att_skriva)} rader ur {skift_fil}): "
                    f"{forlorade} — lönedata saknas tills filen omimporteras!")
            else:
                # Syntetiska pass (Rottne) slutar när nästa förare loggar in — i DATABASEN, så att GREATEST-merge ovan
                # inte lämnar kvar ett för långt slut (R64428 2026-10-07).
                for maskin_dag in sorted({(r.get('maskin_id'), str(r.get('datum'))) for r in data['skift']
                                          if arsyntetiskt_skift(r) and r.get('datum')}):
                    kapa_syntetiska_skift_i_db(*maskin_dag)

        # Tid — re-aggregera från ALLA filer i Behandlade/<maskin>/mom/ för
        # berörda (datum, maskin). Segment-IDENTITET är (start_time, maskin);
        # objekt/operator är ATTRIBUT som senaste exportversionen äger. Berörda
        # dagar raderas och byggs om i sin helhet (delete + insert) — se _keep.
        #
        # Bakgrund: auto_import_watch.py kör skogsmaskin_import_version_6.py via
        # subprocess.run() per filevent → ny Python-process varje gång, så
        # _GLOBAL_TID_ENTRIES (modulvariabel) var ALLTID tom vid start. Det
        # gjorde att en liten "morgon-export" (1 entry, 5 min) som kom efter
        # en stor "kvällsexport" (12h) aggregerade till bara 5 min, sedan
        # UPSERT-överskrev tidigare rad → upp till 99 % förlust på dagar med
        # flera filer. Vi läser nu samtliga filer i Behandlade vid varje import
        # så summan är oberoende av filordning.
        #
        # OBS: 'runtime = P + T + OW' i tomgang-härledningen är KORREKT och
        # avsiktlig — motorn arbetar under other work, så OW ska dras av från
        # motortiden precis som P+T (annars felklassas OW-tid som tomgång).
        # Blanda inte ihop med G15h-VISNINGEN i appen, som är P + T utan OW
        # (transform.ts) — det är två olika mått. (Tidigare kommentar här
        # kallade OW-inkluderingen "en separat bugg" — det var fel.)
        rows = []
        if data.get('tid_entries'):
            global _GLOBAL_TID_ENTRIES, _GLOBAL_TID_OPERATORS
            # _GLOBAL_TID_OPERATORS används som fallback för legacy 3-tuple-keys
            # där operator inte ingår direkt i entry_key.
            _GLOBAL_TID_OPERATORS.update(data.get('tid_operator', {}))

            # Steg 1: identifiera vilka (maskin, datum) som påverkas av NUVARANDE
            # fil. Dessa dagar byggs om i sin HELHET (alla objekt/operatörer) från
            # samtliga Behandlade-filer + nuvarande fil.
            affected = set()        # set of (maskin, datum_str)
            for entry_key, entry in data['tid_entries'].items():
                if len(entry_key) == 4:
                    _, maskin, _, _ = entry_key
                else:
                    _, maskin, _ = entry_key
                datum_str = str(entry.get('datum') or '')
                if not datum_str:
                    continue
                affected.add((maskin, datum_str))

            if affected:
                # Steg 2: scanna ALLA MOM-filer i Behandlade/<maskin>/mom/ för
                # de berörda datumen.
                #
                # IDENTITET = (start_time, maskin). Objekt och operatör är ATTRIBUT
                # — kumulativa exportversioner kan OM-ATTRIBUERA samma segment
                # (bevisat A110148 maj–juni 2026: första versionen satte
                # OperatorKey 1 på dagens alla segment, alla senare versioner
                # satte 2 → med attribution i identiteten fick BÅDA generationerna
                # egna rader och hela dagar dubblades: 26,6 h motortid på en dag).
                #
                # TVÅ SEPARATA VINNARE per identitet (steg 4-sweepens läxa 2026-07-11):
                #   BELOPP     = varianten med STÖRST vikt (segmentets totala duration
                #                över alla tidshinkar; tie → högst recency). Ponsse
                #                exporterar ibland samma starttid med OLIKA durationer
                #                (segment skrivs om mellan/inom exportversioner —
                #                bevisat PONS 2026-03-17 06:32:46: fem varianter
                #                4987–13015 s). En senare version med KORTARE variant
                #                får aldrig klubba den mest kompletta (#40-skyddet).
                #   ATTRIBUTION = versionen med HÖGST recency (suffix/mtime; tie →
                #                störst vikt) äger (objekt, operator) — senaste
                #                exportversionens bokföring gäller (op-flip-fixen).
                #
                # DELAT SEGMENT (2026-10-01, Scorpion 22–28 sep mot Ponsses PDF): de
                # timvisa exporterna skriver ett PÅGÅENDE segment med full längd
                # (06:25:25 → 14 404 s); nästa export har DELAT det (06:25:25 → 14 055 s
                # + nytt segment 10:19:40 inuti det gamla spannet). "Störst vikt
                # vinner" behöll den långa varianten OCH det nya segmentet → överlappet
                # räknades dubbelt: +6/+13/+12 min per dag, 3,7 h (1 %) på Scorpion och
                # 4,2 h (1,2 %) på Rottne sedan aug 2026. Skotarna (dagsexport) 0.
                # Regel: störst vinner — UTOM när en SENARE version är kortare OCH ett
                # annat segment på samma maskin börjar inom den större variantens
                # spann: då är segmentet delat och den senare (kortare) vinner.
                # Avgörs EFTER att alla filer lästs (kräver alla starttider), inte
                # löpande som förr. "Senaste vinner" rakt av vore enklare men river
                # #40-skyddet (PONS 2026-03-17: fem varianter utan nytt segment inuti).
                # Verifierat: 11 av 11 jämförbara dagar på minuten mot Ponsse Skift-
                # rapporterna (Östra-Hoka 23–28 sep, Akelius 11–13 aug + 1–7 sep).
                # Regeln bor på modulnivå (fil_recency / samla_tid_variant /
                # avgor_tid_vinnare / bygg_fakt_tid_rader) — delas med
                # scripts/omrakna_fakt_tid_delat_segment.py, EN sanning.
                _varianter = {}       # (start_time, maskin) -> [(vikt, recency, entry, objekt, operator), ...]
                files_scanned = 0
                _fil_recency = fil_recency

                def _keep(ek, entry, recency):
                    samla_tid_variant(_varianter, ek, entry, recency)
                affected_maskins = sorted({m for m, _ in affected})
                affected_dates_all = sorted({d for _, d in affected})
                logger.info(f"  Re-aggregerar tid för maskin={affected_maskins} datum={affected_dates_all[0]}->{affected_dates_all[-1]}")

                for maskin_id in affected_maskins:
                    dates_for_maskin = {d for m, d in affected if m == maskin_id}
                    mom_dir = os.path.join(BEHANDLADE, maskin_id, 'mom')
                    if not os.path.isdir(mom_dir):
                        continue
                    # Pre-filter: MOM-filnamn innehåller maskintidsstämpeln (_YYYYMMDDHHMMSS).
                    # Hoppa filer vars datum-prefix (8 siffror) INTE finns bland berörda datum
                    # — minskar parse-anrop drastiskt vid timrapportering med 10+ filer/dag.
                    dates_ren_set = {d.replace('-', '') for d in dates_for_maskin}

                    def _datum_i_filnamn(fname):
                        m = re.search(r'_(\d{8})\d{6}(?=\.|_|$)', fname)
                        if m:
                            return m.group(1) in dates_ren_set
                        return True  # inget datummönster → inkludera för säkerhets skull

                    mom_files = sorted(
                        os.path.join(mom_dir, f)
                        for f in os.listdir(mom_dir)
                        if f.lower().endswith('.mom') and _datum_i_filnamn(f)
                    )
                    for f in mom_files:
                        try:
                            file_data = parse_mom_file(f)
                        except Exception as e:
                            logger.warning(f"  Kunde inte re-parsa {os.path.basename(f)}: {e}")
                            continue
                        files_scanned += 1
                        f_recency = _fil_recency(f)
                        for ek, entry in file_data.get('tid_entries', {}).items():
                            if len(ek) != 4:
                                continue
                            _, ek_maskin, _, _ = ek
                            if ek_maskin != maskin_id:
                                continue
                            if str(entry.get('datum') or '') in dates_for_maskin:
                                _keep(ek, entry, f_recency)

                # Steg 3: lägg explicit in nuvarande filens entries — filen kan
                # ännu inte ha flyttats till Behandlade av import-pipelinen.
                # Recency ur inkommande filnamnets suffix om det finns; annars
                # "nu" (nyss anländ = senaste kända export). OBS: en gammal
                # export som återlevereras under basnamn kan därmed tillfälligt
                # vinna attributionen — nästa import av en nyare version rättar,
                # och attribution-byten loggas alltid (INFO) för spårbarhet.
                bas_namn = data.get('filnamn', '') or ''
                if re.search(r'_\d{14}(?=\.|_|$)|_\d{8}_\d{6}', bas_namn):
                    aktuell_recency = _fil_recency(bas_namn)
                else:
                    aktuell_recency = datetime.now().timestamp()
                for ek, entry in data['tid_entries'].items():
                    if len(ek) == 4:
                        _keep(ek, entry, aktuell_recency)
                merged_entries, merged_attr, _ = avgor_tid_vinnare(_varianter)

                logger.info(f"  Scannade {files_scanned} filer, {len(merged_entries)} unika entries efter dedup")

                # Steg 4: aggregera per (datum, maskin, objekt, operator) för ALLA
                # segment på berörda (maskin, datum) — attributionen kommer från
                # den vinnande (senaste) exportversionen. Dagen byggs om komplett;
                # äkta fleroperatörs-/flerobjektsdagar behåller sin uppdelning
                # eftersom olika segment (olika start_time) behåller var sin
                # attribution. Aggregering + 88 %-fallback bor i bygg_fakt_tid_rader
                # (modulnivå — delas med omräkningsskriptet).
                dates_by_maskin = {m: {d for m2, d in affected if m2 == m}
                                   for m in affected_maskins}
                rows = bygg_fakt_tid_rader(merged_entries, merged_attr, data.get('filnamn', ''), dates_by_maskin)

            if rows:
                # DAG-REBUILD: raderna är en KOMPLETT omaggregering av berörda
                # (maskin, datum) från samtliga Behandlade-filer + nuvarande fil.
                # Radera dagens gamla rader först — om-attribuerade objekt/
                # operatörer lämnar annars kvar dubblettrader för evigt, eftersom
                # upsert-nyckeln (datum, maskin, objekt, operator) aldrig träffar
                # den gamla attributionens rad (A110148-dubbleringen maj–juni-26).
                # Ej atomärt (delete + insert är två anrop): kraschar importen
                # mittemellan är meta ej satt → filen omimporteras → självläker.
                for del_maskin in affected_maskins:
                    del_datum = sorted({d for m, d in affected if m == del_maskin})
                    for i in range(0, len(del_datum), 50):
                        chunk = ','.join(del_datum[i:i+50])
                        try:
                            requests.delete(
                                f"{SUPABASE_URL}/rest/v1/fakt_tid"
                                f"?maskin_id=eq.{del_maskin}&datum=in.({chunk})",
                                headers=SUPABASE_HEADERS, timeout=60)
                        except Exception as e:
                            logger.warning(f"  Kunde inte städa fakt_tid före insert ({del_maskin}): {e}")
                if upsert_data('fakt_tid', rows, ['datum', 'maskin_id', 'objekt_id', 'operator_id']) == 0:
                    fel.append('fakt_tid')

        # Arbetsdag — skapa automatiskt från fakt_tid + skift
        if rows:
            _create_arbetsdag(rows, data.get('skift', []))

        # Produktion - upsert pa monitoring_start, samma period i flera filer blockeras
        if data.get('produktion'):
            if upsert_data('fakt_produktion', data['produktion'],
                           ['maskin_id', 'operator_id', 'objekt_id', 'tradslag_id', 'processtyp', 'monitoring_start']) == 0:
                fel.append('fakt_produktion')

        # Avbrott — deduplicate in Python, then upsert with ON CONFLICT DO NOTHING
        if data.get('avbrott'):
            seen = set()
            deduped = []
            for a in data['avbrott']:
                key = (a.get('maskin_id'), a.get('datum'), str(a.get('klockslag', '')), a.get('langd_sek'), a.get('kategori_kod'))
                if key not in seen:
                    seen.add(key)
                    deduped.append(a)
            if len(deduped) < len(data['avbrott']):
                logger.info(f"  Avbrott dedup: {len(data['avbrott'])} → {len(deduped)} (tog bort {len(data['avbrott']) - len(deduped)} dubletter i batch)")
            # Senaste exportversion vinner per starttid (se avbrott_vinnare_ur_fil):
            # ögonblicksbilder av pågående stopp ("Default"/"Other") raderas när
            # den här filen bär segmentets slutliga kategori — eller när segmentet
            # inte längre är ett avbrott (rast, arbete). Nyare rader rörs inte.
            try:
                vinnare = avbrott_vinnare_ur_fil(data)
                per_maskin: Dict[str, set] = {}
                for (m, d, _k) in vinnare:
                    per_maskin.setdefault(m, set()).add(d)
                att_radera: List[Dict] = []
                for m, dagar in per_maskin.items():
                    att_radera.extend(avbrott_att_radera(
                        hamta_avbrott_rader(m, sorted(dagar)), vinnare, fil_recency(data.get('filnamn', ''))))
                if att_radera:
                    n = radera_avbrott_rader(att_radera)
                    exempel = ', '.join(f"{r['datum']} {str(r['klockslag'])[:5]} {r.get('kategori_kod')}" for r in att_radera[:5])
                    logger.info(f"  Avbrott: {n} ögonblicksbild(er) raderade — senaste exportversion vinner "
                                f"({exempel}{' …' if len(att_radera) > 5 else ''})")
            except Exception as e:  # noqa: BLE001 — radering är städning; insert nedan ska ändå ske
                logger.warning(f"  Kunde inte städa avbrotts-ögonblicksbilder: {e}")
            if upsert_data('fakt_avbrott', deduped,
                           ['maskin_id', 'datum', 'klockslag', 'kategori_kod'],
                           on_conflict='ignore') == 0:
                fel.append('fakt_avbrott')

        # mom_tider — timvisa tidssegment per maskin/operator (Alternativ A: 5 typer).
        # Källa: raw_tid_entries (individuella MOM-segment, ej dagsaggregat).
        # DAG-REBUILD: radera gamla rader per (maskin_id, timme) innan insert —
        # samma mönster som fakt_tid, hanterar reimporten av uppdaterade MOM-filer.
        tid_entries = data.get('tid_entries', {})
        if tid_entries:
            TYP_FIELDS = [
                ('processing_sek',  'processing'),
                ('terrain_sek',     'terrain'),
                ('kort_stopp_sek',  'kort_stopp'),
                ('other_work_sek',  'other'),
                ('disturbance_sek', 'disturbance'),
            ]

            # Dedup segment-nivå: samma (maskin, start_str, fält) från flera operatörer
            # = re-attribution, ej extra tid (se A110148-buggen). Sista entry vinner —
            # identisk logik som backfill_mom_tider.py.
            TYP_MAP = {f: t for f, t in TYP_FIELDS}
            dedup_segs: dict = {}  # (e_maskin, start_str, field) -> (e_op, sek)
            for entry_key, entry in tid_entries.items():
                if len(entry_key) == 4:
                    start_str, e_maskin, _, e_op = entry_key
                else:
                    start_str, e_maskin, _ = entry_key
                    e_op = entry.get('operator_id')
                for field in TYP_MAP:
                    sek = entry.get(field) or 0
                    if sek > 0 and start_str:
                        dedup_segs[(e_maskin, start_str, field)] = (e_op, sek)

            # Ackumulera sekunder per (maskin_id, operator_id, timme_utc, typ).
            # Segment delas proportionellt per timme (timdelning) — ett segment som
            # startar 06:52 och pågår 99 min genererar kl 6: 7 min, kl 7: 60 min, kl 8: 31 min.
            # UTC-offset bevaras via datetime.fromisoformat() (parse_datetime() i importkoden
            # strippar den — använd INTE den här).
            tider_agg: dict = {}
            for (e_maskin, start_str, field), (e_op, sek) in dedup_segs.items():
                typ = TYP_MAP[field]
                try:
                    dt_start = datetime.fromisoformat(start_str)
                except Exception:
                    continue
                # Dela upp segmentet per lokal heltimme
                dt_end = dt_start + timedelta(seconds=sek)
                current = dt_start
                while current < dt_end:
                    next_hour = (current.replace(minute=0, second=0, microsecond=0)
                                 + timedelta(hours=1))
                    chunk_end = min(next_hour, dt_end)
                    chunk_sek = (chunk_end - current).total_seconds()
                    if chunk_sek > 0:
                        hour_utc = (current.replace(minute=0, second=0, microsecond=0)
                                    .astimezone(timezone.utc))
                        timme_utc = hour_utc.strftime('%Y-%m-%dT%H:%M:%SZ')
                        agg_key = (e_maskin, e_op, timme_utc, typ)
                        tider_agg[agg_key] = tider_agg.get(agg_key, 0) + chunk_sek
                    current = next_hour

            # mom_tider-skydd: om Behandlade redan har en nyare MOM-fil för
            # maskinen+datumet hoppar vi mom_tider-skrivningen för den maskinen —
            # annars skriver en sent importerad gammal fil över en nyare fils
            # tim-data och G15h-kurvan sjunker (samma grundbugg som recency-fixen
            # i _fil_recency / aktuell_recency ovan).
            skip_maskiner: set = set()
            maskin_datum_sett: set = set()
            for (e_maskin, _, timme_utc, _) in list(tider_agg.keys()):
                maskin_datum_sett.add((e_maskin, timme_utc[:10].replace('-', '')))
            for (e_maskin, datum_prefix) in maskin_datum_sett:
                behandlad_mapp = os.path.join(BEHANDLADE, e_maskin, 'mom')
                if not os.path.isdir(behandlad_mapp):
                    continue
                for bfil in os.listdir(behandlad_mapp):
                    if not bfil.lower().endswith('.mom'):
                        continue
                    if datum_prefix not in bfil:
                        continue
                    if _fil_recency(os.path.join(behandlad_mapp, bfil)) > aktuell_recency:
                        skip_maskiner.add(e_maskin)
                        logger.info(
                            f"  mom_tider: hoppar {e_maskin} ({datum_prefix})"
                            f" – nyare fil finns i Behandlade ({bfil})")
                        break
            if skip_maskiner:
                tider_agg = {k: v for k, v in tider_agg.items()
                             if k[0] not in skip_maskiner}

            if tider_agg:
                # Radera gamla rader för berörda (maskin_id, timme) innan insert
                to_delete: dict = {}
                for e_maskin, _, timme_utc, _ in tider_agg:
                    to_delete.setdefault(e_maskin, set()).add(timme_utc)
                for del_maskin, timme_set in to_delete.items():
                    timme_list = sorted(timme_set)
                    for i in range(0, len(timme_list), 20):
                        chunk = ','.join(timme_list[i:i+20])
                        try:
                            requests.delete(
                                f"{SUPABASE_URL}/rest/v1/mom_tider"
                                f"?maskin_id=eq.{del_maskin}&timme=in.({chunk})",
                                headers=SUPABASE_HEADERS, timeout=60)
                        except Exception as e_del:
                            logger.warning(f"  Kunde inte städa mom_tider för {del_maskin}: {e_del}")

                mom_rows = [
                    {
                        'maskin_id': k[0],
                        'operator_id': k[1],
                        'timme': k[2],
                        'typ': k[3],
                        'minuter': round(v / 60),
                    }
                    for k, v in tider_agg.items()
                ]
                if upsert_data('mom_tider', mom_rows) == 0:  # plain INSERT — DELETE körs alltid precis innan; ON CONFLICT matchar ej COALESCE-index
                    fel.append('mom_tider')
                else:
                    logger.info(f"  mom_tider: {len(mom_rows)} timrader sparade")

        # MOM-genererade maskin_service-rader (en per Repair-event, dedup på mom_event_id).
        # Stanford-id (text) konverteras till maskiner.id (uuid) här. Saknas mappningen
        # skipp:as raden — fakt_avbrott-raden är redan källa-of-truth med text-id.
        if data.get('maskin_service'):
            maskin_uuid_map = _fetch_maskin_uuid_map()
            op_namn_map = {op['operator_id']: op['operator_namn'] for op in data.get('operatorer', [])}
            ms_rows = []
            for r in data['maskin_service']:
                stanford_id = r.pop('maskin_stanford_id', None)
                op_key = r.pop('operator_key', None)
                uuid_id = maskin_uuid_map.get(stanford_id)
                if not uuid_id:
                    logger.warning(f"  ⚠ maskin_service-rad skippas: ingen maskiner.id-mappning för Stanford-id={stanford_id} (mom_event_id={r.get('mom_event_id')})")
                    continue
                r['maskin_id'] = uuid_id
                if op_key:
                    r['utford_av'] = op_namn_map.get(f"{stanford_id}_{op_key}")
                ms_rows.append(r)

            if ms_rows:
                if upsert_data('maskin_service', ms_rows,
                               ['mom_event_id'],
                               on_conflict='ignore') == 0:
                    fel.append('maskin_service')

        # Maskinstatistik
        if data.get('maskin_statistik'):
            if upsert_data('fakt_maskin_statistik', [data['maskin_statistik']], ['maskin_id', 'filnamn']) == 0:
                fel.append('fakt_maskin_statistik')

        if fel:
            logger.error(f"  ✗ Misslyckades spara till: {', '.join(fel)}")
            return False

        return True
    except Exception as e:
        logger.error(f"  Fel vid sparande av MOM: {e}")
        return False

def _fetch_objekt_uuid_map() -> Dict[str, str]:
    """Hämta mapping vo_nummer → objekt.id (uuid) från objekt-tabellen."""
    url = f"{SUPABASE_URL}/rest/v1/objekt?select=id,vo_nummer&vo_nummer=not.is.null"
    headers = {**SUPABASE_HEADERS, 'Prefer': 'return=representation'}
    resp = requests.get(url, headers=headers, timeout=30)
    if resp.status_code != 200:
        return {}
    return {r['vo_nummer']: r['id'] for r in resp.json() if r.get('vo_nummer')}


def _fetch_maskin_uuid_map() -> Dict[str, str]:
    """Hämta mapping maskiner.maskin_id (Stanford-id, text) → maskiner.id (uuid)."""
    url = f"{SUPABASE_URL}/rest/v1/maskiner?select=id,maskin_id"
    resp = requests.get(url, headers=SUPABASE_HEADERS, timeout=30)
    if resp.status_code != 200:
        return {}
    return {r['maskin_id']: r['id'] for r in resp.json() if r.get('maskin_id')}


def make_objekt_nyckel(maskin_id: str, vo_nummer: str, obj_key: str) -> Optional[str]:
    """Stabil kompositnyckel per objekt för snapshot-dedup (oberoende av objekt-tabellen).
    Format: '<maskin_id>:<numeriskt vo_nummer>'  annars  '<maskin_id>:k<ObjectKey>'.
    Kompositen (maskin_id:) undviker krock mellan maskiner/objekt på korta vo-nummer.
    Identisk med import_hpr.make_objekt_nyckel — BÅDA skrivarna måste ge samma nyckel."""
    vo = remap_vo(vo_nummer)
    ok = (obj_key or '').strip()
    ident = vo if vo.isdigit() else (f"k{ok}" if ok else None)
    if not maskin_id or ident is None:
        return None
    return f"{maskin_id}:{ident}"


def _delete_existing_hpr_by_nyckel(objekt_nyckel: str) -> int:
    """Radera hpr_filer + hpr_stammar för ALLA filer med samma objekt_nyckel (stammar först,
    förlitar sig EJ på FK-cascade). Körs oavsett objekt_id — stoppar snapshot-ackumulering
    även för objekt som saknar rad i objekt-tabellen. Returnerar antal raderade filer."""
    q = quote(str(objekt_nyckel), safe='')
    resp = requests.get(f"{SUPABASE_URL}/rest/v1/hpr_filer?select=id&objekt_nyckel=eq.{q}",
                        headers=SUPABASE_HEADERS, timeout=30)
    if resp.status_code != 200 or not resp.json():
        return 0
    fil_ids = [r['id'] for r in resp.json()]
    for fid in fil_ids:
        requests.delete(f"{SUPABASE_URL}/rest/v1/hpr_stammar?hpr_fil_id=eq.{fid}",
                        headers=SUPABASE_HEADERS, timeout=60)
    requests.delete(f"{SUPABASE_URL}/rest/v1/hpr_filer?objekt_nyckel=eq.{q}",
                    headers=SUPABASE_HEADERS, timeout=30)
    return len(fil_ids)


def _save_hpr_tables(data: Dict):
    """Spara HPR-data till hpr_filer och hpr_stammar tabellerna."""
    filnamn = data.get('filnamn', '')
    maskin_id = data.get('maskin', {}).get('maskin_id', '')
    stammar = data.get('stammar', [])
    if not stammar or not filnamn:
        return

    # Hämta objekt UUID-mapping
    objekt_map = _fetch_objekt_uuid_map()

    # Bestäm objekt_id (uuid) via vo_nummer från objekt-listan
    objekt_uuid = None
    for obj in data.get('objekt', []):
        vo = obj.get('vo_nummer', '')
        if vo and vo in objekt_map:
            objekt_uuid = objekt_map[vo]
            break

    # Matchar numret inget objekt: extra nummer (objekt_alt_nummer), sedan objektnamnet mot objekt.namn
    # (exakt, sedan utan skillnad i mellanslag/versaler; exakt EN träff). Se objekt_koppling.py.
    # Nycklarna filen skrivs under ändras ALDRIG av detta — bara hpr_filer.objekt_id och aliaset sätts.
    if not objekt_uuid and objekt_koppling is not None:
        objekt_uuid = objekt_koppling.koppla_fil(
            requests, SUPABASE_URL, SUPABASE_HEADERS, logger,
            filnamn=filnamn, maskin_id=maskin_id,
            objekt_defs=[{'vo_nummer': remap_vo(o.get('vo_nummer', '')), 'object_key': o.get('object_key', ''),
                          'object_name': o.get('object_name')} for o in data.get('objekt', [])])

    # Beräkna stammar med koordinater
    stammar_med_koordinat = sum(1 for s in stammar if s.get('latitude') and s.get('longitude'))

    # Upsert hpr_filer
    fil_row = {
        'filnamn': filnamn,
        'stammar_count': len(stammar),
        'has_coordinates': stammar_med_koordinat > 0,
        'stammar_med_koordinat': stammar_med_koordinat,
    }
    if objekt_uuid:
        fil_row['objekt_id'] = objekt_uuid

    # Fil-datum från äldsta stam-tidpunkt
    earliest = None
    for s in stammar:
        t = s.get('tidpunkt')
        if t and (earliest is None or t < earliest):
            earliest = t
    if earliest:
        # earliest är väggklocka (parse_datetime) → verkligt UTC, och raden märks så
        fil_row['fil_datum'] = (stockholm_lokal_till_utc(earliest).isoformat() if isinstance(earliest, datetime)
                                else str(earliest))
        fil_row['tid_ar_utc'] = True

    # Snapshot-dedup per objekt_nyckel (frikopplad från objekt-tabellen). Utan detta blir
    # varje kumulativt snapshot en ny rad (on_conflict=filnamn) -> ackumulering + dubbel-
    # räknade stammar. Ersätt BARA om nya snapshotet är >= största befintliga keyed-snapshot
    # (subset-säkert + ordningsoberoende — samma princip som MOM _keep). Legacy-rader med
    # objekt_nyckel NULL matchas EJ -> rörs ej här; de städas i lager c med delmängds-bevis.
    objekt_nyckel = None
    for obj in data.get('objekt', []):
        objekt_nyckel = make_objekt_nyckel(maskin_id, obj.get('vo_nummer', ''), obj.get('object_key', ''))
        if objekt_nyckel:
            break
    if objekt_nyckel:
        fil_row['objekt_nyckel'] = objekt_nyckel
        q = quote(str(objekt_nyckel), safe='')
        ex = requests.get(
            f"{SUPABASE_URL}/rest/v1/hpr_filer?select=stammar_count&objekt_nyckel=eq.{q}",
            headers=SUPABASE_HEADERS, timeout=30)
        existing_counts = [(r.get('stammar_count') or 0) for r in ex.json()] if ex.status_code == 200 else []
        existing_max = max(existing_counts) if existing_counts else 0
        if existing_counts and len(stammar) < existing_max:
            logger.info(f"  hpr_filer: hoppar {filnamn} — {len(stammar)} stammar < befintlig "
                        f"komplett snapshot ({existing_max}) för {objekt_nyckel} (ingen nedgradering)")
            return
        deleted = _delete_existing_hpr_by_nyckel(objekt_nyckel)
        if deleted:
            logger.info(f"  Ersätter: raderade {deleted} tidigare snapshot(s) för objekt {objekt_nyckel}")
    else:
        logger.warning(f"  {filnamn}: ingen objekt_nyckel kunde härledas — upsert per filnamn (kan ackumulera)")

    headers_repr = {**SUPABASE_HEADERS, 'Prefer': 'resolution=merge-duplicates,return=representation'}
    resp = requests.post(
        f"{SUPABASE_URL}/rest/v1/hpr_filer?on_conflict=filnamn",
        json=fil_row,
        headers=headers_repr,
        timeout=30
    )
    if resp.status_code not in [200, 201]:
        logger.warning(f"  hpr_filer upsert misslyckades: {resp.status_code} {resp.text}")
        return

    fil_data = resp.json()
    if isinstance(fil_data, list):
        fil_data = fil_data[0]
    hpr_fil_id = fil_data['id']

    # Insert hpr_stammar med ON CONFLICT DO NOTHING
    batch_size = 500
    for i in range(0, len(stammar), batch_size):
        batch = stammar[i:i + batch_size]
        rows = []
        for s in batch:
            # ALLA rader i en batch MASTE ha samma nyckeluppsattning.
            #
            # Tidigare lades dbh/lat/lng/antal_stockar/total_volym till
            # VILLKORLIGT. En batch som blandade stammar med och utan de
            # falten avvisades av PostgREST med
            #   400 PGRST102 "All object keys must match"
            # och HELA batchen foll — 500 rader per traff.
            #
            # Det syntes inte forran skala: vid 641 stammar (piloten) rymdes
            # allt i tva likformiga batchar. Vid 12 936 (Bjorn Martinsson)
            # slog det till 19 ganger och tappade 500 rader. Se STATUS.md.
            #
            # Nyckeln skrivs darfor ALLTID; saknat varde blir None -> NULL.
            # Vardesemantiken ar oforandrad: falsy lat/lng/antal_stockar
            # (inklusive 0) blev tidigare utelamnade och blir nu NULL, vilket
            # ar samma sak for lasaren. Skriv inte om det till rena .get()
            # utan att tanka pa nollan.
            row = {
                'hpr_fil_id': hpr_fil_id,
                'stam_nummer': s.get('hpr_stam_nummer'),
                'tradslag': s.get('hpr_tradslag_namn'),
                'dbh': s.get('dbh_mm'),
                'lat': s['latitude'] if s.get('latitude') else None,
                'lng': s['longitude'] if s.get('longitude') else None,
                'antal_stockar': s['hpr_antal_stockar'] if s.get('hpr_antal_stockar') else None,
                'total_volym': s.get('hpr_total_volym'),
                'bio_energy_adaption': s.get('hpr_bio_energy_adaption'),
                'sortiment': s.get('hpr_sortiment'),
            }
            rows.append(row)

        headers_ignore = {**SUPABASE_HEADERS, 'Prefer': 'resolution=ignore-duplicates'}
        resp = requests.post(
            f"{SUPABASE_URL}/rest/v1/hpr_stammar?on_conflict=hpr_fil_id,stam_nummer",
            json=rows,
            headers=headers_ignore,
            timeout=60
        )
        if resp.status_code not in [200, 201]:
            logger.warning(f"  hpr_stammar insert batch {i} misslyckades: {resp.status_code} {resp.text}")

    logger.info(f"  hpr_filer + hpr_stammar: {len(stammar)} stammar sparade")


def rebuild_fakt_sortiment(maskin_id: str, objekt_id: str) -> Optional[Dict]:
    """Bygg om fakt_sortiment för ETT (maskin, objekt) ur detalj_stock.

    Ersätter den gamla per-fil-upserten. HPR-filerna för ett objekt är en MIX
    av en 4000-kapad fil och små inkrementfiler — med merge-duplicates skrev
    inkrementet ÖVER den stora filens dagssiffror istället för att läggas till.
    detalj_stock är redan deduplicerad på (maskin_id, stem_key, log_key) och
    bär unionen, så härledning därifrån är både korrekt och ominläsningssäker.

    MÅSTE anropas EFTER att detalj_stock och detalj_stam skrivits.

    Funktionen i DB rör ingenting om den härledda mängden är tom — se
    20260822_rebuild_fakt_sortiment.sql. Returnerar None vid fel (anroparen
    ska då flagga import-fel), annars dict med status ombyggd/hoppad."""
    try:
        resp = requests.post(
            f"{SUPABASE_URL}/rest/v1/rpc/rebuild_fakt_sortiment",
            json={'p_maskin_id': maskin_id, 'p_objekt_id': objekt_id},
            headers=SUPABASE_HEADERS,
            timeout=60,
        )
        if resp.status_code not in (200, 201):
            logger.error(f"  rebuild_fakt_sortiment {maskin_id}/{objekt_id}: "
                         f"{resp.status_code} - {resp.text[:200]}")
            return None
        return resp.json()
    except Exception as e:
        logger.error(f"  rebuild_fakt_sortiment {maskin_id}/{objekt_id}: {e}")
        return None


def auto_status_pagaende(data: Dict) -> None:
    """Prod-fil (HPR/FPR) in → objekt med status 'planerad' som filen rör flippas till 'pagaende'
    (+ pagaende_startad_timestamp=now) och filens maskins rad tas bort ur maskin_ko (kön matas av).
    ALDRIG avslutade/pågående. Objekt i ANDRA maskiners köer lämnas kvar. Styrs av AUTO_STATUS_LAGE
    ('logga' default = logga bara, 'skriv' = gör det). Egna fel får aldrig fälla importen."""
    try:
        maskin_id = (data.get('maskin') or {}).get('maskin_id')
        objekt_rader = data.get('objekt') or []
        filnamn = data.get('filnamn') or '?'
        if not maskin_id or not objekt_rader:
            return
        import urllib.parse
        from datetime import datetime, timezone
        tagg = '' if AUTO_STATUS_LAGE == 'skriv' else '[logga] '
        sedda = set()
        for o in objekt_rader:
            oid = o.get('objekt_id'); vo = o.get('vo_nummer')
            if not oid or oid in sedda:
                continue
            sedda.add(oid)
            # Operativa objekt-raden: vo_nummer ELLER dim_objekt_id == importens objekt_id (46 via vo, 3 via dim).
            ors = [f'dim_objekt_id.eq.{oid}']
            if vo:
                ors.insert(0, f'vo_nummer.eq.{vo}')
            try:
                resp = requests.get(f"{SUPABASE_URL}/rest/v1/objekt",
                                    params={'select': 'id,namn,status', 'or': f"({','.join(ors)})"},
                                    headers=SUPABASE_HEADERS, timeout=30)
                rader = resp.json() if resp.status_code == 200 else []
            except Exception as e:
                logger.warning(f"  Auto-status: kunde inte läsa objekt {oid} ({e})")
                continue
            for rad in rader:
                namn = rad.get('namn') or oid
                if rad.get('status') == 'avslutat':
                    # Avslutat objekt får ny produktion → bara en varning. Status ändras ALDRIG
                    # automatiskt tillbaka; det är en människas beslut.
                    logger.warning(f"Produktion på avslutat objekt: {namn} (ur {filnamn}) — status oförändrad")
                    continue
                if rad.get('status') not in ('planerad', 'oplanerad'):
                    continue  # bara (o)planerad→pagaende; aldrig pågående
                logger.info(f"Auto-status {tagg}skulle satt {namn} planerad→pagaende ur {filnamn}"
                            if AUTO_STATUS_LAGE != 'skriv'
                            else f"Auto-status satte {namn} planerad→pagaende ur {filnamn}")
                if AUTO_STATUS_LAGE == 'skriv':
                    try:
                        requests.patch(f"{SUPABASE_URL}/rest/v1/objekt?id=eq.{rad['id']}",
                                       headers={**SUPABASE_HEADERS, 'Prefer': 'return=minimal'},
                                       json={'status': 'pagaende', 'pagaende_startad_timestamp': datetime.now(timezone.utc).isoformat()},
                                       timeout=10)
                    except Exception as e:
                        logger.warning(f"  Auto-status: PATCH status {namn} misslyckades ({e})")
                # Mata av kön: ta bort filens maskins rad för objektet (lämna andra maskiners köer).
                try:
                    kq = requests.get(f"{SUPABASE_URL}/rest/v1/maskin_ko",
                                      params={'select': 'id', 'objekt_id': f'eq.{rad["id"]}', 'maskin_id': f'eq.{maskin_id}'},
                                      headers=SUPABASE_HEADERS, timeout=30)
                    korader = kq.json() if kq.status_code == 200 else []
                except Exception:
                    korader = []
                if korader:
                    logger.info(f"Auto-status {tagg}skulle tagit {namn} ur kön för {maskin_id}"
                                if AUTO_STATUS_LAGE != 'skriv'
                                else f"Auto-status tog {namn} ur kön för {maskin_id}")
                    if AUTO_STATUS_LAGE == 'skriv':
                        try:
                            requests.delete(f"{SUPABASE_URL}/rest/v1/maskin_ko?objekt_id=eq.{rad['id']}&maskin_id=eq.{maskin_id}",
                                            headers={**SUPABASE_HEADERS, 'Prefer': 'return=minimal'}, timeout=10)
                        except Exception as e:
                            logger.warning(f"  Auto-status: DELETE kö {namn} misslyckades ({e})")
    except Exception as e:
        logger.warning(f"  Auto-status: oväntat fel ({e})")


# ── AUTO-AVSLUT (filerna vet) ──────────────────────────────────────────────────────────────────
# Skotarens lass: Opti + appen, aldrig dubbelt (samma vy som helikoptern, migration 20261027183608).
LASS_KALLA = 'helikopter_lass'


def _rest_get(table: str, params: Dict) -> list:
    """GET mot PostgREST, tom lista vid fel. SUPABASE_HEADERS måste vara satta (init_supabase)."""
    try:
        r = requests.get(f"{SUPABASE_URL}/rest/v1/{table}", params=params, headers=SUPABASE_HEADERS, timeout=30)
        return r.json() if r.status_code == 200 else []
    except Exception:
        return []


def _resolve_egen_skotning(rad, matt: float) -> float:
    """Spegling av lib/skotat.resolveSkotareVolym: EGEN skotad volym (m³fub). OMLASTNING räknas ALDRIG.
    Ingen rad → egen = mätt (ren lass-maskin)."""
    if not rad:
        return max(0.0, float(matt or 0))
    egen = rad.get('volym_egen_skotning')
    if egen is not None:
        return float(egen)
    if rad.get('ar_omlastning') is True:
        return 0.0
    legacy = rad.get('volym_m3')
    if legacy is not None:
        return float(legacy)
    oml = rad.get('volym_omlastning') or 0
    return max(0.0, float(matt or 0) - float(oml))


def utvardera_avslut(oid, vo) -> Dict:
    """REN utvärdering (bara läsningar) av auto-avslut-regeln för ETT objekt (importens objekt_id = oid).
    Delad av auto_avslut (importen) och scripts/auto-avslut-dry-run.py. Skriver inget.
      skordning_avslutad = skördarens sista hpr-datum NÄR samma skördare producerat på annat objekt efter.
      skotning_avslutad  = skotarens sista lass-datum NÄR skotaren flyttat OCH backen (lib/skotat: utan
                           omlastning, klamp ≥0) < 15 m³fub. skotat=0 → ALDRIG. Egen skotning = skördning.
    LASSEN LÄSES UR VYN helikopter_lass (Opti-filer + appens Klar-lass, per maskin+objekt+dag den källa
    som har mest — aldrig summan), INTE ur fakt_lass. Elefanten rapporterar i appen sedan 2026-10-20 och
    810E bara där: med fakt_lass ensam såg Skälviken 40 m³ skotat när det var 700 (2026-11-04)."""
    dim = _rest_get('dim_objekt', {'select': 'skordning_avslutad,skotning_avslutad,egen_skotning,object_name', 'objekt_id': f'eq.{oid}'})
    d = dim[0] if dim else {}
    bef_skord = d.get('skordning_avslutad'); bef_skot = d.get('skotning_avslutad')
    egen = d.get('egen_skotning') is True; namn = d.get('object_name') or str(oid)

    prod = _rest_get('vy_uppf_prod_per_objekt', {'select': 'volym_m3sub', 'objekt_id': f'eq.{oid}'})
    skordat = float(prod[0]['volym_m3sub']) if prod and prod[0].get('volym_m3sub') is not None else 0.0

    obj_niv = _rest_get('skotare_objekt_manuell', {'select': 'volym_egen_skotning,volym_m3,ar_omlastning,volym_omlastning', 'objekt_id': f'eq.{oid}', 'maskin_id': 'is.null'})
    if obj_niv:
        skotat = _resolve_egen_skotning(obj_niv[0], 0.0)
    else:
        matt: Dict[str, float] = {}
        for r in _rest_get(LASS_KALLA, {'select': 'maskin_id,volym_m3sub', 'objekt_id': f'eq.{oid}'}):
            m = r.get('maskin_id')
            if m:
                matt[m] = matt.get(m, 0.0) + float(r.get('volym_m3sub') or 0)
        man: Dict[str, Dict] = {}
        for r in _rest_get('skotare_objekt_manuell', {'select': 'maskin_id,volym_egen_skotning,volym_m3,ar_omlastning,volym_omlastning', 'objekt_id': f'eq.{oid}', 'maskin_id': 'not.is.null'}):
            if r.get('maskin_id'):
                man[r['maskin_id']] = r
        skotat = sum(_resolve_egen_skotning(man.get(m), matt.get(m, 0.0)) for m in (set(matt) | set(man)))
    backen = max(0.0, skordat - skotat)

    def _nu_pa(objekt_id):
        nd = _rest_get('dim_objekt', {'select': 'object_name', 'objekt_id': f'eq.{objekt_id}'})
        return (nd[0].get('object_name') if nd else None) or objekt_id

    # Skördning: sista hpr + skördaren har flyttat till annat objekt efter (ingen volymtröskel)
    skord_rule = None; skord_nu_pa = None
    sh = _rest_get('fakt_sortiment', {'select': 'maskin_id,datum', 'objekt_id': f'eq.{oid}', 'order': 'datum.desc', 'limit': '1'})
    if sh and sh[0].get('maskin_id') and sh[0].get('datum'):
        flytt = _rest_get('fakt_sortiment', {'select': 'objekt_id,datum', 'maskin_id': f"eq.{sh[0]['maskin_id']}", 'objekt_id': f'neq.{oid}', 'datum': f"gt.{sh[0]['datum']}", 'order': 'datum.desc', 'limit': '1'})
        if flytt:
            skord_rule = sh[0]['datum']; skord_nu_pa = _nu_pa(flytt[0].get('objekt_id'))
    final_skord = bef_skord or skord_rule

    # Skotning
    skot_rule = None; skot_nu_pa = None
    if egen:
        skot_rule = final_skord  # egen skotning = skördning
    else:
        sf = _rest_get(LASS_KALLA, {'select': 'maskin_id,datum', 'objekt_id': f'eq.{oid}', 'order': 'datum.desc', 'limit': '1'})
        if sf and skotat > 0 and sf[0].get('maskin_id') and sf[0].get('datum'):  # skotat=0 → sätts aldrig
            flytt2 = _rest_get(LASS_KALLA, {'select': 'objekt_id,datum', 'maskin_id': f"eq.{sf[0]['maskin_id']}", 'objekt_id': f'neq.{oid}', 'datum': f"gt.{sf[0]['datum']}", 'order': 'datum.desc', 'limit': '1'})
            if flytt2 and backen < 15:
                skot_rule = sf[0]['datum']; skot_nu_pa = _nu_pa(flytt2[0].get('objekt_id'))
    final_skot = bef_skot or skot_rule

    return {'oid': oid, 'vo': vo, 'namn': namn, 'egen': egen, 'bef_skord': bef_skord, 'bef_skot': bef_skot,
            'skord_rule': skord_rule, 'skot_rule': skot_rule, 'skord_nu_pa': skord_nu_pa, 'skot_nu_pa': skot_nu_pa,
            'skordat': skordat, 'skotat': skotat, 'backen': backen,
            'satter_skord': bool(skord_rule) and not bef_skord,
            'satter_skot': bool(skot_rule) and not bef_skot,
            'blir_avslutat': bool(final_skord) and bool(final_skot)}


def _avsluta_objekt_rest(oid, vo, namn, tagg):
    """Samma avslut som lib/avslutaObjekt: status='avslutat' + avslutad_timestamp och UR ALLA maskin_ko.
    Loggar/skriver bara om något faktiskt är kvar att avsluta (redan avslutat → tyst)."""
    from datetime import datetime, timezone
    ors = [f'dim_objekt_id.eq.{oid}']
    if vo:
        ors.insert(0, f'vo_nummer.eq.{vo}')
    rader = _rest_get('objekt', {'select': 'id,status', 'or': f"({','.join(ors)})"})
    ej = [r for r in rader if r.get('status') != 'avslutat']
    if not ej:
        return
    logger.info(f"Auto-avslut {tagg}{namn} avslutat (båda flaggor)")
    if AUTO_AVSLUT_LAGE == 'skriv':
        try:
            for r in ej:
                requests.patch(f"{SUPABASE_URL}/rest/v1/objekt?id=eq.{r['id']}",
                               headers={**SUPABASE_HEADERS, 'Prefer': 'return=minimal'},
                               json={'status': 'avslutat', 'avslutad_timestamp': datetime.now(timezone.utc).isoformat()}, timeout=10)
            for r in rader:
                if r.get('id'):
                    requests.delete(f"{SUPABASE_URL}/rest/v1/maskin_ko?objekt_id=eq.{r['id']}",
                                    headers={**SUPABASE_HEADERS, 'Prefer': 'return=minimal'}, timeout=10)
        except Exception as e:
            logger.warning(f"  Auto-avslut: avslut {namn} misslyckades ({e})")


_PER_MASKIN_NYCKEL_RE = re.compile(r'^[A-Za-z0-9]+_\d+$')


def ar_per_maskin_nyckel(oid) -> bool:
    """objekt_id på formen <maskin_id>_<n> (t.ex. A030353_135, PONS20SDJAA270231_101) = make_objekt_id när filen
    saknar numeriskt kontraktsnr. Nyckeln är PER MASKIN: skördarens och skotarens rader för samma jobb får olika
    objekt_id och är inte kopplade → skördat/skotat/backen kan inte jämföras (backen blir 0 → skotning kunde
    flaggas för tidigt). Auto-avslut rör dem därför ALDRIG, oavsett bolag. Äkta kontraktsnr/VO-nummer är bara
    siffror (inget understreck) → ett riktigt, kopplat kundjobb matchar aldrig. Mätt 2026-10-02: alla 34
    understreck-id i dim_objekt matchar och har en riktig maskin som prefix; inga andra id-former finns."""
    return bool(oid) and _PER_MASKIN_NYCKEL_RE.match(str(oid)) is not None


def _bolag_satt(oid, vo) -> bool:
    """Objektet har bolag SATT (tomt/blankt = ej satt). Samma signal som /oversikt-v2:s nästa-förslag
    (`!o.bolag` → aldrig kandidat). Källor: dim_objekt.bolag (täcker även objekt UTAN planerings-rad — 85 av
    139 objekt med produktion saknar objekt-rad) ELLER objekt.bolag (via vo_nummer/dim_objekt_id). Mätt
    2026-10-02: tabellerna divergerar aldrig där båda har rad. OBS tom STRÄNG räknas som tomt (7 dim-rader
    har bolag='' — ett rent IS NOT NULL släpper igenom dem)."""
    def _satt(v):
        return v is not None and str(v).strip() != ''
    d = _rest_get('dim_objekt', {'select': 'bolag', 'objekt_id': f'eq.{oid}'})
    if d and _satt(d[0].get('bolag')):
        return True
    ors = [f'dim_objekt_id.eq.{oid}']
    if vo:
        ors.insert(0, f'vo_nummer.eq.{vo}')
    return any(_satt(r.get('bolag')) for r in _rest_get('objekt', {'select': 'bolag', 'or': f"({','.join(ors)})"}))


def ar_kundjobb(oid, vo) -> bool:
    """SKRÄPFILTER: bara 'riktiga kundjobb' auto-flaggas = objekt_id är INTE en per-maskin-nyckel
    (<maskin_id>_<n>, oavsett bolag — se ar_per_maskin_nyckel) OCH objektet har bolag satt (_bolag_satt)."""
    if ar_per_maskin_nyckel(oid):
        return False  # billigast först — ingen DB-läsning
    return _bolag_satt(oid, vo)


# ── AVSLUT PER OPERATIVT OBJEKT (raden i planeringen) ──────────────────────────────────────────────
# Enheten är objekt-raden (det föraren och planeraren ser), inte en enskild dim_objekt-nyckel. Alla
# dim-nycklar som hör till raden (vo_nummer + dim_objekt_id) räknas ihop — då fungerar också PRIVATA objekt
# vi skapar själva (P-nummer), där skördarens och skotarens filer får varsin per-maskin-nyckel
# (R64428_54, A030353_185 …) och därför aldrig kunde jämföras (Martin 2026-11-05: "det ska gälla samma på
# privatobjekten"). En maskin är klar med sin del när den jobbar på ett ANNAT objekt efter sin sista dag här:
# en fil/ett lass där, eller appens GPS-spår där (hyttspar, ≥ GPS_MIN_PUNKTER punkter). Skotaren dessutom
# backen < 15 m³fub. GPS-spåret HÄR räknas aldrig som aktivitet (föraren kan ha glömt byta objekt i appen) —
# sista dagen här är alltid filernas/lassens. När en del är klar tas den rollens maskiner ur objektets kö.
GPS_MIN_PUNKTER = 50
AVSLUT_UTOM_TYP = ('grot', 'energiklippning')  # ingen skördare, backen säger inget → egen regel senare


def _in_lista(ids) -> str:
    return 'in.(' + ','.join(f'"{i}"' for i in ids) + ')'


def _flyttat_fran(maskin_id, efter, dim_ids, objekt_uuid, kalla, roll) -> Optional[str]:
    """Var jobbar maskinen EFTER datumet `efter`, på något annat än det här objektet? None = inte flyttat."""
    r = _rest_get(kalla, {'select': 'objekt_id,datum', 'maskin_id': f'eq.{maskin_id}',
                          'objekt_id': 'not.' + _in_lista(dim_ids), 'datum': f'gt.{efter}',
                          'order': 'datum.asc', 'limit': '1'})
    if r:
        nd = _rest_get('dim_objekt', {'select': 'object_name', 'objekt_id': f"eq.{r[0]['objekt_id']}"})
        return ((nd[0].get('object_name') if nd else None) or r[0]['objekt_id']) + f" ({r[0]['datum']})"
    g = _rest_get('hyttspar', {'select': 'objekt_id,datum', 'maskin_id': f'eq.{maskin_id}', 'roll': f'eq.{roll}',
                               'objekt_id': f'neq.{objekt_uuid}', 'datum': f'gt.{efter}',
                               'antal_punkter': f'gte.{GPS_MIN_PUNKTER}', 'order': 'datum.asc', 'limit': '1'})
    if g:
        no = _rest_get('objekt', {'select': 'namn', 'id': f"eq.{g[0]['objekt_id']}"})
        return ((no[0].get('namn') if no else None) or 'annat objekt') + f" (GPS {g[0]['datum']})"
    return None


def _skotat_for(oid) -> float:
    """Egen skotad volym på EN dim-nyckel (samma räkning som utvardera_avslut)."""
    obj_niv = _rest_get('skotare_objekt_manuell', {'select': 'volym_egen_skotning,volym_m3,ar_omlastning,volym_omlastning', 'objekt_id': f'eq.{oid}', 'maskin_id': 'is.null'})
    if obj_niv:
        return _resolve_egen_skotning(obj_niv[0], 0.0)
    matt: Dict[str, float] = {}
    for r in _rest_get(LASS_KALLA, {'select': 'maskin_id,volym_m3sub', 'objekt_id': f'eq.{oid}'}):
        if r.get('maskin_id'):
            matt[r['maskin_id']] = matt.get(r['maskin_id'], 0.0) + float(r.get('volym_m3sub') or 0)
    man: Dict[str, Dict] = {}
    for r in _rest_get('skotare_objekt_manuell', {'select': 'maskin_id,volym_egen_skotning,volym_m3,ar_omlastning,volym_omlastning', 'objekt_id': f'eq.{oid}', 'maskin_id': 'not.is.null'}):
        if r.get('maskin_id'):
            man[r['maskin_id']] = r
    return sum(_resolve_egen_skotning(man.get(m), matt.get(m, 0.0)) for m in (set(matt) | set(man)))


def utvardera_operativt(rad: Dict) -> Optional[Dict]:
    """REN utvärdering (bara läsningar) för en objekt-rad. None = regeln gäller inte raden (GROT/
    energiklippning, eller inga dim-nycklar) → anroparen faller tillbaka på den gamla regeln."""
    if (rad.get('typ') or '').strip().lower() in AVSLUT_UTOM_TYP:
        return None
    vo = (rad.get('vo_nummer') or '').strip()
    ors = [f'vo_nummer.eq.{vo}'] if vo else []
    if rad.get('dim_objekt_id'):
        ors.append(f"objekt_id.eq.{rad['dim_objekt_id']}")
    if not ors:
        return None
    dims = _rest_get('dim_objekt', {'select': 'objekt_id,skordning_avslutad,skotning_avslutad,egen_skotning', 'or': f"({','.join(ors)})"})
    ids = sorted({d['objekt_id'] for d in dims if d.get('objekt_id')})
    if not ids:
        return None
    bef_skord = max((d['skordning_avslutad'] for d in dims if d.get('skordning_avslutad')), default=None)
    bef_skot = max((d['skotning_avslutad'] for d in dims if d.get('skotning_avslutad')), default=None)
    egen = any(d.get('egen_skotning') is True for d in dims)

    skordat = sum(float(p.get('volym_m3sub') or 0) for p in _rest_get('vy_uppf_prod_per_objekt', {'select': 'volym_m3sub', 'objekt_id': _in_lista(ids)}))
    skotat = sum(_skotat_for(i) for i in ids)
    backen = max(0.0, skordat - skotat)

    skord_rule = skord_nu_pa = None
    sh = _rest_get('fakt_sortiment', {'select': 'maskin_id,datum', 'objekt_id': _in_lista(ids), 'order': 'datum.desc', 'limit': '1'})
    if sh and sh[0].get('maskin_id') and sh[0].get('datum'):
        skord_nu_pa = _flyttat_fran(sh[0]['maskin_id'], sh[0]['datum'], ids, rad['id'], 'fakt_sortiment', 'skordare')
        if skord_nu_pa:
            skord_rule = sh[0]['datum']
    final_skord = bef_skord or skord_rule

    skot_rule = skot_nu_pa = None
    if egen:
        skot_rule = final_skord
    else:
        sf = _rest_get(LASS_KALLA, {'select': 'maskin_id,datum', 'objekt_id': _in_lista(ids), 'order': 'datum.desc', 'limit': '1'})
        if sf and skotat > 0 and sf[0].get('maskin_id') and sf[0].get('datum') and backen < 15:
            skot_nu_pa = _flyttat_fran(sf[0]['maskin_id'], sf[0]['datum'], ids, rad['id'], LASS_KALLA, 'skotare')
            if skot_nu_pa:
                skot_rule = sf[0]['datum']
    final_skot = bef_skot or skot_rule

    return {'id': rad['id'], 'namn': rad.get('namn') or vo, 'status': rad.get('status'), 'ids': ids,
            'skordat': skordat, 'skotat': skotat, 'backen': backen,
            'skord_rule': skord_rule, 'skot_rule': skot_rule, 'skord_nu_pa': skord_nu_pa, 'skot_nu_pa': skot_nu_pa,
            'satter_skord': bool(skord_rule) and not bef_skord, 'satter_skot': bool(skot_rule) and not bef_skot,
            'skord_klar': bool(final_skord), 'skot_klar': bool(final_skot),
            'blir_avslutat': bool(final_skord) and bool(final_skot)}


def _roll_maskiner(maskin_typ: str) -> List[str]:
    return [m['maskin_id'] for m in _rest_get('dim_maskin', {'select': 'maskin_id', 'maskin_typ': f'eq.{maskin_typ}'}) if m.get('maskin_id')]


def avslut_operativt(rad: Dict) -> bool:
    """Kör regeln på en objekt-rad. False = regeln gäller inte (anroparen tar den gamla). Egna fel fäller aldrig."""
    try:
        r = utvardera_operativt(rad)
    except Exception as e:
        logger.warning(f"  Auto-avslut: kunde inte pröva {rad.get('namn')} ({e})")
        return True  # försök inte den gamla regeln på ett halvläst objekt
    if r is None:
        return False
    skriv = AUTO_AVSLUT_LAGE == 'skriv'
    tagg = '' if skriv else '[logga] '
    hdr = {**SUPABASE_HEADERS, 'Prefer': 'return=minimal'}
    for falt, satter, datum, var in (('skordning_avslutad', r['satter_skord'], r['skord_rule'], r['skord_nu_pa']),
                                     ('skotning_avslutad', r['satter_skot'], r['skot_rule'], r['skot_nu_pa'])):
        if not satter:
            continue
        logger.info(f"Auto-avslut {tagg}{'satte' if skriv else 'skulle satt'} {falt} {datum} på {r['namn']}"
                    f" (maskinen nu på {var}; backen {r['backen']:.0f} m³)")
        if skriv:
            try:
                requests.patch(f"{SUPABASE_URL}/rest/v1/dim_objekt?objekt_id={_in_lista(r['ids'])}&{falt}=is.null",
                               headers=hdr, json={falt: datum}, timeout=10)
            except Exception as e:
                logger.warning(f"  Auto-avslut: PATCH {falt} {r['namn']} misslyckades ({e})")
    if r['blir_avslutat']:
        if r['status'] != 'avslutat':
            logger.info(f"Auto-avslut {tagg}{r['namn']} avslutat (skördning och skotning klara)")
            if skriv:
                from datetime import datetime, timezone
                try:  # triggern maskin_ko_ur_vid_avslut tar objektet ur alla köer
                    requests.patch(f"{SUPABASE_URL}/rest/v1/objekt?id=eq.{r['id']}", headers=hdr,
                                   json={'status': 'avslutat', 'avslutad_timestamp': datetime.now(timezone.utc).isoformat()}, timeout=10)
                except Exception as e:
                    logger.warning(f"  Auto-avslut: avslut {r['namn']} misslyckades ({e})")
        return True
    # En del klar → den rollens maskiner ur objektets kö (annars står trakten som "nästa" för en maskin som lämnat den).
    for klar, typ, roll in ((r['skord_klar'], 'Harvester', 'skördare'), (r['skot_klar'], 'Forwarder', 'skotare')):
        if not klar:
            continue
        maskiner = _roll_maskiner(typ)
        if not maskiner:
            continue
        rader = _rest_get('maskin_ko', {'select': 'id,maskin_id', 'objekt_id': f"eq.{r['id']}", 'maskin_id': _in_lista(maskiner)})
        for k in rader:
            logger.info(f"Auto-avslut {tagg}{'tog' if skriv else 'skulle tagit'} {r['namn']} ur kön för {k['maskin_id']} ({roll} klar)")
            if skriv:
                try:
                    requests.delete(f"{SUPABASE_URL}/rest/v1/maskin_ko?id=eq.{k['id']}", headers=hdr, timeout=10)
                except Exception as e:
                    logger.warning(f"  Auto-avslut: DELETE kö {r['namn']} misslyckades ({e})")
    return True


def _operativa_rader(oid, vo) -> List[Dict]:
    ors = [f'dim_objekt_id.eq.{oid}']
    if vo:
        ors.insert(0, f'vo_nummer.eq.{vo}')
    return _rest_get('objekt', {'select': 'id,namn,status,typ,vo_nummer,dim_objekt_id', 'or': f"({','.join(ors)})"})


def auto_avslut(data: Dict) -> None:
    """Prod-fil in → sätt skordning/skotning_avslutad när maskinen flyttat vidare och avsluta när båda är
    satta. Har filens objekt en objekt-rad (planeringen) gäller avslut_operativt för raden — oavsett bolag
    och per-maskin-nyckel. Annars den gamla regeln per dim-nyckel med SKRÄPFILTRET (ar_kundjobb). En
    människas satta flaggor rörs ALDRIG. Styrs av AUTO_AVSLUT_LAGE. Egna fel får aldrig fälla importen."""
    try:
        import urllib.parse
        tagg = '' if AUTO_AVSLUT_LAGE == 'skriv' else '[logga] '
        sedda = set()
        for o in (data.get('objekt') or []):
            oid = o.get('objekt_id'); vo = o.get('vo_nummer')
            if not oid or oid in sedda:
                continue
            sedda.add(oid)
            rader = [r for r in _operativa_rader(oid, vo) if r.get('status') != 'avslutat']
            if rader and all(avslut_operativt(r) for r in rader):
                continue
            if not ar_kundjobb(oid, vo):  # bolag tomt (flytt/service/bärgning/egen skog) ELLER per-maskin-nyckel → aldrig
                continue
            r = utvardera_avslut(oid, vo)
            enc = urllib.parse.quote(str(oid))
            if r['satter_skord']:
                logger.info((f"Auto-avslut {tagg}skulle satt" if AUTO_AVSLUT_LAGE != 'skriv' else "Auto-avslut satte")
                            + f" skordning_avslutad {r['skord_rule']} på {r['namn']} (skördaren nu på {r['skord_nu_pa']})")
                if AUTO_AVSLUT_LAGE == 'skriv':
                    try:
                        requests.patch(f"{SUPABASE_URL}/rest/v1/dim_objekt?objekt_id=eq.{enc}&skordning_avslutad=is.null",
                                       headers={**SUPABASE_HEADERS, 'Prefer': 'return=minimal'}, json={'skordning_avslutad': r['skord_rule']}, timeout=10)
                    except Exception as e:
                        logger.warning(f"  Auto-avslut: PATCH skordning {r['namn']} misslyckades ({e})")
            if r['satter_skot']:
                logger.info((f"Auto-avslut {tagg}skulle satt" if AUTO_AVSLUT_LAGE != 'skriv' else "Auto-avslut satte")
                            + f" skotning_avslutad {r['skot_rule']} på {r['namn']} (backen {r['backen']:.0f} m³)")
                if AUTO_AVSLUT_LAGE == 'skriv':
                    try:
                        requests.patch(f"{SUPABASE_URL}/rest/v1/dim_objekt?objekt_id=eq.{enc}&skotning_avslutad=is.null",
                                       headers={**SUPABASE_HEADERS, 'Prefer': 'return=minimal'}, json={'skotning_avslutad': r['skot_rule']}, timeout=10)
                    except Exception as e:
                        logger.warning(f"  Auto-avslut: PATCH skotning {r['namn']} misslyckades ({e})")
            if r['blir_avslutat']:
                _avsluta_objekt_rest(oid, vo, r['namn'], tagg)
    except Exception as e:
        logger.warning(f"  Auto-avslut: oväntat fel ({e})")


# ── STATUS-SVEP (alla öppna objekt, inte bara de en fil rör) ─────────────────────────────────────
# auto_status_pagaende/auto_avslut körs annars bara när en FIL kommer in på objektet. Lass som föraren
# rapporterar i appen (Elefant, 810E) ger ingen fil, och en trakt vars sista lass kom i appen prövades
# aldrig — Mölleryd hade båda flaggorna satta 26 okt och stod som pågående 4 nov. Svepet kör SAMMA två
# regler (samma lägen, samma skrivningar, inget nytt sätt att skriva) på varje öppet objekt med aktivitet.
STATUS_SVEP_SEK = 15 * 60


def _svep_maskiner(oid) -> set:
    """Maskiner med aktivitet på importens objekt_id: senaste skördaren + alla skotare i helikopter_lass."""
    m = set()
    for r in _rest_get('fakt_produktion', {'select': 'maskin_id', 'objekt_id': f'eq.{oid}', 'order': 'datum.desc', 'limit': '1'}):
        if r.get('maskin_id'):
            m.add(r['maskin_id'])
    for r in _rest_get(LASS_KALLA, {'select': 'maskin_id', 'objekt_id': f'eq.{oid}'}):
        if r.get('maskin_id'):
            m.add(r['maskin_id'])
    return m


def status_svep() -> None:
    """Pröva statusreglerna på alla planerade/oplanerade/pågående objekt. Egna fel får aldrig fälla importen."""
    try:
        kandidater = _rest_get('objekt', {'select': 'id,namn,typ,vo_nummer,dim_objekt_id,status',
                                          'status': 'in.(planerad,oplanerad,pagaende)'})
        provade = 0
        sedda = set()
        for o in kandidater:
            # Avslut per objekt-rad (alla dess dim-nycklar ihop); GROT/energiklippning faller till den gamla nedan.
            ny_regel = avslut_operativt(o)
            if ny_regel:
                provade += 1
            vo = (o.get('vo_nummer') or '').strip() or None
            ors = []
            if vo:
                ors.append(f'vo_nummer.eq.{vo}')
            if o.get('dim_objekt_id'):
                ors.append(f"objekt_id.eq.{o['dim_objekt_id']}")
            if not ors:
                continue
            for d in _rest_get('dim_objekt', {'select': 'objekt_id', 'or': f"({','.join(ors)})"}):
                oid = d.get('objekt_id')
                if not oid or oid in sedda:
                    continue
                sedda.add(oid)
                maskiner = sorted(_svep_maskiner(oid))
                if not maskiner:
                    continue  # ingen aktivitet → inget att pröva
                objekt_rad = [{'objekt_id': oid, 'vo_nummer': vo}]
                # Status per maskin (varje maskin matas av sin egen kö-rad), avslut EN gång per objekt
                # (annars dubbla loggrader och en falsk "produktion på avslutat objekt" från nästa maskin).
                for maskin_id in maskiner:
                    auto_status_pagaende({'maskin': {'maskin_id': maskin_id}, 'filnamn': 'status-svep', 'objekt': objekt_rad})
                if not ny_regel:
                    auto_avslut({'maskin': {'maskin_id': maskiner[0]}, 'filnamn': 'status-svep', 'objekt': objekt_rad})
                    provade += 1
        logger.info(f"Status-svep: {len(kandidater)} öppna objekt, {provade} prövningar "
                    f"(status {AUTO_STATUS_LAGE}, avslut {AUTO_AVSLUT_LAGE})")
    except Exception as e:
        logger.warning(f"  Status-svep: oväntat fel ({e})")


def har_namn(sortiment: Dict) -> bool:
    """Har sortimentet ett RIKTIGT namn? Tom sträng och bara blanksteg räknas som tomt."""
    return bool((sortiment.get('namn') or '').strip())


def hamta_befintliga_sortiment_id(ids: List[str]) -> Optional[set]:
    """sortiment_id som redan finns i dim_sortiment. None om det inte gick att läsa —
    anroparen ska då anta att allt kan finnas (fail-safe: rör inga namn)."""
    ids = [i for i in ids if i]
    if not ids:
        return set()
    try:
        id_list = ','.join(f'"{i}"' for i in ids)
        resp = requests.get(
            f"{SUPABASE_URL}/rest/v1/dim_sortiment",
            params={'sortiment_id': f'in.({id_list})', 'select': 'sortiment_id'},
            headers=SUPABASE_HEADERS, timeout=30)
        if resp.status_code != 200:
            return None
        return {r['sortiment_id'] for r in resp.json()}
    except Exception:
        return None


def sortiment_utan_namn_for_skrivning(rader: List[Dict], befintliga: Optional[set]) -> List[Dict]:
    """Raderna som får skrivas för sortiment UTAN namn i filen.

    Bakgrund: dim_sortiment upsertas med merge på sortiment_id, och en rad med
    nyckeln namn='' skriver över ett befintligt namn med tom sträng. Så blev elva
    sortiment tomma (grupp NULL → massaved syntes inte, #668). Regel: ett tomt
    namn skrivs ALDRIG över ett befintligt.

      * sortimentet finns redan -> raden skickas UTAN nyckeln namn: övriga fält
        (produktgrupp, kundkod ...) kan fortfarande fyllas, namnet rörs inte;
      * sortimentet är nytt     -> raden skickas som förut (namn ''), den kan inte
        skriva över något;
      * befintliga är None (kunde inte läsa) -> som 'finns redan': hellre ett
        nytt sortiment utan namnkolumn än ett blankat namn.
    """
    ut = []
    for r in rader:
        if har_namn(r):
            ut.append(r)
        elif befintliga is not None and r.get('sortiment_id') not in befintliga:
            ut.append(r)
        else:
            ut.append({k: v for k, v in r.items() if k != 'namn'})
    return ut


def skriv_sortiment_utan_namn(rader: List[Dict]) -> int:
    """Skriv sortiment utan namn: lägg till det som saknas, rör aldrig befintliga namn."""
    if not rader:
        return 0
    befintliga = hamta_befintliga_sortiment_id([r.get('sortiment_id') for r in rader])
    if befintliga is None:
        logger.warning("  dim_sortiment: kunde inte läsa befintliga sortiment — namnlösa rader "
                       "skrivs utan namnkolumn (inga befintliga namn rörs)")
    return upsert_nyckelgrupperat('dim_sortiment',
                                  sortiment_utan_namn_for_skrivning(rader, befintliga),
                                  ['sortiment_id'])


def save_hpr_to_supabase(data: Dict) -> bool:
    """Spara HPR-data till Supabase"""
    try:
        fel = []

        if data.get('maskin'):
            log_if_new_maskin(data['maskin'].get('maskin_id', ''), data['maskin'].get('maskin_typ', 'Okänd'))
            if upsert_maskin(data['maskin']) == 0:
                fel.append('dim_maskin')

        if data.get('objekt'):
            # Gemensam skrivpolicy — tidigare skrevs ALLA kolumner över vid
            # varje kumulativ fil (inkl. None), vilket raderade manuella namn
            if upsert_dim_objekt(data['objekt']) == 0:
                fel.append('dim_objekt')

        if data.get('sortiment'):
            # Filtrera bort sortiment utan namn - behåll FPR-importerade namn
            sortiment_med_namn = [s for s in data['sortiment'] if har_namn(s)]
            sortiment_utan_namn = [s for s in data['sortiment'] if not har_namn(s)]
            if sortiment_med_namn:
                if upsert_nyckelgrupperat('dim_sortiment', sortiment_med_namn, ['sortiment_id']) == 0:
                    fel.append('dim_sortiment')
            if sortiment_utan_namn:
                # Bara insert om sortiment saknas, skriv ALDRIG över befintliga namn
                # med tom sträng (tidigare skickades namn='' och merge blankade dem).
                skriv_sortiment_utan_namn(sortiment_utan_namn)

        # Pris-matris från ProductMatrixItem (en rad per lower-threshold-kombination)
        if data.get('sortiment_pris'):
            batch_size = 500
            for i in range(0, len(data['sortiment_pris']), batch_size):
                batch = data['sortiment_pris'][i:i+batch_size]
                upsert_data('dim_sortiment_pris', batch,
                            ['sortiment_id', 'langd_min_cm', 'dia_min_mm'])

        # Apteringsfönstret. Skrivs per objekt och skriver aldrig över ett
        # fönster som redan står där — se spara_apteringsfonster.
        if data.get('sortiment_fonster'):
            spara_apteringsfonster(data['sortiment_fonster'], data.get('filnamn') or '')

        if data.get('tradslag'):
            if upsert_data('dim_tradslag', data['tradslag'], ['tradslag_id']) == 0:
                fel.append('dim_tradslag')

        # Stammar (batcha, ej kritiskt att stoppa vid fel)
        if data.get('stammar'):
            # Kartans produktionshögar läser detalj_stam (okapad) i st.f. hpr_stammar
            # (som kapas per fil). Mappa därför de tre HPR-aggregaten till detalj_stam-
            # kolumner: hpr_total_volym→total_volym, hpr_sortiment→sortiment,
            # hpr_bio_energy_adaption→bio_energy_adaption. Se migration
            # 20260930_detalj_stam_karthogar.sql. Övriga hpr_*-fält finns inte i
            # detalj_stam och tas bort. MOM-batchar saknar dessa nycklar helt, så
            # deras payload rör aldrig kolumnerna (befintlig HPR-volym skrivs ej över).
            drop_keys = {'hpr_stam_nummer', 'hpr_tradslag_namn', 'hpr_antal_stockar'}
            rename_keys = {'hpr_total_volym': 'total_volym',
                           'hpr_bio_energy_adaption': 'bio_energy_adaption',
                           'hpr_sortiment': 'sortiment'}
            clean_stammar = []
            for s in data['stammar']:
                row = {}
                for k, v in s.items():
                    if k in drop_keys:
                        continue
                    row[rename_keys.get(k, k)] = v
                clean_stammar.append(row)
            batch_size = 500
            for i in range(0, len(clean_stammar), batch_size):
                batch = clean_stammar[i:i+batch_size]
                upsert_data('detalj_stam', batch, ['maskin_id', 'stam_key'])

        # Körspår till detalj_gps_spar (batcha, ej kritiskt)
        if data.get('gps_spar'):
            batch_size = 500
            for i in range(0, len(data['gps_spar']), batch_size):
                batch = data['gps_spar'][i:i+batch_size]
                upsert_data('detalj_gps_spar', batch, ['tracking_key', 'filnamn'])

        # Stockar till detalj_stock (batcha, ej kritiskt)
        if data.get('stockar'):
            batch_size = 500
            for i in range(0, len(data['stockar']), batch_size):
                batch = data['stockar'][i:i+batch_size]
                # Composite-dedupe — HPR är kumulativa, filnamn ingår inte i logisk identitet
                upsert_data('detalj_stock', batch, ['maskin_id', 'stem_key', 'log_key'])

        # UPDATE objekt SET cert via PATCH (bara om cert finns)
        if data.get('objekt_cert_updates'):
            for objekt_id, cert in data['objekt_cert_updates']:
                try:
                    import urllib.parse
                    enc = urllib.parse.quote(str(objekt_id))
                    requests.patch(
                        f"{SUPABASE_URL}/rest/v1/objekt?dim_objekt_id=eq.{enc}",
                        headers={**SUPABASE_HEADERS, 'Prefer': 'return=minimal'},
                        json={'cert': cert}, timeout=10
                    )
                except Exception as e:
                    logger.warning(f"  Kunde inte uppdatera cert för {objekt_id}: {e}")

        # Sortiment-summering – KRITISK.
        #
        # HÄRLEDS ur detalj_stock, skrivs INTE per fil. Den gamla upserten
        # (merge-duplicates på datum+maskin+objekt+sortiment) lät en liten
        # inkrementfil skriva ÖVER en stor kapad fils dagssiffror istället för
        # att läggas till dem. Mätt 2026-08-07/objekt 11217392: 459 stockar
        # lagrade mot 2 651 verkliga. Se 20260822_rebuild_fakt_sortiment.sql.
        #
        # Paren tas ur data['stockar'] och inte ur sortiment_summering, för att
        # sortiment_summering hoppar över rader vars obj_key saknas i kartan
        # (parse_hpr_file: "if not _objekt_id: continue") — då hade objektet
        # aldrig byggts om. Stockarna är dessutom exakt det som just skrevs.
        if data.get('stockar'):
            par = sorted({(s['maskin_id'], s['objekt_id']) for s in data['stockar']
                          if s.get('maskin_id') and s.get('objekt_id')})
            for _maskin_id, _objekt_id in par:
                res = rebuild_fakt_sortiment(_maskin_id, _objekt_id)
                if res is None:
                    fel.append('fakt_sortiment')
                elif res.get('status') == 'hoppad':
                    # Inte ett fel: objektets stockar saknar dedupe-nyckel
                    # (legacy före 20260507) och kan inte joinas mot stammarna.
                    # Befintliga rader lämnas orörda — hellre gammalt än raderat.
                    logger.warning(f"  fakt_sortiment: hoppade {_objekt_id} — "
                                   f"inga joinbara stockar, behåller "
                                   f"{res.get('rader_fore')} befintliga rader")
                else:
                    logger.info(f"  fakt_sortiment {_objekt_id}: "
                                f"{res.get('rader_fore')} → {res.get('rader_efter')} rader, "
                                f"{res.get('volym_fore')} → {res.get('volym_efter')} m³")

        # === HPR-filer och HPR-stammar ===
        if data.get('stammar'):
            _save_hpr_tables(data)

        if fel:
            logger.error(f"  ✗ Misslyckades spara till: {', '.join(fel)}")
            return False

        auto_status_pagaende(data)  # planerad→pagaende + mata av kön (AUTO_STATUS_LAGE)
        auto_avslut(data)           # sätt avslut-flaggor när maskinen flyttat + avsluta (AUTO_AVSLUT_LAGE)
        return True
    except Exception as e:
        logger.error(f"  Fel vid sparande av HPR: {e}")
        return False

# ============================================================
# VÄDER VID SKÖRD — fakt_kalibrering.weather_at_harvest
# ============================================================
# Vädret vid stammens skörd (Open-Meteo ERA5-arkiv, fritt, ingen nyckel), sparat som JSONB på kontrollraden och visat i
# Kalibrering (app/kalibrering/page.tsx). Förut skrevs det av en ENGÅNGSKÖRNING utanför repot (alla 176 rader har
# fetched_at 2026-05-20 16:43–17:08, två sekunder per rad, 3–6 dygn efter att raderna skapades) — importen skrev det
# aldrig, så varje kontroll efter 15 maj blev utan väder utan att något fallerade. Nu hämtas det av importen.
#
# REGLER:
#   * Ett väderfel får ALDRIG stoppa importen: hamta_vader_vid_skord() kastar aldrig, anroparen sparar raden utan
#     `weather_at_harvest`-nyckeln (en merge-upsert rör då inte ett befintligt värde) och felet loggas + går till import_fel
#     (felkod VADER_SAKNAS) så det SYNS i datahälsan.
#   * VÄDRET KOMMER DIREKT (Martin 2026-11-23: "vädret ska komma direkt, inte efter fem dagar"). ERA5-arkivet ligger ca
#     5 dygn efter verkligheten, så en kontroll yngre än VADER_ARKIV_FORDROJNING_DAGAR hämtas i stället ur Open-Meteos
#     vanliga väder-API (VADER_PROGNOS_URL: vädermodellens bild av timmen, finns samma dag). Äldre kontroller hämtas ur
#     arkivet som förut. Vilken källa som gav värdet står i JSON:ens `model` ('forecast' | 'era5'; rader från före
#     ändringen saknar nyckeln och är era5). Vädret hämtas EN gång och skrivs aldrig om av importen — ett prognosvärde byts
#     alltså inte mot arkivets senare. Ger tjänsten null för timmen är det "inte klart än" och kompletteringen försöker igen.
#   * Position och tid = stammen som valj_vaderpunkt väljer: HQC-filerna är ackumulerande, så det är den tidigaste stammen med
#     GPS vars skördedatum är kontrollens eget datum, annars den senaste stammen med GPS (inte "tidigaste i filen").
#     Tiden räknas som verkligt UTC (stockholm_lokal_till_utc) och hämtas för närmaste hel timme.
#   * Rader som redan har väder rörs aldrig av importen (PATCH med weather_at_harvest=is.null). Bara backfill-skriptet
#     kan, uttryckligen (--skriv-over), hämta om väder för rader som har det.
#   * Kompletteringskön rör sig alltid framåt: kontroller utan användbar position eller som Open-Meteo avvisar (4xx) skrivs
#     till import_fel som VADER_PERMANENT och hoppas över därefter; bara riktiga nätanrop räknas mot taket. Ett nätfel
#     (timeout, 5xx, 429) avbryter kompletteringen för den importen och loggas en gång — ingen väntar 25 × timeout.
VADER_ARKIV_URL = 'https://archive-api.open-meteo.com/v1/archive'
VADER_PROGNOS_URL = 'https://api.open-meteo.com/v1/forecast'   # yngre kontroller: vädret samma dag (se REGLER ovan)
VADER_TIMEOUT_S = 10
VADER_KALLA = 'open-meteo.com'
VADER_ARKIV_FORDROJNING_DAGAR = 6   # ERA5 är klart ca 5 dygn efter; yngre kontroller hämtas ur VADER_PROGNOS_URL
VADER_PAGINERING = 200              # rader per läsning av kandidater (nyckelpaginering på id)
VADER_NAT_PAUS_S = 300              # efter ett nätfel i den här importen försöker kompletteringen inte igen på så här länge

# Utfall av en hämtning — avgör vad som händer härnäst:
#   ok          väder hämtat
#   inte_klart  ERA5 har inget värde än (för ny kontroll): försök igen vid senare import, ingen kostnad
#   permanent   försök aldrig igen: ingen användbar position/tid, eller Open-Meteo avvisar frågan (4xx) / saknar timmen.
#               Kommer ihåg i import_fel (felkod VADER_PERMANENT) så kön rör sig framåt i stället för att fastna
#   tillfalligt nätfel, timeout, 5xx eller 429: Open-Meteo/nätet är nere — kompletteringen avbryts för den här importen
VADER_OK, VADER_EJ_KLART, VADER_PERMANENT, VADER_TILLFALLIGT = 'ok', 'inte_klart', 'permanent', 'tillfalligt'

_vader_nat = {'nere_sedan': None}   # sätts av lagg_pa_vader/komplettering vid nätfel; hindrar att samma import väntar igen


def _datum_av(v) -> Optional[_date_typ]:
    """date | datetime | 'YYYY-MM-DD…' → date. None om tomt eller otolkbart (aldrig en påhittad dag)."""
    if v is None or v == '':
        return None
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, _date_typ):
        return v
    try:
        return _date_typ.fromisoformat(str(v).strip()[:10])
    except ValueError:
        return None


def valj_vaderpunkt(stockar: List[Dict], kontroll_datum):
    """(lat, lon, skord_utc) ur kontrollstockarna. Scorpionens HQC-filer är ACKUMULERANDE: en fil innehåller ofta stammar
    från tidigare kontroller, så "tidigaste stammen i filen" ger ofta en gammal kontrolls tid och plats (2026-10-21: 34 av
    330 kontroller fick väder från mer än ett dygn före sitt eget datum; Hössjömåla-filerna 13, 15 och 21 april fick alla 8
    april, Äskebäck id 1281 fick Krokshults tid). Regeln (Martin 2026-10-21):
      1. bland stammarna vars skördedatum (lokal tid) ÄR kontrollens datum: den tidigaste av dem som har GPS-position
      2. finns ingen sådan: den SENASTE stammen i filen med GPS-position
    kontroll_datum är fakt_kalibrering.datum (lokal dag; date, datetime eller 'YYYY-MM-DD') och är obligatoriskt — saknas
    det (None) finns ingen stam som "är den dagen" och regel 2 gäller. harvest_date är naiv svensk väggklocka (parse_datetime)
    och görs om till verkligt UTC. None om ingen stock har både position och tid — safe_float ger 0.0 för en saknad
    koordinat, så (0, 0) räknas som saknad."""
    kandidater = []
    for s in stockar or []:
        lat, lon, tid = s.get('stem_lat'), s.get('stem_lon'), s.get('harvest_date')
        if tid is None or lat is None or lon is None:
            continue
        if (lat == 0 and lon == 0) or abs(lat) > 90 or abs(lon) > 180:
            continue
        kandidater.append((float(lat), float(lon), tid))
    if not kandidater:
        return None
    datum = _datum_av(kontroll_datum)
    samma_dag = [k for k in kandidater if datum is not None and k[2].date() == datum]
    bast = min(samma_dag, key=lambda k: k[2]) if samma_dag else max(kandidater, key=lambda k: k[2])
    return bast[0], bast[1], stockholm_lokal_till_utc(bast[2])


def bygg_vader_json(timdata: Dict, skord_utc: datetime, hamtad: datetime, model: str = 'era5') -> Optional[Dict]:
    """Ett ERA5-timsvar ({temperature_2m, precipitation, snowfall, wind_speed_10m} för EN timme) → samma JSON som
    befintliga rader (source, fetched_at, harvest_time, temperature_c, precipitation_mm, snowfall_cm, wind_speed_ms,
    is_freezing). None om temperaturen saknas — då finns inget värde ännu, och vi hittar inte på ett."""
    temp = timdata.get('temperature_2m')
    if temp is None:
        return None
    def r(v, n):
        return None if v is None else round(float(v), n)
    return {
        'source': VADER_KALLA,
        'fetched_at': hamtad.astimezone(timezone.utc).isoformat(),
        'harvest_time': skord_utc.astimezone(timezone.utc).isoformat(),
        'temperature_c': r(temp, 1),
        'precipitation_mm': r(timdata.get('precipitation'), 1),
        'snowfall_cm': r(timdata.get('snowfall'), 1),
        'wind_speed_ms': r(timdata.get('wind_speed_10m'), 2),
        'is_freezing': float(temp) < 0,
        'model': model,
    }


def hamta_vader_vid_skord(lat: float, lon: float, skord_utc: datetime, http=None, nu: datetime = None):
    """Hämtar vädret för närmaste hela timme runt skord_utc: ur ERA5-arkivet när timmen är äldre än
    VADER_ARKIV_FORDROJNING_DAGAR, annars ur Open-Meteos vanliga väder-API (samma timvärden, finns samma dag). Returnerar (väderJSON, None, 'ok') eller
    (None, skäl, art) med art enligt VADER_* ovan. KASTAR ALDRIG. Skälet är en kort svensk text för logg och import_fel."""
    http = http or requests
    nu = nu or datetime.now(timezone.utc)
    try:
        timme = (skord_utc + timedelta(minutes=30)).replace(minute=0, second=0, microsecond=0)
        if timme > nu:
            return None, f"inte klart än: timmen har inte varit (skörd {skord_utc:%Y-%m-%d %H:%M} UTC)", VADER_EJ_KLART
        prognos = timme > nu - timedelta(days=VADER_ARKIV_FORDROJNING_DAGAR)
        dag = f"{timme:%Y-%m-%d}"
        r = http.get(VADER_PROGNOS_URL if prognos else VADER_ARKIV_URL, params={
            'latitude': f"{lat:.4f}", 'longitude': f"{lon:.4f}",
            'start_date': dag, 'end_date': dag,
            'hourly': 'temperature_2m,precipitation,snowfall,wind_speed_10m',
            'wind_speed_unit': 'ms', 'timezone': 'UTC',
        }, timeout=VADER_TIMEOUT_S)
        try:
            kropp = r.json()
        except Exception:
            kropp = None
        # Arkivet svarar 400 MED {error: true, reason: "..."} — bara status räcker inte, bara kroppen inte heller.
        if r.status_code == 429 or r.status_code >= 500:
            return None, f"Open-Meteo svarade HTTP {r.status_code}", VADER_TILLFALLIGT
        if r.status_code != 200 or not isinstance(kropp, dict) or kropp.get('error'):
            skal = kropp.get('reason') if isinstance(kropp, dict) and kropp.get('reason') else f"HTTP {r.status_code}"
            # 4xx = frågan avvisas, och avvisas igen nästa gång. Ett 200 utan läsbar kropp är en trasig leverans: försök igen.
            art = VADER_PERMANENT if 400 <= r.status_code < 500 else VADER_TILLFALLIGT
            return None, f"Open-Meteo svarade fel: {skal}", art
        h = kropp.get('hourly') or {}
        tider = h.get('time') or []
        onskad = f"{timme:%Y-%m-%dT%H:00}"
        if onskad not in tider:
            return None, f"Open-Meteo saknade timmen {onskad} UTC", VADER_PERMANENT
        i = tider.index(onskad)
        timdata = {k: (h.get(k) or [None] * len(tider))[i] for k in
                   ('temperature_2m', 'precipitation', 'snowfall', 'wind_speed_10m')}
        vader = bygg_vader_json(timdata, skord_utc, nu, 'forecast' if prognos else 'era5')
        if vader is None:
            return None, "inte klart än: Open-Meteo har inget värde för timmen", VADER_EJ_KLART
        return vader, None, VADER_OK
    except Exception as e:
        # nätverksfel, timeout, avbruten anslutning — nätet/tjänsten är nere, inget fel i just den här kontrollen
        return None, f"{type(e).__name__}: {e}", VADER_TILLFALLIGT


def lagg_pa_vader(kalibrering_rad: Dict, stockar: List[Dict], filnamn) -> bool:
    """Lägger weather_at_harvest på kontrollraden FÖRE upserten. Sätter bara nyckeln när vädret hämtats — annars lämnas
    raden orörd (en omimport får aldrig nolla ett befintligt väder). Ett misslyckande loggas och går till import_fel, men
    stoppar aldrig importen. True om väder lades på."""
    punkt = valj_vaderpunkt(stockar, kalibrering_rad.get('datum'))
    if punkt is None:
        logger.warning(f"  ⚠ Väder saknas för {filnamn}: ingen stock med både GPS-position och skördetid")
        _rapportera_import_fel('fakt_kalibrering', filnamn, 1, 'VADER_PERMANENT', 'ingen stock med både GPS-position och skördetid')
        return False
    vader, skal, art = hamta_vader_vid_skord(*punkt)
    if vader is None:
        if art == VADER_EJ_KLART:
            logger.info(f"  ↷ Väder för {filnamn} fylls i senare — {skal}")
        else:
            logger.warning(f"  ⚠ Väder saknas för {filnamn}: {skal}")
            _rapportera_import_fel('fakt_kalibrering', filnamn, 1,
                                   'VADER_PERMANENT' if art == VADER_PERMANENT else 'VADER_SAKNAS', skal)
            if art == VADER_TILLFALLIGT:
                _vader_nat['nere_sedan'] = datetime.now(timezone.utc)   # kompletteringen i samma import försöker inte igen
        return False
    kalibrering_rad['weather_at_harvest'] = vader
    logger.info(f"  Väder vid skörd: {vader['temperature_c']}°C, {vader['precipitation_mm']} mm, {vader['wind_speed_ms']} m/s")
    return True


def _permanenta_vader() -> set:
    """Filnamn som tidigare getts upp permanent (import_fel, felkod VADER_PERMANENT). Kan listan inte läsas gäller tom
    lista: då försöker kompletteringen i stället om, vilket kostar tid men aldrig tappar något."""
    try:
        r = requests.get(f"{SUPABASE_URL}/rest/v1/import_fel?tabell=eq.fakt_kalibrering&felkod=eq.VADER_PERMANENT"
                         f"&select=filnamn&limit=5000", headers=SUPABASE_HEADERS, timeout=30)
        if r.status_code == 200:
            return {x['filnamn'] for x in r.json() if x.get('filnamn')}
    except Exception:
        pass
    return set()


def komplettera_saknat_vader(max_antal: int = 25, skriv: bool = True, http=None, nu: datetime = None,
                             skriv_over: bool = False, ignorera_permanenta: bool = False) -> Dict:
    """Fyller i väder på kontroller som saknar det (äldst först, nyckelpaginering på id).

    KÖN RÖR SIG ALLTID FRAMÅT: max_antal räknar bara hämtningar som faktiskt gick mot Open-Meteo. Kontroller som inte
    behöver nätet kostar inget — de som inte är klara än (ERA5), de som tidigare getts upp (import_fel VADER_PERMANENT) och
    de som saknar användbar position (de skrivs då till VADER_PERMANENT och hoppas över nästa gång). Ett nätverksfel (timeout,
    5xx, 429) avbryter kompletteringen för den här importen, loggas EN gång, och inget mer försöks.

    Utan skriv_over (importens läge) rörs ALDRIG en rad som har väder: läsning med weather_at_harvest=is.null och PATCH med
    samma villkor. skriv_over=True (bara backfill-skriptet, uttryckligen) hämtar om väder även för rader som har det, men
    bara där den lagrade skördetiden skiljer sig från den rätta (omkörning ändrar inget), och PATCH kräver att raden
    fortfarande har det väder vi läste (fetched_at) — annars tas det inte över. Gamla värden returneras i 'aterstall'.

    Kastar aldrig. Rapport: sokta, fyllda, ersatta, inte_klara, hoppade_permanent, redan_ratta, misslyckade [(id, filnamn,
    skäl)], avbrutet (skäl eller None), aterstall [(id, gammalt väder)]. skriv=False räknar bara (torrkörning)."""
    rapport = {'sokta': 0, 'fyllda': 0, 'ersatta': 0, 'inte_klara': 0, 'hoppade_permanent': 0, 'redan_ratta': 0,
               'saknar_stockar': 0, 'misslyckade': [], 'avbrutet': None, 'aterstall': []}
    try:
        http = http or requests
        nu = nu or datetime.now(timezone.utc)
        nere = _vader_nat['nere_sedan']
        if nere is not None and (nu - nere).total_seconds() < VADER_NAT_PAUS_S:
            rapport['avbrutet'] = 'nätfel tidigare i den här importen'   # redan loggat en gång av lagg_pa_vader
            return rapport
        kanda = _permanenta_vader()   # redan i import_fel: skrivs aldrig en gång till
        permanenta = set() if ignorera_permanenta else kanda
        forsok = 0
        sist_id = 0
        while True:
            url = (f"{SUPABASE_URL}/rest/v1/fakt_kalibrering?id=gt.{sist_id}"
                   f"&select=id,filnamn,maskin_id,datum,weather_at_harvest&order=id.asc&limit={VADER_PAGINERING}")
            if not skriv_over:
                url += "&weather_at_harvest=is.null"
            resp = requests.get(url, headers=SUPABASE_HEADERS, timeout=30)
            if resp.status_code != 200:
                logger.warning(f"  ⚠ Väder: kunde inte läsa kontroller: {resp.status_code} {resp.text[:200]}")
                break
            sida = resp.json()
            if not sida:
                break
            for rad in sida:
                sist_id = rad['id']
                if max_antal and forsok >= max_antal:
                    return rapport
                befintligt = rad.get('weather_at_harvest')
                if befintligt and not skriv_over:
                    continue   # skydd utöver filtret: en rad med väder rörs aldrig av importen
                rapport['sokta'] += 1
                try:
                    if rad['filnamn'] in permanenta:
                        rapport['hoppade_permanent'] += 1
                        continue
                    enc = quote(str(rad['filnamn']), safe='')
                    sresp = requests.get(
                        f"{SUPABASE_URL}/rest/v1/detalj_kontroll_stock?filnamn=eq.{enc}&maskin_id=eq.{quote(str(rad['maskin_id']), safe='')}"
                        f"&select=stem_lat,stem_lon,harvest_date,tid_ar_utc", headers=SUPABASE_HEADERS, timeout=30)
                    if sresp.status_code != 200:
                        rapport['misslyckade'].append((rad['id'], rad['filnamn'], f"kunde inte läsa stockarna: {sresp.status_code}"))
                        continue
                    stockar = []
                    for s in sresp.json():
                        # tid_ar_utc=true → verkligt UTC (görs om till väggklocka som parsern använder), annars redan väggklocka
                        lokal = db_tid_till_lokal(s.get('harvest_date'), bool(s.get('tid_ar_utc')))
                        stockar.append({'stem_lat': None if s.get('stem_lat') is None else float(s['stem_lat']),
                                        'stem_lon': None if s.get('stem_lon') is None else float(s['stem_lon']),
                                        'harvest_date': lokal})
                    punkt = valj_vaderpunkt(stockar, rad.get('datum'))
                    if punkt is None and not stockar and befintligt:
                        # Ren upprepning i en ackumulerande fil: alla stockar låg redan i en tidigare fil och
                        # finns bara kvar där (detalj_kontroll_stock_fysisk_unik). Raden har väder sedan förut —
                        # det lämnas som det är, och det är inget fel.
                        rapport['saknar_stockar'] += 1
                        continue
                    if punkt is None:
                        skal = 'ingen stock med både GPS-position och skördetid'
                        rapport['misslyckade'].append((rad['id'], rad['filnamn'], skal))
                        if skriv and rad['filnamn'] not in kanda:
                            _rapportera_import_fel('fakt_kalibrering', rad['filnamn'], 1, 'VADER_PERMANENT', skal)
                        continue   # kostar inget nätanrop och räknas inte mot max_antal
                    if befintligt and skriv_over:
                        gammal = parse_tid_utc((befintligt or {}).get('harvest_time'))
                        if gammal is not None and abs((gammal - punkt[2]).total_seconds()) < 1:
                            rapport['redan_ratta'] += 1
                            continue
                    # Yngre kontroller hämtas ur prognos-API:t (vädret direkt). Bara en timme som inte varit, och — vid
                    # skriv_over (backfill) — en ung rad, hoppas över: ett befintligt värde ska aldrig bytas mot ett prognosvärde.
                    grans = nu - timedelta(days=VADER_ARKIV_FORDROJNING_DAGAR) if skriv_over else nu
                    if punkt[2] + timedelta(minutes=30) > grans:
                        rapport['inte_klara'] += 1   # hämtas inte: kostar inget nätanrop
                        continue
                    forsok += 1
                    vader, skal, art = hamta_vader_vid_skord(*punkt, http=http, nu=nu)
                    if vader is None:
                        if art == VADER_EJ_KLART:
                            rapport['inte_klara'] += 1
                        elif art == VADER_TILLFALLIGT:
                            rapport['avbrutet'] = skal
                            _vader_nat['nere_sedan'] = nu
                            logger.warning(f"  ⚠ Väder: {skal} — avbryter kompletteringen för den här importen "
                                           f"({rapport['fyllda']} ifyllda, resten försöks vid nästa import)")
                            return rapport
                        else:
                            rapport['misslyckade'].append((rad['id'], rad['filnamn'], skal))
                            if skriv and rad['filnamn'] not in kanda:
                                _rapportera_import_fel('fakt_kalibrering', rad['filnamn'], 1, 'VADER_PERMANENT', skal)
                        continue
                    if not skriv:
                        rapport['ersatta' if befintligt else 'fyllda'] += 1
                        continue
                    if befintligt:
                        villkor = "weather_at_harvest->>fetched_at=eq." + quote(str(befintligt.get('fetched_at')), safe='')
                    else:
                        villkor = "weather_at_harvest=is.null"
                    presp = requests.patch(
                        f"{SUPABASE_URL}/rest/v1/fakt_kalibrering?id=eq.{rad['id']}&{villkor}",
                        headers={**SUPABASE_HEADERS, 'Prefer': 'return=representation'},
                        json={'weather_at_harvest': vader}, timeout=30)
                    if presp.status_code in (200, 204) and len(presp.json() or []) == 1:
                        if befintligt:
                            rapport['ersatta'] += 1
                            rapport['aterstall'].append((rad['id'], befintligt))
                        else:
                            rapport['fyllda'] += 1
                        _vader_nat['nere_sedan'] = None
                    else:
                        rapport['misslyckade'].append((rad['id'], rad['filnamn'], f"skrivningen gav {presp.status_code} {presp.text[:100]}"))
                except Exception as e:
                    rapport['misslyckade'].append((rad.get('id'), rad.get('filnamn'), f"{type(e).__name__}: {e}"))
            if len(sida) < VADER_PAGINERING:
                break
    except Exception as e:
        logger.warning(f"  ⚠ Väder: komplettering avbröts: {e}")
    return rapport


# Nyckeln i unika indexet detalj_kontroll_stock_fysisk_unik (migration 20261024180037): samma maskin, skördetid,
# stocknummer och mättider = samma FYSISKA mätning, oavsett vilken HQC-fil den kom i. stam_nummer ingår INTE:
# maskinen numrerar om stammarna i varje kumulativ fil, så samma stock står under olika stam_nummer
# (harvest_date är det som identifierar stammen). Förra nyckeln hade med stam_nummer och släppte igenom
# 410 kopior.
KONTROLL_STOCK_NYCKEL = ['maskin_id', 'harvest_date', 'stock_nummer',
                         'machine_measurement_date', 'operator_measurement_date']


def save_hqc_to_supabase(data: Dict) -> bool:
    """Spara HQC-data till Supabase"""
    try:
        fel = []

        # === Innehålls-grind: hoppa över om samma mätning redan importerats
        #     under ett ANNAT filnamn (samma innehalls_hash). Fil-checken på
        #     filnamn (i process_file) fångar samma-filnamn-omkörning. ===
        kal = (data.get('kalibrering') or [{}])[0]
        h = kal.get('innehalls_hash')
        maskin_id = kal.get('maskin_id')
        filnamn = data.get('filnamn')
        if h and maskin_id:
            url = (
                f"{SUPABASE_URL}/rest/v1/fakt_kalibrering"
                f"?maskin_id=eq.{quote(str(maskin_id), safe='')}"
                f"&innehalls_hash=eq.{h}&select=filnamn&limit=1"
            )
            try:
                r = requests.get(url, headers=SUPABASE_HEADERS, timeout=30)
                if r.status_code == 200 and r.json():
                    befintlig = r.json()[0].get('filnamn')
                    if befintlig != filnamn:
                        logger.info(
                            f"  ↷ Innehåll redan importerat som '{befintlig}' "
                            f"— hoppar över dubblett"
                        )
                        return True  # filen hanteras (markeras/flyttas), inga nya rader
            except Exception as e:
                logger.warning(f"  ⚠ Kunde inte kontrollera innehålls-hash: {e}")

        # Kontroll-raden skapas BARA om filen har kontrollstockar. Tom fil
        # (0 stockar) → ingen kontroll-rad/hash — men historiken nedan körs ändå
        # (36 av 67 kalibreringshändelser kommer från 0-stock-filer).
        if data.get('kalibrering') and data.get('kontroll_stockar'):
            # Väder vid skörd — fail-soft (kastar aldrig, stoppar aldrig importen), se blocket ovan
            try:
                lagg_pa_vader(data['kalibrering'][0], data['kontroll_stockar'], filnamn)
            except Exception as e:
                logger.warning(f"  ⚠ Väder saknas för {filnamn}: {type(e).__name__}: {e}")
            if upsert_data(
                'fakt_kalibrering',
                data['kalibrering'],
                unique_columns=['filnamn']
            ) == 0:
                fel.append('fakt_kalibrering')
        elif not data.get('kontroll_stockar'):
            logger.info("  ↷ Tom fil (0 kontrollstockar) — ingen kontroll-rad (behåller ev. kalibreringshistorik)")

        if data.get('kalibrering_historik'):
            if upsert_data(
                'fakt_kalibrering_historik',
                data['kalibrering_historik'],
                unique_columns=['datum', 'maskin_id', 'tradslag', 'typ']
            ) == 0:
                fel.append('fakt_kalibrering_historik')

        if data.get('kontroll_stockar'):
            # Ackumulerande HQC-filer upprepar alla tidigare stockar. EN rad per fysisk mätning
            # (index detalj_kontroll_stock_fysisk_unik): det som redan finns hoppas över, bara det
            # nya läggs till. 'ignore', inte 'merge' — en upprepad stock ska aldrig skriva över den
            # äldsta kopian (vars kontroll_datum är dagen mätningen först exporterades).
            if upsert_data(
                'detalj_kontroll_stock',
                data['kontroll_stockar'],
                unique_columns=KONTROLL_STOCK_NYCKEL,
                on_conflict='ignore'
            ) == 0:
                fel.append('detalj_kontroll_stock')

        if data.get('kontroll_stammar'):
            if upsert_data(
                'detalj_kontroll_stam',
                data['kontroll_stammar'],
                unique_columns=['filnamn', 'stam_nummer']
            ) == 0:
                fel.append('detalj_kontroll_stam')

        # Matpunkter behöver detalj_kontroll_stock.id (FK), som genereras
        # av databasen vid INSERT. Slå upp id per (stam_nummer, stock_nummer)
        # via REST efter stock-upserten.
        if data.get('kontroll_matpunkter'):
            import urllib.parse
            filnamn = data.get('filnamn')
            stock_id_lookup = {}
            stock_lookup_ok = False
            if filnamn:
                enc = urllib.parse.quote(filnamn, safe='')
                url = (
                    f"{SUPABASE_URL}/rest/v1/detalj_kontroll_stock"
                    f"?filnamn=eq.{enc}"
                    f"&select=id,stam_nummer,stock_nummer"
                )
                try:
                    resp = requests.get(url, headers=SUPABASE_HEADERS, timeout=30)
                    if resp.status_code == 200:
                        stock_lookup_ok = True
                        for row in resp.json():
                            stock_id_lookup[(row['stam_nummer'], row['stock_nummer'])] = row['id']
                    else:
                        logger.warning(
                            f"  ⚠ Kunde inte slå upp detalj_kontroll_stock.id: "
                            f"{resp.status_code} {resp.text[:200]}"
                        )
                except Exception as e:
                    logger.warning(f"  ⚠ Fel vid stock-id-lookup: {e}")

            matpunkter_med_id = []
            for mp in data['kontroll_matpunkter']:
                stock_id = stock_id_lookup.get((mp['stam_nummer'], mp['stock_nummer']))
                if stock_id is None:
                    continue
                matpunkter_med_id.append({
                    'detalj_kontroll_stock_id': stock_id,
                    'position_cm': mp['position_cm'],
                    'diameter_maskin_mm': mp['diameter_maskin_mm'],
                    'diameter_operator_mm': mp['diameter_operator_mm'],
                    'klave_first_mm': mp['klave_first_mm'],
                    'klave_second_mm': mp['klave_second_mm'],
                })

            saknade = len(data['kontroll_matpunkter']) - len(matpunkter_med_id)
            if saknade > 0 and stock_lookup_ok:
                # Stockarna fanns redan under en tidigare fil (ackumulerande export) och har sina
                # mätpunkter sedan dess — inget fel.
                logger.info(
                    f"  ↷ {saknade} matpunkter hör till stockar som redan importerats under en tidigare fil"
                )
            elif saknade > 0:
                logger.warning(
                    f"  ⚠ {saknade} matpunkter saknade detalj_kontroll_stock_id, ej sparade"
                )

            if matpunkter_med_id:
                if upsert_data(
                    'detalj_kontroll_stock_matpunkt',
                    matpunkter_med_id,
                    unique_columns=['detalj_kontroll_stock_id', 'position_cm']
                ) == 0:
                    fel.append('detalj_kontroll_stock_matpunkt')

        if fel:
            logger.error(f"  ✗ Misslyckades spara till: {', '.join(fel)}")
            return False

        # Fyll i väder på äldre kontroller som väntade på ERA5 eller vars hämtning föll (aldrig ett importfel)
        rapport = komplettera_saknat_vader(max_antal=25)
        if rapport['fyllda'] or rapport['misslyckade']:
            logger.info(f"  Väder, komplettering: {rapport['fyllda']} ifyllda, {rapport['inte_klara']} inte klara, "
                        f"{rapport['hoppade_permanent']} uppgivna, {len(rapport['misslyckade'])} misslyckade")
        return True
    except Exception as e:
        logger.error(f"  Fel vid sparande av HQC: {e}")
        return False

LASS_SORTIMENT_NYCKEL = ('maskin_id', 'objekt_id', 'datum', 'lass_nummer', 'sortiment_id')


def aggregera_lass_sortiment(rader: List[Dict]) -> List[Dict]:
    """Slår ihop rader med samma nyckel (maskin, objekt, datum, lass, sortiment) till EN rad. Volymerna summeras — samma
    sak som fakt_lass.volym_m3sob gör över alla PartialLoad, så summan av sortimenten i ett lass är fortfarande lassets
    volym. m3sub är None (okänd) om NÅGON av delarna saknar den: en summa av kända delar vore ett påstående om helheten.
    Ordningen behålls (första förekomsten). Ren: indatan ändras inte."""
    ut: Dict[tuple, Dict] = {}
    for r in rader:
        k = tuple(str(r.get(f)) for f in LASS_SORTIMENT_NYCKEL)
        if k not in ut:
            ut[k] = dict(r)
            continue
        a = ut[k]
        a['volym_m3sob'] = (a.get('volym_m3sob') or 0) + (r.get('volym_m3sob') or 0)
        a['volym_m3sub'] = (a['volym_m3sub'] + r['volym_m3sub']
                            if a.get('volym_m3sub') is not None and r.get('volym_m3sub') is not None else None)
    return list(ut.values())


def save_fpr_to_supabase(data: Dict) -> bool:
    """Spara FPR-data till Supabase"""
    try:
        fel = []

        # Maskiner med manuell datakälla får inga lass ur filer (se fpr_avvisas_manuell).
        if fpr_avvisas_manuell(data):
            return False

        if data.get('maskin'):
            log_if_new_maskin(data['maskin'].get('maskin_id', ''), data['maskin'].get('maskin_typ', 'Okänd'))
            if upsert_maskin(data['maskin']) == 0:
                fel.append('dim_maskin')

        if data.get('operatorer'):
            if upsert_data('dim_operator', data['operatorer'], ['operator_id']) == 0:
                fel.append('dim_operator')

        if data.get('objekt'):
            # Gemensam skrivpolicy — fyller luckor, skriver aldrig över
            # mänskligt underhållna fält
            if upsert_dim_objekt(data['objekt']) == 0:
                fel.append('dim_objekt')

        if data.get('destinationer'):
            if upsert_data('dim_destination', data['destinationer'], ['destination_id']) == 0:
                fel.append('dim_destination')

        if data.get('sortiment'):
            sortiment_med_namn = [s for s in data['sortiment'] if har_namn(s)]
            if sortiment_med_namn:
                upsert_nyckelgrupperat('dim_sortiment', sortiment_med_namn, ['sortiment_id'])

        # Lass – KRITISK
        if data.get('lass'):
            lass_data = []
            lass_sortiment_data = []
            for l in data['lass']:
                sortiment_list = l.get('sortiment', [])
                lass_copy = {k: v for k, v in l.items() if k != 'sortiment'}
                # Hoppa lass utan objekt_id
                if not lass_copy.get('objekt_id'):
                    continue
                lass_data.append(lass_copy)
                # Bygg sortiment per lass
                for s in sortiment_list:
                    # (… or 0): volym_m3sub kan vara None när FPR-filen saknade
                    # loadVolumeCategory (= okänd, inte noll). None > 0 kastar.
                    if s.get('sortiment_id') and ((s.get('volym_m3sob') or 0) > 0 or (s.get('volym_m3sub') or 0) > 0):
                        lass_sortiment_data.append({
                            'maskin_id': lass_copy['maskin_id'],
                            'objekt_id': lass_copy['objekt_id'],
                            'datum': lass_copy['datum'],
                            'lass_nummer': lass_copy['lass_nummer'],
                            'sortiment_id': s['sortiment_id'],
                            'sortiment_namn': s.get('sortiment_namn', ''),
                            'volym_m3sob': s.get('volym_m3sob', 0),
                            # None bevaras — okänd volym ska stå som NULL i DB,
                            # aldrig som 0 (vilket vore ett annat påstående).
                            'volym_m3sub': s.get('volym_m3sub'),
                            'filnamn': lass_copy['filnamn']
                        })
            if lass_data:
                if upsert_data('fakt_lass', lass_data, ['maskin_id', 'objekt_id', 'lass_nummer', 'datum']) == 0:
                    fel.append('fakt_lass')
            # EN rad per (lass, sortiment): två PartialLoad med samma produkt i ett lass gav två rader med samma nyckel i
            # samma POST, och Postgres vägrar hela batchen ("ON CONFLICT DO UPDATE command cannot affect row a second
            # time") — hela filens sortiment försvann (Rössmåla gallring: 66 lass, GROT Kroksjömåla). Misslyckandet
            # ignorerades dessutom, så filen räknades som importerad.
            lass_sortiment_data = aggregera_lass_sortiment(lass_sortiment_data)
            if lass_sortiment_data:
                if upsert_data('fakt_lass_sortiment', lass_sortiment_data,
                               ['maskin_id', 'objekt_id', 'datum', 'lass_nummer', 'sortiment_id']) == 0:
                    fel.append('fakt_lass_sortiment')

        if data.get('skotning_status'):
            upsert_data('fakt_skotning_status', data['skotning_status'],
                       ['maskin_id', 'objekt_id', 'sortiment_id', 'start_tid'])

        if fel:
            logger.error(f"  ✗ Misslyckades spara till: {', '.join(fel)}")
            return False

        auto_status_pagaende(data)  # planerad→pagaende + mata av kön (AUTO_STATUS_LAGE)
        auto_avslut(data)           # sätt avslut-flaggor när maskinen flyttat + avsluta (AUTO_AVSLUT_LAGE)
        return True
    except Exception as e:
        logger.error(f"  Fel vid sparande av FPR: {e}")
        return False

# ============================================================
# FILHANTERING
# ============================================================

def unik_destination(filtyp_mapp: str, filnamn: str) -> str:
    """Sökväg i Behandlade som ALDRIG skriver över något: basnamnet om det är
    ledigt, annars _YYYYMMDD_HHMMSS, och om också det är upptaget (två filer med
    samma namn inom samma sekund) _2, _3 … Suffixet efter tidsstämpeln läses
    fortfarande rätt av fil_recency."""
    dest_path = os.path.join(filtyp_mapp, filnamn)
    if not os.path.exists(dest_path):
        return dest_path
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    base, ext = os.path.splitext(filnamn)
    dest_path = os.path.join(filtyp_mapp, f"{base}_{timestamp}{ext}")
    n = 2
    while os.path.exists(dest_path):
        dest_path = os.path.join(filtyp_mapp, f"{base}_{timestamp}_{n}{ext}")
        n += 1
    return dest_path


def move_to_behandlade(filepath: str, maskin_id: str, filtyp: str) -> bool:
    """Flytta fil till Behandlade/MaskinID/Filtyp/. Returnerar True om lyckad.
    Namnkrock i Behandlade löses med suffix (unik_destination) — en fil som
    redan ligger där skrivs aldrig över.
    3 försök med exponentiell backoff (3s, 9s) för OneDrive-lås."""
    try:
        maskin_mapp = os.path.join(BEHANDLADE, maskin_id)
        filtyp_mapp = os.path.join(maskin_mapp, filtyp)
        os.makedirs(filtyp_mapp, exist_ok=True)

        filnamn = os.path.basename(filepath)
        dest_path = unik_destination(filtyp_mapp, filnamn)

        for attempt in range(1, 4):
            try:
                shutil.move(filepath, dest_path)
                logger.info(f"  ✓ Flyttad till {os.path.relpath(dest_path, ONEDRIVE_BASE)}")
                return True
            except (PermissionError, OSError) as e:
                if attempt < 3:
                    vantetid = 3 ** attempt  # 3s, 9s
                    logger.warning(f"  ⚠ Flytt misslyckades (försök {attempt}/3), väntar {vantetid}s: {e}")
                    time.sleep(vantetid)
                else:
                    logger.error(f"  ✗ Flytt misslyckades slutgiltigt efter 3 försök: {e}")
    except Exception as e:
        logger.error(f"  Fel vid flytt av fil: {e}")
    return False

def log_if_new_maskin(maskin_id: str, maskin_typ: str):
    """Loggar om maskinen är ny i dim_maskin."""
    try:
        response = requests.get(
            f"{SUPABASE_URL}/rest/v1/dim_maskin?maskin_id=eq.{maskin_id}&select=maskin_id",
            headers=SUPABASE_HEADERS, timeout=10
        )
        if response.status_code == 200 and len(response.json()) == 0:
            logger.info(f"  ✓ Ny maskin registrerad automatiskt: {maskin_id} ({maskin_typ})")
    except Exception:
        pass

# Beskrivande fält som admin ÄGER så snart maskinen är bekräftad. Importen får
# aldrig skriva över dem då — maskindata skriver aldrig över mänsklig kunskap
# (speglar arbetsdag.bekraftad-guarden + objekt-namnpolicyn). Obekräftade
# maskiner uppdateras fortfarande fullt ut så metadatan hålls färsk tills Martin
# bekräftar i admin. Övriga fält (aggregat, ägare, chassi …) är rent fil-ägda
# och uppdateras alltid.
MASKIN_ADMIN_FALT = ('tillverkare', 'modell', 'maskin_typ')

def maskin_ar_bekraftad(maskin_id: str) -> bool:
    """True om maskinen finns i dim_maskin med bekraftad = true.
    Osäkert svar (nätfel etc.) → False = importen uppdaterar som vanligt;
    en bekräftad maskin får då i värsta fall ett fil-värde tillbakaskrivet,
    aldrig tvärtom (aldrig radering av mänsklig kunskap på falsk grund)."""
    try:
        r = requests.get(
            f"{SUPABASE_URL}/rest/v1/dim_maskin?maskin_id=eq.{maskin_id}&select=bekraftad",
            headers=SUPABASE_HEADERS, timeout=10
        )
        if r.status_code == 200:
            rows = r.json()
            return bool(rows) and rows[0].get('bekraftad') is True
    except Exception:
        pass
    return False

def maskin_datakalla(maskin_id: str) -> str:
    """dim_maskin.datakalla: 'auto' (maskinfiler) eller 'manuell' (föraren registrerar
    lass i appen — FPR-filer för maskinen AVVISAS). Osäkert svar (nätfel, kolumnen
    saknas) → 'auto' = importen kör som vanligt; hellre en fil för mycket än en tappad."""
    try:
        r = requests.get(
            f"{SUPABASE_URL}/rest/v1/dim_maskin?maskin_id=eq.{maskin_id}&select=datakalla",
            headers=SUPABASE_HEADERS, timeout=10
        )
        if r.status_code == 200:
            rows = r.json()
            if rows and rows[0].get('datakalla') == 'manuell':
                return 'manuell'
    except Exception:
        pass
    return 'auto'


def fpr_avvisas_manuell(data: Dict) -> bool:
    """True (+ loggrad) om FPR-filens maskin har datakalla='manuell': lassen för den
    maskinen registreras av föraren i arbetsrapporten (fakt_lass, filnamn 'manuell'),
    och en fil skulle dubblera dem. En maskin har EN källa."""
    maskin_id = (data.get('maskin') or {}).get('maskin_id') or ''
    if maskin_id and maskin_datakalla(maskin_id) == 'manuell':
        logger.warning(
            f"  ⚠ FPR-fil AVVISAD: {maskin_id} har datakalla='manuell' — lassen registreras "
            f"i appen, filen importeras inte (byt datakalla i admin → Maskiner om det är fel)")
        return True
    return False


def upsert_maskin(maskin: dict) -> int:
    """Upsert dim_maskin med människa-vinner-guard. Bekräftade maskiner behåller
    sina admin-ägda fält (MASKIN_ADMIN_FALT); nya/obekräftade maskiner skapas
    och uppdateras fullt ut (föds bekraftad = false via DB-default). Returnerar
    antal påverkade rader (0 = fel), eller 1 om inget kvarstod att skriva."""
    mid = maskin.get('maskin_id')
    if not mid:
        return upsert_data('dim_maskin', [maskin], ['maskin_id'])
    payload = dict(maskin)
    if maskin_ar_bekraftad(mid):
        for f in MASKIN_ADMIN_FALT:
            payload.pop(f, None)
        # Bara nyckel/fil-speglingar kvar utan eget värde → inget att uppdatera.
        if all(k in ('maskin_id', 'chassi') for k in payload):
            return 1
    return upsert_data('dim_maskin', [payload], ['maskin_id'])

def is_file_already_imported(filnamn: str) -> bool:
    """Kolla om fil redan är importerad med status OK. FEL-filer tillåts omimporteras."""
    try:
        response = requests.get(
            f"{SUPABASE_URL}/rest/v1/meta_importerade_filer?filnamn=eq.{filnamn}&status=eq.OK&select=id",
            headers=SUPABASE_HEADERS,
            timeout=30
        )
        if response.status_code == 200:
            return len(response.json()) > 0
        return False
    except:
        return False

def get_import_time(filnamn: str) -> Optional[float]:
    """Hämta importerad_tid som UNIX timestamp för en fil. Returnerar None om ej hittad."""
    try:
        response = requests.get(
            f"{SUPABASE_URL}/rest/v1/meta_importerade_filer?filnamn=eq.{filnamn}&status=eq.OK&select=importerad_tid",
            headers=SUPABASE_HEADERS,
            timeout=30
        )
        if response.status_code == 200:
            rows = response.json()
            if rows and rows[0].get('importerad_tid'):
                from datetime import timezone
                dt = datetime.fromisoformat(rows[0]['importerad_tid'].replace('Z', '+00:00'))
                return dt.timestamp()
        return None
    except:
        return None

def delete_meta_entry(filnamn: str):
    """Ta bort alla meta-poster (OK och FEL) för en fil."""
    try:
        requests.delete(
            f"{SUPABASE_URL}/rest/v1/meta_importerade_filer?filnamn=eq.{filnamn}",
            headers=SUPABASE_HEADERS,
            timeout=30
        )
    except:
        pass

def mark_file_imported(filnamn: str, filtyp: str, maskin_id: str, status: str = 'OK', felmeddelande: str = None):
    """Markera fil som importerad. Tar bort gamla FEL-rader vid omimport."""
    try:
        # Ta bort alla gamla rader (OK + FEL) för denna fil så vi inte får dubletter
        requests.delete(
            f"{SUPABASE_URL}/rest/v1/meta_importerade_filer?filnamn=eq.{filnamn}",
            headers=SUPABASE_HEADERS,
            timeout=30
        )

        data = {
            'filnamn': filnamn,
            'filtyp': filtyp,
            'maskin_id': maskin_id,
            'status': status
        }
        if felmeddelande:
            data['felmeddelande'] = felmeddelande

        requests.post(
            f"{SUPABASE_URL}/rest/v1/meta_importerade_filer",
            json=data,
            headers=SUPABASE_HEADERS,
            timeout=30
        )
    except Exception as e:
        logger.error(f"  Kunde inte logga import: {e}")

def hamta_meta_ok(filnamn: str) -> Optional[Dict[str, Any]]:
    """Metaraden (maskin_id, filtyp) om filen har status OK, annars None.
    Maskin och filtyp ur raden är samma värden som flytten använde —
    filnamnet bär dem inte alltid (Gallring Santhe 2026. … .mom,
    Ponsse-objektet PONS20SDJAA… matchar inte _PONS\\d+_)."""
    try:
        response = requests.get(
            f"{SUPABASE_URL}/rest/v1/meta_importerade_filer?filnamn=eq.{filnamn}&status=eq.OK"
            f"&select=maskin_id,filtyp&limit=1",
            headers=SUPABASE_HEADERS, timeout=30)
        if response.status_code == 200:
            rows = response.json()
            if rows:
                return rows[0] or {}
        return None
    except Exception:
        return None


def finns_i_behandlade(filnamn: str) -> bool:
    """Ligger filen (under sitt eget namn) i Behandlade/<någon maskin>/<filtyp>/?
    Alla maskinmappar och skiftlägen prövas: hellre en missad flytt-miss än en
    onödig omimport."""
    try:
        for maskin in os.listdir(BEHANDLADE):
            for sub in ('MOM', 'mom', 'HPR', 'hpr', 'HQC', 'hqc', 'FPR', 'fpr'):
                if os.path.exists(os.path.join(BEHANDLADE, maskin, sub, filnamn)):
                    return True
    except OSError:
        pass
    return False


def flytta_redan_importerad(filepath: str, meta: Dict[str, Any]) -> bool:
    """Filen är redan importerad (OK i meta) och arkiverad men en kopia ligger
    i Inkommande. Flytta ut den — annars ligger den kvar för alltid, körs om
    vid varje genomsökning och gap_check larmar. Namnkrock → suffix, inget
    skrivs över. Importen körs INTE om (datan är redan sparad)."""
    filnamn = os.path.basename(filepath)
    ext = os.path.splitext(filnamn)[1].lower()
    maskin_id = (meta or {}).get('maskin_id') or 'Okand'
    filtyp = (meta or {}).get('filtyp') or ext[1:].upper()
    logger.info(f"  Redan importerad och arkiverad — flyttar kopian i Inkommande till Behandlade (suffix vid namnkrock)")
    return move_to_behandlade(filepath, maskin_id, filtyp)


# ============================================================
# PROCESSERA FIL
# ============================================================

def process_file(filepath: str) -> bool:
    """Processera en fil baserat på filtyp"""
    filnamn = os.path.basename(filepath)
    ext = os.path.splitext(filnamn)[1].lower()
    
    logger.info(f"\n{'='*50}")
    logger.info(f"Processar: {filnamn}")
    logger.info(f"{'='*50}")
    
    # Startup-scan: om filen är markerad OK i meta men saknas i Behandlade har
    # flytten misslyckats (t.ex. OneDrive-lås). Rensa meta så att importen körs om.
    # Maskin och filtyp läses ur metaraden, inte ur filnamnet: filer som heter
    # "Gallring Santhe 2026. … .mom" eller Ponsse-objekt (PONS20SDJAA…) har
    # ingen maskin som regexen _(PONS|R|A)\d+_ kan hitta, och hoppade förut över
    # kontrollen helt.
    meta = hamta_meta_ok(filnamn)
    if meta is not None and not finns_i_behandlade(filnamn):
        logger.warning(
            f"  ⚠ {filnamn}: meta=OK men saknas i Behandlade"
            f" — trolig flytt-miss. Rensar meta och re-importerar.")
        delete_meta_entry(filnamn)
        meta = None

    # Kolla om redan importerad
    if meta is not None:
        # Kumulativa filer (MOM/FPR) kan ha uppdaterats sedan import.
        # Jämför filens mtime med importerad_tid — omimportera om nyare.
        uppdaterad = False
        if ext in ('.mom', '.fpr'):
            try:
                file_mtime = os.path.getmtime(filepath)
                import_time = get_import_time(filnamn)
                if import_time and file_mtime > import_time + 60:  # 60s marginal
                    logger.info(f"  Fil uppdaterad sedan import — omimporterar")
                    delete_meta_entry(filnamn)
                    uppdaterad = True
            except Exception:
                pass
        if not uppdaterad:
            # En fil som är OK i meta ska aldrig bli liggande i Inkommande.
            return flytta_redan_importerad(filepath, meta)

    # Vänta lite så filen hinner skrivas klart
    time.sleep(1)
    
    try:
        if ext == '.mom':
            data = parse_mom_file(filepath)
            success = save_mom_to_supabase(data)
        elif ext == '.hpr':
            data = parse_hpr_file(filepath)
            success = save_hpr_to_supabase(data)
        elif ext == '.hqc':
            data = parse_hqc_file(filepath)
            success = save_hqc_to_supabase(data)
        elif ext == '.fpr':
            data = parse_fpr_file(filepath)
            if fpr_avvisas_manuell(data):
                # Ut ur Inkommande så den inte plockas upp varje scan; märkt AVVISAD i meta.
                maskin_id = data.get('maskin', {}).get('maskin_id', 'Okand')
                moved = move_to_behandlade(filepath, maskin_id, 'FPR')
                mark_file_imported(filnamn, 'FPR', maskin_id, 'AVVISAD',
                                   "datakalla='manuell' — lass registreras i appen, filen importeras inte")
                return moved
            success = save_fpr_to_supabase(data)
        else:
            logger.warning(f"  Okänd filtyp: {ext}")
            return False
        
        if success:
            maskin_id = data.get('maskin', {}).get('maskin_id', 'Okand')
            filtyp = data.get('filtyp', ext[1:].upper())

            moved = move_to_behandlade(filepath, maskin_id, filtyp)
            if moved:
                mark_file_imported(filnamn, filtyp, maskin_id)
                logger.info(f"  ✓ KLAR!")
            else:
                mark_file_imported(filnamn, filtyp, maskin_id, 'FEL',
                                   'Fil sparad till DB men flytt till Behandlade misslyckades')
                logger.error(f"  ✗ Sparad till DB men kunde ej flytta — markerad FEL för omimport")
            return moved
        else:
            mark_file_imported(filnamn, ext[1:].upper(), '', 'FEL', 'Kunde inte spara till databas')
            return False
            
    except Exception as e:
        logger.error(f"  ✗ FEL: {e}")
        mark_file_imported(filnamn, ext[1:].upper(), '', 'FEL', str(e))
        return False

# ============================================================
# FILÖVERVAKNING (WATCHDOG)
# ============================================================

class FileHandler(FileSystemEventHandler):
    """Hanterar nya filer i Inkommande-mappen.
    Lyssnar på on_created, on_modified och on_moved — OneDrive-sync triggar
    inte alltid on_created vid SMB-style synk, så on_modified+on_moved är
    skyddsnät. Dedupering sker via self.processed_files."""

    def __init__(self):
        self.processed_files = set()

    def on_created(self, event):
        self._dispatch(event, 'created')

    def on_modified(self, event):
        self._dispatch(event, 'modified')

    def on_moved(self, event):
        # on_moved har dest_path (var filen hamnade), inte src_path
        if event.is_directory:
            return
        self._process(event.dest_path, 'moved')

    def _dispatch(self, event, event_type: str):
        if event.is_directory:
            return
        self._process(event.src_path, event_type)

    def _process(self, filepath: str, event_type: str):
        ext = os.path.splitext(filepath)[1].lower()

        # Endast Stanford2010-filer
        if ext not in ['.mom', '.hpr', '.hqc', '.fpr']:
            return

        # Undvik dubbel-processing
        if filepath in self.processed_files:
            return

        self.processed_files.add(filepath)

        logger.info(f"Watchdog [{event_type}]: {os.path.basename(filepath)}")

        # Vänta så filen hinner kopieras klart
        time.sleep(2)

        # Processa filen
        process_file(filepath)

        # Rensa processed_files efter ett tag
        if len(self.processed_files) > 100:
            self.processed_files.clear()

def start_watching():
    """Starta övervakning av Inkommande-mappen"""
    logger.info(f"\n{'='*60}")
    logger.info("SKOGSMASKIN IMPORT - ÖVERVAKNING STARTAD")
    logger.info(f"{'='*60}")
    logger.info(f"Övervakar: {INKOMMANDE}")
    logger.info(f"Behandlade: {BEHANDLADE}")
    logger.info("Tryck Ctrl+C för att avsluta")
    logger.info(f"{'='*60}\n")
    
    event_handler = FileHandler()
    observer = Observer()
    observer.schedule(event_handler, INKOMMANDE, recursive=False)
    observer.start()
    
    try:
        senaste_svep = time.monotonic()
        while True:
            time.sleep(1)
            if time.monotonic() - senaste_svep >= STATUS_SVEP_SEK:
                senaste_svep = time.monotonic()
                status_svep()
    except KeyboardInterrupt:
        observer.stop()
        logger.info("\nÖvervakning avslutad.")
    
    observer.join()

# ============================================================
# HUVUDPROGRAM
# ============================================================

def process_existing_files():
    """Processa alla befintliga filer i Inkommande"""
    logger.info(f"\nLetar efter befintliga filer i {INKOMMANDE}...")
    
    files = []
    for ext in ['*.mom', '*.hpr', '*.hqc', '*.fpr']:
        files.extend(Path(INKOMMANDE).glob(ext))
    
    if not files:
        logger.info("Inga filer hittades.")
        return
    
    logger.info(f"Hittade {len(files)} filer")
    
    processed = 0
    errors = 0
    
    for filepath in sorted(files):
        if process_file(str(filepath)):
            processed += 1
        else:
            errors += 1
    
    logger.info(f"\n{'='*50}")
    logger.info(f"SAMMANFATTNING")
    logger.info(f"{'='*50}")
    logger.info(f"Processade: {processed}")
    logger.info(f"Fel/hoppade: {errors}")
    logger.info(f"{'='*50}")

def cleanup_avbrott_duplicates():
    """Rensa dubletter i fakt_avbrott och skapa UNIQUE constraint"""
    logger.info("Rensar dubletter i fakt_avbrott och skapar UNIQUE constraint...")
    cleanup_sql = """
    DELETE FROM fakt_avbrott a
    USING fakt_avbrott b
    WHERE a.id > b.id
      AND a.maskin_id = b.maskin_id
      AND a.datum = b.datum
      AND COALESCE(a.kategori_kod, '') = COALESCE(b.kategori_kod, '')
      AND COALESCE(a.klockslag::text, '') = COALESCE(b.klockslag::text, '');
    """
    constraint_sql = """
    ALTER TABLE fakt_avbrott
    ADD CONSTRAINT unique_avbrott
    UNIQUE (maskin_id, datum, klockslag, kategori_kod);
    """
    full_sql = cleanup_sql + constraint_sql
    try:
        resp = requests.post(
            f"{SUPABASE_URL}/rest/v1/rpc/exec_sql",
            json={"query": full_sql},
            headers=SUPABASE_HEADERS,
            timeout=30
        )
        if resp.status_code in [200, 204]:
            logger.info("  Dubletter rensade och UNIQUE constraint skapad.")
        else:
            logger.warning(f"  Kunde inte köra via RPC: {resp.status_code}")
            logger.info("  Kör följande SQL manuellt i Supabase SQL Editor:")
            logger.info(cleanup_sql.strip())
            logger.info(constraint_sql.strip())
    except Exception as e:
        logger.warning(f"  Kunde inte rensa dubletter: {e}")

def main():
    """Huvudprogram"""
    print("""
    ╔═══════════════════════════════════════════════════════════╗
    ║         SKOGSMASKIN IMPORT v1.0                           ║
    ║         Stanford2010 → Supabase                           ║
    ╠═══════════════════════════════════════════════════════════╣
    ║  Stödjer: MOM, HPR, HQC, FPR                             ║
    ║  Maskiner: Ponsse, Rottne                                 ║
    ╚═══════════════════════════════════════════════════════════╝
    """)
    
    logger.info(f"=== START skogsmaskin_import | git={_git_commit_short()} "
                f"| script={os.path.abspath(__file__)} | py={sys.version.split()[0]} ===")

    # Skapa mappar om de inte finns
    os.makedirs(INKOMMANDE, exist_ok=True)
    os.makedirs(BEHANDLADE, exist_ok=True)
    
    # Anslut till Supabase
    if not init_supabase():
        input("\nTryck Enter för att avsluta...")
        return

    # Rensa eventuella dubletter i fakt_avbrott
    cleanup_avbrott_duplicates()

    # Processa befintliga filer först
    process_existing_files()

    # Pröva statusreglerna på alla öppna objekt (också de vars lass bara finns i appen)
    status_svep()

    # Starta övervakning
    print("\n" + "="*50)
    print("Vill du starta automatisk övervakning?")
    print("(Nya filer i Inkommande processas automatiskt)")
    print("="*50)
    
    svar = input("\nStarta övervakning? (j/n): ").strip().lower()
    
    if svar == 'j':
        start_watching()
    else:
        print("\nAvslutar. Kör programmet igen för att processa nya filer.")

if __name__ == "__main__":
    main()
