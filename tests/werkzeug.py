"""Gemeinsames für die Tests: Browser finden, Seite mit nachgebauten Daten öffnen, einzelne Fälle ausführen."""
import os
import pathlib
import shutil
import sys
from zoneinfo import ZoneInfo

from playwright.sync_api import sync_playwright

import attrappe as A

# Ein installiertes Chrome oder Chromium, sonst das von Playwright
CHROME = next(filter(None, map(shutil.which, ('google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'))), None)


class Lauf:
    """Sammelt Fälle mit @fall(name) und führt sie mit los() aus. Eine andere index.html als Argument ist möglich."""
    BERLIN = ZoneInfo('Europe/Berlin')

    def __init__(self):
        datei = sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent / 'dist/index.html'
        self.seite = pathlib.Path(datei).resolve().as_uri()
        self.faelle = []

    def fall(self, name):
        return lambda f: self.faelle.append((name, f)) or f

    @staticmethod
    def json(r, daten, **k):
        r.fulfill(json=daten, headers=A.H, **k)

    @staticmethod
    def x(p, s):
        return ' '.join(p.inner_text(s).split())

    def _oeffner(self, b, offen):
        def auf(uhr=False, wege={}, breite=390, hoehe=800):
            """uhr=True: Zeit läuft nur mit p.vor(sekunden). wege: eigene Antworten vor denen der Attrappe."""
            c = b.new_context(viewport=dict(width=breite, height=hoehe), locale='de-DE', timezone_id='Europe/Berlin',
                              geolocation=dict(latitude=49.2125, longitude=8.6530), permissions=['geolocation'])
            p = c.new_page()
            p.set_default_timeout(4000)
            p.fehl = []
            p.on('pageerror', lambda e: p.fehl.append(str(e)))
            offen.append((c, p))
            if uhr:
                p.clock.install()
            p.route('**/*', A.route)
            for muster, f in wege.items():
                p.route(muster, f)
            A.log.clear()
            p.goto(self.seite)
            p.wait_for_timeout(900)
            p.klick = lambda q, ms=400: (p.click(q), p.wait_for_timeout(ms))

            def vor(sek):
                """Stellt die Uhr in Schritten von 5 s vor. In einem Zug wäre sie auf langsamen Rechnern schon viel weiter,
                bevor die Antwort auf einen Abruf da ist."""
                while sek > 0:
                    p.clock.run_for(min(sek, 5) * 1000)
                    p.wait_for_timeout(100)
                    sek -= 5
                p.wait_for_timeout(200)
            p.vor = vor
            return p
        return auf

    def los(self):
        fehler = 0
        with sync_playwright() as pw:
            b = pw.chromium.launch(executable_path=CHROME, args=['--no-sandbox'] if CHROME else [])
            for name, f in self.faelle:
                offen = []
                A.netz.update(da=True, pr=5)
                try:
                    f(self._oeffner(b, offen))
                    assert not [p.fehl for _, p in offen if p.fehl], 'Skriptfehler'
                    print('  ok     ' + name)
                except Exception as e:
                    fehler += 1
                    text = f'{name} -> {type(e).__name__} {str(e)[:400]!r}'
                    print('  FEHLER ' + text)
                    if os.environ.get('GITHUB_ACTIONS'):   # erscheint am Ablauf, lesbar ohne Anmeldung
                        print(f'::error::{text}')
                for c, _ in offen:
                    c.close()
            b.close()
        print(f'\n{fehler} von {len(self.faelle)} Fehler' if fehler else '\nAlles in Ordnung')
        sys.exit(bool(fehler))
