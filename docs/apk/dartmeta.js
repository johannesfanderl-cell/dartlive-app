/* Gemeinsame Dart-Daten für Training, Profil, Bestenliste und Ehrentafel (ES5) */
(function () {
  var M = window.DartMeta = {};

  // Spiel-Schlüssel: [Name, Wertung (max = höher besser, min = weniger besser, sum = Siege zählen), Einheit]
  M.GAMES = {
    jdc: ['JDC Challenge', 'max', 'Pkt.'], atc: ['Around the Clock', 'min', 'Darts'], bobs: ["Bob's 27", 'max', 'Pkt.'],
    checkout: ['Checkout-Training', 'max', 'Checks'], countup: ['Count Up', 'max', 'Pkt.'], cricket: ['Cricket', 'max', 'MPR'],
    killer: ['Swedish Killer', 'sum', 'Siege'], shanghai: ['Shanghai', 'max', 'Pkt.'], halveit: ['Halve It', 'max', 'Pkt.'],
    bermuda: ['Bermuda', 'max', 'Pkt.'], ladder: ['121-Checkout-Leiter', 'max', 'Check'], doubles: ['Doppel-Training', 'max', '%'],
    scoring: ['Triple-Training', 'max', '%'], bull500: ['Bull 500', 'min', 'Darts'], catch40: ['Catch 40', 'max', 'Pkt.'],
    twodart: ['2-Dart-Finishes', 'max', 'Pkt.'], randcheck: ['Zufalls-Checkouts', 'max', 'Pkt.'], beat: ['Beat the Score', 'sum', 'Siege'],
    flow: ['Darts Flow', 'max', 'Treffer'], gotcha: ['Gotcha', 'sum', 'Siege'], c201: ['201 Challenge', 'max', 'Ziel'], mauer: ['Mauerbrecher', 'max', 'Pkt.'], x01solo: ['X-01 Solo', 'max', 'Ø']
  };
  M.name = function (g) { return M.GAMES[g] ? M.GAMES[g][0] : g; };
  M.mode = function (g) { return M.GAMES[g] ? M.GAMES[g][1] : 'max'; };
  M.better = function (g, a, b) { return M.mode(g) === 'min' ? a < b : a > b; };
  M.fmt = function (g, s) {
    if (s == null || isNaN(s)) return '–';
    if (g === 'cricket') return (Math.round(s * 100) / 100).toFixed(2).replace('.', ',');
    if (g === 'doubles' || g === 'scoring') return (Math.round(s * 10) / 10).toFixed(1).replace('.', ',') + ' %';
    if (Math.round(s) !== s) return (Math.round(s * 10) / 10).toFixed(1).replace('.', ',');
    return String(s);
  };

  /* ---------- Trainingspläne (Vorgabe-Spiele für eigene Vereinspläne) ---------- */
  // o: Optionen [Schlüssel, Bezeichnung, Werte, Standard, Anzeige-Format ({v} = Wert), nur wenn (Schlüssel=Wert)]
  M.PLAN_GAMES = [
    { game: 'jdc', name: 'JDC Challenge', o: [] },
    { game: 'bobs', name: "Bob's 27", o: [] },
    { game: 'countup', name: 'Highscore', o: [['rounds', 'Aufnahmen', [10, 20, 30, 50], 20, '{v} Aufnahmen']] },
    { game: 'ladder', name: '121-Checkout-Leiter', o: [['att', 'Versuche', [10, 20, 30], 20, '{v} Versuche'], ['cd', 'Darts je Zahl', [3, 6, 9], 9, '{v} Darts'], ['lm', 'Nicht geschafft', ['bleibt stehen', '−1 zurück'], 'bleibt stehen', '{v}']] },
    { game: 'randcheck', name: 'Zufalls-Checkouts', o: [['cn', 'Anzahl', [10, 15, 20, 25], 15, '{v} Zahlen'], ['cd', 'Darts je Zahl', [3, 6, 9], 6, '{v} Darts']] },
    { game: 'flow', name: 'Darts Flow', o: [['fr', 'Runden', [10, 12, 15], 10, '{v} Runden']] },
    { game: 'atc', name: 'Around the Clock', o: [['atc', 'Modus', ['Single', 'Double', 'Triple'], 'Single', '{v}'], ['atcn', 'Treffer je Feld', [1, 2, 3], 1, '{v}× je Feld'], ['atcd', 'Richtung', ['Vorwärts', 'Rückwärts'], 'Vorwärts', '{v}']] },
    { game: 'shanghai', name: 'Shanghai', o: [] },
    { game: 'scoring', name: 'Triple-Training (T20/T19/T18)', o: [['tr', 'Aufnahmen je Triple', [10, 15, 20], 10, 'je {v} Aufnahmen']] },
    { game: 'c201', name: '201 Challenge', o: [['c2m', 'Modus', ['Versuche', 'Leben'], 'Versuche', ''], ['c2n', 'Versuche', [10, 20, 30], 10, '{v} Versuche', 'c2m=Versuche'], ['c2l', 'Leben', [3, 5], 5, '{v} Leben', 'c2m=Leben']] }
  ];
  M.planGame = function (g) { for (var i = 0; i < M.PLAN_GAMES.length; i++) if (M.PLAN_GAMES[i].game === g) return M.PLAN_GAMES[i]; return null; };
  M.optActive = function (o, cfg) { if (!o[5]) return true; var kv = o[5].split('='); return String(cfg[kv[0]]) === kv[1]; };
  // Werte eines Schritts mit Standardwerten auffüllen
  M.stepFill = function (st) {
    var pg = M.planGame(st.game), c = {}, i; if (!pg) return null;
    for (i = 0; i < pg.o.length; i++) { var o = pg.o[i], v = st.cfg && st.cfg[o[0]]; c[o[0]] = o[2].indexOf(v) >= 0 ? v : o[3]; }
    return { game: st.game, cfg: c };
  };
  M.stepLabel = function (st) {
    var f = M.stepFill(st); if (!f) return st.game;
    var pg = M.planGame(st.game), parts = [pg.name.replace(/ \(.*\)$/, '')];
    for (var i = 0; i < pg.o.length; i++) { var o = pg.o[i]; if (!M.optActive(o, f.cfg) || !o[4]) continue; var t = o[4].replace('{v}', f.cfg[o[0]]); if (o[0] === 'atcn' && f.cfg.atcn === 1) continue; if (o[0] === 'atcd' && f.cfg.atcd === 'Vorwärts') continue; parts.push(t); }
    return parts.join(' · ');
  };
  // Schritt → Einstellungen für das Training (Darts je Zahl gehören in cdm)
  M.stepCfg = function (st) {
    var f = M.stepFill(st), out = {}; if (!f) return null;
    for (var k in f.cfg) { if (k === 'cd') { out.cdm = {}; out.cdm[st.game] = f.cfg.cd; } else out[k] = f.cfg[k]; }
    if (st.game === 'scoring') out.tset = [20, 19, 18];
    return out;
  };

  /* ---------- Kalender ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  M.dayKey = function (d) { d = new Date(d); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  // ISO-Kalenderwoche: Montag–Sonntag; Woche gehört zum Jahr ihres Donnerstags
  M.week = function (d) {
    d = new Date(d); var day = (d.getDay() + 6) % 7;
    var mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - day), thu = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 3);
    var jan4 = new Date(thu.getFullYear(), 0, 4), mon1 = new Date(jan4.getFullYear(), 0, 4 - (jan4.getDay() + 6) % 7);
    var w = Math.round((mon - mon1) / 604800000) + 1;
    return { y: thu.getFullYear(), w: w, key: thu.getFullYear() + '-W' + pad(w), mon: mon, sun: new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6), month: thu.getMonth(), monthYear: thu.getFullYear() };
  };
  M.MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

  /* ---------- Wochen-Challenge ---------- */
  // Jede Woche ein anderes Spiel mit festen Regeln; nur Spiele über „Challenge spielen“ zählen.
  M.CHALLENGES = [
    { game: 'bobs', label: "Bob's 27", cfg: {} },
    { game: 'countup', label: 'Count Up · 20 Aufnahmen', cfg: { rounds: 20 } },
    { game: 'ladder', label: '121-Checkout-Leiter · 10 Versuche', cfg: { att: 10, lm: '−1 zurück', cdm: { ladder: 9 } } },
    { game: 'atc', label: 'Around the Clock · Single', cfg: { atc: 'Single' } },
    { game: 'doubles', label: 'Doppel-Training · Alle Doppel', cfg: { dbl: 'Alle Doppel' } },
    { game: 'jdc', label: 'JDC Challenge', cfg: {} },
    { game: 'catch40', label: 'Catch 40 · 61–80', cfg: { c40: 20, cdm: { catch40: 6 } } },
    { game: 'halveit', label: 'Halve It', cfg: {} },
    { game: 'flow', label: 'Darts Flow · 10 Runden', cfg: { fr: 10 } },
    { game: 'shanghai', label: 'Shanghai', cfg: {} }
  ];
  var BASE = new Date(2026, 0, 5); // Montag KW 2/2026
  M.challenge = function (d) {
    var wk = M.week(d || new Date()), n = Math.round((wk.mon - BASE) / 604800000);
    var c = M.CHALLENGES[((n % M.CHALLENGES.length) + M.CHALLENGES.length) % M.CHALLENGES.length];
    return { game: c.game, label: c.label, cfg: c.cfg, week: wk };
  };
  // Bestes Ergebnis je Spieler in einer Challenge-Woche
  // Gast 1 – Gast 4: wechselnde Personen, darum nicht in Ranglisten und Statistiken
  M.isGuest = function (n) { return /^gast \d+$/i.test(String(n || '').replace(/^\s+|\s+$/g, '')); };
  M.challengeTable = function (results, key) {
    var per = {}, game = null, k, arr = [];
    for (k = 0; k < results.length; k++) {
      var r = results[k]; if (r.ch !== key || M.isGuest(r.name)) continue;
      game = r.game;
      var id = r.name.toLowerCase(), e = per[id];
      if (!e) e = per[id] = { name: r.name, best: r.score, tries: 0 };
      e.tries++;
      if (M.better(r.game, r.score, e.best)) e.best = r.score;
    }
    for (k in per) arr.push(per[k]);
    arr.sort(function (a, b) { return M.mode(game) === 'min' ? a.best - b.best : b.best - a.best; });
    return { game: game, list: arr };
  };
  M.POINTS = [10, 8, 6, 5, 4, 3, 2];
  // Monatswertung: Punkte aus allen Challenge-Wochen, deren Donnerstag im Monat liegt
  M.challengeMonth = function (results, y, m) {
    var weeks = {}, k, tot = {}, arr = [];
    for (k = 0; k < results.length; k++) {
      var r = results[k]; if (!r.ch) continue;
      var wk = M.week(r.date); if (wk.monthYear !== y || wk.month !== m || wk.key !== r.ch) continue;
      weeks[r.ch] = 1;
    }
    for (var key in weeks) {
      var t = M.challengeTable(results, key).list;
      for (var i = 0; i < t.length; i++) {
        var id = t[i].name.toLowerCase(), e = tot[id] || (tot[id] = { name: t[i].name, pts: 0, wins: 0, weeks: 0 });
        e.pts += i < M.POINTS.length ? M.POINTS[i] : 1; e.weeks++; if (i === 0) e.wins++;
      }
    }
    for (k in tot) arr.push(tot[k]);
    arr.sort(function (a, b) { return b.pts - a.pts || b.wins - a.wins; });
    return arr;
  };

  /* ---------- Trainingsbeteiligung ---------- */
  // Ein Trainingstag = ein Tag, an dem jemand ein Spiel am Tablet beendet oder ein Training gespielt hat
  function namesOf(m, p) { return m.doubles ? String(p.name).split(/\s*[\/&+]\s*/) : [p.name]; }
  /* Monatssieger: höchstes Finish und meiste 180er je Monat (X01-Einzelspiele, ohne Gäste).
     Bei Gleichstand sind alle Sieger. Ergebnis neueste Monate zuerst: [{ y, m, key, cur, fin: { v, names }, c180: { v, names } }] */
  M.MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  M.monthWinners = function (matches) {
    var per = {}, now = new Date(), cur = now.getFullYear() * 12 + now.getMonth(), k, i;
    for (k = 0; k < (matches || []).length; k++) {
      var m = matches[k]; if (m.doubles || !m.players) continue;
      var d = new Date(m.date), mk = d.getFullYear() * 12 + d.getMonth();
      var e = per[mk] || (per[mk] = { y: d.getFullYear(), m: d.getMonth(), key: mk, cur: mk === cur, hf: {}, c: {} });
      for (i = 0; i < m.players.length; i++) {
        var p = m.players[i], n = String(p.name || ''), nk = n.toLowerCase();
        if (!n || M.isGuest(n)) continue;
        if (p.hf && (!e.hf[nk] || p.hf > e.hf[nk].v)) e.hf[nk] = { name: n, v: p.hf };
        if (p.c180) { if (!e.c[nk]) e.c[nk] = { name: n, v: 0 }; e.c[nk].v += p.c180; }
      }
    }
    function top(map) {
      var best = 0, names = [], x;
      for (x in map) if (map[x].v > best) best = map[x].v;
      for (x in map) if (map[x].v === best && best > 0) names.push(map[x].name);
      names.sort(function (a, b) { return a.localeCompare(b, 'de'); });
      return best ? { v: best, names: names } : null;
    }
    var out = [];
    for (k in per) { var e2 = per[k]; out.push({ y: e2.y, m: e2.m, key: e2.key, cur: e2.cur, fin: top(e2.hf), c180: top(e2.c) }); }
    out.sort(function (a, b) { return b.key - a.key; });
    return out;
  };
  // Wie oft war ein Spieler Monatssieger (nur abgeschlossene Monate)?
  M.monthTitles = function (matches, name, year) {
    var r = { fin: 0, c180: 0, list: [] }, W = M.monthWinners(matches), lc = String(name).toLowerCase(), i;
    function has(x) { if (!x) return false; for (var j = 0; j < x.names.length; j++) if (x.names[j].toLowerCase() === lc) return true; return false; }
    for (i = 0; i < W.length; i++) {
      if (W[i].cur || (year && W[i].y !== year)) continue;
      if (has(W[i].fin)) { r.fin++; r.list.push('Finish ' + M.MONTHS[W[i].m] + ' ' + W[i].y + ' (' + W[i].fin.v + ')'); }
      if (has(W[i].c180)) { r.c180++; r.list.push('180er ' + M.MONTHS[W[i].m] + ' ' + W[i].y + ' (' + W[i].c180.v + ')'); }
    }
    return r;
  };
  M.attendance = function (matches, results, year) {
    var per = {}, k, i;
    function add(name, date) {
      name = String(name || '').replace(/^\s+|\s+$/g, ''); if (!name || M.isGuest(name)) return;
      var d = new Date(date); if (year && d.getFullYear() !== year) return;
      var id = name.toLowerCase(), e = per[id] || (per[id] = { name: name, days: {}, n: 0, last: null, months: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] });
      var dk = M.dayKey(d);
      if (!e.days[dk]) { e.days[dk] = 1; e.n++; e.months[d.getMonth()]++; }
      if (!e.last || d > e.last) e.last = d;
    }
    for (k = 0; k < (matches || []).length; k++) {
      var m = matches[k]; if (!m.players) continue;
      for (i = 0; i < m.players.length; i++) { var ns = namesOf(m, m.players[i]); for (var j = 0; j < ns.length; j++) add(ns[j], m.date); }
    }
    for (k = 0; k < (results || []).length; k++) add(results[k].name, results[k].date);
    var arr = []; for (k in per) arr.push(per[k]);
    arr.sort(function (a, b) { return b.n - a.n || (b.last - a.last); });
    return arr;
  };
})();
