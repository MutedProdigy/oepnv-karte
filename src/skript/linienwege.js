// Linienwege: wohin man ab einer Haltestelle grundsätzlich kommt. Grundlage sind alle Abfahrten eines Werktags
// (Dienstag in ein bis zwei Wochen,
// damit Wochenende, Feiertage und kurze Ferien selten stören). Je Linie wird die längste Fahrt zuerst geladen,
// Kurzfahrten auf demselben Weg entfallen.
// Fahren beide Richtungen, gilt der ganze Weg, sonst nur der Teil ab hier. Ohne Fernzüge
const wegDa = new Map(),
  tagDa = new Map(),
  WR = { bus: 0, tram: 1, bahn: 2 },
  kurz = (n) => n.replace('Hauptbahnhof', 'Hbf').replace(/,/g, '');

const stehtNoch = (x) => x?.nach && karte.getZoom() === x.nach[1] && karte.getCenter().distanceTo(x.nach[0]) < 50;

const wegLinie = (w) => {
  const b = w.g === 'bahn' ? 4.5 : 3;
  L.polyline(w.p, { color: '#fff', weight: b + 2.5, opacity: .8, interactive: false }).addTo(weg);
  L.polyline(w.p, { color: w.c, weight: b, interactive: false }).addTo(weg);
};

const wegeMalen = () => {
  weg.clearLayers();
  hw.W.sort((a, b) => WR[a.g] - WR[b.g]).forEach(wegLinie);
  bald();
};

function wegeZu(zurueck) {
  const x = hw;
  hw = null;
  if (!wahl) weg.clearLayers();
  $('#lw').setAttribute('aria-pressed', false);
  sag('');
  zaehlen();
  bald();
  if (zurueck && stehtNoch(x)) springe(() => karte.setView(...x.blick));
}

const grob = (h) => h?.lat ? `${h.lat.toFixed(1)},${h.lon.toFixed(1)}` : '';

// Alle Abfahrten eines Werktags, gebündelt: je Linie eine Liste ihrer Varianten (Linie und Endpunkte), die längste
// zuerst
async function linienAb(h) {
  let K = tagDa.get(h.id);
  if (K) return K;
  const t = new Date();
  t.setDate(t.getDate() + 7);
  while (t.getDay() !== 2) t.setDate(t.getDate() + 1);
  const um = (stunde) => '&time=' + enc(new Date(t.getFullYear(), t.getMonth(), t.getDate(), stunde).toISOString());
  const q = async (dauer, z) => {
    const u = `${T}v6/stoptimes?stopId=${enc(h.id)}&n=24&window=${dauer}&radius=250&language=de&withAlerts=false${z}`;
    return (await hol(u)).stopTimes || [];
  };
  // Eine Stunde vorweg zeigt, wie viel los ist. An Großbahnhöfen (Hamburg: 9.400 Abfahrten am Tag) genügen vier Stunden
  const probe = await mitId(h, () => q(3600, um(7)));
  let S = probe.length > 250
    ? [probe, ...await Promise.all([12, 17, 22].map((s) => q(3600, um(s))))].flat()
    : await q(86400, um(4));
  const ersatz = !S.length;
  if (ersatz) S = await q(86400, '');
  K = new Map();
  for (const e of S) {
    const g = gruppe(e.mode);
    const n = nameVon(e.mode, e);
    if (!g || !n || g === 'fern' || e.cancelled || e.tripCancelled) continue;
    const A = e.tripFrom,
      B = e.tripTo,
      a = A?.name || '',
      b = B?.name || e.headsign || '',
      k = [a, b].sort().join('|');
    if (!K.has(n)) K.set(n, new Map());
    const V = K.get(n), o = V.get(k);
    if (!o) {
      V.set(k, {
        id: e.tripId,
        n,
        g,
        a,
        b,
        oa: grob(A),
        ob: grob(B),
        c: farbe(e.routeColor, g),
        o: [e.place.lat, e.place.lon],
        w: A?.lat && B?.lat ? km([A.lat, A.lon], [B.lat, B.lon]) : 0,
      });
    } else if (o.b !== b) o.beide = true;
  }
  K = [...K.values()].map((V) => [...V.values()].sort((a, b) => b.w - a.w));
  K.ersatz = ersatz;
  if (K.length) tagDa.set(h.id, K);
  return K;
}

// Fahrzeuge, die gerade auf einem der gezeigten Wege unterwegs sind: gleiche Linie und höchstens 300 m vom Weg
function amWeg(o, p) {
  const breite = 111.2, laenge = breite * Math.cos(o[0] * Math.PI / 180);
  return p.some((b, i) => {
    if (!i) return false;
    const a = p[i - 1],
      x = (b[1] - a[1]) * laenge,
      y = (b[0] - a[0]) * breite,
      u = (o[1] - a[1]) * laenge,
      v = (o[0] - a[0]) * breite,
      f = Math.max(0, Math.min(1, (u * x + v * y) / (x * x + y * y || 1)));
    return Math.hypot(u - f * x, v - f * y) < .3;
  });
}

function wegFahrten() {
  if (!hw?.W.length) return;
  const t = Date.now();
  hw.T = new Set(
    F.filter((v) => {
      const N = v.n.split('/'), W = hw.W.filter((w) => N.includes(w.n));
      if (!W.length) return false;
      const o = ort(v, t).p;
      return W.some((w) => amWeg(o, w.p));
    }).map((v) => v.id),
  );
}

// Eingriffe von Hand auf der Karte. Wer während des Ladens verschiebt oder zoomt, behält seinen Ausschnitt
let hand = 0;

for (const e of ['pointerdown', 'wheel', 'keydown']) {
  $('#map').addEventListener(e, () => hand++, { passive: true, capture: true });
}

// Lädt den Weg einer Variante: p Punkte, H Halte. Kurze Aussetzer werden einmal wiederholt, aber nicht bei vielen Pannen
async function wegHolen(w, konto) {
  // Mit Ort: Eine Linie 1 vom „Hauptbahnhof“ zum „Klinikum“ gibt es in mehreren Städten
  const k = [w.n, w.a, w.oa, w.b, w.ob].join('|');
  const da = wegDa.get(k) || w.beide && wegDa.get([w.n, w.b, w.ob, w.a, w.oa].join('|'));
  if (da) return da;
  const u = T + 'v6/trip?tripId=' + enc(w.id) + '&language=de';
  const j = await hol(u).catch((e) => {
    if (++konto.pannen > 4) throw e;
    return new Promise((r) => setTimeout(r, 800)).then(() => hol(u));
  });
  const l = j.legs[0];
  const d = {
    p: dek(l.legGeometry.points, l.legGeometry.precision || 6),
    H: [l.from, ...l.intermediateStops || [], l.to].map((s) => ({ n: s.name, p: [s.lat, s.lon] })),
  };
  wegDa.set(k, d);
  return d;
}

// Nur der Teil des Wegs ab der Haltestelle. Führt er zweimal vorbei, zählt die Stelle, die zur Reihenfolge der Halte passt
function abHier(w, d) {
  const j = d.H.reduce((m, s, i) => km(s.p, w.o) < km(d.H[m].p, w.o) ? i : m, 0);
  const anteil = j / Math.max(1, d.H.length - 1);
  let stelle = 0, kleinster = 1e9;
  d.p.forEach((p, i) => {
    const abstand = km(p, w.o) + Math.abs(i / d.p.length - anteil) / 2;
    if (abstand < kleinster) {
      kleinster = abstand;
      stelle = i;
    }
  });
  return { p: d.p.slice(stelle), H: d.H.slice(j) };
}

// bleib: nur die Verkehrsmittel haben sich geändert, Ausschnitt und geöffnete Fahrt bleiben
async function wege(h, bleib) {
  const alt = hw, vorher = hand, fehlt = new Set(), konto = { pannen: 0 };
  // Ausschnitt, zu dem es beim Ausblenden zurückgeht
  const blick = alt && (bleib || alt.fort || stehtNoch(alt)) ? alt.blick : [karte.getCenter(), karte.getZoom()];
  if (wahl && !bleib) {
    // Erst die alten Linienwege verwerfen, sonst springt die Karte beim Schließen der Fahrt zu ihnen zurück
    hw = null;
    zu();
  }
  const x = hw = { h, W: [], T: null, blick, ...(bleib ? { T: alt.T, nach: alt.nach, fort: alt.fort } : {}) };
  // Ohne Linienwege soll wenigstens die Haltestelle zu sehen sein
  const zeigHalt = () => {
    if (!bleib && !wahl && hand === vorher && !karte.getBounds().contains(h.p)) {
      springe(() => karte.setView(h.p, Math.max(13, karte.getZoom())));
    }
  };
  if (!wahl) weg.clearLayers();
  $('#lw').setAttribute('aria-pressed', true);
  bald();
  sag('Linienwege werden geladen', 3e4);
  let K;
  try {
    K = await linienAb(h);
  } catch {
    if (hw === x) {
      wegeZu();
      sag('Linienwege sind gerade nicht abrufbar.');
      zeigHalt();
    }
    return;
  }
  if (hw !== x) return;
  const Q = K.map((V) => V.filter((v) => !aus.includes(v.g))).filter((V) => V.length);
  let i = 0;
  const lade = async () => {
    while (i < Q.length && hw === x) {
      const da = [];
      for (const v of Q[i++]) {
        if (da.some((d) => d.has(v.b) && (!v.beide || d.has(v.a)))) continue;
        const w = { ...v };
        try {
          const d = await wegHolen(w, konto);
          if (hw !== x) return;
          Object.assign(w, w.beide ? d : abHier(w, d));
          if (w.p.length < 2) continue;
          w.E = (w.beide ? [w.H[0], w.H.at(-1)] : [w.H.at(-1)]).filter((e) => km(e.p, h.p) > .3);
          da.push(new Set(w.H.map((h) => h.n)));
          x.W.push(w);
          if (!wahl) {
            wegLinie(w);
            bald();
          }
        } catch {
          fehlt.add(w.n);
        }
      }
    }
  };
  await Promise.all([lade(), lade(), lade(), lade()]);
  if (hw !== x) return;
  if (!x.W.length) {
    wegeZu();
    sag(
      Q.length
        ? 'Linienwege sind gerade nicht abrufbar.'
        : K.length
        ? `Hier fahren nur ausgeblendete Verkehrsmittel: ${[...new Set(K.flat().map((v) => ART[v.g][0]))].join(', ')}`
        : 'Hier fährt nichts.',
    );
    zeigHalt();
    return;
  }
  const n = new Set(x.W.map((w) => w.n)).size;
  wegFahrten();
  zaehlen();
  const m = fehlt.size;
  m
    ? sag(`Unvollständig: ${m} von ${Q.length} Linien nicht geladen. Zum Wiederholen noch einmal wählen.`, 9e3)
    : sag(`${n} ${n > 1 ? 'Linien' : 'Linie'} ab hier${K.ersatz ? '' : ' (Werktag)'}`, 4e3);
  if (wahl) hw.fort = true;
  else {
    wegeMalen();
    if (!bleib && hand === vorher) wegePassen(x);
  }
}

// Kartenausschnitt so, dass alle Wege im Umkreis von rund 60 km zu sehen sind, aber nicht weiter draußen als 8,5
function wegePassen(x) {
  const h = x.h;
  x.fort = false;
  if (!x.W.length) return;
  let [s, w, o, r] = [h.p[0], h.p[1], h.p[0], h.p[1]];
  for (const v of x.W) {
    for (const [a, b] of v.p) {
      if (Math.abs(a - h.p[0]) < .55 && Math.abs(b - h.p[1]) < .75) {
        s = Math.min(s, a);
        o = Math.max(o, a);
        w = Math.min(w, b);
        r = Math.max(r, b);
      }
    }
  }
  const b = L.latLngBounds([[s, w], [o, r]]);
  springe(() => {
    if (hw !== x) return;
    karte.once('moveend', () => {
      x.nach = [karte.getCenter(), karte.getZoom()];
    });
    if (karte.getBoundsZoom(b, false, L.point(56, 104)) < 8.5) {
      const m = karte.project(b.getSouthWest(), 8.5).add(karte.project(b.getNorthEast(), 8.5)).divideBy(2);
      karte.setView(karte.unproject(m.add([0, -18]), 8.5), 8.5);
    } else karte.fitBounds(b, { paddingTopLeft: [28, 70], paddingBottomRight: [28, 34], maxZoom: 14 });
  });
}

function wegHalte(z) {
  const kreis = (p, r, f, c, b) => {
    const q = karte.latLngToContainerPoint(p);
    cx.beginPath();
    cx.arc(q.x, q.y, r, 0, 7);
    cx.fillStyle = f;
    cx.fill();
    cx.lineWidth = b;
    cx.strokeStyle = c;
    cx.stroke();
  };
  for (const w of hw.W) {
    if (z >= 11) w.H.forEach((h) => kreis(h.p, 3, '#fff', w.c, 2));
    w.E.forEach((e) => kreis(e.p, 5, w.c, '#fff', 2));
  }
  kreis(hw.h.p, 8, '#ffd800', '#00632f', 3);
}

// Namen der Endhalte, soweit Platz ist: zuerst die Haltestelle selbst, dann Bahnen vor Straßenbahnen und Bussen
function wegNamen(g, K) {
  const B = [[0, g.y - 100, 56, 100], ...K.map((k) => [k.x - k.w / 2, k.y - k.h / 2, k.w, k.h])],
    E = new Map([[kurz(hw.h.name), { p: hw.h.p, f: '#ffd800', c: '#00632f' }]]);
  [...hw.W].sort((a, b) => WR[b.g] - WR[a.g]).forEach((w) =>
    w.E.forEach((e) => {
      const n = kurz(e.n);
      if (!E.has(n)) E.set(n, { p: e.p, f: '#fff', c: w.c });
    })
  );
  cx.font = '700 12px "Istok Web",sans-serif';
  cx.textAlign = 'center';
  cx.textBaseline = 'middle';
  for (const [n, e] of E) {
    const q = karte.latLngToContainerPoint(e.p), w = cx.measureText(n).width + 10, h = 18;
    if (q.x < 0 || q.y < 0 || q.x > g.x || q.y > g.y) continue;
    const b = [[q.x + 10, q.y - 9], [q.x - 10 - w, q.y - 9], [q.x - w / 2, q.y - 28], [q.x - w / 2, q.y + 10]].find((
      [x, y],
    ) =>
      x > 4 && y > 58 && x + w < g.x - 4 && y + h < g.y - 18 &&
      !B.some((k) => x < k[0] + k[2] + 2 && x + w > k[0] - 2 && y < k[1] + k[3] + 2 && y + h > k[1] - 2)
    );
    if (!b) continue;
    B.push([...b, w, h]);
    cx.beginPath();
    cx.roundRect(b[0], b[1], w, h, 5);
    cx.fillStyle = e.f;
    cx.fill();
    cx.lineWidth = 1.8;
    cx.strokeStyle = e.c;
    cx.stroke();
    cx.fillStyle = '#14181a';
    cx.fillText(n, b[0] + w / 2, b[1] + h / 2 + .8);
  }
}

$('#lw').addEventListener('click', () => hw ? wegeZu(true) : wege(hier));
