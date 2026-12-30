#!/usr/bin/env python3
"""Baut aus src/ und vendor/ eine einzige HTML-Datei: dist/index.html, dazu ein ZIP zum Hochladen."""
import base64
import pathlib
import re
import zipfile

BASIS = pathlib.Path(__file__).resolve().parent

# Die Skriptteile teilen sich einen gemeinsamen Block und bauen aufeinander auf: Reihenfolge nicht ändern
SKRIPTE = (
    'kreise.js',
    'skript/grundlagen.js',
    'skript/karte.js',
    'skript/fahrzeuge.js',
    'skript/fahrt.js',
    'skript/abfahrten.js',
    'skript/linienwege.js',
    'skript/verbindungen.js',
    'skript/route.js',
    'skript/stoerungen.js',
    'skript/bedienung.js',
)


def lies(pfad):
    return (BASIS / pfad).read_text(encoding='utf-8')


def schrift(staerke):
    daten = base64.b64encode((BASIS / f'vendor/istok-web-{staerke}.woff2').read_bytes()).decode()
    return (f'@font-face{{font-family:"Istok Web";font-weight:{staerke};font-display:swap;'
            f'src:url(data:font/woff2;base64,{daten}) format("woff2")}}\n')


vergessen = {f'skript/{p.name}' for p in (BASIS / 'src/skript').glob('*.js')} - set(SKRIPTE)
assert not vergessen, f'Nicht in SKRIPTE eingetragen: {vergessen}'

leaflet_css = re.sub(r'url\([^)]*\)', 'none', lies('vendor/leaflet.css'))
leaflet_js = re.sub(r'//# sourceMappingURL=.*', '', lies('vendor/leaflet.js'))
skript = '{\n' + '\n'.join(lies(f'src/{s}') for s in SKRIPTE) + '}'
stil = schrift(400) + schrift(700) + lies('src/stil.css')
for name, text in (('Leaflet', leaflet_js), ('Skript', skript)):
    assert '</script' not in text.lower(), f'{name} enthält </script'

seite = lies('src/index.html')
for marke, inhalt in (
    ('<!--LEAFLET-->', f'<style>{leaflet_css}</style>\n<script>{leaflet_js}</script>'),
    ('/*STIL*/', stil),
    ('/*SKRIPT*/', skript),
):
    assert seite.count(marke) == 1, f'Marke {marke} muss genau einmal vorkommen'
    seite = seite.replace(marke, inhalt)

(BASIS / 'dist').mkdir(exist_ok=True)
(BASIS / 'dist/index.html').write_text(seite, encoding='utf-8')
with zipfile.ZipFile(BASIS / 'dist/webseite.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    z.write(BASIS / 'dist/index.html', 'index.html')
print(f'dist/index.html: {len(seite) // 1024} KB, dazu dist/webseite.zip')
