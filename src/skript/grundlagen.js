// Grundlagen: Adressen, Speicher, Abruf, Namen, Farben und Zeiten
const T = 'https://api.transitous.org/api/',
  D = 'de-DELFI_de:';

const $ = (s) => document.querySelector(s),
  esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'),
  enc = encodeURIComponent;

// Setzt den Inhalt nur, wenn er sich ändert. Sonst verlieren Knöpfe beim Auffrischen den Fokus und angefangene Klicks
const inhalt = (q, html) => {
  const e = $(q);
  if (e.zuletzt === html) return;
  const fokus = e.contains(document.activeElement) && document.activeElement.id;
  e.innerHTML = e.zuletzt = html;
  if (fokus) document.getElementById(fokus)?.focus({ preventScroll: true });
};

// Merkt sich Einstellungen im Browser. Ohne Speicher (privater Modus) läuft die Seite trotzdem
const mem = {
  get(k, d) {
    try {
      return JSON.parse(localStorage.getItem('oepnv-' + k)) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('oepnv-' + k, JSON.stringify(v));
    } catch {}
  },
};

const hol = async (u, ms = 25e3) => {
  const c = new AbortController(), k = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(u, { signal: c.signal });
    if (!r.ok) throw Error('HTTP ' + r.status);
    return await r.json();
  } finally {
    clearTimeout(k);
  }
};

// Entfernung in km, für Deutschland genau genug
const km = (a, b) => Math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 111.2 * Math.cos(a[0] * Math.PI / 180));

// Nur das jeweils erste Element zu jedem Schlüssel k(x)
const einmal = (L, k) => {
  const da = new Set();
  return L.filter((x) => !da.has(k(x)) && da.add(k(x)));
};

const ART = {
  bahn: ['S-Bahn, Regio', '#2f7d32'],
  tram: ['Tram, U-Bahn', '#c8102e'],
  bus: ['Bus, Fähre', '#7b2d8b'],
  fern: ['Fernzug', '#4a5560'],
};

const gruppe = (m) =>
  /^(SUBURBAN|REGIONAL|RAIL)/.test(m)
    ? 'bahn'
    : /^(TRAM|SUBWAY|METRO|CABLE|AERIAL|FUNICULAR|OTHER)/.test(m)
    ? 'tram'
    : /^(BUS|FERRY)$/.test(m)
    ? 'bus'
    : /^(HIGHSPEED|LONG_DIST|NIGHT)/.test(m)
    ? 'fern'
    : '';

// Räumt Liniennamen auf: ohne Zugnummern und Zusätze in Klammern. Von überlangen Namen bleiben erstes Wort und Nummer
// („EIC 246 Berlin-Warszawa-Express (Ex01)“ wird „EIC 246“, „TGV INOUI 5537“ wird „TGV 5537“)
const linie = (n) => {
  n = String(n || '').replace(/\s*\([^)]*\)$/, '').replace(/^RNV\s*/i, '').replace(/_+$/, '').trim();
  if (n === '?') return '';
  if (n.length <= 12) return n;
  const kurz = n.match(/^([A-Za-z]+)\b\D*?(\d+)/);
  return kurz ? `${kurz[1]} ${kurz[2]}` : n.slice(0, 11).trim() + '…';
};

// Name einer Fahrt. Berg- und Standseilbahnen heißen in den Daten oft wie eine Buslinie (Heidelberg „20“), und die
// Wuppertaler Schwebebahn läuft unter „Sonstiges“ als „60“
const nameVon = (m, x) => {
  const n = linie(x.displayName || x.routeShortName);
  return /^(AERIAL|FUNICULAR)/.test(m) ? 'Bergbahn' : m === 'OTHER' && n === '60' ? 'Schwebebahn' : n;
};

const ziel = (z, n) => {
  z = String(z || '').trim();
  return n && z.toLowerCase().startsWith(n.toLowerCase() + ' ') ? z.slice(n.length + 1) : z;
};

const farbe = (c, g) => /^[0-9a-f]{6}$/i.test(c || '') ? '#' + c : ART[g]?.[1] || '#555';

const hell = (c) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  return r * .299 + g * .587 + b * .114 > 150;
};

const schild = (n, c) =>
  `<span class="l" style="background:${c};color:${hell(c) ? '#111' : '#fff'}">${esc(n || '?')}</span>`;

const uhr = (t) =>
  new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });

// Unterschied in Minuten, „+3“ als farbiger Text. Meldet die Quelle eine Zeit deutlich vor dem Plan, steht „−21“ in Rot da:
// Das ist selten und meist ein Widerspruch in den Daten, kann aber den Anschluss kosten
const zuFrueh = (d) => d <= -2;
const min = (a, b) => Math.round((a - b) / 6e4),
  plus = (d) =>
    d > 0
      ? `<span class="${d >= 10 ? 'ro' : d >= 3 ? 'sp' : 'ok'}">+${d}</span>`
      : zuFrueh(d)
      ? `<span class="ro">−${-d}</span>`
      : '';

// Entpackt eine kodierte Linie (Encoded Polyline) zu [Breite, Länge]
const dek = (s, pr) => {
  const f = 10 ** pr, o = [];
  let i = 0, a = 0, b = 0;
  const z = () => {
    let r = 0, h = 0, c;
    do {
      c = s.charCodeAt(i++) - 63;
      r |= (c & 31) << h;
      h += 5;
    } while (c >= 32);
    return r & 1 ? ~(r >> 1) : r >> 1;
  };
  while (i < s.length) {
    a += z();
    b += z();
    o.push([a / f, b / f]);
  }
  return o;
};
