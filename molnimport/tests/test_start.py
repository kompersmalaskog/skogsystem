from molnimport.start import FORSTA_PAUS, LANGSTA_PAUS, Process


class FalskPopen:
    def __init__(self):
        self.kod = None

    def poll(self):
        return self.kod


def test_process_som_slutar_startas_om_med_vaxande_paus():
    t = [0.0]
    startade = []

    def starta(cmd):
        startade.append(cmd)
        return FalskPopen()

    p = Process("skugga", "molnimport.skugga", starta=starta, klocka=lambda: t[0])
    p.tick()
    assert len(startade) == 1 and startade[0][-1] == "molnimport.skugga"
    p.p.kod = 1
    t[0] = 10
    p.tick()
    assert p.p is None and p.paus == FORSTA_PAUS * 2
    t[0] = 10 + FORSTA_PAUS * 2 - 1
    p.tick()
    assert len(startade) == 1
    t[0] = 10 + FORSTA_PAUS * 2
    p.tick()
    assert len(startade) == 2
    for _ in range(10):
        p.p.kod = 1
        t[0] += 1
        p.tick()
        t[0] = p.nasta_start
        p.tick()
    assert p.paus == LANGSTA_PAUS


def test_process_som_levt_lange_far_kort_paus_igen():
    t = [0.0]
    p = Process("m", "molnimport.kor", starta=lambda c: FalskPopen(), klocka=lambda: t[0])
    p.tick()
    p.paus = LANGSTA_PAUS
    p.p.kod = 0
    t[0] = 10_000
    p.tick()
    assert p.paus == FORSTA_PAUS
