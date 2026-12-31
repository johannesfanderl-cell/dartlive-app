'use strict';
// Excel-Auswertung aus den gespeicherten Daten (gleicher Inhalt wie eine Sicherung).
// Auch von Hand nutzbar:  node export.js sicherung.json auswertung.xlsx
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const xlsx = require('./xlsx');

// Spielnamen und Wertungsart aus dartmeta.js (dieselbe Datei wie in den Seiten)
let META = null;
function meta() {
  if (META) return META;
  try {
    const box = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'public', 'dartmeta.js'), 'utf8'), box);
    META = box.window.DartMeta || null;
  } catch (e) { META = null; }
  return META;
}
function gameName(g) { const M = meta(); return M && M.GAMES && M.GAMES[g] ? M.GAMES[g][0] : g; }
function gameMode(g) { const M = meta(); return M && M.GAMES && M.GAMES[g] ? M.GAMES[g][1] : 'max'; }

function r1(v) { return Math.round(v * 10) / 10; }
function avg(sum, darts) { return darts > 0 ? r1(sum / darts * 3) : null; }
function dayKey(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function dayStart(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
// ISO-Kalenderwoche (Montag bis Sonntag)
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())), wd = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - wd);
  const y = t.getUTCFullYear(), w = Math.ceil(((t - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() || 7) + 1);
  return { key: y + '-KW' + ('0' + w).slice(-2), y: y, w: w, mon: mon, sun: new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6) };
}
// Punktbereiche der Scoring-Analyse (volle Aufnahmen ohne Checkout und ohne Überworfen)
const BANDS = [[0, 40], [41, 60], [61, 80], [81, 100], [101, 140], [141, 180]];
function bandIdx(v) { for (let i = 0; i < BANDS.length; i++) if (v >= BANDS[i][0] && v <= BANDS[i][1]) return i; return -1; }
function pct(a, b) { return b > 0 ? { v: r1(a / b * 100), s: 'f1' } : null; }
const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

function H(list) { return list.map(function (t) { return { v: t, s: 'h' }; }); }

function build(data) {
  const matches = (data.matches || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  const results = (data.results || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  const disp = {}; // Schreibweise des Namens (erste Schreibweise gewinnt)
  function key(n) { const k = String(n || '').trim().toLowerCase(); if (k && !disp[k]) disp[k] = String(n).trim(); return k; }

  // --- Einzelne Spieler-Einträge aus den Spielen am Tablet ---
  const rows = []; // ein Eintrag je Spieler und Spiel
  matches.forEach(function (m) {
    if (!m.players || m.players.length !== 2) return;
    const d = new Date(m.date), kind = m.doubles ? 'Doppel' : (m.tmatch ? 'Turnier' : (m.league ? 'Liga' : 'Freies Spiel'));
    m.players.forEach(function (p, i) {
      const o = m.players[1 - i];
      rows.push({ m: m, d: d, kind: kind, k: m.doubles ? null : key(p.name), name: p.name, opp: o.name, p: p, o: o, won: m.winner === i });
    });
  });
  const isGuest = function (n) { return /^gast \d+$/i.test(String(n || '').trim()); };
  const single = rows.filter(function (r) { return r.k && r.p.darts > 0 && !isGuest(r.name); }); // Gäste zählen nicht zum Average
  // Vor- und Nachname zum Spitznamen
  const full = {}; ((data.live && data.live.people) || []).forEach(function (x) { if (x && x.nick) full[String(x.nick).toLowerCase()] = x; });

  // --- Aufsummieren nach Zeitraum ---
  function group(fn) {
    const g = {}, order = [];
    single.forEach(function (r) {
      const per = fn(r.d), id = r.k + '|' + per.key;
      let e = g[id];
      if (!e) { e = g[id] = { k: r.k, per: per, n: 0, won: 0, sum: 0, darts: 0, f9s: 0, f9n: 0, c100: 0, c140: 0, c180: 0, hf: 0, bl: 0, legs: 0, dd: 0, dco: 0 }; order.push(id); }
      add(e, r);
    });
    return order.map(function (id) { return g[id]; }).sort(function (a, b) { return a.per.sort < b.per.sort ? -1 : (a.per.sort > b.per.sort ? 1 : disp[a.k].localeCompare(disp[b.k], 'de')); });
  }
  function add(e, r) {
    const p = r.p;
    e.n++; if (r.won) e.won++; e.sum += p.sum || 0; e.darts += p.darts || 0; e.f9s += p.f9s || 0; e.f9n += p.f9n || 0;
    e.c100 += p.c100 || 0; e.c140 += p.c140 || 0; e.c180 += p.c180 || 0; e.legs += p.legs || 0;
    if ((p.hf || 0) > e.hf) e.hf = p.hf;
    if (p.bl && (!e.bl || p.bl < e.bl)) e.bl = p.bl;
    if (p.dq) { e.dd = (e.dd || 0) + (p.dd || 0); e.dco = (e.dco || 0) + (p.dco || 0); }
  }
  function f9(e) { return e.f9n > 0 ? r1(e.f9s / e.f9n) : null; }

  const sheets = [];

  // 1) Übersicht je Spieler
  const tot = {};
  single.forEach(function (r) { const e = tot[r.k] || (tot[r.k] = { n: 0, won: 0, sum: 0, darts: 0, f9s: 0, f9n: 0, c100: 0, c140: 0, c180: 0, hf: 0, bl: 0, legs: 0, dd: 0, dco: 0, first: r.d, last: r.d }); add(e, r); e.last = r.d; });
  const tcount = {};
  results.forEach(function (r) { const k = key(r.name); if (k && !isGuest(r.name)) tcount[k] = (tcount[k] || 0) + 1; });
  const allK = Object.keys(disp).filter(function (k) { return tot[k] || tcount[k]; }).sort(function (a, b) {
    const x = tot[a] ? avg(tot[a].sum, tot[a].darts) : -1, y = tot[b] ? avg(tot[b].sum, tot[b].darts) : -1;
    return (y || 0) - (x || 0) || disp[a].localeCompare(disp[b], 'de');
  });
  const ov = [H(['Spieler', 'Vorname', 'Nachname', 'X-01-Spiele', 'Siege', 'Niederlagen', 'Sieg-%', 'Niederlagen-%', 'Legs gewonnen', 'Darts', '3-Dart-Ø', 'First 9 Ø', '100+', '140+', '180', 'High Finish', 'Bestes Leg (Darts)',
    'Darts aufs Doppel', 'Checkouts (erfasst)', 'Checkout-Quote %', 'Trainingsspiele', 'Spiele gesamt (Training + X-01)', 'Erstes Spiel', 'Letztes Spiel'])];
  allK.forEach(function (k) {
    const e = tot[k];
    const pp = full[k] || {};
    ov.push([{ v: disp[k], s: 'b' }, pp.first || null, pp.last || null, e ? e.n : 0, e ? e.won : 0, e ? e.n - e.won : 0, e ? pct(e.won, e.n) : null, e ? pct(e.n - e.won, e.n) : null, e ? e.legs : 0, e ? e.darts : 0,
      e ? { v: avg(e.sum, e.darts), s: 'f1' } : null, e ? { v: f9(e), s: 'f1' } : null, e ? e.c100 : 0, e ? e.c140 : 0, e ? e.c180 : 0, e && e.hf ? e.hf : null, e && e.bl ? e.bl : null,
      e && e.dd ? e.dd : null, e && e.dd ? e.dco : null, e ? pct(e.dco, e.dd) : null,
      tcount[k] || 0, (tcount[k] || 0) + (e ? e.n : 0), e ? { v: dayStart(e.first), s: 'd' } : null, e ? { v: dayStart(e.last), s: 'd' } : null]);
  });
  sheets.push({ name: 'Übersicht', cols: [22, 14, 16, 11, 8, 12, 8, 14, 14, 9, 10, 10, 7, 7, 7, 11, 17, 17, 18, 17, 15, 28, 14, 14], rows: ov });

  // 2–4) Average pro Tag, Woche, Monat
  function perSheet(name, label, fn, extra) {
    const rs = [H(['Spieler', label].concat(extra.head).concat(['Spiele', 'Siege', 'Niederlagen', 'Darts', 'Punkte', '3-Dart-Ø', 'First 9 Ø', '100+', '140+', '180', 'High Finish', 'Bestes Leg', 'Checkout-Quote %']))];
    group(fn).forEach(function (e) {
      rs.push([disp[e.k], e.per.cell].concat(extra.cells(e.per)).concat([e.n, e.won, e.n - e.won, e.darts, e.sum, { v: avg(e.sum, e.darts), s: 'f1' }, { v: f9(e), s: 'f1' }, e.c100, e.c140, e.c180, e.hf || null, e.bl || null, pct(e.dco, e.dd)]));
    });
    sheets.push({ name: name, cols: [22, 14].concat(extra.head.map(function () { return 12; })).concat([8, 8, 12, 8, 9, 10, 10, 7, 7, 7, 11, 11, 17]), rows: rs });
  }
  perSheet('Ø pro Tag', 'Datum', function (d) { return { key: dayKey(d), sort: dayKey(d), cell: { v: dayStart(d), s: 'd' } }; }, { head: [], cells: function () { return []; } });
  perSheet('Ø pro Woche', 'Woche', function (d) { const w = isoWeek(d); return { key: w.key, sort: w.key, cell: 'KW ' + w.w + ' / ' + w.y, mon: w.mon, sun: w.sun }; },
    { head: ['Von', 'Bis'], cells: function (p) { return [{ v: p.mon, s: 'd' }, { v: p.sun, s: 'd' }]; } });
  perSheet('Ø pro Monat', 'Monat', function (d) { const k = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); return { key: k, sort: k, cell: MON[d.getMonth()] + ' ' + d.getFullYear() }; }, { head: [], cells: function () { return []; } });
  perSheet('Ø pro Jahr', 'Jahr', function (d) { const k = String(d.getFullYear()); return { key: k, sort: k, cell: d.getFullYear() }; }, { head: [], cells: function () { return []; } });

  // 5) Alle Spiele am Tablet
  function modeOf(m) { return (m.start || '') + (m.doubleOut === false ? ' SO' : ' DO') + (m.setsToWin ? ' · FT' + m.setsToWin + ' Sets à FT' + m.legsToWin + ' Legs' : (m.legsToWin ? ' · FT' + m.legsToWin : '')); }
  function dateCols(d) { const w = isoWeek(d); return [w.w, MON[d.getMonth()], d.getFullYear()]; }
  const sp = [H(['Datum', 'KW', 'Monat', 'Jahr', 'Scheibe', 'Art', 'Modus', 'Spieler', 'Gegner', 'Sets', 'Sets Gegner', 'Legs', 'Legs Gegner', 'Gewonnen', 'Darts', 'Punkte', '3-Dart-Ø', 'First 9 Ø', '100+', '140+', '180', 'High Finish', 'Bestes Leg', 'Darts aufs Doppel', 'Checkouts', 'Checkout-Quote %', 'Turnierrunde'])];
  rows.forEach(function (r) {
    const m = r.m, p = r.p;
    sp.push([{ v: r.d, s: 'd' }].concat(dateCols(r.d)).concat([m.board || null, r.kind, modeOf(m), r.name, r.opp,
      m.setsToWin ? p.sets || 0 : null, m.setsToWin ? r.o.sets || 0 : null, p.legs || 0, r.o.legs || 0, r.won ? 'Ja' : 'Nein', p.darts || 0, p.sum || 0, { v: avg(p.sum || 0, p.darts || 0), s: 'f1' }, { v: p.f9n ? r1(p.f9s / p.f9n) : null, s: 'f1' },
      p.c100 || 0, p.c140 || 0, p.c180 || 0, p.hf || null, p.bl || null, p.dq ? p.dd || 0 : null, p.dq ? p.dco || 0 : null, p.dq ? pct(p.dco || 0, p.dd || 0) : null, m.tlabel || null]));
  });
  sheets.push({ name: 'Spiele', cols: [17, 6, 11, 7, 8, 12, 15, 20, 20, 6, 11, 6, 11, 10, 7, 8, 9, 10, 6, 6, 6, 11, 11, 17, 10, 17, 20], rows: sp });

  // X-01-Spiele je Variante (Startpunkte, Double/Single Out, First to, Art)
  const xv = {};
  single.forEach(function (r) {
    const id = r.k + '|' + r.m.start + '|' + (r.m.doubleOut === false ? 'SO' : 'DO') + '|' + (r.m.legsToWin || '') + '|' + (r.m.setsToWin || '') + '|' + r.kind;
    const e = xv[id] || (xv[id] = { k: r.k, start: r.m.start, out: r.m.doubleOut === false ? 'Single Out' : 'Double Out', ft: r.m.legsToWin || null, sets: r.m.setsToWin || null, kind: r.kind, n: 0, won: 0, sum: 0, darts: 0 });
    e.n++; if (r.won) e.won++; e.sum += r.p.sum || 0; e.darts += r.p.darts || 0;
  });
  const xvl = [H(['Spieler', 'Startpunkte', 'Out', 'First to (Legs)', 'First to (Sets)', 'Art', 'Anzahl', 'Siege', 'Niederlagen', 'Sieg-%', '3-Dart-Ø'])];
  Object.keys(xv).map(function (id) { return xv[id]; }).sort(function (a, b) { return disp[a.k].localeCompare(disp[b.k], 'de') || (a.start - b.start) || ((a.ft || 0) - (b.ft || 0)); }).forEach(function (e) {
    xvl.push([disp[e.k], e.start || null, e.out, e.ft, e.sets, e.kind, e.n, e.won, e.n - e.won, pct(e.won, e.n), { v: avg(e.sum, e.darts), s: 'f1' }]);
  });
  sheets.push({ name: 'X-01 je Variante', cols: [22, 12, 12, 15, 15, 14, 8, 8, 12, 8, 10], rows: xvl });

  // Beste Legs: Darts je gewonnenem Leg, Top 10 je Spieler (ältere Spiele: nur das beste Leg des Spiels)
  const legs = {};
  single.forEach(function (r) {
    const list = Array.isArray(r.p.lg) && r.p.lg.length ? r.p.lg : (r.p.bl ? [r.p.bl] : []);
    list.forEach(function (n) { (legs[r.k] = legs[r.k] || []).push({ n: n, d: r.d, opp: r.opp, mode: modeOf(r.m) }); });
  });
  const bl = [H(['Spieler', 'Platz', 'Darts', 'Datum', 'Gegner', 'Modus'])];
  Object.keys(legs).sort(function (a, b) { return disp[a].localeCompare(disp[b], 'de'); }).forEach(function (k) {
    legs[k].sort(function (a, b) { return a.n - b.n || (a.d - b.d); }).slice(0, 10).forEach(function (x, i) { bl.push([disp[k], i + 1, x.n, { v: dayStart(x.d), s: 'd' }, x.opp, x.mode]); });
  });
  sheets.push({ name: 'Beste Legs (Top 10)', cols: [22, 7, 7, 12, 20, 15], rows: bl });

  // Scoring-Analyse: volle Aufnahmen nach Punktbereich (Anzahl und %)
  const sc = {};
  single.forEach(function (r) {
    if (!Array.isArray(r.p.vs)) return;
    const e = sc[r.k] || (sc[r.k] = { n: 0, b: [0, 0, 0, 0, 0, 0] });
    r.p.vs.forEach(function (v) { const i = bandIdx(v); if (i >= 0) { e.b[i]++; e.n++; } });
  });
  const sch = ['Spieler', 'Aufnahmen'];
  BANDS.forEach(function (b) { sch.push(b[0] + '–' + b[1]); sch.push(b[0] + '–' + b[1] + ' %'); });
  const scl = [H(sch)];
  Object.keys(sc).sort(function (a, b) { return disp[a].localeCompare(disp[b], 'de'); }).forEach(function (k) {
    const e = sc[k], row = [disp[k], e.n];
    e.b.forEach(function (c) { row.push(c); row.push(pct(c, e.n)); });
    scl.push(row);
  });
  sheets.push({ name: 'Scoring-Analyse', cols: [22, 11, 8, 9, 8, 9, 8, 9, 9, 10, 10, 11, 10, 11], rows: scl });

  // Doppelquote je Doppel (1–20 und Bull)
  const dq = {};
  single.forEach(function (r) {
    if (!r.p.dq || !r.p.db) return;
    Object.keys(r.p.db).forEach(function (d) {
      const x = r.p.db[d], id = r.k + '|' + d, e = dq[id] || (dq[id] = { k: r.k, d: +d, att: 0, hit: 0 });
      e.att += x[0] || 0; e.hit += x[1] || 0;
    });
  });
  const dql = [H(['Spieler', 'Doppel', 'Darts aufs Doppel', 'Treffer', 'Trefferquote %'])];
  Object.keys(dq).map(function (id) { return dq[id]; }).sort(function (a, b) { return disp[a.k].localeCompare(disp[b.k], 'de') || a.d - b.d; }).forEach(function (e) {
    dql.push([disp[e.k], e.d === 25 ? 'Bull' : 'D' + e.d, e.att, e.hit, pct(e.hit, e.att)]);
  });
  sheets.push({ name: 'Doppelquote', cols: [22, 9, 17, 9, 15], rows: dql });

  // Monatssieger: Finish des Monats und 180er des Monats (bei Gleichstand alle)
  const mw = {}, nowD = new Date(), curKey = nowD.getFullYear() * 12 + nowD.getMonth();
  single.forEach(function (r) {
    const mk = r.d.getFullYear() * 12 + r.d.getMonth(), e = mw[mk] || (mw[mk] = { y: r.d.getFullYear(), m: r.d.getMonth(), hf: {}, c: {} });
    if (r.p.hf && (!e.hf[r.k] || r.p.hf > e.hf[r.k])) e.hf[r.k] = r.p.hf;
    if (r.p.c180) e.c[r.k] = (e.c[r.k] || 0) + r.p.c180;
  });
  function topOf(map) {
    let best = 0; Object.keys(map).forEach(function (k) { if (map[k] > best) best = map[k]; });
    return best ? { v: best, names: Object.keys(map).filter(function (k) { return map[k] === best; }).map(function (k) { return disp[k]; }).sort(function (a, b) { return a.localeCompare(b, 'de'); }) } : null;
  }
  const mwl = [H(['Jahr', 'Monat', 'Finish des Monats', 'Spieler (Finish)', '180er des Monats', 'Spieler (180er)', 'Status'])];
  Object.keys(mw).map(Number).sort(function (a, b) { return b - a; }).forEach(function (k) {
    const e = mw[k], f = topOf(e.hf), c = topOf(e.c);
    mwl.push([e.y, MON[e.m], f ? f.v : null, f ? f.names.join(', ') : null, c ? c.v : null, c ? c.names.join(', ') : null, k === curKey ? 'läuft noch' : 'abgeschlossen']);
  });
  sheets.push({ name: 'Monatssieger', cols: [7, 11, 17, 30, 16, 30, 14], rows: mwl });

  // 6) Training: jedes Ergebnis
  const tr = [H(['Datum', 'KW', 'Monat', 'Jahr', 'Spieler', 'Spiel', 'Variante', 'Ergebnis', 'Details', 'Wochen-Challenge', 'Training des Tages'])];
  results.forEach(function (r) {
    key(r.name);
    const d = new Date(r.date);
    tr.push([{ v: d, s: 'd' }].concat(dateCols(d)).concat([r.name, gameName(r.game), r.variant || null, r.score, r.detail || null, r.ch || null, r.plan || null]));
  });
  sheets.push({ name: 'Training', cols: [17, 6, 11, 7, 20, 22, 26, 10, 45, 16, 17], rows: tr });

  // 7) Training je Spieler und Spiel: Anzahl, Bestwert, Durchschnitt, Ø im laufenden Monat
  const tg = {}, now = new Date(), mk = now.getFullYear() * 12 + now.getMonth();
  results.forEach(function (r) {
    const k = key(r.name); if (!k || isGuest(r.name)) return;
    const id = k + '|' + r.game + '|' + (r.variant || ''), mode = gameMode(r.game), d = new Date(r.date);
    const e = tg[id] || (tg[id] = { k: k, game: r.game, variant: r.variant || '', mode: mode, n: 0, sum: 0, best: null, mn: 0, msum: 0, last: d });
    e.n++; e.sum += r.score; e.last = d;
    if (d.getFullYear() * 12 + d.getMonth() === mk) { e.mn++; e.msum += r.score; }
    if (e.best === null || (mode === 'min' ? r.score < e.best : r.score > e.best)) e.best = r.score;
  });
  const tgl = [H(['Spieler', 'Spiel', 'Variante', 'Anzahl', 'Bestwert', 'Ø gesamt', 'Anzahl ' + MON[now.getMonth()], 'Ø ' + MON[now.getMonth()], 'Zuletzt', 'Wertung'])];
  Object.keys(tg).map(function (id) { return tg[id]; }).sort(function (a, b) { return disp[a.k].localeCompare(disp[b.k], 'de') || gameName(a.game).localeCompare(gameName(b.game), 'de'); }).forEach(function (e) {
    const sum = e.mode === 'sum';
    tgl.push([disp[e.k], gameName(e.game), e.variant || null, e.n, sum ? null : e.best, sum ? null : { v: r1(e.sum / e.n), s: 'f1' }, e.mn, sum || !e.mn ? null : { v: r1(e.msum / e.mn), s: 'f1' },
      { v: dayStart(e.last), s: 'd' }, sum ? 'Siege: ' + e.sum : (e.mode === 'min' ? 'weniger ist besser' : 'mehr ist besser')]);
  });
  sheets.push({ name: 'Training je Spiel', cols: [20, 22, 26, 8, 10, 10, 16, 14, 12, 18], rows: tgl });

  // 8) Turniere (Archiv)
  const ar = (data.extra && data.extra.archiv && data.extra.archiv.list) || [];
  if (ar.length) {
    const tu = [H(['Turnier', 'Beendet', 'Sieger', '2. Platz', '3. Platz', 'Spieler', 'Spiele'])];
    ar.forEach(function (e) {
      const p = e.podium || {};
      tu.push([e.name, e.finished ? { v: new Date(e.finished), s: 'd' } : null, p.first || e.champion || null, p.second || null, (p.third || []).join(', ') || null,
        (e.players || []).length || null, (e.matches || []).filter(function (m) { return m.status === 'done' && !m.bye; }).length || null]);
    });
    sheets.push({ name: 'Turniere', cols: [30, 17, 20, 20, 26, 9, 9], rows: tu });
  }

  // 9) Erklärung
  sheets.push({ name: 'Info', freeze: false, cols: [24, 90], rows: [
    [{ v: 'Dart Live – Auswertung', s: 'b' }, 'TV Riedenburg · Dartabteilung'],
    ['Erstellt', { v: new Date(), s: 'd' }],
    ['3-Dart-Ø', 'Punkte ÷ Darts × 3 – nur Spiele, die am Tablet gezählt wurden (freie Spiele, Turnier, Liga). Doppel und Gäste (Gast 1–4) zählen nicht zum Spieler-Average.'],
    ['First 9 Ø', 'Durchschnitt der ersten drei Aufnahmen je Leg (pro Aufnahme = 3 Darts).'],
    ['Woche', 'Kalenderwoche nach ISO (Montag bis Sonntag).'],
    ['Checkout-Quote', 'Checkouts ÷ Darts aufs Doppel. Wird erfasst, wenn am Tablet „Doppelquote: Erfassen“ eingestellt ist (ab dem Update vom 30.12.2026). Das Tablet fragt nach Aufnahmen, bei denen ein Doppel möglich war, wie viele Darts aufs Doppel gingen.'],
    ['Doppelquote', 'Je Doppel: Darts, die geworfen wurden, während man direkt auf diesem Doppel stand (z. B. Rest 32 = D16, Rest 50 = Bull), und Treffer = Checkouts mit diesem Doppel.'],
    ['Scoring-Analyse', 'Alle vollen Aufnahmen (3 Darts) nach Punktbereich – ohne die Checkout-Aufnahme und ohne Überworfen. Erfasst ab dem Update vom 30.12.2026.'],
    ['Beste Legs', 'Darts je gewonnenem Leg, die 10 besten je Spieler. Bei Spielen vor dem 30.12.2026 ist nur das beste Leg des Spiels bekannt.'],
    ['Monatssieger', 'Höchstes Finish und meiste 180er je Monat (X-01-Einzelspiele, ohne Gäste). Bei Gleichstand stehen alle Spieler drin. Der laufende Monat ist als „läuft noch“ markiert.'],
    ['X-01 je Variante', 'Anzahl der Spiele je Startpunkte (170/301/501), Double/Single Out, First to und Art (frei, Turnier, Liga).'],
    ['Training', 'Alle gespeicherten Trainingsergebnisse. Die Einheit hängt vom Spiel ab (Punkte, Darts, Treffer …).'],
    ['Filtern', 'In jeder Tabelle ist ein Filter in der Kopfzeile eingerichtet, z. B. nach Spieler.']
  ] });

  return xlsx.build(sheets);
}

module.exports = { build: build };

// Aufruf von Hand: node export.js sicherung.json [ausgabe.xlsx]
if (require.main === module) {
  const src = process.argv[2];
  if (!src) { console.log('Aufruf: node export.js sicherung.json [auswertung.xlsx]'); process.exit(1); }
  const out = process.argv[3] || 'dartlive-auswertung.xlsx';
  fs.writeFileSync(out, build(JSON.parse(fs.readFileSync(src, 'utf8'))));
  console.log('Geschrieben: ' + out);
}
