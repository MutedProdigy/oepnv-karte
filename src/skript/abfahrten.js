// Restzeiten: Elemente mit data-r (Zeitpunkt) laufen von selbst weiter, auch wenn gerade nichts neu geladen wird
const rest = (t, ankunft) => {
    const r = min(t, Date.now());
    return r < 0 ? ankunft > Date.now() ? 'unterwegs' : 'weg' : r < 1 ? 'jetzt' : r < 100 ? 'in ' + r + ' min' : '';
  },
  restTafel = (t) => {
    const r = min(t, Date.now());
    return r <= 0 ? 'jetzt' : r < 60 ? r + ' min' : uhr(t);
  };

function restzeiten() {
  const n = Date.now();
  document.querySelectorAll('[data-r]').forEach((e) => {
    const t = +e.dataset.r, z = e.closest('#tafel button'), s = z ? restTafel(t) : rest(t, +e.dataset.b);
    if (e.textContent !== s) e.textContent = s;
    if (z) z.hidden = t < n - 6e4;
  });
}

// Abfahrten
let favs = mem.get('favs', [
    { id: D + '08215:1863', name: 'Bad Schönborn-Kronau', p: [49.2196, 8.6471] },
    { id: D + '08215:1856', name: 'Bruchsal Bahnhof', p: [49.1249, 8.5903] },
    { id: D + '08212:90', name: 'Karlsruhe Hbf', p: [48.9935, 8.4022] },
    { id: D + '08221:1160', name: 'Heidelberg Hbf', p: [49.4039, 8.6755] },
  ]),
  hier = mem.get('hier', null) || favs[0],
  tafelT = 0,
  tafelL = null,
  tafelNr = 0,
  tafelStufe = 0;

// Zeilen der Tafel und dafür abgerufene Einträge. „Spätere Abfahrten“ geht eine Stufe weiter
const ZEILEN = [[18, 24], [40, 60], [80, 110], [160, 220]];

// Name mit Ort, falls er nicht schon darin steckt: „Rathaus“ gibt es in vielen Städten
const voll = (h) => h.name + (h.o && !h.name.includes(h.o) ? ', ' + h.o : '');

function setze(h) {
  hier = { id: h.id, name: h.name, p: h.p, ...(h.o ? { o: h.o } : {}) };
  mem.set('hier', hier);
  tafelT = tafelStufe = 0;
  $('#treffer').innerHTML = '';
  $('#suche').value = '';
  kopf();
  $('#tafel').innerHTML = '<p class="leer">Abfahrten werden geladen</p>';
  tafel();
}

function kopf() {
  $('#favs').innerHTML = favs.map((f, i) =>
    `<button type="button" data-f="${i}" aria-pressed="${f.id === hier?.id}">${esc(voll(f))}</button>`
  ).join('');
  $('#hname').textContent = hier ? voll(hier) : 'Haltestelle wählen';
  $('#merk').hidden = $('#hin').hidden = $('#lw').hidden = !hier;
  $('#merk').textContent = favs.some((f) => f.id === hier?.id) ? 'Vergessen' : 'Merken';
}

// Kennt der Dienst eine gemerkte Kennung nicht mehr (HTTP 4xx), wird sie über Name und Ort neu gesucht und überall
// ersetzt
const neu = new Map();

async function mitId(h, f) {
  const alt = h.id;
  try {
    return await f(alt);
  } catch (e) {
    if (!/HTTP 4(?!29)/.test(e.message)) throw e;
    if (h.id === alt) {
      if (!neu.has(alt)) {
        neu.set(
          alt,
          hol(`${T}v1/geocode?text=${enc(h.name)}&type=STOP&language=de&place=${h.p}&placeBias=3`).then((L) =>
            L.find((x) => (x.modes || []).some(gruppe) && km([x.lat, x.lon], h.p) < 1.5)?.id
          ),
        );
      }
      let id;
      try {
        id = await neu.get(alt);
      } catch (x) {
        neu.delete(alt);
        throw x;
      }
      if (!id || id === alt) throw e;
      for (const x of [h, hier, ...favs]) if (x?.id === alt) x.id = id;
      mem.set('favs', favs);
      mem.set('hier', hier);
      kopf();
    }
    return f(h.id);
  }
}

// Eine Zeile der Abfahrtstafel
function abfahrt(a) {
  const d = min(a.t, a.s), bahn = a.g === 'bahn' || a.g === 'fern';
  const statt = bahn && a.alt && a.gl !== a.alt ? ` statt ${esc(a.alt)}` : '';
  const angaben = a.aus ? ['<span class="ro">Fällt aus</span>'] : [
    a.gl ? `${bahn ? 'Gleis' : 'Steig'} ${esc(a.gl)}${statt}` : '',
    zuFrueh(d)
      ? '<span class="ro">früher als geplant</span>'
      : a.rt
      ? (d >= 1 ? '' : '<span class="ok">pünktlich</span>')
      : 'nach Fahrplan',
  ];
  return [
    `<button type="button" data-t="${esc(a.id)}" class="${a.aus ? 'aus' : ''}">`,
    `<span>${schild(a.nm.join('/'), a.c)}</span>`,
    `<span><span class="z">${esc(a.ziel)}</span><small>${angaben.filter(Boolean).join(', ')}</small></span>`,
    `<span class="m"><span data-r="${a.t}">${restTafel(a.t)}</span>`,
    `<small>${uhr(a.s)} ${(a.rt || zuFrueh(d)) && !a.aus ? plus(d) : ''}</small></span></button>`,
  ].join('');
}

async function tafel() {
  if (!hier) return;
  const h = tafelL = hier, nr = ++tafelNr, [zeilen, n] = ZEILEN[tafelStufe];
  let j;
  try {
    j = await mitId(h, (id) => hol(`${T}v6/stoptimes?stopId=${enc(id)}&n=${n}&radius=250&language=de`));
  } catch {
    if (h !== hier || nr !== tafelNr) return;
    $('#tafelF')?.remove();
    spaeterKnopf(false);
    const da = tafelT && $('#tafel [data-t]:not([hidden])');
    if (!da) $('#tafel').innerHTML = '';
    $('#tafel').insertAdjacentHTML(
      'afterbegin',
      `<p class="leer" id="tafelF">${
        da ? `Gerade nicht abrufbar, Stand ${uhr(tafelT)} Uhr.` : 'Abfahrten sind gerade nicht abrufbar.'
      } Neuer Versuch in einer Minute.</p>`,
    );
    return;
  } finally {
    if (tafelL === h && nr === tafelNr) tafelL = null;
  }
  if (h !== hier || nr !== tafelNr) return;
  tafelT = Date.now();
  const jetzt = Date.now(), M = new Map(), da = new Set();
  for (const e of j.stopTimes || []) {
    const g = gruppe(e.mode),
      p = e.place,
      s = Date.parse(p.scheduledDeparture),
      t = Date.parse(p.departure || p.scheduledDeparture);
    if (!g || !s || t < jetzt - 6e4 || da.has(e.tripId)) continue;
    da.add(e.tripId);
    const nm = nameVon(e.mode, e);
    if (!nm) continue;
    const gl = p.track || p.scheduledTrack || '',
      k = gl && (g === 'bahn') ? `${s}|${gl}|${e.headsign}` : e.tripId,
      o = M.get(k);
    if (o) {
      if (!o.nm.includes(nm)) o.nm.push(nm);
      continue;
    }
    M.set(k, {
      id: e.tripId,
      nm: [nm],
      c: farbe(e.routeColor, g),
      g,
      ziel: ziel(e.headsign || e.tripTo?.name, nm),
      s,
      t,
      gl,
      alt: p.scheduledTrack,
      rt: e.realTime,
      aus: e.cancelled || e.tripCancelled || p.cancelled,
      wo: p.name,
    });
  }
  const A = [...M.values()].sort((a, b) => a.t - b.t).slice(0, zeilen);
  const weitere = (j.stopTimes || []).length >= n && tafelStufe < ZEILEN.length - 1;
  $('#tafel').innerHTML = (A.map(abfahrt).join('') || '<p class="leer">In der nächsten Zeit fährt hier nichts.</p>') +
    (weitere ? '<p class="leer"><button class="kn" id="spaeter" type="button">Spätere Abfahrten</button></p>' : '');
}

function spaeterKnopf(laedt) {
  const k = $('#spaeter');
  if (!k) return;
  k.disabled = laedt;
  k.textContent = laedt ? 'Wird geladen' : 'Spätere Abfahrten';
}

$('#tafel').addEventListener('click', (e) => {
  const b = e.target.closest('[data-t]');
  if (b) fahrt(b.dataset.t, true);
  if (e.target.id === 'spaeter') {
    tafelStufe = Math.min(tafelStufe + 1, ZEILEN.length - 1);
    spaeterKnopf(true);
    tafel();
  }
});

$('#favs').addEventListener('click', (e) => {
  const f = favs[e.target.dataset.f];
  if (f) {
    setze(f);
    wege(hier);
  }
});

$('#merk').addEventListener('click', () => {
  const i = favs.findIndex((f) => f.id === hier.id);
  if (i < 0) {
    favs.push(hier);
    ortDazu(hier);
  } else favs.splice(i, 1);
  mem.set('favs', favs);
  kopf();
});

// Haltestellen von der Karte haben keinen Ort. Beim Merken wird er einmal nachgeschlagen
async function ortDazu(h) {
  if (h.o) return;
  try {
    const L = await hol(`${T}v1/geocode?text=${enc(h.name)}&type=STOP&language=de&place=${h.p}&placeBias=3`);
    h.o = L.find((x) => km([x.lat, x.lon], h.p) < 1.5)?.areas?.find((a) => a.default)?.name;
  } catch {}
  if (!h.o) return;
  mem.set('favs', favs);
  if (hier?.id === h.id) {
    hier.o = h.o;
    mem.set('hier', hier);
  }
  kopf();
}

let sT;

$('#suche').addEventListener('input', (e) => {
  clearTimeout(sT);
  const q = e.target.value.trim();
  if (q.length < 3) {
    $('#treffer').innerHTML = '';
    return;
  }
  sT = setTimeout(async () => {
    try {
      const g = await hol(`${T}v1/geocode?text=${enc(q)}&type=STOP&language=de&${umgebung()}&numResults=20`);
      if ($('#suche').value.trim() !== q) return;
      const L = g.filter((x) => (x.modes || []).some(gruppe) && imLand([x.lat, x.lon]))
        .map((x) => ({
          id: x.id,
          name: x.name,
          p: [x.lat, x.lon],
          o: (x.areas || []).find((a) => a.default)?.name,
        }));
      // Gleicher Name in verschiedenen Orten sind verschiedene Haltestellen
      funde = einmal(L, (x) => x.name + '|' + x.o).slice(0, 7);
      $('#treffer').innerHTML = funde.length
        ? funde.map((f, i) =>
          `<button type="button" data-i="${i}">${esc(f.name)}${
            f.o && !f.name.includes(f.o) ? ` <small>${esc(f.o)}</small>` : ''
          }</button>`
        ).join('')
        : '<p class="leer">Keine Haltestelle gefunden.</p>';
    } catch {
      $('#treffer').innerHTML = '<p class="leer">Die Suche ist gerade nicht erreichbar.</p>';
    }
  }, 350);
});

let funde = [];

$('#treffer').addEventListener('click', (e) => {
  const b = e.target.closest('[data-i]');
  if (b) {
    const f = funde[b.dataset.i];
    setze(f);
    springe(() => {
      karte.setView(f.p, Math.max(14, karte.getZoom()), { animate: false });
      wege(hier);
    });
  }
});
