# ÖPNV-Karte Karlsruhe–Heidelberg

Live-Karte für Busse und Bahnen im Landkreis Karlsruhe und im Rhein-Neckar-Kreis (mit Karlsruhe, Heidelberg, Mannheim), dazu Strecken-Favoriten, Routenplaner, Abfahrten und Störungen. Eine einzige HTML-Datei ohne Server. Übernommen aus einem Claude-Chat, Stand 30.12.2026.

Autoverkehr ist ausdrücklich nicht gewünscht. Sprache von Oberfläche und Code: Deutsch.

## Aufbau

- `src/index.html`: Markup, CSS und das ganze Skript. Drei Marken füllt das Bau-Skript: `<!--LEAFLET-->`, `/*FONTS*/`, `/*KREIS*/`
- `src/kreise.js`: Kreisgrenzen (BKG, vereinfacht) als Tausendstelgrad ab 8° Ost, 48° Nord
- `vendor/`: Leaflet 1.9.4 und Schrift Istok Web, beides wird eingebettet
- `dist/index.html`: Ergebnis, nicht von Hand ändern. `dist/webseite.zip` ist dasselbe zum Hochladen
- `tests/`: `attrappe.py` baut die Antworten der Dienste nach, `test_seite.py` bedient die Seite

## Befehle

```bash
python3 build.py                                   # braucht nur Python
python3 -m venv .venv && .venv/bin/pip install playwright   # einmalig
.venv/bin/python tests/test_seite.py               # nach dem Bauen
python3 -m http.server -d dist 8000                # http://localhost:8000, dort geht auch der Standort
```

## Datenquellen

Alle werden direkt aus dem Browser abgefragt, CORS ist offen (geprüft am 29.12.2026).

| Zweck | Adresse |
|---|---|
| Fahrzeuge im Ausschnitt | `api.transitous.org/api/v6/map/trips` (alle 60 s) |
| Einzelne Fahrt | `…/v6/trip` |
| Abfahrten | `…/v6/stoptimes` |
| Verbindungen | `…/v6/plan` (alle 2 min) |
| Haltestellen auf der Karte | `…/v6/map/stops` |
| Suche | `…/v1/geocode` |
| Störungen KVV | `projekte.kvv-efa.de/sl3-alone/XML_ADDINFO_REQUEST?outputFormat=rapidJSON&filterPublicationStatus=current` |
| Hintergrundkarte | basemap.de, grau |

Beschreibung der Schnittstelle: https://github.com/motis-project/motis/blob/master/openapi.yaml

### Bedingungen von Transitous

Quelle: https://transitous.org/api/. Vor Änderungen am Abrufverhalten dort nachlesen.

- Nur nicht kommerziell, und der Quellcode muss unter einer Open-Source-Lizenz veröffentlicht sein. Prototypen vorher sind erlaubt
- Kontaktmöglichkeit auf der Webseite, gut sichtbarer Link auf die Quellenseite, OpenStreetMap nennen
- Ab etwa 720 Anfragen in 24 Stunden an `/plan` soll man sich vorher abstimmen. Der Reiter „Strecken“ stellt mit beiden Bahnhöfen rund 60 pro Stunde, solange er sichtbar ist. Den Takt also nicht verkürzen

## Eigenheiten der Daten

- Positionen sind aus Fahrplan und Verspätung berechnet, kein GPS. `ort()` interpoliert auf der Linie
- `displayName` enthält teils Zugnummern oder Zusätze (`RE73 (15995)`, `RNV 5`), `linie()` räumt das auf. Fahrziele beginnen teils mit der Liniennummer, siehe `ziel()`
- Dieselbe Fahrt kommt manchmal aus zwei Quellen oder steht an zwei benachbarten Steigen. `bauen()` und `tafel()` entfernen das
- S2 und S3 stehen teils zur selben Minute mit verschiedener Verspätung im Plan. Unter „Strecken“ bleiben sie bewusst getrennt
- Ausgeblendet: Ruftaxi (ODM), Fernbus (COACH), Mitfahrgelegenheit, Flugzeug
- Verbindungen Bad Schönborn: Die S3 hält in Süd und Kronau, der RE73 nur in Kronau. `strecke()` fragt beide Bahnhöfe ab und führt sie zusammen. Gezeigt wird nur der Zeitraum, den beide Antworten abdecken
- Haltestellen-IDs: Süd `de:08215:1862`, Kronau `de:08215:1863`, Bruchsal `de:08215:1856`, Karlsruhe Hbf `de:08212:90`, Heidelberg Hbf `de:08221:1160`, jeweils mit Vorsatz `de-DELFI_`. Ändert sich eine, greifen Koordinaten oder Namenssuche
- Fahrzeugpositionen, Abfahrten und Meldungen sind fremder Text: vor dem Einsetzen immer `esc()`

## Geht nicht oder fehlt

- Störungen von VRN und rnv: Die EFA des VRN blockiert Abrufe aus dem Browser, die landesweite EFA-BW enthält deren Meldungen nicht. Die Seite verlinkt nur dorthin
- Standort: Browser geben ihn nur auf https oder localhost sicher frei

## Offen

1. `KONTAKT` in `src/index.html` ist leer. Vor dem Veröffentlichen mit einer Adresse von Cons füllen, vorher fragen
2. Seite online stellen (https), damit der Standort am Handy geht. Mit Cons klären, wo
3. Quellcode öffentlich ablegen, sobald die Seite online ist (Bedingung von Transitous)
4. Die Logik lief mit echten Daten, die fertige Oberfläche bisher nur mit Attrappen. Einmal in einem echten Browser und am Handy durchgehen
5. Stoßzeit prüfen: Getestet wurde nur abends mit 456 Fahrten

## Regeln

- Nach Änderungen bauen und Tests laufen lassen
- Veröffentlichen, pushen oder Daten nach außen geben nur auf ausdrücklichen Wunsch
