"""Containerns huvudprogram: kör mottagningen (molnimport.kor) och skuggläget (molnimport.skugga) som två egna processer.

    python -m molnimport.start

De lever var för sig: stannar skuggan påverkar det aldrig mottagningen, och tvärtom. En process som slutar startas om
efter en stund (30 s, sedan längre upp till 5 min om den slutar igen direkt). SIGTERM från Railway stoppar båda.
"""
from __future__ import annotations

import logging
import signal
import subprocess
import sys
import time

PROGRAM = (("mottagning", "molnimport.kor"), ("skugga", "molnimport.skugga"))
FORSTA_PAUS = 30
LANGSTA_PAUS = 300
STABIL_SEK = 600  # en process som levt så här länge räknas som frisk igen

log = logging.getLogger("start")


class Process:
    def __init__(self, namn: str, modul: str, starta=subprocess.Popen, klocka=time.monotonic):
        self.namn, self.modul, self._starta, self._klocka = namn, modul, starta, klocka
        self.p = None
        self.startad = 0.0
        self.paus = FORSTA_PAUS
        self.nasta_start = 0.0

    def tick(self) -> None:
        nu = self._klocka()
        if self.p is not None:
            kod = self.p.poll()
            if kod is None:
                return
            levde = nu - self.startad
            self.paus = FORSTA_PAUS if levde >= STABIL_SEK else min(self.paus * 2, LANGSTA_PAUS)
            log.warning("%s slutade (kod %s) efter %.0f s. Startar om om %d s.", self.namn, kod, levde, self.paus)
            self.p = None
            self.nasta_start = nu + self.paus
        if nu >= self.nasta_start:
            self.p = self._starta([sys.executable, "-m", self.modul])
            self.startad = nu
            log.info("Startade %s.", self.namn)

    def stoppa(self) -> None:
        if self.p is not None and self.p.poll() is None:
            self.p.terminate()


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s [start] %(message)s")
    processer = [Process(n, m) for n, m in PROGRAM]
    slut = {"nu": False}

    def stopp(*_):
        slut["nu"] = True

    signal.signal(signal.SIGTERM, stopp)
    signal.signal(signal.SIGINT, stopp)
    while not slut["nu"]:
        for p in processer:
            p.tick()
        time.sleep(5)
    for p in processer:
        p.stoppa()
    deadline = time.monotonic() + 20
    for p in processer:
        if p.p is not None:
            try:
                p.p.wait(timeout=max(0.1, deadline - time.monotonic()))
            except subprocess.TimeoutExpired:
                p.p.kill()


if __name__ == "__main__":
    main()
