#!/usr/bin/env python3
"""Baut aus src/ und vendor/ eine einzige HTML-Datei: dist/index.html, dazu ein ZIP zum Hochladen."""
import base64, pathlib, re, zipfile

B = pathlib.Path(__file__).resolve().parent
lies = lambda p: (B / p).read_text(encoding='utf-8')

css = re.sub(r'url\([^)]*\)', 'none', lies('vendor/leaflet.css'))
js = re.sub(r'//# sourceMappingURL=.*', '', lies('vendor/leaflet.js'))
assert '</script' not in js.lower()
schrift = ''.join(
    f'@font-face{{font-family:"Istok Web";font-weight:{w};font-display:swap;'
    f'src:url(data:font/woff2;base64,{base64.b64encode((B / f"vendor/istok-web-{w}.woff2").read_bytes()).decode()}) format("woff2")}}\n'
    for w in (400, 700))

seite = lies('src/index.html')
for marke, inhalt in (('<!--LEAFLET-->', f'<style>{css}</style>\n<script>{js}</script>'),
                      ('/*FONTS*/', schrift), ('/*KREIS*/', lies('src/kreise.js'))):
    assert seite.count(marke) == 1, f'Marke {marke} muss genau einmal vorkommen'
    seite = seite.replace(marke, inhalt)

(B / 'dist').mkdir(exist_ok=True)
(B / 'dist/index.html').write_text(seite, encoding='utf-8')
with zipfile.ZipFile(B / 'dist/webseite.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    z.write(B / 'dist/index.html', 'index.html')
print(f'dist/index.html: {len(seite) // 1024} KB, dazu dist/webseite.zip')
