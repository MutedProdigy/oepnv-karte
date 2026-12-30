# ÖPNV-Karte Karlsruhe–Heidelberg

Live-Karte für Busse und Bahnen im Landkreis Karlsruhe und im Rhein-Neckar-Kreis (mit Karlsruhe, Heidelberg, Mannheim), dazu Strecken-Favoriten, Routenplaner, Abfahrten und Störungen. Eine einzige HTML-Datei ohne Server.

Autoverkehr ist ausdrücklich nicht gewünscht. Sprache von Oberfläche und Code: Deutsch.

## Aufbau

- `src/index.html`: Markup. Drei Marken füllt das Bau-Skript: `<!--LEAFLET-->`, `/*STIL*/`, `/*SKRIPT*/`
- `src/stil.css`: Gestaltung, nach Bereichen gegliedert
- `src/skript/`: das Skript in Teilen. `build.py` setzt sie in fester Reihenfolge zu einem gemeinsamen Block zusammen, es sind keine Module: Was ein Teil auf oberster Ebene anlegt, sehen alle. Neue Teile in `SKRIPTE` eintragen
  - `grundlagen.js` Adressen, Speicher, Abruf, Namen und Zeiten, `karte.js` Leaflet, `fahrzeuge.js` gemeinsamer Zustand, Fahrzeuge und Haltestellen auf der Karte, `fahrt.js` einzelne Fahrt
  - `abfahrten.js`, `linienwege.js`, `verbindungen.js` (mit „Strecken“), `route.js`, `stoerungen.js`, `bedienung.js` Reiter, Filter, Standort, Takt und Start
- `src/kreise.js`: Kreisgrenzen (BKG, vereinfacht) als Tausendstelgrad ab 8° Ost, 48° Nord
- `vendor/`: Leaflet 1.9.4 und Schrift Istok Web, beides wird eingebettet
- `dist/index.html`: Ergebnis, nicht von Hand ändern, aber mit einchecken. `dist/webseite.zip` ist dasselbe als ZIP
- `.github/workflows/seite.yml`: baut und testet bei jedem Push. Nur wenn alles durchläuft, wird `main` auf GitHub Pages veröffentlicht. Passt `dist/index.html` nicht zu `src/`, bricht der Ablauf ab
- `tests/`: `attrappe.py` baut die Antworten der Dienste nach, `test_seite.py` bedient die Seite, `test_fehler.py` prüft die am 30.12.2026 behobenen Fehler einzeln (mit einer älteren `index.html` als Argument auch zur Gegenprobe)

## Befehle

```bash
python3 build.py                                   # braucht nur Python
deno fmt                                           # Skript und Stil umbrechen, Regeln in deno.json
python3 -m venv .venv && .venv/bin/pip install playwright   # einmalig
.venv/bin/python tests/test_seite.py               # nach dem Bauen
.venv/bin/python tests/test_fehler.py              # ebenso, beide können gleichzeitig laufen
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
- Ab etwa 720 Anfragen in 24 Stunden an `/plan` soll man sich vorher abstimmen. Der Reiter „Strecken“ stellt rund 30 pro Stunde, solange er sichtbar ist. Den Takt also nicht verkürzen

### Datenmenge (gemessen 30.12.2026, Handygröße)

- Erstes Öffnen rund 1 MB, davon 0,5 MB Kartenbilder (bleiben drei Tage im Zwischenspeicher). Danach fast nur `map/trips`: Gesamtansicht rund 0,3 MB pro Minute, Innenstadt 0,13 MB. Im Hintergrund ruht der Abruf
- Gesamtansicht (Zoom unter 11) lädt mit `precision=4`, näher heran mit 5. Das spart fast die Hälfte und weicht höchstens 45 m ab, das ist weniger als ein Pixel. Beim Hineinzoomen wird sofort genau nachgeladen
- Bringt nichts: mehrere kleine Rechtecke (doppelte Fahrten), `modes` (wird vom Dienst noch nicht beachtet). Möglich, aber nicht gewünscht: Gesamtansicht nur alle 2 min abrufen, spart weitere rund 45 %

## Eigenheiten der Daten

- Positionen sind aus Fahrplan und Verspätung berechnet, kein GPS. `ort()` interpoliert auf der Linie
- `displayName` enthält teils Zugnummern oder Zusätze (`RE73 (15995)`, `RNV 5`), `linie()` räumt das auf. Fahrziele beginnen teils mit der Liniennummer, siehe `ziel()`
- Dieselbe Fahrt kommt manchmal aus zwei Quellen oder steht an zwei benachbarten Steigen. `bauen()` und `tafel()` entfernen das
- S2 und S3 stehen teils zur selben Minute mit verschiedener Verspätung im Plan. Unter „Strecken“ bleiben sie bewusst getrennt
- Ausgeblendet: Ruftaxi (ODM), Fernbus (COACH), Mitfahrgelegenheit, Flugzeug
- „Strecken“ ist eine feste Auswahl (`STR` in `verbindungen.js`), jede fragt genau einen Bahnhof je Ort ab
- Die IDs der voreingestellten Haltestellen stehen in `abfahrten.js` und `verbindungen.js`, mit Vorsatz `de-DELFI_`. Ändert sich eine, greifen Koordinaten oder Namenssuche
- `/trip` nennt als `headsign` das Fahrziel vom ersten Halt („Speyer Hbf“ bei einer S3 Germersheim–Karlsruhe). Die Fahrtansicht zeigt deshalb `tripTo`
- Ortssuche: Die Koordinate gehört in `place`, `placeBias` ist nur die Gewichtung (3)
- Fußwege beim Umstieg enthalten eine Mindestumsteigezeit (5 min für 60 m). `knapp()` rechnet deshalb mit dem Weg in Metern, nicht mit der Dauer
- Heidelberger Bergbahn: Verkehrsmittel `AERIAL_LIFT`, Linie „20“ wie eine Buslinie. `nameVon()` macht daraus „Bergbahn“, sie zählt zu den Straßenbahnen
- Störungen des KVV haben teils mehrere Zeiträume. Es gilt der laufende oder nächste, nicht der erste
- Unbekannte Haltestellen-IDs beantwortet der Dienst mit 404. Nur dann (HTTP 4xx außer 429) sucht `mitId()` eine neue und speichert sie
- Fahrzeugpositionen, Abfahrten und Meldungen sind fremder Text: vor dem Einsetzen immer `esc()`

## Verhalten, das leicht kaputtgeht

- Restzeiten stehen in `data-r` und laufen über `restzeiten()` jede Sekunde weiter. Nie nur beim Laden ausrechnen
- Auffrischen und „Spätere Verbindungen“ unter „Route“ beziehen sich auf `VB.ro.frage`, die abgeschickte Suche, nicht auf das Formular
- Ein Fehlabruf darf brauchbare Angaben nicht löschen, sondern nur einen Hinweis ergänzen
- Antworten können nach einem Reiterwechsel oder nach Verschieben der Karte ankommen (`offen`, `hand`). Dann nichts zeichnen oder verschieben

## Linienwege einer Haltestelle

Ziel: Haltestelle antippen und sofort sehen, wohin man von dort generell kommt, unabhängig von der Uhrzeit. Ausgelöst durch Tippen auf der Karte, gemerkte Haltestellen, Suche und den Knopf „Linienwege“, nicht durch „In meiner Nähe“.

- `linienAb()` holt alle Abfahrten eines Werktags (`stoptimes` mit `window=86400`), und zwar des ersten Dienstags in 7 bis 13 Tagen ab 4 Uhr. Gibt es dafür keinen Fahrplan, gelten die nächsten 24 Stunden
- `wege()` lädt je Linie die längste Fahrt zuerst über `/trip`, höchstens vier Linien gleichzeitig. Varianten, deren Enden schon auf einem geladenen Weg liegen, entfallen. Fahren beide Richtungen, gilt eine Fahrt für den ganzen Weg, sonst wird an der Haltestelle abgeschnitten. `tagDa` und `wegDa` merken sich alles, bis die Seite neu lädt
- Fahrzeuge: `wegFahrten()` zeigt alle, die auf einer dieser Linien und höchstens 300 m vom Weg unterwegs sind
- Menge: kleiner Bahnhof 9 Linien, 16 Fahrten, rund 135 KB. Karlsruhe Hbf 41 Linien, 54 Fahrten, rund 870 KB und 4,6 s bei sechsfach gebremstem Prozessor. Beim Herauszoomen kommt oft der normale Fahrzeugabruf dazu
- Nicht dabei: Fernzüge, Ziele mit Umstieg, reine Wochenendlinien. Fällt der Dienstag in Ferien, fehlen Schulbusse. Baustellen an diesem Tag wirken sich aus. Auf gemeinsamen Strecken sieht man nur die oberste Farbe
- Verworfen: `/v6/stop` nennt alle Linien ohne Weg, `experimental/map/routes` liefert 1,6 MB und nur Wegstücke im Ausschnitt

## Geht nicht oder fehlt

- Störungen von VRN und rnv: Die EFA des VRN blockiert Abrufe aus dem Browser, die landesweite EFA-BW enthält deren Meldungen nicht. Die Seite verlinkt nur dorthin
- Standort: Browser geben ihn nur auf https oder localhost sicher frei. Auf der Online-Seite klappt er am Handy (30.12.2026)

## Offen

Nichts (Stand 30.12.2026).

Stoßzeit geprüft mit Fahrplandaten: Do 14.01.2027, 7:15 Uhr ist mit 764 Fahrten in Handygröße (Ferien, 30.12.2026, 7:20 Uhr: 574) die vollste von zehn geprüften Uhrzeiten. Bei sechsfach gebremstem Prozessor braucht das Zeichnen im Mittel 13 ms pro Sekunde, Verschieben 28 ms je Bild, die Schilder bleiben lesbar. Eine Live-Prüfung ist nicht vorgesehen

Zum Nachstellen: `map/trips`, `stoptimes` und `plan` liefern auch für künftige Tage den Fahrplan. Dafür im Test `Date` verschieben und an `stoptimes` und `plan` die Zeit als `time` anhängen

## Entscheidungen (30.12.2026)

- Online seit 30.12.2026: https://mutedprodigy.github.io/oepnv-karte/, Quellcode https://github.com/MutedProdigy/oepnv-karte (GitHub Pages, jeder Push auf `main` veröffentlicht). Kontakt auf der Seite sind die GitHub-Issues, keine E-Mail-Adresse
- Handy (bis 859 px) ohne Kopfbalken: Die Karte beginnt oben, Fahrtenzahl, Verspätungen und Fehlermeldung stehen als Zeile darunter. Am Rechner bleibt der Balken. Texte nur für eine der beiden Ansichten tragen `.lang` (Rechner) oder `.kurz` (Handy)
- Commits in diesem Repository laufen über die anonyme GitHub-Adresse (`git config user.email`, nur hier eingestellt)

## Regeln

- Nach Änderungen bauen und Tests laufen lassen
- Dieses Repository ist öffentlich: keine Namen, Wohnorte oder andere persönliche Angaben in Dateien und Commit-Nachrichten
- Skript und Stil mit `deno fmt` umbrechen. Lange HTML-Bausteine in kleine benannte Funktionen aufteilen
- Veröffentlichen, pushen oder Daten nach außen geben nur auf ausdrücklichen Wunsch
