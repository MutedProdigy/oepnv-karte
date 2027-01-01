#!/usr/bin/env python3
"""Erzeugt die Symbole in src/app/ aus src/logo.svg und src/logo-app.svg.

logo.svg: rund mit durchsichtigen Ecken, für Browsertab und einfache Verknüpfungen.
logo-app.svg: volle Fläche. Android schneidet daraus Kreis oder Quadrat, wichtig ist nur der innere Kreis von 80 %.
Aufruf: .venv/bin/python werkzeug/logo.py   (braucht Playwright, nur nach Änderungen am Logo nötig)
"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / 'tests'))
from werkzeug import CHROME  # noqa: E402  tests/werkzeug.py
from playwright.sync_api import sync_playwright  # noqa: E402

SRC = pathlib.Path(__file__).resolve().parent.parent / 'src'
BILDER = (('logo.svg', 'icon-192.png', 192), ('logo.svg', 'icon-512.png', 512),
          ('logo-app.svg', 'icon-app-192.png', 192), ('logo-app.svg', 'icon-app-512.png', 512),
          ('logo-app.svg', 'apple-touch-icon.png', 180))

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=CHROME, args=['--no-sandbox'] if CHROME else [])
    for quelle, ziel, groesse in BILDER:
        p = b.new_page(viewport=dict(width=groesse, height=groesse))
        p.set_content(f'<style>body{{margin:0}}svg{{display:block;width:{groesse}px}}</style>' + (SRC / quelle).read_text())
        p.screenshot(path=str(SRC / 'app' / ziel), omit_background=True)
        p.close()
        print(ziel, (SRC / 'app' / ziel).stat().st_size // 1024 + 1, 'KB')
    b.close()
