// Störungen
let meld = null, mF = '', mT = 0, mAlle = false;
const REGION = /^(SEV )?(S(?!4[12]$)\d+|\d{1,2}|NL\d*|[156]\d\d|ALT.*)$/;

const klar = (h) =>
  new DOMParser().parseFromString(
    String(h || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<(br|\/p|\/li|\/div|\/tr)[^>]*>/gi, '\n'),
    'text/html',
  ).body.textContent.replace(/[\t\u00a0 ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim();

async function stoerungen() {
  try {
    const j = await hol(KVV);
    meld = (j.infos?.current || []).map((m) => {
      const l = m.infoLinks?.[0] || {},
        V = (m.timestamps?.validity || []).map((v) => ({
          von: Date.parse(v.from) || 0,
          bis: v.isOpenEnd ? 0 : Date.parse(v.to) || 0,
        })),
        G = V.filter((v) => !v.bis || v.bis > Date.now()).sort((a, b) => a.von - b.von);
      return {
        id: String(m.id || l.subtitle || l.title || ''),
        alt: V.length > 0 && !G.length,
        mehr: G.length > 1,
        ...(G[0] || { von: 0, bis: 0 }),
        t: klar(l.subtitle || l.urlText || l.title),
        x: klar(l.htmlText || l.content),
        L: [...new Set((m.affected?.lines || []).map((q) => String(q.number || q.name || '').trim()).filter(Boolean))],
        neu: Date.parse(m.timestamps?.creation) || 0,
      };
    }).filter((m) => m.t && !m.alt).sort((a, b) => b.neu - a.neu);
    mF = '';
    mT = Date.now();
  } catch {
    mF = 'Die Meldungen des KVV sind gerade nicht abrufbar.';
  }
  stZeigen();
}

const dat = (t) =>
  new Date(t).toLocaleDateString('de-DE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Europe/Berlin',
  });

function zeitraum(m) {
  const n = Date.now(), kuenftig = m.von > n;
  return [
    [kuenftig ? 'ab ' + dat(m.von) : '', m.bis ? 'bis ' + dat(m.bis) : kuenftig ? '' : 'bis auf Weiteres'].filter(
      Boolean,
    )
      .join(' '),
    m.mehr ? 'danach weitere Zeiträume' : '',
    m.neu ? 'gemeldet ' + dat(m.neu) : '',
    m.neu && n - m.neu < 1728e5 ? uhr(m.neu) + ' Uhr' : '',
  ].filter(Boolean).join(', ');
}

function meldung(m, offen) {
  const linien = m.L.slice(0, 8).map((l) => `<span class="l">${esc(l)}</span>`).join('');
  return [
    `<details data-m="${esc(m.id)}"${offen ? ' open' : ''}>`,
    `<summary>${linien}<span class="t">${esc(m.t)}</span><small>${zeitraum(m)}</small></summary>`,
    `<p>${esc(m.x)}</p></details>`,
  ].join('');
}

const link = (url, text) => `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;

const ANDERE =
  '<p class="leer">Für Heidelberg, Mannheim und den Rhein-Neckar-Kreis lassen sich die Meldungen hier nicht ' +
  `einbinden. Sie stehen bei ${link('https://www.vrn.de/', 'VRN')} und ${link('https://www.rnv-online.de/', 'rnv')}, ` +
  `für Züge bei ${link('https://www.bahn.de/', 'bahn.de')}.</p>`;

function stZeigen() {
  const leer = (text) => `<p class="leer">${text}</p>`;
  // Aufgeklappte Meldungen bleiben beim Auffrischen offen
  const auf = new Set([...document.querySelectorAll('#st details[open]')].map((d) => d.dataset.m));
  const region = (meld || []).filter((m) => !m.L.length || m.L.length <= 25 && m.L.some((l) => REGION.test(l)));
  const teile = [mF && leer(mF)];
  if (meld) {
    const weitere = meld.length - region.length;
    teile.push(leer('Karlsruher Verkehrsverbund, neueste zuerst'));
    teile.push(
      (mAlle ? meld : region).map((m) => meldung(m, auf.has(m.id))).join('') || leer('Zurzeit keine Meldung.'),
    );
    if (weitere) {
      const text = mAlle ? 'Nur Region zeigen' : `Weitere KVV-Meldungen zeigen (${weitere})`;
      teile.push(leer(`<button class="kn" id="mehr" type="button">${text}</button>`));
    }
  } else if (!mF) teile.push(leer('Meldungen werden geladen'));
  $('#tabs [data-t=st]').textContent = 'Störungen' + (meld ? ` (${region.length})` : '');
  $('#st').innerHTML = teile.join('') + ANDERE;
}

$('#st').addEventListener('click', (e) => {
  if (e.target.id === 'mehr') {
    mAlle = !mAlle;
    stZeigen();
  }
});
