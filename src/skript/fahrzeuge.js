// Fahrzeuge
//
// Gemeinsamer Zustand aller Skriptteile
let rv = null; // gewählte Verbindung aus „Strecken“ oder „Route“
let rT = new Set(); // deren Fahrten, auf der Karte hervorgehoben
let hw = null; // Linienwege der angetippten Haltestelle, siehe linienwege.js
let F = []; // alle geladenen Fahrten, siehe bauen()
let P = []; // zuletzt gezeichnete Zeichen, zum Antippen
let halte = []; // Haltestellen im Ausschnitt
let stand = 0; // Zeitpunkt der letzten geglückten Abfrage
let fehler = '';
let geladen = null; // Rechteck, Zeit und Genauigkeit der letzten Abfrage
let wahl = null; // Kennung der gewählten Fahrt
let trip = null; // deren Einzelheiten
let aus = mem.get('aus', []); // ausgeblendete Verkehrsmittel
let nur = ''; // Linienfilter

// Linienfilter: ohne Leerzeichen und Großschreibung, „S2/S3“ passt zu beiden
const glatt = (n) => n.toLowerCase().replace(/\s+/g, ''),
  istNur = (v) => glatt(v.n) === glatt(nur) || v.n.split('/').some((n) => glatt(n) === glatt(nur));

const passt = (v) =>
  (!hw?.T || hw.T.has(v.id)) && !aus.includes(v.g) && (!nur || istNur(v)) || v.id === wahl || rT.has(v.id);

// Datenmenge: nur das Rechteck um die Kreise laden, in der Gesamtansicht mit gröberen Linien (spart fast die Hälfte,
// Abweichung unter einem Pixel)
const KASTEN = [Math.min, Math.max].map((f) => [0, 1].map((i) => f(...KREIS.flatMap((k) => k[1]).map((p) => p[i])))),
  genau = () => karte.getZoom() < 11 ? 4 : 5;

async function fahrzeuge() {
  const b = karte.getBounds().pad(.12),
    k = [
      Math.max(b.getSouth(), KASTEN[0][0]),
      Math.max(b.getWest(), KASTEN[0][1]),
      Math.min(b.getNorth(), KASTEN[1][0]),
      Math.min(b.getEast(), KASTEN[1][1]),
    ];
  if (k[0] >= k[2] || k[1] >= k[3]) return;
  const t = Date.now(),
    I = (d) => new Date(t + d).toISOString(),
    z = Math.max(11, Math.floor(karte.getZoom())),
    pr = genau();
  geladen = { k, t, pr };
  try {
    const j = await hol(
      `${T}v6/map/trips?zoom=${z}&min=${k[0].toFixed(4)},${k[1].toFixed(4)}&max=${k[2].toFixed(4)},${
        k[3].toFixed(4)
      }&startTime=${I(-15e3)}&endTime=${I(75e3)}&precision=${pr}`,
    );
    if (geladen.t !== t) return;
    F = bauen(j, pr);
    if (hw?.T) wegFahrten();
    stand = Date.now();
    fehler = '';
  } catch (e) {
    if (geladen.t !== t) return;
    fehler = e.message.startsWith('HTTP') ? 'Datenquelle antwortet mit ' + e.message : 'Datenquelle nicht erreichbar';
  }
  zaehlen();
  zeichnen();
}

// Macht aus den Wegstücken der Antwort eine Liste von Fahrten: id, n Linie, g Verkehrsmittel, c Farbe, rt mit Echtzeit,
// S Wegstücke mit a/b Abfahrt/Ankunft, sa/sb nach Plan, p Punkte, w Weg in km bis zu jedem Punkt
function bauen(j, pr) {
  const M = new Map(), n = Date.now();
  for (const s of j) {
    const g = gruppe(s.mode), nm = [...new Set(s.trips.map((t) => nameVon(s.mode, t)))].filter(Boolean).join('/');
    if (!g || !nm || s.cancelled) continue;
    let v = M.get(s.trips[0].tripId);
    if (!v) {
      M.set(s.trips[0].tripId, v = { id: s.trips[0].tripId, n: nm, g, c: farbe(s.routeColor, g), rt: false, S: [] });
    }
    v.rt ||= s.realTime;
    const p = dek(s.polyline || '', pr);
    if (!p.length) p.push([s.from.lat, s.from.lon], [s.to.lat, s.to.lon]);
    const w = [0];
    for (let i = 1; i < p.length; i++) w.push(w[i - 1] + km(p[i], p[i - 1]));
    v.S.push({
      a: Date.parse(s.departure),
      b: Date.parse(s.arrival),
      sa: Date.parse(s.scheduledDeparture),
      sb: Date.parse(s.scheduledArrival),
      p,
      w,
      nach: s.to.name,
    });
  }
  let V = [...M.values()];
  V.forEach((v) => v.S.sort((a, b) => a.a - b.a));
  // dieselbe Fahrt kommt manchmal aus zwei Quellen: gleiche Linie, gleiche Sollzeit, gleicher Ort
  const N = {};
  V = V.sort((a, b) => b.rt - a.rt).filter((v) => {
    const s = v.S[0], L = N[v.g + v.n] ||= [];
    if (L.some((o) => o.S.some((x) => x.sa === s.sa && km(x.p[0], s.p[0]) < .12 && km(x.p.at(-1), s.p.at(-1)) < .15))) {
      return false;
    }
    L.push(v);
    return true;
  });
  return V.filter((v) => imGebiet(ort(v, n).p));
}

// Wo die Fahrt v zur Zeit t ist: p Punkt, r Richtung, v Verspätung in min, h hält gerade, nach nächster Halt
function ort(v, t) {
  let s = v.S[0];
  for (const x of v.S) {
    s = x;
    if (t <= x.b) break;
  }
  const q = s.b > s.a ? Math.min(1, Math.max(0, (t - s.a) / (s.b - s.a))) : 1, d = q * s.w.at(-1);
  let i = 1;
  while (i < s.w.length - 1 && s.w[i] < d) i++;
  const A = s.p[i - 1], B = s.p[i] || A, l = (s.w[i] ?? 0) - s.w[i - 1], f = l > 0 ? (d - s.w[i - 1]) / l : 0;
  return {
    p: [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f],
    r: l > 0 ? Math.atan2(-(B[0] - A[0]) * 1.53, B[1] - A[1]) : null,
    v: Math.max(0, min(t < s.a ? s.a : s.b, t < s.a ? s.sa : s.sb)),
    h: q <= 0 || q >= 1,
    nach: s.nach,
  };
}

function zaehlen() {
  const b = karte.getBounds(),
    t = Date.now(),
    S = F.filter((v) => !hw?.T || hw.T.has(v.id)).map((v) => ({ v, o: ort(v, t) })).filter((x) => b.contains(x.o.p)),
    Z = S.filter((x) => passt(x.v)),
    sp = Z.filter((x) => x.v.rt && x.o.v >= 3).length;
  const wo = nur
    ? ' der Linie ' + esc(nur.toUpperCase())
    : `<span class="lang"> ${hw?.T ? 'auf diesen Linien' : 'auf der Karte'}</span>`;
  const verspaetet = sp
    ? sp + ' <span class="lang">mindestens</span><span class="kurz">ab</span> 3 min zu spät'
    : 'Keine Verspätung ab 3 min';
  if (stand) {
    $('#lage').innerHTML = `${Z.length || 'Keine'} ${Z.length > 1 ? 'Fahrten' : 'Fahrt'}${wo}`;
    $('#stand').innerHTML = `${verspaetet}, ${uhr(stand)} Uhr${fehler ? '. ' + esc(fehler) : ''}`;
  } else {
    $('#lage').innerHTML = esc(fehler || 'Fahrten werden geladen');
    $('#stand').innerHTML = fehler
      ? 'Neuer Versuch in einer Minute'
      : '<span class="lang">Verbindung wird aufgebaut</span>';
  }
  $('#arten').innerHTML = Object.entries(ART).map(([k, [name, c]]) => {
    const zahl = S.filter((x) => x.v.g === k).length;
    return `<button type="button" data-a="${k}" aria-pressed="${!aus.includes(k)}">` +
      `<b><i style="--c:${c}"></i>${zahl}</b>${name}</button>`;
  }).join('');
}

function zeichnen() {
  const g = karte.getSize(), d = Math.min(devicePixelRatio || 1, 2.5), z = karte.getZoom(), t = Date.now();
  if (cv.width !== Math.round(g.x * d) || cv.height !== Math.round(g.y * d)) {
    cv.width = Math.round(g.x * d);
    cv.height = Math.round(g.y * d);
    cv.style.width = g.x + 'px';
    cv.style.height = g.y + 'px';
  }
  cx.setTransform(d, 0, 0, d, 0, 0);
  cx.clearRect(0, 0, g.x, g.y);
  cx.textAlign = 'center';
  cx.textBaseline = 'middle';
  if (z >= 13.5) {
    for (const h of halte) {
      const q = karte.latLngToContainerPoint(h.p);
      h.x = q.x;
      h.y = q.y;
      cx.beginPath();
      cx.arc(q.x, q.y, z >= 15 ? 8 : 5.5, 0, 7);
      cx.fillStyle = '#ffd800';
      cx.fill();
      cx.lineWidth = 2;
      cx.strokeStyle = '#00632f';
      cx.stroke();
      if (z >= 15) {
        cx.fillStyle = '#00632f';
        cx.font = '700 10px "Istok Web",sans-serif';
        cx.fillText('H', q.x, q.y + .5);
      }
    }
  }
  if (hw && !wahl) wegHalte(z);
  P = [];
  const R = { bus: 0, tram: 1, fern: 2, bahn: 3 }, K = [], punkte = [], schilder = [];
  for (const v of F.filter(passt).sort((a, b) => (b.id === wahl) - (a.id === wahl) || R[b.g] - R[a.g])) {
    const o = ort(v, t), q = karte.latLngToContainerPoint(o.p);
    if (q.x < -30 || q.y < -30 || q.x > g.x + 30 || q.y > g.y + 30) continue;
    const an = v.id === wahl || rT.has(v.id), fs = z < 11 && !an ? 10.5 : 13;
    cx.font = `700 ${fs}px "Istok Web",sans-serif`;
    const w = Math.max(cx.measureText(v.n).width + 8, fs + 7),
      h = fs + 6,
      x = { v, o, x: q.x, y: q.y, w, h, fs, an, sp: v.rt && o.v >= 3 ? (o.v >= 10 ? '#c4122f' : '#e87500') : '' };
    let gross = an || nur || hw?.T || z >= 12.5 || v.g === 'bahn' || v.g === 'fern' && z >= 10.5;
    if (
      gross && !an && z < 14.5 &&
      K.some((k) => Math.abs(k.x - x.x) < (k.w + w) / 2 && Math.abs(k.y - x.y) < (k.h + h) / 2)
    ) gross = false;
    if (gross) K.push(x);
    (gross ? schilder : punkte).push(x);
  }
  for (const x of punkte.reverse()) {
    P.push(x);
    cx.globalAlpha = x.v.rt ? 1 : .6;
    cx.beginPath();
    cx.arc(x.x, x.y, z < 11 ? 3.6 : 5, 0, 7);
    cx.fillStyle = x.v.c;
    cx.fill();
    cx.lineWidth = x.sp ? 2.2 : 1.2;
    cx.strokeStyle = x.sp || '#fff';
    cx.stroke();
  }
  for (const x of schilder.reverse()) {
    P.push(x);
    const { v, o, w, h, fs, an, sp } = x, q = x;
    cx.globalAlpha = v.rt || an ? 1 : .6;
    cx.font = `700 ${fs}px "Istok Web",sans-serif`;
    if (an) {
      cx.beginPath();
      cx.arc(q.x, q.y, Math.max(w, h) * .5 + 9, 0, 7);
      cx.lineWidth = 4;
      cx.strokeStyle = '#1a73e8';
      cx.stroke();
    }
    if (o.r !== null && !o.h && z >= 11.5) {
      const e = Math.abs(Math.cos(o.r)) * w / 2 + Math.abs(Math.sin(o.r)) * h / 2 + 7;
      cx.save();
      cx.translate(q.x, q.y);
      cx.rotate(o.r);
      cx.beginPath();
      cx.moveTo(e + 1, 0);
      cx.lineTo(e - 7, -5);
      cx.lineTo(e - 7, 5);
      cx.closePath();
      cx.fillStyle = v.c;
      cx.strokeStyle = '#fff';
      cx.lineWidth = 1.5;
      cx.stroke();
      cx.fill();
      cx.restore();
    }
    cx.beginPath();
    cx.roundRect(q.x - w / 2, q.y - h / 2, w, h, 4);
    cx.fillStyle = v.c;
    cx.fill();
    cx.lineWidth = 1.6;
    cx.strokeStyle = '#fff';
    cx.stroke();
    cx.fillStyle = hell(v.c) ? '#111' : '#fff';
    cx.fillText(v.n, q.x, q.y + .8);
    if (sp) {
      if (z >= 12 || an) {
        const s = '+' + o.v;
        cx.font = '700 11px "Istok Web",sans-serif';
        const u = cx.measureText(s).width + 6;
        cx.beginPath();
        cx.roundRect(q.x + w / 2 - 5, q.y - h / 2 - 9, u, 14, 7);
        cx.fillStyle = sp;
        cx.fill();
        cx.strokeStyle = '#fff';
        cx.lineWidth = 1.2;
        cx.stroke();
        cx.fillStyle = '#fff';
        cx.fillText(s, q.x + w / 2 - 5 + u / 2, q.y - h / 2 - 1.6);
      } else {
        cx.beginPath();
        cx.arc(q.x + w / 2, q.y - h / 2, 4, 0, 7);
        cx.fillStyle = sp;
        cx.fill();
        cx.strokeStyle = '#fff';
        cx.lineWidth = 1.2;
        cx.stroke();
      }
    }
    cx.globalAlpha = 1;
  }
  cx.globalAlpha = 1;
  if (hw && !wahl) wegNamen(g, K);
}

let raf = 0;

const bald = () => {
  if (!raf) {
    raf = requestAnimationFrame(() => {
      raf = 0;
      zeichnen();
    });
  }
};

karte.on('move resize', bald).on('zoomanim', () => cv.style.opacity = 0).on('zoomend', () => {
  cv.style.opacity = 1;
  bald();
});

let warte;

karte.on('moveend', () => {
  zaehlen();
  clearTimeout(warte);
  warte = setTimeout(() => {
    const b = karte.getBounds(), k = geladen?.k;
    if (
      !k || Date.now() - geladen.t > 6e4 || genau() > geladen.pr ||
      Math.max(b.getSouth(), KASTEN[0][0]) < k[0] - 1e-4 || Math.max(b.getWest(), KASTEN[0][1]) < k[1] - 1e-4 ||
      Math.min(b.getNorth(), KASTEN[1][0]) > k[2] + 1e-4 || Math.min(b.getEast(), KASTEN[1][1]) > k[3] + 1e-4
    ) fahrzeuge();
    haltLaden();
  }, 700);
});

// Nächstgelegenes Zeichen aus L zum Punkt q, höchstens r Pixel entfernt
const nah = (L, q, r) =>
  L.reduce((m, x) => {
    const d = Math.hypot(x.x - q.x, x.y - q.y);
    return d < (m?.d ?? r) ? { d, x } : m;
  }, null)?.x;

karte.on('click', (e) => {
  const q = e.containerPoint, f = nah([...P].reverse(), q, 22);
  if (f) return fahrt(f.v.id);
  const h = karte.getZoom() >= 13.5 && nah(halte, q, 22);
  if (h) {
    setze(h);
    tab('ab');
    wege(hier);
  } else if (wahl) zu();
  else if (hw) wegeZu(true);
});

karte.on('mousemove', (e) => {
  $('#map').style.cursor = nah(P, e.containerPoint, 14) || karte.getZoom() >= 13.5 && nah(halte, e.containerPoint, 12)
    ? 'pointer'
    : '';
});

// Haltestellen auf der Karte
// Gleicher Name und höchstens 500 m Abstand gilt als eine Haltestelle, Bahnsteige haben Vorrang
const stops = async (s, w, n, o) => {
  const L = [];
  for (
    const h of await hol(
      `${T}v6/map/stops?zoom=15&min=${s.toFixed(4)},${w.toFixed(4)}&max=${n.toFixed(4)},${o.toFixed(4)}`,
    )
  ) {
    if (!(h.modes || []).some(gruppe)) continue;
    const x = { id: h.parentId || h.stopId, name: h.name, p: [h.lat, h.lon] },
      i = L.findIndex((m) => m.name === x.name && km(m.p, x.p) < .5);
    if (i < 0) L.push(x);
    else if (h.modes.some((x) => gruppe(x) === 'bahn')) L[i] = x;
  }
  return L;
};

// Lädt etwas mehr als sichtbar und erst dann neu, wenn der Ausschnitt den geladenen Bereich verlässt
let hB = null;

async function haltLaden() {
  if (karte.getZoom() < 13.5 || hB?.contains(karte.getBounds())) return;
  const b = hB = karte.getBounds().pad(.3);
  try {
    const L = await stops(b.getSouth(), b.getWest(), b.getNorth(), b.getEast());
    if (hB === b) {
      halte = L;
      bald();
    }
  } catch {
    if (hB === b) hB = null;
  }
}
