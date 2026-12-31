// Einzelne Fahrt
let fahrtLaedt = null;

async function fahrt(id, hin) {
  clearTimeout(leer);
  wahl = id;
  trip = null;
  alleHalte = false;
  weg.clearLayers();
  $('#fahrt').hidden = false;
  inhalt('#fahrt', '<p>Fahrt wird geladen</p>');
  $('aside').scrollTop = 0;
  bald();
  // Linienwege merken sich, dass die Karte danach zur Übersicht zurück muss
  if (hw && hin) hw.fort = true;
  folge(true);
  await fahrtHolen(id, hin);
}

// Lädt die Fahrt oder frischt sie auf. Nach einem Fehler versucht runde() es jede Minute wieder
async function fahrtHolen(id, hin) {
  if (fahrtLaedt === id) return;
  fahrtLaedt = id;
  try {
    const j = await hol(T + 'v6/trip?tripId=' + enc(id) + '&language=de');
    if (wahl !== id) return;
    const neu = !trip;
    trip = j.legs[0];
    if (neu) route(hin);
    fahrtZeigen();
  } catch {
    if (wahl === id && !trip) {
      inhalt(
        '#fahrt',
        '<div class="kp"><h2>Diese Fahrt ist gerade nicht abrufbar</h2>' +
          '<button class="kn" id="zu" type="button">Schließen</button></div><p>Neuer Versuch in einer Minute.</p>',
      );
    }
  } finally {
    if (fahrtLaedt === id) fahrtLaedt = null;
  }
}

function route(hin) {
  const g = gruppe(trip.mode),
    c = farbe(trip.routeColor, g),
    p = dek(trip.legGeometry.points, trip.legGeometry.precision || 6);
  weg.clearLayers();
  if (p.length > 1) {
    L.polyline(p, { color: '#fff', weight: 8, opacity: .8, interactive: false }).addTo(weg);
    L.polyline(p, { color: c, weight: 4.5, interactive: false }).addTo(weg);
  }
  stationen().forEach((h) =>
    L.circleMarker([h.lat, h.lon], {
      radius: 4,
      color: c,
      weight: 2.5,
      fillColor: '#fff',
      fillOpacity: 1,
      interactive: false,
    }).addTo(weg)
  );
  if (hin) {
    const v = F.find((v) => v.id === wahl);
    springe(() => {
      if (v) karte.setView(ort(v, Date.now()).p, Math.max(12.5, karte.getZoom()));
      else if (p.length) karte.fitBounds(L.latLngBounds(p).pad(.08), { maxZoom: 14 });
    });
  }
}

const stationen = () => [trip.from, ...trip.intermediateStops || [], trip.to],
  zeit = (h) => Date.parse(h.departure || h.arrival),
  soll = (h) => Date.parse(h.scheduledDeparture || h.scheduledArrival);

let alleHalte = false;

// Eine Zeile zum Stand der Fahrt. nx: Stelle des nächsten Halts in H, -1 nach dem letzten
function fahrtStand(H, nx) {
  if (trip.cancelled) return '<span class="ro">Fahrt fällt aus</span>';
  if (nx < 0) return 'Fahrt ist beendet';
  if (nx === 0) return `Fährt um ${uhr(zeit(H[0]))} Uhr ab`;
  const name = esc(H[nx].name);
  const d = min(zeit(H[nx]), soll(H[nx]));
  if (zuFrueh(d)) return `<span class="ro">${-d} min früher als geplant</span>, nächster Halt ${name}`;
  if (!trip.realTime) return `Nach Fahrplan, ohne Echtzeitdaten. Nächster Halt ${name}`;
  return `${d >= 1 ? plus(d) + ' min' : '<span class="ok">Pünktlich</span>'}, nächster Halt ${name}`;
}

function haltZeile(h, klasse) {
  const g = gruppe(trip.mode), gl = h.track || h.scheduledTrack;
  const name = h.cancelled ? `<s>${esc(h.name)}</s> <span class="ro">Halt entfällt</span>` : esc(h.name);
  const statt = h.scheduledTrack && h.track && h.track !== h.scheduledTrack ? ` statt ${esc(h.scheduledTrack)}` : '';
  const wo = gl && (g === 'bahn' || g === 'fern') ? ` <small>Gleis ${esc(gl)}${statt}</small>` : '';
  const d = min(zeit(h), soll(h)), spaet = trip.realTime || zuFrueh(d) ? plus(d) : '';
  return `<li class="${klasse}"><span>${uhr(soll(h))}</span><i></i><span>${name}${wo}</span><span>${spaet}</span></li>`;
}

// Läuft jede Sekunde, damit der nächste Halt stimmt: Abgerufen wird nur einmal je Minute.
// Überschrift ist der Endhalt: trip.headsign ist nur das Fahrziel am ersten Halt und kann unterwegs wechseln
function fahrtZeigen() {
  const n = Date.now(), H = stationen(), c = farbe(trip.routeColor, gruppe(trip.mode));
  const nx = H.findIndex((h) => zeit(h) >= n && !h.cancelled), vorbei = nx < 0 ? H.length : nx;
  if (nx < 0 && folgt) folge(false);
  // Ohne „frühere Halte“ beginnt die Liste beim zuletzt passierten Halt
  const ab = alleHalte ? 0 : Math.max(0, Math.min(vorbei - 1, H.length - 2));
  const halteListe = H.slice(ab).map((h, k) => haltZeile(h, k + ab < vorbei ? 'weg' : k + ab === nx ? 'da' : ''));
  const meldungen = (trip.alerts || []).map((a) => `<p><b>${esc(a.headerText)}</b> ${esc(a.descriptionText)}</p>`);
  $('#fahrt').style.setProperty('--c', c);
  const html = [
    `<div class="kp">${schild(nameVon(trip.mode, trip), c)}<h2>${esc(trip.tripTo?.name || trip.to.name)}</h2>`,
    '</div><div class="kk"><button class="kn" id="folgen" type="button">Folgen</button>',
    '<button class="kn" id="zu" type="button">Schließen</button></div>',
    `<p>${fahrtStand(H, nx)}</p>`,
    ...meldungen,
    `<ol>${halteListe.join('')}</ol>`,
    ab > 0
      ? `<p><button class="kn" id="frueher" type="button">${
        ab > 1 ? ab + ' frühere Halte' : 'Früheren Halt'
      } zeigen</button></p>`
      : '',
    `<p><small>${esc(trip.agencyName || '')}</small></p>`,
  ].join('');
  inhalt('#fahrt', html);
  folgenKnopf();
}

const zu = () => {
  wahl = trip = null;
  folge(false);
  alleHalte = false;
  weg.clearLayers();
  $('#fahrt').hidden = true;
  if (rv) routeKarte(rv);
  else if (hw) {
    wegeMalen();
    if (hw.fort) wegePassen(hw);
  }
  bald();
};

$('#fahrt').addEventListener('click', (e) => {
  if (e.target.id === 'zu') zu();
  if (e.target.id === 'folgen') folge(!folgt);
  if (e.target.id === 'frueher') {
    alleHalte = true;
    fahrtZeigen();
  }
});
