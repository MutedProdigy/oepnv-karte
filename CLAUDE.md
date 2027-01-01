# ÖPNV-Karte Deutschland

Live-Karte für Busse und Bahnen in ganz Deutschland, Start zwischen Karlsruhe und Heidelberg. Dazu Strecken-Favoriten, Routenplaner, Abfahrten und Linienwege. Störungsmeldungen gibt es bewusst nicht mehr (30.12.2026). Eine einzige HTML-Datei ohne Server.

Autoverkehr ist ausdrücklich nicht gewünscht. Sprache von Oberfläche und Code: Deutsch.

## Aufbau

- `src/index.html`: Markup. Drei Marken füllt das Bau-Skript: `<!--LEAFLET-->`, `/*STIL*/`, `/*SKRIPT*/`
- `src/stil.css`: Gestaltung, nach Bereichen gegliedert
- `src/skript/`: das Skript in Teilen. `build.py` setzt sie in fester Reihenfolge zu einem gemeinsamen Block zusammen, es sind keine Module: Was ein Teil auf oberster Ebene anlegt, sehen alle. Neue Teile in `SKRIPTE` eintragen
  - `grundlagen.js` Adressen, Speicher, Abruf, Namen und Zeiten, `karte.js` Leaflet, `fahrzeuge.js` gemeinsamer Zustand, Fahrzeuge und Haltestellen auf der Karte, `fahrt.js` einzelne Fahrt, `folgen.js` Karte folgt dem Fahrzeug
  - `abfahrten.js`, `linienwege.js`, `verbindungen.js` (mit „Strecken“), `route.js`, `bedienung.js` Reiter, Filter, Standort, Takt und Start
- `src/grenze.js`: Umriss Deutschlands samt Küstengewässern (BKG VG250, auf 200 m vereinfacht). Nicht von Hand ändern, `python3 werkzeug/grenze.py` erzeugt sie neu. Die Quelle muss in der Fußzeile stehen bleiben (dl-de/by-2-0)
- `vendor/`: Leaflet 1.9.4 und Schrift Istok Web, beides wird eingebettet
- `src/logo.svg` (Browsertab) und `src/logo-app.svg` (Startbildschirm, volle Fläche, Wichtiges nur im inneren Kreis von 80 %). Nach Änderungen `.venv/bin/python werkzeug/logo.py` ausführen, das erzeugt die PNG-Dateien in `src/app/` neu
- `src/app/`: Manifest und Symbole für den Startbildschirm, `build.py` kopiert sie nach `dist/`. Die Seite läuft auch ohne sie, das Logo für den Tab steckt in `index.html`. Im Manifest bewusst keine `id`: Sie gälte für die ganze Adresse `github.io`, nicht nur für dieses Projekt
- `dist/`: Ergebnis, nicht von Hand ändern, aber mit einchecken. `dist/webseite.zip` ist dasselbe als ZIP
- `.github/workflows/seite.yml`: baut und testet bei jedem Push. Nur wenn alles durchläuft, wird `main` auf GitHub Pages veröffentlicht. Passt `dist/` nicht zu `src/`, bricht der Ablauf ab
- `tests/`: `attrappe.py` baut die Antworten der Dienste nach, `test_seite.py` bedient die Seite, `test_fehler.py` prüft die am 30.12.2026 behobenen Fehler einzeln (mit einer älteren `index.html` als Argument auch zur Gegenprobe), `test_fehler2.py` ebenso die 17 der zweiten Durchsicht, `test_fehler3.py` acht der dritten, `test_deutschland.py` Zoomstufen, Suche und Großbahnhöfe, `test_fahrzeuge.py` Bewegung, Pfeile und Takt. `werkzeug.py` ist das gemeinsame Gerüst

## Befehle

```bash
python3 build.py                                   # braucht nur Python
deno fmt                                           # Skript und Stil umbrechen, Regeln in deno.json
python3 -m venv .venv && .venv/bin/pip install playwright   # einmalig
.venv/bin/python tests/test_seite.py               # nach dem Bauen
.venv/bin/python tests/test_fehler.py              # ebenso, alle sieben können gleichzeitig laufen
.venv/bin/python tests/test_fehler3.py
.venv/bin/python tests/test_fehler2.py
.venv/bin/python tests/test_deutschland.py
.venv/bin/python tests/test_fahrzeuge.py
.venv/bin/python tests/test_app.py                 # Logo, Manifest, Installierbarkeit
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
| Hintergrundkarte | basemap.de, grau |

Beschreibung der Schnittstelle: https://github.com/motis-project/motis/blob/master/openapi.yaml

### Bedingungen von Transitous

Quelle: https://transitous.org/api/. Vor Änderungen am Abrufverhalten dort nachlesen.

- Nur nicht kommerziell, und der Quellcode muss unter einer Open-Source-Lizenz veröffentlicht sein. Prototypen vorher sind erlaubt
- Kontaktmöglichkeit auf der Webseite, gut sichtbarer Link auf die Quellenseite, OpenStreetMap nennen
- Ab etwa 720 Anfragen in 24 Stunden an `/plan` soll man sich vorher abstimmen. Der Reiter „Strecken“ stellt rund 30 pro Stunde, solange er sichtbar ist. Den Takt also nicht verkürzen

### Was wann geladen wird (gemessen 30.12.2026)

`stufe()` richtet sich nach der sichtbaren Fläche, nicht nach der Zoomstufe, sonst lädt ein großer Bildschirm zu viel. Der Dienst filtert nach dem Parameter `zoom`:

| Fläche | `zoom` | Inhalt | Handy je Abruf |
|---|---|---|---|
| bis 12.000 km² (Startansicht) | 11 | alles | 210 KB |
| bis 90.000 km² | 8 | Fernzüge, Regionalzüge, S-Bahnen | 130 KB |
| bis 250.000 km² | 7 | Fernzüge, Regionalzüge | 270 KB |
| darüber (ganz Deutschland) | 6 | nur Fernzüge | 160 KB |

- Nicht geladene Verkehrsmittel zeigen einen Strich statt einer Null. Beim Wechsel erscheint ein Hinweis
- Mit Linienwegen kommt auf großen Ausschnitten die Umgebung der Haltestelle mit allen Verkehrsmitteln dazu (`umHalt()`)
- `precision`: 2 unter Zoom 6,5, 3 unter 9,5, 4 unter 11, sonst 5. Die Abweichung bleibt unter einem Pixel. Beim Hineinzoomen wird sofort genauer nachgeladen
- Erstes Öffnen rund 1 MB, davon 0,5 MB Kartenbilder (bleiben drei Tage im Zwischenspeicher). Im Hintergrund ruht der Abruf
- Bringt nichts: mehrere kleine Rechtecke (doppelte Fahrten), `modes` (wird vom Dienst noch nicht beachtet). Möglich, aber nicht gewünscht: Gesamtansicht nur alle 2 min abrufen

## Eigenheiten der Daten

- Positionen sind aus Fahrplan und Verspätung berechnet, kein GPS. `ort()` interpoliert auf der Linie
- `map/trips` liefert Abfahrten nur bis zur vorletzten vollen Minute vor `endTime`, und alle Zeiten liegen auf vollen Minuten. Deshalb ruft `takt()` immer zur Sekunde 50 ab. Mit freiem Minutentakt standen nach jeder vollen Minute über 90 % der Fahrzeuge bis zum nächsten Abruf still (gemessen 30.12.2026)
- Richtungspfeil ab Zoom 11,5: ausgefüllt in Fahrt, Umriss im Stehen, keiner am Fahrtende. Damit die nächste Richtung bekannt ist, reicht der Zeitraum ab Zoom 11 eine Minute weiter
- Kurze Abschnitte dauern im Fahrplan 0 min. `verteile()` gibt ihnen einen Anteil bis zur nächsten Ankunft, `ordne()` bringt sie vorher in Fahrtrichtung. Sonst springen Fahrzeuge oder stehen einen Halt zu weit vorn
- Doppelte Fahrten erkennt `bauen()` an den Koordinaten der Halte. Die sind bei jeder `precision` exakt, die Linien nicht
- Steht ein Fahrzeug länger als etwa 3 Minuten, lässt der Dienst es weg (9 von 1.650 Fahrten). Es erscheint kurz vor der Abfahrt wieder
- `displayName` enthält teils Zugnummern oder Zusätze (`RE73 (15995)`, `RNV 5`), `linie()` räumt das auf. Fahrziele beginnen teils mit der Liniennummer, siehe `ziel()`
- Dieselbe Fahrt kommt manchmal aus zwei Quellen oder steht an zwei benachbarten Steigen. `bauen()` und `tafel()` entfernen das
- S2 und S3 stehen teils zur selben Minute mit verschiedener Verspätung im Plan. Unter „Strecken“ bleiben sie bewusst getrennt
- Ausgeblendet: Ruftaxi (ODM), Fernbus (COACH), Mitfahrgelegenheit, Flugzeug
- „Strecken“ ist eine feste Auswahl (`STR` in `verbindungen.js`), jede fragt genau einen Bahnhof je Ort ab
- Die IDs der voreingestellten Haltestellen stehen in `abfahrten.js` und `verbindungen.js`, mit Vorsatz `de-DELFI_`. Ändert sich eine, greifen Koordinaten oder Namenssuche
- `/trip` nennt als `headsign` das Fahrziel vom ersten Halt („Speyer Hbf“ bei einer S3 Germersheim–Karlsruhe). Die Fahrtansicht zeigt deshalb `tripTo`
- Ortssuche: Die Koordinate gehört in `place`, `placeBias` ist nur die Gewichtung (3). `umgebung()` nimmt die Kartenmitte, unter Zoom 7 die Startregion
- Fußwege beim Umstieg enthalten eine Mindestumsteigezeit (5 min für 60 m). `knapp()` rechnet deshalb mit dem Weg in Metern, nicht mit der Dauer
- Berg- und Standseilbahnen: Verkehrsmittel `AERIAL_LIFT`, Linie „20“ wie eine Buslinie. `nameVon()` macht daraus „Bergbahn“. Die Wuppertaler Schwebebahn ist `OTHER` mit Linie „60“. Andere `OTHER` heißen „?“ und werden weggelassen
- Echtzeit schwankt je Region: Bus in Berlin 93 %, Karlsruhe/Heidelberg 53 %, Uckermark 27 %; Schiene in Leipzig/Halle nur 42 %
- Außerhalb Deutschlands wird alles ausgeblendet: Fahrzeuge, Haltestellen und Treffer der Haltestellensuche (`imLand()`). Als Start oder Ziel einer Route gehen Orte bis etwa 10 km hinter der Grenze (`grenznah()`), Wege gewählter Linien werden ganz gezeichnet
- Vereinzelt meldet die Quelle Zeiten weit vor dem Plan (S32 am 30.12.2026: 21 min, ohne Echtzeit). Ab 2 min steht „−21“ in Rot da (`zuFrueh()`). Unter rund 1.000 Abfahrten kam das einmal vor
- Gleiche Haltestellennamen gibt es in vielen Orten. Nie nur nach dem Namen zusammenfassen
- Unbekannte Haltestellen-IDs beantwortet der Dienst mit 404. Nur dann (HTTP 4xx außer 429) sucht `mitId()` eine neue und speichert sie
- Fahrzeugpositionen, Abfahrten und Meldungen sind fremder Text: vor dem Einsetzen immer `esc()`

## Verhalten, das leicht kaputtgeht

- Restzeiten stehen in `data-r` und laufen über `restzeiten()` jede Sekunde weiter. Nie nur beim Laden ausrechnen
- Auffrischen und „Spätere Verbindungen“ unter „Route“ beziehen sich auf `VB.ro.frage`, die abgeschickte Suche, nicht auf das Formular
- Ein Fehlabruf darf brauchbare Angaben nicht löschen, sondern nur einen Hinweis ergänzen
- Die gewählte Verbindung bleibt nach der Abfahrt bis zur Ankunft stehen, obwohl `/plan` sie nicht mehr nennt. Ihre Zeiten kommen dann aus `/trip` (`unterwegsAuffrischen()`). Halte dabei über `parentId` vergleichen: `stopId` gehört zum Gleis und ändert sich bei einem Gleiswechsel
- Beim Wechsel des Reiters wird sie geparkt (`routeParken()`, `VB.….gemerkt`) und beim Zurückkommen geholt. `routeWeg()` ist nur für echtes Abwählen
- `sitzungMerken()` legt beim Verlassen Reiter, Routensuche und gewählte Verbindungen im Browser ab, samt dem Standort der Suche. Sie gelten 30 Minuten, eine Verbindung bis zur Ankunft
- Routen mit fester Uhrzeit werden ab zwei Stunden vor der Abfahrt aufgefrischt (`routeAktuell()`). `/plan` mit `time` nennt auch schon abgefahrene Züge
- Tippen auf freie Kartenstellen schließt erst nach 300 ms, damit Doppeltippen nur zoomt
- Das Fahrtfenster rechnet jede Sekunde neu (`fahrtZeigen()`), schreibt aber nur bei Änderungen
- Tippen auf die Karte: Das Schild eines Fahrzeugs geht vor, sonst gewinnt, was näher am Finger liegt
- Nach Fehlern nie sofort erneut abfragen. Beim Folgen löst jede Sekunde eine Kartenbewegung aus (`haltPause`)
- Folgen: Beim Antippen eines Fahrzeugs bleibt die Karte auf ihm, `folgeSchritt()` schiebt sie jede Sekunde nach. Ziehen beendet es, Zoomen nicht (`touchZoom` und Verwandte stehen dann auf `center`). `ladeBereich()` lädt mit, wo das Fahrzeug in 70 s ist. Gemessen bei einem ICE mit 200 km/h: ein Abruf pro Minute, höchstens 9 px neben der Mitte
- Während des Folgens gibt es jede Sekunde ein `moveend`. Was daran hängt, muss billig sein und darf Knöpfe nicht neu erzeugen (`inhalt()`)
- Kartensprünge immer über `springe()`: Leaflet verwirft sie sonst, solange eine Zoom-Animation läuft
- Antworten können nach einem Reiterwechsel oder nach Verschieben der Karte ankommen (`offen`, `hand`). Dann nichts zeichnen oder verschieben

## Linienwege einer Haltestelle

Ziel: Haltestelle antippen und sofort sehen, wohin man von dort generell kommt, unabhängig von der Uhrzeit. Ausgelöst durch Tippen auf der Karte, gemerkte Haltestellen, Suche und den Knopf „Linienwege“, nicht durch „In meiner Nähe“.

- `linienAb()` holt alle Abfahrten eines Werktags (`stoptimes` mit `window=86400`), und zwar des ersten Dienstags in 7 bis 13 Tagen ab 4 Uhr. Gibt es dafür keinen Fahrplan, gelten die nächsten 24 Stunden. Fahren zwischen 7 und 8 Uhr mehr als 250 ab, genügen vier Stunden als Stichprobe (7, 12, 17, 22 Uhr): Hamburg Hbf hat 9.400 Abfahrten am Tag, selten fahrende Linien können dort fehlen
- `wege()` lädt je Linie die längste Fahrt zuerst über `/trip`, höchstens vier Linien gleichzeitig. Varianten, deren Enden schon auf einem geladenen Weg liegen, entfallen. Fahren beide Richtungen, gilt eine Fahrt für den ganzen Weg, sonst wird an der Haltestelle abgeschnitten. `tagDa` und `wegDa` merken sich alles, bis die Seite neu lädt
- Fahrzeuge: `wegFahrten()` zeigt alle, die auf einer dieser Linien und höchstens 300 m vom Weg unterwegs sind
- Menge: kleiner Bahnhof 9 Linien, 16 Fahrten, rund 135 KB. Karlsruhe Hbf 41 Linien, 54 Fahrten, rund 870 KB und 4,6 s bei sechsfach gebremstem Prozessor. Beim Herauszoomen kommt oft der normale Fahrzeugabruf dazu
- Nicht dabei: Fernzüge, Ziele mit Umstieg, reine Wochenendlinien. Fällt der Dienstag in Ferien, fehlen Schulbusse. Baustellen an diesem Tag wirken sich aus. Auf gemeinsamen Strecken sieht man nur die oberste Farbe
- Verworfen: `/v6/stop` nennt alle Linien ohne Weg, `experimental/map/routes` liefert 1,6 MB und nur Wegstücke im Ausschnitt

## Geht nicht oder fehlt

- Störungsmeldungen: Jeder Verkehrsverbund hat ein eigenes System, VRN und rnv sperren Abrufe aus dem Browser. Die Meldungen des KVV gab es bis zum 30.12.2026
- Standort: Browser geben ihn nur auf https oder localhost sicher frei. Auf der Online-Seite klappt er am Handy (30.12.2026)

## Offen

Nichts (Stand 30.12.2026).

Stoßzeit geprüft mit Fahrplandaten: Do 14.01.2027, 7:15 Uhr ist mit 764 Fahrten in Handygröße (Ferien, 30.12.2026, 7:20 Uhr: 574) die vollste von zehn geprüften Uhrzeiten. Bei sechsfach gebremstem Prozessor braucht das Zeichnen im Mittel 13 ms pro Sekunde, Verschieben 28 ms je Bild, die Schilder bleiben lesbar. Eine Live-Prüfung ist nicht vorgesehen

Zum Nachstellen: `map/trips`, `stoptimes` und `plan` liefern auch für künftige Tage den Fahrplan. Dafür im Test `Date` verschieben und an `stoptimes` und `plan` die Zeit als `time` anhängen

## Entscheidungen (30.12.2026)

- Online seit 30.12.2026: https://mutedprodigy.github.io/oepnv-karte/, Quellcode https://github.com/MutedProdigy/oepnv-karte (GitHub Pages, jeder Push auf `main` veröffentlicht). Kontakt auf der Seite sind die GitHub-Issues, keine E-Mail-Adresse
- Handy (bis 859 px) ohne Kopfbalken: Die Karte beginnt oben, Fahrtenzahl, Verspätungen und Fehlermeldung stehen als Zeile darunter. Am Rechner bleibt der Balken. Quer (niedriger als 500 px) stehen Liste und Karte nebeneinander. Texte nur für eine der beiden Ansichten tragen `.lang` (Rechner) oder `.kurz` (Handy)
- Commits in diesem Repository laufen über die anonyme GitHub-Adresse (`git config user.email`, nur hier eingestellt)

## Regeln

- Nach Änderungen bauen und Tests laufen lassen
- Dieses Repository ist öffentlich: keine Namen, Wohnorte oder andere persönliche Angaben in Dateien und Commit-Nachrichten
- Tests müssen auch auf langsamen Rechnern bestehen, sonst blockieren sie die Veröffentlichung. Neue Tests mit `taskset -c 0` auf einem Kern gegenprüfen. Fehlertexte stehen am Ablauf bei GitHub, auch ohne Anmeldung
- Skript und Stil mit `deno fmt` umbrechen. Lange HTML-Bausteine in kleine benannte Funktionen aufteilen
- Veröffentlichen, pushen oder Daten nach außen geben nur auf ausdrücklichen Wunsch
