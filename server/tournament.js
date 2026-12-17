// Turnierlogik für Dart Live: Gruppenphase + K.-o.-Runde, reines K.-o.-Turnier, Doppel-K.-o., Jeder gegen jeden
'use strict';

const GROUP_NAMES = ['A', 'B', 'C', 'D', 'E', 'F'];
const KO_NAMES = { 32: 'Sechzehntelfinale', 16: 'Achtelfinale', 8: 'Viertelfinale', 4: 'Halbfinale', 2: 'Finale' };

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}

/* ---------- Anlegen & Auslosen ---------- */
function create(opts) {
  const players = (opts.players || []).map(s => String(s).replace(/[<>]/g, '').trim().slice(0, 24)).filter(Boolean);
  const seen = {};
  const uniq = players.filter(p => { const k = p.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; });
  // Modus: 'gko' = Gruppen + K.-o. (Standard), 'ko' = nur K.-o. (mit Freilosen),
  // 'dko' = Doppel-K.-o. (erst nach zwei Niederlagen raus), 'liga' = jeder gegen jeden
  const mode = ['ko', 'dko', 'liga'].indexOf(opts.mode) >= 0 ? opts.mode : 'gko';
  let groups, koSize;
  if (mode === 'ko' || mode === 'dko') {
    const min = mode === 'dko' ? 3 : 2;
    if (uniq.length < min) throw new Error('Mindestens ' + min + ' Spieler nötig');
    if (uniq.length > 32) throw new Error('Im ' + (mode === 'dko' ? 'Doppel-K.-o.' : 'K.-o.') + '-Modus sind höchstens 32 Spieler möglich');
    groups = 0; koSize = 2;
    while (koSize < uniq.length) koSize *= 2;
  } else if (mode === 'liga') {
    if (uniq.length < 3) throw new Error('Mindestens 3 Spieler nötig');
    groups = 1; koSize = 0;
  } else {
    if (uniq.length < 4) throw new Error('Mindestens 4 Spieler nötig');
    groups = Math.max(1, Math.min(6, Number(opts.groups) || 3));
    if (uniq.length < groups * 2) throw new Error('Zu wenige Spieler für ' + groups + ' Gruppen');
    koSize = Number(opts.koSize) || 8;
    if ([2, 4, 8, 16].indexOf(koSize) < 0) koSize = 8;
    while (koSize > uniq.length) koSize /= 2;
  }
  const seeds = mode === 'liga' ? [] : (opts.seeds || []).map(String).filter(s => uniq.indexOf(s) >= 0);
  const T = {
    id: uid(),
    name: String(opts.name || 'Vereinsmeisterschaft').slice(0, 60),
    status: 'setup',
    cfg: {
      start: [301, 501, 701].indexOf(Number(opts.start)) >= 0 ? Number(opts.start) : 501,
      legs: Math.max(1, Math.min(9, Number(opts.legs) || 3)),
      koLegs: Math.max(1, Math.min(11, Number(opts.koLegs) || Number(opts.legs) || 3)),
      finalLegs: Math.max(1, Math.min(11, Number(opts.finalLegs) || Number(opts.koLegs) || Number(opts.legs) || 3)),
      doubleOut: opts.doubleOut !== false,
      mode: mode,
      rueck: (mode === 'gko' || mode === 'liga') && !!opts.rueck,
      // Doppel-K.-o.: gewinnt der Spieler aus der Verliererrunde das Große Finale, folgt ein Entscheidungsspiel
      reset: mode === 'dko' && !!opts.reset,
      groups: groups,
      koSize: koSize,
      third: (mode === 'gko' || mode === 'ko') && !!opts.third && !(mode === 'ko' && uniq.length < 4),
      boards: Array.isArray(opts.boards) && opts.boards.length ? opts.boards.map(Number).filter(n => n >= 1 && n <= 5) : [1, 2, 3, 4, 5]
    },
    players: uniq,
    seeds: seeds,
    groups: [],
    matches: [],
    champion: null,
    created: new Date().toISOString()
  };
  draw(T);
  return T;
}

function isKoOnly(T) { return T.cfg.mode === 'ko' || T.cfg.mode === 'dko'; }

function draw(T) {
  if (isKoOnly(T)) {
    // Setzliste: Gesetzte in ihrer Reihenfolge, der Rest zufällig. Die Besten bekommen die Freilose.
    T.groups = [];
    T.koOrder = T.seeds.concat(shuffle(T.players.filter(p => T.seeds.indexOf(p) < 0)));
    return;
  }
  const g = T.cfg.groups;
  const groups = [];
  for (let i = 0; i < g; i++) groups.push({ name: GROUP_NAMES[i], players: [] });
  // Gesetzte Spieler der Reihe nach auf die Gruppen verteilen (Schlange), Rest zufällig auffüllen
  const seeds = T.seeds.slice();
  const rest = shuffle(T.players.filter(p => seeds.indexOf(p) < 0));
  let idx = 0, dir = 1;
  seeds.forEach(s => {
    groups[idx].players.push(s);
    idx += dir;
    if (idx === g) { idx = g - 1; dir = -1; } else if (idx < 0) { idx = 0; dir = 1; }
  });
  rest.forEach(p => {
    // in die kleinste Gruppe (bei Gleichstand die erste)
    let best = 0;
    for (let i = 1; i < g; i++) if (groups[i].players.length < groups[best].players.length) best = i;
    groups[best].players.push(p);
  });
  T.groups = groups;
}

function movePlayer(T, player, toGroup) {
  if (T.status !== 'setup') throw new Error('Gruppen können nur vor dem Start geändert werden');
  if (isKoOnly(T)) throw new Error('Im K.-o.-Modus gibt es keine Gruppen');
  const to = T.groups.filter(g => g.name === toGroup)[0];
  if (!to) throw new Error('Gruppe unbekannt');
  T.groups.forEach(g => { g.players = g.players.filter(p => p !== player); });
  to.players.push(player);
}

/* ---------- Liga-Spieltag (Bezirk Niederbayern: 6 Einzel, 3 Doppel, 6 Einzel) ---------- */
const LEAGUE_SINGLES = [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [6, 6]];
const LEAGUE_SINGLES2 = [[1, 2], [2, 1], [3, 4], [4, 3], [5, 6], [6, 5]];

function cleanList(a, n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push({ name: String((a && a[i] && a[i].name) || (a && typeof a[i] === 'string' ? a[i] : '') || '').replace(/[<>]/g, '').trim().slice(0, 24), nr: String((a && a[i] && a[i].nr) || '').slice(0, 12) });
  return out;
}

function createLeague(opts) {
  const home = cleanList(opts.home, 6), guest = cleanList(opts.guest, 6);
  const missing = home.concat(guest).filter(p => !p.name).length;
  if (missing) throw new Error('Bitte alle 12 Spieler eintragen (' + missing + ' fehlen)');
  const all = home.concat(guest).map(p => p.name.toLowerCase());
  if (all.some((n, i) => all.indexOf(n) !== i)) throw new Error('Jeder Name darf nur einmal vorkommen (z. B. Nachnamen ergänzen)');
  const legs = Math.max(1, Math.min(9, Number(opts.legs) || 3));
  const T = {
    id: uid(), type: 'league', status: 'league',
    name: String(opts.homeTeam || 'Heim') + ' – ' + String(opts.guestTeam || 'Gast'),
    homeTeam: String(opts.homeTeam || 'Heim').slice(0, 40), guestTeam: String(opts.guestTeam || 'Gast').slice(0, 40),
    place: String(opts.place || '').slice(0, 60), date: String(opts.date || '').slice(0, 20),
    cfg: (function () {
      // Liga: Auf der Heim-Scheibe beginnt das Heimteam, auf der Gast-Scheibe der Gastverein
      const hb = Number(opts.homeBoard) >= 1 && Number(opts.homeBoard) <= 5 ? Number(opts.homeBoard) : 2;
      let gb = Number(opts.guestBoard) >= 1 && Number(opts.guestBoard) <= 5 ? Number(opts.guestBoard) : 4;
      if (gb === hb) throw new Error('Heim- und Gast-Scheibe müssen verschieden sein');
      const startBy = {}; startBy[hb] = 'home'; startBy[gb] = 'guest';
      return { start: [301, 501].indexOf(Number(opts.start)) >= 0 ? Number(opts.start) : 501, legs: legs, doubleOut: opts.doubleOut !== false, strict: opts.strict !== false,
        boards: [hb, gb], homeBoard: hb, guestBoard: gb, startBy: startBy };
    })(),
    home: home, guest: guest, subs: [], notes: '', groups: [], matches: [], created: new Date().toISOString()
  };
  let order = 0;
  LEAGUE_SINGLES.forEach((p, i) => T.matches.push(leagueMatch(T, i + 1, 1, p, order++)));
  for (let d = 0; d < 3; d++) T.matches.push({ id: uid(), phase: 'league', no: 7 + d, sec: 2, label: 'Spiel ' + (7 + d) + ' · Doppel', doubles: true,
    hp: null, gp: null, p1: null, p2: null, status: 'pending', board: null, legs: null, winner: null, order: order++, legsToWin: legs });
  LEAGUE_SINGLES2.forEach((p, i) => T.matches.push(leagueMatch(T, 10 + i, 3, p, order++)));
  return T;
}

function leagueMatch(T, no, sec, pair, order) {
  return { id: uid(), phase: 'league', no: no, sec: sec, label: 'Spiel ' + no + ' · A' + pair[0] + '–B' + pair[1], hs: pair[0], gs: pair[1],
    p1: T.home[pair[0] - 1].name, p2: T.guest[pair[1] - 1].name, status: 'pending', board: null, legs: null, winner: null, order: order, legsToWin: T.cfg.legs };
}

function setDoubles(T, no, hp, gp) {
  const m = T.matches.filter(x => x.no === Number(no))[0];
  if (!m || !m.doubles) throw new Error('Doppel nicht gefunden');
  if (m.status === 'running' || m.status === 'done') throw new Error('Das Doppel läuft schon oder ist beendet');
  const hn = T.home.map(p => p.name), gn = T.guest.map(p => p.name);
  hp = (hp || []).filter(Boolean); gp = (gp || []).filter(Boolean);
  if (hp.length !== 2 || gp.length !== 2 || hp[0] === hp[1] || gp[0] === gp[1]) throw new Error('Pro Team 2 verschiedene Spieler wählen');
  if (hp.some(n => hn.indexOf(n) < 0) || gp.some(n => gn.indexOf(n) < 0)) throw new Error('Spieler gehört nicht zum Team');
  m.hp = hp; m.gp = gp;
  m.p1 = hp.join(' / '); m.p2 = gp.join(' / ');
  if (m.status === 'assigned') { m.status = 'pending'; m.board = null; }
}

function substitute(T, team, slot, name, nr, fromNo) {
  const list = team === 'home' ? T.home : T.guest;
  const i = Number(slot) - 1;
  if (!list[i]) throw new Error('Position unbekannt');
  name = String(name || '').replace(/[<>]/g, '').trim().slice(0, 24);
  if (!name) throw new Error('Name fehlt');
  const old = list[i].name, oldNr = list[i].nr;
  fromNo = Number(fromNo) || 1;
  T.matches.forEach(m => {
    if (m.no < fromNo || m.doubles || m.status === 'done' || m.status === 'running') return;
    if (team === 'home' && m.hs === i + 1) m.p1 = name;
    if (team === 'guest' && m.gs === i + 1) m.p2 = name;
  });
  list[i] = { name: name, nr: String(nr || '').slice(0, 12) };
  T.subs.push({ team: team, slot: i + 1, out: old, outNr: oldNr, in: name, fromNo: fromNo });
}

function leagueScore(T) {
  let h = 0, g = 0, lh = 0, lg = 0;
  const run = [];
  T.matches.slice().sort((a, b) => a.no - b.no).forEach(m => {
    if (m.status === 'done') { if (m.winner === m.p1) h++; else g++; lh += m.legs[0]; lg += m.legs[1]; }
    run.push(m.status === 'done' ? h + '-' + g : '');
  });
  return { home: h, guest: g, legsHome: lh, legsGuest: lg, running: run };
}

/* ---------- Blind-Doppel: jede Runde neue, zugeloste Partner ---------- */
function createBlind(opts) {
  const seen = {};
  const players = (opts.players || []).map(p => String(p).replace(/[<>]/g, '').trim().slice(0, 24)).filter(p => p && !seen[p.toLowerCase()] && (seen[p.toLowerCase()] = 1));
  if (players.length < 4) throw new Error('Mindestens 4 Spieler eintragen');
  const T = {
    id: uid(), type: 'blind', status: 'blind', name: String(opts.name || 'Blind-Doppel').slice(0, 60),
    cfg: { start: Number(opts.start) === 301 ? 301 : 501, legs: Math.max(1, Math.min(9, Number(opts.legs) || 2)), doubleOut: opts.doubleOut !== false,
      rounds: Math.max(1, Math.min(12, Number(opts.rounds) || 4)),
      boards: Array.isArray(opts.boards) && opts.boards.length ? opts.boards.map(Number).filter(n => n >= 1 && n <= 5) : [1, 2, 3, 4, 5] },
    players: players, round: 0, sitOut: {}, partners: {}, matches: [], groups: [], created: new Date().toISOString()
  };
  players.forEach(p => { T.sitOut[p] = 0; });
  nextBlindRound(T);
  return T;
}

function pairKey(a, b) { return a < b ? a + '|' + b : b + '|' + a; }

function nextBlindRound(T) {
  if (T.round >= T.cfg.rounds) throw new Error('Alle Runden sind gespielt');
  if (T.matches.some(m => m.round === T.round && m.status !== 'done')) throw new Error('Die aktuelle Runde läuft noch');
  const n = T.players.length, active = Math.floor(n / 4) * 4;
  // Wer am seltensten Pause hatte, setzt zuerst aus
  const order = shuffle(T.players).sort((a, b) => T.sitOut[a] - T.sitOut[b]);
  const sitting = order.slice(0, n - active), play = order.slice(n - active);
  let best = null, bestScore = Infinity;
  for (let tries = 0; tries < 300; tries++) {
    const sh = shuffle(play);
    let score = 0;
    for (let i = 0; i < sh.length; i += 2) score += (T.partners[pairKey(sh[i], sh[i + 1])] || 0) * 10;
    for (let i = 0; i < sh.length; i += 4) { /* Gegner-Wiederholungen weniger schlimm */
      [[0, 2], [0, 3], [1, 2], [1, 3]].forEach(x => { if (sh[i + x[0]] && sh[i + x[1]]) score += (T.partners['vs:' + pairKey(sh[i + x[0]], sh[i + x[1]])] || 0); });
    }
    if (score < bestScore) { bestScore = score; best = sh; if (!score) break; }
  }
  T.round++;
  sitting.forEach(p => { T.sitOut[p]++; });
  T.sitting = sitting;
  let order2 = T.matches.length;
  for (let i = 0; i < best.length; i += 4) {
    const hp = [best[i], best[i + 1]], gp = [best[i + 2], best[i + 3]];
    T.partners[pairKey(hp[0], hp[1])] = (T.partners[pairKey(hp[0], hp[1])] || 0) + 1;
    T.partners[pairKey(gp[0], gp[1])] = (T.partners[pairKey(gp[0], gp[1])] || 0) + 1;
    hp.forEach(a => gp.forEach(b => { T.partners['vs:' + pairKey(a, b)] = (T.partners['vs:' + pairKey(a, b)] || 0) + 1; }));
    T.matches.push({ id: uid(), phase: 'blind', round: T.round, label: 'Runde ' + T.round + ' · Doppel ' + (i / 4 + 1), doubles: true, hp: hp, gp: gp,
      p1: hp.join(' / '), p2: gp.join(' / '), status: 'pending', board: null, legs: null, winner: null, order: order2++, legsToWin: T.cfg.legs });
  }
}

function blindStandings(T) {
  const S = {};
  T.players.forEach(p => { S[p] = { name: p, played: 0, won: 0, lost: 0, lf: 0, la: 0, pts: 0, sat: T.sitOut[p] || 0 }; });
  T.matches.forEach(m => {
    if (m.status !== 'done' || !m.legs) return;
    m.hp.forEach(p => { const s = S[p]; if (!s) return; s.played++; s.lf += m.legs[0]; s.la += m.legs[1]; if (m.winner === m.p1) { s.won++; s.pts += 2; } else s.lost++; });
    m.gp.forEach(p => { const s = S[p]; if (!s) return; s.played++; s.lf += m.legs[1]; s.la += m.legs[0]; if (m.winner === m.p2) { s.won++; s.pts += 2; } else s.lost++; });
  });
  const arr = Object.keys(S).map(k => S[k]);
  arr.forEach(s => { s.diff = s.lf - s.la; s.quote = s.played ? s.won / s.played : 0; });
  // Wer öfter aussetzen musste, wird über die Siegquote nicht benachteiligt
  arr.sort((a, b) => (b.quote - a.quote) || (b.pts - a.pts) || (b.diff - a.diff) || a.name.localeCompare(b.name));
  arr.forEach((s, i) => { s.rank = i + 1; });
  return arr;
}

/* ---------- Spielplan ---------- */
function roundRobin(players) {
  // Kreisverfahren; bei ungerader Zahl spielfreier Platzhalter
  const list = players.slice();
  if (list.length % 2) list.push(null);
  const n = list.length, rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs = [];
    for (let i = 0; i < n / 2; i++) {
      const a = list[i], b = list[n - 1 - i];
      if (a && b) pairs.push(r % 2 ? [b, a] : [a, b]);
    }
    rounds.push(pairs);
    list.splice(1, 0, list.pop());
  }
  return rounds;
}

function start(T) {
  if (T.status !== 'setup') throw new Error('Turnier läuft bereits');
  if (T.groups.some(g => g.players.length < 2)) throw new Error('Jede Gruppe braucht mindestens 2 Spieler');
  T.matches = [];
  if (isKoOnly(T)) {
    const q = (T.koOrder || T.players).map(n => ({ name: n, group: null, rank: null }));
    if (T.cfg.mode === 'dko') doubleBracket(T, q, T.cfg.koSize); else bracket(T, q, T.cfg.koSize, null);
    T.koSeeds = q.map((x, i) => ({ seed: i + 1, name: x.name, group: '', rank: '' }));
    T.status = 'ko';
    propagate(T);
    return;
  }
  const liga = T.cfg.mode === 'liga';
  let order = 0;
  T.groups.forEach(g => {
    let rounds = roundRobin(g.players);
    // Rückrunde: dieselben Paarungen noch einmal, der andere Spieler steht vorne
    if (T.cfg.rueck) rounds = rounds.concat(rounds.map(pairs => pairs.map(p => [p[1], p[0]])));
    rounds.forEach((pairs, r) => {
      pairs.forEach(p => {
        const m = { id: uid(), phase: 'group', group: g.name, round: r + 1, p1: p[0], p2: p[1], status: 'pending', board: null, legs: null, winner: null, order: order++, legsToWin: T.cfg.legs };
        if (liga) m.label = 'Runde ' + (r + 1);
        T.matches.push(m);
      });
    });
  });
  T.status = 'groups';
}

/* ---------- Tabellen ---------- */
function statsFor(players, matches) {
  const s = {};
  players.forEach(p => { s[p] = { name: p, played: 0, won: 0, lost: 0, lf: 0, la: 0, pts: 0 }; });
  matches.forEach(m => {
    if (m.status !== 'done' || !m.legs || !s[m.p1] || !s[m.p2]) return;
    const a = s[m.p1], b = s[m.p2];
    a.played++; b.played++;
    a.lf += m.legs[0]; a.la += m.legs[1]; b.lf += m.legs[1]; b.la += m.legs[0];
    if (m.winner === m.p1) { a.won++; b.lost++; a.pts += 2; } else { b.won++; a.lost++; b.pts += 2; }
  });
  return s;
}

function standings(T, groupName) {
  const g = T.groups.filter(x => x.name === groupName)[0];
  if (!g) return [];
  const ms = T.matches.filter(m => m.phase === 'group' && m.group === groupName);
  const s = statsFor(g.players, ms);
  const arr = g.players.map(p => s[p]);
  const base = (a, b) => (b.pts - a.pts) || ((b.lf - b.la) - (a.lf - a.la));
  arr.sort(base);
  // Gleichstände nach Punkten & Leg-Differenz: direkter Vergleich (Mini-Tabelle), dann mehr gewonnene Legs
  const out = [];
  for (let i = 0; i < arr.length;) {
    let j = i + 1;
    while (j < arr.length && base(arr[i], arr[j]) === 0) j++;
    const tied = arr.slice(i, j);
    if (tied.length > 1) {
      const names = tied.map(t => t.name);
      const mini = statsFor(names, ms.filter(m => names.indexOf(m.p1) >= 0 && names.indexOf(m.p2) >= 0));
      tied.sort((a, b) => (mini[b.name].pts - mini[a.name].pts) || (b.lf - a.lf) || a.name.localeCompare(b.name));
    }
    tied.forEach(t => out.push(t));
    i = j;
  }
  out.forEach((t, k) => { t.rank = k + 1; t.group = groupName; t.diff = t.lf - t.la; });
  return out;
}

function groupsDone(T) {
  return T.matches.filter(m => m.phase === 'group').every(m => m.status === 'done');
}

/* ---------- K.-o.-Runde ---------- */
function seedOrder(size) {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    const next = [];
    order.forEach(s => { next.push(s); next.push(n + 1 - s); });
    order = next;
  }
  return order; // z. B. 8: [1,8,4,5,2,7,3,6]
}

function permutations(a) {
  if (a.length <= 1) return [a.slice()];
  const out = [];
  a.forEach((x, i) => { permutations(a.slice(0, i).concat(a.slice(i + 1))).forEach(p => out.push([x].concat(p))); });
  return out;
}

function qualifiers(T) {
  const g = T.groups.length, size = T.cfg.koSize;
  if (!g || !size) return [];
  const tables = T.groups.map(gr => standings(T, gr.name));
  const per = Math.floor(size / g), extra = size - per * g;
  const cmp = (a, b) => (b.pts - a.pts) || (b.diff - a.diff) || (b.lf - a.lf) || a.name.localeCompare(b.name);
  const q = [];
  for (let place = 1; place <= per; place++) {
    const tier = tables.map(t => t[place - 1]).filter(Boolean).map(x => Object.assign({}, x));
    tier.sort(cmp);
    tier.forEach(x => q.push(x));
  }
  if (extra > 0) {
    // Beste der nächsten Platzierung; bei ungleichen Gruppen zählen Spiele gegen Plätze > kleinste Gruppengröße nicht
    // (nur Gruppen, die auf diesem Platz überhaupt jemanden haben – sonst fällt der Kandidat selbst aus dem Vergleich)
    const minSize = Math.min.apply(null, tables.filter(t => t[per]).map(t => t.length));
    const cands = [];
    tables.forEach((t, gi) => {
      const x = t[per];
      if (!x) return;
      const keep = t.slice(0, minSize).map(y => y.name);
      const gname = T.groups[gi].name;
      const ms = T.matches.filter(m => m.phase === 'group' && m.group === gname && keep.indexOf(m.p1) >= 0 && keep.indexOf(m.p2) >= 0);
      const st = statsFor(keep, ms)[x.name];
      cands.push(Object.assign({}, x, { pts: st.pts, lf: st.lf, la: st.la, diff: st.lf - st.la, played: st.played, won: st.won, lost: st.lost, cmpOnly: keep.length < t.length }));
    });
    cands.sort(cmp);
    cands.slice(0, extra).forEach(x => q.push(x));
  }
  return q.slice(0, size);
}

// Baut den K.-o.-Baum. q = Setzliste (darf kürzer als size sein: fehlende Plätze sind Freilose für die Besten),
// lows = Reihenfolge der unteren Setzplätze je Paarung (null = Standard 1–8, 4–5, 2–7, 3–6 …)
function bracket(T, q, size, lows) {
  const order = seedOrder(size);
  const pairs = [];
  for (let i = 0; i < order.length; i += 2) pairs.push([order[i], order[i + 1]]);
  const best = lows || pairs.map(p => p[1]);
  const round1 = [];
  let order2 = T.matches.length;
  const name1 = KO_NAMES[size] || ('Runde der ' + size);
  pairs.forEach((p, i) => {
    const a = q[p[0] - 1], b = q[best[i] - 1];
    const m = { id: uid(), phase: 'ko', koRound: size, slot: i, label: size === 2 ? name1 : name1 + ' ' + (i + 1), p1: a ? a.name : null, p2: b ? b.name : null,
      seed1: p[0], seed2: best[i], status: 'pending', board: null, legs: null, winner: null, order: order2++,
      legsToWin: size === 2 ? T.cfg.finalLegs : T.cfg.koLegs };
    if (!a || !b) { m.bye = true; m.status = 'done'; m.winner = a ? a.name : (b ? b.name : null); }
    round1.push(m);
  });
  T.matches = T.matches.concat(round1);
  // Folgerunden als Platzhalter
  let prev = round1, rs = size / 2;
  while (rs >= 2) {
    const cur = [];
    for (let i = 0; i < prev.length; i += 2) {
      cur.push({ id: uid(), phase: 'ko', koRound: rs, slot: i / 2, label: (KO_NAMES[rs] || 'Runde') + (rs > 2 ? ' ' + (i / 2 + 1) : ''),
        p1: null, p2: null, from: [prev[i].id, prev[i + 1].id], status: 'pending', board: null, legs: null, winner: null, order: order2++,
        legsToWin: rs === 2 ? T.cfg.finalLegs : T.cfg.koLegs });
    }
    if (rs === 2 && T.cfg.third && prev.length === 2 && !prev.some(m => m.bye)) {
      cur.push({ id: uid(), phase: 'ko', koRound: 3, slot: 0, label: 'Spiel um Platz 3', p1: null, p2: null, from: [prev[0].id, prev[1].id], loserOf: true,
        status: 'pending', board: null, legs: null, winner: null, order: order2++, legsToWin: T.cfg.koLegs });
    }
    T.matches = T.matches.concat(cur);
    prev = cur.filter(m => !m.loserOf); rs /= 2;
  }
}

/* ---------- Doppel-K.-o. ----------
   Gewinnerrunde (br 'W') wie ein normaler K.-o.-Baum. Wer dort verliert, fällt in die Verliererrunde (br 'L'),
   wer dort verliert, ist ausgeschieden. Die Sieger beider Seiten spielen das Große Finale (br 'F').
   Jedes Spiel holt seine Spieler über src: [{ id, take: 'w' | 'l' }, …] (Sieger bzw. Verlierer eines anderen Spiels).
   Fehlt ein Gegner (Freilos), geht der andere automatisch weiter (autoBye). */
function doubleBracket(T, q, size) {
  const R = Math.log2(size), order = seedOrder(size), W = [], L = [];
  let no = T.matches.length;
  const make = (o) => Object.assign({ id: uid(), phase: 'dko', p1: null, p2: null, status: 'pending', board: null, legs: null, winner: null, order: no++, legsToWin: T.cfg.koLegs }, o);
  // Gewinnerrunde
  for (let r = 0; r < R; r++) {
    W[r] = [];
    const cnt = size >> (r + 1), last = r === R - 1;
    for (let i = 0; i < cnt; i++) {
      const m = make({ br: 'W', rnd: r + 1, slot: i, lvl: 2 * r,
        col: last ? 'Finale Gewinnerrunde' : 'Gewinnerrunde ' + (r + 1),
        label: last ? 'Finale Gewinnerrunde' : 'Gewinnerrunde ' + (r + 1) + ' · Spiel ' + (i + 1) });
      if (r === 0) {
        const a = q[order[2 * i] - 1], b = q[order[2 * i + 1] - 1];
        m.p1 = a ? a.name : null; m.p2 = b ? b.name : null; m.seed1 = order[2 * i]; m.seed2 = order[2 * i + 1];
        if (!a || !b) { m.bye = true; m.status = 'done'; m.winner = a ? a.name : (b ? b.name : null); }
      } else m.src = [{ id: W[r - 1][2 * i].id, take: 'w' }, { id: W[r - 1][2 * i + 1].id, take: 'w' }];
      W[r].push(m);
    }
  }
  // Verliererrunde: abwechselnd „Verlierer aus der Gewinnerrunde kommen dazu“ und „Verliererrunde unter sich“
  const LR = 2 * (R - 1);
  T.__tmp = {};
  W.forEach(r => r.forEach(m => { T.__tmp[m.id] = m; }));
  const lvlOf = m => m.lvl;
  for (let k = 1; k <= LR; k++) {
    L[k] = [];
    let cnt;
    if (k === 1) cnt = size >> 2;
    else if (k % 2 === 0) cnt = size >> (k / 2 + 1);
    else cnt = size >> ((k - 1) / 2 + 2);
    for (let i = 0; i < cnt; i++) {
      let src;
      if (k === 1) src = [{ id: W[0][2 * i].id, take: 'l' }, { id: W[0][2 * i + 1].id, take: 'l' }];
      else if (k % 2 === 0) {
        const j = k / 2, wr = W[j], from = j % 2 ? wr[cnt - 1 - i] : wr[i];   // gespiegelt, damit sich Paarungen nicht gleich wiederholen
        src = [{ id: L[k - 1][i].id, take: 'w' }, { id: from.id, take: 'l' }];
      } else src = [{ id: L[k - 1][2 * i].id, take: 'w' }, { id: L[k - 1][2 * i + 1].id, take: 'w' }];
      const last = k === LR;
      const lv = Math.max.apply(null, src.map(s => lvlOf(T.__tmp[s.id]))) + 1;
      const m = make({ br: 'L', rnd: k, slot: i, lvl: lv, src: src,
        col: last ? 'Finale Verliererrunde' : 'Verliererrunde ' + k,
        label: last ? 'Finale Verliererrunde' : 'Verliererrunde ' + k + ' · Spiel ' + (i + 1) });
      L[k].push(m);
      T.__tmp[m.id] = m;
    }
  }
  delete T.__tmp;
  const wf = W[R - 1][0], lf = LR ? L[LR][0] : null;
  const gf = make({ br: 'F', rnd: 1, slot: 0, lvl: Math.max(wf.lvl, lf ? lf.lvl : 0) + 1, col: 'Großes Finale', label: 'Großes Finale',
    src: [{ id: wf.id, take: 'w' }, { id: lf.id, take: 'w' }], legsToWin: T.cfg.finalLegs });
  const all = [];
  W.forEach(r => r.forEach(m => all.push(m)));
  for (let k = 1; k <= LR; k++) L[k].forEach(m => all.push(m));
  all.push(gf);
  if (T.cfg.reset) {
    all.push(make({ br: 'F', rnd: 2, slot: 0, lvl: gf.lvl + 1, col: 'Großes Finale', label: 'Entscheidungsspiel', resetOf: gf.id,
      src: [{ id: gf.id, take: 'p1' }, { id: gf.id, take: 'p2' }], legsToWin: T.cfg.finalLegs }));
  }
  T.matches = T.matches.concat(all);
}

// Wert einer Quelle: undefined = noch offen, null = niemand (Freilos), sonst der Spielername
function srcValue(T, s) {
  const m = byId(T, s.id);
  if (!m || m.status !== 'done') return undefined;
  if (s.take === 'p1') return m.p1;
  if (s.take === 'p2') return m.p2;
  if (s.take === 'w') return m.winner || null;
  return m.bye ? null : loserOf(m);
}

function propagateDouble(T) {
  T.matches.forEach(m => {
    if (m.phase !== 'dko' || !m.src) return;
    if (m.status === 'running' || (m.status === 'done' && !m.autoBye)) return;
    if (m.resetOf) {
      // Entscheidungsspiel nur, wenn der Spieler aus der Verliererrunde das Große Finale gewonnen hat
      const gf = byId(T, m.resetOf);
      if (gf.status === 'done') {
        if (gf.winner === gf.p1) { setAuto(m, gf.p1, null, gf.p1, true); return; }
        if (m.autoBye) clearAuto(m);
        if (m.p1 !== gf.p1 || m.p2 !== gf.p2) { m.p1 = gf.p1; m.p2 = gf.p2; }
      } else {
        if (m.autoBye) clearAuto(m);
        if (m.status === 'assigned') { m.status = 'pending'; m.board = null; }
        m.p1 = null; m.p2 = null;
      }
      return;
    }
    const v1 = srcValue(T, m.src[0]), v2 = srcValue(T, m.src[1]);
    if (v1 !== undefined && v2 !== undefined && (!v1 || !v2)) { setAuto(m, v1 || null, v2 || null, v1 || v2 || null, false); return; }
    if (m.autoBye) clearAuto(m);
    const p1 = v1 || null, p2 = v2 || null;
    if (m.p1 !== p1 || m.p2 !== p2) {
      m.p1 = p1; m.p2 = p2;
      if (m.status === 'assigned' && (!p1 || !p2)) { m.status = 'pending'; m.board = null; }
    }
  });
  const fin = finalDouble(T);
  if (fin && fin.status === 'done') { T.champion = fin.winner; T.status = 'done'; }
  else if (T.status === 'done') { T.status = 'ko'; T.champion = null; }
}

function setAuto(m, p1, p2, w, skip) {
  m.p1 = p1; m.p2 = p2; m.winner = w; m.status = 'done'; m.bye = true; m.autoBye = true; m.board = null; m.legs = null;
  if (skip) m.skip = true; else delete m.skip;
}
function clearAuto(m) { m.status = 'pending'; m.winner = null; m.bye = false; m.autoBye = false; delete m.skip; m.board = null; }

// Das Spiel, das das Turnier entscheidet: Entscheidungsspiel (falls vorhanden) bzw. Großes Finale
function finalDouble(T) {
  const f = T.matches.filter(m => m.phase === 'dko' && m.br === 'F');
  return f.length ? f[f.length - 1] : null;
}

function buildKO(T) {
  if (T.status !== 'groups') throw new Error('K.-o.-Runde schon erstellt');
  if (!groupsDone(T)) throw new Error('Noch nicht alle Gruppenspiele beendet');
  const size = T.cfg.koSize;
  const q = qualifiers(T);
  if (q.length < size) throw new Error('Zu wenige Spieler für die K.-o.-Runde');
  const order = seedOrder(size);
  // Paarungen: obere Hälfte fest, untere Hälfte so tauschen, dass möglichst keine Gruppengegner aufeinandertreffen
  const pairs = [];
  for (let i = 0; i < order.length; i += 2) pairs.push([order[i], order[i + 1]]);
  const lows = pairs.map(p => p[1]);
  let best = lows, bestScore = Infinity;
  if (size <= 16) {
    permutations(lows).forEach(perm => {
      let conflicts = 0, dev = 0;
      pairs.forEach((p, i) => {
        if (q[p[0] - 1].group === q[perm[i] - 1].group) conflicts++;
        dev += Math.abs(perm[i] - lows[i]);
      });
      const score = conflicts * 1000 + dev;
      if (score < bestScore) { bestScore = score; best = perm; }
    });
  }
  bracket(T, q, size, best);
  T.koSeeds = q.map((x, i) => ({ seed: i + 1, name: x.name, group: x.group, rank: x.rank }));
  T.status = 'ko';
}

function koStarted(T) {
  return T.matches.some(m => m.phase === 'ko' && !m.bye && (m.status === 'running' || m.status === 'done'));
}

// Wird ein Gruppenergebnis geändert, bevor in der K.-o.-Runde gespielt wurde, wird die K.-o.-Runde neu gesetzt
function reopenGroups(T) {
  if (T.cfg.mode === 'ko' || T.cfg.mode === 'liga' || T.status !== 'ko' || koStarted(T)) return false;
  T.matches = T.matches.filter(m => m.phase !== 'ko');
  T.koSeeds = null; T.champion = null;
  T.status = 'groups';
  return true;
}

function byId(T, id) { return T.matches.filter(m => m.id === id)[0]; }

function loserOf(m) { return m.winner === m.p1 ? m.p2 : m.p1; }

function propagate(T) {
  if (T.cfg.mode === 'dko') { propagateDouble(T); return; }
  if (T.cfg.mode === 'liga') {
    // Jeder gegen jeden: Sieger ist der Tabellenerste, sobald alles gespielt ist
    if (T.status === 'groups' && groupsDone(T)) { T.status = 'done'; T.champion = standings(T, T.groups[0].name)[0].name; }
    else if (T.status === 'done' && !groupsDone(T)) { T.status = 'groups'; T.champion = null; }
    else if (T.status === 'done') T.champion = standings(T, T.groups[0].name)[0].name;
    return;
  }
  T.matches.forEach(m => {
    if (!m.from) return;
    const a = byId(T, m.from[0]), b = byId(T, m.from[1]);
    const v1 = a && a.status === 'done' ? (m.loserOf ? loserOf(a) : a.winner) : null;
    const v2 = b && b.status === 'done' ? (m.loserOf ? loserOf(b) : b.winner) : null;
    if (m.status === 'pending' || m.status === 'assigned') {
      if (m.p1 !== v1 || m.p2 !== v2) { m.p1 = v1; m.p2 = v2; if (m.status === 'assigned' && (!v1 || !v2)) { m.status = 'pending'; m.board = null; } }
    }
  });
  const fin = T.matches.filter(m => m.phase === 'ko' && m.koRound === 2)[0];
  if (fin && fin.status === 'done') { T.champion = fin.winner; T.status = 'done'; }
  else if (T.status === 'done') { T.status = 'ko'; T.champion = null; }
}

/* ---------- Ergebnisse ---------- */
function setResult(T, id, legs) {
  const m = byId(T, id);
  if (!m) throw new Error('Spiel nicht gefunden');
  if (!m.p1 || !m.p2) throw new Error('Spieler stehen noch nicht fest');
  const a = Math.max(0, Math.floor(Number(legs[0]) || 0)), b = Math.max(0, Math.floor(Number(legs[1]) || 0));
  const need = m.legsToWin;
  if (!((a === need && b < need) || (b === need && a < need))) throw new Error('Ergebnis muss ' + need + ':x oder x:' + need + ' sein');
  if (m.bye) throw new Error('Freilos – hier gibt es kein Ergebnis');
  if ((m.phase === 'ko' || m.phase === 'dko') && dependentsStarted(T, m)) throw new Error('Das nächste Spiel läuft schon – erst dort zurücksetzen');
  if (m.phase === 'group') reopenGroups(T);
  m.legs = [a, b];
  m.winner = a > b ? m.p1 : m.p2;
  m.status = 'done';
  m.ended = Date.now();
  m.board = m.board || null;
  afterChange(T);
}

function dependentsStarted(T, m) {
  return T.matches.some(x => {
    const dep = (x.from && x.from.indexOf(m.id) >= 0) || (x.src && x.src.some(s => s.id === m.id));
    if (!dep) return false;
    // automatisch weitergegebene Freilose zählen nicht – aber das, was danach kommt
    if (x.autoBye) return dependentsStarted(T, x);
    return x.status === 'running' || x.status === 'done';
  });
}

function resetMatch(T, id) {
  const m = byId(T, id);
  if (!m) throw new Error('Spiel nicht gefunden');
  if (m.status === 'done' && (m.phase === 'ko' || m.phase === 'dko') && dependentsStarted(T, m)) throw new Error('Das nächste Spiel läuft schon – erst dort zurücksetzen');
  if (m.bye) throw new Error('Ein Freilos kann nicht zurückgesetzt werden');
  if (m.phase === 'group' && T.cfg.mode !== 'liga' && T.status !== 'groups' && !reopenGroups(T)) throw new Error('K.-o.-Runde läuft schon – Gruppenergebnis bitte nur noch korrigieren, nicht zurücksetzen');
  m.status = 'pending'; m.legs = null; m.winner = null; m.board = null;
  afterChange(T);
}

/* ---------- Rückgängig (letzte Eingabe der Turnierleitung) ---------- */
function snapshot(T, id) {
  const m = byId(T, id);
  if (!m) return null;
  return { id: m.id, label: (m.p1 || '?') + ' – ' + (m.p2 || '?'), legs: m.status === 'done' && m.legs ? m.legs.slice() : null };
}

function undo(T) {
  const u = T.lastAct;
  if (!u) throw new Error('Nichts zum Rückgängigmachen');
  if (!byId(T, u.id)) { T.lastAct = null; throw new Error('Das Spiel gibt es nicht mehr'); }
  if (u.legs) setResult(T, u.id, u.legs); else resetMatch(T, u.id);
  T.lastAct = null;
}

/* ---------- Plätze 1–3 ---------- */
function podium(T) {
  if (!T || T.status !== 'done' || T.type) return null;
  if (T.cfg.mode === 'liga') {
    const st = standings(T, T.groups[0].name);
    return { first: st[0] ? st[0].name : null, second: st[1] ? st[1].name : null, third: st[2] ? [st[2].name] : [] };
  }
  if (T.cfg.mode === 'dko') {
    const fd = finalDouble(T), gf = T.matches.filter(m => m.phase === 'dko' && m.br === 'F')[0];
    if (!fd || fd.status !== 'done') return null;
    const lfin = T.matches.filter(m => m.phase === 'dko' && m.br === 'L').pop();
    return { first: fd.winner, second: gf.winner === gf.p1 && fd !== gf ? gf.p2 : loserOf(fd), third: lfin && lfin.status === 'done' && !lfin.bye ? [loserOf(lfin)] : [] };
  }
  const fin = T.matches.filter(m => m.phase === 'ko' && m.koRound === 2)[0];
  if (!fin || fin.status !== 'done') return null;
  const small = T.matches.filter(m => m.phase === 'ko' && m.koRound === 3)[0];
  let third = [];
  if (small) { if (small.status === 'done') third = [small.winner]; }
  else third = T.matches.filter(m => m.phase === 'ko' && m.koRound === 4 && m.status === 'done' && !m.bye).map(loserOf);
  return { first: fin.winner, second: loserOf(fin), third: third };
}

function afterChange(T) {
  if (T.type === 'blind') {
    const cur = T.matches.filter(m => m.round === T.round);
    if (cur.length && cur.every(m => m.status === 'done')) {
      if (T.round < T.cfg.rounds) nextBlindRound(T);
      else { T.status = 'done'; T.champion = blindStandings(T)[0].name; }
    } else if (T.status === 'done') { T.status = 'blind'; T.champion = null; }
    schedule(T); return;
  }
  if (T.type === 'league') { if (T.matches.every(m => m.status === 'done')) T.status = 'done'; else T.status = 'league'; schedule(T); return; }
  propagate(T);
  if (T.cfg.mode !== 'liga' && T.status === 'groups' && groupsDone(T)) buildKO(T);
  schedule(T);
}

/* ---------- Scheiben zuteilen ---------- */
function busyPlayers(T) {
  const b = {};
  T.matches.forEach(m => {
    if (m.status !== 'assigned' && m.status !== 'running') return;
    (m.doubles && m.hp ? m.hp.concat(m.gp) : [m.p1, m.p2]).forEach(n => { b[n] = 1; });
  });
  return b;
}

function lastEnd(T, p) {
  let t = 0;
  T.matches.forEach(m => { if (m.status === 'done' && (m.p1 === p || m.p2 === p) && m.ended > t) t = m.ended; });
  return t;
}

function schedule(T, boardsState) {
  if (T.status !== 'groups' && T.status !== 'ko' && T.status !== 'league' && T.status !== 'blind') return;
  const used = {};
  T.matches.forEach(m => { if ((m.status === 'assigned' || m.status === 'running') && m.board) used[m.board] = 1; });
  const free = T.cfg.boards.filter(n => !used[n] && !(boardsState && boardsState[n] && boardsState[n].status === 'play' && !boardsState[n].tmatch));
  free.forEach(board => {
    const busy = busyPlayers(T);
    const remaining = {};
    T.matches.forEach(m => { if (m.phase === 'group' && m.status === 'pending') remaining[m.group] = (remaining[m.group] || 0) + 1; });
    const isBusy = m => (m.doubles ? m.hp.concat(m.gp) : [m.p1, m.p2]).some(n => busy[n]);
    const openSec = {};
    T.matches.forEach(m => { if (m.sec && m.status !== 'done') openSec[m.sec] = 1; });
    const cands = T.matches.filter(m => m.status === 'pending' && m.p1 && m.p2 && !isBusy(m) &&
      !(T.type === 'league' && T.cfg.strict && Object.keys(openSec).some(s => Number(s) < m.sec)));
    if (!cands.length) return;
    sortCands(T, cands, remaining);
    const m = cands[0];
    m.status = 'assigned'; m.board = board; m.assigned = Date.now();
  });
}

// Reihenfolge, in der die Turnierleitung offene Spiele auf freie Scheiben legt
function sortCands(T, cands, remaining) {
    cands.sort((a, b) => {
      if (a.phase !== b.phase) return a.phase === 'group' ? -1 : 1;
      if (a.phase === 'dko' && a.lvl !== b.lvl) return a.lvl - b.lvl;
      if (a.phase === 'ko' && a.koRound !== b.koRound) return b.koRound - a.koRound;
      if (a.phase === 'ko' && a.koRound === 3) return 1;
      if (b.phase === 'ko' && b.koRound === 3) return -1;
      if (a.no && b.no) return a.no - b.no;
    if (a.round !== b.round) return (a.round || 0) - (b.round || 0);
      const ra = remaining[a.group] || 0, rb = remaining[b.group] || 0;
      if (ra !== rb) return rb - ra;
      const la = Math.max(lastEnd(T, a.p1), lastEnd(T, a.p2)), lb = Math.max(lastEnd(T, b.p1), lastEnd(T, b.p2));
      if (la !== lb) return la - lb;
      return a.order - b.order;
    });
}

// Vorschau „Als Nächstes“: spielt die automatische Zuteilung auf einer Kopie durch,
// damit die Anzeige dieselbe Reihenfolge zeigt, in der die Spiele später wirklich aufgerufen werden.
function upcoming(T, count) {
  if (!T || ['groups', 'ko', 'league', 'blind'].indexOf(T.status) < 0) return [];
  const C = JSON.parse(JSON.stringify(T));
  const boards = Math.max(1, (C.cfg.boards || []).length);
  let clock = Date.now();
  const window = C.matches.filter(m => m.status === 'assigned' || m.status === 'running');
  const out = [];
  while (out.length < count) {
    // Während die Scheiben voll sind, wird das älteste Spiel als beendet angenommen
    while (window.length >= boards) { const f = window.shift(); f.status = 'done'; f.ended = ++clock; }
    const busy = busyPlayers(C);
    const remaining = {};
    C.matches.forEach(m => { if (m.phase === 'group' && m.status === 'pending') remaining[m.group] = (remaining[m.group] || 0) + 1; });
    const isBusy = m => (m.doubles ? m.hp.concat(m.gp) : [m.p1, m.p2]).some(n => busy[n]);
    const openSec = {};
    C.matches.forEach(m => { if (m.sec && m.status !== 'done') openSec[m.sec] = 1; });
    const cands = C.matches.filter(m => m.status === 'pending' && m.p1 && m.p2 && !isBusy(m) &&
      !(C.type === 'league' && C.cfg.strict && Object.keys(openSec).some(s => Number(s) < m.sec)));
    if (!cands.length) {
      if (!window.length) break;
      const f = window.shift(); f.status = 'done'; f.ended = ++clock; continue;
    }
    sortCands(C, cands, remaining);
    const m = cands[0];
    m.status = 'assigned'; window.push(m);
    out.push({ id: m.id, p1: m.p1, p2: m.p2, group: m.group || '', label: m.label || '', phase: m.phase });
  }
  return out;
}

/* ---------- Verbindung zu den Tablets ---------- */
// Wird bei jedem PUT /api/board/N aufgerufen
function onBoard(T, n, b) {
  if (!T || !b || !b.tmatch) return false;
  const m = byId(T, b.tmatch);
  if (!m) return false;
  if (b.status === 'play' && (m.status === 'assigned' || m.status === 'running' || m.status === 'done')) {
    if (m.status === 'done') {
      // Rückgängig am Tablet nach Spielende: Ergebnis wieder öffnen, wenn noch nichts darauf aufbaut
      if ((m.phase === 'ko' || m.phase === 'dko') && dependentsStarted(T, m)) return false;
      if (m.phase === 'group' && T.cfg.mode !== 'liga' && T.status !== 'groups' && !reopenGroups(T)) return false;
      m.legs = null; m.winner = null; m.status = 'running'; propagate(T);
    }
    m.status = 'running'; m.board = n;
    m.live = b.players ? [b.players[0].legs, b.players[1].legs] : null;
    return true;
  }
  if (b.status === 'done' && b.players && m.status !== 'done') {
    m.board = n;
    try { setResult(T, m.id, [b.players[0].legs, b.players[1].legs]); } catch (e) { return false; }
    return true;
  }
  if (b.status === 'idle' && (m.status === 'running')) {
    // Spiel am Tablet abgebrochen -> wieder zuteilen
    m.status = 'assigned'; m.live = null;
    return true;
  }
  return false;
}

function boardFreed(T, n) {
  // Ein Tablet hat ein Turnierspiel abgebrochen oder ein freies Spiel beendet
  schedule(T);
}

function assign(T, id, board) {
  const m = byId(T, id);
  if (!m) throw new Error('Spiel nicht gefunden');
  if (m.status === 'running' || m.status === 'done') throw new Error('Spiel läuft schon oder ist beendet');
  board = Number(board);
  T.matches.forEach(x => { if (x.status === 'assigned' && x.board === board) { x.status = 'pending'; x.board = null; } });
  if (T.matches.some(x => x.status === 'running' && x.board === board)) throw new Error('Auf Scheibe ' + board + ' läuft gerade ein Spiel');
  const busy = busyPlayers(T);
  if (m.status !== 'assigned' && (m.doubles && m.hp ? m.hp.concat(m.gp) : [m.p1, m.p2]).some(n => busy[n])) throw new Error('Ein Spieler ist gerade beschäftigt');
  m.status = 'assigned'; m.board = board; m.assigned = Date.now();
}

function unassign(T, id) {
  const m = byId(T, id);
  if (!m || m.status !== 'assigned') throw new Error('Nur zugeteilte Spiele können freigegeben werden');
  m.status = 'pending'; m.board = null;
}

module.exports = { upcoming, snapshot, undo, podium, createBlind, nextBlindRound, blindStandings, createLeague, setDoubles, substitute, leagueScore, create, draw, movePlayer, start, standings, qualifiers, buildKO, setResult, resetMatch, schedule, onBoard, boardFreed, assign, unassign, propagate, groupsDone };
