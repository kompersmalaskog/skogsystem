#!/usr/bin/env python3
"""Signering för TestFlight utan Mac och utan registrerad iPhone (körs i .github/workflows/klocka.yml).

Xcodes automatiska signering vill skapa en utvecklarprofil vid arkivering, och det kräver en registrerad enhet — teamet har
ingen. I stället skapar vi via App Store Connect-API:t ett tillfälligt Apple Distribution-certifikat och App Store-profiler
för appen och klockan, signerar manuellt, och tar bort certifikat och profiler efteråt (redan uppladdade byggen påverkas inte).

  signering.py forbered   -> nyckelring + profiler, skriver ut PROFIL_APP=… och PROFIL_KLOCKA=… för $GITHUB_ENV
  signering.py stada      -> återkallar certifikatet och tar bort profilerna
Miljö: ASC_KEY_ID, ASC_ISSUER_ID, ASC_NYCKEL (sökväg till .p8), RUNNER_TEMP, GITHUB_RUN_ID.
"""
import base64, json, os, subprocess, sys, time, urllib.error, urllib.request
import jwt  # pyjwt[crypto]

API = "https://api.appstoreconnect.apple.com/v1"
APPAR = {"PROFIL_APP": "se.kompersmalaskog.skogsystem", "PROFIL_KLOCKA": "se.kompersmalaskog.skogsystem.watchkitapp"}
TMP = os.environ.get("RUNNER_TEMP", "/tmp")
STATE = os.path.join(TMP, "signering.json")
KEDJA = os.path.join(TMP, "signering.keychain-db")
LOSEN = "skogsystem-ci"
OPENSSL = "/usr/bin/openssl"  # LibreSSL: dess .p12 går att läsa för macOS security


def token():
    with open(os.environ["ASC_NYCKEL"]) as f:
        nyckel = f.read()
    nu = int(time.time())
    return jwt.encode({"iss": os.environ["ASC_ISSUER_ID"], "iat": nu, "exp": nu + 1000, "aud": "appstoreconnect-v1"},
                      nyckel, algorithm="ES256", headers={"kid": os.environ["ASC_KEY_ID"], "typ": "JWT"})


def api(metod, vag, data=None):
    req = urllib.request.Request(API + vag if vag.startswith("/") else vag, method=metod,
                                 data=json.dumps({"data": data}).encode() if data is not None else None,
                                 headers={"Authorization": "Bearer " + token(), "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as r:
            text = r.read()
            return json.loads(text) if text else {}
    except urllib.error.HTTPError as e:
        fel = e.read().decode()
        sys.exit(f"App Store Connect svarade {e.code} på {metod} {vag}: {fel}")


def sh(*args, **kw):
    subprocess.run(args, check=True, **kw)


def bundle_id(identifier):
    svar = api("GET", f"/bundleIds?filter[identifier]={identifier}&limit=50")
    for b in svar.get("data", []):
        if b["attributes"]["identifier"] == identifier:
            return b["id"]
    print(f"Skapar App ID {identifier}", file=sys.stderr)
    ny = api("POST", "/bundleIds", {"type": "bundleIds", "attributes": {
        "identifier": identifier, "name": "Skogsystem " + ("klocka" if "watchkitapp" in identifier else "app"), "platform": "IOS"}})
    return ny["data"]["id"]


def healthkit(bid):
    caps = api("GET", f"/bundleIds/{bid}/bundleIdCapabilities")
    if not any(c["attributes"]["capabilityType"] == "HEALTHKIT" for c in caps.get("data", [])):
        api("POST", "/bundleIdCapabilities", {"type": "bundleIdCapabilities", "attributes": {"capabilityType": "HEALTHKIT"},
                                               "relationships": {"bundleId": {"data": {"type": "bundleIds", "id": bid}}}})


def forbered():
    state = {"profiler": []}
    # Certifikat
    nyckel, csr, cer, p12 = (os.path.join(TMP, n) for n in ("dist.key", "dist.csr", "dist.cer", "dist.p12"))
    sh(OPENSSL, "req", "-new", "-newkey", "rsa:2048", "-nodes", "-keyout", nyckel, "-out", csr,
       "-subj", "/CN=Skogsystem CI/O=Kompersmala Skog AB/C=SE")
    with open(csr) as f:
        csr_text = f.read()
    cert = api("POST", "/certificates", {"type": "certificates",
                                         "attributes": {"certificateType": "DISTRIBUTION", "csrContent": csr_text}})["data"]
    state["cert"] = cert["id"]
    json.dump(state, open(STATE, "w"))
    with open(cer, "wb") as f:
        f.write(base64.b64decode(cert["attributes"]["certificateContent"]))
    sh(OPENSSL, "x509", "-inform", "DER", "-in", cer, "-out", cer + ".pem")
    sh(OPENSSL, "pkcs12", "-export", "-inkey", nyckel, "-in", cer + ".pem", "-out", p12, "-passout", "pass:" + LOSEN)
    # Nyckelring
    sh("security", "create-keychain", "-p", LOSEN, KEDJA)
    sh("security", "set-keychain-settings", "-lut", "3600", KEDJA)
    sh("security", "unlock-keychain", "-p", LOSEN, KEDJA)
    sh("security", "import", p12, "-k", KEDJA, "-P", LOSEN, "-f", "pkcs12", "-A", "-T", "/usr/bin/codesign")
    sh("security", "set-key-partition-list", "-S", "apple-tool:,apple:,codesign:", "-s", "-k", LOSEN, KEDJA,
       stdout=subprocess.DEVNULL)
    befintliga = subprocess.run(["security", "list-keychains", "-d", "user"], capture_output=True, text=True).stdout.split()
    sh("security", "list-keychains", "-d", "user", "-s", KEDJA, *[k.strip('"') for k in befintliga])
    for f in (nyckel, p12):
        os.remove(f)
    # Profiler
    kataloger = [os.path.expanduser("~/Library/MobileDevice/Provisioning Profiles"),
                 os.path.expanduser("~/Library/Developer/Xcode/UserData/Provisioning Profiles")]
    for k in kataloger:
        os.makedirs(k, exist_ok=True)
    for env, identifier in APPAR.items():
        bid = bundle_id(identifier)
        healthkit(bid)
        namn = f"Skogsystem CI {env[7:].lower()} {os.environ.get('GITHUB_RUN_ID', int(time.time()))}"
        prof = api("POST", "/profiles", {"type": "profiles", "attributes": {"name": namn, "profileType": "IOS_APP_STORE"},
                                         "relationships": {"bundleId": {"data": {"type": "bundleIds", "id": bid}},
                                                           "certificates": {"data": [{"type": "certificates", "id": cert["id"]}]}}})["data"]
        state["profiler"].append(prof["id"])
        json.dump(state, open(STATE, "w"))
        innehall = base64.b64decode(prof["attributes"]["profileContent"])
        for k in kataloger:
            with open(os.path.join(k, prof["attributes"]["uuid"] + ".mobileprovision"), "wb") as f:
                f.write(innehall)
        print(f"{env}='{namn}'")


def stada():
    if not os.path.exists(STATE):
        return
    state = json.load(open(STATE))
    for pid in state.get("profiler", []):
        api("DELETE", f"/profiles/{pid}")
    if state.get("cert"):
        api("DELETE", f"/certificates/{state['cert']}")
    subprocess.run(["security", "delete-keychain", KEDJA])
    print("Tillfälligt certifikat och profiler borttagna.", file=sys.stderr)


if __name__ == "__main__":
    {"forbered": forbered, "stada": stada}[sys.argv[1]]()
